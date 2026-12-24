"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  returnToShoppingListAction,
  removeShoppingListItemAction,
  clearCartAction,
  moveToCartAction,
  moveAllNeededToCartAction,
  duplicateShoppingListItemAction,
} from "@/app/actions/pantry";
import type { ShoppingListItem, KitchenSpaceType, PantryItem, KitchenDinnerWithDetails } from "@/types";
import {
  addDinnerItemAction,
  updateDinnerItemAction,
  removeDinnerItemAction,
} from "@/app/actions/dinner";
import { getSpaceTerminology } from "@/lib/spaceTerminology";
import { capitalize } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n";
import { CheckoutDialog } from "@/components/CheckoutDialog";
import {
  ShoppingCart as CartIcon,
  RotateCcw,
  Trash2,
  Receipt,
  Users,
  ShoppingBag,
  User,
  Check,
  Plus,
  Sparkles,
  Loader2,
  Search,
  X,
  UtensilsCrossed,
  ArrowUpRight,
  Pencil,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export interface ActiveCartSectionProps {
  kitchenId: string;
  items: ShoppingListItem[];
  pantryItems?: PantryItem[];
  dinners?: KitchenDinnerWithDetails[];
  onDinnersChange?: (dinners: KitchenDinnerWithDetails[]) => void;
  onOpenDinner?: (dinnerId: string) => void;
  currentUserId: string;
  isAdmin?: boolean;
  preferredCurrency?: string;
  spaceType?: KitchenSpaceType;
  onSwitchTab?: (tab: string) => void;
  onItemReturnedToList?: (item: ShoppingListItem) => void;
  onItemMovedToCart?: (item: ShoppingListItem) => void;
  onItemRemoved?: (item: ShoppingListItem) => void;
  onQuickAddStaple?: (pantryItem: PantryItem) => void;
  onAllItemsMovedToCart?: () => void;
  /** Adds a one-time item to the shopping list; resolves true on success. */
  onAddOneOff?: (name: string) => Promise<boolean>;
}

export function ActiveCartSection({
  kitchenId,
  items,
  pantryItems = [],
  dinners = [],
  onDinnersChange,
  onOpenDinner,
  currentUserId,
  isAdmin = false,
  preferredCurrency = "EUR",
  spaceType = "FLATSHARE",
  onSwitchTab,
  onItemReturnedToList,
  onItemMovedToCart,
  onItemRemoved,
  onQuickAddStaple,
  onAllItemsMovedToCart,
  onAddOneOff,
}: ActiveCartSectionProps) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const [allItems, setAllItems] = useState<ShoppingListItem[]>(items);
  const [isPending, startTransition] = useTransition();
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);

  const [stapleSearch, setStapleSearch] = useState("");
  const [oneOffName, setOneOffName] = useState("");
  const [isAddingOneOff, setIsAddingOneOff] = useState(false);
  const [editingDinnerItemId, setEditingDinnerItemId] = useState<string | null>(null);
  const [editingDinnerItemName, setEditingDinnerItemName] = useState("");
  const [dinnerItemDrafts, setDinnerItemDrafts] = useState<Record<string, string>>({});

  const terminology = getSpaceTerminology(spaceType);

  useEffect(() => {
    setAllItems(items);
  }, [items]);

  // Partition items
  const neededItems = allItems.filter(
    (i) => !i.is_in_cart && !i.is_purchased && !i.is_guest_staged
  );

  const myCartItems = allItems.filter(
    (i) =>
      (i.is_in_cart || i.is_purchased) &&
      !i.is_guest_staged &&
      !i.checkout_id &&
      i.purchased_by === currentUserId
  );

  const otherCartItems = allItems.filter(
    (i) =>
      (i.is_in_cart || i.is_purchased || i.is_guest_staged) &&
      !i.checkout_id &&
      (i.purchased_by !== currentUserId || i.is_guest_staged)
  );

  // Essentials already needed show up in the list itself, so the chips only offer the rest.
  const grabbableStaples = pantryItems.filter(
    (staple) =>
      !neededItems.some((i) => i.pantry_item_id === staple.id) &&
      staple.name.toLowerCase().includes(stapleSearch.trim().toLowerCase())
  );

  const handleAddOneOffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = oneOffName.trim();
    if (!name || isAddingOneOff || !onAddOneOff) return;
    setIsAddingOneOff(true);
    const added = await onAddOneOff(name);
    if (added) setOneOffName("");
    setIsAddingOneOff(false);
  };

  // One-tap move needed item directly to basket
  const handleMoveNeededToCart = (item: ShoppingListItem) => {
    const updated: ShoppingListItem = {
      ...item,
      is_in_cart: true,
      is_purchased: false,
      purchased_by: currentUserId,
      is_guest_staged: false,
    };

    setAllItems((prev) =>
      prev.map((i) => (i.id === item.id ? updated : i))
    );

    onItemMovedToCart?.(updated);

    startTransition(async () => {
      try {
        await moveToCartAction(kitchenId, item.id, item.name);
        router.refresh();
        toast.success(`Added "${item.name}" to your basket`);
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to add item to basket.");
      }
    });
  };

  // One-tap move all needed items to basket
  const handleAllNeededToCart = () => {
    if (neededItems.length === 0) return;

    setAllItems((prev) =>
      prev.map((i) =>
        !i.is_in_cart && !i.is_purchased && !i.is_guest_staged
          ? { ...i, is_in_cart: true, is_purchased: false, purchased_by: currentUserId }
          : i
      )
    );

    onAllItemsMovedToCart?.();

    startTransition(async () => {
      try {
        await moveAllNeededToCartAction(kitchenId);
        router.refresh();
        toast.success("All needed items moved to your basket");
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to move items to basket.");
      }
    });
  };

  // Return item from basket to needed queue
  const handleReturnToList = (item: ShoppingListItem) => {
    if (item.purchased_by !== currentUserId) {
      toast.error(`You cannot modify another ${terminology.memberLabel.toLowerCase()}'s cart.`);
      return;
    }

    const updatedItem: ShoppingListItem = {
      ...item,
      is_in_cart: false,
      is_purchased: false,
      purchased_by: null,
      is_guest_staged: false,
    };

    setAllItems((prev) =>
      prev.map((i) => (i.id === item.id ? updatedItem : i))
    );

    onItemReturnedToList?.(updatedItem);

    startTransition(async () => {
      try {
        await returnToShoppingListAction(kitchenId, item.id);
        router.refresh();
        toast.success(`Returned "${item.name}" to shopping queue`);
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to return item to list.");
      }
    });
  };

  // Permanently delete or remove an unbought custom or needed item
  const handleRemoveItem = (item: ShoppingListItem) => {
    setAllItems((prev) => prev.filter((i) => i.id !== item.id));
    onItemRemoved?.(item);

    startTransition(async () => {
      try {
        await removeShoppingListItemAction(kitchenId, item.id, item.name);
        router.refresh();
        toast.success(locale === "de" ? `"${item.name}" gelöscht` : `Removed "${item.name}"`);
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to remove item.");
      }
    });
  };

  // Duplicate an item staged by another roommate into current user's basket
  const handleDuplicateItem = (item: ShoppingListItem) => {
    const tempId = `temp-${Date.now()}`;
    const duplicated: ShoppingListItem = {
      ...item,
      id: tempId,
      is_in_cart: true,
      is_purchased: false,
      purchased_by: currentUserId,
      is_guest_staged: false,
    };
    setAllItems((prev) => [duplicated, ...prev]);
    onItemMovedToCart?.(duplicated);
    toast.success(`Added duplicate "${item.name}" to your basket`);

    startTransition(async () => {
      try {
        const newItem = await duplicateShoppingListItemAction(kitchenId, item.id, true);
        setAllItems((prev) => prev.map((i) => (i.id === tempId ? newItem : i)));
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to duplicate item.");
      }
    });
  };

  // Clear all items in user's basket
  const handleClearCart = () => {
    const count = myCartItems.length;
    if (count === 0) return;

    const clearedItems = myCartItems.map((i) => ({
      ...i,
      is_in_cart: false,
      is_purchased: false,
      purchased_by: null,
      is_guest_staged: false,
    }));

    setAllItems((prev) =>
      prev.map((i) => {
        if (
          (i.is_in_cart || i.is_purchased) &&
          !i.is_guest_staged &&
          !i.checkout_id &&
          i.purchased_by === currentUserId
        ) {
          return { ...i, is_in_cart: false, is_purchased: false, purchased_by: null, is_guest_staged: false };
        }
        return i;
      })
    );

    clearedItems.forEach((item) => onItemReturnedToList?.(item));

    startTransition(async () => {
      try {
        await clearCartAction(kitchenId);
        router.refresh();
        toast.success(`Returned ${count} item${count === 1 ? "" : "s"} to shopping queue`);
      } catch (err: any) {
        setAllItems(items);
        toast.error(err.message || "Failed to clear cart.");
      }
    });
  };

  const handleProceedToCheckout = () => {
    if (myCartItems.length === 0) {
      toast.error("Your basket is empty.");
      return;
    }
    setIsCheckoutModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* 1. SHOPPING LIST: one-time items, needed items, and essentials to grab */}
      <Card className="border border-border/70 bg-card rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-semibold text-foreground tracking-tight">
              {t.supermarket.neededForThisRun}
            </h3>
            <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border/60 tabular-nums">
              {neededItems.length}
            </span>
          </div>

          {neededItems.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAllNeededToCart}
              disabled={isPending}
              className="h-8 rounded-lg text-xs font-medium px-2.5 border-border/70 hover:bg-secondary shrink-0 gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.supermarket.putAllInBasket || (locale === "de" ? "Alle in den Korb" : "Put All in Basket")}</span>
            </Button>
          )}
        </div>

        {/* One-time item input (replaces the board's command bar) */}
        {onAddOneOff && (
          <form onSubmit={handleAddOneOffSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Plus className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
              <Input
                value={oneOffName}
                onChange={(e) => setOneOffName(e.target.value)}
                placeholder={t.supermarket.addOneOffPlaceholder}
                disabled={isAddingOneOff}
                maxLength={255}
                className="h-9 pl-8 pr-3 text-sm rounded-lg bg-secondary/30 border-border/70"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={isAddingOneOff || !oneOffName.trim()}
              className="h-9 rounded-lg px-3 text-xs font-medium shrink-0 cursor-pointer"
            >
              {isAddingOneOff ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span>{t.supermarket.addOneOffBtn}</span>
              )}
            </Button>
          </form>
        )}

        {neededItems.length === 0 ? (
          <p className="text-xs text-muted-foreground px-1 py-1">{t.supermarket.listEmpty}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {neededItems.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleMoveNeededToCart(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleMoveNeededToCart(item);
                  }
                }}
                className="group flex items-center justify-between p-3 rounded-xl border border-border/70 bg-secondary/30 hover:bg-secondary/60 hover:border-border transition-all cursor-pointer select-none active:scale-[0.99] min-h-[50px]"
                title={t.supermarket.tapToPutInBasket || (locale === "de" ? "Tippen zum Einpacken" : "Tap to put in basket")}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-6 h-6 rounded-lg bg-background border border-border/80 flex items-center justify-center text-muted-foreground group-hover:text-foreground group-hover:border-primary shrink-0 transition-colors">
                    <Plus className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                    {item.name}
                  </span>
                  {item.pantry_item_id ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0 border border-border/40">
                      {t.supermarket.stapleBadge || (locale === "de" ? "Basic" : "Staple")}
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0 border border-border/40">
                      {t.supermarket.customBadge || (locale === "de" ? "Individuell" : "Custom")}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-2">
                  <span className="text-xs font-semibold text-primary group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                    <span>+ {locale === "de" ? "Korb" : "Basket"}</span>
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveItem(item);
                    }}
                    className="h-7 w-7 rounded-lg text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors cursor-pointer"
                    title={locale === "de" ? "Eintrag löschen" : "Delete item"}
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Essentials that aren't on the list: tap to drop straight into the basket */}
        {pantryItems.length > 0 && (
          <div className="pt-3 border-t border-border/60 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                {t.supermarket.alsoGrab}
              </span>
              {pantryItems.length > 8 && (
                <div className="relative w-full max-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                  <Input
                    value={stapleSearch}
                    onChange={(e) => setStapleSearch(e.target.value)}
                    placeholder={t.supermarket.searchStaples}
                    className="h-8 pl-8 pr-3 text-xs rounded-lg bg-secondary/30 border-border/70"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                {grabbableStaples.map((staple) => {
                  const isInMyCart = myCartItems.some((i) => i.pantry_item_id === staple.id);

                  if (isInMyCart) {
                    const cartItem = myCartItems.find((i) => i.pantry_item_id === staple.id);
                    return (
                      <button
                        key={staple.id}
                        type="button"
                        onClick={() => cartItem && handleReturnToList(cartItem)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/10 hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 shadow-2xs select-none cursor-pointer transition-all group"
                        title={locale === "de" ? "Antippen, um aus dem Korb zu entfernen" : "Tap to remove from basket and return to queue"}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5] group-hover:hidden" />
                        <RotateCcw className="w-3.5 h-3.5 hidden group-hover:inline stroke-[2.5]" />
                        <span className="line-through group-hover:no-underline">{staple.name}</span>
                        <span className="text-[10px] font-mono opacity-70 ml-0.5 group-hover:hidden">{t.cart.inBasket}</span>
                        <span className="text-[10px] font-mono opacity-70 ml-0.5 hidden group-hover:inline">{locale === "de" ? "Entfernen" : "Remove"}</span>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={staple.id}
                      type="button"
                      onClick={() => onQuickAddStaple?.(staple)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary/60 hover:bg-secondary border border-border/70 hover:border-border text-foreground transition-colors cursor-pointer shadow-2xs active:scale-95 select-none"
                      title={locale === "de" ? "Basic in den Korb legen" : "Grab staple into basket"}
                    >
                      <Plus className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{staple.name}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </Card>

      {/* 1b. GROUP DINNER SHOPPING LIST (home for adding/checking/editing dinner items) */}
      {(() => {
        const openDinners = dinners
          .filter((d) => d.status === "OPEN")
          .map((d) => ({
            dinner: d,
            unbought: d.items.filter((i) => !i.is_purchased),
          }));

        if (openDinners.length === 0) return null;

        const totalUnboughtCount = openDinners.reduce(
          (sum, entry) => sum + entry.unbought.length,
          0
        );

        const handleAddDinnerItem = (dinnerId: string, e: React.FormEvent) => {
          e.preventDefault();
          const name = (dinnerItemDrafts[dinnerId] || "").trim();
          if (!name) return;
          startTransition(async () => {
            try {
              const updated = await addDinnerItemAction(kitchenId, dinnerId, { name });
              setDinnerItemDrafts((prev) => ({ ...prev, [dinnerId]: "" }));
              onDinnersChange?.(updated);
              router.refresh();
            } catch (err: any) {
              toast.error(err?.message || "Failed to add item.");
            }
          });
        };

        const handleMarkDinnerItemBought = (
          dinnerId: string,
          dinnerTitle: string,
          itemId: string,
          itemName: string
        ) => {
          startTransition(async () => {
            try {
              const updated = await updateDinnerItemAction(kitchenId, dinnerId, itemId, {
                isPurchased: true,
              });
              onDinnersChange?.(updated);
              router.refresh();
              toast.success(
                t.dinners.shoppingMarkedBoughtToast
                  .replace("{item}", itemName)
                  .replace("{dinner}", dinnerTitle)
              );
            } catch (err: any) {
              toast.error(err?.message || "Failed to mark item as bought.");
            }
          });
        };

        const handleRemoveDinnerItem = (dinnerId: string, itemId: string) => {
          startTransition(async () => {
            try {
              const updated = await removeDinnerItemAction(kitchenId, dinnerId, itemId);
              onDinnersChange?.(updated);
              router.refresh();
            } catch (err: any) {
              toast.error(err?.message || "Failed to remove item.");
            }
          });
        };

        const handleSaveDinnerItemName = (dinnerId: string, itemId: string, originalName: string) => {
          const trimmed = editingDinnerItemName.trim();
          setEditingDinnerItemId(null);
          if (!trimmed || trimmed === originalName) return;
          startTransition(async () => {
            try {
              const updated = await updateDinnerItemAction(kitchenId, dinnerId, itemId, {
                name: trimmed,
              });
              onDinnersChange?.(updated);
              router.refresh();
            } catch (err: any) {
              toast.error(err?.message || "Failed to rename item.");
            }
          });
        };

        return (
          <Card className="relative overflow-hidden border border-amber-500/25 bg-card rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
            {/* Subtle -45deg BETA corner ribbon */}
            <span
              aria-label="Beta"
              className="pointer-events-none select-none absolute top-[9px] -left-[22px] w-[72px] -rotate-45 bg-amber-500/15 border-y border-amber-500/30 text-amber-600 dark:text-amber-400 text-[8px] font-mono font-bold uppercase tracking-widest text-center py-[2px] leading-none"
            >
              beta
            </span>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/60">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-sm sm:text-base font-semibold text-foreground tracking-tight truncate">
                  {t.dinners.shoppingSectionTitle}
                </h3>
                <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 tabular-nums">
                  {totalUnboughtCount}
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground hidden sm:inline shrink-0">
                {t.dinners.shoppingSectionSubtitle}
              </span>
            </div>

            <div className="space-y-4">
              {openDinners.map(({ dinner, unbought }) => {
                const isDinnerPrivileged = isAdmin || dinner.created_by === currentUserId;
                const draftName = dinnerItemDrafts[dinner.id] || "";

                return (
                  <div key={dinner.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {dinner.title}
                      </span>
                      {onOpenDinner && (
                        <button
                          type="button"
                          onClick={() => onOpenDinner(dinner.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
                        >
                          <span>{t.dinners.shoppingManage}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <form
                      onSubmit={(e) => handleAddDinnerItem(dinner.id, e)}
                      className="flex items-center gap-2"
                    >
                      <div className="relative flex-1 min-w-0">
                        <Plus className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                        <Input
                          value={draftName}
                          onChange={(e) =>
                            setDinnerItemDrafts((prev) => ({
                              ...prev,
                              [dinner.id]: e.target.value,
                            }))
                          }
                          placeholder={t.dinners.addItemPlaceholder}
                          disabled={isPending}
                          maxLength={255}
                          className="h-8 pl-8 pr-3 text-xs rounded-lg bg-secondary/30 border-border/70"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        variant="secondary"
                        disabled={isPending || !draftName.trim()}
                        className="h-8 rounded-lg px-3 text-xs font-medium shrink-0 cursor-pointer"
                      >
                        {t.dinners.addItemBtn}
                      </Button>
                    </form>

                    {unbought.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {unbought.map((item) => {
                        const canManageItem =
                          isDinnerPrivileged || item.added_by === currentUserId;
                        const isEditing = editingDinnerItemId === item.id;
                        const showAddedBy =
                          item.added_by_name &&
                          (isDinnerPrivileged || item.added_by !== dinner.created_by);

                        return (
                          <div
                            key={item.id}
                            className="group flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl border border-border/70 bg-secondary/30 hover:bg-amber-500/[0.05] hover:border-amber-500/35 transition-all"
                          >
                            {isEditing ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSaveDinnerItemName(dinner.id, item.id, item.name);
                                }}
                                className="flex items-center gap-1.5 flex-1 min-w-0"
                              >
                                <Input
                                  value={editingDinnerItemName}
                                  onChange={(e) => setEditingDinnerItemName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") setEditingDinnerItemId(null);
                                  }}
                                  autoFocus
                                  maxLength={255}
                                  className="h-7 text-xs rounded-md bg-background flex-1 min-w-0"
                                />
                                <Button
                                  type="submit"
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 px-2 text-[11px] rounded-md shrink-0 cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </Button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDinnerItemId(null)}
                                  className="h-7 w-6 text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
                                  aria-label={t.dinners.cancel}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </form>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleMarkDinnerItemBought(
                                      dinner.id,
                                      dinner.title,
                                      item.id,
                                      item.name
                                    )
                                  }
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60"
                                >
                                  <span className="w-5 h-5 rounded-md border border-border/90 bg-background group-hover:border-amber-500/60 flex items-center justify-center shrink-0 transition-colors">
                                    <Check className="w-3 h-3 text-transparent group-hover:text-amber-500 transition-colors" />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <span className="text-xs sm:text-sm font-semibold text-foreground block truncate leading-tight">
                                      {item.name}
                                    </span>
                                    {showAddedBy && (
                                      <span className="text-[10px] text-muted-foreground block truncate">
                                        {t.dinners.addedBy.replace("{name}", item.added_by_name!)}
                                      </span>
                                    )}
                                  </div>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() =>
                                      handleMarkDinnerItemBought(
                                        dinner.id,
                                        dinner.title,
                                        item.id,
                                        item.name
                                      )
                                    }
                                    className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline px-1 cursor-pointer"
                                  >
                                    {t.dinners.shoppingMarkBought}
                                  </button>

                                  {canManageItem && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        onClick={() => {
                                          setEditingDinnerItemId(item.id);
                                          setEditingDinnerItemName(item.name);
                                        }}
                                        className="h-7 w-7 rounded-md text-muted-foreground/50 hover:text-foreground hover:bg-secondary flex items-center justify-center transition-colors cursor-pointer"
                                        title={t.dinners.edit}
                                        aria-label={`Edit ${item.name}`}
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        onClick={() => handleRemoveDinnerItem(dinner.id, item.id)}
                                        className="h-7 w-7 rounded-md text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors cursor-pointer"
                                        title={t.dinners.delete}
                                        aria-label={`Delete ${item.name}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })()}

      {/* 2. ACTIVE SHOPPING CHECKLIST WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column: Your Basket */}
        <Card className="border border-border/70 bg-card rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="pb-3 border-b border-border/60">
            {/* Header Row */}
            <div className="flex items-center justify-between gap-3">
              {/* Left: "Dein Korb" + compact count pill */}
              <div className="text-base sm:text-lg font-semibold tracking-tight text-foreground flex items-center gap-2">
                <span>{t.cart.title}</span>
                <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border/60 tabular-nums">
                  {myCartItems.length}
                </span>
              </div>

              {/* Right Action Cluster */}
              <div className="flex items-center gap-2 shrink-0">
                {myCartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    disabled={isPending}
                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center rounded-lg transition-colors cursor-pointer"
                    title="Empty basket"
                    aria-label="Empty basket"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={myCartItems.length === 0}
                  className="h-8 px-3 rounded-lg bg-primary text-primary-foreground font-medium text-xs flex items-center gap-1.5 shadow-xs hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title="Proceed to checkout"
                >
                  <span>{t.cart.checkout}</span>
                </button>
              </div>
            </div>
          </div>

          {myCartItems.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-border bg-muted/20 space-y-2.5">
              <div className="w-10 h-10 rounded-2xl bg-muted/60 border border-border flex items-center justify-center mx-auto text-muted-foreground">
                <CartIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <p className="text-xs sm:text-sm font-semibold text-foreground">
                  {t.supermarket.basketEmptyTitle}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {neededItems.length > 0
                    ? t.supermarket.neededItemsEmptyHint
                    : t.supermarket.basketEmptySub}
                </p>
              </div>
              {onSwitchTab && (
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onSwitchTab("kitchen")}
                    className="rounded-xl text-xs font-semibold gap-1.5 h-8.5 px-3.5 cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>{t.supermarket.goToBoard}</span>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {myCartItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 sm:p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 min-h-[56px] select-none bg-secondary/40 border-border/80 shadow-2xs"
                >
                  {/* Being in the cart is the "done" state: no separate tick step. */}
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <span
                      aria-hidden
                      className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-accent-brand text-accent-foreground shadow-xs"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <span className="text-sm sm:text-base font-semibold block truncate leading-tight text-foreground">
                        {item.name}
                      </span>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {item.pantry_item_id
                            ? `${t.cart.inBasket} · ${t.cart.staple}`
                            : t.cart.inBasket}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleReturnToList(item)}
                      disabled={isPending}
                      className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
                      title={locale === "de" ? "Aus dem Korb entfernen (zurück auf die Liste)" : "Remove from cart (back to the shopping list)"}
                      aria-label={`Remove ${item.name} from cart`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </Button>

                    {!item.pantry_item_id && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveItem(item)}
                        disabled={isPending}
                        className="h-8 w-8 p-0 rounded-lg text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        title={locale === "de" ? "Eintrag endgültig löschen" : "Delete item permanently"}
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Right Column: Roommate Carts (Read-Only) */}
        <Card className="border border-border/70 bg-card rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-border/60">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-foreground tracking-tight">
                {t.supermarket.stagedByRoommates}
              </h3>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border/60 tabular-nums">
                {otherCartItems.length}
              </span>
            </div>
          </div>

          {otherCartItems.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-border bg-muted/20">
              <p className="text-xs text-muted-foreground">
                {t.supermarket.stagedByRoommatesEmpty}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {otherCartItems.map((item) => {
                const isGuest = item.is_guest_staged;
                const attribution = isGuest
                  ? "Guest"
                  : item.purchased_by_name
                  ? capitalize(item.purchased_by_name)
                  : terminology.cartAttributionFallback;

                return (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3 text-sm hover:bg-muted/40 px-2 rounded-xl transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 flex-wrap">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isGuest ? "bg-accent-ochre" : "bg-accent-sage/70"
                        }`}
                      />
                      <span className="font-medium text-muted-foreground truncate">
                        {item.name}
                      </span>
                      {item.pantry_item_id && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 font-medium text-muted-foreground shrink-0 border-border"
                        >
                          {t.cart.staple}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isGuest ? (
                        <Badge
                          variant="warm"
                          className="text-[10px] px-2 py-0.5 font-medium shrink-0 bg-accent-ochre/15 text-accent-warning border-accent-ochre/30 gap-1"
                        >
                          <User className="w-3 h-3" />
                          <span>Guest</span>
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-2 py-0.5 text-muted-foreground shrink-0 bg-muted/40 border-border gap-1"
                        >
                          <User className="w-3 h-3 text-muted-foreground/70" />
                          <span>In {attribution}&apos;s Cart</span>
                        </Badge>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDuplicateItem(item)}
                        className="h-7 px-2 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-lg cursor-pointer"
                        title="Add duplicate to my basket"
                      >
                        <Plus className="w-3 h-3 mr-0.5" />
                        <span>Duplicate</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <CheckoutDialog
        kitchenId={kitchenId}
        stagedCartItems={myCartItems.map((i) => ({
          id: i.id,
          name: i.name,
          pantry_item_id: i.pantry_item_id,
        }))}
        isOpen={isCheckoutModalOpen}
        onOpenChange={setIsCheckoutModalOpen}
      />
    </div>
  );
}
