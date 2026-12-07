import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateKidsIncomeSplit, roundCents } from "@/lib/kidsWallet";
import type {
  KidWallet,
  PersonalBucket,
  PersonalBucketTransaction,
  PersonalBudgetSettings,
  PersonalIncomeEntry,
  WalletBucket,
  WalletSourceOrBucket,
  WalletTransaction,
} from "@/types/database";

export function mapPersonalBucketToWallet(
  bucket: PersonalBucket
): Exclude<WalletBucket, "auto_split"> {
  if (bucket === "tithing") return "tithing";
  if (bucket === "investment") return "charity";
  if (bucket === "savings") return "savings";
  return "spendable";
}

export function mapWalletBucketToPersonal(
  bucket: WalletBucket
): PersonalBucket {
  if (bucket === "tithing") return "tithing";
  if (bucket === "charity") return "investment";
  if (bucket === "savings") return "savings";
  return "free_to_spend";
}

function makeFallbackKey(
  type: string,
  date: string,
  amount: number,
  description: string
): string {
  return `${type}|${date}|${roundCents(Number(amount) || 0).toFixed(2)}|${description
    .trim()
    .toLowerCase()}`;
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    Boolean(err.message && /column .* does not exist/i.test(err.message))
  );
}

function isCheckConstraintError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "23514";
}

function computeRowDeltas(
  tx: WalletTransaction,
  wallet: KidWallet
): { tithing: number; charity: number; savings: number; spendable: number } {
  const hasStored =
    Number(tx.tithing_delta || 0) !== 0 ||
    Number(tx.charity_delta || 0) !== 0 ||
    Number(tx.savings_delta || 0) !== 0 ||
    Number(tx.spendable_delta || 0) !== 0;

  if (hasStored) {
    return {
      tithing: roundCents(Number(tx.tithing_delta) || 0),
      charity: roundCents(Number(tx.charity_delta) || 0),
      savings: roundCents(Number(tx.savings_delta) || 0),
      spendable: roundCents(Number(tx.spendable_delta) || 0),
    };
  }

  const amt = roundCents(Number(tx.amount) || 0);
  if (tx.type === "income") {
    return calculateKidsIncomeSplit(
      amt,
      Number(wallet.tithing_pct ?? 10),
      Number(wallet.charity_pct ?? 10),
      Number(wallet.savings_pct ?? 30)
    );
  }
  if (tx.type === "loan_disbursement") {
    return { tithing: 0, charity: 0, savings: 0, spendable: amt };
  }
  if (tx.bucket === "tithing") {
    return { tithing: -amt, charity: 0, savings: 0, spendable: 0 };
  }
  if (tx.bucket === "charity") {
    return { tithing: 0, charity: -amt, savings: 0, spendable: 0 };
  }
  if (tx.bucket === "savings") {
    return { tithing: 0, charity: 0, savings: -amt, spendable: 0 };
  }
  return { tithing: 0, charity: 0, savings: 0, spendable: -amt };
}

/**
 * Fetches or creates the user's unified wallet row for a household, seeding
 * percentages from personal_budget_settings if a brand-new wallet is created.
 */
export async function getOrCreatePersonalWallet(
  supabase: SupabaseClient,
  householdId: string,
  userId: string
): Promise<KidWallet | null> {
  const { data: existing } = await supabase
    .from("kid_wallets")
    .select("*")
    .eq("household_id", householdId)
    .eq("child_user_id", userId)
    .maybeSingle();

  if (existing) return existing as KidWallet;

  let tPct = 10;
  let cPct = 10;
  let sPct = 30;
  let spPct = 50;

  const { data: budgetSettings } = await supabase
    .from("personal_budget_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (budgetSettings) {
    const bs = budgetSettings as PersonalBudgetSettings;
    const t = roundCents(Number(bs.tithing_pct) || 0);
    const c = roundCents(Number(bs.investment_pct) || 0);
    const s = roundCents(Number(bs.savings_pct) || 0);
    const sp = roundCents(Math.max(0, 100 - (t + c + s)));
    if (Math.abs(roundCents(t + c + s + sp) - 100) <= 0.01) {
      tPct = t;
      cPct = c;
      sPct = s;
      spPct = sp;
    }
  }

  const { data: created, error } = await supabase
    .from("kid_wallets")
    .insert({
      household_id: householdId,
      child_user_id: userId,
      tithing_pct: tPct,
      charity_pct: cPct,
      savings_pct: sPct,
      spendable_pct: spPct,
    })
    .select("*")
    .single();

  if (error || !created) return null;
  return created as KidWallet;
}

