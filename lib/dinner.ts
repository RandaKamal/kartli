import { pool } from "@/lib/db";
import { computeDinnerSettlement, fromCents } from "@/lib/dinner-settlement";
import type {
  DinnerRsvpStatus,
  DinnerSettlementMode,
  DinnerStatus,
  KitchenDinner,
  KitchenDinnerItem,
  KitchenDinnerRsvp,
  KitchenDinnerSettlement,
  KitchenDinnerWithDetails,
} from "@/types";

function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

/**
 * Fetches all dinners for a kitchen along with RSVPs, shopping items, and settlements.
 * Returned ordered by status (OPEN first, then SETTLED, then ARCHIVED), optional event_date, then newest first.
 */
export async function getKitchenDinners(
  kitchenId: string
): Promise<KitchenDinnerWithDetails[]> {
  const { rows: dinnerRows } = await pool.query<any>(
    `SELECT
       d.id,
       d.kitchen_id,
       d.created_by,
       COALESCE(km.kitchen_display_name, u.username) AS created_by_name,
       d.title,
       d.description,
       d.event_date,
       d.currency,
       d.status,
       d.settlement_mode,
       d.settled_at,
       d.created_at,
       d.updated_at
     FROM kitchen_dinners d
     LEFT JOIN kitchen_members km
       ON km.kitchen_id = d.kitchen_id AND km.user_id = d.created_by
     LEFT JOIN users u
       ON u.id = d.created_by
     WHERE d.kitchen_id = $1
     ORDER BY
       CASE d.status
         WHEN 'OPEN' THEN 0
         WHEN 'SETTLED' THEN 1
         ELSE 2
       END,
       d.event_date ASC NULLS LAST,
       d.created_at DESC`,
    [kitchenId]
  );

  if (dinnerRows.length === 0) return [];

  const dinnerIds = dinnerRows.map((d) => d.id as string);

  const [rsvpsRes, itemsRes, settlementsRes] = await Promise.all([
    pool.query<any>(
      `SELECT
         r.id,
         r.dinner_id,
         r.user_id,
         COALESCE(km.kitchen_display_name, u.username) AS user_name,
         r.status,
         r.plus_ones,
         r.note,
         r.updated_at
       FROM kitchen_dinner_rsvps r
       JOIN kitchen_dinners d ON d.id = r.dinner_id
       LEFT JOIN kitchen_members km
         ON km.kitchen_id = d.kitchen_id AND km.user_id = r.user_id
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.dinner_id = ANY($1::uuid[])
       ORDER BY r.status ASC, r.updated_at ASC`,
      [dinnerIds]
    ),
    pool.query<any>(
      `SELECT
         i.id,
         i.dinner_id,
         i.name,
         i.added_by,
         COALESCE(km_add.kitchen_display_name, u_add.username) AS added_by_name,
         i.is_purchased,
         i.purchased_by,
         COALESCE(km_buy.kitchen_display_name, u_buy.username) AS purchased_by_name,
         i.price,
         i.purchased_at,
         i.created_at
       FROM kitchen_dinner_items i
       JOIN kitchen_dinners d ON d.id = i.dinner_id
       LEFT JOIN kitchen_members km_add
         ON km_add.kitchen_id = d.kitchen_id AND km_add.user_id = i.added_by
       LEFT JOIN users u_add ON u_add.id = i.added_by
       LEFT JOIN kitchen_members km_buy
         ON km_buy.kitchen_id = d.kitchen_id AND km_buy.user_id = i.purchased_by
       LEFT JOIN users u_buy ON u_buy.id = i.purchased_by
       WHERE i.dinner_id = ANY($1::uuid[])
       ORDER BY i.is_purchased ASC, i.created_at ASC`,
      [dinnerIds]
    ),
    pool.query<any>(
      `SELECT
         s.id,
         s.dinner_id,
         s.from_user_id,
         COALESCE(km_from.kitchen_display_name, u_from.username) AS from_user_name,
         s.to_user_id,
         COALESCE(km_to.kitchen_display_name, u_to.username) AS to_user_name,
         s.amount,
         s.is_paid,
         s.paid_at,
         s.marked_paid_by,
         s.created_at
       FROM kitchen_dinner_settlements s
       JOIN kitchen_dinners d ON d.id = s.dinner_id
       LEFT JOIN kitchen_members km_from
         ON km_from.kitchen_id = d.kitchen_id AND km_from.user_id = s.from_user_id
       LEFT JOIN users u_from ON u_from.id = s.from_user_id
       LEFT JOIN kitchen_members km_to
         ON km_to.kitchen_id = d.kitchen_id AND km_to.user_id = s.to_user_id
       LEFT JOIN users u_to ON u_to.id = s.to_user_id
       WHERE s.dinner_id = ANY($1::uuid[])
       ORDER BY s.is_paid ASC, s.amount DESC, s.created_at ASC`,
      [dinnerIds]
    ),
  ]);

  const rsvpsByDinner = new Map<string, KitchenDinnerRsvp[]>();
  for (const r of rsvpsRes.rows) {
    const mapped: KitchenDinnerRsvp = {
      id: r.id,
      dinner_id: r.dinner_id,
      user_id: r.user_id,
      user_name: r.user_name ?? null,
      status: r.status,
      plus_ones: Number(r.plus_ones) || 0,
      note: r.note ?? null,
      updated_at: toIso(r.updated_at)!,
    };
    const arr = rsvpsByDinner.get(mapped.dinner_id) ?? [];
    arr.push(mapped);
    rsvpsByDinner.set(mapped.dinner_id, arr);
  }

  const itemsByDinner = new Map<string, KitchenDinnerItem[]>();
  for (const i of itemsRes.rows) {
    const mapped: KitchenDinnerItem = {
      id: i.id,
      dinner_id: i.dinner_id,
      name: i.name,
      added_by: i.added_by ?? null,
      added_by_name: i.added_by_name ?? null,
      is_purchased: Boolean(i.is_purchased),
      purchased_by: i.purchased_by ?? null,
      purchased_by_name: i.purchased_by_name ?? null,
      price: i.price === null || i.price === undefined ? null : Number(i.price),
      purchased_at: toIso(i.purchased_at),
      created_at: toIso(i.created_at)!,
    };
    const arr = itemsByDinner.get(mapped.dinner_id) ?? [];
    arr.push(mapped);
    itemsByDinner.set(mapped.dinner_id, arr);
  }

  const settlementsByDinner = new Map<string, KitchenDinnerSettlement[]>();
  for (const s of settlementsRes.rows) {
    const mapped: KitchenDinnerSettlement = {
      id: s.id,
      dinner_id: s.dinner_id,
      from_user_id: s.from_user_id ?? null,
      from_user_name: s.from_user_name ?? null,
      to_user_id: s.to_user_id ?? null,
      to_user_name: s.to_user_name ?? null,
      amount: Number(s.amount),
      is_paid: Boolean(s.is_paid),
      paid_at: toIso(s.paid_at),
      marked_paid_by: s.marked_paid_by ?? null,
      created_at: toIso(s.created_at)!,
    };
    const arr = settlementsByDinner.get(mapped.dinner_id) ?? [];
    arr.push(mapped);
    settlementsByDinner.set(mapped.dinner_id, arr);
  }

  return dinnerRows.map((d) => ({
    id: d.id,
    kitchen_id: d.kitchen_id,
    created_by: d.created_by ?? null,
    created_by_name: d.created_by_name ?? null,
    title: d.title,
    description: d.description ?? null,
    event_date: toIso(d.event_date),
    currency: d.currency || "EUR",
    status: d.status as DinnerStatus,
    settlement_mode: d.settlement_mode as DinnerSettlementMode,
    settled_at: toIso(d.settled_at),
    created_at: toIso(d.created_at)!,
    updated_at: toIso(d.updated_at)!,
    rsvps: rsvpsByDinner.get(d.id) ?? [],
    items: itemsByDinner.get(d.id) ?? [],
    settlements: settlementsByDinner.get(d.id) ?? [],
  }));
}

