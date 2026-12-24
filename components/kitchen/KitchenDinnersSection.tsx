"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import type {
  DinnerSettlementMode,
  KitchenDinnerItem,
  KitchenDinnerWithDetails,
} from "@/types";
import { computeDinnerSettlement, fromCents } from "@/lib/dinner-settlement";
import {
  addDinnerItemAction,
  archiveDinnerAction,
  createDinnerAction,
  deleteDinnerAction,
  removeDinnerItemAction,
  reopenDinnerAction,
  settleDinnerAction,
  toggleSettlementPaidAction,
  updateDinnerAction,
  updateDinnerItemAction,
  upsertDinnerRsvpAction,
} from "@/app/actions/dinner";
import { useTranslation } from "@/lib/i18n";
import { cn, formatCurrency } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  UtensilsCrossed,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  Check,
  Trash2,
  Calendar,
  Clock,
  Users,
  ArrowRight,
  RotateCcw,
  Archive,
  Pencil,
  Loader2,
  Sparkles,
  UserCheck,
  ShoppingCart,
  X,
} from "lucide-react";
import { toast } from "sonner";

export interface KitchenDinnersSectionProps {
  kitchenId: string;
  dinners: KitchenDinnerWithDetails[];
  currentUserId: string;
  isAdmin: boolean;
  preferredCurrency?: string;
  onDinnersChange?: (dinners: KitchenDinnerWithDetails[]) => void;
  focusDinnerId?: string | null;
  onFocusDinnerHandled?: () => void;
  onOpenShopping?: () => void;
}

function parsePriceInput(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return Math.round(num * 100) / 100;
}