/**
 * Recomputes authoritative 4-bucket balances on kid_wallets from the full
 * wallet_transactions ledger, and updates chronological balance_before / balance_after.
 */
export async function recomputeWalletBalancesFromLedger(
  supabase: SupabaseClient,
  wallet: KidWallet
): Promise<KidWallet> {
  const { data: rows } = await supabase
    .from("wallet_transactions")
    .select("*")
    .eq("wallet_id", wallet.id)
    .order("transaction_date", { ascending: true })
    .order("created_at", { ascending: true });

  const txs = (rows as WalletTransaction[]) ?? [];

  let tithing = 0;
  let charity = 0;
  let savings = 0;
  let spendable = 0;
  let running = 0;

  for (const tx of txs) {
    const d = computeRowDeltas(tx, wallet);
    const deltaSum = roundCents(d.tithing + d.charity + d.savings + d.spendable);
    const before = running;
    const after = roundCents(running + deltaSum);

    if (
      tx.balance_before === null ||
      tx.balance_before === undefined ||
      Math.abs(Number(tx.balance_before) - before) > 0.005 ||
      tx.balance_after === null ||
      tx.balance_after === undefined ||
      Math.abs(Number(tx.balance_after) - after) > 0.005
    ) {
      await supabase
        .from("wallet_transactions")
        .update({
          tithing_delta: d.tithing,
          charity_delta: d.charity,
          savings_delta: d.savings,
          spendable_delta: d.spendable,
          balance_before: before,
          balance_after: after,
        })
        .eq("id", tx.id);
    }

    running = after;
    tithing = roundCents(tithing + d.tithing);
    charity = roundCents(charity + d.charity);
    savings = roundCents(savings + d.savings);
    spendable = roundCents(spendable + d.spendable);
  }

  const { data: updated } = await supabase
    .from("kid_wallets")
    .update({
      tithing_balance: tithing,
      charity_balance: charity,
      savings_balance: savings,
      spendable_balance: spendable,
      updated_at: new Date().toISOString(),
    })
    .eq("id", wallet.id)
    .select("*")
    .single();

  return (updated as KidWallet | null) ?? {
    ...wallet,
    tithing_balance: tithing,
    charity_balance: charity,
    savings_balance: savings,
    spendable_balance: spendable,
  };
}

/**
 * Safely inserts a wallet_transactions row with automatic fallbacks for
 * pre-migration schemas (missing linkage/delta columns or 'savings' source check).
 */
