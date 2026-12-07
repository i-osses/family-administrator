"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Edit3,
  HandHeart,
  Landmark,
  Loader2,
  PiggyBank,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import {
  syncBudgetIncomeToWallet,
  syncBudgetSplitsToWallet,
  syncBudgetTxToWallet,
  syncDeleteBudgetIncomeFromWallet,
  syncDeleteBudgetTxFromWallet,
} from "@/lib/walletSync";
import type {
  PersonalBucket,
  PersonalBucketTransaction,
  PersonalBudgetSettings,
  PersonalIncomeEntry,
  PersonalRecurringExpense,
  RecurringFrequency,
} from "@/types/database";

function todayDateInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function roundCents(val: number): number {
  return Math.round(val * 100) / 100;
}

function calculateSplit(
  amount: number,
  tithingPct: number,
  investmentPct: number,
  savingsPct: number
) {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const tithing = roundCents((safeAmount * tithingPct) / 100);
  const investment = roundCents((safeAmount * investmentPct) / 100);
  const savings = roundCents((safeAmount * savingsPct) / 100);
  const freeToSpend = roundCents(
    Math.max(0, safeAmount - tithing - investment - savings)
  );
  return { tithing, investment, savings, freeToSpend };
}

export function PersonalBucketBudget({
  autoOpenIncome = false,
}: {
  autoOpenIncome?: boolean;
} = {}) {
  const { language, t, formatCurrency, formatDate } = useLanguage();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { profile, activeFamily } = useFamily();
  const autoOpenedRef = React.useRef(false);

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<PersonalBudgetSettings>({
    user_id: profile.id,
    tithing_pct: 10,
    investment_pct: 10,
    savings_pct: 10,
    updated_at: "",
  });
  const [incomeEntries, setIncomeEntries] = useState<PersonalIncomeEntry[]>([]);
  const [transactions, setTransactions] = useState<PersonalBucketTransaction[]>(
    []
  );
  const [recurringExpenses, setRecurringExpenses] = useState<
    PersonalRecurringExpense[]
  >([]);
  const [historyTab, setHistoryTab] = useState<"income" | "disbursements">(
    "disbursements"
  );

  // Allocation Settings Modal
  const [splitsOpen, setSplitsOpen] = useState(false);
  const [tithingDraft, setTithingDraft] = useState("10");
  const [investmentDraft, setInvestmentDraft] = useState("10");
  const [savingsDraft, setSavingsDraft] = useState("10");
  const [savingSplits, setSavingSplits] = useState(false);

  // Record Income Modal
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [incomeSource, setIncomeSource] = useState("");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeDate, setIncomeDate] = useState(todayDateInput);
  const [incomeNotes, setIncomeNotes] = useState("");
  const [savingIncome, setSavingIncome] = useState(false);

  // Record Disbursement / Expense Modal
  const [txOpen, setTxOpen] = useState(false);
  const [txBucket, setTxBucket] = useState<PersonalBucket>("free_to_spend");
  const [txTitle, setTxTitle] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDate, setTxDate] = useState(todayDateInput);
  const [txNotes, setTxNotes] = useState("");
  const [savingTx, setSavingTx] = useState(false);

  // Recurring Expense Modal
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] =
    useState<PersonalRecurringExpense | null>(null);
  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recFrequency, setRecFrequency] =
    useState<RecurringFrequency>("monthly");
  const [recBillingDay, setRecBillingDay] = useState("1");
  const [recAutoApply, setRecAutoApply] = useState(false);
  const [savingRecurring, setSavingRecurring] = useState(false);
  const [applyingRecurringId, setApplyingRecurringId] = useState<string | null>(
    null
  );
  const [applyingAllAuto, setApplyingAllAuto] = useState(false);

  const monthKey = useMemo(() => currentMonthKey(), []);
  const todayDayOfMonth = useMemo(() => new Date().getDate(), []);

  const loadPersonalBudget = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    try {
      const supabase = createClient();
      const [settingsRes, incomeRes, txRes, recurringRes] = await Promise.all([
        supabase
          .from("personal_budget_settings")
          .select("*")
          .eq("user_id", profile.id)
          .maybeSingle(),
        supabase
          .from("personal_income_entries")
          .select("*")
          .eq("user_id", profile.id)
          .order("entry_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("personal_bucket_transactions")
          .select("*")
          .eq("user_id", profile.id)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("personal_recurring_expenses")
          .select("*")
          .eq("user_id", profile.id)
          .order("billing_day", { ascending: true }),
      ]);

      if (settingsRes.data) {
        const s = settingsRes.data as PersonalBudgetSettings;
        setSettings({
          ...s,
          tithing_pct: Number(s.tithing_pct),
          investment_pct: Number(s.investment_pct),
          savings_pct: Number(s.savings_pct),
        });
      }
      setIncomeEntries((incomeRes.data as PersonalIncomeEntry[]) ?? []);
      setTransactions((txRes.data as PersonalBucketTransaction[]) ?? []);
      setRecurringExpenses(
        (recurringRes.data as PersonalRecurringExpense[]) ?? []
      );
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPersonalBudget();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPersonalBudget]);

  useEffect(() => {
    if (!autoOpenIncome || autoOpenedRef.current || loading) return;
    autoOpenedRef.current = true;
    const timer = window.setTimeout(() => {
      setIncomeOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoOpenIncome, loading]);

  const freeToSpendPct = useMemo(
    () =>
      roundCents(
        100 -
          (settings.tithing_pct +
            settings.investment_pct +
            settings.savings_pct)
      ),
    [settings]
  );

  // Running bucket balances
  const balances = useMemo(() => {
    const incomeTotals = incomeEntries.reduce(
      (acc, entry) => ({
        tithing: acc.tithing + Number(entry.tithing_amount),
        investment: acc.investment + Number(entry.investment_amount),
        savings: acc.savings + Number(entry.savings_amount),
        free_to_spend: acc.free_to_spend + Number(entry.free_to_spend_amount),
      }),
      { tithing: 0, investment: 0, savings: 0, free_to_spend: 0 }
    );

    const spentTotals = transactions.reduce(
      (acc, tx) => {
        acc[tx.bucket] += Number(tx.amount);
        return acc;
      },
      { tithing: 0, investment: 0, savings: 0, free_to_spend: 0 }
    );

    return {
      tithing: roundCents(incomeTotals.tithing - spentTotals.tithing),
      investment: roundCents(incomeTotals.investment - spentTotals.investment),
      savings: roundCents(incomeTotals.savings - spentTotals.savings),
      free_to_spend: roundCents(
        incomeTotals.free_to_spend - spentTotals.free_to_spend
      ),
    };
  }, [incomeEntries, transactions]);

  const upcomingRecurringTotal = useMemo(() => {
    return roundCents(
      recurringExpenses
        .filter((r) => r.is_active && r.last_paid_month !== monthKey)
        .reduce((sum, r) => sum + Number(r.amount), 0)
    );
  }, [recurringExpenses, monthKey]);

  const dueAutoBills = useMemo(
    () =>
      recurringExpenses.filter(
        (r) =>
          r.is_active &&
          r.auto_apply &&
          r.last_paid_month !== monthKey &&
          r.billing_day <= todayDayOfMonth
      ),
    [recurringExpenses, monthKey, todayDayOfMonth]
  );

  const netAfterRecurring = roundCents(
    balances.free_to_spend - upcomingRecurringTotal
  );

  const liveIncomeSplit = useMemo(() => {
    const parsed = Number(incomeAmount);
    return calculateSplit(
      parsed,
      settings.tithing_pct,
      settings.investment_pct,
      settings.savings_pct
    );
  }, [incomeAmount, settings]);

  const openSplitsModal = () => {
    setTithingDraft(String(settings.tithing_pct));
    setInvestmentDraft(String(settings.investment_pct));
    setSavingsDraft(String(settings.savings_pct));
    setSplitsOpen(true);
  };

  const handleSaveSplits = async (e: React.FormEvent) => {
    e.preventDefault();
    const tPct = Number(tithingDraft);
    const iPct = Number(investmentDraft);
    const sPct = Number(savingsDraft);

    if (
      !Number.isFinite(tPct) ||
      !Number.isFinite(iPct) ||
      !Number.isFinite(sPct) ||
      tPct < 0 ||
      iPct < 0 ||
      sPct < 0
    ) {
      showToast(t.mySpace.budget.totalExceedsHundredError, "error");
      return;
    }

    if (tPct + iPct + sPct > 100) {
      showToast(t.mySpace.budget.totalExceedsHundredError, "error");
      return;
    }

    setSavingSplits(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("personal_budget_settings").upsert(
        {
          user_id: profile.id,
          tithing_pct: tPct,
          investment_pct: iPct,
          savings_pct: sPct,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
      if (error) throw error;

      await syncBudgetSplitsToWallet(
        supabase,
        activeFamily?.id,
        profile.id,
        tPct,
        iPct,
        sPct
      );

      setSettings({
        user_id: profile.id,
        tithing_pct: tPct,
        investment_pct: iPct,
        savings_pct: sPct,
        updated_at: new Date().toISOString(),
      });
      setSplitsOpen(false);
      showToast(t.mySpace.budget.splitsSavedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingSplits(false);
    }
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(incomeAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      showToast(t.budget.invalidAmountError, "error");
      return;
    }
    if (!incomeSource.trim()) return;

    const split = calculateSplit(
      amountNum,
      settings.tithing_pct,
      settings.investment_pct,
      settings.savings_pct
    );

    setSavingIncome(true);
    try {
      const supabase = createClient();
      const { data: createdEntry, error } = await supabase
        .from("personal_income_entries")
        .insert({
          user_id: profile.id,
          source: incomeSource.trim(),
          amount: roundCents(amountNum),
          tithing_pct: settings.tithing_pct,
          investment_pct: settings.investment_pct,
          savings_pct: settings.savings_pct,
          tithing_amount: split.tithing,
          investment_amount: split.investment,
          savings_amount: split.savings,
          free_to_spend_amount: split.freeToSpend,
          entry_date: incomeDate,
          notes: incomeNotes.trim() || null,
        })
        .select("*")
        .single();
      if (error) throw error;

      if (createdEntry) {
        await syncBudgetIncomeToWallet(
          supabase,
          activeFamily?.id,
          profile.id,
          createdEntry as PersonalIncomeEntry
        );
      }

      setIncomeOpen(false);
      setIncomeSource("");
      setIncomeAmount("");
      setIncomeNotes("");
      setIncomeDate(todayDateInput());
      showToast(t.mySpace.budget.incomeSavedToast, "success");
      await loadPersonalBudget();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingIncome(false);
    }
  };

  const openDisbursementModal = (bucket: PersonalBucket) => {
    setTxBucket(bucket);
    setTxTitle("");
    setTxAmount("");
    setTxDate(todayDateInput());
    setTxNotes("");
    setTxOpen(true);
  };

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(txAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      showToast(t.budget.invalidAmountError, "error");
      return;
    }
    if (!txTitle.trim()) return;

    setSavingTx(true);
    try {
      const supabase = createClient();
      const { data: createdTx, error } = await supabase
        .from("personal_bucket_transactions")
        .insert({
          user_id: profile.id,
          bucket: txBucket,
          title: txTitle.trim(),
          amount: roundCents(amountNum),
          transaction_date: txDate,
          notes: txNotes.trim() || null,
        })
        .select("*")
        .single();
      if (error) throw error;

      if (createdTx) {
        await syncBudgetTxToWallet(
          supabase,
          activeFamily?.id,
          profile.id,
          createdTx as PersonalBucketTransaction
        );
      }

      setTxOpen(false);
      showToast(t.mySpace.budget.disbursementSavedToast, "success");
      await loadPersonalBudget();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingTx(false);
    }
  };

  const openRecurringModal = (item?: PersonalRecurringExpense) => {
    if (item) {
      setEditingRecurring(item);
      setRecTitle(item.title);
      setRecAmount(String(item.amount));
      setRecFrequency(item.frequency);
      setRecBillingDay(String(item.billing_day));
      setRecAutoApply(item.auto_apply);
    } else {
      setEditingRecurring(null);
      setRecTitle("");
      setRecAmount("");
      setRecFrequency("monthly");
      setRecBillingDay("1");
      setRecAutoApply(false);
    }
    setRecurringOpen(true);
  };

  const handleSaveRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(recAmount);
    const dayNum = Math.min(31, Math.max(1, Math.round(Number(recBillingDay) || 1)));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      showToast(t.budget.invalidAmountError, "error");
      return;
    }
    if (!recTitle.trim()) return;

    setSavingRecurring(true);
    try {
      const supabase = createClient();
      const payload = {
        user_id: profile.id,
        title: recTitle.trim(),
        amount: roundCents(amountNum),
        frequency: recFrequency,
        billing_day: dayNum,
        auto_apply: recAutoApply,
        is_active: true,
      };

      if (editingRecurring) {
        const { error } = await supabase
          .from("personal_recurring_expenses")
          .update(payload)
          .eq("id", editingRecurring.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("personal_recurring_expenses")
          .insert(payload);
        if (error) throw error;
      }

      setRecurringOpen(false);
      showToast(t.mySpace.budget.recurringSavedToast, "success");
      await loadPersonalBudget();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingRecurring(false);
    }
  };

  const handleMarkRecurringPaid = async (item: PersonalRecurringExpense) => {
    setApplyingRecurringId(item.id);
    try {
      const supabase = createClient();
      const { data: createdTx, error: txError } = await supabase
        .from("personal_bucket_transactions")
        .insert({
          user_id: profile.id,
          bucket: "free_to_spend",
          title: item.title,
          amount: roundCents(Number(item.amount)),
          transaction_date: todayDateInput(),
          recurring_expense_id: item.id,
        })
        .select("*")
        .single();
      if (txError) throw txError;

      const { error: updateError } = await supabase
        .from("personal_recurring_expenses")
        .update({ last_paid_month: monthKey })
        .eq("id", item.id);
      if (updateError) throw updateError;

      if (createdTx) {
        await syncBudgetTxToWallet(
          supabase,
          activeFamily?.id,
          profile.id,
          createdTx as PersonalBucketTransaction
        );
      }

      showToast(t.mySpace.budget.recurringPaidToast, "success");
      await loadPersonalBudget();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setApplyingRecurringId(null);
    }
  };

  const handleApplyDueAutoBills = async () => {
    if (dueAutoBills.length === 0) return;
    setApplyingAllAuto(true);
    try {
      const supabase = createClient();
      const todayStr = todayDateInput();
      const txPayload = dueAutoBills.map((bill) => ({
        user_id: profile.id,
        bucket: "free_to_spend" as const,
        title: bill.title,
        amount: roundCents(Number(bill.amount)),
        transaction_date: todayStr,
        recurring_expense_id: bill.id,
      }));

      const { data: createdTxs, error: txErr } = await supabase
        .from("personal_bucket_transactions")
        .insert(txPayload)
        .select("*");
      if (txErr) throw txErr;

      const { error: updErr } = await supabase
        .from("personal_recurring_expenses")
        .update({ last_paid_month: monthKey })
        .in(
          "id",
          dueAutoBills.map((b) => b.id)
        );
      if (updErr) throw updErr;

      if (createdTxs) {
        for (const row of createdTxs as PersonalBucketTransaction[]) {
          await syncBudgetTxToWallet(
            supabase,
            activeFamily?.id,
            profile.id,
            row
          );
        }
      }

      showToast(t.mySpace.budget.appliedAutoBillsToast, "success");
      await loadPersonalBudget();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setApplyingAllAuto(false);
    }
  };

  const handleDeleteIncome = async (id: string) => {
    const ok = await confirm({
      title: t.common.delete,
      message: t.mySpace.budget.confirmDeleteIncome,
      destructive: true,
    });
    if (!ok) return;
    const existing = incomeEntries.find((entry) => entry.id === id);
    const supabase = createClient();
    const { error } = await supabase
      .from("personal_income_entries")
      .delete()
      .eq("id", id);
    if (error) {
      showToast(error.message, "error");
      return;
    }
    if (existing) {
      await syncDeleteBudgetIncomeFromWallet(
        supabase,
        activeFamily?.id,
        profile.id,
        existing
      );
    }
    showToast(t.mySpace.budget.incomeDeletedToast, "success");
    await loadPersonalBudget();
  };

  const handleDeleteTx = async (id: string) => {
    const ok = await confirm({
      title: t.common.delete,
      message: t.mySpace.budget.confirmDeleteTx,
      destructive: true,
    });
    if (!ok) return;
    const existing = transactions.find((tx) => tx.id === id);
    const supabase = createClient();
    const { error } = await supabase
      .from("personal_bucket_transactions")
      .delete()
      .eq("id", id);
    if (error) {
      showToast(error.message, "error");
      return;
    }
    if (existing) {
      await syncDeleteBudgetTxFromWallet(
        supabase,
        activeFamily?.id,
        profile.id,
        existing
      );
    }
    showToast(t.mySpace.budget.disbursementDeletedToast, "success");
    await loadPersonalBudget();
  };

  const handleDeleteRecurring = async (id: string) => {
    const ok = await confirm({
      title: t.common.delete,
      message: t.mySpace.budget.confirmDeleteRecurring,
      destructive: true,
    });
    if (!ok) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("personal_recurring_expenses")
      .delete()
      .eq("id", id);
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast(t.mySpace.budget.recurringDeletedToast, "success");
    await loadPersonalBudget();
  };

  const draftFreeToSpendPct = useMemo(() => {
    const tVal = Number(tithingDraft) || 0;
    const iVal = Number(investmentDraft) || 0;
    const sVal = Number(savingsDraft) || 0;
    return roundCents(100 - (tVal + iVal + sVal));
  }, [tithingDraft, investmentDraft, savingsDraft]);

  if (loading) {
    return <SkeletonCards count={4} />;
  }

  const bucketCards: {
    key: PersonalBucket;
    pct: number;
    balance: number;
    icon: React.ComponentType<{ className?: string }>;
    tint: string;
    barColor: string;
    actionLabel: string;
    reserves?: number;
  }[] = [
    {
      key: "tithing",
      pct: settings.tithing_pct,
      balance: balances.tithing,
      icon: HandHeart,
      tint: "bg-[#FAF4E6] text-[#9E7022]",
      barColor: "#C4943A",
      actionLabel: t.mySpace.budget.quickPayTithing,
    },
    {
      key: "investment",
      pct: settings.investment_pct,
      balance: balances.investment,
      icon: Landmark,
      tint: "bg-[#EBF2F8] text-[#3B6998]",
      barColor: "#3B6998",
      actionLabel: t.mySpace.budget.quickInvest,
    },
    {
      key: "savings",
      pct: settings.savings_pct,
      balance: balances.savings,
      icon: PiggyBank,
      tint: "bg-[#EAF2ED] text-[#2C4C3B]",
      barColor: "#2C4C3B",
      actionLabel: t.mySpace.budget.recordDisbursement,
    },
    {
      key: "free_to_spend",
      pct: freeToSpendPct,
      balance: balances.free_to_spend,
      icon: Wallet,
      tint: "bg-[#FBF0EC] text-[#C45D3E]",
      barColor: "#C45D3E",
      actionLabel: t.mySpace.budget.quickSpend,
      reserves: upcomingRecurringTotal,
    },
  ];

  const reservesLabel = language === "es" ? "Reservas" : "Reserves";
  const safeToSpendLabel =
    language === "es" ? "Seguro para gastar" : "Safe to Spend";

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Single Horizontal Action Row: + Income | - Expense | Allocation */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          id="record-personal-income-btn"
          onClick={() => setIncomeOpen(true)}
          className="btn-primary px-2.5 py-2 text-xs sm:text-sm"
        >
          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {language === "es" ? "+ Ingreso" : "+ Income"}
          </span>
        </button>
        <button
          type="button"
          id="record-bucket-disbursement-btn"
          onClick={() => openDisbursementModal("free_to_spend")}
          className="btn-secondary px-2.5 py-2 text-xs sm:text-sm"
        >
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
          <span className="truncate">
            {language === "es" ? "- Gasto" : "- Expense"}
          </span>
        </button>
        <button
          type="button"
          id="configure-bucket-splits-btn"
          onClick={openSplitsModal}
          className="btn-secondary px-2.5 py-2 text-xs sm:text-sm"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#2C4C3B]" />
          <span className="truncate">
            {language === "es" ? "Reparto" : "Allocation"}
          </span>
        </button>
      </div>

      {/* Safe-to-Spend Hero Card + Live 4-Bucket Multi-Color Stacked Progress Bar */}
      <section className="surface-card rounded-2xl p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
              {safeToSpendLabel} · {t.mySpace.budget.buckets.free_to_spend}
            </p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p
                className={`font-display text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                  netAfterRecurring < 0 ? "text-[#C45D3E]" : "text-[#2C4C3B]"
                }`}
              >
                {formatCurrency(netAfterRecurring)}
              </p>
              <span className="text-[11px] font-medium tabular-nums text-[#78726A]">
                {reservesLabel}: -{formatCurrency(upcomingRecurringTotal)}
              </span>
            </div>
          </div>

          {dueAutoBills.length > 0 ? (
            <button
              type="button"
              onClick={() => void handleApplyDueAutoBills()}
              disabled={applyingAllAuto}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EAF2ED] px-2.5 py-1 text-[11px] font-semibold text-[#1F3A2C] transition hover:bg-[#DCE9E1] cursor-pointer disabled:opacity-60"
            >
              {applyingAllAuto ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>
                {language === "es" ? "Aplicar" : "Apply"} ({dueAutoBills.length})
              </span>
            </button>
          ) : (
            <span className="shrink-0 rounded-full bg-[#F3EFE8] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#524D47]">
              {formatCurrency(balances.free_to_spend)}
            </span>
          )}
        </div>

        {/* Multi-Color Stacked Allocation Bar */}
        <div className="mt-2.5">
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE6]"
            role="img"
            aria-label={t.mySpace.budget.splitsModalTitle}
          >
            {bucketCards.map((b) => (
              <div
                key={b.key}
                style={{
                  width: `${Math.max(0, b.pct)}%`,
                  backgroundColor: b.barColor,
                }}
                className="h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full"
                title={`${t.mySpace.budget.buckets[b.key]} ${b.pct}%`}
              />
            ))}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10.5px] font-medium text-[#524D47]">
            {bucketCards.map((b) => (
              <span
                key={b.key}
                className="inline-flex items-center gap-1 tabular-nums"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: b.barColor }}
                />
                <span className="truncate">
                  {t.mySpace.budget.buckets[b.key]} {b.pct}%
                </span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2x2 Strategic Bucket Grid */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {bucketCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => openDisbursementModal(card.key)}
              className="surface-interactive flex flex-col justify-between rounded-2xl p-3 text-left sm:p-3.5 cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.tint}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="rounded-full bg-[#F3EFE8] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[#524D47]">
                    {card.pct}%
                  </span>
                </div>

                <h3 className="mt-2 truncate font-display text-xs font-bold text-[#1A1816] sm:text-sm">
                  {t.mySpace.budget.buckets[card.key]}
                </h3>

                <p
                  className={`mt-0.5 font-display text-lg font-bold tracking-tight tabular-nums sm:text-xl ${
                    card.balance < 0 ? "text-[#C45D3E]" : "text-[#1A1816]"
                  }`}
                >
                  {formatCurrency(card.balance)}
                </p>
              </div>

              <div className="mt-2 flex items-center justify-between gap-1 border-t border-black/[0.05] pt-1.5 text-[10.5px]">
                {card.key === "free_to_spend" ? (
                  <span className="truncate font-medium tabular-nums text-[#C45D3E]">
                    {reservesLabel}: {formatCurrency(upcomingRecurringTotal)}
                  </span>
                ) : (
                  <span className="truncate font-medium text-[#78726A]">
                    {card.actionLabel}
                  </span>
                )}
                <ArrowUpRight className="h-3 w-3 shrink-0 text-[#8A837A]" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Recurring Expenses & Ledger Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recurring Expenses & Subscriptions */}
        <section className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4.5 w-4.5 text-[#2D5A47]" />
                <h3 className="font-display text-base font-bold text-[#1C1917]">
                  {t.mySpace.budget.recurringTitle}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-[#6B655E]">
                {t.mySpace.budget.recurringSubtitle}
              </p>
            </div>
            <button
              type="button"
              id="add-recurring-expense-btn"
              onClick={() => openRecurringModal()}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#E9F2EE] px-3 py-1.5 text-xs font-semibold text-[#234738] transition hover:bg-[#D8EAE2] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.common.create}</span>
            </button>
          </div>

          <div className="mt-4">
            {recurringExpenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DFD8CE] bg-[#FAF8F5] p-6 text-center">
                <p className="text-xs leading-relaxed text-[#6B655E]">
                  {t.mySpace.budget.noRecurringYet}
                </p>
                <button
                  type="button"
                  onClick={() => openRecurringModal()}
                  className="btn-secondary mt-3 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.mySpace.budget.addRecurring}</span>
                </button>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {recurringExpenses.map((bill) => {
                  const isPaidThisMonth = bill.last_paid_month === monthKey;
                  const isBusy = applyingRecurringId === bill.id;
                  return (
                    <li
                      key={bill.id}
                      className="rounded-xl border border-[#EFEAE2] bg-[#FAF8F5]/75 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1C1917]">
                            {bill.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#78716C]">
                            {t.mySpace.budget.frequencies[bill.frequency]} ·{" "}
                            {t.mySpace.budget.dueDayPrefix} {bill.billing_day}
                            {bill.auto_apply ? " · Auto" : ""}
                          </p>
                        </div>
                        <span className="shrink-0 font-display text-sm font-bold tabular-nums text-[#1C1917]">
                          {formatCurrency(Number(bill.amount))}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        {isPaidThisMonth ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F2EE] px-2.5 py-1 text-[11px] font-semibold text-[#234738]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{t.mySpace.budget.paidThisMonth}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkRecurringPaid(bill)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2D5A47] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#234738] cursor-pointer disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            <span>{t.mySpace.budget.markPaid}</span>
                          </button>
                        )}

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openRecurringModal(bill)}
                            className="rounded-lg p-1 text-[#78716C] transition hover:bg-white hover:text-[#1C1917] cursor-pointer"
                            aria-label={t.common.edit}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRecurring(bill.id)}
                            className="rounded-lg p-1 text-[#78716C] transition hover:bg-[#FDF5F3] hover:text-[#C86D51] cursor-pointer"
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Personal Ledger History */}
        <section className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#1C1917]">
              {t.mySpace.budget.recentActivityTitle}
            </h3>

            <div className="inline-flex rounded-lg border border-[#DFD8CE] bg-[#F4F0EA] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setHistoryTab("disbursements")}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  historyTab === "disbursements"
                    ? "bg-white text-[#1C1917] shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                {t.mySpace.budget.disbursementsTab}
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab("income")}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  historyTab === "income"
                    ? "bg-white text-[#1C1917] shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                {t.mySpace.budget.incomeHistoryTab}
              </button>
            </div>
          </div>

          <div className="mt-4">
            {historyTab === "income" ? (
              incomeEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#DFD8CE] bg-[#FAF8F5] py-10 text-center text-xs text-[#6B655E]">
                  {t.mySpace.budget.noIncomeYet}
                </p>
              ) : (
                <ul className="divide-y divide-[#EFEAE2]">
                  {incomeEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1C1917]">
                            {entry.source}
                          </p>
                          <p className="mt-0.5 text-xs text-[#78716C]">
                            {formatDate(entry.entry_date)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-display text-sm font-bold tabular-nums text-[#2D5A47]">
                            +{formatCurrency(Number(entry.amount))}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteIncome(entry.id)}
                            className="rounded-lg p-1 text-[#78716C] transition hover:bg-[#FDF5F3] hover:text-[#C86D51] cursor-pointer"
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                        <span className="rounded-lg bg-[#FAF4E6] px-2 py-1 tabular-nums text-[#855F1C]">
                          {t.mySpace.budget.buckets.tithing}:{" "}
                          {formatCurrency(Number(entry.tithing_amount))}
                        </span>
                        <span className="rounded-lg bg-[#EBF2F8] px-2 py-1 tabular-nums text-[#284D72]">
                          {t.mySpace.budget.buckets.investment}:{" "}
                          {formatCurrency(Number(entry.investment_amount))}
                        </span>
                        <span className="rounded-lg bg-[#E9F2EE] px-2 py-1 tabular-nums text-[#234738]">
                          {t.mySpace.budget.buckets.savings}:{" "}
                          {formatCurrency(Number(entry.savings_amount))}
                        </span>
                        <span className="rounded-lg bg-[#FBF0EC] px-2 py-1 tabular-nums text-[#9A4B33]">
                          {t.mySpace.budget.buckets.free_to_spend}:{" "}
                          {formatCurrency(Number(entry.free_to_spend_amount))}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : transactions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#DFD8CE] bg-[#FAF8F5] py-10 text-center text-xs text-[#6B655E]">
                {t.mySpace.budget.noDisbursementsYet}
              </p>
            ) : (
              <ul className="divide-y divide-[#EFEAE2]">
                {transactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F4F0EA] px-2 py-0.5 text-[11px] font-semibold text-[#57534E]">
                          {t.mySpace.budget.buckets[tx.bucket]}
                        </span>
                        <span className="text-xs text-[#78716C]">
                          {formatDate(tx.transaction_date)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[#1C1917]">
                        {tx.title}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-display text-sm font-bold tabular-nums text-[#C86D51]">
                        -{formatCurrency(Number(tx.amount))}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTx(tx.id)}
                        className="rounded-lg p-1 text-[#78716C] transition hover:bg-[#FDF5F3] hover:text-[#C86D51] cursor-pointer"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Modal 1: Bucket Allocation Percentages */}
      <Modal
        open={splitsOpen}
        onClose={() => setSplitsOpen(false)}
        title={t.mySpace.budget.splitsModalTitle}
        subtitle={t.mySpace.budget.splitsModalSubtitle}
      >
        <form
          onSubmit={handleSaveSplits}
          className="box-border w-full max-w-full min-w-0 space-y-4"
        >
          <div className="grid w-full max-w-full grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="min-w-0">
              <label
                htmlFor="split-tithing-input"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.buckets.tithing} (%)
              </label>
              <input
                id="split-tithing-input"
                type="number"
                min={10}
                max={80}
                step="0.5"
                required
                value={tithingDraft}
                onChange={(e) => setTithingDraft(e.target.value)}
                className="input-base tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label
                htmlFor="split-investment-input"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.buckets.investment} (%)
              </label>
              <input
                id="split-investment-input"
                type="number"
                min={10}
                max={80}
                step="0.5"
                required
                value={investmentDraft}
                onChange={(e) => setInvestmentDraft(e.target.value)}
                className="input-base tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label
                htmlFor="split-savings-input"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.buckets.savings} (%)
              </label>
              <input
                id="split-savings-input"
                type="number"
                min={10}
                max={80}
                step="0.5"
                required
                value={savingsDraft}
                onChange={(e) => setSavingsDraft(e.target.value)}
                className="input-base tabular-nums"
              />
            </div>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border p-3.5 text-sm ${
              draftFreeToSpendPct < 0
                ? "border-[#F1C9BE] bg-[#FDF5F3] text-[#8F3A24]"
                : "border-[#D4E3DC] bg-[#F4FAF7] text-[#234738]"
            }`}
          >
            <span className="font-semibold">
              {t.mySpace.budget.buckets.free_to_spend}
            </span>
            <span className="font-display text-base font-bold tabular-nums">
              {draftFreeToSpendPct}%
            </span>
          </div>

          <div className="grid w-full max-w-full grid-cols-2 gap-2.5 pt-2 sm:flex sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setSplitsOpen(false)}
              className="btn-secondary w-full sm:w-auto"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingSplits || draftFreeToSpendPct < 0}
              className="btn-primary w-full sm:w-auto"
            >
              {savingSplits ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Record Personal Income (Auto-Split) */}
      <Modal
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        title={t.mySpace.budget.incomeModalTitle}
      >
        <form
          onSubmit={handleSaveIncome}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Text/Amount Inputs at Top (iOS Keyboard Safe) */}
          <div className="grid w-full max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="personal-income-amount"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.incomeAmountLabel} (USD)
              </label>
              <input
                id="personal-income-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={incomeAmount}
                onChange={(e) => setIncomeAmount(e.target.value)}
                placeholder="0.00"
                className="input-base font-display font-bold tabular-nums"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="personal-income-source"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.incomeSourceLabel}
              </label>
              <input
                id="personal-income-source"
                type="text"
                required
                value={incomeSource}
                onChange={(e) => setIncomeSource(e.target.value)}
                placeholder={t.mySpace.budget.incomeSourcePlaceholder}
                className="input-base"
              />
            </div>
          </div>

          {/* Live 4-Bucket Dollar Split Preview */}
          <div className="rounded-xl border border-[#ECE7DE] bg-[#FAF8F5] p-3">
            <p className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
              {t.mySpace.budget.splitPreviewTitle}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
              <div className="flex items-center justify-between gap-1 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.06]">
                <span className="truncate text-[#524D47]">
                  {t.mySpace.budget.buckets.tithing} ({settings.tithing_pct}%)
                </span>
                <strong className="shrink-0 tabular-nums text-[#9E7022]">
                  {formatCurrency(liveIncomeSplit.tithing)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-1 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.06]">
                <span className="truncate text-[#524D47]">
                  {t.mySpace.budget.buckets.investment} ({settings.investment_pct}%)
                </span>
                <strong className="shrink-0 tabular-nums text-[#3B6998]">
                  {formatCurrency(liveIncomeSplit.investment)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-1 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.06]">
                <span className="truncate text-[#524D47]">
                  {t.mySpace.budget.buckets.savings} ({settings.savings_pct}%)
                </span>
                <strong className="shrink-0 tabular-nums text-[#2C4C3B]">
                  {formatCurrency(liveIncomeSplit.savings)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-1 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-black/[0.06]">
                <span className="truncate text-[#524D47]">
                  {t.mySpace.budget.buckets.free_to_spend} ({freeToSpendPct}%)
                </span>
                <strong className="shrink-0 tabular-nums text-[#C45D3E]">
                  {formatCurrency(liveIncomeSplit.freeToSpend)}
                </strong>
              </div>
            </div>
          </div>

          <div className="grid w-full max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="personal-income-date"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.budget.dateLabel}
              </label>
              <input
                id="personal-income-date"
                type="date"
                required
                value={incomeDate}
                onChange={(e) => setIncomeDate(e.target.value)}
                className="input-base w-full min-w-0 max-w-full box-border"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="personal-income-notes"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.budget.descriptionLabel}{" "}
                <span className="font-normal text-[#A8A29E]">
                  ({t.common.optional})
                </span>
              </label>
              <input
                id="personal-income-notes"
                type="text"
                value={incomeNotes}
                onChange={(e) => setIncomeNotes(e.target.value)}
                className="input-base"
              />
            </div>
          </div>

          <div className="grid w-full max-w-full grid-cols-2 gap-2.5 pt-1 sm:flex sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setIncomeOpen(false)}
              className="btn-secondary w-full sm:w-auto"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingIncome}
              className="btn-primary w-full sm:w-auto"
            >
              {savingIncome ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Record Bucket Disbursement / Expense */}
      <Modal
        open={txOpen}
        onClose={() => setTxOpen(false)}
        title={t.mySpace.budget.disbursementModalTitle}
      >
        <form
          onSubmit={handleSaveTransaction}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Text & Amount Inputs at Top (iOS Keyboard Safe) */}
          <div className="grid w-full max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="bucket-tx-title"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.disbursementTitleLabel}
              </label>
              <input
                id="bucket-tx-title"
                type="text"
                required
                value={txTitle}
                onChange={(e) => setTxTitle(e.target.value)}
                placeholder={t.mySpace.budget.disbursementTitlePlaceholder}
                className="input-base"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="bucket-tx-amount"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.budget.amountLabel} (USD)
              </label>
              <input
                id="bucket-tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                className="input-base tabular-nums"
              />
            </div>
          </div>

          {/* Interactive 2x2 Bucket Selector */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#57534E]">
              {t.mySpace.budget.disbursementBucketLabel}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {bucketCards.map((b) => {
                const selected = txBucket === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setTxBucket(b.key)}
                    className={`flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                      selected
                        ? "border-[#2C4C3B] bg-[#EAF2ED] font-semibold text-[#1F3A2C]"
                        : "border-[#E7E1D8] bg-[#FAF8F5] text-[#524D47]"
                    }`}
                  >
                    <span className="truncate">
                      {t.mySpace.budget.buckets[b.key]}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums">
                      {formatCurrency(b.balance)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="bucket-tx-date"
              className="mb-1 block text-xs font-semibold text-[#57534E]"
            >
              {t.budget.dateLabel}
            </label>
            <input
              id="bucket-tx-date"
              type="date"
              required
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-base w-full min-w-0 max-w-full box-border"
            />
          </div>

          <div className="grid w-full max-w-full grid-cols-2 gap-2.5 pt-1 sm:flex sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setTxOpen(false)}
              className="btn-secondary w-full sm:w-auto"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingTx}
              className="btn-primary w-full sm:w-auto"
            >
              {savingTx ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 4: Add / Edit Recurring Expense (with 7-Column Tap Grid 1–31 for Day of Month) */}
      <Modal
        open={recurringOpen}
        onClose={() => setRecurringOpen(false)}
        title={
          editingRecurring
            ? t.mySpace.budget.editRecurring
            : t.mySpace.budget.addRecurring
        }
      >
        <form
          onSubmit={handleSaveRecurring}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Text & Amount Inputs at Top (iOS Keyboard Safe) */}
          <div className="grid w-full max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="recurring-title-input"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.mySpace.budget.recurringNameLabel}
              </label>
              <input
                id="recurring-title-input"
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder={t.mySpace.budget.recurringNamePlaceholder}
                className="input-base"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="recurring-amount-input"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                {t.budget.amountLabel} (USD)
              </label>
              <input
                id="recurring-amount-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                placeholder="0.00"
                className="input-base tabular-nums"
              />
            </div>
          </div>

          {/* Compact Frequency Selector */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#57534E]">
              {t.mySpace.budget.frequencyLabel}
            </span>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F3EFE8] p-1">
              {(
                ["monthly", "biweekly", "weekly", "yearly"] as RecurringFrequency[]
              ).map((freq) => (
                <button
                  key={freq}
                  type="button"
                  onClick={() => setRecFrequency(freq)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    recFrequency === freq
                      ? "bg-white text-[#2C4C3B] shadow-xs"
                      : "text-[#6B655E]"
                  }`}
                >
                  {t.mySpace.budget.frequencies[freq]}
                </button>
              ))}
            </div>
          </div>

          {/* 7-Column Tap Grid (1–31) — Never Opens Keyboard on iOS */}
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#57534E]">
                {t.mySpace.budget.billingDayLabel}
              </span>
              <span className="rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#1F3A2C]">
                {t.mySpace.budget.dueDayPrefix} {recBillingDay}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label={t.mySpace.budget.billingDayLabel}
              className="grid grid-cols-7 gap-1 rounded-xl border border-[#ECE7DE] bg-[#FAF8F5] p-1.5"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                const selected = Number(recBillingDay) === day;
                return (
                  <button
                    key={day}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setRecBillingDay(String(day))}
                    className={`flex h-7 w-full items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition cursor-pointer ${
                      selected
                        ? "bg-[#2C4C3B] text-white shadow-xs"
                        : "bg-white text-[#524D47] hover:bg-[#EAF2ED] hover:text-[#1F3A2C]"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#EFEAE2] bg-[#FAF8F5] p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={recAutoApply}
              onChange={(e) => setRecAutoApply(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#D5CDC1] accent-[#2C4C3B]"
            />
            <span className="min-w-0 text-xs">
              <span className="block font-semibold text-[#1A1816]">
                {t.mySpace.budget.autoApplyLabel}
              </span>
              <span className="mt-0.5 block text-[11px] text-[#6B655E]">
                {t.mySpace.budget.autoApplyHint}
              </span>
            </span>
          </label>

          <div className="grid w-full max-w-full grid-cols-2 gap-2.5 pt-1 sm:flex sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setRecurringOpen(false)}
              className="btn-secondary w-full sm:w-auto"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingRecurring}
              className="btn-primary w-full sm:w-auto"
            >
              {savingRecurring ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
