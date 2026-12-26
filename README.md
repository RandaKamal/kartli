<div align="center">

<img src="assets/readme/hero-banner.png" alt="kartli — The shared kitchen & household operating system." width="100%" />

Shared grocery lists, pantry tracking and receipt splitting for flatshares, families and small teams.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon_Serverless-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://neon.tech/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-Vision_OCR-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Auth.js](https://img.shields.io/badge/Auth.js-NextAuth_v5-purple?style=flat-square)](https://authjs.dev/)

</div>

---

## Overview

kartli is a shared kitchen app. Housemates keep one grocery list, track what is in the pantry, and split the cost of a shop by scanning the receipt. Sign-up needs no email address, just a username.

---

## Features

- Shared grocery list for a flat, family, office or neutral space
- Sign up with a username, no email — plus WebAuthn passkeys and admin-verified reset links
- Invite links, multiple admins, and configurable staple policies
- Group Dinners (Küchenessen, Beta): separate RSVP, list and automatic cost splitting
- Shared Kitchen Calendar: adaptive events, recurrence, Küchenessen sync, and read-only `.ics` / `webcal://` subscription feed
- Scan one or more receipts with Gemini Vision (multi-model fallback) and match items to the cart
- Leave private items out of the split, or check out without a receipt and an optional note (auto-cleared on settlement)
- Admin refund view: settle or decline requests with receipt images, multi-currency conversion and 30-day auto-delete
- Read-only guest link for someone shopping for you, revocable, with guest-to-account cart handover
- Pantry tracking with an "in cart" state to prevent double purchases
- Stats (Pulse): monthly spend, average receipt, spend per store, most-bought items
- GDPR self-service account deletion, color themes (dark/light), push notifications, and English/German UI

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js (App Router, Server Actions, React 19) |
| **Language** | TypeScript (Strict mode) |
| **Styling & UI** | Tailwind CSS v4, shadcn/ui, Lucide React, Sonner |
| **Database** | PostgreSQL via [Neon Serverless](https://neon.tech/) & `pg` connection pool |
| **Authentication** | Auth.js (NextAuth v5 beta, Credentials JWT sessions) & SimpleWebAuthn (Passkeys) |
| **AI / Multimodal** | Google Gemini Vision (`@google/generative-ai`) |
| **Storage & Push** | Vercel Blob (receipts), Web Push (`web-push`) |

---

## Database Architecture

Table definitions, foreign keys and indexes are in [db.md](./db.md).

```mermaid
erDiagram
    users ||--o{ kitchen_members : "belongs to"
    users ||--o{ checkouts : "submits"
    kitchens ||--o{ kitchen_members : "contains"
    kitchens ||--o{ pantry_items : "stocks"
    kitchens ||--o{ shopping_list_items : "tracks"
    kitchens ||--o{ checkouts : "records"
    checkouts ||--o{ shopping_list_items : "settles"
    pantry_items ||--o{ shopping_list_items : "replenishes"
```

---

## Run it

```bash
git clone https://github.com/randakamal/kartli.git
cd kartli
npm install
cp .env.example .env.local   # fill in DATABASE_URL, AUTH_SECRET, GEMINI_API_KEY, VAPID keys
npm run dev
```

---

## License

This project is available for personal and noncommercial use under the [PolyForm Noncommercial License](LICENSE).
