"use server";

import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUserMembership } from "@/lib/kitchen";
import { getDinnerById, updateDinner } from "@/lib/dinner";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getKitchenCalendarEvents,
  updateCalendarEvent,
} from "@/lib/calendar";
import type {
  CalendarEventCategory,
  CalendarRecurrenceRule,
  KitchenCalendarEvent,
} from "@/types";

const categorySchema = z.enum([
  "GENERAL",
  "CLEANING",
  "TRASH",
  "GUESTS",
  "AWAY",
  "BIRTHDAY",
]);

const recurrenceSchema = z.enum([
  "NONE",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
]);

const createEventSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(255),
  description: z.string().max(4000).nullable().optional(),
  location: z.string().max(255).nullable().optional(),
  category: categorySchema.optional(),
  isAllDay: z.boolean().optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().nullable().optional(),
  recurrenceRule: recurrenceSchema.optional(),
  recurrenceUntil: z.string().nullable().optional(),
});

const updateEventSchema = createEventSchema.partial();

async function requireMembership(kitchenId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("You must be logged in.");
  const membership = await getUserMembership(kitchenId, session.user.id);
  if (!membership) throw new Error("You are not a member of this kitchen.");
  return { userId: session.user.id, membership };
}

export async function createCalendarEventAction(
  kitchenId: string,
  input: {
    title: string;
    description?: string | null;
    location?: string | null;
    category?: CalendarEventCategory;
    isAllDay?: boolean;
    startsAt: string;
    endsAt?: string | null;
    recurrenceRule?: CalendarRecurrenceRule;
    recurrenceUntil?: string | null;
  }
): Promise<KitchenCalendarEvent[]> {
  const { userId } = await requireMembership(kitchenId);
  const parsed = createEventSchema.parse(input);
  await createCalendarEvent({
    kitchenId,
    userId,
    ...parsed,
  });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenCalendarEvents(kitchenId);
}

export async function updateCalendarEventAction(
  kitchenId: string,
  eventId: string,
  input: {
    title?: string;
    description?: string | null;
    location?: string | null;
    category?: CalendarEventCategory;
    isAllDay?: boolean;
    startsAt?: string;
    endsAt?: string | null;
    recurrenceRule?: CalendarRecurrenceRule;
    recurrenceUntil?: string | null;
  }
): Promise<KitchenCalendarEvent[]> {
  const { userId } = await requireMembership(kitchenId);
  const parsed = updateEventSchema.parse(input);
  await updateCalendarEvent({
    kitchenId,
    eventId,
    userId,
    ...parsed,
  });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenCalendarEvents(kitchenId);
}

export async function deleteCalendarEventAction(
  kitchenId: string,
  eventId: string
): Promise<KitchenCalendarEvent[]> {
  await requireMembership(kitchenId);
  await deleteCalendarEvent(kitchenId, eventId);
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenCalendarEvents(kitchenId);
}

/**
 * Removes a Küchenessen event from the calendar by clearing `event_date`
 * while preserving the dinner, shopping list, and settlements.
 * Restricted to the dinner host or a kitchen admin.
 */
export async function removeDinnerFromCalendarAction(
  kitchenId: string,
  dinnerId: string
): Promise<void> {
  const { userId, membership } = await requireMembership(kitchenId);
  const dinner = await getDinnerById(kitchenId, dinnerId);
  if (!dinner) throw new Error("Dinner not found.");

  const isPrivileged = membership.role === "ADMIN" || dinner.created_by === userId;
  if (!isPrivileged) {
    throw new Error("Only the host or a kitchen admin can remove a Küchenessen event.");
  }

  await updateDinner({
    kitchenId,
    dinnerId,
    eventDate: null,
  });
  revalidatePath(`/kitchen/${kitchenId}`);
}
