"use client";

import { useState, useMemo, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import type {
  CalendarEntry,
  CalendarEventCategory,
  CalendarRecurrenceRule,
  KitchenCalendarEvent,
  KitchenDinnerWithDetails,
} from "@/types";
import { buildCalendarEntries } from "@/lib/calendar-utils";
import { expandCalendarEntriesInRange } from "@/lib/ics";
import {
  createCalendarEventAction,
  deleteCalendarEventAction,
  removeDinnerFromCalendarAction,
  updateCalendarEventAction,
} from "@/app/actions/calendar";
import { createDinnerAction } from "@/app/actions/dinner";
import { regenerateCalendarTokenAction } from "@/app/actions/kitchen";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Check,
  Download,
  ExternalLink,
  List,
  Grid3X3,
  Loader2,
  MapPin,
  Pencil,
  Repeat,
  RefreshCw,
  Trash2,
  Users,
  UtensilsCrossed,
  Link2,
} from "lucide-react";
import { toast } from "sonner";

export interface KitchenCalendarSectionProps {
  kitchenId: string;
  kitchenName: string;
  calendarToken: string;
  events: KitchenCalendarEvent[];
  dinners: KitchenDinnerWithDetails[];
  currentUserId: string;
  isAdmin: boolean;
  baseUrl: string;
  preferredCurrency?: string;
  autoOpenCreate?: boolean;
  onAutoOpenHandled?: () => void;
  onEventsChange?: (events: KitchenCalendarEvent[]) => void;
  onDinnersChange?: (dinners: KitchenDinnerWithDetails[]) => void;
  onCalendarTokenChange?: (token: string) => void;
  onOpenDinner?: (dinnerId: string) => void;
}

const CATEGORY_ORDER: CalendarEventCategory[] = [
  "GENERAL",
  "CLEANING",
  "TRASH",
  "GUESTS",
  "AWAY",
  "BIRTHDAY",
];

const RECURRENCE_ORDER: CalendarRecurrenceRule[] = [
  "NONE",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
];

function getCategoryStyle(category: CalendarEventCategory | "DINNER") {
  switch (category) {
    case "DINNER":
      return {
        pill: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
      };
    case "CLEANING":
      return {
        pill: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
        dot: "bg-sky-500",
        badge: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25",
      };
    case "TRASH":
      return {
        pill: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
        dot: "bg-emerald-500",
        badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
      };
    case "GUESTS":
      return {
        pill: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
        dot: "bg-violet-500",
        badge: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25",
      };
    case "AWAY":
      return {
        pill: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
        dot: "bg-slate-500",
        badge: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/25",
      };
    case "BIRTHDAY":
      return {
        pill: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
        dot: "bg-rose-500",
        badge: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
      };
    default:
      return {
        pill: "bg-primary/10 text-foreground border-border",
        dot: "bg-primary",
        badge: "bg-secondary text-foreground border-border/70",
      };
  }
}

function toLocalDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${toLocalDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function buildMonthGridDays(year: number, month: number): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  // Monday = 0 .. Sunday = 6
  const startWeekday = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
  const gridStart = new Date(year, month, 1 - startWeekday);
  const days: Date[] = [];
  for (let i = 0; i < totalCells; i++) {
    days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  }
  return days;
}

function formatTimeRange(
  start: Date,
  end: Date | null,
  isAllDay: boolean,
  locale: string,
  allDayLabel: string
): string {
  if (isAllDay) return allDayLabel;
  const loc = locale === "de" ? "de-DE" : "en-US";
  const tFmt = new Intl.DateTimeFormat(loc, { hour: "2-digit", minute: "2-digit" });
  if (!end) return tFmt.format(start);
  return `${tFmt.format(start)} – ${tFmt.format(end)}`;
}