export async function getDinnerById(
  kitchenId: string,
  dinnerId: string
): Promise<KitchenDinner | null> {
  const { rows } = await pool.query<any>(
    `SELECT id, kitchen_id, created_by, title, description, event_date, currency, status, settlement_mode, settled_at, created_at, updated_at
     FROM kitchen_dinners
     WHERE id = $1 AND kitchen_id = $2`,
    [dinnerId, kitchenId]
  );
  if (rows.length === 0) return null;
  const d = rows[0];
  return {
    id: d.id,
    kitchen_id: d.kitchen_id,
    created_by: d.created_by ?? null,
    title: d.title,
    description: d.description ?? null,
    event_date: toIso(d.event_date),
    currency: d.currency || "EUR",
    status: d.status,
    settlement_mode: d.settlement_mode,
    settled_at: toIso(d.settled_at),
    created_at: toIso(d.created_at)!,
    updated_at: toIso(d.updated_at)!,
  };
}

export async function createDinner(params: {
  kitchenId: string;
  userId: string;
  title: string;
  description?: string | null;
  eventDate?: string | null;
  currency?: string;
  settlementMode?: DinnerSettlementMode;
  creatorGoing?: boolean;
}): Promise<KitchenDinnerWithDetails> {
  const title = params.title.trim();
  if (!title) throw new Error("Title is required.");
  if (title.length > 255) throw new Error("Title cannot exceed 255 characters.");

  const description = params.description?.trim() || null;
  const eventDate = params.eventDate?.trim() || null;
  const currency = (params.currency || "EUR").toUpperCase().slice(0, 3);
  const settlementMode: DinnerSettlementMode =
    params.settlementMode === "ORGANIZER_PAYS" ? "ORGANIZER_PAYS" : "DIRECT";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows } = await client.query<any>(
      `INSERT INTO kitchen_dinners
         (kitchen_id, created_by, title, description, event_date, currency, status, settlement_mode, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'OPEN', $7, now(), now())
       RETURNING id`,
      [params.kitchenId, params.userId, title, description, eventDate, currency, settlementMode]
    );
    const dinnerId = rows[0].id as string;

    if (params.creatorGoing !== false) {
      await client.query(
        `INSERT INTO kitchen_dinner_rsvps (dinner_id, user_id, status, plus_ones, updated_at)
         VALUES ($1, $2, 'GOING', 0, now())
         ON CONFLICT (dinner_id, user_id) DO NOTHING`,
        [dinnerId, params.userId]
      );
    }

    await client.query("COMMIT");

    const dinners = await getKitchenDinners(params.kitchenId);
    const created = dinners.find((d) => d.id === dinnerId);
    if (!created) throw new Error("Failed to load created dinner.");
    return created;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateDinner(params: {
  kitchenId: string;
  dinnerId: string;
  title?: string;
  description?: string | null;
  eventDate?: string | null;
  settlementMode?: DinnerSettlementMode;
}): Promise<void> {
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
  if (params.eventDate !== undefined) {
    fields.push(`event_date = $${idx++}`);
    values.push(params.eventDate?.trim() || null);
  }
  if (params.settlementMode !== undefined) {
    fields.push(`settlement_mode = $${idx++}`);
    values.push(params.settlementMode === "ORGANIZER_PAYS" ? "ORGANIZER_PAYS" : "DIRECT");
  }

  if (fields.length === 0) return;

  fields.push(`updated_at = now()`);
  values.push(params.dinnerId, params.kitchenId);

  const res = await pool.query(
    `UPDATE kitchen_dinners
     SET ${fields.join(", ")}
     WHERE id = $${idx++} AND kitchen_id = $${idx}`,
    values
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new Error("Dinner not found.");
  }
}

