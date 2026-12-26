import { randomBytes } from "node:crypto";
import { pool } from "@/lib/db";
import type {
  Kitchen,
  KitchenMember,
  KitchenMemberWithUser,
  CreateKitchenInput,
  CreateKitchenResult,
  PublicKitchenContext,
  StaplePermission,
} from "@/types";

/**
 * Generates a cryptographically secure random hexadecimal token.
 *
 * @param bytes - Number of random bytes (default: 24, producing a 48-character string).
 * @returns Hexadecimal token string.
 */
export function generateSecureToken(bytes: number = 24): string {
  return randomBytes(bytes).toString("hex");
}

/**
 * Creates a new kitchen and generates placeholder member invites.
 * Executes atomically in a database transaction.
 *
 * @param input - Kitchen name, member display names, and optional admin display name.
 * @param creatorUserId - UUID of the authenticated creator user.
 * @returns Created kitchen details, admin member record, and invited members with invite tokens.
 */
export async function createKitchen(
  input: CreateKitchenInput,
  creatorUserId: string
): Promise<CreateKitchenResult> {
  const kitchenName = input.name?.trim();
  if (!kitchenName) {
    throw new Error("Kitchen name is required and cannot be empty.");
  }

  if (!creatorUserId) {
    throw new Error("Creator user ID is required to create a kitchen.");
  }

  // Deduplicate and filter member names
  const rawMemberNames = input.memberNames ?? [];
  const memberNames = Array.from(
    new Set(rawMemberNames.map((name) => name.trim()).filter((name) => name.length > 0))
  );

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Insert kitchen with public view token and calendar subscription token
    const publicViewToken = generateSecureToken(24);
    const calendarToken = generateSecureToken(24);
    const spaceType =
      input.spaceType === "FAMILY" || input.spaceType === "NEUTRAL" || input.spaceType === "OFFICE"
        ? input.spaceType
        : "FLATSHARE";

    const insertKitchenSql = `
      INSERT INTO kitchens (name, space_type, public_view_token, calendar_token, creator_id, staple_permission, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, 'open', NOW(), NOW())
      RETURNING id, name, space_type, public_view_token, calendar_token, creator_id, staple_permission, created_at, updated_at
    `;
    const { rows: kitchenRows } = await client.query<Kitchen>(insertKitchenSql, [
      kitchenName,
      spaceType,
      publicViewToken,
      calendarToken,
      creatorUserId,
    ]);
    const kitchen = kitchenRows[0];

    // 2. Resolve creator display name
    let adminDisplayName = input.adminDisplayName?.trim();
    if (!adminDisplayName) {
      const userRes = await client.query<{ username: string }>(
        `SELECT username FROM users WHERE id = $1`,
        [creatorUserId]
      );
      adminDisplayName = userRes.rows[0]?.username || "Admin";
    }

    // 3. Insert creator as ADMIN
    const insertAdminSql = `
      INSERT INTO kitchen_members (
        kitchen_id,
        user_id,
        kitchen_display_name,
        role,
        invite_token,
        joined_at,
        created_at
      )
      VALUES ($1, $2, $3, 'ADMIN', NULL, NOW(), NOW())
      RETURNING id, kitchen_id, user_id, kitchen_display_name, role, invite_token, joined_at, created_at
    `;
    const { rows: adminRows } = await client.query<KitchenMember>(insertAdminSql, [
      kitchen.id,
      creatorUserId,
      adminDisplayName,
    ]);
    const adminMember = adminRows[0];

    // 4. Create placeholder records for invited members
    const invitedMembers: CreateKitchenResult["invitedMembers"] = [];

    for (const memberName of memberNames) {
      const inviteToken = generateSecureToken(24);
      const insertMemberSql = `
        INSERT INTO kitchen_members (
          kitchen_id,
          user_id,
          kitchen_display_name,
          role,
          invite_token,
          joined_at,
          created_at
        )
        VALUES ($1, NULL, $2, 'MEMBER', $3, NULL, NOW())
        RETURNING id, kitchen_id, user_id, kitchen_display_name, role, invite_token, joined_at, created_at
      `;
      const { rows: memberRows } = await client.query<KitchenMember>(insertMemberSql, [
        kitchen.id,
        memberName,
        inviteToken,
      ]);
      const member = memberRows[0];

      invitedMembers.push({
        id: member.id,
        kitchen_display_name: member.kitchen_display_name,
        invite_token: inviteToken,
        invite_url: `/invite/${inviteToken}`,
      });
    }

    await client.query("COMMIT");

    return {
      kitchen,
      adminMember,
      invitedMembers,
      public_view_url: `/kitchen/view/${kitchen.public_view_token}`,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Adds a new placeholder member to an existing kitchen (Admin action).
 *
 * @param kitchenId - UUID of the kitchen.
 * @param memberDisplayName - Name for the invited member slot.
 * @param adminUserId - UUID of the requesting admin user.
 * @returns The created member record and full invite URL.
 */
export async function addKitchenMember(
  kitchenId: string,
  memberDisplayName: string,
  adminUserId: string
): Promise<{ member: KitchenMember; invite_url: string }> {
  const cleanName = memberDisplayName?.trim();
  if (!cleanName) {
    throw new Error("Member name cannot be empty.");
  }

  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can invite new members.");
  }

  const inviteToken = generateSecureToken(24);
  const sql = `
    INSERT INTO kitchen_members (
      kitchen_id,
      user_id,
      kitchen_display_name,
      role,
      invite_token,
      joined_at,
      created_at
    )
    VALUES ($1, NULL, $2, 'MEMBER', $3, NULL, NOW())
    RETURNING id, kitchen_id, user_id, kitchen_display_name, role, invite_token, joined_at, created_at
  `;
  const { rows } = await pool.query<KitchenMember>(sql, [kitchenId, cleanName, inviteToken]);
  const member = rows[0];

  return {
    member,
    invite_url: `/invite/${inviteToken}`,
  };
}

/**
 * Cancels and revokes a pending member invite.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param memberId - UUID of the kitchen_members placeholder record.
 * @param adminUserId - UUID of the requesting admin user.
 * @returns True if invite was deleted.
 */
export async function cancelInvite(
  kitchenId: string,
  memberId: string,
  adminUserId: string
): Promise<boolean> {
  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can cancel invites.");
  }

  const sql = `
    DELETE FROM kitchen_members
    WHERE id = $1 AND kitchen_id = $2 AND user_id IS NULL
  `;
  const result = await pool.query(sql, [memberId, kitchenId]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Removes / kicks an active member from the kitchen.
 * Prevents admins from kicking themselves to avoid orphan kitchens.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param memberId - UUID of the kitchen_members record.
 * @param adminUserId - UUID of the requesting admin user.
 * @returns True if member was removed.
 */
export async function removeKitchenMember(
  kitchenId: string,
  memberId: string,
  adminUserId: string
): Promise<boolean> {
  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can remove members.");
  }

  // Check target member
  const memberCheckSql = `
    SELECT id, user_id, role, kitchen_display_name
    FROM kitchen_members
    WHERE id = $1 AND kitchen_id = $2
  `;
  const { rows } = await pool.query<KitchenMember>(memberCheckSql, [memberId, kitchenId]);
  if (rows.length === 0) {
    throw new Error("Member not found in this kitchen.");
  }

  const targetMember = rows[0];
  if (targetMember.user_id === adminUserId) {
    throw new Error("Admins cannot remove themselves from the kitchen.");
  }

  if (targetMember.role === "ADMIN") {
    throw new Error("Cannot remove another admin directly.");
  }

  const deleteSql = `
    DELETE FROM kitchen_members
    WHERE id = $1 AND kitchen_id = $2
  `;
  const result = await pool.query(deleteSql, [memberId, kitchenId]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Fetches a kitchen by its ID.
 *
 * @param kitchenId - UUID of the kitchen.
 * @returns Kitchen record or null.
 */
export async function getKitchenById(kitchenId: string): Promise<Kitchen | null> {
  const sql = `
    SELECT id, name, space_type, public_view_token, calendar_token, creator_id, staple_permission, created_at, updated_at
    FROM kitchens
    WHERE id = $1
  `;
  const { rows } = await pool.query<Kitchen>(sql, [kitchenId]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Fetches all members of a kitchen with joined user account information.
 *
 * @param kitchenId - UUID of the kitchen.
 * @returns Array of member records with user details.
 */
export async function getKitchenMembersWithUsers(
  kitchenId: string
): Promise<KitchenMemberWithUser[]> {
  const sql = `
    SELECT
      km.id,
      km.kitchen_id,
      km.user_id,
      km.kitchen_display_name,
      km.role,
      km.invite_token,
      km.joined_at,
      km.created_at,
      km.updated_at,
      u.username
    FROM kitchen_members km
    LEFT JOIN users u ON km.user_id = u.id
    WHERE km.kitchen_id = $1
    ORDER BY
      CASE WHEN km.role = 'ADMIN' THEN 0 ELSE 1 END,
      CASE WHEN km.joined_at IS NOT NULL THEN 0 ELSE 1 END,
      km.created_at ASC
  `;
  const { rows } = await pool.query<KitchenMemberWithUser>(sql, [kitchenId]);
  return rows;
}

/**
 * Checks if a specific user has ADMIN permissions for a kitchen.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param userId - UUID of the user.
 * @returns True if user is an active admin in this kitchen.
 */
export async function isUserKitchenAdmin(
  kitchenId: string,
  userId: string
): Promise<boolean> {
  if (!kitchenId || !userId) return false;

  const sql = `
    SELECT id
    FROM kitchen_members
    WHERE kitchen_id = $1 AND user_id = $2 AND role = 'ADMIN' AND joined_at IS NOT NULL
  `;
  const { rows } = await pool.query(sql, [kitchenId, userId]);
  return rows.length > 0;
}

/**
 * Retrieves a user's active membership for a kitchen.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param userId - UUID of the user.
 * @returns Kitchen member record or null.
 */
export async function getUserMembership(
  kitchenId: string,
  userId: string
): Promise<KitchenMember | null> {
  if (!kitchenId || !userId) return null;

  const sql = `
    SELECT id, kitchen_id, user_id, kitchen_display_name, role, invite_token, joined_at, created_at
    FROM kitchen_members
    WHERE kitchen_id = $1 AND user_id = $2 AND joined_at IS NOT NULL
  `;
  const { rows } = await pool.query<KitchenMember>(sql, [kitchenId, userId]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Retrieves public, read-only kitchen details by public view token.
 *
 * @param publicViewToken - Unique public token.
 * @returns Public kitchen context or null if invalid.
 */
export async function getKitchenByPublicToken(
  publicViewToken: string
): Promise<PublicKitchenContext | null> {
  const trimmedToken = publicViewToken?.trim();
  if (!trimmedToken) return null;

  const kitchenSql = `
    SELECT id, name, space_type, public_view_token, created_at
    FROM kitchens
    WHERE public_view_token = $1
  `;
  const { rows: kitchenRows } = await pool.query<{
    id: string;
    name: string;
    space_type: Kitchen["space_type"];
    public_view_token: string;
    created_at: Date;
  }>(kitchenSql, [trimmedToken]);

  if (kitchenRows.length === 0) {
    return null;
  }

  const kitchen = kitchenRows[0];

  const membersSql = `
    SELECT
      id,
      kitchen_display_name,
      role,
      (user_id IS NOT NULL AND joined_at IS NOT NULL) AS is_active
    FROM kitchen_members
    WHERE kitchen_id = $1
    ORDER BY role ASC, created_at ASC
  `;
  const { rows: memberRows } = await pool.query<{
    id: string;
    kitchen_display_name: string;
    role: "ADMIN" | "MEMBER";
    is_active: boolean;
  }>(membersSql, [kitchen.id]);

  return {
    id: kitchen.id,
    name: kitchen.name,
    space_type: kitchen.space_type,
    public_view_token: kitchen.public_view_token,
    created_at: kitchen.created_at,
    members: memberRows,
  };
}

/**
 * Fetches all kitchens where the user is an active member.
 *
 * @param userId - UUID of the user.
 * @returns Array of kitchens and memberships.
 */
export async function getUserKitchens(userId: string): Promise<
  Array<{
    kitchen: Kitchen;
    membership: KitchenMember;
  }>
> {
  const sql = `
    SELECT
      k.id AS k_id,
      k.name AS k_name,
      k.space_type AS k_space_type,
      k.public_view_token AS k_public_view_token,
      k.created_at AS k_created_at,
      k.updated_at AS k_updated_at,
      m.id AS m_id,
      m.kitchen_id AS m_kitchen_id,
      m.user_id AS m_user_id,
      m.kitchen_display_name AS m_kitchen_display_name,
      m.role AS m_role,
      m.invite_token AS m_invite_token,
      m.joined_at AS m_joined_at,
      m.created_at AS m_created_at
    FROM kitchens k
    JOIN kitchen_members m ON k.id = m.kitchen_id
    WHERE m.user_id = $1 AND m.joined_at IS NOT NULL
    ORDER BY m.created_at ASC
  `;
  const { rows } = await pool.query(sql, [userId]);

  return rows.map((row) => ({
    kitchen: {
      id: row.k_id,
      name: row.k_name,
      space_type: row.k_space_type || "FLATSHARE",
      public_view_token: row.k_public_view_token,
      created_at: row.k_created_at,
      updated_at: row.k_updated_at,
    },
    membership: {
      id: row.m_id,
      kitchen_id: row.m_kitchen_id,
      user_id: row.m_user_id,
      kitchen_display_name: row.m_kitchen_display_name,
      role: row.m_role,
      invite_token: row.m_invite_token,
      joined_at: row.m_joined_at,
      created_at: row.m_created_at,
    },
  }));
}

export interface UserKitchenWithStats {
  kitchen: Kitchen;
  membership: KitchenMember;
  memberCount: number;
  neededItemCount: number;
  sampleNeededItems: string[];
  sampleMembers: string[];
  pendingInviteToken?: string | null;
}

/**
 * Fetches all kitchens where the user is an active member along with summary stats.
 */
export async function getUserKitchensWithStats(userId: string): Promise<UserKitchenWithStats[]> {
  const sql = `
    SELECT
      k.id AS k_id,
      k.name AS k_name,
      k.space_type AS k_space_type,
      k.public_view_token AS k_public_view_token,
      k.created_at AS k_created_at,
      k.updated_at AS k_updated_at,
      m.id AS m_id,
      m.kitchen_id AS m_kitchen_id,
      m.user_id AS m_user_id,
      m.kitchen_display_name AS m_kitchen_display_name,
      m.role AS m_role,
      m.invite_token AS m_invite_token,
      m.joined_at AS m_joined_at,
      m.created_at AS m_created_at,
      m.notifications_muted AS m_notifications_muted,
      (SELECT COUNT(*)::int FROM kitchen_members km2 WHERE km2.kitchen_id = k.id AND km2.joined_at IS NOT NULL AND km2.user_id IS NOT NULL) AS member_count,
      (SELECT COUNT(*)::int FROM shopping_list_items sli WHERE sli.kitchen_id = k.id AND sli.is_purchased = false) AS needed_count,
      COALESCE((
        SELECT ARRAY_AGG(sub.name)
        FROM (
          SELECT name FROM shopping_list_items
          WHERE kitchen_id = k.id AND is_purchased = false
          ORDER BY created_at ASC
          LIMIT 4
        ) sub
      ), ARRAY[]::TEXT[]) AS sample_needed_items,
      COALESCE((
        SELECT ARRAY_AGG(sub_m.kitchen_display_name)
        FROM (
          SELECT kitchen_display_name FROM kitchen_members
          WHERE kitchen_id = k.id AND joined_at IS NOT NULL AND user_id IS NOT NULL
          ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, created_at ASC
          LIMIT 5
        ) sub_m
      ), ARRAY[]::TEXT[]) AS sample_members,
      (
        SELECT invite_token FROM kitchen_members km_inv
        WHERE km_inv.kitchen_id = k.id AND km_inv.user_id IS NULL AND km_inv.joined_at IS NULL
        ORDER BY km_inv.created_at ASC
        LIMIT 1
      ) AS pending_invite_token
    FROM kitchens k
    JOIN kitchen_members m ON k.id = m.kitchen_id
    WHERE m.user_id = $1 AND m.joined_at IS NOT NULL
    ORDER BY m.created_at ASC
  `;
  const { rows } = await pool.query(sql, [userId]);

  return rows.map((row) => ({
    kitchen: {
      id: row.k_id,
      name: row.k_name,
      space_type: row.k_space_type || "FLATSHARE",
      public_view_token: row.k_public_view_token,
      created_at: row.k_created_at,
      updated_at: row.k_updated_at,
    },
    membership: {
      id: row.m_id,
      kitchen_id: row.m_kitchen_id,
      user_id: row.m_user_id,
      kitchen_display_name: row.m_kitchen_display_name,
      role: row.m_role,
      invite_token: row.m_invite_token,
      joined_at: row.m_joined_at,
      created_at: row.m_created_at,
      notifications_muted: row.m_notifications_muted ?? false,
    },
    memberCount: Number(row.member_count) || 1,
    neededItemCount: Number(row.needed_count) || 0,
    sampleNeededItems: Array.isArray(row.sample_needed_items) ? row.sample_needed_items : [],
    sampleMembers: Array.isArray(row.sample_members) && row.sample_members.length > 0
      ? row.sample_members
      : [row.m_kitchen_display_name],
    pendingInviteToken: row.pending_invite_token || null,
  }));
}

/**
 * Updates a kitchen's display name (Admin only action).
 */
export async function updateKitchenName(
  kitchenId: string,
  newName: string,
  adminUserId: string
): Promise<Kitchen> {
  const cleanName = newName?.trim();
  if (!cleanName) {
    throw new Error("Kitchen name is required and cannot be empty.");
  }
  if (cleanName.length > 255) {
    throw new Error("Kitchen name cannot exceed 255 characters.");
  }

  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can rename this kitchen.");
  }

  const sql = `
    UPDATE kitchens
    SET name = $1, updated_at = NOW()
    WHERE id = $2
    RETURNING id, name, space_type, public_view_token, created_at, updated_at
  `;
  const { rows } = await pool.query<Kitchen>(sql, [cleanName, kitchenId]);
  if (rows.length === 0) {
    throw new Error("Kitchen not found.");
  }
  return rows[0];
}

/**
 * Updates a kitchen's settings including name and space preset (Admin only action).
 */
export async function updateKitchenSettings(
  kitchenId: string,
  name: string,
  spaceType: Kitchen["space_type"],
  adminUserId: string,
  staplePermission?: StaplePermission
): Promise<Kitchen> {
  const cleanName = name?.trim();
  if (!cleanName) {
    throw new Error("Kitchen name is required and cannot be empty.");
  }
  if (cleanName.length > 255) {
    throw new Error("Kitchen name cannot exceed 255 characters.");
  }

  const validSpaceType: Kitchen["space_type"] =
    spaceType === "FAMILY" || spaceType === "NEUTRAL" || spaceType === "OFFICE" ? spaceType : "FLATSHARE";

  const validStaplePermission: StaplePermission =
    staplePermission === "admin_only" || staplePermission === "approval" ? staplePermission : "open";

  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can update kitchen settings.");
  }

  const sql = `
    UPDATE kitchens
    SET name = $1, space_type = $2, staple_permission = $3, updated_at = NOW()
    WHERE id = $4
    RETURNING id, name, space_type, public_view_token, creator_id, staple_permission, created_at, updated_at
  `;
  const { rows } = await pool.query<Kitchen>(sql, [cleanName, validSpaceType, validStaplePermission, kitchenId]);
  if (rows.length === 0) {
    throw new Error("Kitchen not found.");
  }
  return rows[0];
}

/**
 * Regenerates the disposable public view token for a kitchen (Admin only action).
 * Instantly invalidates any previously shared guest supermarket links.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param adminUserId - UUID of the requesting admin user.
 * @returns The new public view token.
 */
export async function regeneratePublicViewToken(
  kitchenId: string,
  adminUserId: string
): Promise<string> {
  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can regenerate the guest link.");
  }

  const newToken = generateSecureToken(24);
  const { rows } = await pool.query<{ public_view_token: string }>(
    `UPDATE kitchens
     SET public_view_token = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING public_view_token`,
    [newToken, kitchenId]
  );

  if (rows.length === 0) {
    throw new Error("Kitchen not found.");
  }

  return rows[0].public_view_token;
}

/**
 * Generates and persists a new read-only iCalendar subscription token for a kitchen.
 * Only kitchen admins are authorized to execute this action.
 */
export async function regenerateCalendarToken(
  kitchenId: string,
  adminUserId: string
): Promise<string> {
  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can regenerate the calendar link.");
  }

  const newToken = generateSecureToken(24);
  const { rows } = await pool.query<{ calendar_token: string }>(
    `UPDATE kitchens
     SET calendar_token = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING calendar_token`,
    [newToken, kitchenId]
  );

  if (rows.length === 0) {
    throw new Error("Kitchen not found.");
  }

  return rows[0].calendar_token;
}

/**
 * Ensures a kitchen has a non-null calendar subscription token (lazy backfill).
 */
export async function ensureKitchenCalendarToken(kitchenId: string): Promise<string> {
  const { rows } = await pool.query<{ calendar_token: string | null }>(
    `SELECT calendar_token FROM kitchens WHERE id = $1`,
    [kitchenId]
  );
  if (rows.length === 0) {
    throw new Error("Kitchen not found.");
  }
  if (rows[0].calendar_token) {
    return rows[0].calendar_token;
  }

  const newToken = generateSecureToken(24);
  const updated = await pool.query<{ calendar_token: string }>(
    `UPDATE kitchens
     SET calendar_token = COALESCE(calendar_token, $1), updated_at = NOW()
     WHERE id = $2
     RETURNING calendar_token`,
    [newToken, kitchenId]
  );
  return updated.rows[0].calendar_token;
}

/**
 * Removes the authenticated user's own membership from a kitchen (Member leave action).
 * If the user is an admin, blocks leave if they are the sole admin.
 *
 * @param kitchenId - UUID of the kitchen.
 * @param userId - UUID of the leaving user.
 * @returns True if successfully removed.
 */
export async function leaveKitchen(
  kitchenId: string,
  userId: string
): Promise<boolean> {
  if (!kitchenId || !userId) {
    throw new Error("Kitchen ID and User ID are required.");
  }

  const membership = await getUserMembership(kitchenId, userId);
  if (!membership) {
    throw new Error("You are not an active member of this kitchen.");
  }

  if (membership.role === "ADMIN") {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT count(*) FROM kitchen_members WHERE kitchen_id = $1 AND role = 'ADMIN' AND user_id IS NOT NULL`,
      [kitchenId]
    );
    const adminCount = parseInt(rows[0]?.count || "0", 10);
    if (adminCount <= 1) {
      throw new Error(
        "Bitte ernenne zuerst ein anderes Mitglied zum Admin / Promote another member to Admin before leaving"
      );
    }
  }

  const deleteSql = `
    DELETE FROM kitchen_members
    WHERE kitchen_id = $1 AND user_id = $2
  `;
  const result = await pool.query(deleteSql, [kitchenId, userId]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Permanently deletes a kitchen and cascades all related data (Admin only action).
 *
 * @param kitchenId - UUID of the kitchen.
 * @param adminUserId - UUID of the requesting admin.
 * @returns True if kitchen was deleted.
 */
export async function deleteKitchen(
  kitchenId: string,
  adminUserId: string
): Promise<boolean> {
  const isAdmin = await isUserKitchenAdmin(kitchenId, adminUserId);
  if (!isAdmin) {
    throw new Error("Unauthorized: Only kitchen admins can delete this kitchen.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Delete checkout receipts (if table exists)
    try {
      await client.query(
        `DELETE FROM checkout_receipts WHERE checkout_id IN (SELECT id FROM checkouts WHERE kitchen_id = $1)`,
        [kitchenId]
      );
    } catch {
      // Table may not exist or error ignored
    }

    // 2. Delete checkouts
    await client.query(`DELETE FROM checkouts WHERE kitchen_id = $1`, [kitchenId]);

    // 3. Delete shopping list items
    await client.query(`DELETE FROM shopping_list_items WHERE kitchen_id = $1`, [kitchenId]);

    // 4. Delete pantry items
    await client.query(`DELETE FROM pantry_items WHERE kitchen_id = $1`, [kitchenId]);

    // 5. Delete kitchen members
    await client.query(`DELETE FROM kitchen_members WHERE kitchen_id = $1`, [kitchenId]);

    // 6. Delete the kitchen record
    const res = await client.query(`DELETE FROM kitchens WHERE id = $1`, [kitchenId]);

    await client.query("COMMIT");
    return (res.rowCount ?? 0) > 0;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}




