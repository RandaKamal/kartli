"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Sparkles, Wrench } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { CHANGELOG_ENTRIES, type ChangelogCategory } from "@/lib/changelog";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

type Filter = "all" | ChangelogCategory;

function formatDate(isoDate: string, locale: "en" | "de") {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function WhatsNewView() {
  const { t, locale } = useTranslation();
  const [filter, setFilter] = useState<Filter>("all");

  const lang = locale === "de" ? "de" : "en";
  const entries =
    filter === "all"
      ? CHANGELOG_ENTRIES
      : CHANGELOG_ENTRIES.filter((entry) => entry.category === filter);

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: t.whatsNew.filterAll },
    { id: "feature", label: t.whatsNew.filterFeatures },
    { id: "fix", label: t.whatsNew.filterFixes },
  ];

  return (
    <div className="w-full max-w-3xl mx-auto px-4 py-8 sm:py-12 flex-1">
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t.legal.backHome}</span>
        </Link>
      </div>

      <div className="space-y-3 mb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t.whatsNew.eyebrow}</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          {t.whatsNew.title}
        </h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          {t.whatsNew.subtitle}
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card/60 text-muted-foreground border-border/70 hover:text-foreground hover:border-border"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative pl-6 sm:pl-8 before:content-[''] before:absolute before:left-[9px] sm:before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border/80">
        <ol className="space-y-5">
          {entries.map((entry) => {
            const isFeature = entry.category === "feature";
            return (
              <li key={entry.id} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-6 sm:-left-8 top-4 flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full border-2 border-background shadow-sm ${
                    isFeature
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground border-border"
                  }`}
                >
                  {isFeature ? (
                    <Sparkles className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                  ) : (
                    <Wrench className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                  )}
                </span>

                <Card className="p-4 sm:p-5 rounded-2xl border-border/80 bg-card/60 backdrop-blur space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <time
                      dateTime={entry.date}
                      className="font-mono text-muted-foreground"
                    >
                      {formatDate(entry.date, lang)}
                    </time>
                    <Badge
                      variant={isFeature ? "default" : "secondary"}
                      className="text-[10px] px-2 py-0.5 font-medium"
                    >
                      {isFeature ? t.whatsNew.badgeFeature : t.whatsNew.badgeFix}
                    </Badge>
                    {entry.badge === "beta" && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-2 py-0.5 font-medium border-amber-500/40 text-amber-600 dark:text-amber-400"
                      >
                        Beta
                      </Badge>
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-foreground leading-snug">
                    {entry.title[lang]}
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {entry.summary[lang]}
                  </p>
                </Card>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
