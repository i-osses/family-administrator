"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  HandHeart,
  Landmark,
  Loader2,
  PiggyBank,
  Scale,
  Settings,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { extractSupabaseError } from "@/lib/supabase/errors";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import {
  collectHouseholdSurnames,
  extractMemberFirstName,
} from "@/lib/memberName";
import {
  autoRecoverLegacyBudgetToWallet,
  computeRowDeltas,
  getOrCreatePersonalWallet,
  getWalletInvestmentsPct,
  getWalletTotalBalance,
  recomputeWalletBalancesFromLedger,
  safeInsertWalletTx,
  syncWalletIncomeToBudget,
  syncWalletSettingsToBudget,
  syncWalletSpendToBudget,
  syncWalletTxDeleteFromBudget,
  syncWalletTxEditToBudget,
  type SixSubAccountDeltas,
} from "@/lib/walletSync";
import {
  addLoanPeriodToDate,
  calculateKidsIncomeSplit,
  calculateMiniLoanSimulation,
  roundCents,
  todayLocalDateInput,
} from "@/lib/kidsWallet";
import type {
  KidWallet,
  LoanPeriodType,
  MiniLoan,
  WalletIncomeSource,
  WalletOfferingTarget,
  WalletSpendBucket,
  WalletTransaction,
} from "@/types/database";

const SPEND_BUCKETS: WalletSpendBucket[] = [
  "spendable",
  "tithing",
  "fast_offering",
  "charity",
  "savings",
  "investments",
];
const OFFERING_TARGETS: WalletOfferingTarget[] = ["fast_offering", "charity"];
const INCOME_SOURCES: WalletIncomeSource[] = [
  "allowance",
  "chores",
  "gift",
  "other",
];
const PERIOD_OPTIONS: LoanPeriodType[] = ["daily", "weekly", "monthly"];

function normalizeWallet(
  row: KidWallet,
  fallbackInterestRate = 10
): KidWallet {
  const rate =
    typeof row.loan_interest_rate === "number" ||
    typeof row.loan_interest_rate === "string"
      ? Number(row.loan_interest_rate)
      : fallbackInterestRate;
  const period: LoanPeriodType =
    row.loan_period_type === "daily" ||
    row.loan_period_type === "biweekly" ||
    row.loan_period_type === "monthly"
      ? row.loan_period_type
      : "weekly";

  const investmentsPct = getWalletInvestmentsPct(row);

  return {
    ...row,
    tithing_balance: Number(row.tithing_balance) || 0,
    fast_offering_balance: Number(row.fast_offering_balance) || 0,
    charity_balance: Number(row.charity_balance) || 0,
    savings_balance: Number(row.savings_balance) || 0,
    investments_balance: Number(row.investments_balance) || 0,
    spendable_balance: Number(row.spendable_balance) || 0,
    tithing_pct: Number(row.tithing_pct ?? 10),
    charity_pct: Number(row.charity_pct ?? 0),
    savings_pct: Number(row.savings_pct ?? 30),
    investments_pct: investmentsPct,
    spendable_pct: Number(row.spendable_pct ?? 50),
    loan_interest_rate: Number.isFinite(rate) ? rate : fallbackInterestRate,
    loan_period_type: period,
  };
}

function getSubAccountBalance(w: KidWallet, bucket: WalletSpendBucket): number {
  switch (bucket) {
    case "tithing":
      return Number(w.tithing_balance) || 0;
    case "fast_offering":
      return Number(w.fast_offering_balance) || 0;
    case "charity":
      return Number(w.charity_balance) || 0;
    case "savings":
      return Number(w.savings_balance) || 0;
    case "investments":
      return Number(w.investments_balance) || 0;
    default:
      return Number(w.spendable_balance) || 0;
  }
}

function isSchemaFallbackError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    err.code === "23514" ||
    Boolean(err.message && /column .* does not exist/i.test(err.message))
  );
}

interface ComputedTxRow {
  tx: WalletTransaction;
  isPositive: boolean;
  isTransfer: boolean;
  runningBefore: number;
  runningAfter: number;
  deltas: SixSubAccountDeltas;
}

