import type {
  CalendarEntry,
  KitchenCalendarEvent,
  KitchenDinnerWithDetails,
} from "@/types";

/**
 * Pure helper (client & server safe) that projects regular calendar events
 * and scheduled (non-archived) Küchenessen dinners into a single unified list.
 */
export function buildCalendarEntries(
  events: KitchenCalendarEvent[],
  dinners: KitchenDinnerWithDetails[]
): CalendarEntry[] {
  const eventEntries: CalendarEntry[] = events.map((ev) => ({
    uid: `event-${ev.id}`,
    source: "EVENT",
    id: ev.id,
    kitchen_id: ev.kitchen_id,
    title: ev.title,
    description: ev.description,
    location: ev.location,
    category: ev.category,
    is_all_day: ev.is_all_day,
    starts_at: ev.starts_at,
    ends_at: ev.ends_at,
    recurrence_rule: ev.recurrence_rule,
    recurrence_until: ev.recurrence_until,
    created_by: ev.created_by,
    created_by_name: ev.created_by_name ?? null,
    updated_at: ev.updated_at,
  }));

  const dinnerEntries: CalendarEntry[] = dinners
    .filter((d) => Boolean(d.event_date) && d.status !== "ARCHIVED")
    .map((d) => {
      const goingCount = d.rsvps
        .filter((r) => r.status === "GOING")
        .reduce((sum, r) => sum + 1 + (Number(r.plus_ones) || 0), 0);

      return {
        uid: `dinner-${d.id}`,
        source: "DINNER",
        id: d.id,
        kitchen_id: d.kitchen_id,
        title: d.title,
        description: d.description,
        location: null,
        category: "DINNER",
        is_all_day: false,
        starts_at: d.event_date!,
        ends_at: null,
        recurrence_rule: "NONE",
        recurrence_until: null,
        created_by: d.created_by,
        created_by_name: d.created_by_name ?? null,
        dinner_status: d.status,
        going_count: goingCount,
        updated_at: d.updated_at,
      };
    });

  return [...eventEntries, ...dinnerEntries].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  );
}
