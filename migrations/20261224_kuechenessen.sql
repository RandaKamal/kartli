-- Migration: Küchenessen (Group Dinners) with RSVP, plus-ones, isolated shopping list, and cost settlements
-- Issue: #27 (Küchenessen shopping list mode)

-- 1. Dinner events belonging to a kitchen (optional event_date prepared for future Terminkalender)
CREATE TABLE IF NOT EXISTS public.kitchen_dinners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id UUID NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  event_date TIMESTAMPTZ,
  currency VARCHAR(3) NOT NULL DEFAULT 'EUR',
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'SETTLED', 'ARCHIVED')),
  settlement_mode TEXT NOT NULL DEFAULT 'DIRECT'
    CHECK (settlement_mode IN ('DIRECT', 'ORGANIZER_PAYS')),
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_dinners_kitchen_status
  ON public.kitchen_dinners (kitchen_id, status, event_date);

-- 2. Member RSVPs and plus-ones per dinner
CREATE TABLE IF NOT EXISTS public.kitchen_dinner_rsvps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dinner_id UUID NOT NULL REFERENCES public.kitchen_dinners(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'GOING'
    CHECK (status IN ('GOING', 'NOT_GOING')),
  plus_ones INTEGER NOT NULL DEFAULT 0
    CHECK (plus_ones >= 0 AND plus_ones <= 20),
  note VARCHAR(255),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_dinner_rsvp_user UNIQUE (dinner_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_kitchen_dinner_rsvps_dinner
  ON public.kitchen_dinner_rsvps (dinner_id);

-- 3. Isolated shopping list items & expenses for a dinner
CREATE TABLE IF NOT EXISTS public.kitchen_dinner_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dinner_id UUID NOT NULL REFERENCES public.kitchen_dinners(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  added_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  is_purchased BOOLEAN NOT NULL DEFAULT false,
  purchased_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  price NUMERIC(10, 2) CHECK (price IS NULL OR price >= 0),
  purchased_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_dinner_items_dinner_status
  ON public.kitchen_dinner_items (dinner_id, is_purchased);

-- 4. Generated cost-split transfers once a dinner is settled
CREATE TABLE IF NOT EXISTS public.kitchen_dinner_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dinner_id UUID NOT NULL REFERENCES public.kitchen_dinners(id) ON DELETE CASCADE,
  from_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  to_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  is_paid BOOLEAN NOT NULL DEFAULT false,
  paid_at TIMESTAMPTZ,
  marked_paid_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_dinner_settlements_dinner
  ON public.kitchen_dinner_settlements (dinner_id);
