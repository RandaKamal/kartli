import type { DefaultSession } from "next-auth";

/**
 * Role of a member within a kitchen.
 */
export type KitchenRole = "ADMIN" | "MEMBER";

/**
 * Household / Space preset controlling terminology across the app.
 */
export type KitchenSpaceType = "FLATSHARE" | "FAMILY" | "NEUTRAL" | "OFFICE";

/**
 * Represents a user record in the `users` table.
 */
export interface DbUser {
  id: string;
  username: string;
  password_hash: string;
  preferred_currency?: string;
  has_completed_tour: boolean;
  session_version?: number;
  created_at: Date;
  updated_at: Date;
}

export interface UserPasskey {
  id: string;
  user_id: string;
  credential_id: string;
  device_name: string | null;
  transports: string[] | null;
  created_at: Date | string;
  last_used_at: Date | string | null;
}

export interface PasswordResetAuditEntry {
  id: string;
  kitchen_id: string;
  kitchen_name: string;
  created_by_username: string | null;
  requires_second_kitchen_check: boolean;
  expires_at: Date | string;
  used_at: Date | string | null;
  created_at: Date | string;
}

/**
 * Policy for creating new household staples.
 */
export type StaplePermission = "open" | "approval" | "admin_only";

/**
 * Represents a kitchen record in the `kitchens` table.
 */
export interface Kitchen {
  id: string;
  name: string;
  space_type: KitchenSpaceType;
  public_view_token: string;
  calendar_token?: string | null;
  creator_id?: string | null;
  staple_permission?: StaplePermission;
  created_at: Date;
  updated_at: Date;
}

/**
 * Represents a member record in the `kitchen_members` table.
 */
export interface KitchenMember {
  id: string;
  kitchen_id: string;
  user_id: string | null;
  kitchen_display_name: string;
  role: KitchenRole;
  invite_token: string | null;
  joined_at: Date | null;
  created_at: Date;
  updated_at?: Date | null;
  notifications_muted?: boolean;
}

/**
 * Member record joined with user account information.
 */
export interface KitchenMemberWithUser extends KitchenMember {
  username: string | null;
}

/**
 * Input for creating a new kitchen and generating placeholder member invites.
 */
export interface CreateKitchenInput {
  name: string;
  spaceType?: KitchenSpaceType;
  memberNames?: string[];
  adminDisplayName?: string;
}

/**
 * Result returned upon successful kitchen creation.
 */
export interface CreateKitchenResult {
  kitchen: Kitchen;
  adminMember: KitchenMember;
  invitedMembers: Array<{
    id: string;
    kitchen_display_name: string;
    invite_token: string;
    invite_url: string;
  }>;
  public_view_url: string;
}

/**
 * Summary of an invite token lookup.
 */
export interface InviteDetails {
  id: string;
  kitchen_id: string;
  kitchen_name: string;
  kitchen_display_name: string;
  role: KitchenRole;
  is_claimed: boolean;
  joined_at: Date | null;
}

/**
 * Error codes for invite claiming operations.
 */
export type ClaimInviteErrorCode =
  | "UNAUTHENTICATED"
  | "INVITE_NOT_FOUND"
  | "INVITE_ALREADY_CLAIMED"
  | "ALREADY_MEMBER"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

/**
 * Result of claiming an invite.
 */
export type ClaimInviteResult =
  | {
      success: true;
      kitchenId: string;
      memberId: string;
      kitchenDisplayName: string;
      role: KitchenRole;
    }
  | {
      success: false;
      error: ClaimInviteErrorCode;
      message: string;
      kitchenId?: string;
    };

/**
 * Public context returned for guest / read-only kitchen view.
 */
export interface PublicKitchenContext {
  id: string;
  name: string;
  space_type?: KitchenSpaceType;
  public_view_token: string;
  created_at: Date;
  members: Array<{
    id: string;
    kitchen_display_name: string;
    role: KitchenRole;
    is_active: boolean;
  }>;
}
/**
 * Represents an inventory item within a kitchen.
 */
