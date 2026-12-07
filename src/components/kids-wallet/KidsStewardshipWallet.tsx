"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  HandHeart,
  HeartHandshake,
  Landmark,
  Loader2,
  PiggyBank,
  Scale,
  Settings,
  Trash2,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import {
  addLoanPeriodToDate,
  calculateKidsIncomeSplit,
  calculateMiniLoanSimulation,
  roundCents,
  todayLocalDateInput,
} from "@/lib/kidsWallet";
import type {
  KidWallet,
  LoanInstallmentOption,
  LoanPeriodType,
  MiniLoan,
  WalletIncomeSource,
  WalletSpendBucket,
  WalletTransaction,
} from "@/types/database";

const INSTALLMENT_OPTIONS: LoanInstallmentOption[] = [2, 4, 6, 8];
const SPEND_BUCKETS: WalletSpendBucket[] = ["spendable", "tithing", "charity"];
const INCOME_SOURCES: WalletIncomeSource[] = [
  "allowance",
  "chores",
  "gift",
  "other",
];
const PERIOD_OPTIONS: LoanPeriodType[] = ["weekly", "biweekly", "monthly"];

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
    row.loan_period_type === "biweekly" || row.loan_period_type === "monthly"
      ? row.loan_period_type
      : "weekly";

  return {
    ...row,
    tithing_balance: Number(row.tithing_balance) || 0,
    charity_balance: Number(row.charity_balance) || 0,
    savings_balance: Number(row.savings_balance) || 0,
    spendable_balance: Number(row.spendable_balance) || 0,
    tithing_pct: Number(row.tithing_pct ?? 10),
    charity_pct: Number(row.charity_pct ?? 10),
    savings_pct: Number(row.savings_pct ?? 30),
    spendable_pct: Number(row.spendable_pct ?? 50),
    loan_interest_rate: Number.isFinite(rate) ? rate : fallbackInterestRate,
    loan_period_type: period,
  };
}

function getWalletTotal(w: KidWallet): number {
  return roundCents(
    w.tithing_balance +
      w.charity_balance +
      w.savings_balance +
      w.spendable_balance
  );
}

interface ComputedTxRow {
  tx: WalletTransaction;
  isPositive: boolean;
  runningBefore: number;
  runningAfter: number;
  deltas: {
    tithing: number;
    charity: number;
    savings: number;
    spendable: number;
  };
}

