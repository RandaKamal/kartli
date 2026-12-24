import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

// Load .env before importing lib/db
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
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
    addDinnerItem,
    archiveDinner,
    createDinner,
    deleteDinner,
    getKitchenDinners,
    removeDinnerItem,
    reopenDinner,
    settleDinner,
    toggleSettlementPaid,
    updateDinner,
    updateDinnerItem,
    upsertDinnerRsvp,
  } = await import("../lib/dinner");

  const tag = crypto.randomBytes(6).toString("hex");
  let kitchenId: string | null = null;
  let u1Id: string | null = null;
  let u2Id: string | null = null;
  let u3Id: string | null = null;

  try {
    // Setup isolated test kitchen + 3 users (cleaned up completely in finally)
    const u1 = await pool.query<{ id: string }>(
      `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id`,
      [`__dinner_test_1_${tag}`]
    );
    const u2 = await pool.query<{ id: string }>(
      `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id`,
      [`__dinner_test_2_${tag}`]
    );
    const u3 = await pool.query<{ id: string }>(
      `INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id`,
      [`__dinner_test_3_${tag}`]
    );
    u1Id = u1.rows[0].id;
    u2Id = u2.rows[0].id;
    u3Id = u3.rows[0].id;

    const k = await pool.query<{ id: string }>(
      `INSERT INTO kitchens (name, space_type, public_view_token, creator_id) VALUES ($1, 'FLATSHARE', $2, $3) RETURNING id`,
      [`__DinnerTestKitchen_${tag}`, `tok_${tag}`, u1Id]
    );
    kitchenId = k.rows[0].id;

    await pool.query(
      `INSERT INTO kitchen_members (kitchen_id, user_id, kitchen_display_name, role, joined_at)
       VALUES ($1, $2, 'Anna', 'ADMIN', now()),
              ($1, $3, 'Ben', 'MEMBER', now()),
              ($1, $4, 'Clara', 'MEMBER', now())`,
      [kitchenId, u1Id, u2Id, u3Id]
    );

    // 1. Create dinner (creator auto-RSVPs GOING with 0 plus-ones)
    const dinner = await createDinner({
      kitchenId,
      userId: u1Id,
      title: "Test Pizza Night",
      description: "Margherita & Funghi",
      eventDate: "2026-12-30T19:00:00.000Z",
      currency: "EUR",
      settlementMode: "DIRECT",
    });
    assert.equal(dinner.status, "OPEN");
    assert.equal(dinner.created_by_name, "Anna");
    assert.equal(dinner.rsvps.length, 1);
    assert.equal(dinner.rsvps[0].status, "GOING");

    // 2. RSVP updates & plus-one clamp/reset
    await upsertDinnerRsvp({
      kitchenId,
      dinnerId: dinner.id,
      userId: u2Id,
      status: "GOING",
      plusOnes: 1,
      note: "bringing +1 veggie",
    });
    await upsertDinnerRsvp({
      kitchenId,
      dinnerId: dinner.id,
      userId: u3Id,
      status: "NOT_GOING",
      plusOnes: 5, // must reset to 0!
    });

    let loaded = (await getKitchenDinners(kitchenId))[0];
    assert.equal(loaded.rsvps.find((r) => r.user_id === u2Id)?.plus_ones, 1);
    assert.equal(loaded.rsvps.find((r) => r.user_id === u2Id)?.note, "bringing +1 veggie");
    assert.equal(loaded.rsvps.find((r) => r.user_id === u3Id)?.plus_ones, 0);

    // 3. Cannot settle with 0 expenses
    await expectReject(
      () => settleDinner({ kitchenId: kitchenId!, dinnerId: dinner.id, mode: "DIRECT" }),
      "settle with zero expenses"
    );

    // 4. Add items (unbought, pre-priced bought, rename, toggle bought/unbought)
    const dough = await addDinnerItem({
      kitchenId,
      dinnerId: dinner.id,
      userId: u1Id,
      name: "Dough",
    });
    assert.equal(dough.is_purchased, false);

    const cheese = await addDinnerItem({
      kitchenId,
      dinnerId: dinner.id,
      userId: u2Id,
      name: "Cheese",
      price: 12.0, // auto-marks purchased
    });
    assert.equal(cheese.is_purchased, true);
    assert.equal(cheese.price, 12.0);
    assert.equal(cheese.purchased_by, u2Id);

    // Reject negative price
    await expectReject(
      () =>
        updateDinnerItem({
          kitchenId: kitchenId!,
          dinnerId: dinner.id,
          itemId: dough.id,
          userId: u1Id!,
          price: -5,
        }),
      "negative price update"
    );

    // Mark dough bought with 8.00, then unbuy (clears price), then rebuy at 8.00
    await updateDinnerItem({
      kitchenId,
      dinnerId: dinner.id,
      itemId: dough.id,
      userId: u1Id,
      isPurchased: true,
      price: 8.0,
    });
    await updateDinnerItem({
      kitchenId,
      dinnerId: dinner.id,
      itemId: dough.id,
      userId: u1Id,
      isPurchased: false,
    });
    loaded = (await getKitchenDinners(kitchenId))[0];
    const doughAfterUnbuy = loaded.items.find((i) => i.id === dough.id)!;
    assert.equal(doughAfterUnbuy.is_purchased, false);
    assert.equal(doughAfterUnbuy.price, null);
    assert.equal(doughAfterUnbuy.purchased_by, null);

    await updateDinnerItem({
      kitchenId,
      dinnerId: dinner.id,
      itemId: dough.id,
      userId: u1Id,
      isPurchased: true,
      price: 8.0,
      name: "Fresh Dough",
    });

    // Author attribution check
    loaded = (await getKitchenDinners(kitchenId))[0];
    assert.equal(loaded.items.find((i) => i.id === cheese.id)?.added_by_name, "Ben");
    assert.equal(loaded.items.find((i) => i.id === dough.id)?.name, "Fresh Dough");

    // 5. Isolation check: regular kitchen tables remain untouched
    const [sliRes, pantryRes, coRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS c FROM shopping_list_items WHERE kitchen_id = $1`, [kitchenId]),
      pool.query(`SELECT COUNT(*)::int AS c FROM pantry_items WHERE kitchen_id = $1`, [kitchenId]),
      pool.query(`SELECT COUNT(*)::int AS c FROM checkouts WHERE kitchen_id = $1`, [kitchenId]),
    ]);
    assert.equal(sliRes.rows[0].c, 0);
    assert.equal(pantryRes.rows[0].c, 0);
    assert.equal(coRes.rows[0].c, 0);

    // 6. Settle DIRECT (total 20.00, 3 shares: Anna=1, Ben=2 => Anna share 6.67 paid 8.00 (+1.33), Ben share 13.33 paid 12.00 (-1.33))
    const settled = await settleDinner({
      kitchenId,
      dinnerId: dinner.id,
      mode: "DIRECT",
    });
    assert.equal(settled.status, "SETTLED");
    assert.equal(settled.settlements.length, 1);
    assert.equal(settled.settlements[0].from_user_id, u2Id);
    assert.equal(settled.settlements[0].to_user_id, u1Id);
    assert.equal(settled.settlements[0].amount, 1.33);
    assert.equal(settled.settlements[0].is_paid, false);

    // 7. Mutations locked while SETTLED
    await expectReject(
      () => upsertDinnerRsvp({ kitchenId: kitchenId!, dinnerId: dinner.id, userId: u1Id!, status: "NOT_GOING" }),
      "RSVP while settled"
    );
    await expectReject(
      () => addDinnerItem({ kitchenId: kitchenId!, dinnerId: dinner.id, userId: u1Id!, name: "Late" }),
      "add item while settled"
    );
    await expectReject(
      () => removeDinnerItem(kitchenId!, dinner.id, dough.id),
      "remove item while settled"
    );

    // 8. Settlement paid toggle permission check
    const settlementId = settled.settlements[0].id;
    await expectReject(
      () =>
        toggleSettlementPaid({
          kitchenId: kitchenId!,
          dinnerId: dinner.id,
          settlementId,
          userId: u3Id!, // uninvolved non-admin
          isPaid: true,
          isPrivileged: false,
        }),
      "uninvolved member marking transfer paid"
    );
    await toggleSettlementPaid({
      kitchenId,
      dinnerId: dinner.id,
      settlementId,
      userId: u2Id, // debtor
      isPaid: true,
      isPrivileged: false,
    });
    loaded = (await getKitchenDinners(kitchenId))[0];
    assert.equal(loaded.settlements[0].is_paid, true);
    assert.ok(loaded.settlements[0].paid_at);

    // 9. Reopen clears settlements & unlocks editing
    await reopenDinner(kitchenId, dinner.id);
    loaded = (await getKitchenDinners(kitchenId))[0];
    assert.equal(loaded.status, "OPEN");
    assert.equal(loaded.settlements.length, 0);

    // 10. Update dinner & archive (cannot re-settle archived)
    await updateDinner({ kitchenId, dinnerId: dinner.id, title: "Updated Pizza Night" });
    await archiveDinner(kitchenId, dinner.id);
    loaded = (await getKitchenDinners(kitchenId))[0];
    assert.equal(loaded.title, "Updated Pizza Night");
    assert.equal(loaded.status, "ARCHIVED");
    await expectReject(
      () => settleDinner({ kitchenId: kitchenId!, dinnerId: dinner.id, mode: "DIRECT" }),
      "re-settle archived dinner"
    );

    // 11. DB constraints check
    await expectReject(
      () =>
        pool.query(
          `INSERT INTO kitchen_dinner_rsvps (dinner_id, user_id, status, plus_ones) VALUES ($1, $2, 'GOING', 99)`,
          [dinner.id, u1Id]
        ),
      "plus_ones > 20 constraint"
    );
    await expectReject(
      () =>
        pool.query(
          `INSERT INTO kitchen_dinner_items (dinner_id, name, price) VALUES ($1, 'Bad', -1.00)`,
          [dinner.id]
        ),
      "price < 0 constraint"
    );
    await expectReject(
      () =>
        pool.query(
          `INSERT INTO kitchen_dinners (kitchen_id, title, status) VALUES ($1, 'Bad', 'BOGUS')`,
          [kitchenId]
        ),
      "invalid status constraint"
    );

    // 12. Cascade delete removes dinner + children cleanly
    await deleteDinner(kitchenId, dinner.id);
    assert.equal((await getKitchenDinners(kitchenId)).length, 0);

    console.log("All 12 live Neon Küchenessen DB integration tests passed!");
  } finally {
    // Full cleanup so zero test records remain in Neon
    if (kitchenId) await pool.query(`DELETE FROM kitchens WHERE id = $1`, [kitchenId]);
    if (u1Id) await pool.query(`DELETE FROM users WHERE id = $1`, [u1Id]);
    if (u2Id) await pool.query(`DELETE FROM users WHERE id = $1`, [u2Id]);
    if (u3Id) await pool.query(`DELETE FROM users WHERE id = $1`, [u3Id]);
    await pool.end();
  }
}

run().catch((err) => {
  console.error("DB integration test FAILED:", err);
  process.exit(1);
});
