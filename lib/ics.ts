import type { CalendarEntry, CalendarRecurrenceRule } from "@/types";

const DEFAULT_TIMED_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_EVENT_DURATION_MS = 60 * 60 * 1000; // 1 hour

/**
 * Escapes RFC 5545 TEXT values and strips CR/LF injection vectors.
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

/**
 * Sanitizes header-like single-line values (such as X-WR-CALNAME).
 */
function sanitizeSingleLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Folds an iCalendar content line at 75 UTF-8 octets per RFC 5545 §3.1.
 * Continuation lines begin with a single space and never split multi-byte characters.
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(current);
      current = " " + char;
      currentBytes = 1 + charBytes;
      limit = 75;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join("\r\n");
}

/**
 * Formats a Date as UTC iCalendar date-time (`YYYYMMDDTHHMMSSZ`).
 */
export function formatIcsDateTimeUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Formats a Date (UTC calendar day) as iCalendar DATE (`YYYYMMDD`).
 */
export function formatIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}`
  );
}

function parseDateSafe(raw: string | Date): Date {
  const d = raw instanceof Date ? new Date(raw.getTime()) : new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date value: ${String(raw)}`);
  }
  return d;
}

/**
 * Builds an RFC 5545 RRULE line for a recurrence rule, or null when NONE.
 */
export function buildIcsRrule(
  rule: CalendarRecurrenceRule,
  untilDate?: string | null,
  isAllDay?: boolean
): string | null {
  if (!rule || rule === "NONE") return null;

  const parts: string[] = [];
  switch (rule) {
    case "DAILY":
      parts.push("FREQ=DAILY");
      break;
    case "WEEKLY":
      parts.push("FREQ=WEEKLY");
      break;
    case "BIWEEKLY":
      parts.push("FREQ=WEEKLY", "INTERVAL=2");
      break;
    case "MONTHLY":
      parts.push("FREQ=MONTHLY");
      break;
    default:
      return null;
  }

  if (untilDate) {
    const clean = untilDate.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      const compact = clean.replace(/-/g, "");
      parts.push(isAllDay ? `UNTIL=${compact}` : `UNTIL=${compact}T235959Z`);
    }
  }

  return `RRULE:${parts.join(";")}`;
}

function computeSequence(updatedAt: string): number {
  const ms = new Date(updatedAt).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.floor(ms / 1000);
}

