-- ============================================================================
-- Family Administrator — Calendar Events Schema & RLS Hardening
-- Safe, idempotent migration (NEVER drops or truncates existing rows)
-- Ensures all columns, check constraints, and RLS policies required by the
-- New Event / Reminder modal exist cleanly in Supabase.
-- ============================================================================

-- 1. Drop legacy restrictive category CHECK constraint so custom categories
--    (Family, School, Church, Activities, Birthday, etc.) are always allowed.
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

-- 3. Ensure check constraints accept all supported modal values (including yearly & reminder).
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

-- 4. Ensure RLS policies allow family members to insert/select/update/delete cleanly.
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

-- Refresh PostgREST schema cache so newly added columns are recognized immediately
NOTIFY pgrst, 'reload schema';
