-- ============================================================================
-- Family Administrator — Core Stabilization Migration
-- Safe, idempotent migration (NEVER drops or truncates existing rows)
-- 1. Hardens calendar_events columns, constraints, and RLS for custom tags & recurrence
-- 2. Allows any custom installment count (1..365) and Days/Weeks/Months period on mini_loans & kid_wallets
-- ============================================================================

-- 1. Drop legacy restrictive category CHECK constraint on calendar_events
--    so any user-typed custom tag is allowed cleanly.
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.calendar_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%category%'
      AND pg_get_constraintdef(oid) NOT ILIKE '%category_color%'
  LOOP
    EXECUTE format('ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
  END LOOP;
END;
$$;

-- 2. Ensure all modern calendar_events columns exist with safe defaults.
ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS category_color text,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'family',
  ADD COLUMN IF NOT EXISTS recurrence_rule text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS recurrence_days integer[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS recurrence_end_date date,
  ADD COLUMN IF NOT EXISTS recurrence_interval integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS event_kind text NOT NULL DEFAULT 'event';

-- 3. Ensure calendar_events check constraints accept all supported values.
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
    WHERE conname = 'calendar_events_visibility_check'
      AND conrelid = 'public.calendar_events'::regclass
  ) THEN
    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_visibility_check
      CHECK (visibility IN ('family', 'private'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_recurrence_interval_check'
      AND conrelid = 'public.calendar_events'::regclass
  ) THEN
    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_recurrence_interval_check
      CHECK (recurrence_interval >= 1 AND recurrence_interval <= 365);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_event_kind_check'
      AND conrelid = 'public.calendar_events'::regclass
  ) THEN
    ALTER TABLE public.calendar_events
      ADD CONSTRAINT calendar_events_event_kind_check
      CHECK (event_kind IN ('event', 'reminder'));
  END IF;
END;
$$;

-- 4. Ensure RLS policies on calendar_events allow family members to insert/select/update/delete cleanly.
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Family members can view calendar events" ON public.calendar_events;
CREATE POLICY "Family members can view calendar events"
  ON public.calendar_events FOR SELECT
  TO authenticated
  USING (
    public.is_family_member(family_id)
    AND (visibility = 'family' OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Family members can create calendar events" ON public.calendar_events;
CREATE POLICY "Family members can create calendar events"
  ON public.calendar_events FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_family_member(family_id)
    AND (created_by IS NULL OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Family members can update calendar events" ON public.calendar_events;
CREATE POLICY "Family members can update calendar events"
  ON public.calendar_events FOR UPDATE
  TO authenticated
  USING (
    public.is_family_member(family_id)
    AND (visibility = 'family' OR created_by = auth.uid())
  )
  WITH CHECK (
    public.is_family_member(family_id)
    AND (visibility = 'family' OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "Family members can delete calendar events" ON public.calendar_events;
CREATE POLICY "Family members can delete calendar events"
  ON public.calendar_events FOR DELETE
  TO authenticated
  USING (
    public.is_family_member(family_id)
    AND (visibility = 'family' OR created_by = auth.uid())
  );

-- 5. Allow custom numeric installments (1..365) and Days/Weeks/Months periods
--    on mini_loans & kid_wallets without preset limits.
ALTER TABLE public.mini_loans
  ADD COLUMN IF NOT EXISTS period_type text NOT NULL DEFAULT 'weekly';

DO $$
DECLARE
  v_constraint text;
BEGIN
  -- Relax mini_loans.total_installments from IN (2,4,6,8) to 1..365
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.mini_loans'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%total_installments%'
      AND pg_get_constraintdef(oid) NOT ILIKE '%remaining_installments%'
  LOOP
    EXECUTE format('ALTER TABLE public.mini_loans DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.mini_loans
    ADD CONSTRAINT mini_loans_total_installments_check
    CHECK (total_installments >= 1 AND total_installments <= 365);

  -- Allow daily/weekly/biweekly/monthly on mini_loans.period_type
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.mini_loans'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%period_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.mini_loans DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.mini_loans
    ADD CONSTRAINT mini_loans_period_type_check
    CHECK (period_type IN ('daily', 'weekly', 'biweekly', 'monthly'));

  -- Allow daily/weekly/biweekly/monthly on kid_wallets.loan_period_type
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.kid_wallets'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%loan_period_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.kid_wallets DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.kid_wallets
    ADD CONSTRAINT kid_wallets_loan_period_type_check
    CHECK (loan_period_type IN ('daily', 'weekly', 'biweekly', 'monthly'));
END;
$$;

-- Refresh PostgREST schema cache so newly added columns & constraints take effect immediately
NOTIFY pgrst, 'reload schema';
