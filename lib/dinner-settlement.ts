import type {
  DinnerSettlementMode,
  KitchenDinnerItem,
  KitchenDinnerRsvp,
} from "@/types";

export interface DinnerParticipantBreakdown {
  userId: string;
  name: string;
  isGoing: boolean;
  plusOnes: number;
  headcount: number;
  paidCents: number;
  shareCents: number;
  netCents: number;
  itemsBought: Array<{ id: string; name: string; priceCents: number }>;
}

export interface DinnerTransferSuggestion {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountCents: number;
}

export interface DinnerSettlementPlan {
  mode: DinnerSettlementMode;
  effectiveMode: DinnerSettlementMode;
  totalCents: number;
  unattributedCents: number;
  totalHeadcount: number;
  participants: DinnerParticipantBreakdown[];
  transfers: DinnerTransferSuggestion[];
  canSettle: boolean;
  cannotSettleReason?: "NO_ATTENDEES" | "NO_EXPENSES";
}

export function toCents(amount: number | string | null | undefined): number {
  if (amount === null || amount === undefined) return 0;
  const parsed = typeof amount === "string" ? parseFloat(amount) : amount;
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Computes exact cent-level cost split and transfer suggestions for a Küchenessen event.
 * - Uses Hamilton (largest-remainder) method so sum(shares) === totalCents.
 * - Handles plus-ones as weighted shares (1 + plusOnes).
 * - Reimburses buyers who aren't attending (headcount = 0, share = 0).
 * - DIRECT mode uses greedy min-cash-flow matching; ORGANIZER_PAYS nets against organizerUserId.
 */
export function computeDinnerSettlement(params: {
  rsvps: Pick<KitchenDinnerRsvp, "user_id" | "user_name" | "status" | "plus_ones">[];
  items: Pick<
    KitchenDinnerItem,
    "id" | "name" | "is_purchased" | "purchased_by" | "purchased_by_name" | "price"
  >[];
  mode: DinnerSettlementMode;
  organizerUserId: string | null;
  organizerName?: string | null;
  memberNames?: Record<string, string>;
}): DinnerSettlementPlan {
  const {
    rsvps,
    items,
    mode,
    organizerUserId,
    organizerName,
    memberNames = {},
  } = params;

  const names = new Map<string, string>(Object.entries(memberNames));
  if (organizerUserId && organizerName && !names.has(organizerUserId)) {
    names.set(organizerUserId, organizerName);
  }

  const headcountByUser = new Map<string, { plusOnes: number; isGoing: boolean }>();
  let totalHeadcount = 0;

  for (const rsvp of rsvps) {
    if (rsvp.user_name) names.set(rsvp.user_id, rsvp.user_name);
    const isGoing = rsvp.status === "GOING";
    const plusOnes = isGoing ? Math.max(0, Math.floor(rsvp.plus_ones || 0)) : 0;
    headcountByUser.set(rsvp.user_id, { plusOnes, isGoing });
    if (isGoing) {
      totalHeadcount += 1 + plusOnes;
    }
  }

  const paidByUser = new Map<string, number>();
  const itemsByUser = new Map<string, Array<{ id: string; name: string; priceCents: number }>>();
  let totalCents = 0;
  let unattributedCents = 0;

  for (const item of items) {
    if (!item.is_purchased) continue;
    const priceCents = toCents(item.price);
    if (priceCents <= 0) continue;

    if (!item.purchased_by) {
      unattributedCents += priceCents;
      continue;
    }

    totalCents += priceCents;
    if (item.purchased_by_name) {
      names.set(item.purchased_by, item.purchased_by_name);
    }

    paidByUser.set(item.purchased_by, (paidByUser.get(item.purchased_by) ?? 0) + priceCents);
    const list = itemsByUser.get(item.purchased_by) ?? [];
    list.push({ id: item.id, name: item.name, priceCents });
    itemsByUser.set(item.purchased_by, list);
  }

  const userIds = new Set<string>([
    ...headcountByUser.keys(),
    ...paidByUser.keys(),
  ]);

  const effectiveMode: DinnerSettlementMode =
    mode === "ORGANIZER_PAYS" && organizerUserId ? "ORGANIZER_PAYS" : "DIRECT";

  if (effectiveMode === "ORGANIZER_PAYS" && organizerUserId) {
    userIds.add(organizerUserId);
  }

  // Distribute totalCents across going participants via largest-remainder method
  const shareByUser = new Map<string, number>();
  if (totalHeadcount > 0 && totalCents > 0) {
    const goingUsers = Array.from(userIds)
      .map((userId) => {
        const meta = headcountByUser.get(userId);
        const headcount = meta?.isGoing ? 1 + meta.plusOnes : 0;
        return { userId, headcount };
      })
      .filter((u) => u.headcount > 0)
      .sort((a, b) => a.userId.localeCompare(b.userId));

    let allocated = 0;
    const remainders: Array<{ userId: string; rem: number }> = [];

    for (const u of goingUsers) {
      const numerator = totalCents * u.headcount;
      const base = Math.floor(numerator / totalHeadcount);
      const rem = numerator % totalHeadcount;
      shareByUser.set(u.userId, base);
      allocated += base;
      remainders.push({ userId: u.userId, rem });
    }

    const leftover = totalCents - allocated;
    remainders.sort((a, b) => {
      if (b.rem !== a.rem) return b.rem - a.rem;
      return a.userId.localeCompare(b.userId);
    });

    for (let i = 0; i < leftover; i++) {
      const target = remainders[i];
      shareByUser.set(target.userId, (shareByUser.get(target.userId) ?? 0) + 1);
    }
  }

  const participants: DinnerParticipantBreakdown[] = Array.from(userIds)
    .map((userId) => {
      const meta = headcountByUser.get(userId);
      const isGoing = meta?.isGoing ?? false;
      const plusOnes = isGoing ? meta?.plusOnes ?? 0 : 0;
      const headcount = isGoing ? 1 + plusOnes : 0;
      const paidCents = paidByUser.get(userId) ?? 0;
      const shareCents = shareByUser.get(userId) ?? 0;
      return {
        userId,
        name: names.get(userId) || "Member",
        isGoing,
        plusOnes,
        headcount,
        paidCents,
        shareCents,
        netCents: paidCents - shareCents,
        itemsBought: itemsByUser.get(userId) ?? [],
      };
    })
    .sort((a, b) => {
      if (a.isGoing !== b.isGoing) return a.isGoing ? -1 : 1;
      if (b.paidCents !== a.paidCents) return b.paidCents - a.paidCents;
      return a.name.localeCompare(b.name);
    });

  if (totalHeadcount === 0) {
    return {
      mode,
      effectiveMode,
      totalCents,
      unattributedCents,
      totalHeadcount,
      participants,
      transfers: [],
      canSettle: false,
      cannotSettleReason: "NO_ATTENDEES",
    };
  }

  if (totalCents === 0) {
    return {
      mode,
      effectiveMode,
      totalCents,
      unattributedCents,
      totalHeadcount,
      participants,
      transfers: [],
      canSettle: false,
      cannotSettleReason: "NO_EXPENSES",
    };
  }

  const transfers: DinnerTransferSuggestion[] = [];

  if (effectiveMode === "ORGANIZER_PAYS" && organizerUserId) {
    const orgName = names.get(organizerUserId) || "Organizer";
    for (const p of participants) {
      if (p.userId === organizerUserId || p.netCents === 0) continue;
      if (p.netCents < 0) {
        transfers.push({
          fromUserId: p.userId,
          fromName: p.name,
          toUserId: organizerUserId,
          toName: orgName,
          amountCents: -p.netCents,
        });
      } else {
        transfers.push({
          fromUserId: organizerUserId,
          fromName: orgName,
          toUserId: p.userId,
          toName: p.name,
          amountCents: p.netCents,
        });
      }
    }
    transfers.sort((a, b) => b.amountCents - a.amountCents || a.fromName.localeCompare(b.fromName));
  } else {
    const debtors = participants
      .filter((p) => p.netCents < 0)
      .map((p) => ({ userId: p.userId, name: p.name, remaining: -p.netCents }))
      .sort((a, b) => b.remaining - a.remaining || a.userId.localeCompare(b.userId));

    const creditors = participants
      .filter((p) => p.netCents > 0)
      .map((p) => ({ userId: p.userId, name: p.name, remaining: p.netCents }))
      .sort((a, b) => b.remaining - a.remaining || a.userId.localeCompare(b.userId));

    let d = 0;
    let c = 0;
    while (d < debtors.length && c < creditors.length) {
      const debtor = debtors[d];
      const creditor = creditors[c];
      const amountCents = Math.min(debtor.remaining, creditor.remaining);

      if (amountCents > 0) {
        transfers.push({
          fromUserId: debtor.userId,
          fromName: debtor.name,
          toUserId: creditor.userId,
          toName: creditor.name,
          amountCents,
        });
      }

      debtor.remaining -= amountCents;
      creditor.remaining -= amountCents;
      if (debtor.remaining === 0) d++;
      if (creditor.remaining === 0) c++;
    }
  }

  return {
    mode,
    effectiveMode,
    totalCents,
    unattributedCents,
    totalHeadcount,
    participants,
    transfers,
    canSettle: true,
  };
}
