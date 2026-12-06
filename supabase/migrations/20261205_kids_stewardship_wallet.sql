-- ============================================================================
-- Migration: Module 1 — Kids' Stewardship Wallet & Bank of Mom & Dad
-- (Mini-Loan Simulator)
-- Idempotent migration with strict household_id Row Level Security.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. HOUSEHOLD MODULE SETTINGS EXTENSION
-- ============================================================================

ALTER TABLE public.family_module_settings
  ADD COLUMN IF NOT EXISTS kids_wallet_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS kids_loan_interest_rate numeric(5, 2) NOT NULL DEFAULT 10;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'family_module_settings_kids_loan_interest_rate_check'
  ) THEN
    ALTER TABLE public.family_module_settings
      ADD CONSTRAINT family_module_settings_kids_loan_interest_rate_check
      CHECK (kids_loan_interest_rate >= 0 AND kids_loan_interest_rate <= 100);
  END IF;
END $$;

-- ============================================================================
-- 2. KID WALLETS (4-Bucket Stewardship Ledger per Child per Household)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.kid_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  child_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tithing_balance numeric(12, 2) NOT NULL DEFAULT 0,
  charity_balance numeric(12, 2) NOT NULL DEFAULT 0,
  savings_balance numeric(12, 2) NOT NULL DEFAULT 0,
  spendable_balance numeric(12, 2) NOT NULL DEFAULT 0,
  tithing_pct numeric(5, 2) NOT NULL DEFAULT 10 CHECK (tithing_pct >= 0 AND tithing_pct <= 100),
  charity_pct numeric(5, 2) NOT NULL DEFAULT 10 CHECK (charity_pct >= 0 AND charity_pct <= 100),
  savings_pct numeric(5, 2) NOT NULL DEFAULT 30 CHECK (savings_pct >= 0 AND savings_pct <= 100),
  spendable_pct numeric(5, 2) NOT NULL DEFAULT 50 CHECK (spendable_pct >= 0 AND spendable_pct <= 100),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (household_id, child_user_id),
  CHECK (tithing_pct + charity_pct + savings_pct + spendable_pct = 100)
);

