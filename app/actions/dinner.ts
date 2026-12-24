"use server";

import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { getUserMembership } from "@/lib/kitchen";
import { pool } from "@/lib/db";
import {
  addDinnerItem,
  archiveDinner,
  createDinner,
  deleteDinner,
  getDinnerById,
  getKitchenDinners,
  removeDinnerItem,
  reopenDinner,
  settleDinner,
  toggleSettlementPaid,
  updateDinner,
  updateDinnerItem,
  upsertDinnerRsvp,
} from "@/lib/dinner";
import type {
  DinnerRsvpStatus,
  DinnerSettlementMode,
  KitchenDinnerWithDetails,
} from "@/types";

async function requireMembership(kitchenId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("You must be logged in.");
  const membership = await getUserMembership(kitchenId, session.user.id);
  if (!membership) throw new Error("You are not a member of this kitchen.");
  return { userId: session.user.id, membership, preferredCurrency: session.user.preferred_currency || "EUR" };
}

async function requireOrganizerOrAdmin(kitchenId: string, dinnerId: string) {
  const ctx = await requireMembership(kitchenId);
  const dinner = await getDinnerById(kitchenId, dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  const isPrivileged = ctx.membership.role === "ADMIN" || dinner.created_by === ctx.userId;
  if (!isPrivileged) {
    throw new Error("Only the organizer or a kitchen admin can perform this action.");
  }
  return { ...ctx, dinner };
}

export async function getKitchenDinnersAction(
  kitchenId: string
): Promise<KitchenDinnerWithDetails[]> {
  await requireMembership(kitchenId);
  return await getKitchenDinners(kitchenId);
}

export async function createDinnerAction(
  kitchenId: string,
  input: {
    title: string;
    description?: string | null;
    eventDate?: string | null;
    currency?: string;
    settlementMode?: DinnerSettlementMode;
  }
): Promise<KitchenDinnerWithDetails[]> {
  const { userId, preferredCurrency } = await requireMembership(kitchenId);
  await createDinner({
    kitchenId,
    userId,
    title: input.title,
    description: input.description,
    eventDate: input.eventDate,
    currency: input.currency || preferredCurrency,
    settlementMode: input.settlementMode,
  });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function updateDinnerAction(
  kitchenId: string,
  dinnerId: string,
  input: {
    title?: string;
    description?: string | null;
    eventDate?: string | null;
    settlementMode?: DinnerSettlementMode;
  }
): Promise<KitchenDinnerWithDetails[]> {
  await requireOrganizerOrAdmin(kitchenId, dinnerId);
  await updateDinner({ kitchenId, dinnerId, ...input });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function deleteDinnerAction(
  kitchenId: string,
  dinnerId: string
): Promise<KitchenDinnerWithDetails[]> {
  await requireOrganizerOrAdmin(kitchenId, dinnerId);
  await deleteDinner(kitchenId, dinnerId);
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function upsertDinnerRsvpAction(
  kitchenId: string,
  dinnerId: string,
  input: { status: DinnerRsvpStatus; plusOnes?: number; note?: string | null }
): Promise<KitchenDinnerWithDetails[]> {
  const { userId } = await requireMembership(kitchenId);
  await upsertDinnerRsvp({ kitchenId, dinnerId, userId, ...input });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function addDinnerItemAction(
  kitchenId: string,
  dinnerId: string,
  input: { name: string; isPurchased?: boolean; price?: number | null }
): Promise<KitchenDinnerWithDetails[]> {
  const { userId } = await requireMembership(kitchenId);
  await addDinnerItem({ kitchenId, dinnerId, userId, ...input });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function updateDinnerItemAction(
  kitchenId: string,
  dinnerId: string,
  itemId: string,
  input: { isPurchased?: boolean; price?: number | null; name?: string }
): Promise<KitchenDinnerWithDetails[]> {
  const { userId, membership } = await requireMembership(kitchenId);
  if (input.name !== undefined) {
    const dinner = await getDinnerById(kitchenId, dinnerId);
    if (!dinner) throw new Error("Dinner not found.");
    const isPrivileged = membership.role === "ADMIN" || dinner.created_by === userId;
    if (!isPrivileged) {
      const { rows } = await pool.query<{ added_by: string | null }>(
        `SELECT added_by FROM kitchen_dinner_items WHERE id = $1 AND dinner_id = $2`,
        [itemId, dinnerId]
      );
      if (rows.length === 0) throw new Error("Dinner item not found.");
      if (rows[0].added_by !== userId) {
        throw new Error("Only the organizer, an admin, or the person who added this item can rename it.");
      }
    }
  }
  await updateDinnerItem({ kitchenId, dinnerId, itemId, userId, ...input });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function removeDinnerItemAction(
  kitchenId: string,
  dinnerId: string,
  itemId: string
): Promise<KitchenDinnerWithDetails[]> {
  const { userId, membership } = await requireMembership(kitchenId);
  const dinner = await getDinnerById(kitchenId, dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  const isPrivileged = membership.role === "ADMIN" || dinner.created_by === userId;
  if (!isPrivileged) {
    const { rows } = await pool.query<{ added_by: string | null }>(
      `SELECT added_by FROM kitchen_dinner_items WHERE id = $1 AND dinner_id = $2`,
      [itemId, dinnerId]
    );
    if (rows.length === 0) throw new Error("Dinner item not found.");
    if (rows[0].added_by !== userId) {
      throw new Error("Only the organizer, an admin, or the person who added this item can remove it.");
    }
  }
  await removeDinnerItem(kitchenId, dinnerId, itemId);
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function settleDinnerAction(
  kitchenId: string,
  dinnerId: string,
  mode: DinnerSettlementMode
): Promise<KitchenDinnerWithDetails[]> {
  await requireOrganizerOrAdmin(kitchenId, dinnerId);
  await settleDinner({ kitchenId, dinnerId, mode });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function reopenDinnerAction(
  kitchenId: string,
  dinnerId: string
): Promise<KitchenDinnerWithDetails[]> {
  await requireOrganizerOrAdmin(kitchenId, dinnerId);
  await reopenDinner(kitchenId, dinnerId);
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function archiveDinnerAction(
  kitchenId: string,
  dinnerId: string
): Promise<KitchenDinnerWithDetails[]> {
  await requireOrganizerOrAdmin(kitchenId, dinnerId);
  await archiveDinner(kitchenId, dinnerId);
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}

export async function toggleSettlementPaidAction(
  kitchenId: string,
  dinnerId: string,
  settlementId: string,
  isPaid: boolean
): Promise<KitchenDinnerWithDetails[]> {
  const { userId, membership } = await requireMembership(kitchenId);
  const dinner = await getDinnerById(kitchenId, dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  const isPrivileged = membership.role === "ADMIN" || dinner.created_by === userId;
  await toggleSettlementPaid({
    kitchenId,
    dinnerId,
    settlementId,
    userId,
    isPaid,
    isPrivileged,
  });
  revalidatePath(`/kitchen/${kitchenId}`);
  return await getKitchenDinners(kitchenId);
}