function deriveTxDeltas(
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
      tithing: Number(tx.tithing_delta || 0),
      charity: Number(tx.charity_delta || 0),
      savings: Number(tx.savings_delta || 0),
      spendable: Number(tx.spendable_delta || 0),
    };
  }

  const amt = roundCents(Number(tx.amount) || 0);
  if (tx.type === "income") {
    const split = calculateKidsIncomeSplit(
      amt,
      wallet.tithing_pct,
      wallet.charity_pct,
      wallet.savings_pct
    );
    return split;
  }
  if (tx.type === "loan_disbursement") {
    return { tithing: 0, charity: 0, savings: 0, spendable: amt };
  }
  // spend or loan_payment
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

  // Selected wallet owner (defaults to current user "Me")
  const [selectedUserId, setSelectedUserId] = useState<string>(profile.id);
  const effectiveUserId = showChildSwitcher ? selectedUserId : profile.id;

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<KidWallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loans, setLoans] = useState<MiniLoan[]>([]);
  const [bucketsExpanded, setBucketsExpanded] = useState(false);
  const [payingLoanId, setPayingLoanId] = useState<string | null>(null);

  // Record Spend modal (logical order: Pay From -> Amount -> Item & Date -> Confirm)
  const [spendOpen, setSpendOpen] = useState(false);
  const [spendBucket, setSpendBucket] =
    useState<WalletSpendBucket>("spendable");
  const [spendAmount, setSpendAmount] = useState("");
  const [spendItem, setSpendItem] = useState("");
  const [spendDate, setSpendDate] = useState(todayLocalDateInput);
  const [savingSpend, setSavingSpend] = useState(false);

  // Add Money modal (logical order: Source -> Amount -> Item & Date -> Split -> Confirm)
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [incomeSource, setIncomeSource] =
    useState<WalletIncomeSource>("allowance");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeItem, setIncomeItem] = useState("");
  const [incomeDate, setIncomeDate] = useState(todayLocalDateInput);
  const [savingIncome, setSavingIncome] = useState(false);

  // Bank of Mom & Dad Mini-Loan modal
  const [loanOpen, setLoanOpen] = useState(false);
  const [loanItemName, setLoanItemName] = useState("");
  const [loanAmount, setLoanAmount] = useState("");
  const [loanInstallments, setLoanInstallments] =
    useState<LoanInstallmentOption>(4);
  const [savingLoan, setSavingLoan] = useState(false);

  // Settings / Rates modal (100% customizable percentages + loan rate + period)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tithingPctDraft, setTithingPctDraft] = useState("10");
  const [charityPctDraft, setCharityPctDraft] = useState("10");
  const [savingsPctDraft, setSavingsPctDraft] = useState("30");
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

      let { data: existingWallet } = await supabase
        .from("kid_wallets")
        .select("*")
        .eq("household_id", activeFamily.id)
        .eq("child_user_id", effectiveUserId)
        .maybeSingle();

      if (!existingWallet) {
        const { data: createdWallet, error: createError } = await supabase
          .from("kid_wallets")
          .insert({
            household_id: activeFamily.id,
            child_user_id: effectiveUserId,
          })
          .select("*")
          .single();

        if (!createError && createdWallet) {
          existingWallet = createdWallet;
        }
      }

      if (!existingWallet) {
        setWallet(null);
        setTransactions([]);
        setLoans([]);
        return;
      }

      const normalized = normalizeWallet(
        existingWallet as KidWallet,
        moduleSettings.kids_loan_interest_rate ?? 10
      );
      setWallet(normalized);

      const [txRes, loansRes] = await Promise.all([
        supabase
          .from("wallet_transactions")
          .select("*")
          .eq("wallet_id", normalized.id)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("mini_loans")
          .select("*")
          .eq("wallet_id", normalized.id)
          .in("status", ["pending", "active"])
          .order("created_at", { ascending: false }),
      ]);

      setTransactions((txRes.data as WalletTransaction[]) ?? []);
      setLoans((loansRes.data as MiniLoan[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeFamily, effectiveUserId, moduleSettings.kids_loan_interest_rate]);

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

  // Compute banking-grade running balances across transaction rows
  const statementRows = useMemo<ComputedTxRow[]>(() => {
    if (!wallet) return [];
    let runningCursor = getWalletTotal(wallet);
    return transactions.map((tx) => {
      const isPositive =
        tx.type === "income" || tx.type === "loan_disbursement";
      const amt = roundCents(Number(tx.amount) || 0);
      const signed = isPositive ? amt : -amt;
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
        runningBefore: before,
        runningAfter: after,
        deltas: deriveTxDeltas(tx, wallet),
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
      wallet?.charity_pct ?? 10,
      wallet?.savings_pct ?? 30
    );
  }, [incomeAmount, wallet]);

  const walletInterestRate =
    wallet?.loan_interest_rate ?? moduleSettings.kids_loan_interest_rate ?? 10;
  const walletLoanPeriod: LoanPeriodType =
    wallet?.loan_period_type ?? "weekly";

  const loanSim = useMemo(() => {
    return calculateMiniLoanSimulation(
      Number(loanAmount),
      walletInterestRate,
      loanInstallments,
      walletLoanPeriod
    );
  }, [loanAmount, walletInterestRate, loanInstallments, walletLoanPeriod]);

  const settingsSum = useMemo(() => {
    return roundCents(
      (Number(tithingPctDraft) || 0) +
        (Number(charityPctDraft) || 0) +
        (Number(savingsPctDraft) || 0) +
        (Number(spendablePctDraft) || 0)
    );
  }, [tithingPctDraft, charityPctDraft, savingsPctDraft, spendablePctDraft]);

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

  const openLoanSheet = () => {
    setLoanItemName("");
    setLoanAmount("");
    setLoanInstallments(4);
    setLoanOpen(true);
  };

  const openSettingsSheet = () => {
    if (!wallet) return;
    setTithingPctDraft(String(wallet.tithing_pct));
    setCharityPctDraft(String(wallet.charity_pct));
    setSavingsPctDraft(String(wallet.savings_pct));
    setSpendablePctDraft(String(wallet.spendable_pct));
    setLoanRateDraft(String(walletInterestRate));
    setLoanPeriodDraft(walletLoanPeriod);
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
    const cPct = roundCents(Number(charityPctDraft) || 0);
    const sPct = roundCents(Number(savingsPctDraft) || 0);
    const spPct = roundCents(Number(spendablePctDraft) || 0);
    const rate = roundCents(Math.max(0, Math.min(100, Number(loanRateDraft) || 0)));

    if (
      tPct < 0 ||
      cPct < 0 ||
      sPct < 0 ||
      spPct < 0 ||
      Math.abs(roundCents(tPct + cPct + sPct + spPct) - 100) > 0.01
    ) {
      showToast(kw.settingsSumMustEqual100, "error");
      return;
    }

    setSavingSettings(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("kid_wallets")
        .update({
          tithing_pct: tPct,
          charity_pct: cPct,
          savings_pct: sPct,
          spendable_pct: spPct,
          loan_interest_rate: rate,
          loan_period_type: loanPeriodDraft,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (error) throw error;

      setSettingsOpen(false);
      showToast(kw.settingsSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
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

    const currentBucketBal =
      spendBucket === "spendable"
        ? wallet.spendable_balance
        : spendBucket === "tithing"
          ? wallet.tithing_balance
          : wallet.charity_balance;

    if (parsed > currentBucketBal) {
      showToast(kw.insufficientBucketToast, "error");
      return;
    }

    const totalBefore = getWalletTotal(wallet);
    const totalAfter = roundCents(totalBefore - parsed);

    setSavingSpend(true);
    try {
      const supabase = createClient();
      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          spendable_balance:
            spendBucket === "spendable"
              ? roundCents(wallet.spendable_balance - parsed)
              : wallet.spendable_balance,
          tithing_balance:
            spendBucket === "tithing"
              ? roundCents(wallet.tithing_balance - parsed)
              : wallet.tithing_balance,
          charity_balance:
            spendBucket === "charity"
              ? roundCents(wallet.charity_balance - parsed)
              : wallet.charity_balance,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError) throw walletError;

      const { error: txError } = await supabase
        .from("wallet_transactions")
        .insert({
          wallet_id: wallet.id,
          household_id: activeFamily.id,
          type: "spend",
          bucket: spendBucket,
          amount: parsed,
          source_or_bucket: spendBucket,
          item_description: description,
          transaction_date: spendDate || todayLocalDateInput(),
          tithing_delta: spendBucket === "tithing" ? -parsed : 0,
          charity_delta: spendBucket === "charity" ? -parsed : 0,
          savings_delta: 0,
          spendable_delta: spendBucket === "spendable" ? -parsed : 0,
          balance_before: totalBefore,
          balance_after: totalAfter,
        });

      if (txError) throw txError;

      setSpendOpen(false);
      showToast(kw.spendSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingSpend(false);
    }
  };

  const handleConfirmIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeFamily) return;
    const parsed = roundCents(Number(incomeAmount));
    const description = incomeItem.trim();
    if (!Number.isFinite(parsed) || parsed <= 0 || !description) return;

    const split = calculateKidsIncomeSplit(
      parsed,
      wallet.tithing_pct,
      wallet.charity_pct,
      wallet.savings_pct
    );
    const totalBefore = getWalletTotal(wallet);
    const totalAfter = roundCents(totalBefore + parsed);

    setSavingIncome(true);
    try {
      const supabase = createClient();
      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          tithing_balance: roundCents(wallet.tithing_balance + split.tithing),
          charity_balance: roundCents(wallet.charity_balance + split.charity),
          savings_balance: roundCents(wallet.savings_balance + split.savings),
          spendable_balance: roundCents(
            wallet.spendable_balance + split.spendable
          ),
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError) throw walletError;

      const { error: txError } = await supabase
        .from("wallet_transactions")
        .insert({
          wallet_id: wallet.id,
          household_id: activeFamily.id,
          type: "income",
          bucket: "auto_split",
          amount: parsed,
          source_or_bucket: incomeSource,
          item_description: description,
          transaction_date: incomeDate || todayLocalDateInput(),
          tithing_delta: split.tithing,
          charity_delta: split.charity,
          savings_delta: split.savings,
          spendable_delta: split.spendable,
          balance_before: totalBefore,
          balance_after: totalAfter,
        });

      if (txError) throw txError;

      setIncomeOpen(false);
      showToast(kw.incomeSavedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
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
      walletInterestRate,
      loanInstallments,
      walletLoanPeriod
    );

    setSavingLoan(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("mini_loans").insert({
        wallet_id: wallet.id,
        household_id: activeFamily.id,
        item_name: item,
        principal_amount: sim.principal,
        interest_rate: sim.interestRatePct,
        total_installments: sim.totalInstallments,
        installment_amount: sim.installmentPayment,
        total_repayment: sim.totalRepayment,
        remaining_installments: sim.totalInstallments,
        status: "pending",
      });

      if (error) throw error;

      setLoanOpen(false);
      showToast(kw.loanRequestedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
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

    const totalBefore = getWalletTotal(wallet);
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
              walletLoanPeriod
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

      const { error: txError } = await supabase
        .from("wallet_transactions")
        .insert({
          wallet_id: wallet.id,
          household_id: activeFamily.id,
          type: "loan_payment",
          bucket: "spendable",
          amount: installment,
          source_or_bucket: "spendable",
          item_description: `${kw.loanSheetTitle}: ${loan.item_name}`,
          transaction_date: todayLocalDateInput(),
          tithing_delta: 0,
          charity_delta: 0,
          savings_delta: 0,
          spendable_delta: -installment,
          balance_before: totalBefore,
          balance_after: totalAfter,
        });

      if (txError) throw txError;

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
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setPayingLoanId(null);
    }
  };

  const handleSaveTxEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTxRow || !editTxDesc.trim()) return;
    setSavingTxEdit(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("wallet_transactions")
        .update({
          item_description: editTxDesc.trim(),
          transaction_date: editTxDate || selectedTxRow.tx.transaction_date,
        })
        .eq("id", selectedTxRow.tx.id);
      if (error) throw error;

      setSelectedTxRow(null);
      setEditingTx(false);
      showToast(kw.receiptUpdatedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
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
      // Reverse exact bucket deltas cleanly on the wallet
      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          tithing_balance: roundCents(
            wallet.tithing_balance - row.deltas.tithing
          ),
          charity_balance: roundCents(
            wallet.charity_balance - row.deltas.charity
          ),
          savings_balance: roundCents(
            wallet.savings_balance - row.deltas.savings
          ),
          spendable_balance: roundCents(
            wallet.spendable_balance - row.deltas.spendable
          ),
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError) throw walletError;

      const { error: deleteError } = await supabase
        .from("wallet_transactions")
        .delete()
        .eq("id", row.tx.id);

      if (deleteError) throw deleteError;

      setSelectedTxRow(null);
      showToast(kw.receiptDeletedToast, "success");
      await loadWalletData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setDeletingTx(false);
    }
  };

  const getTxBadgeLabel = (tx: WalletTransaction): string => {
    if (tx.type === "loan_disbursement") return kw.txBadges.loanFunded;
    if (tx.type === "loan_payment") return kw.txBadges.loanPayment;
    if (tx.type === "spend") {
      if (tx.bucket === "tithing") return kw.txBadges.tithingPaid;
      if (tx.bucket === "charity") return kw.txBadges.charityPaid;
      return kw.txBadges.spend;
    }
    if (tx.source_or_bucket === "allowance") return kw.txBadges.allowance;
    if (tx.source_or_bucket === "chores") return kw.txBadges.chores;
    if (tx.source_or_bucket === "gift") return kw.txBadges.gift;
    return kw.txBadges.other;
  };

  const selectedMember = members.find((m) => m.user_id === effectiveUserId);
  const ownerName =
    (
      selectedMember?.profile?.full_name ||
      (effectiveUserId === profile.id ? profile.full_name : null) ||
      selectedMember?.profile?.email ||
      profile.email
    ).split(" ")[0] || "";

  const walletHeading = ownerName
    ? kw.walletPossessive(ownerName)
    : kw.myWalletFallback;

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

  const totalWalletBalance = getWalletTotal(wallet);
  const canUseLoans = Boolean(moduleSettings.kids_wallet_enabled);

  const stewardshipBuckets = [
    {
      key: "tithing" as const,
      label: kw.buckets.tithing,
      pct: wallet.tithing_pct,
      balance: wallet.tithing_balance,
      icon: HandHeart,
      tint: "bg-[#FAF4E6] text-[#9E7022]",
      clickableSpend: "tithing" as WalletSpendBucket,
    },
    {
      key: "charity" as const,
      label: kw.buckets.charity,
      pct: wallet.charity_pct,
      balance: wallet.charity_balance,
      icon: HeartHandshake,
      tint: "bg-[#EBF2F8] text-[#3B6998]",
      clickableSpend: "charity" as WalletSpendBucket,
    },
    {
      key: "savings" as const,
      label: kw.buckets.savings,
      pct: wallet.savings_pct,
      balance: wallet.savings_balance,
      icon: PiggyBank,
      tint: "bg-[#EAF2ED] text-[#2C4C3B]",
      clickableSpend: null,
    },
    {
      key: "spendable" as const,
      label: kw.buckets.spendable,
      pct: wallet.spendable_pct,
      balance: wallet.spendable_balance,
      icon: Wallet,
      tint: "bg-[#FBF0EC] text-[#C45D3E]",
      clickableSpend: "spendable" as WalletSpendBucket,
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
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Parent/Admin Horizontal Member Switcher (Me, Jim, Emy, etc.) when Kids' Wallet module enabled */}
      {showChildSwitcher && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {members.map((m) => {
            const isSelf = m.user_id === profile.id;
            const active = effectiveUserId === m.user_id;
            const firstName =
              (
                m.profile?.full_name ||
                m.profile?.email ||
                t.common.unknownMember
              ).split(" ")[0] || t.common.unknownMember;

            return (
              <button
                key={m.user_id}
                type="button"
                onClick={() => {
                  setSelectedUserId(m.user_id);
                  setBucketsExpanded(false);
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[#2C4C3B] text-white shadow-2xs"
                    : "border border-black/[0.08] bg-white text-[#524D47] hover:bg-[#F3EFE8]"
                }`}
              >
                {isSelf ? kw.mePill : firstName}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Header: [Name]'s Wallet + Settings Gear */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate font-display text-base font-bold tracking-tight text-[#1A1816] sm:text-lg">
          {walletHeading}
        </h2>
        <button
          type="button"
          id="wallet-settings-rates-btn"
          onClick={openSettingsSheet}
          aria-label={kw.settingsBtn}
          title={kw.settingsBtn}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-2.5 py-1 text-xs font-semibold text-[#524D47] shadow-2xs transition hover:bg-[#F3EFE8] hover:text-[#1A1816] cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5 text-[#2C4C3B]" />
          <span className="hidden sm:inline">{kw.settingsBtn}</span>
        </button>
      </div>

      {/* Primary Action Pill Row (+ Money | - Spend | Request Loan) */}
      <div
        className={`grid gap-1.5 sm:gap-2 ${
          canUseLoans ? "grid-cols-3" : "grid-cols-2"
        }`}
      >
        <button
          type="button"
          id="kids-wallet-add-money-btn"
          onClick={openIncomeSheet}
          className="btn-primary rounded-full px-2.5 py-2 text-xs sm:text-sm"
        >
          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{kw.addMoneyBtn}</span>
        </button>
        <button
          type="button"
          id="kids-wallet-spend-btn"
          onClick={() => openSpendSheet("spendable")}
          className="btn-secondary rounded-full px-2.5 py-2 text-xs sm:text-sm"
        >
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#B33A3A]" />
          <span className="truncate">{kw.spendBtn}</span>
        </button>
        {canUseLoans && (
          <button
            type="button"
            id="kids-wallet-request-loan-btn"
            onClick={openLoanSheet}
            className="btn-secondary rounded-full px-2.5 py-2 text-xs sm:text-sm"
          >
            <Landmark className="h-3.5 w-3.5 shrink-0 text-[#2C4C3B]" />
            <span className="truncate">{kw.requestLoanBtn}</span>
          </button>
        )}
      </div>

      {/* Expandable Total Wallet Balance Hero Card (4 Buckets Collapsed by Default) */}
      <section className="surface-card overflow-hidden rounded-2xl">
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
          className="w-full p-3.5 text-left transition hover:bg-[#FAF8F5]/60 sm:p-4 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
                {kw.totalWalletBalanceLabel}
              </p>
              <p
                className={`mt-0.5 font-display text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                  totalWalletBalance < 0 ? "text-[#B33A3A]" : "text-[#2C4C3B]"
                }`}
              >
                {formatCurrency(totalWalletBalance)}
              </p>
              <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#524D47]">
                {kw.spendableSubtitle(formatCurrency(wallet.spendable_balance))}
              </p>
            </div>

            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF2ED] text-[#2C4C3B]">
              <Wallet className="h-4.5 w-4.5" />
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-black/[0.06] pt-2 text-[11px] font-semibold text-[#2C4C3B]">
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

        {/* Expanded 2x2 Stewardship Breakdown */}
        {bucketsExpanded && (
          <div className="grid grid-cols-2 gap-2 border-t border-black/[0.06] bg-[#FAF8F5] p-2.5 sm:grid-cols-4 sm:p-3">
            {stewardshipBuckets.map((card) => {
              const Icon = card.icon;
              const canTap = card.clickableSpend !== null;
              return (
                <button
                  key={card.key}
                  type="button"
                  disabled={!canTap}
                  onClick={() => {
                    if (card.clickableSpend) openSpendSheet(card.clickableSpend);
                  }}
                  className={`flex flex-col justify-between rounded-xl border border-black/[0.06] bg-white p-2.5 text-left transition ${
                    canTap
                      ? "hover:border-[#2C4C3B]/30 cursor-pointer"
                      : "cursor-default"
                  }`}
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
                  <p className="mt-0.5 font-display text-base font-bold tracking-tight tabular-nums text-[#1A1816]">
                    {formatCurrency(card.balance)}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Loan Installment Warning Badge */}
        {canUseLoans && activeLoan && (
          <div className="flex items-center justify-between gap-2 border-t border-[#F0CFC4] bg-[#FBF0EC] px-3 py-2 text-[11px] font-semibold text-[#923D23]">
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
              className="shrink-0 rounded-lg bg-[#2C4C3B] px-2 py-1 text-[10.5px] font-semibold text-white transition hover:bg-[#213B2D] cursor-pointer disabled:opacity-50"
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
          <div className="flex items-center gap-1.5 border-t border-[#EAD9B0] bg-[#FAF4E6] px-3 py-2 text-[11px] font-semibold text-[#855F1C]">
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

      {/* Banking-Grade Transaction History & Statement Rows */}
      <section className="surface-card rounded-2xl p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 pb-2">
          <h3 className="font-display text-xs font-bold tracking-wide text-[#524D47] uppercase">
            {kw.recentActivityTitle}
          </h3>
          <span className="text-[10.5px] font-medium tabular-nums text-[#78726A]">
            {statementRows.length}
          </span>
        </div>

        {statementRows.length === 0 ? (
          <p className="rounded-xl bg-[#FAF8F5] px-3 py-3 text-xs text-[#78726A]">
            {kw.noTransactionsYet}
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {statementRows.map((row) => {
              const { tx, isPositive, runningAfter } = row;
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => openReceiptDetail(row)}
                    className="flex w-full items-center justify-between gap-2.5 py-2.5 text-left transition hover:bg-[#FAF8F5] first:pt-1 last:pb-1 cursor-pointer rounded-lg px-1 -mx-1"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#1A1816]">
                        {tx.item_description}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#78726A]">
                        <span>
                          {formatDate(tx.transaction_date, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                        <span className="rounded-full bg-[#F3EFE8] px-2 py-0.5 text-[10px] font-semibold text-[#524D47]">
                          {getTxBadgeLabel(tx)}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right">
                        <p
                          className={`font-display text-sm font-bold tabular-nums ${
                            isPositive ? "text-[#2C4C3B]" : "text-[#B33A3A]"
                          }`}
                        >
                          {isPositive ? "+" : "-"}
                          {formatCurrency(Number(tx.amount))}
                        </p>
                        <p className="text-[10.5px] font-medium tabular-nums text-[#78726A]">
                          {kw.runningBalancePrefix}:{" "}
                          {formatCurrency(runningAfter)}
                        </p>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-[#A8A29E]" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Full-Screen Modal 1: Add Money (Logical Top-to-Bottom Order) */}
      <Modal
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        title={kw.incomeSheetTitle}
      >
        <form
          onSubmit={handleConfirmIncome}
          className="box-border w-full max-w-full min-w-0 space-y-3.5"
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

          {/* 4. Live Auto 4-Bucket Split Preview */}
          <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-3 py-2.5 text-center">
            <p className="text-[10px] font-bold tracking-[0.08em] text-[#1F3A2C] uppercase">
              {kw.liveSplitLabel}
            </p>
            <p className="mt-1 text-xs font-semibold tabular-nums text-[#1A1816]">
              +{formatCurrency(liveIncomeSplit.tithing)}{" "}
              {kw.shortBuckets.tithe} · +
              {formatCurrency(liveIncomeSplit.charity)}{" "}
              {kw.shortBuckets.charity} · +
              {formatCurrency(liveIncomeSplit.savings)} {kw.shortBuckets.save} ·
              +{formatCurrency(liveIncomeSplit.spendable)}{" "}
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

      {/* Full-Screen Modal 2: Record Spend (Logical Top-to-Bottom Order) */}
      <Modal
        open={spendOpen}
        onClose={() => setSpendOpen(false)}
        title={kw.spendSheetTitle}
      >
        <form
          onSubmit={handleConfirmSpend}
          className="box-border w-full max-w-full min-w-0 space-y-3.5"
        >
          {/* 1. Pay From Bucket */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {kw.spendFromLabel}
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFECE6] p-1">
              {SPEND_BUCKETS.map((bucket) => {
                const selected = spendBucket === bucket;
                const bal =
                  bucket === "spendable"
                    ? wallet.spendable_balance
                    : bucket === "tithing"
                      ? wallet.tithing_balance
                      : wallet.charity_balance;
                return (
                  <button
                    key={bucket}
                    type="button"
                    onClick={() => setSpendBucket(bucket)}
                    className={`flex flex-col items-center rounded-lg px-2 py-2 text-center transition cursor-pointer ${
                      selected
                        ? "bg-white text-[#2C4C3B] shadow-xs"
                        : "text-[#6B655E]"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {kw.spendBucketOptions[bucket]}
                    </span>
                    <span className="text-[10px] font-bold tabular-nums opacity-80">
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

          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#524D47]">
                {kw.loanTermLabel} ({kw.periodOptions[walletLoanPeriod]})
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-[#78726A]">
                {walletInterestRate}%{kw.periodShortSuffix[walletLoanPeriod]}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#EFECE6] p-1">
              {INSTALLMENT_OPTIONS.map((count) => {
                const selected = loanInstallments === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setLoanInstallments(count)}
                    className={`rounded-lg py-2 text-xs font-bold tabular-nums transition cursor-pointer ${
                      selected
                        ? "bg-[#2C4C3B] text-white shadow-xs"
                        : "text-[#524D47] hover:bg-white/70"
                    }`}
                  >
                    {kw.termShort(count, walletLoanPeriod)}
                  </button>
                );
              })}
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
                    kw.periodShortSuffix[walletLoanPeriod],
                    loanSim.totalInstallments,
                    kw.periodPlural[walletLoanPeriod],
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
                    kw.periodShortSuffix[walletLoanPeriod],
                    loanSim.totalInstallments,
                    kw.periodPlural[walletLoanPeriod],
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
                  htmlFor="wallet-pct-charity"
                  className="mb-1 block text-xs font-semibold text-[#524D47]"
                >
                  {kw.shortBuckets.charity} (%)
                </label>
                <input
                  id="wallet-pct-charity"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="1"
                  required
                  value={charityPctDraft}
                  onChange={(e) => setCharityPctDraft(e.target.value)}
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
                  selectedTxRow.isPositive
                    ? "text-[#2C4C3B]"
                    : "text-[#B33A3A]"
                }`}
              >
                {selectedTxRow.isPositive ? "+" : "-"}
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

            {/* 4-Bucket Breakdown Applied */}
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
                      label: kw.shortBuckets.charity,
                      val: selectedTxRow.deltas.charity,
                    },
                    {
                      label: kw.buckets.savings,
                      val: selectedTxRow.deltas.savings,
                    },
                    {
                      label: kw.buckets.spendable,
                      val: selectedTxRow.deltas.spendable,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-xl bg-[#FAF8F5] px-2.5 py-2"
                  >
                    <span className="text-[#524D47]">{item.label}</span>
                    <strong
                      className={`tabular-nums ${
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
