import assert from "node:assert/strict";
import {
  buildIcsRrule,
  escapeIcsText,
  expandCalendarEntriesInRange,
  foldIcsLine,
  generateIcsCalendar,
} from "@/lib/ics";
import type { CalendarEntry } from "@/types";

// 1. Escaping & CRLF injection protection
assert.equal(
  escapeIcsText("Hello, world; test\\path\r\nLine 2\nLine 3"),
  "Hello\\, world\\; test\\\\path\\nLine 2\\nLine 3"
);

// 2. Line folding with UTF-8 multi-byte characters (75-octet limit)
const longSummary = "SUMMARY:Küchenessen mit Käsespätzle, Salat, Getränken und großen Überraschungen für alle";
const folded = foldIcsLine(longSummary);
const foldedLines = folded.split("\r\n");
assert.ok(foldedLines.length > 1, "Long line should fold into multiple lines");
for (const l of foldedLines) {
  assert.ok(Buffer.byteLength(l, "utf8") <= 75, `Line exceeded 75 bytes: ${Buffer.byteLength(l, "utf8")}`);
}
assert.ok(foldedLines[1].startsWith(" "), "Continuation line must start with a single space");

// 3. RRULE generation
assert.equal(buildIcsRrule("NONE"), null);
assert.equal(buildIcsRrule("DAILY"), "RRULE:FREQ=DAILY");
assert.equal(buildIcsRrule("WEEKLY", "2027-01-31", true), "RRULE:FREQ=WEEKLY;UNTIL=20270131");
assert.equal(
  buildIcsRrule("BIWEEKLY", "2027-06-01", false),
  "RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270601T235959Z"
);
assert.equal(buildIcsRrule("MONTHLY"), "RRULE:FREQ=MONTHLY");

// 4. Full VCALENDAR output for timed dinner + all-day recurring event
const entries: CalendarEntry[] = [
  {
    uid: "dinner-123",
    source: "DINNER",
    id: "123",
    kitchen_id: "k1",
    title: "Pasta Night",
    description: "Bring parmesan",
    location: null,
    category: "DINNER",
    is_all_day: false,
    starts_at: "2026-12-28T18:00:00.000Z",
    ends_at: null,
    recurrence_rule: "NONE",
    recurrence_until: null,
    created_by: "u1",
    created_by_name: "Alex",
    dinner_status: "OPEN",
    going_count: 4,
    updated_at: "2026-12-26T12:00:00.000Z",
  },
  {
    uid: "event-456",
    source: "EVENT",
    id: "456",
    kitchen_id: "k1",
    title: "Müllabfuhr (Gelber Sack)",
    description: "Vor 7 Uhr rausstellen",
    location: "Hof",
    category: "TRASH",
    is_all_day: true,
    starts_at: "2026-12-29T00:00:00.000Z",
    ends_at: "2026-12-29T00:00:00.000Z",
    recurrence_rule: "BIWEEKLY",
    recurrence_until: "2027-02-01",
    created_by: "u2",
    created_by_name: "Sam",
    updated_at: "2026-12-26T12:05:00.000Z",
  },
];

const ics = generateIcsCalendar({
  calendarName: "WG Hauptstr.\r\nInjected",
  entries,
  baseUrl: "https://kartli.example.com",
  now: new Date("2026-12-26T14:00:00.000Z"),
});

assert.ok(ics.includes("BEGIN:VCALENDAR\r\n"));
assert.ok(ics.includes("END:VCALENDAR\r\n"));
assert.ok(ics.includes("UID:dinner-123@kartli\r\n"));
assert.ok(ics.includes("UID:event-456@kartli\r\n"));
assert.ok(ics.includes("SUMMARY:Küchenessen: Pasta Night\r\n"));
assert.ok(ics.includes("DTSTART:20261228T180000Z\r\n"));
assert.ok(ics.includes("DTEND:20261228T200000Z\r\n")); // default 2h dinner duration
assert.ok(ics.includes("DTSTART;VALUE=DATE:20261229\r\n"));
assert.ok(ics.includes("DTEND;VALUE=DATE:20261230\r\n")); // exclusive end date
assert.ok(ics.includes("RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270201\r\n"));
assert.ok(ics.includes("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n"));
assert.ok(!ics.includes("\r\nInjected"), "Header injection must be sanitized");

// Ensure SEQUENCE strictly increases on update
const updatedEntries = [{ ...entries[0], updated_at: "2026-12-26T12:00:10.000Z" }];
const icsUpdated = generateIcsCalendar({
  calendarName: "WG",
  entries: updatedEntries,
});
const seqOld = Number(ics.match(/SEQUENCE:(\d+)/)?.[1]);
const seqNew = Number(icsUpdated.match(/SEQUENCE:(\d+)/)?.[1]);
assert.ok(seqNew > seqOld, `Expected SEQUENCE to increase (${seqNew} > ${seqOld})`);

// 5. Recurrence expansion in range
const expanded = expandCalendarEntriesInRange(
  entries,
  new Date("2026-12-01T00:00:00.000Z"),
  new Date("2027-01-31T23:59:59.999Z")
);
const trashOccurrences = expanded.filter((o) => o.entry.id === "456");
// Dec 29, Jan 12, Jan 26
assert.equal(trashOccurrences.length, 3, `Expected 3 biweekly occurrences, got ${trashOccurrences.length}`);

// 6. Monthly end-of-month clamping (Jan 31 -> Feb 28 -> Mar 31)
const monthlyEntry: CalendarEntry = {
  ...entries[1],
  id: "m1",
  uid: "event-m1",
  starts_at: "2027-01-31T00:00:00.000Z",
  ends_at: "2027-01-31T00:00:00.000Z",
  recurrence_rule: "MONTHLY",
  recurrence_until: "2027-04-05",
};
const monthlyOcc = expandCalendarEntriesInRange(
  [monthlyEntry],
  new Date("2027-01-01T00:00:00.000Z"),
  new Date("2027-04-30T23:59:59.999Z")
);
assert.deepEqual(
  monthlyOcc.map((o) => o.occurrenceStart.toISOString().slice(0, 10)),
  ["2027-01-31", "2027-02-28", "2027-03-31"]
);

console.log("✅ All ICS generator & recurrence tests passed!");
