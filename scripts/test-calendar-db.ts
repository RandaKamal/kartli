import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

// Load .env before importing lib/db
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

async function expectReject(fn: () => Promise<any>, label: string) {
  let threw = false;
  try {
    await fn();
  } catch {
    threw = true;
  }
  assert.ok(threw, `Expected rejection: ${label}`);
}

async function run() {
  const { pool } = await import("../lib/db");
  const {
    createCalendarEvent,
    deleteCalendarEvent,
    getCalendarFeedByToken,
    getKitchenCalendarEvents,
    updateCalendarEvent,
  } = await import("../lib/calendar");
  const {
    ensureKitchenCalendarToken,
    regenerateCalendarToken,
  } = await import("../lib/kitchen");
  const {
    addDinnerItem,
    archiveDinner,
    createDinner,
    deleteDinner,
    getKitchenDinners,
    updateDinner,
    upsertDinnerRsvp,
  } = await import("../lib/dinner");
  const { expandCalendarEntriesInRange, generateIcsCalendar } = await import("../lib/ics");

  const suffix = crypto.randomBytes(4).toString("hex");
  const createdUserIds: string[] = [];
  const createdKitchenIds: string[] = [];

  try {
    // Seed 3 users: admin, host (member), otherMember (member), outsider
    const userNames = [
      `__cal_admin_${suffix}`,
      `__cal_host_${suffix}`,
      `__cal_member_${suffix}`,
      `__cal_outsider_${suffix}`,
    ];
    for (const username of userNames) {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO users (username, password_hash) VALUES ($1, 'hash') RETURNING id`,
        [username]
      );
      createdUserIds.push(rows[0].id);
    }
    const [adminId, hostId, memberId, outsiderId] = createdUserIds;

    // Seed 2 isolated kitchens (A & B)
    const tokenA = crypto.randomBytes(24).toString("hex");
    const tokenB = crypto.randomBytes(24).toString("hex");
    const pubA = crypto.randomBytes(24).toString("hex");
    const pubB = crypto.randomBytes(24).toString("hex");

    const { rows: kA } = await pool.query<{ id: string }>(
      `INSERT INTO kitchens (name, space_type, public_view_token, calendar_token, creator_id)
       VALUES ($1, 'FLATSHARE', $2, $3, $4) RETURNING id`,
      [`__cal_kitchen_A_${suffix}`, pubA, tokenA, adminId]
    );
    const { rows: kB } = await pool.query<{ id: string }>(
      `INSERT INTO kitchens (name, space_type, public_view_token, calendar_token, creator_id)
       VALUES ($1, 'FLATSHARE', $2, $3, $4) RETURNING id`,
      [`__cal_kitchen_B_${suffix}`, pubB, tokenB, outsiderId]
    );
    const kitchenA = kA[0].id;
    const kitchenB = kB[0].id;
    createdKitchenIds.push(kitchenA, kitchenB);

    await pool.query(
      `INSERT INTO kitchen_members (kitchen_id, user_id, kitchen_display_name, role, joined_at)
       VALUES
         ($1, $2, 'Admin', 'ADMIN', now()),
         ($1, $3, 'Host', 'MEMBER', now()),
         ($1, $4, 'Member', 'MEMBER', now()),
         ($5, $6, 'Outsider', 'ADMIN', now())`,
      [kitchenA, adminId, hostId, memberId, kitchenB, outsiderId]
    );

    // 1. Everyone in Kitchen A can create, edit, and delete regular events
    const ev = await createCalendarEvent({
      kitchenId: kitchenA,
      userId: memberId,
      title: "Müllabfuhr 🗑️, Papier; Karton",
      description: "Line 1\r\nLine 2\nLine 3",
      location: "Hof",
      category: "TRASH",
      isAllDay: true,
      startsAt: "2027-02-01T00:00:00.000Z",
      endsAt: "2027-02-02T00:00:00.000Z",
      recurrenceRule: "BIWEEKLY",
      recurrenceUntil: "2027-04-01",
    });
    assert.equal(ev.recurrence_until, "2027-04-01", "recurrence_until must not shift by timezone");
    assert.equal(ev.category, "TRASH");

    // Validation edge cases
    await expectReject(
      () =>
        createCalendarEvent({
          kitchenId: kitchenA,
          userId: memberId,
          title: "   ",
          startsAt: "2027-02-01T00:00:00.000Z",
        }),
      "empty title"
    );
    await expectReject(
      () =>
        createCalendarEvent({
          kitchenId: kitchenA,
          userId: memberId,
          title: "Backwards",
          startsAt: "2027-02-05T18:00:00.000Z",
          endsAt: "2027-02-05T16:00:00.000Z",
        }),
      "ends_at before starts_at"
    );
    await expectReject(
      () =>
        updateCalendarEvent({
          kitchenId: kitchenB,
          eventId: ev.id,
          userId: outsiderId,
          title: "Cross-kitchen hijack",
        }),
      "cross-kitchen update must fail"
    );
    await expectReject(
      () => deleteCalendarEvent(kitchenB, ev.id),
      "cross-kitchen delete must fail"
    );

    // Another member (admin or host) can update the member's event
    await updateCalendarEvent({
      kitchenId: kitchenA,
      eventId: ev.id,
      userId: hostId,
      title: "Müllabfuhr (Biomüll & Papier)",
    });
    const listA = await getKitchenCalendarEvents(kitchenA);
    assert.equal(listA[0].title, "Müllabfuhr (Biomüll & Papier)");
    assert.equal(listA[0].updated_by, hostId);
    assert.equal(listA[0].recurrence_until, "2027-04-01");

    // 2. Küchenessen projection rules
    const scheduledDinner = await createDinner({
      kitchenId: kitchenA,
      userId: hostId,
      title: "Pasta Night",
      description: "Bring cheese",
      eventDate: "2027-02-03T18:30:00.000Z",
    });
    await upsertDinnerRsvp({
      kitchenId: kitchenA,
      dinnerId: scheduledDinner.id,
      userId: memberId,
      status: "GOING",
      plusOnes: 2,
    });
    await addDinnerItem({
      kitchenId: kitchenA,
      dinnerId: scheduledDinner.id,
      userId: hostId,
      name: "Spaghetti",
      isPurchased: true,
      price: 4.99,
    });

    const undatedDinner = await createDinner({
      kitchenId: kitchenA,
      userId: hostId,
      title: "Undated Dinner",
      eventDate: null,
    });

    const archivedDinner = await createDinner({
      kitchenId: kitchenA,
      userId: hostId,
      title: "Archived Dinner",
      eventDate: "2027-02-04T18:00:00.000Z",
    });
    await archiveDinner(kitchenA, archivedDinner.id);

    const feed = await getCalendarFeedByToken(tokenA);
    assert.ok(feed, "Feed must resolve for valid tokenA");
    assert.equal(feed.entries.some((e) => e.uid === `event-${ev.id}`), true);
    assert.equal(feed.entries.some((e) => e.uid === `dinner-${scheduledDinner.id}`), true);
    assert.equal(feed.entries.some((e) => e.uid === `dinner-${undatedDinner.id}`), false, "Undated dinner excluded");
    assert.equal(feed.entries.some((e) => e.uid === `dinner-${archivedDinner.id}`), false, "Archived dinner excluded");

    const dinnerEntry = feed.entries.find((e) => e.uid === `dinner-${scheduledDinner.id}`)!;
    assert.equal(dinnerEntry.going_count, 4, "Host (1) + Member (1) + 2 plus-ones = 4");

    // 3. ICS privacy & RFC 5545 validity checks
    const ics = generateIcsCalendar({
      calendarName: feed.kitchenName,
      entries: feed.entries,
      baseUrl: "https://kartli.example.com",
    });
    assert.ok(ics.includes("UID:dinner-" + scheduledDinner.id + "@kartli"));
    assert.ok(ics.includes("UID:event-" + ev.id + "@kartli"));
    assert.ok(ics.includes("DTSTART;VALUE=DATE:20270201\r\n"));
    assert.ok(ics.includes("DTEND;VALUE=DATE:20270203\r\n"), "Multi-day all-day DTEND must be exclusive (+1 day)");
    assert.ok(ics.includes("RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270401\r\n"));
    assert.ok(!ics.includes("Spaghetti"), "Private dinner shopping items must NOT leak into ICS");
    assert.ok(!ics.includes("4.99"), "Private dinner prices must NOT leak into ICS");

    // Every folded line must be <= 75 UTF-8 octets
    for (const line of ics.split("\r\n")) {
      assert.ok(Buffer.byteLength(line, "utf8") <= 75, `Line too long (${Buffer.byteLength(line, "utf8")} bytes): ${line}`);
    }

    // Recurrence expansion covers Feb 1, Feb 15, Mar 1, Mar 15, Mar 29
    const expanded = expandCalendarEntriesInRange(
      feed.entries,
      new Date("2027-02-01T00:00:00.000Z"),
      new Date("2027-04-05T23:59:59.999Z")
    );
    const trashOcc = expanded.filter((o) => o.entry.id === ev.id);
    assert.equal(trashOcc.length, 5, `Expected 5 biweekly occurrences, got ${trashOcc.length}`);

    // 4. Clearing event_date removes dinner from calendar while keeping dinner & items intact
    await updateDinner({ kitchenId: kitchenA, dinnerId: scheduledDinner.id, eventDate: null });
    const feedAfterClear = await getCalendarFeedByToken(tokenA);
    assert.equal(feedAfterClear?.entries.some((e) => e.uid === `dinner-${scheduledDinner.id}`), false);
    const dinnersAfterClear = await getKitchenDinners(kitchenA);
    const kept = dinnersAfterClear.find((d) => d.id === scheduledDinner.id);
    assert.ok(kept, "Dinner must still exist after clearing event_date");
    assert.equal(kept.items.length, 1, "Dinner items must still exist");

    // 5. Deleting dinner removes it from calendar too
    await updateDinner({
      kitchenId: kitchenA,
      dinnerId: scheduledDinner.id,
      eventDate: "2027-02-05T19:00:00.000Z",
    });
    assert.ok(
      (await getCalendarFeedByToken(tokenA))?.entries.some((e) => e.uid === `dinner-${scheduledDinner.id}`)
    );
    await deleteDinner(kitchenA, scheduledDinner.id);
    assert.equal(
      (await getCalendarFeedByToken(tokenA))?.entries.some((e) => e.uid === `dinner-${scheduledDinner.id}`),
      false
    );

    // 6. Token rotation & admin-only guard
    await expectReject(
      () => regenerateCalendarToken(kitchenA, memberId),
      "non-admin member cannot regenerate calendar token"
    );
    const newTokenA = await regenerateCalendarToken(kitchenA, adminId);
    assert.notEqual(newTokenA, tokenA);
    assert.equal(await getCalendarFeedByToken(tokenA), null, "Old token must be invalidated");
    assert.ok(await getCalendarFeedByToken(newTokenA), "New token must resolve");
    assert.equal(await ensureKitchenCalendarToken(kitchenA), newTokenA);

    // 7. Kitchen B cannot see Kitchen A's events
    const feedB = await getCalendarFeedByToken(tokenB);
    assert.equal(feedB?.entries.length, 0);

    // 8. Delete regular event
    await deleteCalendarEvent(kitchenA, ev.id);
    assert.equal((await getKitchenCalendarEvents(kitchenA)).length, 0);

    console.log("✅ All calendar DB integration tests passed!");
  } finally {
    if (createdKitchenIds.length > 0) {
      await pool.query(`DELETE FROM kitchens WHERE id = ANY($1::uuid[])`, [createdKitchenIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await pool.end();
  }
}

run().catch((err) => {
  console.error("❌ Calendar DB integration test failed:", err);
  process.exit(1);
});