async function safeInsertWalletTx(
  supabase: SupabaseClient,
  payload: {
    wallet_id: string;
    household_id: string;
    type: WalletTransaction["type"];
    bucket: WalletBucket;
    amount: number;
    source_or_bucket: WalletSourceOrBucket;
    item_description: string;
    transaction_date: string;
    tithing_delta: number;
    charity_delta: number;
    savings_delta: number;
    spendable_delta: number;
    balance_before?: number | null;
    balance_after?: number | null;
    source_income_id?: string | null;
    source_bucket_tx_id?: string | null;
    created_at?: string;
  }
): Promise<boolean> {
  let { error } = await supabase.from("wallet_transactions").insert(payload);

  // Fallback 1: If 'savings' is not yet allowed in source_or_bucket CHECK, store 'other' while keeping bucket='savings'
  if (
    error &&
    isCheckConstraintError(error) &&
    payload.source_or_bucket === "savings"
  ) {
    const retry1 = await supabase.from("wallet_transactions").insert({
      ...payload,
      source_or_bucket: "other",
    });
    error = retry1.error;
  }

  // Fallback 2: If linkage columns (source_income_id / source_bucket_tx_id) are not yet migrated
  if (error && isMissingColumnError(error)) {
    const withoutLinks = {
      wallet_id: payload.wallet_id,
      household_id: payload.household_id,
      type: payload.type,
      bucket: payload.bucket,
      amount: payload.amount,
      source_or_bucket:
        payload.source_or_bucket === "savings"
          ? "other"
          : payload.source_or_bucket,
      item_description: payload.item_description,
      transaction_date: payload.transaction_date,
      tithing_delta: payload.tithing_delta,
      charity_delta: payload.charity_delta,
      savings_delta: payload.savings_delta,
      spendable_delta: payload.spendable_delta,
      balance_before: payload.balance_before ?? null,
      balance_after: payload.balance_after ?? null,
      ...(payload.created_at ? { created_at: payload.created_at } : {}),
    };
    const retry2 = await supabase
      .from("wallet_transactions")
      .insert(withoutLinks);
    error = retry2.error;

    // Fallback 3: Pre-20261206 minimal wallet_transactions schema
    if (error && isMissingColumnError(error)) {
      const retry3 = await supabase.from("wallet_transactions").insert({
        wallet_id: payload.wallet_id,
        household_id: payload.household_id,
        type: payload.type,
        bucket: payload.bucket,
        amount: payload.amount,
        source_or_bucket:
          payload.source_or_bucket === "savings"
            ? "other"
            : payload.source_or_bucket,
        item_description: payload.item_description,
        transaction_date: payload.transaction_date,
        ...(payload.created_at ? { created_at: payload.created_at } : {}),
      });
      error = retry3.error;
    }
  }

  // Ignore unique violation (already backfilled concurrently)
  if (error && error.code === "23505") {
    return false;
  }

  return !error;
}

/**
 * Idempotently imports any historical personal_income_entries and
 * personal_bucket_transactions rows not yet present in wallet_transactions,
 * ensuring the user's existing balances & transaction history immediately
 * appear in My Space -> Wallet without duplicating or overwriting data.
 */
