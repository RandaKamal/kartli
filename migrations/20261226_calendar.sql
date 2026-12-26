-- Migration: Kitchen Calendar (Terminkalender) with read-only iCalendar (.ics) subscription feed
-- Issue: #27 (Terminkalender)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Dedicated, revocable subscription token on kitchens (separate from public_view_token)
ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS calendar_token TEXT UNIQUE;

UPDATE public.kitchens
SET calendar_token = encode(gen_random_bytes(24), 'hex')
WHERE calendar_token IS NULL;

-- 2. Adaptive calendar events belonging to a kitchen
--    (Küchenessen events remain in kitchen_dinners and are projected into the calendar view / ICS feed)
CREATE TABLE IF NOT EXISTS public.kitchen_calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  location VARCHAR(255),
  category VARCHAR(32) NOT NULL DEFAULT 'GENERAL'
    CHECK (category IN ('GENERAL', 'CLEANING', 'TRASH', 'GUESTS', 'AWAY', 'BIRTHDAY')),
  is_all_day BOOLEAN NOT NULL DEFAULT false,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  recurrence_rule TEXT NOT NULL DEFAULT 'NONE'
    CHECK (recurrence_rule IN ('NONE', 'DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY')),
  recurrence_until DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_calendar_event_end_after_start
    CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_kitchen_calendar_events_kitchen_starts
  ON public.kitchen_calendar_events (kitchen_id, starts_at);