export interface PantryItem {
  id: string;
  kitchen_id: string;
  name: string;
  is_out_of_stock: boolean;
  is_approved?: boolean;
  proposed_by?: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Represents an item on a kitchen's shopping list.
 * Always generated from a pantry item going out of stock.
 */
export interface ShoppingListItem {
  id: string;
  kitchen_id: string;
  pantry_item_id: string | null;
  name: string;
  item_price: number | null;
  currency?: string;
  is_purchased: boolean;
  is_in_cart: boolean;
  purchased_by: string | null;
  purchased_by_name?: string | null;
  is_guest_staged: boolean;
  checkout_id: string | null;
  created_at: Date;
}

export interface UpdateKitchenNameInput {
  kitchenId: string;
  newName: string;
}

export interface UpdateKitchenSettingsInput {
  kitchenId: string;
  name: string;
  spaceType?: KitchenSpaceType;
  space_type?: KitchenSpaceType;
  staplePermission?: StaplePermission;
  staple_permission?: StaplePermission;
}

export interface Checkout {
  id: string;
  kitchen_id: string;
  user_id: string | null;
  store_name: string | null;
  note: string | null;
  total_claimed_amount: number;
  total_receipt_amount: number | null;
  receipt_filename: string | null;
  is_refunded: boolean;
  is_declined: boolean;
  declined_at: string | null;
  decline_reason: string | null;
  currency?: string;
  created_at: Date;
  refunded_at: Date | null;
  receipt_deleted_at: Date | null;
}

export interface CheckoutWithDetails extends Checkout {
  username: string | null;
  items: ShoppingListItem[];
  receipts: CheckoutReceipt[];
  totalReceiptsEverAttached: number;
}

export interface CheckoutReceipt {
  id: string;
  checkout_id: string;
  receipt_filename: string;
  created_at: Date;
  deleted_by_admin_at: Date | null;
  deleted_by_member_at: Date | null;
}


export interface ReceiptLine {
  raw_name: string;
  normalized_name?: string;
  quantity: number;
  unit_price: number | null;
  line_total: number;
  unitPrice: number | null;
  lineTotal: number;
  price: number;
  is_deposit?: boolean;
  is_discount?: boolean;
  matched_cart_item_id: string | null;
}

export interface ScanReceiptResult {
  receiptUrl: string | null;
  storeName: string;
  currency: string;
  totalReceiptAmount: number;
  lines: ReceiptLine[];
}

/**
 * Küchenessen (Group Dinner) domain types.
 */
export type DinnerStatus = "OPEN" | "SETTLED" | "ARCHIVED";
export type DinnerSettlementMode = "DIRECT" | "ORGANIZER_PAYS";
export type DinnerRsvpStatus = "GOING" | "NOT_GOING";

export interface KitchenDinner {
  id: string;
  kitchen_id: string;
  created_by: string | null;
  created_by_name?: string | null;
  title: string;
  description: string | null;
  event_date: string | null;
  currency: string;
  status: DinnerStatus;
  settlement_mode: DinnerSettlementMode;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface KitchenDinnerRsvp {
  id: string;
  dinner_id: string;
  user_id: string;
  user_name?: string | null;
  status: DinnerRsvpStatus;
  plus_ones: number;
  note: string | null;
  updated_at: string;
}

export interface KitchenDinnerItem {
  id: string;
  dinner_id: string;
  name: string;
  added_by: string | null;
  added_by_name?: string | null;
  is_purchased: boolean;
  purchased_by: string | null;
  purchased_by_name?: string | null;
  price: number | null;
  purchased_at: string | null;
  created_at: string;
}

export interface KitchenDinnerSettlement {
  id: string;
  dinner_id: string;
  from_user_id: string | null;
  from_user_name?: string | null;
  to_user_id: string | null;
  to_user_name?: string | null;
  amount: number;
  is_paid: boolean;
  paid_at: string | null;
  marked_paid_by: string | null;
  created_at: string;
}

export interface KitchenDinnerWithDetails extends KitchenDinner {
  rsvps: KitchenDinnerRsvp[];
  items: KitchenDinnerItem[];
  settlements: KitchenDinnerSettlement[];
}

/**
 * Kitchen Calendar (Terminkalender) domain types.
 */
export type CalendarEventCategory =
  | "GENERAL"
  | "CLEANING"
  | "TRASH"
  | "GUESTS"
  | "AWAY"
  | "BIRTHDAY";

export type CalendarRecurrenceRule =
  | "NONE"
  | "DAILY"
  | "WEEKLY"
  | "BIWEEKLY"
  | "MONTHLY";

export interface KitchenCalendarEvent {
  id: string;
  kitchen_id: string;
  created_by: string | null;
  created_by_name?: string | null;
  updated_by: string | null;
  updated_by_name?: string | null;
  title: string;
  description: string | null;
  location: string | null;
  category: CalendarEventCategory;
  is_all_day: boolean;
  starts_at: string;
  ends_at: string | null;
  recurrence_rule: CalendarRecurrenceRule;
  recurrence_until: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Unified calendar entry projected from either a general calendar event
 * or a Küchenessen dinner with an `event_date`.
 */
export interface CalendarEntry {
  uid: string;
  source: "EVENT" | "DINNER";
  id: string;
  kitchen_id: string;
  title: string;
  description: string | null;
  location: string | null;
  category: CalendarEventCategory | "DINNER";
  is_all_day: boolean;
  starts_at: string;
  ends_at: string | null;
  recurrence_rule: CalendarRecurrenceRule;
  recurrence_until: string | null;
  created_by: string | null;
  created_by_name?: string | null;
  dinner_status?: DinnerStatus;
  going_count?: number;
  updated_at: string;
}


/**
 * Module augmentation for NextAuth v5 session, user, and JWT types.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string;
      preferred_currency?: string;
    } & DefaultSession["user"];
  }

  interface User {
    id?: string;
    username?: string;
    preferred_currency?: string;
    session_version?: number;
  }
}
