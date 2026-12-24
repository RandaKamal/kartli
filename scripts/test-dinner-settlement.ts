import assert from "node:assert/strict";
import { computeDinnerSettlement } from "../lib/dinner-settlement";

function runTests() {
  // 1. Plus-ones weighted evenly & exact cent conservation with odd total
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-anna", user_name: "Anna", status: "GOING", plus_ones: 1 }, // 2 shares
        { user_id: "u-ben", user_name: "Ben", status: "GOING", plus_ones: 0 }, // 1 share
        { user_id: "u-clara", user_name: "Clara", status: "GOING", plus_ones: 0 }, // 1 share
      ],
      items: [
        { id: "i1", name: "Cheese & dough", is_purchased: true, purchased_by: "u-anna", purchased_by_name: "Anna", price: 10.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-anna",
    });

    assert.equal(plan.canSettle, true);
    assert.equal(plan.totalCents, 1000);
    assert.equal(plan.totalHeadcount, 4);
    assert.equal(plan.participants.reduce((s, p) => s + p.shareCents, 0), 1000);
    assert.equal(plan.participants.find((p) => p.userId === "u-anna")?.shareCents, 500);
    assert.equal(plan.participants.find((p) => p.userId === "u-ben")?.shareCents, 250);
    assert.equal(plan.participants.find((p) => p.userId === "u-clara")?.shareCents, 250);
    assert.equal(plan.transfers.length, 2);
    assert.equal(plan.transfers.reduce((s, t) => s + t.amountCents, 0), 500);
  }

  // 2. Odd-cent Hamilton rounding (10.00 split 3 ways => 334, 333, 333)
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-a", user_name: "A", status: "GOING", plus_ones: 0 },
        { user_id: "u-b", user_name: "B", status: "GOING", plus_ones: 0 },
        { user_id: "u-c", user_name: "C", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "Pasta", is_purchased: true, purchased_by: "u-a", purchased_by_name: "A", price: 10.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-a",
    });

    const shares = plan.participants.map((p) => p.shareCents).sort((a, b) => b - a);
    assert.deepEqual(shares, [334, 333, 333]);
    assert.equal(plan.participants.reduce((s, p) => s + p.netCents, 0), 0);
    assert.equal(plan.transfers.reduce((s, t) => s + t.amountCents, 0), 666);
  }

  // 3. Non-attending buyer gets reimbursed 100%
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-a", user_name: "A", status: "GOING", plus_ones: 0 },
        { user_id: "u-b", user_name: "B", status: "GOING", plus_ones: 0 },
        { user_id: "u-c", user_name: "C", status: "NOT_GOING", plus_ones: 3 },
      ],
      items: [
        { id: "i1", name: "Drinks", is_purchased: true, purchased_by: "u-c", purchased_by_name: "C", price: 20.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-a",
    });

    assert.equal(plan.totalHeadcount, 2);
    const c = plan.participants.find((p) => p.userId === "u-c")!;
    assert.equal(c.headcount, 0);
    assert.equal(c.shareCents, 0);
    assert.equal(c.netCents, 2000);
    assert.equal(plan.transfers.length, 2);
    assert.ok(plan.transfers.every((t) => t.toUserId === "u-c" && t.amountCents === 1000));
  }

  // 4. ORGANIZER_PAYS nets through organizer (both payers & debtors)
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-org", user_name: "Org", status: "GOING", plus_ones: 0 },
        { user_id: "u-b", user_name: "Ben", status: "GOING", plus_ones: 0 },
        { user_id: "u-c", user_name: "Clara", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "Veggies", is_purchased: true, purchased_by: "u-b", purchased_by_name: "Ben", price: 24.0 },
        { id: "i2", name: "Wine", is_purchased: true, purchased_by: "u-c", purchased_by_name: "Clara", price: 6.0 },
      ],
      mode: "ORGANIZER_PAYS",
      organizerUserId: "u-org",
      organizerName: "Org",
    });

    assert.equal(plan.effectiveMode, "ORGANIZER_PAYS");
    const orgToBen = plan.transfers.find((t) => t.fromUserId === "u-org" && t.toUserId === "u-b");
    const claraToOrg = plan.transfers.find((t) => t.fromUserId === "u-c" && t.toUserId === "u-org");
    assert.equal(orgToBen?.amountCents, 1400);
    assert.equal(claraToOrg?.amountCents, 400);
    assert.equal(plan.transfers.length, 2);
  }

  // 5. Non-attending organizer acts as clearinghouse in ORGANIZER_PAYS
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-org", user_name: "Org", status: "NOT_GOING", plus_ones: 0 },
        { user_id: "u-b", user_name: "Ben", status: "GOING", plus_ones: 0 },
        { user_id: "u-c", user_name: "Clara", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "Pizza", is_purchased: true, purchased_by: "u-b", purchased_by_name: "Ben", price: 20.0 },
      ],
      mode: "ORGANIZER_PAYS",
      organizerUserId: "u-org",
      organizerName: "Org",
    });

    assert.equal(plan.effectiveMode, "ORGANIZER_PAYS");
    const org = plan.participants.find((p) => p.userId === "u-org")!;
    assert.equal(org.netCents, 0);
    assert.equal(plan.transfers.find((t) => t.fromUserId === "u-c" && t.toUserId === "u-org")?.amountCents, 1000);
    assert.equal(plan.transfers.find((t) => t.fromUserId === "u-org" && t.toUserId === "u-b")?.amountCents, 1000);
  }

  // 6. Deleted organizer falls back to DIRECT
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-b", user_name: "Ben", status: "GOING", plus_ones: 0 },
        { user_id: "u-c", user_name: "Clara", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "Pasta", is_purchased: true, purchased_by: "u-b", purchased_by_name: "Ben", price: 12.0 },
      ],
      mode: "ORGANIZER_PAYS",
      organizerUserId: null,
    });
    assert.equal(plan.effectiveMode, "DIRECT");
    assert.equal(plan.transfers.length, 1);
    assert.equal(plan.transfers[0].fromUserId, "u-c");
    assert.equal(plan.transfers[0].toUserId, "u-b");
    assert.equal(plan.transfers[0].amountCents, 600);
  }

  // 7. DIRECT mode minimizes transfers with multiple buyers
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-1", user_name: "One", status: "GOING", plus_ones: 0 },
        { user_id: "u-2", user_name: "Two", status: "GOING", plus_ones: 0 },
        { user_id: "u-3", user_name: "Three", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "A", is_purchased: true, purchased_by: "u-1", purchased_by_name: "One", price: 24.0 },
        { id: "i2", name: "B", is_purchased: true, purchased_by: "u-2", purchased_by_name: "Two", price: 6.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });

    assert.equal(plan.transfers.length, 2);
    assert.ok(plan.transfers.every((t) => t.toUserId === "u-1"));
    assert.equal(plan.transfers.reduce((s, t) => s + t.amountCents, 0), 1400);
  }

  // 8. Floating point traps & tiny 1-cent splits
  {
    const fp = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-1", user_name: "1", status: "GOING", plus_ones: 0 },
        { user_id: "u-2", user_name: "2", status: "GOING", plus_ones: 0 },
        { user_id: "u-3", user_name: "3", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "a", is_purchased: true, purchased_by: "u-1", purchased_by_name: "1", price: 0.1 },
        { id: "i2", name: "b", is_purchased: true, purchased_by: "u-2", purchased_by_name: "2", price: 0.2 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(fp.totalCents, 30);
    assert.equal(fp.participants.reduce((s, p) => s + p.shareCents, 0), 30);
    assert.equal(fp.participants.reduce((s, p) => s + p.netCents, 0), 0);

    const penny = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-1", user_name: "1", status: "GOING", plus_ones: 0 },
        { user_id: "u-2", user_name: "2", status: "GOING", plus_ones: 0 },
        { user_id: "u-3", user_name: "3", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "gum", is_purchased: true, purchased_by: "u-1", purchased_by_name: "1", price: 0.01 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(penny.totalCents, 1);
    assert.equal(penny.participants.reduce((s, p) => s + p.shareCents, 0), 1);
    assert.equal(penny.participants.reduce((s, p) => s + p.netCents, 0), 0);
  }

  // 9. Unattributed purchased item tracked separately
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-1", user_name: "One", status: "GOING", plus_ones: 0 },
        { user_id: "u-2", user_name: "Two", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "Ghost item", is_purchased: true, purchased_by: null, purchased_by_name: null, price: 7.5 },
        { id: "i2", name: "Real item", is_purchased: true, purchased_by: "u-1", purchased_by_name: "One", price: 10.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(plan.unattributedCents, 750);
    assert.equal(plan.totalCents, 1000);
    assert.equal(plan.participants.reduce((s, p) => s + p.netCents, 0), 0);
  }

  // 10. Everyone paid exact share => 0 transfers
  {
    const plan = computeDinnerSettlement({
      rsvps: [
        { user_id: "u-1", user_name: "One", status: "GOING", plus_ones: 0 },
        { user_id: "u-2", user_name: "Two", status: "GOING", plus_ones: 0 },
      ],
      items: [
        { id: "i1", name: "A", is_purchased: true, purchased_by: "u-1", purchased_by_name: "One", price: 10.0 },
        { id: "i2", name: "B", is_purchased: true, purchased_by: "u-2", purchased_by_name: "Two", price: 10.0 },
      ],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(plan.canSettle, true);
    assert.equal(plan.transfers.length, 0);
  }

  // 11. Edge cases: no attendees or no expenses
  {
    const noAttendees = computeDinnerSettlement({
      rsvps: [{ user_id: "u-1", user_name: "One", status: "NOT_GOING", plus_ones: 0 }],
      items: [{ id: "i1", name: "A", is_purchased: true, purchased_by: "u-1", purchased_by_name: "One", price: 5 }],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(noAttendees.canSettle, false);
    assert.equal(noAttendees.cannotSettleReason, "NO_ATTENDEES");

    const noExpenses = computeDinnerSettlement({
      rsvps: [{ user_id: "u-1", user_name: "One", status: "GOING", plus_ones: 0 }],
      items: [{ id: "i1", name: "A", is_purchased: false, purchased_by: null, purchased_by_name: null, price: null }],
      mode: "DIRECT",
      organizerUserId: "u-1",
    });
    assert.equal(noExpenses.canSettle, false);
    assert.equal(noExpenses.cannotSettleReason, "NO_EXPENSES");
  }

  // 12. Deterministic fuzz test: 500 random dinners across DIRECT and ORGANIZER_PAYS
  {
    let seed = 421337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let trial = 0; trial < 500; trial++) {
      const nUsers = 2 + Math.floor(rand() * 9); // 2..10 users
      const rsvps = Array.from({ length: nUsers }, (_, i) => ({
        user_id: `u-${i}`,
        user_name: `User ${i}`,
        status: (rand() < 0.75 ? "GOING" : "NOT_GOING") as "GOING" | "NOT_GOING",
        plus_ones: Math.floor(rand() * 5), // 0..4
      }));
      // Ensure at least one attendee
      rsvps[0].status = "GOING";

      const nItems = 1 + Math.floor(rand() * 15);
      const items = Array.from({ length: nItems }, (_, i) => {
        const cents = Math.floor(rand() * 5000);
        return {
          id: `i-${i}`,
          name: `Item ${i}`,
          is_purchased: rand() < 0.85,
          purchased_by: `u-${Math.floor(rand() * nUsers)}`,
          purchased_by_name: null,
          price: cents / 100,
        };
      });

      const mode = trial % 2 === 0 ? "DIRECT" : "ORGANIZER_PAYS";
      const organizerUserId = `u-${Math.floor(rand() * nUsers)}`;
      const plan = computeDinnerSettlement({ rsvps, items, mode, organizerUserId });

      // Total shares === totalCents, net sums to 0
      assert.equal(plan.participants.reduce((s, p) => s + p.shareCents, 0), plan.totalCents);
      assert.equal(plan.participants.reduce((s, p) => s + p.netCents, 0), 0);

      // Verify applying transfers zeros out EVERY participant's balance
      const bal = new Map<string, number>(plan.participants.map((p) => [p.userId, p.netCents]));
      for (const tr of plan.transfers) {
        assert.ok(tr.amountCents > 0, `transfer must be positive: ${tr.amountCents}`);
        assert.notEqual(tr.fromUserId, tr.toUserId, "no self-transfers allowed");
        bal.set(tr.fromUserId, (bal.get(tr.fromUserId) ?? 0) + tr.amountCents);
        bal.set(tr.toUserId, (bal.get(tr.toUserId) ?? 0) - tr.amountCents);
      }
      for (const [uid, remaining] of bal.entries()) {
        assert.equal(remaining, 0, `trial ${trial} (${mode}): user ${uid} left with balance ${remaining}`);
      }

      if (mode === "DIRECT") {
        assert.ok(plan.transfers.length <= Math.max(0, plan.participants.length - 1));
      } else {
        for (const tr of plan.transfers) {
          assert.ok(
            tr.fromUserId === organizerUserId || tr.toUserId === organizerUserId,
            "ORGANIZER_PAYS transfers must involve organizer"
          );
        }
      }
    }
  }

  console.log("All 12 Küchenessen settlement test suites (incl. 500 fuzz trials) passed!");
}

runTests();
