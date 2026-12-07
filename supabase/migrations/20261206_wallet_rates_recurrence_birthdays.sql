-- ============================================================================
-- Migration: Unified Wallet Custom Rates, Banking-Grade Receipts,
-- Custom Recurrence Reminders, and Family Birthdays
-- Idempotent migration with strict household/family RLS.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. KID WALLETS: PER-WALLET CUSTOM LOAN RATE & PERIOD TYPE
-- ============================================================================

ALTER TABLE public.kid_wallets
  ADD COLUMN IF NOT EXISTS loan_interest_rate numeric(5, 2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS loan_period_type text NOT NULL DEFAULT 'weekly';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kid_wallets_loan_interest_rate_check'
  ) THEN
    ALTER TABLE public.kid_wallets
      ADD CONSTRAINT kid_wallets_loan_interest_rate_check
      CHECK (loan_interest_rate >= 0 AND loan_interest_rate <= 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kid_wallets_loan_period_type_check'
  ) THEN
    ALTER TABLE public.kid_wallets
      ADD CONSTRAINT kid_wallets_loan_period_type_check
      CHECK (loan_period_type IN ('weekly', 'biweekly', 'monthly'));
  END IF;
END $$;

-- ============================================================================
-- 2. WALLET TRANSACTIONS: RECEIPT DELTAS, RUNNING BALANCE, & OWNER EDIT/DELETE
-- ============================================================================

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS tithing_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS charity_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS savings_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS spendable_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS balance_before numeric(12, 2),
  ADD COLUMN IF NOT EXISTS balance_after numeric(12, 2);

DROP POLICY IF EXISTS "Household admins and wallet owners can update wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Household admins and wallet owners can update wallet transactions"
  ON public.wallet_transactions FOR UPDATE
  TO authenticated
  USING (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR EXISTS (
        SELECT 1 FROM public.kid_wallets w
        WHERE w.id = wallet_id
          AND w.household_id = household_id
          AND w.child_user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR EXISTS (
        SELECT 1 FROM public.kid_wallets w
        WHERE w.id = wallet_id
          AND w.household_id = household_id
          AND w.child_user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Household admins can delete wallet transactions" ON public.wallet_transactions;
DROP POLICY IF EXISTS "Household admins and wallet owners can delete wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Household admins and wallet owners can delete wallet transactions"
  ON public.wallet_transactions FOR DELETE
  TO authenticated
  USING (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR EXISTS (
        SELECT 1 FROM public.kid_wallets w
        WHERE w.id = wallet_id
          AND w.household_id = household_id
          AND w.child_user_id = auth.uid()
      )
    )
  );

-- ============================================================================
-- 3. CALENDAR EVENTS: CUSTOM RECURRENCE INTERVALS, YEARLY & REMINDERS
-- ============================================================================

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS recurrence_interval integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS event_kind text NOT NULL DEFAULT 'event';

DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.calendar_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%recurrence_rule%'
  LOOP
    EXECUTE format('ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.calendar_events
    ADD CONSTRAINT calendar_events_recurrence_rule_check
    CHECK (recurrence_rule IN ('none', 'daily', 'weekly', 'monthly', 'yearly'));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_recurrence_interval_check'
  ) THEN
    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_recurrence_interval_check
      CHECK (recurrence_interval >= 1 AND recurrence_interval <= 365);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_event_kind_check'
  ) THEN
    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_event_kind_check
      CHECK (event_kind IN ('event', 'reminder'));
  END IF;
END $$;

-- ============================================================================
-- 4. HOUSEHOLD MEMBER BIRTHDAYS & NON-LOGIN FAMILY BIRTHDAYS
-- ============================================================================

ALTER TABLE public.family_members
  ADD COLUMN IF NOT EXISTS birthday date;

DROP POLICY IF EXISTS "Members can update own birthday" ON public.family_members;
CREATE POLICY "Members can update own birthday"
  ON public.family_members FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND public.is_family_member(family_id))
  WITH CHECK (user_id = auth.uid() AND public.is_family_member(family_id));

CREATE TABLE IF NOT EXISTS public.family_birthdays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  birthday date NOT NULL,
  relationship text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_family_birthdays_family
  ON public.family_birthdays (family_id, birthday ASC);

ALTER TABLE public.family_birthdays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Family members can manage family birthdays" ON public.family_birthdays;
CREATE POLICY "Family members can manage family birthdays"
  ON public.family_birthdays FOR ALL
  TO authenticated
  USING (public.is_family_member(family_id))
  WITH CHECK (public.is_family_member(family_id));
