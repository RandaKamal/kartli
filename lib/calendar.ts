import { pool } from "@/lib/db";
import type {
  CalendarEntry,
  CalendarEventCategory,
  CalendarRecurrenceRule,
  KitchenCalendarEvent,
  KitchenDinnerWithDetails,
} from "@/types";

const VALID_CATEGORIES = new Set<CalendarEventCategory>([
  "GENERAL",
  "CLEANING",
  "TRASH",
  "GUESTS",
  "AWAY",
  "BIRTHDAY",
]);

const VALID_RECURRENCE = new Set<CalendarRecurrenceRule>([
  "NONE",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
]);

function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function toDateOnly(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function mapEventRow(row: any): KitchenCalendarEvent {
  return {
    id: row.id,
    kitchen_id: row.kitchen_id,
    created_by: row.created_by ?? null,
    created_by_name: row.created_by_name ?? null,
    updated_by: row.updated_by ?? null,
    updated_by_name: row.updated_by_name ?? null,
    title: row.title,
    description: row.description ?? null,
    location: row.location ?? null,
    category: (VALID_CATEGORIES.has(row.category) ? row.category : "GENERAL") as CalendarEventCategory,
    is_all_day: Boolean(row.is_all_day),
    starts_at: toIso(row.starts_at)!,
    ends_at: toIso(row.ends_at),
    recurrence_rule: (VALID_RECURRENCE.has(row.recurrence_rule)
      ? row.recurrence_rule
      : "NONE") as CalendarRecurrenceRule,
    recurrence_until: toDateOnly(row.recurrence_until),
    created_at: toIso(row.created_at)!,
    updated_at: toIso(row.updated_at)!,
  };
}

/**
 * Fetches all adaptive calendar events for a kitchen.
 */
export async function getKitchenCalendarEvents(
  kitchenId: string
): Promise<KitchenCalendarEvent[]> {
  const { rows } = await pool.query<any>(
    `SELECT
       e.id,
       e.kitchen_id,
       e.created_by,
       COALESCE(km_c.kitchen_display_name, u_c.username) AS created_by_name,
       e.updated_by,
       COALESCE(km_u.kitchen_display_name, u_u.username) AS updated_by_name,
       e.title,
       e.description,
       e.location,
       e.category,
       e.is_all_day,
       e.starts_at,
       e.ends_at,
       e.recurrence_rule,
       e.recurrence_until,
       e.created_at,
       e.updated_at
     FROM kitchen_calendar_events e
     LEFT JOIN kitchen_members km_c
       ON km_c.kitchen_id = e.kitchen_id AND km_c.user_id = e.created_by
     LEFT JOIN users u_c ON u_c.id = e.created_by
     LEFT JOIN kitchen_members km_u
       ON km_u.kitchen_id = e.kitchen_id AND km_u.user_id = e.updated_by
     LEFT JOIN users u_u ON u_u.id = e.updated_by
     WHERE e.kitchen_id = $1
     ORDER BY e.starts_at ASC, e.created_at ASC`,
    [kitchenId]
  );

  return rows.map(mapEventRow);
}

/**
 * Projects regular calendar events and scheduled (non-archived) Küchenessen dinners
 * into a single unified list.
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

export async function createCalendarEvent(params: {
  kitchenId: string;
  userId: string;
  title: string;
  description?: string | null;
  location?: string | null;
  category?: CalendarEventCategory;
  isAllDay?: boolean;
  startsAt: string;
  endsAt?: string | null;
  recurrenceRule?: CalendarRecurrenceRule;
  recurrenceUntil?: string | null;
}): Promise<KitchenCalendarEvent> {
  const title = params.title.trim();
  if (!title) throw new Error("Title is required.");
  if (title.length > 255) throw new Error("Title cannot exceed 255 characters.");

  const category = params.category && VALID_CATEGORIES.has(params.category) ? params.category : "GENERAL";
  const recurrenceRule =
    params.recurrenceRule && VALID_RECURRENCE.has(params.recurrenceRule)
      ? params.recurrenceRule
      : "NONE";

  const startsAt = new Date(params.startsAt);
  if (Number.isNaN(startsAt.getTime())) throw new Error("Invalid start date.");

  let endsAt: Date | null = null;
  if (params.endsAt && params.endsAt.trim()) {
    endsAt = new Date(params.endsAt);
    if (Number.isNaN(endsAt.getTime())) throw new Error("Invalid end date.");
    if (endsAt.getTime() < startsAt.getTime()) {
      throw new Error("End time must be after start time.");
    }
  }

  const recurrenceUntil =
    recurrenceRule !== "NONE" && params.recurrenceUntil?.trim()
      ? params.recurrenceUntil.trim().slice(0, 10)
      : null;

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO kitchen_calendar_events (
       kitchen_id, created_by, updated_by, title, description, location,
       category, is_all_day, starts_at, ends_at, recurrence_rule, recurrence_until,
       created_at, updated_at
     )
     VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), now())
     RETURNING id`,
    [
      params.kitchenId,
      params.userId,
      title,
      params.description?.trim() || null,
      params.location?.trim()?.slice(0, 255) || null,
      category,
      Boolean(params.isAllDay),
      startsAt.toISOString(),
      endsAt ? endsAt.toISOString() : null,
      recurrenceRule,
      recurrenceUntil,
    ]
  );

  const createdId = rows[0].id;
  const all = await getKitchenCalendarEvents(params.kitchenId);
  const created = all.find((e) => e.id === createdId);
  if (!created) throw new Error("Failed to load created calendar event.");
  return created;
}

export async function updateCalendarEvent(params: {
  kitchenId: string;
  eventId: string;
  userId: string;
  title?: string;
  description?: string | null;
  location?: string | null;
  category?: CalendarEventCategory;
  isAllDay?: boolean;
  startsAt?: string;
  endsAt?: string | null;
  recurrenceRule?: CalendarRecurrenceRule;
  recurrenceUntil?: string | null;
}): Promise<void> {
  const { rows: existingRows } = await pool.query<any>(
    `SELECT starts_at, ends_at, recurrence_rule
     FROM kitchen_calendar_events
     WHERE id = $1 AND kitchen_id = $2`,
    [params.eventId, params.kitchenId]
  );
  if (existingRows.length === 0) {
    throw new Error("Calendar event not found.");
  }

  const existing = existingRows[0];
  const fields: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (params.title !== undefined) {
    const clean = params.title.trim();
    if (!clean) throw new Error("Title cannot be empty.");
    fields.push(`title = $${idx++}`);
    values.push(clean.slice(0, 255));
  }
  if (params.description !== undefined) {
    fields.push(`description = $${idx++}`);
    values.push(params.description?.trim() || null);
  }
  if (params.location !== undefined) {
    fields.push(`location = $${idx++}`);
    values.push(params.location?.trim()?.slice(0, 255) || null);
  }
  if (params.category !== undefined) {
    const cat = VALID_CATEGORIES.has(params.category) ? params.category : "GENERAL";
    fields.push(`category = $${idx++}`);
    values.push(cat);
  }
  if (params.isAllDay !== undefined) {
    fields.push(`is_all_day = $${idx++}`);
    values.push(Boolean(params.isAllDay));
  }

  const nextStart =
    params.startsAt !== undefined ? new Date(params.startsAt) : new Date(existing.starts_at);
  if (Number.isNaN(nextStart.getTime())) throw new Error("Invalid start date.");

  let nextEnd: Date | null = existing.ends_at ? new Date(existing.ends_at) : null;
  if (params.endsAt !== undefined) {
    if (!params.endsAt || !params.endsAt.trim()) {
      nextEnd = null;
    } else {
      nextEnd = new Date(params.endsAt);
      if (Number.isNaN(nextEnd.getTime())) throw new Error("Invalid end date.");
    }
  }
  if (nextEnd && nextEnd.getTime() < nextStart.getTime()) {
    throw new Error("End time must be after start time.");
  }

  if (params.startsAt !== undefined) {
    fields.push(`starts_at = $${idx++}`);
    values.push(nextStart.toISOString());
  }
  if (params.endsAt !== undefined) {
    fields.push(`ends_at = $${idx++}`);
    values.push(nextEnd ? nextEnd.toISOString() : null);
  }

  const nextRule: CalendarRecurrenceRule =
    params.recurrenceRule !== undefined
      ? VALID_RECURRENCE.has(params.recurrenceRule)
        ? params.recurrenceRule
        : "NONE"
      : existing.recurrence_rule;

  if (params.recurrenceRule !== undefined) {
    fields.push(`recurrence_rule = $${idx++}`);
    values.push(nextRule);
  }
  if (params.recurrenceUntil !== undefined || nextRule === "NONE") {
    const cleanUntil =
      nextRule !== "NONE" && params.recurrenceUntil?.trim()
        ? params.recurrenceUntil.trim().slice(0, 10)
        : null;
    fields.push(`recurrence_until = $${idx++}`);
    values.push(cleanUntil);
  }

  fields.push(`updated_by = $${idx++}`);
  values.push(params.userId);
  fields.push(`updated_at = now()`);
  values.push(params.eventId, params.kitchenId);

  const res = await pool.query(
    `UPDATE kitchen_calendar_events
     SET ${fields.join(", ")}
     WHERE id = $${idx++} AND kitchen_id = $${idx}`,
    values
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new Error("Calendar event not found.");
  }
}

export async function deleteCalendarEvent(
  kitchenId: string,
  eventId: string
): Promise<void> {
  const res = await pool.query(
    `DELETE FROM kitchen_calendar_events WHERE id = $1 AND kitchen_id = $2`,
    [eventId, kitchenId]
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new Error("Calendar event not found.");
  }
}

/**
 * Looks up a kitchen and its projected calendar entries by read-only `calendar_token`.
 * Returns null if the token is invalid.
 */
export async function getCalendarFeedByToken(
  token: string
): Promise<{
  kitchenId: string;
  kitchenName: string;
  entries: CalendarEntry[];
} | null> {
  const clean = token.trim();
  if (!clean || clean.length < 16 || clean.length > 128) return null;

  const { rows: kitchenRows } = await pool.query<{ id: string; name: string }>(
    `SELECT id, name FROM kitchens WHERE calendar_token = $1`,
    [clean]
  );
  if (kitchenRows.length === 0) return null;

  const { id: kitchenId, name: kitchenName } = kitchenRows[0];

  const [eventsRes, dinnersRes] = await Promise.all([
    pool.query<any>(
      `SELECT
         e.id, e.kitchen_id, e.created_by, e.updated_by,
         e.title, e.description, e.location, e.category,
         e.is_all_day, e.starts_at, e.ends_at,
         e.recurrence_rule, e.recurrence_until,
         e.created_at, e.updated_at
       FROM kitchen_calendar_events e
       WHERE e.kitchen_id = $1
       ORDER BY e.starts_at ASC`,
      [kitchenId]
    ),
    pool.query<any>(
      `SELECT
         d.id,
         d.kitchen_id,
         d.created_by,
         COALESCE(km.kitchen_display_name, u.username) AS created_by_name,
         d.title,
         d.description,
         d.event_date,
         d.status,
         d.updated_at,
         COALESCE((
           SELECT SUM(1 + r.plus_ones)::int
           FROM kitchen_dinner_rsvps r
           WHERE r.dinner_id = d.id AND r.status = 'GOING'
         ), 0) AS going_count
       FROM kitchen_dinners d
       LEFT JOIN kitchen_members km
         ON km.kitchen_id = d.kitchen_id AND km.user_id = d.created_by
       LEFT JOIN users u ON u.id = d.created_by
       WHERE d.kitchen_id = $1
         AND d.event_date IS NOT NULL
         AND d.status != 'ARCHIVED'
       ORDER BY d.event_date ASC`,
      [kitchenId]
    ),
  ]);

  const eventEntries: CalendarEntry[] = eventsRes.rows.map((ev) => ({
    uid: `event-${ev.id}`,
    source: "EVENT",
    id: ev.id,
    kitchen_id: ev.kitchen_id,
    title: ev.title,
    description: ev.description ?? null,
    location: ev.location ?? null,
    category: (VALID_CATEGORIES.has(ev.category) ? ev.category : "GENERAL") as CalendarEventCategory,
    is_all_day: Boolean(ev.is_all_day),
    starts_at: toIso(ev.starts_at)!,
    ends_at: toIso(ev.ends_at),
    recurrence_rule: (VALID_RECURRENCE.has(ev.recurrence_rule)
      ? ev.recurrence_rule
      : "NONE") as CalendarRecurrenceRule,
    recurrence_until: toDateOnly(ev.recurrence_until),
    created_by: ev.created_by ?? null,
    updated_at: toIso(ev.updated_at)!,
  }));

  const dinnerEntries: CalendarEntry[] = dinnersRes.rows.map((d) => ({
    uid: `dinner-${d.id}`,
    source: "DINNER",
    id: d.id,
    kitchen_id: d.kitchen_id,
    title: d.title,
    description: d.description ?? null,
    location: null,
    category: "DINNER",
    is_all_day: false,
    starts_at: toIso(d.event_date)!,
    ends_at: null,
    recurrence_rule: "NONE",
    recurrence_until: null,
    created_by: d.created_by ?? null,
    created_by_name: d.created_by_name ?? null,
    dinner_status: d.status,
    going_count: Number(d.going_count) || 0,
    updated_at: toIso(d.updated_at)!,
  }));

  return {
    kitchenId,
    kitchenName,
    entries: [...eventEntries, ...dinnerEntries].sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    ),
  };
}