-- ============================================================================
-- 3. WALLET TRANSACTIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.kid_wallets(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (
    type IN ('income', 'spend', 'loan_disbursement', 'loan_payment')
  ),
  bucket text NOT NULL CHECK (
    bucket IN ('spendable', 'tithing', 'charity', 'savings', 'auto_split')
  ),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  source_or_bucket text NOT NULL CHECK (
    source_or_bucket IN (
      'spendable',
      'tithing',
      'charity',
      'allowance',
      'chores',
      'gift',
      'other'
    )
  ),
  item_description text NOT NULL CHECK (char_length(trim(item_description)) > 0),
  transaction_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 4. MINI LOANS ("Bank of Mom & Dad")
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mini_loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.kid_wallets(id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  item_name text NOT NULL CHECK (char_length(trim(item_name)) > 0),
  principal_amount numeric(12, 2) NOT NULL CHECK (principal_amount > 0),
  interest_rate numeric(5, 2) NOT NULL DEFAULT 10 CHECK (interest_rate >= 0 AND interest_rate <= 100),
  total_installments integer NOT NULL CHECK (total_installments IN (2, 4, 6, 8)),
  installment_amount numeric(12, 2) NOT NULL CHECK (installment_amount > 0),
  total_repayment numeric(12, 2) NOT NULL CHECK (total_repayment >= principal_amount),
  remaining_installments integer NOT NULL CHECK (
    remaining_installments >= 0 AND remaining_installments <= total_installments
  ),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'active', 'paid', 'declined')
  ),
  next_due_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 5. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_kid_wallets_household_child
  ON public.kid_wallets (household_id, child_user_id);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet_date
  ON public.wallet_transactions (wallet_id, transaction_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_household
  ON public.wallet_transactions (household_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mini_loans_household_status
  ON public.mini_loans (household_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mini_loans_wallet_status
  ON public.mini_loans (wallet_id, status, next_due_date ASC);

-- ============================================================================
-- 6. ROW LEVEL SECURITY (Strict household_id isolation)
-- ============================================================================

ALTER TABLE public.kid_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mini_loans ENABLE ROW LEVEL SECURITY;

-- ---- kid_wallets ----
DROP POLICY IF EXISTS "Household admins and wallet owners can view kid wallets" ON public.kid_wallets;
CREATE POLICY "Household admins and wallet owners can view kid wallets"
  ON public.kid_wallets FOR SELECT
  TO authenticated
  USING (
    public.is_family_member(household_id)
    AND (
      child_user_id = auth.uid()
      OR public.is_family_admin(household_id)
    )
  );

DROP POLICY IF EXISTS "Household admins and owners can create kid wallets" ON public.kid_wallets;
CREATE POLICY "Household admins and owners can create kid wallets"
  ON public.kid_wallets FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_family_member(household_id)
    AND (
      child_user_id = auth.uid()
      OR public.is_family_admin(household_id)
    )
  );

DROP POLICY IF EXISTS "Household admins and owners can update kid wallets" ON public.kid_wallets;
CREATE POLICY "Household admins and owners can update kid wallets"
  ON public.kid_wallets FOR UPDATE
  TO authenticated
  USING (
    public.is_family_member(household_id)
    AND (
      child_user_id = auth.uid()
      OR public.is_family_admin(household_id)
    )
  )
  WITH CHECK (
    public.is_family_member(household_id)
    AND (
      child_user_id = auth.uid()
      OR public.is_family_admin(household_id)
    )
  );

DROP POLICY IF EXISTS "Household admins can delete kid wallets" ON public.kid_wallets;
CREATE POLICY "Household admins can delete kid wallets"
  ON public.kid_wallets FOR DELETE
  TO authenticated
  USING (public.is_family_admin(household_id));

-- ---- wallet_transactions ----
DROP POLICY IF EXISTS "Household admins and wallet owners can view wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Household admins and wallet owners can view wallet transactions"
  ON public.wallet_transactions FOR SELECT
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

DROP POLICY IF EXISTS "Household admins and wallet owners can insert wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Household admins and wallet owners can insert wallet transactions"
  ON public.wallet_transactions FOR INSERT
  TO authenticated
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
CREATE POLICY "Household admins can delete wallet transactions"
  ON public.wallet_transactions FOR DELETE
  TO authenticated
  USING (public.is_family_admin(household_id));

-- ---- mini_loans ----
DROP POLICY IF EXISTS "Household admins and wallet owners can view mini loans" ON public.mini_loans;
CREATE POLICY "Household admins and wallet owners can view mini loans"
  ON public.mini_loans FOR SELECT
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

DROP POLICY IF EXISTS "Household members can request mini loans for own wallet" ON public.mini_loans;
CREATE POLICY "Household members can request mini loans for own wallet"
  ON public.mini_loans FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR (
        status = 'pending'
        AND EXISTS (
          SELECT 1 FROM public.kid_wallets w
          WHERE w.id = wallet_id
            AND w.household_id = household_id
            AND w.child_user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS "Household admins and active loan owners can update mini loans" ON public.mini_loans;
CREATE POLICY "Household admins and active loan owners can update mini loans"
  ON public.mini_loans FOR UPDATE
  TO authenticated
  USING (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR (
        status = 'active'
        AND EXISTS (
          SELECT 1 FROM public.kid_wallets w
          WHERE w.id = wallet_id
            AND w.household_id = household_id
            AND w.child_user_id = auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    public.is_family_member(household_id)
    AND (
      public.is_family_admin(household_id)
      OR (
        status IN ('active', 'paid')
        AND EXISTS (
          SELECT 1 FROM public.kid_wallets w
          WHERE w.id = wallet_id
            AND w.household_id = household_id
            AND w.child_user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS "Household admins can delete mini loans" ON public.mini_loans;
CREATE POLICY "Household admins can delete mini loans"
  ON public.mini_loans FOR DELETE
  TO authenticated
  USING (public.is_family_admin(household_id));
