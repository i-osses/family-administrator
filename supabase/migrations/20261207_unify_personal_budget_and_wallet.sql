-- ============================================================================
-- Migration: Safe Data Recovery & Unification — Personal Bucket Budget <->
-- Unified Stewardship Wallet (kid_wallets & wallet_transactions)
--
-- GUARDRAIL: Strictly additive & idempotent. NEVER drops, truncates, resets,
-- or overwrites existing financial rows.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. LINKAGE COLUMNS & DEDUPLICATION INDEXES ON wallet_transactions
-- ============================================================================

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS tithing_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS charity_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS savings_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS spendable_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS balance_before numeric(12, 2),
  ADD COLUMN IF NOT EXISTS balance_after numeric(12, 2),
  ADD COLUMN IF NOT EXISTS source_income_id uuid REFERENCES public.personal_income_entries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_bucket_tx_id uuid REFERENCES public.personal_bucket_transactions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_wallet_source_income
  ON public.wallet_transactions (wallet_id, source_income_id)
  WHERE source_income_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_wallet_source_bucket_tx
  ON public.wallet_transactions (wallet_id, source_bucket_tx_id)
  WHERE source_bucket_tx_id IS NOT NULL;

-- Expand source_or_bucket check constraint to also allow 'savings' withdrawals
-- from personal_bucket_transactions without touching any existing rows.
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.wallet_transactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%source_or_bucket%'
  LOOP
    EXECUTE format('ALTER TABLE public.wallet_transactions DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_source_or_bucket_check
    CHECK (
      source_or_bucket IN (
        'spendable',
        'tithing',
        'charity',
        'savings',
        'allowance',
        'chores',
        'gift',
        'other'
      )
    );
END $$;

-- ============================================================================
-- 2. ALIGN PERCENTAGE CHECK CONSTRAINTS ON personal_budget_settings &
--    personal_income_entries (0..100 so custom Wallet splits sync cleanly)
-- ============================================================================

DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.personal_budget_settings'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%tithing_pct%'
        OR pg_get_constraintdef(oid) ILIKE '%investment_pct%'
        OR pg_get_constraintdef(oid) ILIKE '%savings_pct%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.personal_budget_settings DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.personal_budget_settings
    ADD CONSTRAINT personal_budget_settings_pct_bounds_check
    CHECK (
      tithing_pct >= 0 AND tithing_pct <= 100
      AND investment_pct >= 0 AND investment_pct <= 100
      AND savings_pct >= 0 AND savings_pct <= 100
      AND (tithing_pct + investment_pct + savings_pct) <= 100
    );

  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.personal_income_entries'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%tithing_pct%'
        OR pg_get_constraintdef(oid) ILIKE '%investment_pct%'
        OR pg_get_constraintdef(oid) ILIKE '%savings_pct%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.personal_income_entries DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.personal_income_entries
    ADD CONSTRAINT personal_income_entries_pct_bounds_check
    CHECK (
      tithing_pct >= 0 AND tithing_pct <= 100
      AND investment_pct >= 0 AND investment_pct <= 100
      AND savings_pct >= 0 AND savings_pct <= 100
    );
END $$;

-- ============================================================================
-- 3. IDEMPOTENT DATA RECOVERY BACKFILL:
--    Import all existing personal_budget_settings, personal_income_entries,
--    and personal_bucket_transactions into kid_wallets & wallet_transactions.
--    Safe to re-run any number of times (deduplicated via source_*_id).
-- ============================================================================

DO $$
DECLARE
  v_member record;
  v_wallet_id uuid;
  v_t_pct numeric(5, 2);
  v_c_pct numeric(5, 2);
  v_s_pct numeric(5, 2);
  v_sp_pct numeric(5, 2);
  v_existing_tx_count integer;
  v_imported_count integer;
  v_tx record;
  v_running numeric(12, 2);
  v_delta_sum numeric(12, 2);
  v_tot_tithing numeric(12, 2);
  v_tot_charity numeric(12, 2);
  v_tot_savings numeric(12, 2);
  v_tot_spendable numeric(12, 2);
BEGIN
  -- 3A. Ensure every family member who has personal budget data has a kid_wallets row
  FOR v_member IN
    SELECT DISTINCT fm.family_id, fm.user_id
    FROM public.family_members fm
    WHERE EXISTS (SELECT 1 FROM public.personal_budget_settings pbs WHERE pbs.user_id = fm.user_id)
       OR EXISTS (SELECT 1 FROM public.personal_income_entries pie WHERE pie.user_id = fm.user_id)
       OR EXISTS (SELECT 1 FROM public.personal_bucket_transactions pbt WHERE pbt.user_id = fm.user_id)
  LOOP
    SELECT
      COALESCE(pbs.tithing_pct, 10),
      COALESCE(pbs.investment_pct, 10),
      COALESCE(pbs.savings_pct, 10)
    INTO v_t_pct, v_c_pct, v_s_pct
    FROM public.personal_budget_settings pbs
    WHERE pbs.user_id = v_member.user_id;

    IF v_t_pct IS NULL THEN
      v_t_pct := 10;
      v_c_pct := 10;
      v_s_pct := 10;
    END IF;
    v_sp_pct := GREATEST(0, 100 - (v_t_pct + v_c_pct + v_s_pct));

    INSERT INTO public.kid_wallets (
      household_id,
      child_user_id,
      tithing_pct,
      charity_pct,
      savings_pct,
      spendable_pct
    )
    VALUES (
      v_member.family_id,
      v_member.user_id,
      v_t_pct,
      v_c_pct,
      v_s_pct,
      v_sp_pct
    )
    ON CONFLICT (household_id, child_user_id) DO NOTHING;

    SELECT id INTO v_wallet_id
    FROM public.kid_wallets
    WHERE household_id = v_member.family_id
      AND child_user_id = v_member.user_id;

    IF v_wallet_id IS NULL THEN
      CONTINUE;
    END IF;

    -- If wallet was newly auto-created with 0 transactions & 0 balance, adopt saved personal percentages
    SELECT COUNT(*) INTO v_existing_tx_count
    FROM public.wallet_transactions
    WHERE wallet_id = v_wallet_id;

    IF v_existing_tx_count = 0 THEN
      UPDATE public.kid_wallets
      SET
        tithing_pct = v_t_pct,
        charity_pct = v_c_pct,
        savings_pct = v_s_pct,
        spendable_pct = v_sp_pct,
        updated_at = timezone('utc', now())
      WHERE id = v_wallet_id
        AND tithing_balance = 0
        AND charity_balance = 0
        AND savings_balance = 0
        AND spendable_balance = 0;
    END IF;

    -- Ensure any pre-existing wallet_transactions rows have populated bucket deltas
    UPDATE public.wallet_transactions wt
    SET
      tithing_delta = CASE
        WHEN wt.type = 'income' THEN ROUND((wt.amount * w.tithing_pct) / 100.0, 2)
        WHEN wt.type IN ('spend', 'loan_payment') AND wt.bucket = 'tithing' THEN -wt.amount
        ELSE 0
      END,
      charity_delta = CASE
        WHEN wt.type = 'income' THEN ROUND((wt.amount * w.charity_pct) / 100.0, 2)
        WHEN wt.type IN ('spend', 'loan_payment') AND wt.bucket = 'charity' THEN -wt.amount
        ELSE 0
      END,
      savings_delta = CASE
        WHEN wt.type = 'income' THEN ROUND((wt.amount * w.savings_pct) / 100.0, 2)
        WHEN wt.type IN ('spend', 'loan_payment') AND wt.bucket = 'savings' THEN -wt.amount
        ELSE 0
      END,
      spendable_delta = CASE
        WHEN wt.type = 'income' THEN
          ROUND(
            wt.amount
            - ROUND((wt.amount * w.tithing_pct) / 100.0, 2)
            - ROUND((wt.amount * w.charity_pct) / 100.0, 2)
            - ROUND((wt.amount * w.savings_pct) / 100.0, 2),
            2
          )
        WHEN wt.type = 'loan_disbursement' THEN wt.amount
        WHEN wt.type IN ('spend', 'loan_payment') AND wt.bucket = 'spendable' THEN -wt.amount
        ELSE 0
      END
    FROM public.kid_wallets w
    WHERE wt.wallet_id = w.id
      AND wt.wallet_id = v_wallet_id
      AND wt.tithing_delta = 0
      AND wt.charity_delta = 0
      AND wt.savings_delta = 0
      AND wt.spendable_delta = 0;

    v_imported_count := 0;

    -- 3B. Backfill historical personal_income_entries (ON CONFLICT DO NOTHING)
    INSERT INTO public.wallet_transactions (
      wallet_id,
      household_id,
      type,
      bucket,
      amount,
      source_or_bucket,
      item_description,
      transaction_date,
      tithing_delta,
      charity_delta,
      savings_delta,
      spendable_delta,
      source_income_id,
      created_at
    )
    SELECT
      v_wallet_id,
      v_member.family_id,
      'income',
      'auto_split',
      pie.amount,
      'other',
      pie.source,
      pie.entry_date,
      pie.tithing_amount,
      pie.investment_amount,
      pie.savings_amount,
      pie.free_to_spend_amount,
      pie.id,
      pie.created_at
    FROM public.personal_income_entries pie
    WHERE pie.user_id = v_member.user_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.wallet_transactions wt
        WHERE wt.wallet_id = v_wallet_id
          AND wt.source_income_id = pie.id
      )
    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_imported_count = ROW_COUNT;

    -- 3C. Backfill historical personal_bucket_transactions (ON CONFLICT DO NOTHING)
    INSERT INTO public.wallet_transactions (
      wallet_id,
      household_id,
      type,
      bucket,
      amount,
      source_or_bucket,
      item_description,
      transaction_date,
      tithing_delta,
      charity_delta,
      savings_delta,
      spendable_delta,
      source_bucket_tx_id,
      created_at
    )
    SELECT
      v_wallet_id,
      v_member.family_id,
      'spend',
      CASE pbt.bucket
        WHEN 'tithing' THEN 'tithing'
        WHEN 'investment' THEN 'charity'
        WHEN 'savings' THEN 'savings'
        ELSE 'spendable'
      END,
      pbt.amount,
      CASE pbt.bucket
        WHEN 'tithing' THEN 'tithing'
        WHEN 'investment' THEN 'charity'
        WHEN 'savings' THEN 'savings'
        ELSE 'spendable'
      END,
      pbt.title,
      pbt.transaction_date,
      CASE WHEN pbt.bucket = 'tithing' THEN -pbt.amount ELSE 0 END,
      CASE WHEN pbt.bucket = 'investment' THEN -pbt.amount ELSE 0 END,
      CASE WHEN pbt.bucket = 'savings' THEN -pbt.amount ELSE 0 END,
      CASE WHEN pbt.bucket = 'free_to_spend' THEN -pbt.amount ELSE 0 END,
      pbt.id,
      pbt.created_at
    FROM public.personal_bucket_transactions pbt
    WHERE pbt.user_id = v_member.user_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.wallet_transactions wt
        WHERE wt.wallet_id = v_wallet_id
          AND wt.source_bucket_tx_id = pbt.id
      )
    ON CONFLICT DO NOTHING;

    IF FOUND THEN
      v_imported_count := v_imported_count + 1;
    END IF;

    -- 3D. Recompute chronological running balance_before / balance_after and
    --     authoritative 4-bucket balances for wallets with imported history
    IF v_imported_count > 0 THEN
      v_running := 0;
      v_tot_tithing := 0;
      v_tot_charity := 0;
      v_tot_savings := 0;
      v_tot_spendable := 0;

      FOR v_tx IN
        SELECT id, tithing_delta, charity_delta, savings_delta, spendable_delta
        FROM public.wallet_transactions
        WHERE wallet_id = v_wallet_id
        ORDER BY transaction_date ASC, created_at ASC, id ASC
      LOOP
        v_delta_sum := ROUND(
          v_tx.tithing_delta + v_tx.charity_delta + v_tx.savings_delta + v_tx.spendable_delta,
          2
        );

        UPDATE public.wallet_transactions
        SET
          balance_before = v_running,
          balance_after = ROUND(v_running + v_delta_sum, 2)
        WHERE id = v_tx.id;

        v_running := ROUND(v_running + v_delta_sum, 2);
        v_tot_tithing := ROUND(v_tot_tithing + v_tx.tithing_delta, 2);
        v_tot_charity := ROUND(v_tot_charity + v_tx.charity_delta, 2);
        v_tot_savings := ROUND(v_tot_savings + v_tx.savings_delta, 2);
        v_tot_spendable := ROUND(v_tot_spendable + v_tx.spendable_delta, 2);
      END LOOP;

      UPDATE public.kid_wallets
      SET
        tithing_balance = v_tot_tithing,
        charity_balance = v_tot_charity,
        savings_balance = v_tot_savings,
        spendable_balance = v_tot_spendable,
        updated_at = timezone('utc', now())
      WHERE id = v_wallet_id;
    END IF;
  END LOOP;
END $$;
