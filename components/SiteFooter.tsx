"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "@/lib/i18n";

export function SiteFooter() {
  const pathname = usePathname();
  const { t } = useTranslation();

  // On landing page, the minimal footer is embedded inside the 100dvh desktop layout
  if (pathname === "/") return null;

  const isKitchen = pathname?.startsWith("/kitchen") ?? false;

  return (
    <footer
      className={`bg-muted/30 border-t border-border/60 py-5 text-xs text-muted-foreground ${
        isKitchen ? "hidden md:block" : ""
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <p>© {new Date().getFullYear()} kartli. {t.common.allRightsReserved}</p>
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
          <Link
            href="/whats-new"
            className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
          >
            {t.whatsNew.navLabel}
          </Link>
          <span className="text-border/60">·</span>
          <Link
            href="/legal/imprint"
            className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
          >
            {t.legal.navImprint}
          </Link>
          <span className="text-border/60">·</span>
          <Link
            href="/legal/privacy"
            className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
          >
            {t.legal.navPrivacy}
          </Link>
          <span className="text-border/60">·</span>
          <a
            href="https://github.com/randakamal/kartli"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
          >
            <svg
              className="w-4 h-4 fill-current"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
            <span>{t.common.openSourceGitHub}</span>
          </a>
        </div>
      </div>
    </footer>
  );
}

export function LandingFooter() {
  const { t } = useTranslation();

  return (
    <footer className="w-full max-w-7xl mx-auto pt-6 md:pt-2 pb-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground border-t border-border/60">
      <p>© {new Date().getFullYear()} kartli. {t.landing.footerTagline}</p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link
          href="/whats-new"
          className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
        >
          {t.whatsNew.navLabel}
        </Link>
        <span className="text-border/60">·</span>
        <Link
          href="/legal/imprint"
          className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
        >
          {t.legal.navImprint}
        </Link>
        <span className="text-border/60">·</span>
        <Link
          href="/legal/privacy"
          className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
        >
          {t.legal.navPrivacy}
        </Link>
        <span className="text-border/60">·</span>
        <a
          href="https://github.com/randakamal/kartli"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-foreground transition-colors"
        >
          {t.common.openSourceGitHub}
        </a>
      </div>
    </footer>
  );
}

export function LegalLinks({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <div
      className={
        className ??
        "flex items-center justify-center gap-3 text-[11px] text-muted-foreground/80 pt-1"
      }
    >
      <Link
        href="/whats-new"
        className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
      >
        {t.whatsNew.navLabel}
      </Link>
      <span className="text-border/60">&middot;</span>
      <Link
        href="/legal/imprint"
        className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
      >
        {t.legal.navImprint}
      </Link>
      <span className="text-border/60">&middot;</span>
      <Link
        href="/legal/privacy"
        className="hover:text-foreground transition-colors underline-offset-4 hover:underline"
      >
        {t.legal.navPrivacy}
      </Link>
    </div>
  );
}