export function KidsStewardshipWallet({
  autoOpenSheet,
}: {
  autoOpenSheet?: "money" | "spend" | "loan" | null;
} = {}) {
  const { language, t, formatCurrency, formatDate } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { profile, activeFamily, members, moduleSettings } = useFamily();
  const autoOpenedRef = useRef(false);

  const isParentAdmin = Boolean(activeFamily && activeFamily.role === "admin");
  const showChildSwitcher = Boolean(
    isParentAdmin && moduleSettings.kids_wallet_enabled && members.length > 1
  );

  const householdSurnames = useMemo(
    () => collectHouseholdSurnames(members),
    [members]
  );

  // Selected wallet owner (defaults to current user "Me")
  const [selectedUserId, setSelectedUserId] = useState<string>(profile.id);
  const effectiveUserId = showChildSwitcher ? selectedUserId : profile.id;

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<KidWallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loans, setLoans] = useState<MiniLoan[]>([]);
  const [bucketsExpanded, setBucketsExpanded] = useState(false);
  const [payingLoanId, setPayingLoanId] = useState<string | null>(null);

  // Record Spend modal (Pay From -> Amount -> Item & Date -> Confirm)
  const [spendOpen, setSpendOpen] = useState(false);
  const [spendBucket, setSpendBucket] =
    useState<WalletSpendBucket>("spendable");
  const [spendAmount, setSpendAmount] = useState("");
  const [spendItem, setSpendItem] = useState("");
  const [spendDate, setSpendDate] = useState(todayLocalDateInput);
  const [savingSpend, setSavingSpend] = useState(false);

  // Add Money modal (Source -> Amount -> Item & Date -> Split -> Confirm)
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [incomeSource, setIncomeSource] =
    useState<WalletIncomeSource>("allowance");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeItem, setIncomeItem] = useState("");
  const [incomeDate, setIncomeDate] = useState(todayLocalDateInput);
  const [savingIncome, setSavingIncome] = useState(false);

  // Allocate Offering modal (Spendable -> Fast Offering | Charity)
  const [allocateOpen, setAllocateOpen] = useState(false);
  const [allocateTarget, setAllocateTarget] =
    useState<WalletOfferingTarget>("fast_offering");
  const [allocateAmount, setAllocateAmount] = useState("");
  const [allocateNote, setAllocateNote] = useState("");
  const [allocateDate, setAllocateDate] = useState(todayLocalDateInput);
  const [savingAllocate, setSavingAllocate] = useState(false);

  // Bank of Mom & Dad Mini-Loan modal (user-typed custom rate, installments, and Days/Weeks/Months)
  const [loanOpen, setLoanOpen] = useState(false);
  const [loanItemName, setLoanItemName] = useState("");
  const [loanAmount, setLoanAmount] = useState("");
  const [loanRateInput, setLoanRateInput] = useState("10");
  const [loanInstallmentsInput, setLoanInstallmentsInput] = useState("4");
  const [loanPeriodInput, setLoanPeriodInput] =
    useState<LoanPeriodType>("weekly");
  const [savingLoan, setSavingLoan] = useState(false);

  // Settings / Rates modal (Tithing + Savings + Investments + Spendable = 100%)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tithingPctDraft, setTithingPctDraft] = useState("10");
  const [savingsPctDraft, setSavingsPctDraft] = useState("30");
  const [investmentsPctDraft, setInvestmentsPctDraft] = useState("10");
  const [spendablePctDraft, setSpendablePctDraft] = useState("50");
  const [loanRateDraft, setLoanRateDraft] = useState("10");
  const [loanPeriodDraft, setLoanPeriodDraft] =
    useState<LoanPeriodType>("weekly");
  const [savingSettings, setSavingSettings] = useState(false);

  // Banking-Grade Transaction Receipt / Statement Detail modal
  const [selectedTxRow, setSelectedTxRow] = useState<ComputedTxRow | null>(null);
  const [editingTx, setEditingTx] = useState(false);
  const [editTxDesc, setEditTxDesc] = useState("");
  const [editTxDate, setEditTxDate] = useState("");
  const [savingTxEdit, setSavingTxEdit] = useState(false);
  const [deletingTx, setDeletingTx] = useState(false);

  const loadWalletData = useCallback(async () => {
    await Promise.resolve();
    if (!activeFamily) {
      setWallet(null);
      setTransactions([]);
      setLoans([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      const existingWallet =
        effectiveUserId === profile.id
          ? await getOrCreatePersonalWallet(
              supabase,
              activeFamily.id,
              effectiveUserId
            )
          : await (async () => {
              const { data: found } = await supabase
                .from("kid_wallets")
                .select("*")
                .eq("household_id", activeFamily.id)
                .eq("child_user_id", effectiveUserId)
                .maybeSingle();
              if (found) return found as KidWallet;
              const insertRes = await supabase
                .from("kid_wallets")
                .insert({
                  household_id: activeFamily.id,
                  child_user_id: effectiveUserId,
                  tithing_pct: 10,
                  charity_pct: 0,
                  savings_pct: 30,
                  investments_pct: 10,
                  spendable_pct: 50,
                })
                .select("*")
                .single();
              let created = insertRes.data;
              if (insertRes.error && isSchemaFallbackError(insertRes.error)) {
                const retry = await supabase
                  .from("kid_wallets")
                  .insert({
                    household_id: activeFamily.id,
                    child_user_id: effectiveUserId,
                  })
                  .select("*")
                  .single();
                created = retry.data;
              }
              return (created as KidWallet | null) ?? null;
            })();

      if (!existingWallet) {
        setWallet(null);
        setTransactions([]);
        setLoans([]);
        return;
      }

      let normalized = normalizeWallet(
        existingWallet,
        moduleSettings.kids_loan_interest_rate ?? 10
      );

      const [txRes, loansRes] = await Promise.all([
        supabase
          .from("wallet_transactions")
          .select("*")
          .eq("wallet_id", normalized.id)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("mini_loans")
          .select("*")
          .eq("wallet_id", normalized.id)
          .in("status", ["pending", "active"])
          .order("created_at", { ascending: false }),
      ]);

      let txList = (txRes.data as WalletTransaction[]) ?? [];

      // Automatically recover & unify any historical personal budget income/expenses for the signed-in user
      if (effectiveUserId === profile.id) {
        const recovery = await autoRecoverLegacyBudgetToWallet(
          supabase,
          profile.id,
          activeFamily.id,
          normalized,
          txList
        );
        normalized = normalizeWallet(
          recovery.wallet,
          moduleSettings.kids_loan_interest_rate ?? 10
        );
        if (recovery.imported) {
          const { data: refreshedTxs } = await supabase
            .from("wallet_transactions")
            .select("*")
            .eq("wallet_id", normalized.id)
            .order("transaction_date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(200);
          txList = (refreshedTxs as WalletTransaction[]) ?? txList;
        }
      }

      setWallet(normalized);
      setTransactions(txList);
      setLoans((loansRes.data as MiniLoan[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, [
    activeFamily,
    effectiveUserId,
    profile.id,
    moduleSettings.kids_loan_interest_rate,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWalletData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWalletData]);

  useEffect(() => {
    if (!autoOpenSheet || autoOpenedRef.current || loading || !wallet) return;
    autoOpenedRef.current = true;
    const timer = window.setTimeout(() => {
      if (autoOpenSheet === "money") {
        setIncomeOpen(true);
      } else if (autoOpenSheet === "spend") {
        setSpendOpen(true);
      } else if (autoOpenSheet === "loan") {
        setLoanOpen(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoOpenSheet, loading, wallet]);

  // Compute banking-grade running balances across transaction rows (handling internal transfers cleanly)
  const statementRows = useMemo<ComputedTxRow[]>(() => {
    if (!wallet) return [];
    let runningCursor = getWalletTotalBalance(wallet);
    return transactions.map((tx) => {
      const deltas = computeRowDeltas(tx, wallet);
      const isTransfer = tx.type === "transfer";
      const isPositive =
        tx.type === "income" || tx.type === "loan_disbursement";
      const amt = roundCents(Number(tx.amount) || 0);
      const signed = isTransfer ? 0 : isPositive ? amt : -amt;
      const after =
        tx.balance_after !== null && tx.balance_after !== undefined
          ? roundCents(Number(tx.balance_after))
          : roundCents(runningCursor);
      const before =
        tx.balance_before !== null && tx.balance_before !== undefined
          ? roundCents(Number(tx.balance_before))
          : roundCents(after - signed);
      runningCursor = before;
      return {
        tx,
        isPositive,
        isTransfer,
        runningBefore: before,
        runningAfter: after,
        deltas,
      };
    });
  }, [transactions, wallet]);

  const activeLoan = useMemo(
    () => loans.find((l) => l.status === "active") ?? null,
    [loans]
  );
  const pendingLoan = useMemo(
    () => loans.find((l) => l.status === "pending") ?? null,
    [loans]
  );

  const liveIncomeSplit = useMemo(() => {
    const parsed = Number(incomeAmount);
    return calculateKidsIncomeSplit(
      parsed,
      wallet?.tithing_pct ?? 10,
      wallet?.savings_pct ?? 30,
      wallet ? getWalletInvestmentsPct(wallet) : 10
    );
  }, [incomeAmount, wallet]);

  const walletInterestRate =
    wallet?.loan_interest_rate ?? moduleSettings.kids_loan_interest_rate ?? 10;
  const walletLoanPeriod: LoanPeriodType =
    wallet?.loan_period_type ?? "weekly";

  const parsedLoanRate = Math.max(
    0,
    Math.min(100, Number(loanRateInput) || 0)
  );
  const parsedLoanInstallments = Math.max(
    1,
    Math.min(365, Math.floor(Number(loanInstallmentsInput) || 1))
  );

  const loanSim = useMemo(() => {
    return calculateMiniLoanSimulation(
      Number(loanAmount),
      parsedLoanRate,
      parsedLoanInstallments,
      loanPeriodInput
    );
  }, [loanAmount, parsedLoanRate, parsedLoanInstallments, loanPeriodInput]);

  const settingsSum = useMemo(() => {
    return roundCents(
      (Number(tithingPctDraft) || 0) +
        (Number(savingsPctDraft) || 0) +
        (Number(investmentsPctDraft) || 0) +
        (Number(spendablePctDraft) || 0)
    );
  }, [
    tithingPctDraft,
    savingsPctDraft,
    investmentsPctDraft,
    spendablePctDraft,
  ]);

  const openSpendSheet = (bucket: WalletSpendBucket = "spendable") => {
    setSpendBucket(bucket);
    setSpendAmount("");
    setSpendItem("");
    setSpendDate(todayLocalDateInput());
    setSpendOpen(true);
  };

  const openIncomeSheet = () => {
    setIncomeSource("allowance");
    setIncomeAmount("");
    setIncomeItem("");
    setIncomeDate(todayLocalDateInput());
    setIncomeOpen(true);
  };

  const openAllocateSheet = (
    target: WalletOfferingTarget = "fast_offering"
  ) => {
    setAllocateTarget(target);
    setAllocateAmount("");
    setAllocateNote("");
    setAllocateDate(todayLocalDateInput());
    setAllocateOpen(true);
  };

  const openLoanSheet = () => {
    setLoanItemName("");
    setLoanAmount("");
    setLoanRateInput(String(walletInterestRate));
    setLoanInstallmentsInput("4");
    setLoanPeriodInput(
      walletLoanPeriod === "biweekly" ? "weekly" : walletLoanPeriod
    );
    setLoanOpen(true);
  };

  const openSettingsSheet = () => {
    if (!wallet) return;
    setTithingPctDraft(String(wallet.tithing_pct));
    setSavingsPctDraft(String(wallet.savings_pct));
    setInvestmentsPctDraft(String(getWalletInvestmentsPct(wallet)));
    setSpendablePctDraft(String(wallet.spendable_pct));
    setLoanRateDraft(String(walletInterestRate));
    setLoanPeriodDraft(
      walletLoanPeriod === "biweekly" ? "weekly" : walletLoanPeriod
    );
    setSettingsOpen(true);
  };

  const openReceiptDetail = (row: ComputedTxRow) => {
    setSelectedTxRow(row);
    setEditingTx(false);
    setEditTxDesc(row.tx.item_description);
    setEditTxDate(row.tx.transaction_date);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet) return;

    const tPct = roundCents(Number(tithingPctDraft) || 0);
    const sPct = roundCents(Number(savingsPctDraft) || 0);
    const invPct = roundCents(Number(investmentsPctDraft) || 0);
    const spPct = roundCents(Number(spendablePctDraft) || 0);
    const rate = roundCents(
      Math.max(0, Math.min(100, Number(loanRateDraft) || 0))
    );

    if (
      tPct < 0 ||
      sPct < 0 ||
      invPct < 0 ||
      spPct < 0 ||
      Math.abs(roundCents(tPct + sPct + invPct + spPct) - 100) > 0.01
    ) {
      showToast(kw.settingsSumMustEqual100, "error");
      return;
    }

    setSavingSettings(true);
    try {
      const supabase = createClient();
      let { error } = await supabase
        .from("kid_wallets")
        .update({
          tithing_pct: tPct,
          charity_pct: 0,
          savings_pct: sPct,
          investments_pct: invPct,
          spendable_pct: spPct,
          loan_interest_rate: rate,
          loan_period_type: loanPeriodDraft,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (error && isSchemaFallbackError(error)) {
        const safePeriod =
          loanPeriodDraft === "daily" ? "weekly" : loanPeriodDraft;
        const retry = await supabase
          .from("kid_wallets")
          .update({
            tithing_pct: tPct,
            charity_pct: invPct,
            savings_pct: sPct,
            spendable_pct: spPct,
            loan_interest_rate: rate,
            loan_period_type: safePeriod,
            updated_at: new Date().toISOString(),
          })
          .eq("id", wallet.id);
        error = retry.error;
      }

      if (error) throw error;

      if (effectiveUserId === profile.id) {
        await syncWalletSettingsToBudget(supabase, profile.id, tPct, invPct, sPct);
      }

      setSettingsOpen(false);
      showToast(kw.settingsSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeFamily) return;
    const parsed = roundCents(Number(spendAmount));
    const description = spendItem.trim();
    if (!Number.isFinite(parsed) || parsed <= 0 || !description) return;

    const currentBucketBal = getSubAccountBalance(wallet, spendBucket);
    if (parsed > currentBucketBal) {
      showToast(kw.insufficientBucketToast, "error");
      return;
    }

    const totalBefore = getWalletTotalBalance(wallet);
    const totalAfter = roundCents(totalBefore - parsed);
    const txDate = spendDate || todayLocalDateInput();

    setSavingSpend(true);
    try {
      const supabase = createClient();

      const nextTithing =
        spendBucket === "tithing"
          ? roundCents(wallet.tithing_balance - parsed)
          : wallet.tithing_balance;
      const nextFastOffering =
        spendBucket === "fast_offering"
          ? roundCents((wallet.fast_offering_balance ?? 0) - parsed)
          : (wallet.fast_offering_balance ?? 0);
      const nextCharity =
        spendBucket === "charity"
          ? roundCents(wallet.charity_balance - parsed)
          : wallet.charity_balance;
      const nextSavings =
        spendBucket === "savings"
          ? roundCents(wallet.savings_balance - parsed)
          : wallet.savings_balance;
      const nextInvestments =
        spendBucket === "investments"
          ? roundCents((wallet.investments_balance ?? 0) - parsed)
          : (wallet.investments_balance ?? 0);
      const nextSpendable =
        spendBucket === "spendable"
          ? roundCents(wallet.spendable_balance - parsed)
          : wallet.spendable_balance;

      let { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          tithing_balance: nextTithing,
          fast_offering_balance: nextFastOffering,
          charity_balance: nextCharity,
          savings_balance: nextSavings,
          investments_balance: nextInvestments,
          spendable_balance: nextSpendable,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError && isSchemaFallbackError(walletError)) {
        const retry = await supabase
          .from("kid_wallets")
          .update({
            tithing_balance: nextTithing,
            charity_balance: roundCents(
              nextCharity + nextFastOffering + nextInvestments
            ),
            savings_balance: nextSavings,
            spendable_balance: nextSpendable,
            updated_at: new Date().toISOString(),
          })
          .eq("id", wallet.id);
        walletError = retry.error;
      }

      if (walletError) throw walletError;

      // Mirror to personal_bucket_transactions for own wallet so Budget tab stays unified
      const sourceBucketTxId =
        effectiveUserId === profile.id
          ? await syncWalletSpendToBudget(supabase, profile.id, {
              walletBucket: spendBucket,
              title: description,
              amount: parsed,
              transactionDate: txDate,
            })
          : null;

      const ok = await safeInsertWalletTx(supabase, {
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        type: "spend",
        bucket: spendBucket,
        amount: parsed,
        source_or_bucket: spendBucket,
        item_description: description,
        transaction_date: txDate,
        tithing_delta: spendBucket === "tithing" ? -parsed : 0,
        fast_offering_delta: spendBucket === "fast_offering" ? -parsed : 0,
        charity_delta: spendBucket === "charity" ? -parsed : 0,
        savings_delta: spendBucket === "savings" ? -parsed : 0,
        investments_delta: spendBucket === "investments" ? -parsed : 0,
        spendable_delta: spendBucket === "spendable" ? -parsed : 0,
        balance_before: totalBefore,
        balance_after: totalAfter,
        source_bucket_tx_id: sourceBucketTxId,
      });

      if (!ok) throw new Error(t.errors.generic);

      setSpendOpen(false);
      showToast(kw.spendSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingSpend(false);
    }
  };

  const handleConfirmAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeFamily) return;
    const parsed = roundCents(Number(allocateAmount));
    if (!Number.isFinite(parsed) || parsed <= 0) return;

    if (parsed > wallet.spendable_balance) {
      showToast(kw.insufficientBucketToast, "error");
      return;
    }

    const totalBefore = getWalletTotalBalance(wallet);
    const txDate = allocateDate || todayLocalDateInput();
    const note =
      allocateNote.trim() || kw.offeringTargetOptions[allocateTarget];

    setSavingAllocate(true);
    try {
      const supabase = createClient();

      const nextSpendable = roundCents(wallet.spendable_balance - parsed);
      const nextFastOffering =
        allocateTarget === "fast_offering"
          ? roundCents((wallet.fast_offering_balance ?? 0) + parsed)
          : (wallet.fast_offering_balance ?? 0);
      const nextCharity =
        allocateTarget === "charity"
          ? roundCents(wallet.charity_balance + parsed)
          : wallet.charity_balance;

      let { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          spendable_balance: nextSpendable,
          fast_offering_balance: nextFastOffering,
          charity_balance: nextCharity,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError && isSchemaFallbackError(walletError)) {
        const retry = await supabase
          .from("kid_wallets")
          .update({
            spendable_balance: nextSpendable,
            charity_balance: roundCents(nextCharity + nextFastOffering),
            updated_at: new Date().toISOString(),
          })
          .eq("id", wallet.id);
        walletError = retry.error;
      }

      if (walletError) throw walletError;

      const ok = await safeInsertWalletTx(supabase, {
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        type: "transfer",
        bucket: allocateTarget,
        amount: parsed,
        source_or_bucket: allocateTarget,
        item_description: note,
        transaction_date: txDate,
        tithing_delta: 0,
        fast_offering_delta: allocateTarget === "fast_offering" ? parsed : 0,
        charity_delta: allocateTarget === "charity" ? parsed : 0,
        savings_delta: 0,
        investments_delta: 0,
        spendable_delta: -parsed,
        balance_before: totalBefore,
        balance_after: totalBefore,
      });

      if (!ok) throw new Error(t.errors.generic);

      setAllocateOpen(false);
      showToast(kw.allocateSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingAllocate(false);
    }
  };

  const handleConfirmIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeFamily) return;
    const parsed = roundCents(Number(incomeAmount));
    const description = incomeItem.trim();
    if (!Number.isFinite(parsed) || parsed <= 0 || !description) return;

    const invPct = getWalletInvestmentsPct(wallet);
    const split = calculateKidsIncomeSplit(
      parsed,
      wallet.tithing_pct,
      wallet.savings_pct,
      invPct
    );
    const totalBefore = getWalletTotalBalance(wallet);
    const totalAfter = roundCents(totalBefore + parsed);
    const txDate = incomeDate || todayLocalDateInput();

    setSavingIncome(true);
    try {
      const supabase = createClient();

      const nextTithing = roundCents(wallet.tithing_balance + split.tithing);
      const nextSavings = roundCents(wallet.savings_balance + split.savings);
      const nextInvestments = roundCents(
        (wallet.investments_balance ?? 0) + split.investments
      );
      const nextSpendable = roundCents(
        wallet.spendable_balance + split.spendable
      );

      let { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          tithing_balance: nextTithing,
          savings_balance: nextSavings,
          investments_balance: nextInvestments,
          spendable_balance: nextSpendable,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError && isSchemaFallbackError(walletError)) {
        const retry = await supabase
          .from("kid_wallets")
          .update({
            tithing_balance: nextTithing,
            charity_balance: roundCents(
              wallet.charity_balance + split.investments
            ),
            savings_balance: nextSavings,
            spendable_balance: nextSpendable,
            updated_at: new Date().toISOString(),
          })
          .eq("id", wallet.id);
        walletError = retry.error;
      }

      if (walletError) throw walletError;

      // Mirror to personal_income_entries for own wallet so Budget tab stays unified
      const sourceIncomeId =
        effectiveUserId === profile.id
          ? await syncWalletIncomeToBudget(supabase, profile.id, {
              source: description,
              amount: parsed,
              tithingPct: wallet.tithing_pct,
              investmentsPct: invPct,
              savingsPct: wallet.savings_pct,
              tithingAmount: split.tithing,
              investmentsAmount: split.investments,
              savingsAmount: split.savings,
              spendableAmount: split.spendable,
              entryDate: txDate,
            })
          : null;

      const ok = await safeInsertWalletTx(supabase, {
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        type: "income",
        bucket: "auto_split",
        amount: parsed,
        source_or_bucket: incomeSource,
        item_description: description,
        transaction_date: txDate,
        tithing_delta: split.tithing,
        fast_offering_delta: 0,
        charity_delta: 0,
        savings_delta: split.savings,
        investments_delta: split.investments,
        spendable_delta: split.spendable,
        balance_before: totalBefore,
        balance_after: totalAfter,
        source_income_id: sourceIncomeId,
      });

      if (!ok) throw new Error(t.errors.generic);

      setIncomeOpen(false);
      showToast(kw.incomeSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingIncome(false);
    }
  };

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeFamily) return;
    const item = loanItemName.trim();
    const principal = roundCents(Number(loanAmount));
    if (!item || !Number.isFinite(principal) || principal <= 0) return;

    const sim = calculateMiniLoanSimulation(
      principal,
      parsedLoanRate,
      parsedLoanInstallments,
      loanPeriodInput
    );

    setSavingLoan(true);
    try {
      const supabase = createClient();
      const baseLoanPayload = {
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        item_name: item,
        principal_amount: sim.principal,
        interest_rate: sim.interestRatePct,
        total_installments: sim.totalInstallments,
        installment_amount: sim.installmentPayment,
        total_repayment: sim.totalRepayment,
        remaining_installments: sim.totalInstallments,
        status: "pending" as const,
      };

      let { error } = await supabase.from("mini_loans").insert({
        ...baseLoanPayload,
        period_type: sim.periodType,
      });

      if (error && isSchemaFallbackError(error)) {
        const retry = await supabase.from("mini_loans").insert(baseLoanPayload);
        error = retry.error;
      }

      if (error) throw error;

      setLoanOpen(false);
      showToast(kw.loanRequestedToast, "success");
      await loadWalletData();
    } catch (err) {
      const parsed = extractSupabaseError(err, t.errors.generic);
      console.error("[Wallet] Submit loan error:", parsed, err);
      showToast(parsed.message, "error");
    } finally {
      setSavingLoan(false);
    }
  };

  const handlePayInstallment = async (loan: MiniLoan) => {
    if (!wallet || !activeFamily) return;
    const installment = roundCents(Number(loan.installment_amount));
    if (installment > wallet.spendable_balance) {
      showToast(kw.insufficientBucketToast, "error");
      return;
    }

    const totalBefore = getWalletTotalBalance(wallet);
    const totalAfter = roundCents(totalBefore - installment);

    setPayingLoanId(loan.id);
    try {
      const supabase = createClient();
      const nextRemaining = Math.max(0, loan.remaining_installments - 1);
      const nextStatus = nextRemaining === 0 ? "paid" : "active";
      const nextDue =
        nextRemaining === 0
          ? null
          : addLoanPeriodToDate(
              loan.next_due_date || todayLocalDateInput(),
              loan.period_type ?? walletLoanPeriod
            );

      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          spendable_balance: roundCents(
            wallet.spendable_balance - installment
          ),
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError) throw walletError;

      const ok = await safeInsertWalletTx(supabase, {
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        type: "loan_payment",
        bucket: "spendable",
        amount: installment,
        source_or_bucket: "spendable",
        item_description: `${kw.loanSheetTitle}: ${loan.item_name}`,
        transaction_date: todayLocalDateInput(),
        tithing_delta: 0,
        fast_offering_delta: 0,
        charity_delta: 0,
        savings_delta: 0,
        investments_delta: 0,
        spendable_delta: -installment,
        balance_before: totalBefore,
        balance_after: totalAfter,
      });

      if (!ok) throw new Error(t.errors.generic);

      const { error: loanError } = await supabase
        .from("mini_loans")
        .update({
          remaining_installments: nextRemaining,
          status: nextStatus,
          next_due_date: nextDue,
        })
        .eq("id", loan.id);

      if (loanError) throw loanError;

      showToast(kw.loanPaymentToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setPayingLoanId(null);
    }
  };

  const handleSaveTxEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxRow || !editTxDesc.trim()) return;
    const nextDesc = editTxDesc.trim();
    const nextDate = editTxDate || selectedTxRow.tx.transaction_date;
    setSavingTxEdit(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("wallet_transactions")
        .update({
          item_description: nextDesc,
          transaction_date: nextDate,
        })
        .eq("id", selectedTxRow.tx.id);
      if (error) throw error;

      if (effectiveUserId === profile.id) {
        await syncWalletTxEditToBudget(
          supabase,
          profile.id,
          selectedTxRow.tx,
          nextDesc,
          nextDate
        );
      }

      setSelectedTxRow(null);
      setEditingTx(false);
      showToast(kw.receiptUpdatedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingTxEdit(false);
    }
  };

  const handleDeleteTx = async (row: ComputedTxRow) => {
    if (!wallet) return;
    const ok = await confirm({
      title: t.common.delete,
      message: kw.receiptDeleteConfirm,
      destructive: true,
    });
    if (!ok) return;

    setDeletingTx(true);
    try {
      const supabase = createClient();

      const { error: deleteError } = await supabase
        .from("wallet_transactions")
        .delete()
        .eq("id", row.tx.id);

      if (deleteError) throw deleteError;

      if (effectiveUserId === profile.id) {
        await syncWalletTxDeleteFromBudget(supabase, profile.id, row.tx);
      }

      await recomputeWalletBalancesFromLedger(supabase, wallet);

      setSelectedTxRow(null);
      showToast(kw.receiptDeletedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setDeletingTx(false);
    }
  };

  const getTxBadgeLabel = (tx: WalletTransaction): string => {
    if (tx.type === "transfer") return kw.txBadges.offeringAllocated;
    if (tx.type === "loan_disbursement") return kw.txBadges.loanFunded;
    if (tx.type === "loan_payment") return kw.txBadges.loanPayment;
    if (tx.type === "spend") {
      if (tx.bucket === "tithing") return kw.txBadges.tithingPaid;
      if (tx.bucket === "fast_offering") return kw.txBadges.fastOfferingPaid;
      if (tx.bucket === "charity") return kw.txBadges.charityPaid;
      if (tx.bucket === "savings") return kw.txBadges.savingsPaid;
      if (tx.bucket === "investments") return kw.txBadges.investmentsPaid;
      return kw.txBadges.spend;
    }
    if (tx.source_or_bucket === "allowance") return kw.txBadges.allowance;
    if (tx.source_or_bucket === "chores") return kw.txBadges.chores;
    if (tx.source_or_bucket === "gift") return kw.txBadges.gift;
    return kw.txBadges.other;
  };

  const selectedMember = members.find((m) => m.user_id === effectiveUserId);
  const ownerName = extractMemberFirstName(
    selectedMember?.profile?.full_name ??
      (effectiveUserId === profile.id ? profile.full_name : null),
    selectedMember?.profile?.email ??
      (effectiveUserId === profile.id ? profile.email : null),
    activeFamily?.name,
    "",
    householdSurnames
  );

  const walletHeading = ownerName
    ? kw.walletPossessive(ownerName)
    : kw.myWalletFallback;

  const sortedSwitcherMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      if (a.user_id === profile.id) return -1;
      if (b.user_id === profile.id) return 1;
      return 0;
    });
  }, [members, profile.id]);

  const todayStr = todayLocalDateInput();
  const formatDatePill = (dateStr: string) => {
    if (!dateStr || dateStr === todayStr) return kw.todayPill;
    return formatDate(dateStr, { month: "short", day: "numeric" });
  };

  if (loading) {
    return <SkeletonCards count={2} />;
  }

  if (!activeFamily || !wallet) {
    return null;
  }

  const totalWalletBalance = getWalletTotalBalance(wallet);
  const canUseLoans = Boolean(moduleSettings.kids_wallet_enabled);
  const investmentsPct = getWalletInvestmentsPct(wallet);
  const fastOfferingBalance = Number(wallet.fast_offering_balance) || 0;
  const investmentsBalance = Number(wallet.investments_balance) || 0;
  const givingCombinedTotal = roundCents(
    wallet.tithing_balance + fastOfferingBalance + wallet.charity_balance
  );

  const otherBuckets = [
    {
      key: "savings" as const,
      label: kw.buckets.savings,
      pct: wallet.savings_pct,
      balance: wallet.savings_balance,
      icon: PiggyBank,
      tint: "bg-[#EAF2ED] text-[#2C4C3B]",
      spendTarget: "savings" as WalletSpendBucket,
    },
    {
      key: "investments" as const,
      label: kw.buckets.investments,
      pct: investmentsPct,
      balance: investmentsBalance,
      icon: TrendingUp,
      tint: "bg-[#EBF2F8] text-[#3B6998]",
      spendTarget: "investments" as WalletSpendBucket,
    },
    {
      key: "spendable" as const,
      label: kw.buckets.spendable,
      pct: wallet.spendable_pct,
      balance: wallet.spendable_balance,
      icon: Wallet,
      tint: "bg-[#FBF0EC] text-[#C45D3E]",
      spendTarget: "spendable" as WalletSpendBucket,
    },
  ];

  const activeLoanDueDay = activeLoan?.next_due_date
    ? formatDate(activeLoan.next_due_date, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : kw.todayPill;

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Parent/Admin Horizontal Member Switcher (Me, Jennifer, Emilia, James...) */}
      {showChildSwitcher && (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          {sortedSwitcherMembers.map((m) => {
            const isSelf = m.user_id === profile.id;
            const active = effectiveUserId === m.user_id;
            const firstName = extractMemberFirstName(
              m.profile?.full_name,
              m.profile?.email,
              activeFamily.name,
              t.common.unknownMember,
              householdSurnames
            );

            return (
              <button
                key={m.user_id}
                type="button"
                onClick={() => {
                  setSelectedUserId(m.user_id);
                  setBucketsExpanded(false);
                }}
                className={`shrink-0 rounded-full px-4 py-1.5 text-[14px] font-medium whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "bg-[#2C4C3B] text-white shadow-2xs"
                    : "bg-[#E7E4DD] text-[#1A1816] hover:bg-[#DDD9D0]"
                }`}
              >
                {isSelf ? kw.mePill : firstName}
              </button>
            );
          })}
        </div>
      )}

      {/* Wallet Heading + Minimal Settings Gear */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <h2 className="truncate font-display text-[22px] leading-tight font-bold tracking-tight text-[#1A1816] sm:text-2xl">
          {walletHeading}
        </h2>
        <button
          type="button"
          id="wallet-settings-rates-btn"
          onClick={openSettingsSheet}
          aria-label={kw.settingsBtn}
          title={kw.settingsBtn}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#1A1816] transition hover:bg-black/[0.05] cursor-pointer"
        >
          <Settings className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </button>
      </div>

      {/* Primary Action Pill Row (+ Money | − Spend | Loan) — icon-free, single-row, zero truncation */}
      <div
        className={`grid gap-2.5 ${
          canUseLoans ? "grid-cols-3" : "grid-cols-2"
        }`}
      >
        <button
          type="button"
          id="kids-wallet-add-money-btn"
          onClick={openIncomeSheet}
          className="flex items-center justify-center rounded-full bg-[#E7E4DD] px-3 py-2.5 text-[15px] font-medium whitespace-nowrap text-[#1A1816] transition hover:bg-[#DDD9D0] active:scale-[0.985] cursor-pointer"
        >
          {kw.addMoneyBtn}
        </button>
        <button
          type="button"
          id="kids-wallet-spend-btn"
          onClick={() => openSpendSheet("spendable")}
          className="flex items-center justify-center rounded-full bg-[#E7E4DD] px-3 py-2.5 text-[15px] font-medium whitespace-nowrap text-[#1A1816] transition hover:bg-[#DDD9D0] active:scale-[0.985] cursor-pointer"
        >
          {kw.spendBtn}
        </button>
        {canUseLoans && (
          <button
            type="button"
            id="kids-wallet-request-loan-btn"
            onClick={openLoanSheet}
            className="flex items-center justify-center rounded-full bg-[#E7E4DD] px-3 py-2.5 text-[15px] font-medium whitespace-nowrap text-[#1A1816] transition hover:bg-[#DDD9D0] active:scale-[0.985] cursor-pointer"
          >
            {kw.requestLoanBtn}
          </button>
        )}
      </div>

      {/* Deep Forest Green Expandable Total Wallet Balance Hero Card */}
      <section className="overflow-hidden rounded-[20px] bg-[#2D4D3C] text-white shadow-[0_8px_24px_-8px_rgba(24,48,35,0.42)]">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setBucketsExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setBucketsExpanded((prev) => !prev);
            }
          }}
          aria-expanded={bucketsExpanded}
          className="w-full text-center transition hover:bg-white/[0.02] cursor-pointer"
        >
          <div className="px-5 pt-5 pb-4">
            <p className="text-[15px] font-medium text-white/90">
              {kw.totalWalletBalanceLabel}
            </p>
            <p
              className={`mt-1.5 font-display text-[42px] leading-none font-bold tracking-tight tabular-nums sm:text-[46px] ${
                totalWalletBalance < 0 ? "text-[#F8C6BE]" : "text-[#F5EBD6]"
              }`}
            >
              {formatCurrency(totalWalletBalance)}
            </p>
            <p className="mt-2 text-[15px] font-medium tabular-nums text-[#E8DEC8]">
              {kw.spendableSubtitle(formatCurrency(wallet.spendable_balance))}
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 bg-[#223B2D] px-4 py-2.5 text-[13px] font-medium text-white/85">
            <span>
              {bucketsExpanded ? kw.hideBuckets : kw.tapToViewBuckets}
            </span>
            {bucketsExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </div>
        </div>

        {/* Smooth Inline Expandable 4-Bucket Breakdown: Giving & Offerings (3 sub-accounts) + Savings + Investments + Spendable */}
        {bucketsExpanded && (
          <div className="animate-fade-in space-y-2 border-t border-white/10 bg-[#FAF8F5] p-3 text-[#1A1816]">
            {/* 1. Giving & Offerings Card (Combined Tithing + Fast Offering + Charity + Allocate Offering button) */}
            <div className="rounded-xl border border-black/[0.06] bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FAF4E6] text-[#9E7022]">
                    <HandHeart className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-bold text-[#524D47]">
                      {kw.buckets.giving}
                    </p>
                    <p className="font-display text-lg leading-tight font-bold tracking-tight tabular-nums text-[#1A1816]">
                      {formatCurrency(givingCombinedTotal)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="wallet-allocate-offering-btn"
                  onClick={() => openAllocateSheet("fast_offering")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FAF4E6] px-2.5 py-1.5 text-[11px] font-semibold text-[#855F1C] ring-1 ring-[#D99B26]/30 transition hover:bg-[#F3E7CB] cursor-pointer"
                >
                  <ArrowRightLeft className="h-3 w-3" />
                  <span>{kw.allocateOfferingBtn}</span>
                </button>
              </div>

              {/* 3 Giving Sub-Account Rows (tap any to record spend from that exact sub-account) */}
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      key: "tithing" as WalletSpendBucket,
                      label: kw.buckets.tithing,
                      badge: `${wallet.tithing_pct}%`,
                      balance: wallet.tithing_balance,
                    },
                    {
                      key: "fast_offering" as WalletSpendBucket,
                      label: kw.buckets.fast_offering,
                      badge: "0%",
                      balance: fastOfferingBalance,
                    },
                    {
                      key: "charity" as WalletSpendBucket,
                      label: kw.buckets.charity,
                      badge: "0%",
                      balance: wallet.charity_balance,
                    },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => openSpendSheet(sub.key)}
                    className="flex flex-col justify-between rounded-lg border border-black/[0.05] bg-[#FAF8F5] px-2 py-1.5 text-left transition hover:border-[#2C4C3B]/35 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-semibold text-[#6B655E]">
                        {sub.label}
                      </span>
                      <span className="shrink-0 text-[9.5px] font-bold tabular-nums text-[#8A837A]">
                        {sub.badge}
                      </span>
                    </div>
                    <span className="mt-0.5 font-display text-xs font-bold tabular-nums text-[#1A1816]">
                      {formatCurrency(sub.balance)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* 2, 3, 4: Savings, Investments, Spendable */}
            <div className="grid grid-cols-3 gap-2">
              {otherBuckets.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => openSpendSheet(card.spendTarget)}
                    className="flex flex-col justify-between rounded-xl border border-black/[0.06] bg-white p-2.5 text-left transition hover:border-[#2C4C3B]/35 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-lg ${card.tint}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="rounded-full bg-[#F3EFE8] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#524D47]">
                        {card.pct}%
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-[11px] font-bold text-[#524D47]">
                      {card.label}
                    </p>
                    <p className="mt-0.5 font-display text-sm font-bold tracking-tight tabular-nums text-[#1A1816] sm:text-base">
                      {formatCurrency(card.balance)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Loan Installment Warning Badge */}
        {canUseLoans && activeLoan && (
          <div className="flex items-center justify-between gap-2 border-t border-[#F0CFC4] bg-[#FBF0EC] px-3.5 py-2.5 text-[11.5px] font-semibold text-[#923D23]">
            <span className="flex min-w-0 items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#B33A3A]" />
              <span className="truncate">
                {kw.activeLoanDueBadge(
                  formatCurrency(Number(activeLoan.installment_amount)),
                  activeLoanDueDay,
                  activeLoan.remaining_installments,
                  activeLoan.total_installments
                )}
              </span>
            </span>
            <button
              type="button"
              disabled={payingLoanId === activeLoan.id}
              onClick={() => void handlePayInstallment(activeLoan)}
              className="shrink-0 rounded-lg bg-[#2C4C3B] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#213B2D] cursor-pointer disabled:opacity-50"
            >
              {payingLoanId === activeLoan.id ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                kw.payInstallmentBtn
              )}
            </button>
          </div>
        )}

        {/* Pending Loan Notice */}
        {canUseLoans && !activeLoan && pendingLoan && (
          <div className="flex items-center gap-1.5 border-t border-[#EAD9B0] bg-[#FAF4E6] px-3.5 py-2.5 text-[11.5px] font-semibold text-[#855F1C]">
            <Landmark className="h-3.5 w-3.5 shrink-0 text-[#B27E22]" />
            <span className="truncate">
              {kw.pendingLoanBadge(
                pendingLoan.item_name,
                formatCurrency(Number(pendingLoan.principal_amount))
              )}
            </span>
          </div>
        )}
      </section>

      {/* Clean Banking-Grade Recent Activity Card */}
      <section className="rounded-[20px] border border-black/[0.06] bg-white px-4 py-3.5 shadow-[0_2px_14px_-4px_rgba(26,24,22,0.06)]">
        <div className="pb-1.5">
          <h3 className="font-display text-[17px] font-bold tracking-tight text-[#1A1816]">
            {kw.recentActivityTitle}
          </h3>
        </div>

        {statementRows.length === 0 ? (
          <p className="mt-1 rounded-xl bg-[#FAF8F5] px-3 py-3 text-xs text-[#78726A]">
            {kw.noTransactionsYet}
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.07]">
            {statementRows.map((row) => {
              const { tx, isPositive, isTransfer, runningAfter } = row;
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => openReceiptDetail(row)}
                    className="-mx-1.5 flex w-[calc(100%+12px)] items-center justify-between gap-3 rounded-xl px-1.5 py-3 text-left transition hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium text-[#1A1816]">
                        {tx.item_description}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-[#6B655E]">
                        {formatDate(tx.transaction_date, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                        {" · "}
                        {getTxBadgeLabel(tx)}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`text-[15px] font-semibold tabular-nums ${
                          isTransfer
                            ? "text-[#855F1C]"
                            : isPositive
                              ? "text-[#2C6B47]"
                              : "text-[#B33A3A]"
                        }`}
                      >
                        {isTransfer ? "⇄ " : isPositive ? "+" : "−"}
                        {formatCurrency(Number(tx.amount))}
                      </p>
                      <p className="mt-0.5 text-[12.5px] tabular-nums text-[#4A4640]">
                        {kw.runningBalancePrefix}: {formatCurrency(runningAfter)}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Full-Screen Modal 1: Add Money (Zero-Scroll Locked on Mobile) */}
      <Modal
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        title={kw.incomeSheetTitle}
        compactLockScroll
      >
        <form
          onSubmit={handleConfirmIncome}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* 1. Source */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {kw.incomeSourceLabel}
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#EFECE6] p-1">
              {INCOME_SOURCES.map((source) => {
                const selected = incomeSource === source;
                return (
                  <button
                    key={source}
                    type="button"
                    onClick={() => setIncomeSource(source)}
                    className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? "bg-white text-[#2C4C3B] shadow-xs"
                        : "text-[#6B655E]"
                    }`}
                  >
                    {kw.incomeSourceOptions[source]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Amount */}
          <div className="min-w-0">
            <label
              htmlFor="kids-income-amount"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.amountLabel}
            </label>
            <input
              id="kids-income-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={incomeAmount}
              onChange={(e) => setIncomeAmount(e.target.value)}
              placeholder="0.00"
              className="input-base font-display text-lg font-bold tabular-nums"
            />
          </div>

          {/* 3. Item Description + Date */}
          <div className="min-w-0">
            <label
              htmlFor="kids-income-item"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.itemAndDateLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="kids-income-item"
                type="text"
                required
                value={incomeItem}
                onChange={(e) => setIncomeItem(e.target.value)}
                placeholder={kw.incomeItemPlaceholder}
                className="input-base flex-1"
              />
              <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-black/[0.12] bg-white px-2.5 py-2.5 text-xs font-semibold text-[#1A1816] hover:bg-[#F3EFE8]">
                <Calendar className="h-3.5 w-3.5 text-[#2C4C3B]" />
                <span>{formatDatePill(incomeDate)}</span>
                <input
                  type="date"
                  value={incomeDate}
                  onChange={(e) =>
                    setIncomeDate(e.target.value || todayLocalDateInput())
                  }
                  aria-label="Income date"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          {/* 4. Live Auto 4-Bucket Split Preview (Tithing, Savings, Investments, Spendable) */}
          <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-3 py-2 text-center">
            <p className="text-[10px] font-bold tracking-[0.06em] text-[#1F3A2C] uppercase">
              {kw.liveSplitLabel}
            </p>
            <p className="mt-1 text-xs font-semibold tabular-nums text-[#1A1816]">
              +{formatCurrency(liveIncomeSplit.tithing)}{" "}
              {kw.shortBuckets.tithe} · +
              {formatCurrency(liveIncomeSplit.savings)}{" "}
              {kw.shortBuckets.save} · +
              {formatCurrency(liveIncomeSplit.investments)}{" "}
              {kw.shortBuckets.invest} · +
              {formatCurrency(liveIncomeSplit.spendable)}{" "}
              {kw.shortBuckets.spend}
            </p>
          </div>

          <button
            type="submit"
            disabled={savingIncome}
            className="btn-primary w-full py-3"
          >
            {savingIncome ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.saving}</span>
              </>
            ) : (
              <span>{kw.confirmIncomeBtn}</span>
            )}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Modal 2: Record Spend (6 Exact Sub-Accounts, Zero-Scroll Locked) */}
      <Modal
        open={spendOpen}
        onClose={() => setSpendOpen(false)}
        title={kw.spendSheetTitle}
        compactLockScroll
      >
        <form
          onSubmit={handleConfirmSpend}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* 1. Pay From Sub-Account (6 exact sub-accounts in a compact 3x2 grid) */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {kw.spendFromLabel}
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EFECE6] p-1">
              {SPEND_BUCKETS.map((bucket) => {
                const selected = spendBucket === bucket;
                const bal = getSubAccountBalance(wallet, bucket);
                return (
                  <button
                    key={bucket}
                    type="button"
                    onClick={() => setSpendBucket(bucket)}
                    className={`flex flex-col items-center rounded-lg px-1.5 py-1.5 text-center transition cursor-pointer ${
                      selected
                        ? "bg-white text-[#2C4C3B] shadow-xs"
                        : "text-[#6B655E]"
                    }`}
                  >
                    <span className="w-full truncate text-[11px] font-semibold">
                      {kw.spendBucketOptions[bucket]}
                    </span>
                    <span className="text-[10px] font-bold tabular-nums opacity-85">
                      {formatCurrency(bal)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Amount */}
          <div className="min-w-0">
            <label
              htmlFor="kids-spend-amount"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.amountLabel}
            </label>
            <input
              id="kids-spend-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={spendAmount}
              onChange={(e) => setSpendAmount(e.target.value)}
              placeholder="0.00"
              className="input-base font-display text-lg font-bold tabular-nums"
            />
          </div>

          {/* 3. Item Description + Date */}
          <div className="min-w-0">
            <label
              htmlFor="kids-spend-item"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.itemAndDateLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="kids-spend-item"
                type="text"
                required
                value={spendItem}
                onChange={(e) => setSpendItem(e.target.value)}
                placeholder={kw.spendItemPlaceholder}
                className="input-base flex-1"
              />
              <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-black/[0.12] bg-white px-2.5 py-2.5 text-xs font-semibold text-[#1A1816] hover:bg-[#F3EFE8]">
                <Calendar className="h-3.5 w-3.5 text-[#2C4C3B]" />
                <span>{formatDatePill(spendDate)}</span>
                <input
                  type="date"
                  value={spendDate}
                  onChange={(e) =>
                    setSpendDate(e.target.value || todayLocalDateInput())
                  }
                  aria-label="Spend date"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSpend}
            className="btn-primary w-full py-3"
          >
            {savingSpend ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.saving}</span>
              </>
            ) : (
              <span>{kw.confirmSpendBtn}</span>
            )}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Modal 2b: Allocate Voluntary Offering (Spendable -> Fast Offering | Charity) */}
      <Modal
        open={allocateOpen}
        onClose={() => setAllocateOpen(false)}
        title={kw.allocateOfferingTitle}
        compactLockScroll
      >
        <form
          onSubmit={handleConfirmAllocate}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* 1. Destination Offering Sub-Account */}
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#524D47]">
                {kw.allocateTargetLabel}
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-[#2C4C3B]">
                {kw.spendableSubtitle(formatCurrency(wallet.spendable_balance))}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFECE6] p-1">
              {OFFERING_TARGETS.map((target) => {
                const selected = allocateTarget === target;
                const bal =
                  target === "fast_offering"
                    ? fastOfferingBalance
                    : wallet.charity_balance;
                return (
                  <button
                    key={target}
                    type="button"
                    onClick={() => setAllocateTarget(target)}
                    className={`flex flex-col items-center rounded-lg px-2 py-2 text-center transition cursor-pointer ${
                      selected
                        ? "bg-white text-[#2C4C3B] shadow-xs"
                        : "text-[#6B655E]"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {kw.offeringTargetOptions[target]}
                    </span>
                    <span className="text-[10px] font-bold tabular-nums opacity-85">
                      {formatCurrency(bal)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Amount */}
          <div className="min-w-0">
            <label
              htmlFor="wallet-allocate-amount"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.amountLabel}
            </label>
            <input
              id="wallet-allocate-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={allocateAmount}
              onChange={(e) => setAllocateAmount(e.target.value)}
              placeholder="0.00"
              className="input-base font-display text-lg font-bold tabular-nums"
            />
          </div>

          {/* 3. Note + Date */}
          <div className="min-w-0">
            <label
              htmlFor="wallet-allocate-note"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.itemAndDateLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="wallet-allocate-note"
                type="text"
                value={allocateNote}
                onChange={(e) => setAllocateNote(e.target.value)}
                placeholder={kw.allocateNotePlaceholder}
                className="input-base flex-1"
              />
              <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-black/[0.12] bg-white px-2.5 py-2.5 text-xs font-semibold text-[#1A1816] hover:bg-[#F3EFE8]">
                <Calendar className="h-3.5 w-3.5 text-[#2C4C3B]" />
                <span>{formatDatePill(allocateDate)}</span>
                <input
                  type="date"
                  value={allocateDate}
                  onChange={(e) =>
                    setAllocateDate(e.target.value || todayLocalDateInput())
                  }
                  aria-label="Allocation date"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingAllocate}
            className="btn-primary w-full py-3"
          >
            {savingAllocate ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.saving}</span>
              </>
            ) : (
              <span>{kw.allocateConfirmBtn}</span>
            )}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Modal 3: Bank of Mom & Dad Mini-Loan & Reality Check */}
      <Modal
        open={loanOpen}
        onClose={() => setLoanOpen(false)}
        title={kw.loanSheetTitle}
      >
        <form
          onSubmit={handleSubmitLoan}
          className="box-border w-full max-w-full min-w-0 space-y-3.5"
        >
          <div className="grid w-full max-w-full grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="kids-loan-item"
                className="mb-1 block text-xs font-semibold text-[#524D47]"
              >
                {kw.loanItemLabel}
              </label>
              <input
                id="kids-loan-item"
                type="text"
                required
                value={loanItemName}
                onChange={(e) => setLoanItemName(e.target.value)}
                placeholder={kw.loanItemPlaceholder}
                className="input-base"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="kids-loan-amount"
                className="mb-1 block text-xs font-semibold text-[#524D47]"
              >
                {kw.loanAmountLabel}
              </label>
              <input
                id="kids-loan-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.50"
                required
                value={loanAmount}
                onChange={(e) => setLoanAmount(e.target.value)}
                placeholder="0.00"
                className="input-base font-display font-bold tabular-nums"
              />
            </div>
          </div>

          {/* Custom Interest Rate %, Installment Count, and Period Unit (Days | Weeks | Months) */}
          <div className="grid w-full max-w-full grid-cols-3 gap-2">
            <div className="min-w-0">
              <label
                htmlFor="kids-loan-rate"
                className="mb-1 block truncate text-xs font-semibold text-[#524D47]"
              >
                Interest (%)
              </label>
              <input
                id="kids-loan-rate"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                required
                value={loanRateInput}
                onChange={(e) => setLoanRateInput(e.target.value)}
                className="input-base font-semibold tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="kids-loan-installments"
                className="mb-1 block truncate text-xs font-semibold text-[#524D47]"
              >
                Installments
              </label>
              <input
                id="kids-loan-installments"
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                step="1"
                required
                value={loanInstallmentsInput}
                onChange={(e) => setLoanInstallmentsInput(e.target.value)}
                className="input-base font-semibold tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="kids-loan-period"
                className="mb-1 block truncate text-xs font-semibold text-[#524D47]"
              >
                Period
              </label>
              <select
                id="kids-loan-period"
                value={loanPeriodInput}
                onChange={(e) =>
                  setLoanPeriodInput(e.target.value as LoanPeriodType)
                }
                className="input-base font-semibold"
              >
                {PERIOD_OPTIONS.map((period) => (
                  <option key={period} value={period}>
                    {kw.periodOptions[period]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bank Reality Check Card */}
          <div className="rounded-2xl border border-[#E7E1D8] bg-white p-3.5">
            <div className="flex items-center gap-1.5 pb-2">
              <Scale className="h-3.5 w-3.5 text-[#2C4C3B]" />
              <p className="text-[11px] font-bold tracking-[0.06em] text-[#1A1816] uppercase">
                {kw.realityCheckTitle}
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="rounded-xl border border-[#F0CFC4] bg-[#FBF0EC] px-3 py-2.5">
                <p className="text-[10.5px] font-bold text-[#923D23] uppercase">
                  {kw.borrowNowLabel}
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#1A1816]">
                  {kw.borrowNowLine(
                    formatCurrency(loanSim.installmentPayment),
                    kw.periodShortSuffix[loanPeriodInput],
                    loanSim.totalInstallments,
                    kw.periodPlural[loanPeriodInput],
                    formatCurrency(loanSim.totalRepayment),
                    formatCurrency(loanSim.extraInterest)
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-3 py-2.5">
                <p className="text-[10.5px] font-bold text-[#1F3A2C] uppercase">
                  {kw.saveFirstLabel}
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#1A1816]">
                  {kw.saveFirstLine(
                    formatCurrency(loanSim.saveFirstPayment),
                    kw.periodShortSuffix[loanPeriodInput],
                    loanSim.totalInstallments,
                    kw.periodPlural[loanPeriodInput],
                    formatCurrency(loanSim.principal),
                    formatCurrency(loanSim.extraInterest)
                  )}
                </p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingLoan || loanSim.principal <= 0}
            className="btn-primary w-full py-3"
          >
            {savingLoan ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.saving}</span>
              </>
            ) : (
              <span>{kw.submitLoanBtn}</span>
            )}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Modal 4: Wallet Rates & 100% Customizable Allocation Settings */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={kw.settingsSheetTitle}
      >
        <form
          onSubmit={handleSaveSettings}
          className="box-border w-full max-w-full min-w-0 space-y-4"
        >
          {/* Allocation Percentages (Sum = 100%) */}
          <div className="space-y-2.5 rounded-2xl border border-black/[0.07] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#1A1816]">
                {kw.settingsAllocationsHeading}
              </p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                  Math.abs(settingsSum - 100) <= 0.01
                    ? "bg-[#EAF2ED] text-[#1F3A2C]"
                    : "bg-[#FBF0EC] text-[#B33A3A]"
                }`}
              >
                {kw.settingsTotalSum}: {settingsSum}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label
                  htmlFor="wallet-pct-tithing"
                  className="mb-1 block text-xs font-semibold text-[#524D47]"
                >
                  {kw.buckets.tithing} (%)
                </label>
                <input
                  id="wallet-pct-tithing"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="1"
                  required
                  value={tithingPctDraft}
                  onChange={(e) => setTithingPctDraft(e.target.value)}
                  className="input-base tabular-nums"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="wallet-pct-savings"
                  className="mb-1 block text-xs font-semibold text-[#524D47]"
                >
                  {kw.buckets.savings} (%)
                </label>
                <input
                  id="wallet-pct-savings"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="1"
                  required
                  value={savingsPctDraft}
                  onChange={(e) => setSavingsPctDraft(e.target.value)}
                  className="input-base tabular-nums"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="wallet-pct-investments"
                  className="mb-1 block text-xs font-semibold text-[#524D47]"
                >
                  {kw.buckets.investments} (%)
                </label>
                <input
                  id="wallet-pct-investments"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="1"
                  required
                  value={investmentsPctDraft}
                  onChange={(e) => setInvestmentsPctDraft(e.target.value)}
                  className="input-base tabular-nums"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="wallet-pct-spendable"
                  className="mb-1 block text-xs font-semibold text-[#524D47]"
                >
                  {kw.buckets.spendable} (%)
                </label>
                <input
                  id="wallet-pct-spendable"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="1"
                  required
                  value={spendablePctDraft}
                  onChange={(e) => setSpendablePctDraft(e.target.value)}
                  className="input-base tabular-nums"
                />
              </div>
            </div>

            <p className="rounded-lg bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-medium text-[#6B655E]">
              {kw.buckets.fast_offering} &amp; {kw.buckets.charity}:{" "}
              {kw.voluntaryHint}
            </p>
          </div>

          {/* Per-Wallet Mini-Loan Rate & Installment Period */}
          <div className="space-y-3 rounded-2xl border border-black/[0.07] bg-white p-3.5">
            <p className="text-xs font-bold text-[#1A1816]">
              {kw.settingsLoanHeading}
            </p>

            <div className="min-w-0">
              <label
                htmlFor="wallet-loan-rate"
                className="mb-1 block text-xs font-semibold text-[#524D47]"
              >
                {kw.settingsInterestRateLabel}
              </label>
              <input
                id="wallet-loan-rate"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                required
                value={loanRateDraft}
                onChange={(e) => setLoanRateDraft(e.target.value)}
                className="input-base tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <span className="mb-1 block text-xs font-semibold text-[#524D47]">
                {kw.settingsPeriodLabel}
              </span>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFECE6] p-1">
                {PERIOD_OPTIONS.map((period) => {
                  const selected = loanPeriodDraft === period;
                  return (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setLoanPeriodDraft(period)}
                      className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                        selected
                          ? "bg-white text-[#2C4C3B] shadow-xs"
                          : "text-[#6B655E]"
                      }`}
                    >
                      {kw.periodOptions[period]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings || Math.abs(settingsSum - 100) > 0.01}
            className="btn-primary w-full py-3"
          >
            {savingSettings ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.saving}</span>
              </>
            ) : (
              <span>{t.common.save}</span>
            )}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Modal 5: Banking-Grade Transaction Receipt / Statement Detail */}
      <Modal
        open={Boolean(selectedTxRow)}
        onClose={() => {
          setSelectedTxRow(null);
          setEditingTx(false);
        }}
        title={kw.receiptTitle}
      >
        {selectedTxRow && (
          <div className="space-y-4">
            {/* Receipt Summary Card */}
            <div className="rounded-2xl border border-black/[0.07] bg-white p-4 text-center">
              <span className="inline-flex rounded-full bg-[#F3EFE8] px-3 py-1 text-xs font-semibold text-[#524D47]">
                {getTxBadgeLabel(selectedTxRow.tx)}
              </span>
              <p
                className={`mt-2 font-display text-3xl font-bold tabular-nums ${
                  selectedTxRow.isTransfer
                    ? "text-[#855F1C]"
                    : selectedTxRow.isPositive
                      ? "text-[#2C4C3B]"
                      : "text-[#B33A3A]"
                }`}
              >
                {selectedTxRow.isTransfer
                  ? "⇄ "
                  : selectedTxRow.isPositive
                    ? "+"
                    : "−"}
                {formatCurrency(Number(selectedTxRow.tx.amount))}
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1A1816]">
                {selectedTxRow.tx.item_description}
              </p>
              <p className="mt-0.5 text-xs text-[#78726A]">
                {formatDate(selectedTxRow.tx.transaction_date, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            </div>

            {/* Running Balance Before / After */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-black/[0.07] bg-white p-3">
                <p className="text-[10.5px] font-bold tracking-wide text-[#78726A] uppercase">
                  {kw.receiptBalanceBefore}
                </p>
                <p className="mt-0.5 font-display text-base font-bold tabular-nums text-[#524D47]">
                  {formatCurrency(selectedTxRow.runningBefore)}
                </p>
              </div>
              <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED]/60 p-3">
                <p className="text-[10.5px] font-bold tracking-wide text-[#1F3A2C] uppercase">
                  {kw.receiptBalanceAfter}
                </p>
                <p className="mt-0.5 font-display text-base font-bold tabular-nums text-[#2C4C3B]">
                  {formatCurrency(selectedTxRow.runningAfter)}
                </p>
              </div>
            </div>

            {/* 6-Sub-Account Breakdown Applied */}
            <div className="rounded-2xl border border-black/[0.07] bg-white p-3.5">
              <p className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
                {kw.receiptBreakdownTitle}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    {
                      label: kw.buckets.tithing,
                      val: selectedTxRow.deltas.tithing,
                    },
                    {
                      label: kw.buckets.fast_offering,
                      val: selectedTxRow.deltas.fast_offering,
                    },
                    {
                      label: kw.buckets.charity,
                      val: selectedTxRow.deltas.charity,
                    },
                    {
                      label: kw.buckets.savings,
                      val: selectedTxRow.deltas.savings,
                    },
                    {
                      label: kw.buckets.investments,
                      val: selectedTxRow.deltas.investments,
                    },
                    {
                      label: kw.buckets.spendable,
                      val: selectedTxRow.deltas.spendable,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-1 rounded-xl bg-[#FAF8F5] px-2.5 py-2"
                  >
                    <span className="truncate text-[#524D47]">{item.label}</span>
                    <strong
                      className={`shrink-0 tabular-nums ${
                        item.val > 0
                          ? "text-[#2C4C3B]"
                          : item.val < 0
                            ? "text-[#B33A3A]"
                            : "text-[#8A837A]"
                      }`}
                    >
                      {item.val > 0 ? "+" : ""}
                      {formatCurrency(item.val)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Inline Edit Form or Action Buttons */}
            {editingTx ? (
              <form
                onSubmit={handleSaveTxEdit}
                className="space-y-3 rounded-2xl border border-black/[0.07] bg-white p-3.5"
              >
                <div>
                  <label
                    htmlFor="edit-tx-desc"
                    className="mb-1 block text-xs font-semibold text-[#524D47]"
                  >
                    {kw.itemAndDateLabel}
                  </label>
                  <input
                    id="edit-tx-desc"
                    type="text"
                    required
                    value={editTxDesc}
                    onChange={(e) => setEditTxDesc(e.target.value)}
                    className="input-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-tx-date"
                    className="mb-1 block text-xs font-semibold text-[#524D47]"
                  >
                    {kw.receiptDateLabel}
                  </label>
                  <input
                    id="edit-tx-date"
                    type="date"
                    required
                    value={editTxDate}
                    onChange={(e) => setEditTxDate(e.target.value)}
                    className="input-base"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTx(false)}
                    className="btn-secondary w-full py-2"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingTxEdit}
                    className="btn-primary w-full py-2"
                  >
                    {savingTxEdit ? t.common.saving : t.common.save}
                  </button>
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingTx(true)}
                  className="btn-secondary w-full py-2.5"
                >
                  <Edit3 className="h-4 w-4 text-[#2C4C3B]" />
                  <span>{t.common.edit}</span>
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => void handleDeleteTx(selectedTxRow)}
                  className="btn-danger w-full py-2.5"
                >
                  {deletingTx ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  <span>{t.common.delete}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
