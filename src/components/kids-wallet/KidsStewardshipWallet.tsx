"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  HandHeart,
  HeartHandshake,
  Landmark,
  Loader2,
  PiggyBank,
  Scale,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import {
  addDaysToLocalDate,
  calculateKidsIncomeSplit,
  calculateMiniLoanSimulation,
  roundCents,
  todayLocalDateInput,
} from "@/lib/kidsWallet";
import type {
  KidWallet,
  LoanInstallmentOption,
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

function normalizeWallet(row: KidWallet): KidWallet {
  return {
    ...row,
    tithing_balance: Number(row.tithing_balance) || 0,
    charity_balance: Number(row.charity_balance) || 0,
    savings_balance: Number(row.savings_balance) || 0,
    spendable_balance: Number(row.spendable_balance) || 0,
    tithing_pct: Number(row.tithing_pct) || 10,
    charity_pct: Number(row.charity_pct) || 10,
    savings_pct: Number(row.savings_pct) || 30,
    spendable_pct: Number(row.spendable_pct) || 50,
  };
}

export function KidsStewardshipWallet({
  autoOpenSheet,
}: {
  autoOpenSheet?: "money" | "spend" | "loan" | null;
} = {}) {
  const { language, t, formatCurrency, formatDate } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const { showToast } = useToast();
  const { profile, activeFamily, moduleSettings } = useFamily();
  const autoOpenedRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<KidWallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loans, setLoans] = useState<MiniLoan[]>([]);
  const [payingLoanId, setPayingLoanId] = useState<string | null>(null);

  // - Spend bottom sheet (4 clean steps, no pre-selected price chips)
  const [spendOpen, setSpendOpen] = useState(false);
  const [spendBucket, setSpendBucket] =
    useState<WalletSpendBucket>("spendable");
  const [spendAmount, setSpendAmount] = useState("");
  const [spendItem, setSpendItem] = useState("");
  const [spendDate, setSpendDate] = useState(todayLocalDateInput);
  const [savingSpend, setSavingSpend] = useState(false);

  // + Money bottom sheet (4 clean steps, no pre-selected price chips)
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [incomeSource, setIncomeSource] =
    useState<WalletIncomeSource>("allowance");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeItem, setIncomeItem] = useState("");
  const [incomeDate, setIncomeDate] = useState(todayLocalDateInput);
  const [savingIncome, setSavingIncome] = useState(false);

  // Bank of Mom & Dad Mini-Loan bottom sheet
  const [loanOpen, setLoanOpen] = useState(false);
  const [loanItemName, setLoanItemName] = useState("");
  const [loanAmount, setLoanAmount] = useState("");
  const [loanInstallments, setLoanInstallments] =
    useState<LoanInstallmentOption>(4);
  const [savingLoan, setSavingLoan] = useState(false);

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

      // Ensure the child/member has a wallet row in this household
      let { data: existingWallet } = await supabase
        .from("kid_wallets")
        .select("*")
        .eq("household_id", activeFamily.id)
        .eq("child_user_id", profile.id)
        .maybeSingle();

      if (!existingWallet) {
        const { data: createdWallet, error: createError } = await supabase
          .from("kid_wallets")
          .insert({
            household_id: activeFamily.id,
            child_user_id: profile.id,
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

      const normalized = normalizeWallet(existingWallet as KidWallet);
      setWallet(normalized);

      const [txRes, loansRes] = await Promise.all([
        supabase
          .from("wallet_transactions")
          .select("*")
          .eq("wallet_id", normalized.id)
          .order("transaction_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(10),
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
  }, [activeFamily, profile.id]);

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

  const loanInterestRate = moduleSettings.kids_loan_interest_rate ?? 10;

  const loanSim = useMemo(() => {
    return calculateMiniLoanSimulation(
      Number(loanAmount),
      loanInterestRate,
      loanInstallments
    );
  }, [loanAmount, loanInterestRate, loanInstallments]);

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

    setSavingSpend(true);
    try {
      const supabase = createClient();
      const updatedBalances = {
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
      };

      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update(updatedBalances)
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
      loanInterestRate,
      loanInstallments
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
        installment_amount: sim.weeklyInstallment,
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

  const handlePayWeeklyInstallment = async (loan: MiniLoan) => {
    if (!wallet || !activeFamily) return;
    const installment = roundCents(Number(loan.installment_amount));
    if (installment > wallet.spendable_balance) {
      showToast(kw.insufficientBucketToast, "error");
      return;
    }

    setPayingLoanId(loan.id);
    try {
      const supabase = createClient();
      const nextRemaining = Math.max(0, loan.remaining_installments - 1);
      const nextStatus = nextRemaining === 0 ? "paid" : "active";
      const nextDue =
        nextRemaining === 0
          ? null
          : addDaysToLocalDate(
              loan.next_due_date || todayLocalDateInput(),
              7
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

  if (loading) {
    return <SkeletonCards count={2} />;
  }

  if (!activeFamily || !wallet) {
    return null;
  }

  const firstName =
    (profile.full_name || profile.email).split(" ")[0] || "";
  const walletHeading = firstName
    ? kw.walletPossessive(firstName)
    : kw.myWalletFallback;

  const todayStr = todayLocalDateInput();
  const formatDatePill = (dateStr: string) => {
    if (!dateStr || dateStr === todayStr) return kw.todayPill;
    return formatDate(dateStr, { month: "short", day: "numeric" });
  };

  const stewardshipBuckets = [
    {
      key: "tithing" as const,
      label: `${kw.buckets.tithing} (${wallet.tithing_pct}%)`,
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
    ? formatDate(activeLoan.next_due_date, { weekday: "long" })
    : kw.todayPill;

  return (
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Compact Header: [Child Name]'s Wallet + 3 Pill Buttons */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="truncate font-display text-base font-bold tracking-tight text-[#1A1816] sm:text-lg">
          {walletHeading}
        </h2>
        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2">
          <button
            type="button"
            id="kids-wallet-add-money-btn"
            onClick={openIncomeSheet}
            className="btn-primary rounded-full px-2.5 py-1.5 text-xs sm:px-3.5"
          >
            <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{kw.addMoneyBtn}</span>
          </button>
          <button
            type="button"
            id="kids-wallet-spend-btn"
            onClick={() => openSpendSheet("spendable")}
            className="btn-secondary rounded-full px-2.5 py-1.5 text-xs sm:px-3.5"
          >
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
            <span className="truncate">{kw.spendBtn}</span>
          </button>
          <button
            type="button"
            id="kids-wallet-request-loan-btn"
            onClick={openLoanSheet}
            className="btn-secondary rounded-full px-2.5 py-1.5 text-xs sm:px-3.5"
          >
            <Landmark className="h-3.5 w-3.5 shrink-0 text-[#2C4C3B]" />
            <span className="truncate">{kw.requestLoanBtn}</span>
          </button>
        </div>
      </div>

      {/* Spendable Balance Hero Card */}
      <section className="surface-card rounded-2xl p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
              {kw.spendableHeroLabel}
            </p>
            <p
              className={`mt-0.5 font-display text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${
                wallet.spendable_balance < 0
                  ? "text-[#C45D3E]"
                  : "text-[#2C4C3B]"
              }`}
            >
              {formatCurrency(wallet.spendable_balance)}
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF2ED] text-[#2C4C3B]">
            <Wallet className="h-4.5 w-4.5" />
          </span>
        </div>

        {/* Active Loan Installment Warning Badge */}
        {activeLoan && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#F0CFC4] bg-[#FBF0EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#923D23]">
            <span className="flex min-w-0 items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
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
              onClick={() => void handlePayWeeklyInstallment(activeLoan)}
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

        {/* Pending Loan Request Notice */}
        {!activeLoan && pendingLoan && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-[#EAD9B0] bg-[#FAF4E6] px-2.5 py-1.5 text-[11px] font-semibold text-[#855F1C]">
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

      {/* 2x2 Stewardship Grid */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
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
              className={`surface-card flex flex-col justify-between rounded-2xl p-3 text-left transition sm:p-3.5 ${
                canTap
                  ? "hover:border-black/[0.15] cursor-pointer"
                  : "cursor-default"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.tint}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {"pct" in card && card.pct !== undefined && (
                  <span className="rounded-full bg-[#F3EFE8] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#524D47]">
                    {card.pct}%
                  </span>
                )}
              </div>
              <p className="mt-2 truncate font-display text-xs font-bold text-[#1A1816] sm:text-sm">
                {card.label}
              </p>
              <p className="mt-0.5 font-display text-lg font-bold tracking-tight tabular-nums text-[#1A1816] sm:text-xl">
                {formatCurrency(card.balance)}
              </p>
            </button>
          );
        })}
      </div>

      {/* Recent Activity Strip (Last 3 Transactions) */}
      <section className="surface-card rounded-2xl p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 pb-2">
          <h3 className="font-display text-xs font-bold tracking-wide text-[#524D47] uppercase">
            {kw.recentActivityTitle}
          </h3>
          <span className="text-[10.5px] font-medium text-[#78726A]">
            {Math.min(transactions.length, 3)} / {transactions.length}
          </span>
        </div>

        {transactions.length === 0 ? (
          <p className="rounded-xl bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#78726A]">
            {kw.noTransactionsYet}
          </p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {transactions.slice(0, 3).map((tx) => {
              const isPositive =
                tx.type === "income" || tx.type === "loan_disbursement";
              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#1A1816] sm:text-sm">
                      {tx.item_description}
                    </p>
                    <p className="text-[10.5px] text-[#78726A]">
                      {formatDate(tx.transaction_date, {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-display text-xs font-bold tabular-nums sm:text-sm ${
                      isPositive ? "text-[#2C4C3B]" : "text-[#C45D3E]"
                    }`}
                  >
                    {isPositive ? "+" : "-"}
                    {formatCurrency(Number(tx.amount))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 4-Step - Spend Bottom Sheet (No Pre-Selected Price Presets) */}
      <Modal
        open={spendOpen}
        onClose={() => setSpendOpen(false)}
        title={kw.spendSheetTitle}
      >
        <form
          onSubmit={handleConfirmSpend}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Step 2 & 3 Text/Numeric Inputs Top-Aligned for iOS Keyboard Safety */}
          <div className="min-w-0">
            <label
              htmlFor="kids-spend-amount"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.spendStepAmount}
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

          <div className="min-w-0">
            <label
              htmlFor="kids-spend-item"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.spendStepItemDate}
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
              <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-black/[0.12] bg-[#FAF8F5] px-2.5 py-2 text-xs font-semibold text-[#1A1816] hover:bg-[#F3EFE8]">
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

          {/* Step 1: Choose Where to Pay From (Spendable default, Tithing, Charity) */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {kw.spendStepBucket}
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F3EFE8] p-1">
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
                    className={`flex flex-col items-center rounded-lg px-2 py-1.5 text-center transition cursor-pointer ${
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

          {/* Step 4: Confirm Spend */}
          <button
            type="submit"
            disabled={savingSpend}
            className="btn-primary w-full py-2.5"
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

      {/* 4-Step + Money Bottom Sheet (No Pre-Selected Price Presets) */}
      <Modal
        open={incomeOpen}
        onClose={() => setIncomeOpen(false)}
        title={kw.incomeSheetTitle}
      >
        <form
          onSubmit={handleConfirmIncome}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Step 2 & 3 Top-Aligned for iOS Keyboard Safety */}
          <div className="min-w-0">
            <label
              htmlFor="kids-income-amount"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.incomeStepAmount}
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

          <div className="min-w-0">
            <label
              htmlFor="kids-income-item"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {kw.incomeStepItemDate}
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
              <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-black/[0.12] bg-[#FAF8F5] px-2.5 py-2 text-xs font-semibold text-[#1A1816] hover:bg-[#F3EFE8]">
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

          {/* Step 1: Income Source Pill Selector */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {kw.incomeStepSource}
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#F3EFE8] p-1">
              {INCOME_SOURCES.map((source) => {
                const selected = incomeSource === source;
                return (
                  <button
                    key={source}
                    type="button"
                    onClick={() => setIncomeSource(source)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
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

          {/* Step 4: 1-Line Live Split Preview + Confirm Income */}
          <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-3 py-2 text-center">
            <p className="text-[10px] font-bold tracking-[0.08em] text-[#1F3A2C] uppercase">
              {kw.liveSplitLabel}
            </p>
            <p className="mt-0.5 text-[11.5px] font-semibold tabular-nums text-[#1A1816]">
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
            className="btn-primary w-full py-2.5"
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

      {/* Bank of Mom & Dad Mini-Loan & Practical Reality Check Bottom Sheet */}
      <Modal
        open={loanOpen}
        onClose={() => setLoanOpen(false)}
        title={kw.loanSheetTitle}
      >
        <form
          onSubmit={handleSubmitLoan}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Top-Aligned Inputs for iOS Keyboard Safety */}
          <div className="grid w-full max-w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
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

          {/* 1-Tap Installment Pills: 2 wks | 4 wks | 6 wks | 8 wks */}
          <div className="min-w-0">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#524D47]">
                {kw.loanTermLabel}
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-[#78726A]">
                {loanInterestRate}%{kw.admin.perWeekSuffix}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F3EFE8] p-1">
              {INSTALLMENT_OPTIONS.map((wks) => {
                const selected = loanInstallments === wks;
                return (
                  <button
                    key={wks}
                    type="button"
                    onClick={() => setLoanInstallments(wks)}
                    className={`rounded-lg py-1.5 text-xs font-bold tabular-nums transition cursor-pointer ${
                      selected
                        ? "bg-[#2C4C3B] text-white shadow-xs"
                        : "text-[#524D47] hover:bg-white/70"
                    }`}
                  >
                    {kw.weeksShort(wks)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Practical "Bank Reality Check" Card */}
          <div className="rounded-2xl border border-[#E7E1D8] bg-[#FAF8F5] p-3">
            <div className="flex items-center gap-1.5 pb-2">
              <Scale className="h-3.5 w-3.5 text-[#2C4C3B]" />
              <p className="text-[11px] font-bold tracking-[0.06em] text-[#1A1816] uppercase">
                {kw.realityCheckTitle}
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="rounded-xl border border-[#F0CFC4] bg-[#FBF0EC] px-2.5 py-2">
                <p className="text-[10.5px] font-bold text-[#923D23] uppercase">
                  {kw.borrowNowLabel}
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#1A1816]">
                  {kw.borrowNowLine(
                    formatCurrency(loanSim.weeklyInstallment),
                    loanSim.totalInstallments,
                    formatCurrency(loanSim.totalRepayment),
                    formatCurrency(loanSim.extraInterest)
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-2.5 py-2">
                <p className="text-[10.5px] font-bold text-[#1F3A2C] uppercase">
                  {kw.saveFirstLabel}
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#1A1816]">
                  {kw.saveFirstLine(
                    formatCurrency(loanSim.saveFirstWeekly),
                    loanSim.totalInstallments,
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
            className="btn-primary w-full py-2.5"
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
    </div>
  );
}
