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
        { id: undefined, user_id: "u-b", user_name: "B", status: "GOING", plus_ones: 0 } as any,
        { user_id: "u-c", user_name: "C", status: "NOT_GOING", plus_ones: 3 }, // plus ones ignored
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

    // Total 30 => 10 each. Org owes 10, Ben is owed 14, Clara owes 4.
    assert.equal(plan.effectiveMode, "ORGANIZER_PAYS");
    const orgToBen = plan.transfers.find((t) => t.fromUserId === "u-org" && t.toUserId === "u-b");
    const claraToOrg = plan.transfers.find((t) => t.fromUserId === "u-c" && t.toUserId === "u-org");
    assert.equal(orgToBen?.amountCents, 1400);
    assert.equal(claraToOrg?.amountCents, 400);
    assert.equal(plan.transfers.length, 2);
  }

  // 5. DIRECT mode minimizes transfers with multiple buyers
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

    // Total 30 => 10 each. One +14, Two -4, Three -10. Two direct transfers to One.
    assert.equal(plan.transfers.length, 2);
    assert.ok(plan.transfers.every((t) => t.toUserId === "u-1"));
    assert.equal(plan.transfers.reduce((s, t) => s + t.amountCents, 0), 1400);
  }

  // 6. Edge cases: no attendees or no expenses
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

  console.log("All 6 Küchenessen settlement test suites passed!");
}

runTests();
