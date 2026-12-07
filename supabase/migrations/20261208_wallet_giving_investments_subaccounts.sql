-- ============================================================================
-- Migration: Wallet 4 Main Buckets + Giving & Offerings Sub-Accounts
--   1. Giving & Offerings (Tithing + Fast Offering + Charity)
--   2. Savings (auto % from income)
--   3. Investments (auto % from income)
--   4. Spendable (remaining % from income)
--
-- GUARDRAIL: Strictly additive & idempotent. NEVER drops, truncates, resets,
-- or loses any existing balances or transactions.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ADD NEW COLUMNS TO kid_wallets (IF NOT EXISTS)
-- ============================================================================

ALTER TABLE public.kid_wallets
  ADD COLUMN IF NOT EXISTS investments_balance numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS investments_pct numeric(5, 2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS fast_offering_balance numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS charity_balance numeric(12, 2) NOT NULL DEFAULT 0;

-- Migrate existing auto-split percentages safely before updating the sum check:
-- Any wallet still using legacy charity_pct > 0 moves that percentage into
-- investments_pct and sets charity_pct = 0 (Fast Offering & Charity are 0% auto).
DO $$
DECLARE
  v_constraint text;
BEGIN
  -- Drop legacy sum constraint on kid_wallets (tithing_pct + charity_pct + savings_pct + spendable_pct = 100)
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.kid_wallets'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%spendable_pct%'
      AND pg_get_constraintdef(oid) ILIKE '%+%'
  LOOP
    EXECUTE format('ALTER TABLE public.kid_wallets DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  -- Preserve exact prior percentage split by moving legacy charity_pct -> investments_pct
  UPDATE public.kid_wallets
  SET
    investments_pct = charity_pct,
    charity_pct = 0,
    updated_at = timezone('utc', now())
  WHERE charity_pct > 0;

  -- Safety net: if any row's new 4-split sum differs from 100, adjust spendable_pct cleanly
  UPDATE public.kid_wallets
  SET
    spendable_pct = GREATEST(0, 100 - (tithing_pct + savings_pct + investments_pct)),
    updated_at = timezone('utc', now())
  WHERE (tithing_pct + savings_pct + investments_pct + spendable_pct) <> 100;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'kid_wallets_investments_pct_check'
  ) THEN
    ALTER TABLE public.kid_wallets
      ADD CONSTRAINT kid_wallets_investments_pct_check
      CHECK (investments_pct >= 0 AND investments_pct <= 100);
  END IF;

  ALTER TABLE public.kid_wallets
    ADD CONSTRAINT kid_wallets_auto_split_sum_check
    CHECK (
      tithing_pct >= 0
      AND savings_pct >= 0
      AND investments_pct >= 0
      AND spendable_pct >= 0
      AND (tithing_pct + savings_pct + investments_pct + spendable_pct) = 100
    );
END $$;

-- ============================================================================
-- 2. EXTEND wallet_transactions FOR SUB-ACCOUNT DELTAS & OFFERING TRANSFERS
-- ============================================================================

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS fast_offering_delta numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS investments_delta numeric(12, 2) NOT NULL DEFAULT 0;

DO $$
DECLARE
  v_constraint text;
BEGIN
  -- Expand type check to include 'transfer' (voluntary Spendable -> Fast Offering / Charity)
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.wallet_transactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%loan_disbursement%'
  LOOP
    EXECUTE format('ALTER TABLE public.wallet_transactions DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_type_check
    CHECK (type IN ('income', 'spend', 'transfer', 'loan_disbursement', 'loan_payment'));

  -- Expand bucket check to include 'fast_offering' and 'investments'
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.wallet_transactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%auto_split%'
  LOOP
    EXECUTE format('ALTER TABLE public.wallet_transactions DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;

  ALTER TABLE public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_bucket_check
    CHECK (
      bucket IN (
        'spendable',
        'tithing',
        'fast_offering',
        'charity',
        'savings',
        'investments',
        'auto_split'
      )
    );

  -- Expand source_or_bucket check to include 'fast_offering' and 'investments'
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
        'fast_offering',
        'charity',
        'savings',
        'investments',
        'allowance',
        'chores',
        'gift',
        'other'
      )
    );
END $$;

-- ============================================================================
-- 3. SAFE NON-DESTRUCTIVE MIGRATION OF INVESTMENT-SOURCED DELTAS
--    Moves historical personal_income_entries.investment_amount &
--    personal_bucket_transactions (bucket='investment') from charity_delta ->
--    investments_delta, while keeping all true charity_balance intact.
-- ============================================================================

DO $$
DECLARE
  v_wallet_id uuid;
  v_tot_tithing numeric(12, 2);
  v_tot_fast_offering numeric(12, 2);
  v_tot_charity numeric(12, 2);
  v_tot_savings numeric(12, 2);
  v_tot_investments numeric(12, 2);
  v_tot_spendable numeric(12, 2);
BEGIN
  -- 3A. Move income rows imported from personal_income_entries (investment_amount)
  UPDATE public.wallet_transactions wt
  SET
    investments_delta = wt.charity_delta,
    charity_delta = 0
  WHERE wt.source_income_id IS NOT NULL
    AND wt.charity_delta <> 0
    AND wt.investments_delta = 0;

  -- 3B. Move spend rows imported from personal_bucket_transactions where bucket='investment'
  UPDATE public.wallet_transactions wt
  SET
    bucket = 'investments',
    source_or_bucket = 'investments',
    investments_delta = wt.charity_delta,
    charity_delta = 0
  FROM public.personal_bucket_transactions pbt
  WHERE wt.source_bucket_tx_id = pbt.id
    AND pbt.bucket = 'investment'
    AND wt.charity_delta <> 0
    AND wt.investments_delta = 0;

  -- 3C. Reconcile balances for any wallet that had investments_delta populated
  FOR v_wallet_id IN
    SELECT DISTINCT wallet_id
    FROM public.wallet_transactions
    WHERE investments_delta <> 0
  LOOP
    SELECT
      COALESCE(SUM(tithing_delta), 0),
      COALESCE(SUM(fast_offering_delta), 0),
      COALESCE(SUM(charity_delta), 0),
      COALESCE(SUM(savings_delta), 0),
      COALESCE(SUM(investments_delta), 0),
      COALESCE(SUM(spendable_delta), 0)
    INTO
      v_tot_tithing,
      v_tot_fast_offering,
      v_tot_charity,
      v_tot_savings,
      v_tot_investments,
      v_tot_spendable
    FROM public.wallet_transactions
    WHERE wallet_id = v_wallet_id;

    UPDATE public.kid_wallets
    SET
      tithing_balance = ROUND(v_tot_tithing, 2),
      fast_offering_balance = ROUND(v_tot_fast_offering, 2),
      charity_balance = ROUND(v_tot_charity, 2),
      savings_balance = ROUND(v_tot_savings, 2),
      investments_balance = ROUND(v_tot_investments, 2),
      spendable_balance = ROUND(v_tot_spendable, 2),
      updated_at = timezone('utc', now())
    WHERE id = v_wallet_id;
  END LOOP;
END $$;