function buildDescription(entry: CalendarEntry, eventUrl?: string): string | null {
  const lines: string[] = [];
  if (entry.source === "DINNER") {
    if (typeof entry.going_count === "number") {
      lines.push(`Zusagen / Going: ${entry.going_count}`);
    }
    if (entry.created_by_name) {
      lines.push(`Host: ${entry.created_by_name}`);
    }
  }
  if (entry.description && entry.description.trim()) {
    if (lines.length > 0) lines.push("");
    lines.push(entry.description.trim());
  }
  if (eventUrl) {
    if (lines.length > 0) lines.push("");
    lines.push(eventUrl);
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

/**
 * Generates RFC 5545 VEVENT lines (already folded).
 */
export function buildVEventLines(
  entry: CalendarEntry,
  options?: { baseUrl?: string; now?: Date }
): string[] {
  const start = parseDateSafe(entry.starts_at);
  const updated = parseDateSafe(entry.updated_at);
  const stamp = options?.now ?? new Date();

  const lines: string[] = ["BEGIN:VEVENT"];
  lines.push(`UID:${sanitizeSingleLine(entry.uid)}@kartli`);
  lines.push(`DTSTAMP:${formatIcsDateTimeUtc(stamp)}`);
  lines.push(`LAST-MODIFIED:${formatIcsDateTimeUtc(updated)}`);
  lines.push(`SEQUENCE:${computeSequence(entry.updated_at)}`);

  if (entry.is_all_day) {
    const startDay = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
    );
    let endDay: Date;
    if (entry.ends_at) {
      const parsedEnd = parseDateSafe(entry.ends_at);
      const endUtcDay = new Date(
        Date.UTC(parsedEnd.getUTCFullYear(), parsedEnd.getUTCMonth(), parsedEnd.getUTCDate())
      );
      // RFC 5545 DTEND for VALUE=DATE is exclusive -> add 1 day
      endDay = new Date(endUtcDay.getTime() + 24 * 60 * 60 * 1000);
      if (endDay.getTime() <= startDay.getTime()) {
        endDay = new Date(startDay.getTime() + 24 * 60 * 60 * 1000);
      }
    } else {
      endDay = new Date(startDay.getTime() + 24 * 60 * 60 * 1000);
    }
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(startDay)}`);
    lines.push(`DTEND;VALUE=DATE:${formatIcsDate(endDay)}`);
  } else {
    const defaultDuration =
      entry.source === "DINNER" ? DEFAULT_TIMED_DURATION_MS : DEFAULT_EVENT_DURATION_MS;
    let end = entry.ends_at
      ? parseDateSafe(entry.ends_at)
      : new Date(start.getTime() + defaultDuration);
    if (end.getTime() < start.getTime()) {
      end = new Date(start.getTime() + defaultDuration);
    }
    lines.push(`DTSTART:${formatIcsDateTimeUtc(start)}`);
    lines.push(`DTEND:${formatIcsDateTimeUtc(end)}`);
  }

  const rrule = buildIcsRrule(entry.recurrence_rule, entry.recurrence_until, entry.is_all_day);
  if (rrule) {
    lines.push(rrule);
  }

  const titlePrefix = entry.source === "DINNER" ? "Küchenessen: " : "";
  const summary = entry.title.toLowerCase().startsWith("küchenessen")
    ? entry.title
    : `${titlePrefix}${entry.title}`;
  lines.push(`SUMMARY:${escapeIcsText(summary)}`);

  const eventUrl = options?.baseUrl
    ? entry.source === "DINNER"
      ? `${options.baseUrl.replace(/\/$/, "")}/kitchen/${entry.kitchen_id}?tab=board`
      : `${options.baseUrl.replace(/\/$/, "")}/kitchen/${entry.kitchen_id}?tab=calendar`
    : undefined;

  const description = buildDescription(entry, eventUrl);
  if (description) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  }

  if (entry.location && entry.location.trim()) {
    lines.push(`LOCATION:${escapeIcsText(entry.location.trim())}`);
  }

  if (eventUrl) {
    lines.push(`URL:${sanitizeSingleLine(eventUrl)}`);
  }

  lines.push(`CATEGORIES:${entry.category}`);
  lines.push("STATUS:CONFIRMED");
  lines.push("END:VEVENT");

  return lines.map(foldIcsLine);
}

/**
 * Builds a complete RFC 5545 VCALENDAR string for a kitchen feed or single-event export.
 */
export function generateIcsCalendar(params: {
  calendarName: string;
  entries: CalendarEntry[];
  baseUrl?: string;
  now?: Date;
}): string {
  const calName = sanitizeSingleLine(params.calendarName) || "kartli Calendar";
  const headerLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//kartli//Kitchen Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ].map(foldIcsLine);

  const eventLines = params.entries.flatMap((entry) =>
    buildVEventLines(entry, { baseUrl: params.baseUrl, now: params.now })
  );

  return [...headerLines, ...eventLines, "END:VCALENDAR", ""].join("\r\n");
}

export interface ExpandedCalendarOccurrence {
  entry: CalendarEntry;
  occurrenceStart: Date;
  occurrenceEnd: Date | null;
  key: string;
}

/**
 * Expands recurring and non-recurring calendar entries into concrete occurrences
 * overlapping `[rangeStart, rangeEnd]`. Safe for both month grids and agenda lists.
 */
export function expandCalendarEntriesInRange(
  entries: CalendarEntry[],
  rangeStart: Date,
  rangeEnd: Date,
  maxOccurrencesPerEntry: number = 120
): ExpandedCalendarOccurrence[] {
  const result: ExpandedCalendarOccurrence[] = [];
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  for (const entry of entries) {
    const start = new Date(entry.starts_at);
    if (Number.isNaN(start.getTime())) continue;

    const end = entry.ends_at ? new Date(entry.ends_at) : null;
    const durationMs =
      end && !Number.isNaN(end.getTime()) && end.getTime() >= start.getTime()
        ? end.getTime() - start.getTime()
        : 0;

    let untilMs: number | null = null;
    if (entry.recurrence_until) {
      const parsedUntil = new Date(`${entry.recurrence_until.slice(0, 10)}T23:59:59.999Z`);
      if (!Number.isNaN(parsedUntil.getTime())) {
        untilMs = parsedUntil.getTime();
      }
    }

    const pushIfInRange = (occStart: Date) => {
      const occStartMs = occStart.getTime();
      const occEndMs = occStartMs + durationMs;
      if (occEndMs >= rangeStartMs && occStartMs <= rangeEndMs) {
        result.push({
          entry,
          occurrenceStart: occStart,
          occurrenceEnd: end ? new Date(occEndMs) : null,
          key: `${entry.uid}:${occStart.toISOString()}`,
        });
      }
    };

    if (!entry.recurrence_rule || entry.recurrence_rule === "NONE") {
      pushIfInRange(start);
      continue;
    }

    let cursor = new Date(start.getTime());
    let count = 0;

    while (count < maxOccurrencesPerEntry) {
      const cursorMs = cursor.getTime();
      if (cursorMs > rangeEndMs) break;
      if (untilMs !== null && cursorMs > untilMs) break;

      pushIfInRange(new Date(cursorMs));
      count++;

      switch (entry.recurrence_rule) {
        case "DAILY":
          cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
          break;
        case "WEEKLY":
          cursor = new Date(cursor.getTime() + 7 * 24 * 60 * 60 * 1000);
          break;
        case "BIWEEKLY":
          cursor = new Date(cursor.getTime() + 14 * 24 * 60 * 60 * 1000);
          break;
        case "MONTHLY": {
          const next = new Date(cursor.getTime());
          const day = start.getUTCDate();
          next.setUTCDate(1);
          next.setUTCMonth(next.getUTCMonth() + 1);
          const daysInMonth = new Date(
            Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)
          ).getUTCDate();
          next.setUTCDate(Math.min(day, daysInMonth));
          cursor = next;
          break;
        }
        default:
          count = maxOccurrencesPerEntry;
          break;
      }
    }
  }

  result.sort((a, b) => a.occurrenceStart.getTime() - b.occurrenceStart.getTime());
  return result;
}
