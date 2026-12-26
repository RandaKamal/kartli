import { auth } from "@/auth";
import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import {
  getKitchenById,
  getUserMembership,
  getKitchenMembersWithUsers,
  ensureKitchenCalendarToken,
} from "@/lib/kitchen";
import { getPantryItems, getShoppingListItems, getKitchenCheckoutCounts } from "@/lib/pantry";
import { getUserHasCompletedTour } from "@/lib/auth-service";
import { getKitchenStats } from "@/lib/actions/stats";
import { getKitchenDinners } from "@/lib/dinner";
import { getKitchenCalendarEvents } from "@/lib/calendar";
import { KitchenSpaceView } from "@/components/KitchenSpaceView";

export default async function KitchenPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const [{ id }, session, headerList, resolvedSearchParams] = await Promise.all([
    params,
    auth(),
    headers(),
    searchParams ? searchParams : Promise.resolve(undefined),
  ]);

  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=/kitchen/${id}`);
  }

  const initialTab = resolvedSearchParams?.tab || "kitchen";

  // Concurrent execution of all primary data queries via Promise.all
  const [
    membership,
    kitchen,
    pantryItems,
    shoppingListItems,
    initialPulseStats,
    members,
    hasCompletedTour,
    checkoutCounts,
    dinners,
    calendarEvents,
  ] = await Promise.all([
    getUserMembership(id, session.user.id),
    getKitchenById(id),
    getPantryItems(id),
    getShoppingListItems(id),
    initialTab === "pulse"
      ? getKitchenStats(id, session.user.id).catch(() => undefined)
      : Promise.resolve(undefined),
    getKitchenMembersWithUsers(id),
    getUserHasCompletedTour(session.user.id),
    getKitchenCheckoutCounts(id).catch(() => ({ pending: 0, total: 0 })),
    getKitchenDinners(id).catch((err) => {
      console.error("Failed to load kitchen dinners:", err);
      return [];
    }),
    getKitchenCalendarEvents(id).catch((err) => {
      console.error("Failed to load kitchen calendar events:", err);
      return [];
    }),
  ]);

  if (!membership) {
    redirect("/");
  }

  if (!kitchen) {
    notFound();
  }

  const calendarToken =
    kitchen.calendar_token ||
    (await ensureKitchenCalendarToken(id).catch(() => ""));

  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "";
  const protocol = headerList.get("x-forwarded-proto") || "http";
  const baseUrl = host ? `${protocol}://${host}` : "";

  const preferredCurrency = session.user.preferred_currency || "EUR";

  return (
    <KitchenSpaceView
      kitchen={kitchen}
      membership={membership}
      members={members}
      pantryItems={pantryItems}
      shoppingListItems={shoppingListItems}
      initialPulseStats={initialPulseStats}
      currentUserId={session.user.id}
      user={{ id: session.user.id, has_completed_tour: hasCompletedTour }}
      preferredCurrency={preferredCurrency}
      userPreferredCurrency={preferredCurrency}
      baseUrl={baseUrl}
      initialTab={initialTab}
      pendingKitchenCheckoutsCount={checkoutCounts.pending}
      totalKitchenCheckoutsCount={checkoutCounts.total}
      dinners={dinners}
      calendarEvents={calendarEvents}
      calendarToken={calendarToken}
    />
  );
}
