import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCalendarFeedByToken } from "@/lib/calendar";
import { generateIcsCalendar } from "@/lib/ics";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const feed = await getCalendarFeedByToken(token);

  if (!feed) {
    return new NextResponse("Calendar feed not found.", { status: 404 });
  }

  const singleUid = request.nextUrl.searchParams.get("entry")?.trim();
  const entries = singleUid
    ? feed.entries.filter((e) => e.uid === singleUid)
    : feed.entries;

  if (singleUid && entries.length === 0) {
    return new NextResponse("Calendar entry not found.", { status: 404 });
  }

  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const baseUrl = host ? `${proto}://${host}` : undefined;

  const icsBody = generateIcsCalendar({
    calendarName: `${feed.kitchenName} – kartli`,
    entries,
    baseUrl,
  });

  const fingerprintSource = [
    feed.kitchenId,
    feed.kitchenName,
    ...entries.map((e) => `${e.uid}:${e.updated_at}`),
  ].join("|");
  const etag = `"${createHash("sha1").update(fingerprintSource).digest("hex").slice(0, 16)}"`;

  const slug =
    feed.kitchenName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "kitchen";
  const filename = singleUid ? `${slug}-${singleUid}.ics` : `${slug}-calendar.ics`;
  const disposition = singleUid ? "attachment" : "inline";

  return new NextResponse(icsBody, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `${disposition}; filename="${filename}"`,
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      ETag: etag,
    },
  });
}