function formatEventDate(iso: string, locale: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

function splitIsoToDateAndTime(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  try {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  } catch {
    return { date: "", time: "" };
  }
}

export function KitchenDinnersSection({
  kitchenId,
  dinners: initialDinners,
  currentUserId,
  isAdmin,
  preferredCurrency = "EUR",
  onDinnersChange,
  focusDinnerId,
  onFocusDinnerHandled,
  onOpenShopping,
}: KitchenDinnersSectionProps) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const [dinners, setDinners] = useState<KitchenDinnerWithDetails[]>(initialDinners);
  const [isSectionExpanded, setIsSectionExpanded] = useState(
    Boolean(focusDinnerId)
  );
  const [expandedDinnerId, setExpandedDinnerId] = useState<string | null>(
    focusDinnerId ?? initialDinners.find((d) => d.status !== "ARCHIVED")?.id ?? null
  );
  const [showArchived, setShowArchived] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Create/Edit modal state
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingDinner, setEditingDinner] = useState<KitchenDinnerWithDetails | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formTime, setFormTime] = useState("");
  const [formMode, setFormMode] = useState<DinnerSettlementMode>("DIRECT");

  const commitDinners = (updated: KitchenDinnerWithDetails[]) => {
    setDinners(updated);
    onDinnersChange?.(updated);
  };

  useEffect(() => {
    setDinners(initialDinners);
  }, [initialDinners]);

  useEffect(() => {
    if (focusDinnerId) {
      setIsSectionExpanded(true);
      setExpandedDinnerId(focusDinnerId);
      onFocusDinnerHandled?.();
    }
  }, [focusDinnerId, onFocusDinnerHandled]);

  const activeDinners = useMemo(
    () => dinners.filter((d) => d.status !== "ARCHIVED"),
    [dinners]
  );
  const archivedDinners = useMemo(
    () => dinners.filter((d) => d.status === "ARCHIVED"),
    [dinners]
  );

  const openCreateDialog = () => {
    setEditingDinner(null);
    setFormTitle("");
    setFormDesc("");
    setFormDate("");
    setFormTime("");
    setFormMode("DIRECT");
    setIsDialogOpen(true);
  };

  const openEditDialog = (dinner: KitchenDinnerWithDetails) => {
    const parts = splitIsoToDateAndTime(dinner.event_date);
    setEditingDinner(dinner);
    setFormTitle(dinner.title);
    setFormDesc(dinner.description || "");
    setFormDate(parts.date);
    setFormTime(parts.time);
    setFormMode(dinner.settlement_mode);
    setIsDialogOpen(true);
  };

  const handleSaveDialog = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    if (!title) return;

    const eventDateIso = formDate
      ? new Date(`${formDate}T${formTime || "19:00"}`).toISOString()
      : null;

    startTransition(async () => {
      try {
        if (editingDinner) {
          const updated = await updateDinnerAction(kitchenId, editingDinner.id, {
            title,
            description: formDesc.trim() || null,
            eventDate: eventDateIso,
            settlementMode: formMode,
          });
          commitDinners(updated);
          toast.success(locale === "de" ? "Küchenessen aktualisiert" : "Dinner updated");
        } else {
          const updated = await createDinnerAction(kitchenId, {
            title,
            description: formDesc.trim() || null,
            eventDate: eventDateIso,
            currency: preferredCurrency,
            settlementMode: formMode,
          });
          commitDinners(updated);
          setIsSectionExpanded(true);
          const newest = updated.find(
            (d) => !dinners.some((existing) => existing.id === d.id)
          );
          if (newest) setExpandedDinnerId(newest.id);
          toast.success(locale === "de" ? "Küchenessen erstellt" : "Dinner created");
        }
        setIsDialogOpen(false);
        router.refresh();
      } catch (err: any) {
        toast.error(err?.message || "Failed to save dinner.");
      }
    });
  };

  const nextDinner = activeDinners[0];
  const nextHeadcount = nextDinner
    ? nextDinner.rsvps
        .filter((r) => r.status === "GOING")
        .reduce((sum, r) => sum + 1 + r.plus_ones, 0)
    : 0;

  return (
    <Card className="border border-border/70 bg-card rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
      {/* Expandable Section Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsSectionExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
          aria-expanded={isSectionExpanded}
        >
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-semibold text-foreground tracking-tight">
                {t.dinners.sectionTitle}
              </h3>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border/60 tabular-nums">
                {activeDinners.length}
              </span>
              {!isSectionExpanded && nextDinner && (
                <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                  · {nextDinner.title} ({nextHeadcount} {t.dinners.headcount})
                </span>
              )}
            </div>
            {!isSectionExpanded && (
              <p className="text-[11px] text-muted-foreground truncate">
                {nextDinner
                  ? `${nextDinner.title} · ${nextHeadcount} ${t.dinners.headcount}`
                  : t.dinners.sectionSubtitle}
              </p>
            )}
          </div>
          <span className="text-muted-foreground group-hover:text-foreground transition-colors shrink-0 mr-1">
            {isSectionExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={openCreateDialog}
          className="h-8 rounded-lg text-xs font-medium px-2.5 border-border/70 hover:bg-secondary shrink-0 gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t.dinners.newDinnerBtn}</span>
        </Button>
      </div>

      {/* Expanded Body */}
      {isSectionExpanded && (
        <div className="pt-3 border-t border-border/60 space-y-3">
          {activeDinners.length === 0 ? (
            <div className="py-6 px-4 text-center rounded-xl border border-dashed border-border/80 bg-muted/20 space-y-2">
              <p className="text-xs font-semibold text-foreground">{t.dinners.emptyTitle}</p>
              <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                {t.dinners.emptyDesc}
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={openCreateDialog}
                className="h-8 rounded-lg text-xs font-medium gap-1 cursor-pointer mt-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.dinners.newDinnerBtn}</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeDinners.map((dinner) => (
                <DinnerCard
                  key={dinner.id}
                  kitchenId={kitchenId}
                  dinner={dinner}
                  currentUserId={currentUserId}
                  isAdmin={isAdmin}
                  isExpanded={expandedDinnerId === dinner.id}
                  onToggleExpand={() =>
                    setExpandedDinnerId((prev) => (prev === dinner.id ? null : dinner.id))
                  }
                  onEdit={() => openEditDialog(dinner)}
                  onDinnersUpdated={(updated) => {
                    commitDinners(updated);
                    router.refresh();
                  }}
                  onOpenShopping={onOpenShopping}
                />
              ))}
            </div>
          )}

          {/* Archived / Past Dinners Toggle */}
          {archivedDinners.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowArchived((prev) => !prev)}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 cursor-pointer px-1"
              >
                {showArchived ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {t.dinners.pastDinners} ({archivedDinners.length})
                </span>
              </button>

              {showArchived && (
                <div className="mt-2 space-y-2 opacity-90">
                  {archivedDinners.map((dinner) => (
                    <DinnerCard
                      key={dinner.id}
                      kitchenId={kitchenId}
                      dinner={dinner}
                      currentUserId={currentUserId}
                      isAdmin={isAdmin}
                      isExpanded={expandedDinnerId === dinner.id}
                      onToggleExpand={() =>
                        setExpandedDinnerId((prev) => (prev === dinner.id ? null : dinner.id))
                      }
                      onEdit={() => openEditDialog(dinner)}
                      onDinnersUpdated={(updated) => {
                        commitDinners(updated);
                        router.refresh();
                      }}
                      onOpenShopping={onOpenShopping}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Dinner Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[460px] p-0 gap-0">
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-border/60 text-left space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <UtensilsCrossed className="w-4 h-4" />
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                {editingDinner ? t.dinners.edit : t.dinners.createTitle}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed pl-[42px]">
              {t.dinners.createDesc}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDialog} className="flex flex-col min-h-0 flex-1">
            <div className="px-6 py-5 space-y-5 overflow-y-auto">
              {/* Title */}
              <div className="space-y-2">
                <Label
                  htmlFor="dinner-title"
                  className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                >
                  {t.dinners.fieldTitle}
                </Label>
                <Input
                  id="dinner-title"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t.dinners.fieldTitlePlaceholder}
                  maxLength={255}
                  required
                  autoFocus
                  className="h-10 rounded-xl bg-secondary/40 border-border/80 text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                />
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label
                  htmlFor="dinner-desc"
                  className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                >
                  {t.dinners.fieldDescription}
                </Label>
                <textarea
                  id="dinner-desc"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder={t.dinners.fieldDescriptionPlaceholder}
                  rows={2}
                  maxLength={1000}
                  className="w-full rounded-xl border border-border/80 bg-secondary/40 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 resize-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60 transition-colors"
                />
              </div>

              {/* Split Date & Time */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="dinner-date"
                    className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    {t.dinners.fieldDate}
                  </Label>
                  {(formDate || formTime) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormDate("");
                        setFormTime("");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>{t.dinners.clearDate}</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-[1fr_120px] gap-2.5">
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="dinner-date"
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="h-10 pl-9 pr-3 rounded-xl bg-secondary/40 border-border/80 text-sm dark:[color-scheme:dark] focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                    />
                  </div>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="dinner-time"
                      type="time"
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                      disabled={!formDate}
                      aria-label={t.dinners.fieldTime}
                      className="h-10 pl-9 pr-2.5 rounded-xl bg-secondary/40 border-border/80 text-sm dark:[color-scheme:dark] disabled:opacity-45 focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                    />
                  </div>
                </div>
              </div>

              {/* Settlement Mode Cards */}
              <div className="space-y-2">
                <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t.dinners.fieldMode}
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        mode: "DIRECT" as const,
                        title: t.dinners.modeDirect,
                        desc: t.dinners.modeDirectDesc,
                      },
                      {
                        mode: "ORGANIZER_PAYS" as const,
                        title: t.dinners.modeOrganizer,
                        desc: t.dinners.modeOrganizerDesc,
                      },
                    ]
                  ).map((opt) => {
                    const active = formMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setFormMode(opt.mode)}
                        className={cn(
                          "p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1",
                          active
                            ? "border-primary/60 bg-primary/[0.08] ring-1 ring-primary/20"
                            : "border-border/70 bg-secondary/30 hover:bg-secondary/60 hover:border-border"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {opt.title}
                          </span>
                          <span
                            className={cn(
                              "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border/90 bg-background/50"
                            )}
                          >
                            {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border/60 bg-secondary/20 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
                disabled={isPending}
                className="h-9 px-4 rounded-xl text-xs font-medium border-border/70 cursor-pointer"
              >
                {t.dinners.cancel}
              </Button>
              <Button
                type="submit"
                disabled={isPending || !formTitle.trim()}
                className="h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {isPending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    <span>{t.dinners.creating}</span>
                  </>
                ) : editingDinner ? (
                  t.dinners.save
                ) : (
                  t.dinners.createSubmit
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

interface DinnerCardProps {
  kitchenId: string;
  dinner: KitchenDinnerWithDetails;
  currentUserId: string;
  isAdmin: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onDinnersUpdated: (dinners: KitchenDinnerWithDetails[]) => void;
  onOpenShopping?: () => void;
}

function DinnerCard({
  kitchenId,
  dinner,
  currentUserId,
  isAdmin,
  isExpanded,
  onToggleExpand,
  onEdit,
  onDinnersUpdated,
  onOpenShopping,
}: DinnerCardProps) {
  const { t, locale } = useTranslation();
  const [isPending, startTransition] = useTransition();

  // Local item add form
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [showAddItem, setShowAddItem] = useState(false);
  const [showBoughtItems, setShowBoughtItems] = useState(false);
  const [showSplitDetails, setShowSplitDetails] = useState(false);

  // Local RSVP note draft
  const myRsvp = dinner.rsvps.find((r) => r.user_id === currentUserId);
  const [noteDraft, setNoteDraft] = useState(myRsvp?.note || "");
  useEffect(() => {
    setNoteDraft(myRsvp?.note || "");
  }, [myRsvp?.note]);

  // Local price edit drafts
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  // Live preview mode selector (synced with dinner.settlement_mode)
  const [previewMode, setPreviewMode] = useState<DinnerSettlementMode>(dinner.settlement_mode);
  useEffect(() => {
    setPreviewMode(dinner.settlement_mode);
  }, [dinner.settlement_mode]);

  const isPrivileged = isAdmin || dinner.created_by === currentUserId;
  const isOpen = dinner.status === "OPEN";
  const isSettled = dinner.status === "SETTLED";

  const goingRsvps = dinner.rsvps.filter((r) => r.status === "GOING");
  const totalPlusOnes = goingRsvps.reduce((sum, r) => sum + r.plus_ones, 0);
  const totalHeadcount = goingRsvps.length + totalPlusOnes;

  const plan = useMemo(
    () =>
      computeDinnerSettlement({
        rsvps: dinner.rsvps,
        items: dinner.items,
        mode: isOpen ? previewMode : dinner.settlement_mode,
        organizerUserId: dinner.created_by,
        organizerName: dinner.created_by_name,
      }),
    [dinner, isOpen, previewMode]
  );

  const missingPriceItemsCount = dinner.items.filter(
    (i) => i.is_purchased && (i.price === null || i.price === 0)
  ).length;

  const handleRsvp = (status: "GOING" | "NOT_GOING", plusOnes?: number, note?: string | null) => {
    startTransition(async () => {
      try {
        const updated = await upsertDinnerRsvpAction(kitchenId, dinner.id, {
          status,
          plusOnes: plusOnes ?? myRsvp?.plus_ones ?? 0,
          note: note !== undefined ? note : myRsvp?.note ?? null,
        });
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to update RSVP.");
      }
    });
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newItemName.trim();
    if (!name) return;

    const parsedPrice = parsePriceInput(newItemPrice);
    if (Number.isNaN(parsedPrice)) {
      toast.error(locale === "de" ? "Ungültiger Preis" : "Invalid price");
      return;
    }

    startTransition(async () => {
      try {
        const updated = await addDinnerItemAction(kitchenId, dinner.id, {
          name,
          isPurchased: parsedPrice !== null,
          price: parsedPrice,
        });
        setNewItemName("");
        setNewItemPrice("");
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to add item.");
      }
    });
  };

  const handleToggleItemPurchased = (item: KitchenDinnerItem) => {
    if (!isOpen) return;
    startTransition(async () => {
      try {
        const updated = await updateDinnerItemAction(kitchenId, dinner.id, item.id, {
          isPurchased: !item.is_purchased,
        });
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to update item.");
      }
    });
  };

  const handleSaveItemPrice = (item: KitchenDinnerItem) => {
    const raw = priceDrafts[item.id];
    if (raw === undefined) return;
    const parsed = parsePriceInput(raw);
    if (Number.isNaN(parsed)) {
      toast.error(locale === "de" ? "Ungültiger Preis" : "Invalid price");
      return;
    }
    if (parsed === item.price) {
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }
    startTransition(async () => {
      try {
        const updated = await updateDinnerItemAction(kitchenId, dinner.id, item.id, {
          price: parsed,
        });
        setPriceDrafts((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to update price.");
      }
    });
  };

  const handleRemoveItem = (itemId: string) => {
    startTransition(async () => {
      try {
        const updated = await removeDinnerItemAction(kitchenId, dinner.id, itemId);
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to remove item.");
      }
    });
  };

  const handleSettle = () => {
    startTransition(async () => {
      try {
        const updated = await settleDinnerAction(kitchenId, dinner.id, previewMode);
        onDinnersUpdated(updated);
        toast.success(locale === "de" ? "Kostenaufteilung erstellt" : "Cost split finalized");
      } catch (err: any) {
        toast.error(err?.message || "Failed to settle dinner.");
      }
    });
  };

  const handleReopen = () => {
    startTransition(async () => {
      try {
        const updated = await reopenDinnerAction(kitchenId, dinner.id);
        onDinnersUpdated(updated);
        toast.success(locale === "de" ? "Küchenessen wieder geöffnet" : "Dinner reopened");
      } catch (err: any) {
        toast.error(err?.message || "Failed to reopen dinner.");
      }
    });
  };

  const handleArchive = () => {
    startTransition(async () => {
      try {
        const updated = await archiveDinnerAction(kitchenId, dinner.id);
        onDinnersUpdated(updated);
        toast.success(locale === "de" ? "Küchenessen archiviert" : "Dinner archived");
      } catch (err: any) {
        toast.error(err?.message || "Failed to archive dinner.");
      }
    });
  };

  const handleDelete = () => {
    if (typeof window !== "undefined" && !window.confirm(t.dinners.confirmDelete)) return;
    startTransition(async () => {
      try {
        const updated = await deleteDinnerAction(kitchenId, dinner.id);
        onDinnersUpdated(updated);
        toast.success(locale === "de" ? "Küchenessen gelöscht" : "Dinner deleted");
      } catch (err: any) {
        toast.error(err?.message || "Failed to delete dinner.");
      }
    });
  };

  const handleTogglePaid = (settlementId: string, nextPaid: boolean) => {
    startTransition(async () => {
      try {
        const updated = await toggleSettlementPaidAction(
          kitchenId,
          dinner.id,
          settlementId,
          nextPaid
        );
        onDinnersUpdated(updated);
      } catch (err: any) {
        toast.error(err?.message || "Failed to update transfer status.");
      }
    });
  };

  const statusBadgeClass =
    dinner.status === "OPEN"
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
      : dinner.status === "SETTLED"
      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
      : "bg-muted text-muted-foreground border-border";

  const statusLabel =
    dinner.status === "OPEN"
      ? t.dinners.statusOpen
      : dinner.status === "SETTLED"
      ? t.dinners.statusSettled
      : t.dinners.statusArchived;

  return (
    <div className="rounded-xl border border-border/70 bg-secondary/20 overflow-hidden">
      {/* Dinner Summary Header */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-secondary/40 transition-colors cursor-pointer"
        aria-expanded={isExpanded}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-foreground truncate">
              {dinner.title}
            </span>
            <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 font-medium", statusBadgeClass)}>
              {statusLabel}
            </Badge>
            {myRsvp?.status === "GOING" && (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 bg-primary/10 text-primary border-primary/20"
              >
                {t.dinners.going}
                {myRsvp.plus_ones > 0 ? ` (+${myRsvp.plus_ones})` : ""}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
            {dinner.event_date && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {formatEventDate(dinner.event_date, locale)}
              </span>
            )}
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="w-3 h-3" />
              {totalHeadcount} {t.dinners.headcount}
              {totalPlusOnes > 0 && (
                <span>({t.dinners.inclPlusOnes.replace("{count}", String(totalPlusOnes))})</span>
              )}
            </span>
            {plan.totalCents > 0 && (
              <span className="font-mono font-medium text-foreground tabular-nums">
                {formatCurrency(fromCents(plan.totalCents), dinner.currency)}
              </span>
            )}
          </div>
        </div>
        <span className="text-muted-foreground shrink-0">
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {/* Dinner Expanded Workspace */}
      {isExpanded && (
        <div className="px-3.5 pb-4 pt-3 border-t border-border/60 bg-background/40 space-y-5">
          {/* Meta & Organizer Actions */}
          {(dinner.description || isPrivileged) && (
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                {dinner.description && (
                  <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap">
                    {dinner.description}
                  </p>
                )}
                {dinner.created_by_name && (
                  <p className="text-[11px] text-muted-foreground">
                    {t.dinners.organizer}: <span className="font-medium">{dinner.created_by_name}</span>
                  </p>
                )}
              </div>

              {isPrivileged && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {isOpen && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={onEdit}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1" />
                      {t.dinners.edit}
                    </Button>
                  )}
                  {dinner.status !== "ARCHIVED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleArchive}
                      disabled={isPending}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5 mr-1" />
                      {t.dinners.archiveDinner}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleDelete}
                    disabled={isPending}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                    aria-label={t.dinners.delete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* 1. RSVP & Plus-Ones */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                {t.dinners.attendees} ({totalHeadcount})
              </span>

              {isOpen && (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex rounded-lg border border-border/70 bg-secondary/40 p-0.5">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRsvp("GOING", myRsvp?.plus_ones ?? 0)}
                      className={cn(
                        "h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
                        myRsvp?.status === "GOING"
                          ? "bg-emerald-500 text-white shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t.dinners.going}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRsvp("NOT_GOING", 0)}
                      className={cn(
                        "h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
                        myRsvp?.status === "NOT_GOING"
                          ? "bg-background text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t.dinners.notGoing}
                    </button>
                  </div>

                  {myRsvp?.status === "GOING" && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-background px-1.5 h-8">
                      <span className="text-[11px] text-muted-foreground pr-0.5">
                        {t.dinners.plusOnes}:
                      </span>
                      <button
                        type="button"
                        disabled={isPending || myRsvp.plus_ones <= 0}
                        onClick={() => handleRsvp("GOING", Math.max(0, myRsvp.plus_ones - 1))}
                        className="h-5 w-5 rounded flex items-center justify-center hover:bg-secondary disabled:opacity-40 cursor-pointer"
                        aria-label="Decrease plus-ones"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-mono font-semibold w-4 text-center tabular-nums">
                        {myRsvp.plus_ones}
                      </span>
                      <button
                        type="button"
                        disabled={isPending || myRsvp.plus_ones >= 20}
                        onClick={() => handleRsvp("GOING", Math.min(20, myRsvp.plus_ones + 1))}
                        className="h-5 w-5 rounded flex items-center justify-center hover:bg-secondary disabled:opacity-40 cursor-pointer"
                        aria-label="Increase plus-ones"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {isOpen && myRsvp?.status === "GOING" && (
              <div className="flex items-center gap-2">
                <Input
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={() => {
                    if ((noteDraft.trim() || null) !== (myRsvp.note || null)) {
                      handleRsvp("GOING", myRsvp.plus_ones, noteDraft.trim() || null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleRsvp("GOING", myRsvp.plus_ones, noteDraft.trim() || null);
                    }
                  }}
                  placeholder={t.dinners.rsvpNotePlaceholder}
                  maxLength={255}
                  className="h-8 text-xs rounded-lg bg-background"
                />
              </div>
            )}

            {goingRsvps.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t.dinners.noAttendeesYet}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {goingRsvps.map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/20"
                  >
                    <UserCheck className="w-3 h-3 shrink-0" />
                    <span>
                      {r.user_name || "Member"}
                      {r.user_id === currentUserId ? ` (${t.dinners.youBadge})` : ""}
                      {r.plus_ones > 0 ? ` +${r.plus_ones}` : ""}
                    </span>
                    {r.note && (
                      <span className="text-[10px] opacity-75 italic">· {r.note}</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 2. Compact Shopping Summary Bar (unbought list lives in the Shopping tab) */}
          {(() => {
            const openItems = dinner.items.filter((i) => !i.is_purchased);
            const boughtItems = dinner.items.filter((i) => i.is_purchased);

            return (
              <div className="space-y-2.5 pt-3 border-t border-border/60">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                    <ShoppingCart className="w-3.5 h-3.5 text-amber-500/80 shrink-0" />
                    <span className="tabular-nums">
                      {t.dinners.itemsOpenCount.replace("{count}", String(openItems.length))}
                    </span>
                    {boughtItems.length > 0 && (
                      <>
                        <span className="opacity-40">·</span>
                        <button
                          type="button"
                          onClick={() => setShowBoughtItems((prev) => !prev)}
                          className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer tabular-nums"
                        >
                          <span>
                            {t.dinners.itemsBoughtCount.replace(
                              "{count}",
                              String(boughtItems.length)
                            )}
                          </span>
                          {showBoughtItems ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      </>
                    )}
                    {plan.totalCents > 0 && (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          {formatCurrency(fromCents(plan.totalCents), dinner.currency)}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isOpen && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowAddItem((prev) => !prev)}
                        className="h-7 px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground rounded-lg cursor-pointer gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{t.dinners.addItemBtn}</span>
                      </Button>
                    )}
                    {openItems.length > 0 && onOpenShopping && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={onOpenShopping}
                        className="h-7 px-2.5 text-[11px] font-medium rounded-lg border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer gap-1"
                      >
                        <span>{t.dinners.openInShopping}</span>
                        <ArrowRight className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </div>

                {isOpen && showAddItem && (
                  <form
                    onSubmit={(e) => {
                      handleAddItem(e);
                      setShowAddItem(false);
                    }}
                    className="flex items-center gap-2"
                  >
                    <Input
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder={t.dinners.addItemPlaceholder}
                      maxLength={255}
                      disabled={isPending}
                      autoFocus
                      className="h-8 text-xs rounded-lg bg-background flex-1 min-w-0"
                    />
                    <Input
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      placeholder={t.dinners.addPricePlaceholder}
                      inputMode="decimal"
                      disabled={isPending}
                      className="h-8 text-xs rounded-lg bg-background w-24 shrink-0 tabular-nums"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={isPending || !newItemName.trim()}
                      className="h-8 px-3 text-xs rounded-lg shrink-0 cursor-pointer"
                    >
                      {t.dinners.addItemBtn}
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddItem(false);
                        setNewItemName("");
                        setNewItemPrice("");
                      }}
                      className="h-8 w-7 rounded-lg text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label={t.dinners.cancel}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}

                {/* Bought items & price editor (collapsible, only shown when toggled or organizer has unpriced bought items) */}
                {boughtItems.length > 0 &&
                  (showBoughtItems || (isOpen && isPrivileged && missingPriceItemsCount > 0)) && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                        {t.dinners.editBoughtPrices}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {boughtItems.map((item) => {
                          const canEditPrice =
                            isOpen &&
                            (isPrivileged || item.purchased_by === currentUserId);
                          const canUndo =
                            isOpen &&
                            (isPrivileged || item.purchased_by === currentUserId);
                          const priceValue =
                            priceDrafts[item.id] !== undefined
                              ? priceDrafts[item.id]
                              : item.price !== null
                              ? String(item.price).replace(".", ",")
                              : "";

                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border bg-emerald-500/[0.04] border-emerald-500/20"
                            >
                              <button
                                type="button"
                                disabled={!canUndo || isPending}
                                onClick={() => handleToggleItemPurchased(item)}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                                title={canUndo ? t.dinners.cancel : undefined}
                              >
                                <span className="w-4 h-4 rounded bg-emerald-500 text-white flex items-center justify-center shrink-0">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span className="text-xs font-medium block truncate text-foreground">
                                    {item.name}
                                  </span>
                                  {item.purchased_by_name && (
                                    <span className="text-[10px] text-muted-foreground block truncate">
                                      {t.dinners.boughtBy.replace("{name}", item.purchased_by_name)}
                                      {item.added_by_name && item.added_by !== item.purchased_by
                                        ? ` · ${t.dinners.addedBy.replace("{name}", item.added_by_name)}`
                                        : ""}
                                    </span>
                                  )}
                                </div>
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                {canEditPrice ? (
                                  <Input
                                    value={priceValue}
                                    onChange={(e) =>
                                      setPriceDrafts((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => handleSaveItemPrice(item)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveItemPrice(item);
                                      }
                                    }}
                                    placeholder="0,00 €"
                                    inputMode="decimal"
                                    className="h-7 w-20 text-xs text-right font-mono rounded-md bg-background tabular-nums"
                                    aria-label={`Price for ${item.name}`}
                                  />
                                ) : (
                                  item.price !== null && (
                                    <span className="text-xs font-mono font-semibold text-foreground tabular-nums px-1">
                                      {formatCurrency(item.price, dinner.currency)}
                                    </span>
                                  )
                                )}
                                {isOpen && (isPrivileged || item.added_by === currentUserId) && (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleRemoveItem(item.id)}
                                    className="h-7 w-6 rounded-md text-muted-foreground/45 hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer"
                                    aria-label={`Delete ${item.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {isOpen && isPrivileged && missingPriceItemsCount > 0 && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          {t.dinners.missingPriceHint}
                        </p>
                      )}
                    </div>
                  )}
              </div>
            );
          })()}

          {/* 3. Cost Split & Settlements
               - OPEN + non-organizer: hidden when 0€; compact 1-line summary (expandable) once expenses exist.
               - OPEN + organizer/admin: compact hint when 0€; full controls once expenses exist.
               - SETTLED / ARCHIVED: always show transfer checklist + optional breakdown toggle. */}
          {(() => {
            const myBreakdown = plan.participants.find((p) => p.userId === currentUserId);
            const showFullSplit =
              !isOpen ||
              (isPrivileged && plan.totalCents > 0) ||
              (plan.totalCents > 0 && showSplitDetails);

            if (isOpen && plan.totalCents === 0) {
              if (!isPrivileged) return null;
              return (
                <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-muted-foreground/70" />
                    <span>{t.dinners.cannotSettleNoExpenses}</span>
                  </span>
                </div>
              );
            }

            if (isOpen && !isPrivileged && !showSplitDetails) {
              return (
                <button
                  type="button"
                  onClick={() => setShowSplitDetails(true)}
                  className="w-full pt-3 border-t border-border/60 flex items-center justify-between gap-3 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span className="font-medium text-foreground">
                      {t.dinners.totalSpent}:{" "}
                      <span className="font-mono tabular-nums">
                        {formatCurrency(fromCents(plan.totalCents), dinner.currency)}
                      </span>
                    </span>
                    {myBreakdown && myBreakdown.shareCents > 0 && (
                      <span className="font-mono tabular-nums">
                        · {t.dinners.share}:{" "}
                        {formatCurrency(fromCents(myBreakdown.shareCents), dinner.currency)}
                      </span>
                    )}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              );
            }

            if (!showFullSplit) return null;

            return (
              <div className="space-y-3 pt-3 border-t border-border/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                      {t.dinners.splitTitle}
                    </span>
                    {plan.totalHeadcount > 0 && plan.totalCents > 0 && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        · {formatCurrency(fromCents(plan.totalCents / plan.totalHeadcount), dinner.currency)} /{" "}
                        {t.dinners.perPerson.toLowerCase()}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    {isOpen && isPrivileged && (
                      <div className="inline-flex rounded-lg border border-border/70 bg-secondary/40 p-0.5">
                        <button
                          type="button"
                          onClick={() => setPreviewMode("DIRECT")}
                          className={cn(
                            "h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                            previewMode === "DIRECT"
                              ? "bg-card text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {t.dinners.modeDirect}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode("ORGANIZER_PAYS")}
                          className={cn(
                            "h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                            previewMode === "ORGANIZER_PAYS"
                              ? "bg-card text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {t.dinners.modeOrganizer}
                        </button>
                      </div>
                    )}

                    {isOpen && !isPrivileged && (
                      <button
                        type="button"
                        onClick={() => setShowSplitDetails(false)}
                        className="text-muted-foreground hover:text-foreground p-1 cursor-pointer"
                        aria-label="Collapse split details"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {plan.unattributedCents > 0 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {t.dinners.unattributedWarning.replace(
                      "{amount}",
                      formatCurrency(fromCents(plan.unattributedCents), dinner.currency)
                    )}
                  </p>
                )}

                {/* Per-Person Breakdown */}
                {plan.participants.length > 0 && (
                  <div className="rounded-lg border border-border/70 overflow-hidden bg-card">
                    <div className="divide-y divide-border/50">
                      {plan.participants.map((p) => (
                        <div
                          key={p.userId}
                          className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-foreground">{p.name}</span>
                              {p.headcount > 0 ? (
                                <span className="text-[10px] font-mono px-1.5 py-0 rounded bg-secondary text-muted-foreground border border-border/60 tabular-nums">
                                  {p.headcount}×
                                </span>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">
                                  ({t.dinners.notGoing})
                                </span>
                              )}
                            </div>
                            {p.itemsBought.length > 0 && (
                              <p className="text-[10px] text-muted-foreground truncate">
                                {t.dinners.boughtItemsLabel}:{" "}
                                {p.itemsBought.map((i) => i.name).join(", ")}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] tabular-nums">
                            <div className="hidden sm:block text-right text-muted-foreground">
                              <div>{t.dinners.paid}: {formatCurrency(fromCents(p.paidCents), dinner.currency)}</div>
                              <div>{t.dinners.share}: {formatCurrency(fromCents(p.shareCents), dinner.currency)}</div>
                            </div>
                            <span
                              className={cn(
                                "font-semibold min-w-[64px] text-right",
                                p.netCents > 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : p.netCents < 0
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground"
                              )}
                            >
                              {p.netCents > 0 ? "+" : ""}
                              {formatCurrency(fromCents(p.netCents), dinner.currency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Transfers: Preview (when OPEN) vs Persisted Checklist (when SETTLED/ARCHIVED) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {t.dinners.settlementPlan}
                      {isOpen ? ` (${t.dinners.settlementPreview})` : ""}
                    </span>

                    {isOpen && isPrivileged && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSettle}
                        disabled={isPending || !plan.canSettle}
                        className="h-8 px-3 text-xs rounded-lg cursor-pointer"
                      >
                        {t.dinners.finalizeSplit}
                      </Button>
                    )}

                    {isSettled && isPrivileged && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleReopen}
                        disabled={isPending}
                        className="h-7 px-2.5 text-xs rounded-lg cursor-pointer gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {t.dinners.reopenDinner}
                      </Button>
                    )}
                  </div>

                  {isOpen ? (
                    !plan.canSettle ? (
                      <p className="text-xs text-muted-foreground">
                        {plan.cannotSettleReason === "NO_ATTENDEES"
                          ? t.dinners.cannotSettleNoAttendees
                          : t.dinners.cannotSettleNoExpenses}
                      </p>
                    ) : plan.transfers.length === 0 ? (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        {t.dinners.noTransfersNeeded}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {plan.transfers.map((tr, idx) => (
                          <div
                            key={`${tr.fromUserId}-${tr.toUserId}-${idx}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-border/80 bg-card/70 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className="font-semibold text-foreground">{tr.fromName}</span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                              <span className="font-semibold text-foreground">{tr.toName}</span>
                            </div>
                            <span className="font-mono font-semibold text-foreground tabular-nums shrink-0">
                              {formatCurrency(fromCents(tr.amountCents), dinner.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  ) : dinner.settlements.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      {t.dinners.noTransfersNeeded}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {dinner.settlements.map((s) => {
                        const canToggle =
                          isPrivileged ||
                          s.from_user_id === currentUserId ||
                          s.to_user_id === currentUserId;
                        return (
                          <div
                            key={s.id}
                            className={cn(
                              "flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors",
                              s.is_paid
                                ? "bg-emerald-500/[0.06] border-emerald-500/25 opacity-80"
                                : "bg-card border-border/70"
                            )}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className={cn("font-semibold", s.is_paid && "line-through")}>
                                {s.from_user_name || "Member"}
                              </span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                              <span className={cn("font-semibold", s.is_paid && "line-through")}>
                                {s.to_user_name || "Member"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-semibold tabular-nums">
                                {formatCurrency(s.amount, dinner.currency)}
                              </span>
                              {canToggle ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={s.is_paid ? "outline" : "secondary"}
                                  disabled={isPending}
                                  onClick={() => handleTogglePaid(s.id, !s.is_paid)}
                                  className={cn(
                                    "h-7 px-2.5 text-[11px] rounded-md cursor-pointer",
                                    s.is_paid && "text-emerald-600 border-emerald-500/30"
                                  )}
                                >
                                  {s.is_paid ? (
                                    <>
                                      <Check className="w-3 h-3 mr-1" />
                                      {t.dinners.paidBadge}
                                    </>
                                  ) : (
                                    t.dinners.markPaid
                                  )}
                                </Button>
                              ) : (
                                s.is_paid && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] px-1.5 py-0 text-emerald-600 border-emerald-500/30"
                                  >
                                    {t.dinners.paidBadge}
                                  </Badge>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
