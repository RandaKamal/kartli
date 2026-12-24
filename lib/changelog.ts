export type ChangelogCategory = "feature" | "fix";

export interface ChangelogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: ChangelogCategory;
  badge?: "beta";
  title: {
    en: string;
    de: string;
  };
  summary: {
    en: string;
    de: string;
  };
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: "kuechenessen",
    date: "2026-12-24",
    category: "feature",
    badge: "beta",
    title: {
      en: "Group Dinners (Küchenessen)",
      de: "Küchenessen",
    },
    summary: {
      en: "Plan shared dinners separately from your regular shopping list, with RSVPs, plus-ones, dedicated item tracking, and automatic cost splitting (Smart Split or Organizer Settles).",
      de: "Plane gemeinsame Abendessen getrennt von deiner normalen Einkaufsliste – mit Zusagen, Plus-Eins, eigener Zutatenliste und automatischer Kostenaufteilung (Smart-Split oder Organisator rechnet ab).",
    },
  },
  {
    id: "passkeys-recovery",
    date: "2026-11-19",
    category: "feature",
    title: {
      en: "Passkeys & Co-Verified Account Recovery",
      de: "Passkeys & sichere Account-Wiederherstellung",
    },
    summary: {
      en: "Sign in with Face ID, Touch ID, or security keys via WebAuthn, and recover locked accounts using one-time admin reset links with an audit log.",
      de: "Melde dich per Face ID, Touch ID oder Sicherheitsschlüssel (WebAuthn) an und stelle gesperrte Accounts über einmalige Admin-Reset-Links mit Audit-Log wieder her.",
    },
  },
  {
    id: "next-security-upgrade",
    date: "2026-11-19",
    category: "fix",
    title: {
      en: "Security Upgrade & Session Revocation",
      de: "Sicherheitsupdate & Sitzungswiderruf",
    },
    summary: {
      en: "Upgraded Next.js to 16.4.6 to address a security advisory and added session_version enforcement so revoked sessions log out immediately.",
      de: "Next.js auf 16.4.6 aktualisiert, um eine Sicherheitslücke zu schließen, und session_version-Prüfung ergänzt, damit widerrufene Sitzungen sofort beendet werden.",
    },
  },
  {
    id: "receipts-feed-and-ocr-fixes",
    date: "2026-11-16",
    category: "fix",
    title: {
      en: "Receipts in Feed & OCR Reliability",
      de: "Belege im Feed & zuverlässigere OCR-Erkennung",
    },
    summary: {
      en: "Fixed receiptless checkout SQL filtering, switched receipt scanning to live Gemini models with accurate error reporting, and blocked untrusted receipt links in the stats feed.",
      de: "Fehlerhafte SQL-Filterung bei Einkäufen ohne Beleg behoben, den Scanner auf aktuelle Gemini-Modelle mit präziser Fehlerbehandlung umgestellt und nicht vertrauenswürdige Beleg-Links im Feed blockiert.",
    },
  },
  {
    id: "privacy-settlement-hardening",
    date: "2026-11-12",
    category: "fix",
    title: {
      en: "Privacy & Settlement Hardening",
      de: "Datenschutz- & Abrechnungs-Härtung",
    },
    summary: {
      en: "Restricted the Pulse feed, CSV exports, and settlement ledger to authorized roles, derived visibility strictly from caller membership, and fixed mobile checkout scrolling and role menus.",
      de: "Pulse-Feed, CSV-Exporte und das Kassenbuch auf berechtigte Rollen beschränkt, Sichtbarkeit strikt aus der Mitgliedschaft abgeleitet sowie mobiles Scrollen im Checkout und Rollenmenüs korrigiert.",
    },
  },
  {
    id: "declined-refund-workflow",
    date: "2026-11-12",
    category: "feature",
    title: {
      en: "Declined Refund Workflow",
      de: "Abgelehnte Erstattungen",
    },
    summary: {
      en: "Admins can now decline refund requests with automatic receipt cleanup, exclusion from statistics, and clear muted history for buyers.",
      de: "Admins können Erstattungsanfragen nun ablehnen – inklusive automatischer Beleg-Löschung, Ausschluss aus Statistiken und transparenter Anzeige in deinen Einkäufen.",
    },
  },
  {
    id: "gemini-multi-model-cascade",
    date: "2026-11-12",
    category: "feature",
    title: {
      en: "Multi-Model Gemini Receipt Cascade",
      de: "Multi-Modell Gemini-Beleg-Kaskade",
    },
    summary: {
      en: "Upgraded German receipt extraction to a pure Gemini multi-model fallback cascade with automatic total population in the checkout modal.",
      de: "Die Erkennung deutscher Kassenbons auf eine reine Gemini-Fallback-Kaskade mit automatischer Übernahme des Gesamtbetrags im Checkout verbessert.",
    },
  },
  {
    id: "checkout-notes-guardrails",
    date: "2026-11-04",
    category: "feature",
    title: {
      en: "PayPal Hints & Privacy Guardrails",
      de: "PayPal-Hinweise & Datenschutz-Leitplanken",
    },
    summary: {
      en: "Updated optional checkout notes for PayPal handles with clear warnings against entering card numbers. Notes are automatically deleted after settlement.",
      de: "Optionale Notizen im Checkout für PayPal-Namen angepasst – mit klarem Hinweis gegen Kartendaten. Notizen werden nach dem Ausgleich automatisch gelöscht.",
    },
  },
  {
    id: "guest-checklist-fix",
    date: "2026-11-02",
    category: "fix",
    title: {
      en: "Persistent Guest Checklist",
      de: "Stabile Gast-Einkaufsliste",
    },
    summary: {
      en: "Simplified the anonymous guest shopping link to a single checklist and fixed items unchecking themselves after being ticked off.",
      de: "Den anonymen Gast-Einkaufslink auf eine einzige Checkliste vereinfacht und behoben, dass abgehakte Artikel wieder zurückgesetzt wurden.",
    },
  },
  {
    id: "legal-pages",
    date: "2026-10-29",
    category: "feature",
    title: {
      en: "Legal Pages & GDPR Transparency",
      de: "Impressum & Datenschutzerklärung",
    },
    summary: {
      en: "Added bilingual legal notice (Impressum) and privacy policy (Datenschutz) covering data minimization, § 25 TDDDG cookies, and accounting integrity.",
      de: "Zweisprachiges Impressum und DSGVO-konforme Datenschutzerklärung zu Datensparsamkeit, § 25 TDDDG-Cookies und Saldenintegrität hinzugefügt.",
    },
  },
  {
    id: "account-deletion-and-security",
    date: "2026-10-08",
    category: "feature",
    title: {
      en: "Account Deletion, Password Change & Synced Language",
      de: "Account-Löschung, Passwortänderung & Sprachspeicherung",
    },
    summary: {
      en: "Added one-click GDPR-compliant account deletion (anonymizing ledger history), in-app password changes, and DB-persisted language preferences.",
      de: "DSGVO-konforme 1-Klick-Account-Löschung (mit anonymisierter Historie), Passwortänderung in den Einstellungen und serverseitig gespeicherte Sprachauswahl eingeführt.",
    },
  },
  {
    id: "onboarding-and-multi-admin",
    date: "2026-10-07",
    category: "feature",
    title: {
      en: "Onboarding Tour, Multi-Admin & Staple Policies",
      de: "Tutorial, mehrere Admins & Basic-Regeln",
    },
    summary: {
      en: "Introduced a swipeable onboarding tutorial, multiple admins per kitchen, configurable staple addition policies, and live username availability checks.",
      de: "Wischbares Einführungs-Tutorial, mehrere Admins pro Küche, konfigurierbare Regeln für neue Basics und Live-Prüfung von Benutzernamen bei der Registrierung ergänzt.",
    },
  },
  {
    id: "i18n-german-english",
    date: "2026-10-04",
    category: "feature",
    title: {
      en: "Full German & English Support",
      de: "Vollständige Unterstützung für Deutsch & Englisch",
    },
    summary: {
      en: "Localized the interface, landing page, settings, and server-side push notifications in both German and English.",
      de: "Oberfläche, Startseite, Einstellungen und Push-Benachrichtigungen vollständig auf Deutsch und Englisch lokalisiert.",
    },
  },
  {
    id: "in-cart-state-and-realtime",
    date: "2026-10-04",
    category: "feature",
    title: {
      en: "\"In Cart\" State & Realtime Kitchen Updates",
      de: "Status „Im Korb“ & Live-Aktualisierungen",
    },
    summary: {
      en: "Added an intermediate \"in cart\" pantry state to coordinate shopping and avoid double purchases, alongside stronger separation between Kitchen Board and Supermarket Run.",
      de: "Den Zwischenstatus „Im Korb“ eingeführt, um Doppelkäufe zu vermeiden – zusammen mit einer klareren Trennung zwischen Küchen-Board und Einkaufsmodus.",
    },
  },
  {
    id: "web-push-notifications",
    date: "2026-09-09",
    category: "feature",
    title: {
      en: "Web Push Notifications",
      de: "Web-Push-Benachrichtigungen",
    },
    summary: {
      en: "Added real-time push alerts for out-of-stock staples, pending and completed refunds, and new members joining your kitchen.",
      de: "Echtzeit-Benachrichtigungen für aufgebrauchte Basics, offene und erledigte Erstattungen sowie neue Küchenmitglieder hinzugefügt.",
    },
  },
  {
    id: "statistics-and-docker",
    date: "2026-09-03",
    category: "feature",
    title: {
      en: "Kitchen Statistics & Docker Self-Hosting",
      de: "Küchen-Statistiken & Docker-Support",
    },
    summary: {
      en: "Launched personal and household spending statistics (Pulse), along with Docker configuration for easy self-hosting.",
      de: "Persönliche und gemeinsame Ausgabenstatistiken (Pulse) sowie Docker-Dateien für einfaches Self-Hosting veröffentlicht.",
    },
  },
  {
    id: "currencies-blob-storage",
    date: "2026-09-02",
    category: "feature",
    title: {
      en: "Multi-Currency, Multi-Receipt & Cloud Storage",
      de: "Mehrere Währungen, mehrere Belege & Cloud-Speicher",
    },
    summary: {
      en: "Added multi-currency support with automatic conversion, multiple receipts per checkout, Vercel Blob storage, draft saving, and 30-day auto-delete countdowns.",
      de: "Unterstützung für mehrere Währungen mit automatischer Umrechnung, mehrere Belege pro Einkauf, Vercel Blob-Speicher, Entwürfe und 30-Tage-Lösch-Countdown eingeführt.",
    },
  },
  {
    id: "receipt-scanning-v1",
    date: "2026-09-01",
    category: "feature",
    title: {
      en: "AI Receipt Scanning",
      de: "KI-Beleg-Scanner",
    },
    summary: {
      en: "Launched Gemini-powered receipt scanning with shopping-list item matching, custom checkout messages, and receiptless checkout support.",
      de: "Erste Version des Gemini-gestützten Beleg-Scanners mit Artikel-Abgleich, eigenen Checkout-Nachrichten und Einkäufen ohne Beleg.",
    },
  },
  {
    id: "themes-office-guest-handover",
    date: "2026-08-31",
    category: "feature",
    title: {
      en: "Themes, Space Types & Guest Cart Handover",
      de: "Themes, Küchentypen & Gast-Übernahme",
    },
    summary: {
      en: "Introduced selectable color themes, tailored terminology for flatshares, families, and offices, and seamless guest-to-account cart transfer.",
      de: "Wählbare Farbthemes, angepasste Begriffe für WGs, Familien und Büros sowie nahtlose Übernahme des Gast-Warenkorbs beim Login hinzugefügt.",
    },
  },
  {
    id: "core-kartli-launch",
    date: "2026-08-17",
    category: "feature",
    title: {
      en: "Core Pantry, Shopping List & kartli Rebrand",
      de: "Vorrat, Einkaufsliste & Umbenennung zu kartli",
    },
    summary: {
      en: "Shipped pantry inventory, shared shopping list with custom entries, checkout and refund workflows, and renamed the project from WGrocery to kartli.",
      de: "Vorratsverwaltung, gemeinsame Einkaufsliste mit eigenen Einträgen, Checkout-/Erstattungs-Workflow und Umbenennung von WGrocery zu kartli.",
    },
  },
];