export function KitchenCalendarSection({
  kitchenId,
  kitchenName,
  calendarToken,
  events,
  dinners,
  currentUserId,
  isAdmin,
  baseUrl,
  preferredCurrency = "EUR",
  autoOpenCreate = false,
  onAutoOpenHandled,
  onEventsChange,
  onDinnersChange,
  onCalendarTokenChange,
  onOpenDinner,
}: KitchenCalendarSectionProps) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const loc = locale === "de" ? "de-DE" : "en-US";
  const [isPending, startTransition] = useTransition();

  const today = useMemo(() => new Date(), []);
  const [cursorYear, setCursorYear] = useState(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getMonth());
  const [view, setView] = useState<"month" | "agenda">("month");

  // Default mobile view to Agenda
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 640) {
      setView("agenda");
    }
  }, []);

  // Dialog states
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<KitchenCalendarEvent | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<CalendarEntry | null>(null);
  const [isSubscribeOpen, setIsSubscribeOpen] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);

  // Create / Edit form state
  const [createType, setCreateType] = useState<"EVENT" | "DINNER">("EVENT");
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState<CalendarEventCategory>("GENERAL");
  const [formAllDay, setFormAllDay] = useState(false);
  const [formStart, setFormStart] = useState("");
  const [formEnd, setFormEnd] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formRecurrence, setFormRecurrence] = useState<CalendarRecurrenceRule>("NONE");
  const [formRecurrenceUntil, setFormRecurrenceUntil] = useState("");

  const entries = useMemo(() => buildCalendarEntries(events, dinners), [events, dinners]);

  const monthDays = useMemo(
    () => buildMonthGridDays(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const monthOccurrencesByDay = useMemo(() => {
    const start = new Date(monthDays[0].getFullYear(), monthDays[0].getMonth(), monthDays[0].getDate(), 0, 0, 0);
    const last = monthDays[monthDays.length - 1];
    const end = new Date(last.getFullYear(), last.getMonth(), last.getDate(), 23, 59, 59, 999);
    const expanded = expandCalendarEntriesInRange(entries, start, end);
    const map = new Map<string, typeof expanded>();
    for (const occ of expanded) {
      const k = dayKey(occ.occurrenceStart);
      const list = map.get(k) ?? [];
      list.push(occ);
      map.set(k, list);
    }
    return map;
  }, [entries, monthDays]);

  const agendaOccurrences = useMemo(() => {
    const start = new Date(cursorYear, cursorMonth, 1, 0, 0, 0);
    const end = new Date(cursorYear, cursorMonth + 2, 0, 23, 59, 59, 999);
    return expandCalendarEntriesInRange(entries, start, end);
  }, [entries, cursorYear, cursorMonth]);

  const agendaGrouped = useMemo(() => {
    const groups = new Map<string, { date: Date; items: typeof agendaOccurrences }>();
    for (const occ of agendaOccurrences) {
      const k = dayKey(occ.occurrenceStart);
      const existing = groups.get(k);
      if (existing) {
        existing.items.push(occ);
      } else {
        groups.set(k, { date: occ.occurrenceStart, items: [occ] });
      }
    }
    return Array.from(groups.values());
  }, [agendaOccurrences]);

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(loc, { weekday: "short" });
    // 2024-01-01 was a Monday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
  }, [loc]);

  const monthLabel = useMemo(() => {
    return new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" }).format(
      new Date(cursorYear, cursorMonth, 1)
    );
  }, [cursorYear, cursorMonth, loc]);

  const origin = typeof window !== "undefined" ? window.location.origin : baseUrl;
  const feedUrl = origin ? `${origin}/api/calendar/${calendarToken}/feed.ics` : `/api/calendar/${calendarToken}/feed.ics`;
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, "webcal://");

  const openCreateModal = (date?: Date) => {
    const base = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), 18, 0) : new Date();
    if (!date) {
      base.setHours(18, 0, 0, 0);
    }
    setEditingEvent(null);
    setCreateType("EVENT");
    setFormTitle("");
    setFormCategory("GENERAL");
    setFormAllDay(false);
    setFormStart(toLocalDateTimeInput(base));
    setFormEnd("");
    setFormLocation("");
    setFormDescription("");
    setFormRecurrence("NONE");
    setFormRecurrenceUntil("");
    setIsCreateOpen(true);
  };

  useEffect(() => {
    if (!autoOpenCreate) return;
    openCreateModal();
    onAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenCreate]);

  const openEditModal = (ev: KitchenCalendarEvent) => {
    const start = new Date(ev.starts_at);
    const end = ev.ends_at ? new Date(ev.ends_at) : null;
    setEditingEvent(ev);
    setCreateType("EVENT");
    setFormTitle(ev.title);
    setFormCategory(ev.category);
    setFormAllDay(ev.is_all_day);
    setFormStart(ev.is_all_day ? toLocalDateInput(start) : toLocalDateTimeInput(start));
    setFormEnd(end ? (ev.is_all_day ? toLocalDateInput(end) : toLocalDateTimeInput(end)) : "");
    setFormLocation(ev.location || "");
    setFormDescription(ev.description || "");
    setFormRecurrence(ev.recurrence_rule);
    setFormRecurrenceUntil(ev.recurrence_until || "");
    setSelectedEntry(null);
    setIsCreateOpen(true);
  };

  const handleToggleAllDay = (checked: boolean) => {
    setFormAllDay(checked);
    if (!formStart) return;
    if (checked) {
      setFormStart(formStart.slice(0, 10));
      if (formEnd) setFormEnd(formEnd.slice(0, 10));
    } else {
      setFormStart(`${formStart.slice(0, 10)}T18:00`);
      if (formEnd) setFormEnd(`${formEnd.slice(0, 10)}T19:00`);
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    if (!title || !formStart) return;

    startTransition(async () => {
      try {
        if (createType === "DINNER" && !editingEvent) {
          const eventDateIso = new Date(formStart).toISOString();
          const updatedDinners = await createDinnerAction(kitchenId, {
            title,
            description: formDescription.trim() || null,
            eventDate: eventDateIso,
            currency: preferredCurrency,
          });
          onDinnersChange?.(updatedDinners);
          toast.success(t.calendar.dinnerCreated);
          setIsCreateOpen(false);
          router.refresh();
          return;
        }

        const startsIso = formAllDay
          ? new Date(`${formStart.slice(0, 10)}T00:00:00.000Z`).toISOString()
          : new Date(formStart).toISOString();
        const endsIso = formEnd
          ? formAllDay
            ? new Date(`${formEnd.slice(0, 10)}T00:00:00.000Z`).toISOString()
            : new Date(formEnd).toISOString()
          : null;

        if (editingEvent) {
          const updated = await updateCalendarEventAction(kitchenId, editingEvent.id, {
            title,
            description: formDescription.trim() || null,
            location: formLocation.trim() || null,
            category: formCategory,
            isAllDay: formAllDay,
            startsAt: startsIso,
            endsAt: endsIso,
            recurrenceRule: formRecurrence,
            recurrenceUntil: formRecurrence !== "NONE" && formRecurrenceUntil ? formRecurrenceUntil : null,
          });
          onEventsChange?.(updated);
          toast.success(t.calendar.eventUpdated);
        } else {
          const updated = await createCalendarEventAction(kitchenId, {
            title,
            description: formDescription.trim() || null,
            location: formLocation.trim() || null,
            category: formCategory,
            isAllDay: formAllDay,
            startsAt: startsIso,
            endsAt: endsIso,
            recurrenceRule: formRecurrence,
            recurrenceUntil: formRecurrence !== "NONE" && formRecurrenceUntil ? formRecurrenceUntil : null,
          });
          onEventsChange?.(updated);
          toast.success(t.calendar.eventCreated);
        }
        setIsCreateOpen(false);
        router.refresh();
      } catch (err: any) {
        toast.error(err?.message || "Failed to save event.");
      }
    });
  };

  const handleDeleteEvent = (eventId: string) => {
    startTransition(async () => {
      try {
        const updated = await deleteCalendarEventAction(kitchenId, eventId);
        onEventsChange?.(updated);
        setSelectedEntry(null);
        toast.success(t.calendar.eventDeleted);
        router.refresh();
      } catch (err: any) {
        toast.error(err?.message || "Failed to delete event.");
      }
    });
  };

  const handleRemoveDinnerFromCalendar = (dinnerId: string) => {
    startTransition(async () => {
      try {
        await removeDinnerFromCalendarAction(kitchenId, dinnerId);
        onDinnersChange?.(
          dinners.map((d) => (d.id === dinnerId ? { ...d, event_date: null } : d))
        );
        setSelectedEntry(null);
        toast.success(t.calendar.dinnerRemovedFromCal);
        router.refresh();
      } catch (err: any) {
        toast.error(err?.message || "Failed to remove Küchenessen from calendar.");
      }
    });
  };

  const handleCopyFeed = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopiedFeed(true);
      toast.success(t.calendar.feedCopied);
      setTimeout(() => setCopiedFeed(false), 2000);
    } catch {
      toast.error("Failed to copy feed URL.");
    }
  };

  const handleRegenerateFeed = async () => {
    if (!isAdmin || isRegenerating) return;
    setIsRegenerating(true);
    try {
      const { newToken } = await regenerateCalendarTokenAction(kitchenId);
      onCalendarTokenChange?.(newToken);
      toast.success(t.calendar.feedRegenerated);
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to regenerate link.");
    } finally {
      setIsRegenerating(false);
    }
  };

  const goPrevMonth = () => {
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
  };

  const selectedFullEvent =
    selectedEntry?.source === "EVENT"
      ? events.find((e) => e.id === selectedEntry.id) ?? null
      : null;

  const canModifySelectedDinner =
    selectedEntry?.source === "DINNER" &&
    (isAdmin || selectedEntry.created_by === currentUserId);

  const todayKey = dayKey(today);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-2.5">
          <div className="flex items-center rounded-lg border border-border/60 bg-secondary/40 p-0.5 shrink-0">
            <button
              type="button"
              onClick={goPrevMonth}
              className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card transition-colors cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="h-7 px-2.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-card transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.calendar.today}
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card transition-colors cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h2 className="text-base sm:text-lg font-semibold tracking-tight capitalize truncate">
            {monthLabel}
          </h2>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          {/* Month / Agenda switch */}
          <div className="flex items-center rounded-lg border border-border/60 bg-secondary/40 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setView("month")}
              className={cn(
                "h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer",
                view === "month"
                  ? "bg-card text-foreground shadow-2xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>{t.calendar.viewMonth}</span>
            </button>
            <button
              type="button"
              onClick={() => setView("agenda")}
              className={cn(
                "h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer",
                view === "agenda"
                  ? "bg-card text-foreground shadow-2xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <List className="w-3.5 h-3.5" />
              <span>{t.calendar.viewAgenda}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsSubscribeOpen(true)}
              aria-label={t.calendar.subscribeBtn}
              title={t.calendar.subscribeBtn}
              className="h-8 w-8 sm:w-auto sm:px-3 p-0 rounded-lg text-xs gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.calendar.subscribeBtn}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => openCreateModal()}
              className="h-8 rounded-lg text-xs gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{t.calendar.newEvent}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* MONTH GRID VIEW */}
      {view === "month" && (
        <div className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-xs">
          <div className="grid grid-cols-7 border-b border-border/60 bg-secondary/30">
            {weekdayLabels.map((wd) => (
              <div
                key={wd}
                className="py-2 text-center text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-border/40">
            {monthDays.map((day) => {
              const k = dayKey(day);
              const inMonth = day.getMonth() === cursorMonth;
              const isToday = k === todayKey;
              const occs = monthOccurrencesByDay.get(k) ?? [];
              const visible = occs.slice(0, 3);
              const overflow = occs.length - visible.length;

              return (
                <div
                  key={k}
                  onClick={() => openCreateModal(day)}
                  className={cn(
                    "min-h-[54px] sm:min-h-[96px] p-1 sm:p-1.5 flex flex-col gap-1 transition-colors cursor-pointer hover:bg-secondary/30",
                    !inMonth && "bg-secondary/15 opacity-50"
                  )}
                >
                  <div className="flex items-center justify-center sm:justify-between">
                    <span
                      className={cn(
                        "inline-flex items-center justify-center text-[11px] font-medium w-6 h-6 rounded-full tabular-nums",
                        isToday
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground"
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </div>

                  {/* Mobile: compact category dots */}
                  {occs.length > 0 && (
                    <div className="flex sm:hidden items-center justify-center gap-1 flex-wrap px-0.5">
                      {occs.slice(0, 4).map((occ) => (
                        <button
                          key={occ.key}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEntry(occ.entry);
                          }}
                          aria-label={occ.entry.title}
                          className={cn(
                            "w-2 h-2 rounded-full shrink-0 cursor-pointer",
                            getCategoryStyle(occ.entry.category).dot
                          )}
                        />
                      ))}
                    </div>
                  )}

                  {/* Desktop/tablet: labeled event pills */}
                  <div className="hidden sm:flex flex-col gap-1 min-w-0">
                    {visible.map((occ) => {
                      const style = getCategoryStyle(occ.entry.category);
                      return (
                        <button
                          key={occ.key}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEntry(occ.entry);
                          }}
                          className={cn(
                            "w-full text-left px-1.5 py-0.5 rounded border text-[11px] leading-tight truncate flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-85",
                            style.pill
                          )}
                        >
                          {occ.entry.source === "DINNER" ? (
                            <UtensilsCrossed className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", style.dot)} />
                          )}
                          <span className="truncate font-medium">{occ.entry.title}</span>
                        </button>
                      );
                    })}
                    {overflow > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursorYear(day.getFullYear());
                          setCursorMonth(day.getMonth());
                          setView("agenda");
                        }}
                        className="text-[10px] text-muted-foreground hover:text-foreground text-left px-1 cursor-pointer"
                      >
                        {t.calendar.moreCount.replace("{count}", String(overflow))}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* AGENDA VIEW */}
      {view === "agenda" && (
        <div className="space-y-3">
          {agendaGrouped.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 bg-card/50 py-12 px-4 text-center space-y-3">
              <CalendarIcon className="w-8 h-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">{t.calendar.noEventsInRange}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openCreateModal()}
                className="rounded-lg text-xs cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5 mr-1.5" />
                {t.calendar.newEvent}
              </Button>
            </div>
          ) : (
            agendaGrouped.map((group) => {
              const header = new Intl.DateTimeFormat(loc, {
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(group.date);
              const isToday = dayKey(group.date) === todayKey;

              return (
                <div
                  key={dayKey(group.date)}
                  className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-xs"
                >
                  <div
                    className={cn(
                      "px-4 py-2 border-b border-border/60 flex items-center justify-between text-xs font-semibold capitalize",
                      isToday ? "bg-primary/10 text-primary" : "bg-secondary/30 text-muted-foreground"
                    )}
                  >
                    <span>{header}</span>
                    {isToday && <span className="text-[10px] uppercase tracking-wider">{t.calendar.today}</span>}
                  </div>
                  <div className="divide-y divide-border/50">
                    {group.items.map((occ) => {
                      const style = getCategoryStyle(occ.entry.category);
                      return (
                        <button
                          key={occ.key}
                          type="button"
                          onClick={() => setSelectedEntry(occ.entry)}
                          className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-secondary/30 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className={cn("w-2.5 h-2.5 rounded-full mt-1.5 shrink-0", style.dot)} />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-foreground truncate">
                                  {occ.entry.title}
                                </span>
                                <span
                                  className={cn(
                                    "text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0",
                                    style.badge
                                  )}
                                >
                                  {t.calendar.categories[occ.entry.category]}
                                </span>
                                {occ.entry.recurrence_rule !== "NONE" && (
                                  <Repeat className="w-3 h-3 text-muted-foreground shrink-0" />
                                )}
                              </div>
                              <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Clock className="w-3 h-3" />
                                  {formatTimeRange(
                                    occ.occurrenceStart,
                                    occ.occurrenceEnd,
                                    occ.entry.is_all_day,
                                    locale,
                                    t.calendar.allDay
                                  )}
                                </span>
                                {occ.entry.location && (
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    {occ.entry.location}
                                  </span>
                                )}
                                {occ.entry.source === "DINNER" && typeof occ.entry.going_count === "number" && (
                                  <span className="inline-flex items-center gap-1">
                                    <Users className="w-3 h-3" />
                                    {t.calendar.goingCount.replace("{count}", String(occ.entry.going_count))}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent
          className="sm:max-w-[480px] p-0 gap-0"
          onDismiss={() => setIsCreateOpen(false)}
        >
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-border/60 text-left space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  "w-8 h-8 rounded-lg border flex items-center justify-center shrink-0",
                  createType === "DINNER" && !editingEvent
                    ? "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
                    : "bg-primary/10 border-primary/20 text-primary"
                )}
              >
                {createType === "DINNER" && !editingEvent ? (
                  <UtensilsCrossed className="w-4 h-4" />
                ) : (
                  <CalendarPlus className="w-4 h-4" />
                )}
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                {editingEvent ? t.calendar.editEvent : t.calendar.newEvent}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed pl-[42px]">
              {t.calendar.subtitle}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} className="flex flex-col min-h-0 flex-1">
            <div className="px-6 py-4 space-y-4 overflow-y-auto">
              {!editingEvent && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-secondary/50 border border-border/60">
                  <button
                    type="button"
                    onClick={() => setCreateType("EVENT")}
                    className={cn(
                      "h-8 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                      createType === "EVENT"
                        ? "bg-card text-foreground shadow-xs border border-border/70 font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>{t.calendar.typeEvent}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateType("DINNER")}
                    className={cn(
                      "h-8 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                      createType === "DINNER"
                        ? "bg-card text-foreground shadow-xs border border-border/70 font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5" />
                    <span>{t.calendar.typeDinner}</span>
                  </button>
                </div>
              )}

              {/* Title */}
              <div className="space-y-2">
                <Label
                  htmlFor="cal-title"
                  className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                >
                  {t.calendar.eventTitleLabel}
                </Label>
                <Input
                  id="cal-title"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  required
                  maxLength={255}
                  autoFocus
                  placeholder={
                    createType === "DINNER"
                      ? t.calendar.dinnerTitlePlaceholder
                      : t.calendar.eventTitlePlaceholder
                  }
                  className="h-10 rounded-xl bg-secondary/40 border-border/80 text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                />
              </div>

              {/* Category */}
              {createType === "EVENT" && (
                <div className="space-y-2">
                  <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t.calendar.categoryLabel}
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_ORDER.map((cat) => {
                      const style = getCategoryStyle(cat);
                      const active = formCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setFormCategory(cat)}
                          className={cn(
                            "h-7 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer",
                            active
                              ? style.pill
                              : "border-border/60 bg-secondary/30 text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                          )}
                        >
                          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", style.dot)} />
                          <span>{t.calendar.categories[cat]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Date & Time section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="cal-start"
                    className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    {t.calendar.startLabel}
                  </Label>
                  {createType === "EVENT" && (
                    <label
                      htmlFor="cal-all-day"
                      className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none"
                    >
                      <span>{t.calendar.allDay}</span>
                      <Switch
                        id="cal-all-day"
                        checked={formAllDay}
                        onCheckedChange={handleToggleAllDay}
                      />
                    </label>
                  )}
                </div>

                <div className={cn("grid gap-2.5", createType === "EVENT" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1")}>
                  <Input
                    id="cal-start"
                    type={createType === "EVENT" && formAllDay ? "date" : "datetime-local"}
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    required
                    className="h-10 rounded-xl bg-secondary/40 border-border/80 text-xs sm:text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                  />

                  {createType === "EVENT" && (
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="cal-end"
                        className="sm:hidden text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                      >
                        {t.calendar.endLabel}
                      </Label>
                      <Input
                        id="cal-end"
                        type={formAllDay ? "date" : "datetime-local"}
                        value={formEnd}
                        onChange={(e) => setFormEnd(e.target.value)}
                        aria-label={t.calendar.endLabel}
                        className="h-10 rounded-xl bg-secondary/40 border-border/80 text-xs sm:text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Recurrence & Location */}
              {createType === "EVENT" && (
                <div className="space-y-4">
                  <div className={cn("grid gap-2.5", formRecurrence !== "NONE" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1")}>
                    <div className="space-y-2">
                      <Label
                        htmlFor="cal-repeat"
                        className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                      >
                        {t.calendar.recurrenceLabel}
                      </Label>
                      <div className="relative">
                        <select
                          id="cal-repeat"
                          value={formRecurrence}
                          onChange={(e) => setFormRecurrence(e.target.value as CalendarRecurrenceRule)}
                          className="h-10 w-full appearance-none rounded-xl border border-border/80 bg-secondary/40 pl-3 pr-9 text-xs sm:text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60 cursor-pointer"
                        >
                          {RECURRENCE_ORDER.map((r) => (
                            <option key={r} value={r}>
                              {t.calendar.recurrence[r]}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    {formRecurrence !== "NONE" && (
                      <div className="space-y-2">
                        <Label
                          htmlFor="cal-until"
                          className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                        >
                          {t.calendar.recurrenceUntilLabel}
                        </Label>
                        <Input
                          id="cal-until"
                          type="date"
                          value={formRecurrenceUntil}
                          onChange={(e) => setFormRecurrenceUntil(e.target.value)}
                          className="h-10 rounded-xl bg-secondary/40 border-border/80 text-xs sm:text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="cal-location"
                      className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                    >
                      {t.calendar.locationLabel}
                    </Label>
                    <Input
                      id="cal-location"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      maxLength={255}
                      placeholder={t.calendar.locationPlaceholder}
                      className="h-10 rounded-xl bg-secondary/40 border-border/80 text-sm focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60"
                    />
                  </div>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-2">
                <Label
                  htmlFor="cal-desc"
                  className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                >
                  {t.calendar.descriptionLabel}
                </Label>
                <textarea
                  id="cal-desc"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  rows={2}
                  placeholder={t.calendar.descriptionPlaceholder}
                  className="w-full rounded-xl border border-border/80 bg-secondary/40 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 resize-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:border-primary/60 transition-colors"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border/60 bg-secondary/20 flex items-center justify-end gap-2 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsCreateOpen(false)}
                className="h-9 px-4 rounded-xl text-xs font-medium cursor-pointer"
              >
                {t.common.cancel}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending || !formTitle.trim()}
                className="h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {editingEvent
                  ? t.calendar.saveEvent
                  : createType === "DINNER"
                  ? t.calendar.createDinner
                  : t.calendar.createEvent}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* EVENT DETAIL MODAL */}
      <Dialog open={Boolean(selectedEntry)} onOpenChange={(open) => !open && setSelectedEntry(null)}>
        <DialogContent
          className="sm:max-w-[460px] p-0 gap-0"
          onDismiss={() => setSelectedEntry(null)}
        >
          {selectedEntry && (
            <>
              <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-border/60 text-left space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={cn(
                      "text-[10px] font-medium px-2 py-0.5 rounded-md border inline-flex items-center gap-1",
                      getCategoryStyle(selectedEntry.category).badge
                    )}
                  >
                    {selectedEntry.source === "DINNER" && <UtensilsCrossed className="w-3 h-3" />}
                    {t.calendar.categories[selectedEntry.category]}
                  </span>
                  {selectedEntry.recurrence_rule !== "NONE" && (
                    <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                      <Repeat className="w-3 h-3" />
                      {t.calendar.recurrence[selectedEntry.recurrence_rule]}
                    </span>
                  )}
                </div>
                <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                  {selectedEntry.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {new Intl.DateTimeFormat(loc, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    }).format(new Date(selectedEntry.starts_at))}{" "}
                    ·{" "}
                    {formatTimeRange(
                      new Date(selectedEntry.starts_at),
                      selectedEntry.ends_at ? new Date(selectedEntry.ends_at) : null,
                      selectedEntry.is_all_day,
                      locale,
                      t.calendar.allDay
                    )}
                  </span>
                </DialogDescription>
              </DialogHeader>

              <div className="px-6 py-5 space-y-3 text-xs overflow-y-auto">
                {selectedEntry.location && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{selectedEntry.location}</span>
                  </div>
                )}

                {selectedEntry.source === "DINNER" && typeof selectedEntry.going_count === "number" && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.calendar.goingCount.replace("{count}", String(selectedEntry.going_count))}</span>
                  </div>
                )}

                {selectedEntry.description && (
                  <p className="text-foreground/90 whitespace-pre-wrap rounded-xl bg-secondary/40 border border-border/60 p-3.5 leading-relaxed">
                    {selectedEntry.description}
                  </p>
                )}

                {selectedEntry.created_by_name && (
                  <p className="text-[11px] text-muted-foreground">
                    {t.calendar.createdBy.replace("{name}", selectedEntry.created_by_name)}
                  </p>
                )}

                {selectedEntry.source === "DINNER" && (
                  <p className="text-[11px] text-muted-foreground bg-secondary/30 rounded-xl p-3 border border-border/60 leading-relaxed">
                    {canModifySelectedDinner
                      ? t.calendar.removeFromCalendarHint
                      : t.calendar.deleteRestrictedHint}
                  </p>
                )}
              </div>

              <div className="px-6 py-4 border-t border-border/60 bg-secondary/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <a
                  href={`${feedUrl}?entry=${encodeURIComponent(selectedEntry.uid)}`}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.calendar.downloadIcs}</span>
                </a>

                <div className="flex items-center gap-2">
                  {selectedEntry.source === "EVENT" && selectedFullEvent && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(selectedFullEvent)}
                        className="h-8 rounded-lg text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{t.calendar.editEvent}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleDeleteEvent(selectedEntry.id)}
                        className="h-8 rounded-lg text-xs gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t.calendar.deleteEvent}</span>
                      </Button>
                    </>
                  )}

                  {selectedEntry.source === "DINNER" && (
                    <>
                      {onOpenDinner && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const id = selectedEntry.id;
                            setSelectedEntry(null);
                            onOpenDinner(id);
                          }}
                          className="h-8 rounded-lg text-xs gap-1 cursor-pointer"
                        >
                          <UtensilsCrossed className="w-3 h-3" />
                          <span>{t.calendar.openDinnerBtn}</span>
                        </Button>
                      )}
                      {canModifySelectedDinner && (
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleRemoveDinnerFromCalendar(selectedEntry.id)}
                          className="h-8 rounded-lg text-xs gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t.calendar.removeFromCalendar}</span>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* SUBSCRIBE / EXPORT MODAL */}
      <Dialog open={isSubscribeOpen} onOpenChange={setIsSubscribeOpen}>
        <DialogContent
          className="sm:max-w-[460px] p-0 gap-0"
          onDismiss={() => setIsSubscribeOpen(false)}
        >
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-border/60 text-left space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                <CalendarIcon className="w-4 h-4" />
              </div>
              <DialogTitle className="text-base sm:text-lg font-bold tracking-tight">
                {t.calendar.subscribeTitle}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed pl-[42px]">
              {t.calendar.subscribeDesc}
            </DialogDescription>
          </DialogHeader>

          <div className="px-6 py-5 space-y-4 overflow-y-auto">
            <a
              href={webcalUrl}
              className="w-full h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t.calendar.openInCalendarApp}</span>
            </a>

            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={feedUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 rounded-xl text-[11px] font-mono bg-secondary/40 border-border/80"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyFeed}
                className="h-9 px-3 rounded-xl text-xs shrink-0 gap-1.5 cursor-pointer"
              >
                {copiedFeed ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedFeed ? t.common.copied : t.common.copy}</span>
              </Button>
            </div>

            <div className="rounded-xl border border-border/60 bg-secondary/30 p-3.5 space-y-1.5 text-[11px] text-muted-foreground leading-relaxed">
              <p className="text-foreground/90 font-medium">{t.calendar.readOnlyHint}</p>
              <p>• {t.calendar.appleHint}</p>
              <p>• {t.calendar.googleHint}</p>
              <p>• {t.calendar.quickAddHint}</p>
            </div>
          </div>

          {isAdmin && (
            <div className="px-6 py-4 border-t border-border/60 bg-secondary/20 flex items-center justify-between gap-3 shrink-0">
              <p className="text-[11px] text-muted-foreground leading-snug">
                {t.calendar.regenerateConfirmDesc}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isRegenerating}
                onClick={handleRegenerateFeed}
                className="h-8 rounded-lg text-xs shrink-0 gap-1.5 text-muted-foreground hover:text-destructive cursor-pointer"
              >
                <RefreshCw className={cn("w-3 h-3", isRegenerating && "animate-spin")} />
                <span>{t.calendar.regenerateFeedBtn}</span>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