export async function deleteDinner(kitchenId: string, dinnerId: string): Promise<void> {
  const res = await pool.query(
    `DELETE FROM kitchen_dinners WHERE id = $1 AND kitchen_id = $2`,
    [dinnerId, kitchenId]
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new Error("Dinner not found.");
  }
}

export async function upsertDinnerRsvp(params: {
  kitchenId: string;
  dinnerId: string;
  userId: string;
  status: DinnerRsvpStatus;
  plusOnes?: number;
  note?: string | null;
}): Promise<void> {
  const dinner = await getDinnerById(params.kitchenId, params.dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  if (dinner.status !== "OPEN") {
    throw new Error("RSVPs are locked while this dinner is settled or archived.");
  }

  const status: DinnerRsvpStatus = params.status === "NOT_GOING" ? "NOT_GOING" : "GOING";
  const plusOnes =
    status === "GOING"
      ? Math.max(0, Math.min(20, Math.floor(params.plusOnes ?? 0)))
      : 0;
  const note = params.note !== undefined ? params.note?.trim().slice(0, 255) || null : undefined;

  if (note === undefined) {
    await pool.query(
      `INSERT INTO kitchen_dinner_rsvps (dinner_id, user_id, status, plus_ones, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (dinner_id, user_id)
       DO UPDATE SET status = EXCLUDED.status, plus_ones = EXCLUDED.plus_ones, updated_at = now()`,
      [params.dinnerId, params.userId, status, plusOnes]
    );
  } else {
    await pool.query(
      `INSERT INTO kitchen_dinner_rsvps (dinner_id, user_id, status, plus_ones, note, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (dinner_id, user_id)
       DO UPDATE SET status = EXCLUDED.status, plus_ones = EXCLUDED.plus_ones, note = EXCLUDED.note, updated_at = now()`,
      [params.dinnerId, params.userId, status, plusOnes, note]
    );
  }
}

export async function addDinnerItem(params: {
  kitchenId: string;
  dinnerId: string;
  userId: string;
  name: string;
  isPurchased?: boolean;
  price?: number | null;
}): Promise<KitchenDinnerItem> {
  const dinner = await getDinnerById(params.kitchenId, params.dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  if (dinner.status !== "OPEN") {
    throw new Error("Items cannot be modified while this dinner is settled or archived.");
  }

  const name = params.name.trim();
  if (!name) throw new Error("Item name is required.");
  if (name.length > 255) throw new Error("Item name cannot exceed 255 characters.");

  const hasPrice = params.price !== undefined && params.price !== null && Number.isFinite(params.price);
  if (hasPrice && params.price! < 0) {
    throw new Error("Price cannot be negative.");
  }
  const price = hasPrice ? Math.round(params.price! * 100) / 100 : null;
  const isPurchased = Boolean(params.isPurchased || (hasPrice && params.price! > 0));

  const { rows } = await pool.query<any>(
    `INSERT INTO kitchen_dinner_items
       (dinner_id, name, added_by, is_purchased, purchased_by, price, purchased_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     RETURNING id, dinner_id, name, added_by, is_purchased, purchased_by, price, purchased_at, created_at`,
    [
      params.dinnerId,
      name,
      params.userId,
      isPurchased,
      isPurchased ? params.userId : null,
      price,
      isPurchased ? new Date() : null,
    ]
  );
  const r = rows[0];
  return {
    id: r.id,
    dinner_id: r.dinner_id,
    name: r.name,
    added_by: r.added_by ?? null,
    is_purchased: Boolean(r.is_purchased),
    purchased_by: r.purchased_by ?? null,
    price: r.price === null ? null : Number(r.price),
    purchased_at: toIso(r.purchased_at),
    created_at: toIso(r.created_at)!,
  };
}

export async function updateDinnerItem(params: {
  kitchenId: string;
  dinnerId: string;
  itemId: string;
  userId: string;
  isPurchased?: boolean;
  price?: number | null;
  name?: string;
}): Promise<void> {
  const dinner = await getDinnerById(params.kitchenId, params.dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  if (dinner.status !== "OPEN") {
    throw new Error("Items cannot be modified while this dinner is settled or archived.");
  }

  const fields: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (params.name !== undefined) {
    const clean = params.name.trim();
    if (!clean) throw new Error("Item name cannot be empty.");
    fields.push(`name = $${idx++}`);
    values.push(clean.slice(0, 255));
  }

  if (params.price !== undefined) {
    if (params.price !== null && (!Number.isFinite(params.price) || params.price < 0)) {
      throw new Error("Price must be a non-negative number.");
    }
    const normalized = params.price === null ? null : Math.round(params.price * 100) / 100;
    fields.push(`price = $${idx++}`);
    values.push(normalized);
  }

  if (params.isPurchased !== undefined) {
    fields.push(`is_purchased = $${idx++}`);
    values.push(params.isPurchased);
    fields.push(`purchased_by = $${idx++}`);
    values.push(params.isPurchased ? params.userId : null);
    fields.push(`purchased_at = $${idx++}`);
    values.push(params.isPurchased ? new Date() : null);
    if (!params.isPurchased && params.price === undefined) {
      fields.push(`price = NULL`);
    }
  }

  if (fields.length === 0) return;
  values.push(params.itemId, params.dinnerId);

  const res = await pool.query(
    `UPDATE kitchen_dinner_items
     SET ${fields.join(", ")}
     WHERE id = $${idx++} AND dinner_id = $${idx}`,
    values
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new Error("Dinner item not found.");
  }
}

export async function removeDinnerItem(
  kitchenId: string,
  dinnerId: string,
  itemId: string
): Promise<void> {
  const dinner = await getDinnerById(kitchenId, dinnerId);
  if (!dinner) throw new Error("Dinner not found.");
  if (dinner.status !== "OPEN") {
    throw new Error("Items cannot be removed while this dinner is settled or archived.");
  }

  await pool.query(
    `DELETE FROM kitchen_dinner_items WHERE id = $1 AND dinner_id = $2`,
    [itemId, dinnerId]
  );
}

/**
 * Finalizes the dinner cost split in a single transaction, writing persisted transfer rows.
 */
export async function settleDinner(params: {
  kitchenId: string;
  dinnerId: string;
  mode: DinnerSettlementMode;
}): Promise<KitchenDinnerWithDetails> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: dinnerRows } = await client.query<any>(
      `SELECT id, kitchen_id, created_by, status
       FROM kitchen_dinners
       WHERE id = $1 AND kitchen_id = $2
       FOR UPDATE`,
      [params.dinnerId, params.kitchenId]
    );
    if (dinnerRows.length === 0) throw new Error("Dinner not found.");
    const dinner = dinnerRows[0];
    if (dinner.status === "ARCHIVED") {
      throw new Error("Archived dinners cannot be re-settled.");
    }

    const [rsvpsRes, itemsRes] = await Promise.all([
      client.query<any>(
        `SELECT user_id, status, plus_ones FROM kitchen_dinner_rsvps WHERE dinner_id = $1`,
        [params.dinnerId]
      ),
      client.query<any>(
        `SELECT id, name, is_purchased, purchased_by, price FROM kitchen_dinner_items WHERE dinner_id = $1`,
        [params.dinnerId]
      ),
    ]);

    const plan = computeDinnerSettlement({
      rsvps: rsvpsRes.rows,
      items: itemsRes.rows,
      mode: params.mode,
      organizerUserId: dinner.created_by ?? null,
    });

    if (!plan.canSettle) {
      throw new Error(
        plan.cannotSettleReason === "NO_ATTENDEES"
          ? "At least one member must RSVP going before settling."
          : "Add at least one purchased item with a price before settling."
      );
    }

    await client.query(`DELETE FROM kitchen_dinner_settlements WHERE dinner_id = $1`, [
      params.dinnerId,
    ]);

    for (const transfer of plan.transfers) {
      await client.query(
        `INSERT INTO kitchen_dinner_settlements
           (dinner_id, from_user_id, to_user_id, amount, is_paid, created_at)
         VALUES ($1, $2, $3, $4, false, now())`,
        [params.dinnerId, transfer.fromUserId, transfer.toUserId, fromCents(transfer.amountCents)]
      );
    }

    await client.query(
      `UPDATE kitchen_dinners
       SET status = 'SETTLED',
           settlement_mode = $1,
           settled_at = now(),
           updated_at = now()
       WHERE id = $2`,
      [plan.effectiveMode, params.dinnerId]
    );

    await client.query("COMMIT");

    const dinners = await getKitchenDinners(params.kitchenId);
    const updated = dinners.find((d) => d.id === params.dinnerId);
    if (!updated) throw new Error("Failed to reload settled dinner.");
    return updated;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function reopenDinner(kitchenId: string, dinnerId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `UPDATE kitchen_dinners
       SET status = 'OPEN', settled_at = NULL, updated_at = now()
       WHERE id = $1 AND kitchen_id = $2`,
      [dinnerId, kitchenId]
    );
    if ((res.rowCount ?? 0) === 0) throw new Error("Dinner not found.");
    await client.query(`DELETE FROM kitchen_dinner_settlements WHERE dinner_id = $1`, [dinnerId]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function archiveDinner(kitchenId: string, dinnerId: string): Promise<void> {
  const res = await pool.query(
    `UPDATE kitchen_dinners
     SET status = 'ARCHIVED', updated_at = now()
     WHERE id = $1 AND kitchen_id = $2`,
    [dinnerId, kitchenId]
  );
  if ((res.rowCount ?? 0) === 0) throw new Error("Dinner not found.");
}

export async function toggleSettlementPaid(params: {
  kitchenId: string;
  dinnerId: string;
  settlementId: string;
  userId: string;
  isPaid: boolean;
  isPrivileged: boolean;
}): Promise<void> {
  const { rows } = await pool.query<any>(
    `SELECT s.id, s.from_user_id, s.to_user_id
     FROM kitchen_dinner_settlements s
     JOIN kitchen_dinners d ON d.id = s.dinner_id
     WHERE s.id = $1 AND s.dinner_id = $2 AND d.kitchen_id = $3`,
    [params.settlementId, params.dinnerId, params.kitchenId]
  );
  if (rows.length === 0) throw new Error("Settlement transfer not found.");

  const row = rows[0];
  const isParty = row.from_user_id === params.userId || row.to_user_id === params.userId;
  if (!isParty && !params.isPrivileged) {
    throw new Error("Only involved members, the organizer, or an admin can mark this transfer.");
  }

  await pool.query(
    `UPDATE kitchen_dinner_settlements
     SET is_paid = $1,
         paid_at = $2,
         marked_paid_by = $3
     WHERE id = $4`,
    [params.isPaid, params.isPaid ? new Date() : null, params.isPaid ? params.userId : null, params.settlementId]
  );
}