export async function autoRecoverLegacyBudgetToWallet(
  supabase: SupabaseClient,
  userId: string,
  householdId: string,
  wallet: KidWallet,
  existingWalletTxs: WalletTransaction[]
): Promise<{ imported: boolean; wallet: KidWallet }> {
  const [settingsRes, incomeRes, bucketTxRes] = await Promise.all([
    supabase
      .from("personal_budget_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("personal_income_entries")
      .select("*")
      .eq("user_id", userId)
      .order("entry_date", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("personal_bucket_transactions")
      .select("*")
      .eq("user_id", userId)
      .order("transaction_date", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const legacyIncomes = (incomeRes.data as PersonalIncomeEntry[]) ?? [];
  const legacyTxs = (bucketTxRes.data as PersonalBucketTransaction[]) ?? [];

  if (legacyIncomes.length === 0 && legacyTxs.length === 0) {
    return { imported: false, wallet };
  }

  const seenIncomeIds = new Set<string>();
  const seenBucketTxIds = new Set<string>();
  const fallbackKeys = new Set<string>();

  for (const wt of existingWalletTxs) {
    if (wt.source_income_id) seenIncomeIds.add(wt.source_income_id);
    if (wt.source_bucket_tx_id) seenBucketTxIds.add(wt.source_bucket_tx_id);
    fallbackKeys.add(
      makeFallbackKey(
        wt.type,
        wt.transaction_date,
        Number(wt.amount),
        wt.item_description
      )
    );
  }

  let updatedWallet = wallet;

  // If wallet is pristine (0 transactions & 0 balance), adopt saved personal_budget_settings percentages
  if (
    existingWalletTxs.length === 0 &&
    Number(wallet.tithing_balance) === 0 &&
    Number(wallet.charity_balance) === 0 &&
    Number(wallet.savings_balance) === 0 &&
    Number(wallet.spendable_balance) === 0 &&
    settingsRes.data
  ) {
    const bs = settingsRes.data as PersonalBudgetSettings;
    const tPct = roundCents(Number(bs.tithing_pct) || 0);
    const cPct = roundCents(Number(bs.investment_pct) || 0);
    const sPct = roundCents(Number(bs.savings_pct) || 0);
    const spPct = roundCents(Math.max(0, 100 - (tPct + cPct + sPct)));
    if (Math.abs(roundCents(tPct + cPct + sPct + spPct) - 100) <= 0.01) {
      await supabase
        .from("kid_wallets")
        .update({
          tithing_pct: tPct,
          charity_pct: cPct,
          savings_pct: sPct,
          spendable_pct: spPct,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);
      updatedWallet = {
        ...updatedWallet,
        tithing_pct: tPct,
        charity_pct: cPct,
        savings_pct: sPct,
        spendable_pct: spPct,
      };
    }
  }

  let importedAny = false;

  for (const inc of legacyIncomes) {
    const key = makeFallbackKey(
      "income",
      inc.entry_date,
      Number(inc.amount),
      inc.source
    );
    if (seenIncomeIds.has(inc.id) || fallbackKeys.has(key)) continue;

    const ok = await safeInsertWalletTx(supabase, {
      wallet_id: updatedWallet.id,
      household_id: householdId,
      type: "income",
      bucket: "auto_split",
      amount: roundCents(Number(inc.amount)),
      source_or_bucket: "other",
      item_description: inc.source,
      transaction_date: inc.entry_date,
      tithing_delta: roundCents(Number(inc.tithing_amount)),
      charity_delta: roundCents(Number(inc.investment_amount)),
      savings_delta: roundCents(Number(inc.savings_amount)),
      spendable_delta: roundCents(Number(inc.free_to_spend_amount)),
      source_income_id: inc.id,
      created_at: inc.created_at,
    });
    if (ok) {
      importedAny = true;
      seenIncomeIds.add(inc.id);
      fallbackKeys.add(key);
    }
  }

  for (const btx of legacyTxs) {
    const key = makeFallbackKey(
      "spend",
      btx.transaction_date,
      Number(btx.amount),
      btx.title
    );
    if (seenBucketTxIds.has(btx.id) || fallbackKeys.has(key)) continue;

    const wBucket = mapPersonalBucketToWallet(btx.bucket);
    const amt = roundCents(Number(btx.amount));
    const ok = await safeInsertWalletTx(supabase, {
      wallet_id: updatedWallet.id,
      household_id: householdId,
      type: "spend",
      bucket: wBucket,
      amount: amt,
      source_or_bucket: wBucket,
      item_description: btx.title,
      transaction_date: btx.transaction_date,
      tithing_delta: wBucket === "tithing" ? -amt : 0,
      charity_delta: wBucket === "charity" ? -amt : 0,
      savings_delta: wBucket === "savings" ? -amt : 0,
      spendable_delta: wBucket === "spendable" ? -amt : 0,
      source_bucket_tx_id: btx.id,
      created_at: btx.created_at,
    });
    if (ok) {
      importedAny = true;
      seenBucketTxIds.add(btx.id);
      fallbackKeys.add(key);
    }
  }

  if (importedAny) {
    updatedWallet = await recomputeWalletBalancesFromLedger(
      supabase,
      updatedWallet
    );
  }

  return { imported: importedAny, wallet: updatedWallet };
}

// ============================================================================
// TWO-WAY LIVE MUTATION SYNC: BUDGET TAB -> WALLET
// ============================================================================

export async function syncBudgetSplitsToWallet(
  supabase: SupabaseClient,
  householdId: string | null | undefined,
  userId: string,
  tithingPct: number,
  investmentPct: number,
  savingsPct: number
): Promise<void> {
  if (!householdId) return;
  try {
    const wallet = await getOrCreatePersonalWallet(
      supabase,
      householdId,
      userId
    );
    if (!wallet) return;
    const spendablePct = roundCents(
      Math.max(0, 100 - (tithingPct + investmentPct + savingsPct))
    );
    if (
      Math.abs(
        roundCents(tithingPct + investmentPct + savingsPct + spendablePct) - 100
      ) > 0.01
    ) {
      return;
    }
    await supabase
      .from("kid_wallets")
      .update({
        tithing_pct: roundCents(tithingPct),
        charity_pct: roundCents(investmentPct),
        savings_pct: roundCents(savingsPct),
        spendable_pct: spendablePct,
        updated_at: new Date().toISOString(),
      })
      .eq("id", wallet.id);
  } catch {
    // Non-fatal mirror failure
  }
}

export async function syncBudgetIncomeToWallet(
  supabase: SupabaseClient,
  householdId: string | null | undefined,
  userId: string,
  entry: PersonalIncomeEntry
): Promise<void> {
  if (!householdId) return;
  try {
    const wallet = await getOrCreatePersonalWallet(
      supabase,
      householdId,
      userId
    );
    if (!wallet) return;

    await safeInsertWalletTx(supabase, {
      wallet_id: wallet.id,
      household_id: householdId,
      type: "income",
      bucket: "auto_split",
      amount: roundCents(Number(entry.amount)),
      source_or_bucket: "other",
      item_description: entry.source,
      transaction_date: entry.entry_date,
      tithing_delta: roundCents(Number(entry.tithing_amount)),
      charity_delta: roundCents(Number(entry.investment_amount)),
      savings_delta: roundCents(Number(entry.savings_amount)),
      spendable_delta: roundCents(Number(entry.free_to_spend_amount)),
      source_income_id: entry.id,
    });

    await recomputeWalletBalancesFromLedger(supabase, wallet);
  } catch {
    // Non-fatal mirror failure
  }
}

export async function syncBudgetTxToWallet(
  supabase: SupabaseClient,
  householdId: string | null | undefined,
  userId: string,
  tx: PersonalBucketTransaction
): Promise<void> {
  if (!householdId) return;
  try {
    const wallet = await getOrCreatePersonalWallet(
      supabase,
      householdId,
      userId
    );
    if (!wallet) return;

    const wBucket = mapPersonalBucketToWallet(tx.bucket);
    const amt = roundCents(Number(tx.amount));

    await safeInsertWalletTx(supabase, {
      wallet_id: wallet.id,
      household_id: householdId,
      type: "spend",
      bucket: wBucket,
      amount: amt,
      source_or_bucket: wBucket,
      item_description: tx.title,
      transaction_date: tx.transaction_date,
      tithing_delta: wBucket === "tithing" ? -amt : 0,
      charity_delta: wBucket === "charity" ? -amt : 0,
      savings_delta: wBucket === "savings" ? -amt : 0,
      spendable_delta: wBucket === "spendable" ? -amt : 0,
      source_bucket_tx_id: tx.id,
    });

    await recomputeWalletBalancesFromLedger(supabase, wallet);
  } catch {
    // Non-fatal mirror failure
  }
}

export async function syncDeleteBudgetIncomeFromWallet(
  supabase: SupabaseClient,
  householdId: string | null | undefined,
  userId: string,
  entry: PersonalIncomeEntry
): Promise<void> {
  if (!householdId) return;
  try {
    const { data: w } = await supabase
      .from("kid_wallets")
      .select("*")
      .eq("household_id", householdId)
      .eq("child_user_id", userId)
      .maybeSingle();
    if (!w) return;
    const wallet = w as KidWallet;

    const { data: deletedByLink, error: linkErr } = await supabase
      .from("wallet_transactions")
      .delete()
      .eq("wallet_id", wallet.id)
      .eq("source_income_id", entry.id)
      .select("id");

    if (linkErr || !deletedByLink || deletedByLink.length === 0) {
      const { data: matchRows } = await supabase
        .from("wallet_transactions")
        .select("id")
        .eq("wallet_id", wallet.id)
        .eq("type", "income")
        .eq("transaction_date", entry.entry_date)
        .eq("amount", roundCents(Number(entry.amount)))
        .eq("item_description", entry.source)
        .limit(1);
      if (matchRows && matchRows[0]) {
        await supabase
          .from("wallet_transactions")
          .delete()
          .eq("id", matchRows[0].id);
      }
    }

    await recomputeWalletBalancesFromLedger(supabase, wallet);
  } catch {
    // Non-fatal mirror failure
  }
}

export async function syncDeleteBudgetTxFromWallet(
  supabase: SupabaseClient,
  householdId: string | null | undefined,
  userId: string,
  tx: PersonalBucketTransaction
): Promise<void> {
  if (!householdId) return;
  try {
    const { data: w } = await supabase
      .from("kid_wallets")
      .select("*")
      .eq("household_id", householdId)
      .eq("child_user_id", userId)
      .maybeSingle();
    if (!w) return;
    const wallet = w as KidWallet;

    const { data: deletedByLink, error: linkErr } = await supabase
      .from("wallet_transactions")
      .delete()
      .eq("wallet_id", wallet.id)
      .eq("source_bucket_tx_id", tx.id)
      .select("id");

    if (linkErr || !deletedByLink || deletedByLink.length === 0) {
      const { data: matchRows } = await supabase
        .from("wallet_transactions")
        .select("id")
        .eq("wallet_id", wallet.id)
        .eq("type", "spend")
        .eq("transaction_date", tx.transaction_date)
        .eq("amount", roundCents(Number(tx.amount)))
        .eq("item_description", tx.title)
        .limit(1);
      if (matchRows && matchRows[0]) {
        await supabase
          .from("wallet_transactions")
          .delete()
          .eq("id", matchRows[0].id);
      }
    }

    await recomputeWalletBalancesFromLedger(supabase, wallet);
  } catch {
    // Non-fatal mirror failure
  }
}

// ============================================================================
// TWO-WAY LIVE MUTATION SYNC: WALLET TAB -> BUDGET TAB (own wallet only)
// ============================================================================

export async function syncWalletSettingsToBudget(
  supabase: SupabaseClient,
  userId: string,
  tithingPct: number,
  charityPct: number,
  savingsPct: number
): Promise<void> {
  try {
    await supabase.from("personal_budget_settings").upsert(
      {
        user_id: userId,
        tithing_pct: roundCents(tithingPct),
        investment_pct: roundCents(charityPct),
        savings_pct: roundCents(savingsPct),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  } catch {
    // Gracefully ignore if pre-migration >=10% check constraint rejects <10%
  }
}

export async function syncWalletIncomeToBudget(
  supabase: SupabaseClient,
  userId: string,
  params: {
    source: string;
    amount: number;
    tithingPct: number;
    charityPct: number;
    savingsPct: number;
    tithingAmount: number;
    charityAmount: number;
    savingsAmount: number;
    spendableAmount: number;
    entryDate: string;
  }
): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("personal_income_entries")
      .insert({
        user_id: userId,
        source: params.source,
        amount: roundCents(params.amount),
        tithing_pct: roundCents(params.tithingPct),
        investment_pct: roundCents(params.charityPct),
        savings_pct: roundCents(params.savingsPct),
        tithing_amount: roundCents(params.tithingAmount),
        investment_amount: roundCents(params.charityAmount),
        savings_amount: roundCents(params.savingsAmount),
        free_to_spend_amount: roundCents(params.spendableAmount),
        entry_date: params.entryDate,
      })
      .select("id")
      .single();

    if (error || !data) return null;
    return (data as { id: string }).id;
  } catch {
    return null;
  }
}

export async function syncWalletSpendToBudget(
  supabase: SupabaseClient,
  userId: string,
  params: {
    walletBucket: WalletBucket;
    title: string;
    amount: number;
    transactionDate: string;
  }
): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("personal_bucket_transactions")
      .insert({
        user_id: userId,
        bucket: mapWalletBucketToPersonal(params.walletBucket),
        title: params.title,
        amount: roundCents(params.amount),
        transaction_date: params.transactionDate,
      })
      .select("id")
      .single();

    if (error || !data) return null;
    return (data as { id: string }).id;
  } catch {
    return null;
  }
}

export async function syncWalletTxEditToBudget(
  supabase: SupabaseClient,
  userId: string,
  tx: WalletTransaction,
  newDescription: string,
  newDate: string
): Promise<void> {
  try {
    if (tx.source_income_id) {
      await supabase
        .from("personal_income_entries")
        .update({ source: newDescription, entry_date: newDate })
        .eq("id", tx.source_income_id)
        .eq("user_id", userId);
    } else if (tx.source_bucket_tx_id) {
      await supabase
        .from("personal_bucket_transactions")
        .update({ title: newDescription, transaction_date: newDate })
        .eq("id", tx.source_bucket_tx_id)
        .eq("user_id", userId);
    } else if (tx.type === "income") {
      const { data: match } = await supabase
        .from("personal_income_entries")
        .select("id")
        .eq("user_id", userId)
        .eq("entry_date", tx.transaction_date)
        .eq("amount", roundCents(Number(tx.amount)))
        .eq("source", tx.item_description)
        .limit(1);
      if (match && match[0]) {
        await supabase
          .from("personal_income_entries")
          .update({ source: newDescription, entry_date: newDate })
          .eq("id", match[0].id);
      }
    } else if (tx.type === "spend") {
      const { data: match } = await supabase
        .from("personal_bucket_transactions")
        .select("id")
        .eq("user_id", userId)
        .eq("transaction_date", tx.transaction_date)
        .eq("amount", roundCents(Number(tx.amount)))
        .eq("title", tx.item_description)
        .limit(1);
      if (match && match[0]) {
        await supabase
          .from("personal_bucket_transactions")
          .update({ title: newDescription, transaction_date: newDate })
          .eq("id", match[0].id);
      }
    }
  } catch {
    // Non-fatal mirror failure
  }
}

export async function syncWalletTxDeleteFromBudget(
  supabase: SupabaseClient,
  userId: string,
  tx: WalletTransaction
): Promise<void> {
  try {
    if (tx.source_income_id) {
      await supabase
        .from("personal_income_entries")
        .delete()
        .eq("id", tx.source_income_id)
        .eq("user_id", userId);
    } else if (tx.source_bucket_tx_id) {
      await supabase
        .from("personal_bucket_transactions")
        .delete()
        .eq("id", tx.source_bucket_tx_id)
        .eq("user_id", userId);
    } else if (tx.type === "income") {
      const { data: match } = await supabase
        .from("personal_income_entries")
        .select("id")
        .eq("user_id", userId)
        .eq("entry_date", tx.transaction_date)
        .eq("amount", roundCents(Number(tx.amount)))
        .eq("source", tx.item_description)
        .limit(1);
      if (match && match[0]) {
        await supabase
          .from("personal_income_entries")
          .delete()
          .eq("id", match[0].id);
      }
    } else if (tx.type === "spend") {
      const { data: match } = await supabase
        .from("personal_bucket_transactions")
        .select("id")
        .eq("user_id", userId)
        .eq("transaction_date", tx.transaction_date)
        .eq("amount", roundCents(Number(tx.amount)))
        .eq("title", tx.item_description)
        .limit(1);
      if (match && match[0]) {
        await supabase
          .from("personal_bucket_transactions")
          .delete()
          .eq("id", match[0].id);
      }
    }
  } catch {
    // Non-fatal mirror failure
  }
}
