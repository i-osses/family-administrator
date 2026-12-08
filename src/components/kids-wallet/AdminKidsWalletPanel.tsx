"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Landmark,
  Loader2,
  Plus,
  Wallet,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/ToastProvider";
import {
  addLoanPeriodToDate,
  roundCents,
  todayLocalDateInput,
} from "@/lib/kidsWallet";
import {
  collectHouseholdSurnames,
  extractMemberFirstName,
} from "@/lib/memberName";
import { extractSupabaseError } from "@/lib/supabase/errors";
import { getWalletTotalBalance, safeInsertWalletTx } from "@/lib/walletSync";
import type { KidWallet, MiniLoan } from "@/types/database";

export function AdminKidsWalletPanel({
  mode = "full",
}: {
  /** "full" for Family settings screen; "hub-pending" for compact pending-loans card on Hub */
  mode?: "full" | "hub-pending";
}) {
  const { language, t, formatCurrency } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const { showToast } = useToast();
  const { activeFamily, members, moduleSettings, updateModuleSettings } =
    useFamily();

  const [loading, setLoading] = useState(true);
  const [wallets, setWallets] = useState<KidWallet[]>([]);
  const [loans, setLoans] = useState<MiniLoan[]>([]);
  const [busyLoanId, setBusyLoanId] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const [creatingForUserId, setCreatingForUserId] = useState<string | null>(
    null
  );

  const displayedRateDraft =
    rateDraft !== null
      ? rateDraft
      : String(moduleSettings.kids_loan_interest_rate ?? 10);

  const loadAdminData = useCallback(async () => {
    await Promise.resolve();
    if (!activeFamily || !moduleSettings.kids_wallet_enabled) {
      setWallets([]);
      setLoans([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const [walletsRes, loansRes] = await Promise.all([
        supabase
          .from("kid_wallets")
          .select("*")
          .eq("household_id", activeFamily.id),
        supabase
          .from("mini_loans")
          .select("*")
          .eq("household_id", activeFamily.id)
          .in("status", ["pending", "active"])
          .order("created_at", { ascending: false }),
      ]);

      setWallets((walletsRes.data as KidWallet[]) ?? []);
      setLoans((loansRes.data as MiniLoan[]) ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeFamily, moduleSettings.kids_wallet_enabled]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAdminData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAdminData]);

  const householdSurnames = useMemo(
    () => collectHouseholdSurnames(members),
    [members]
  );

  const memberMap = useMemo(
    () =>
      new Map(
        members.map((m) => [
          m.user_id,
          {
            name:
              m.profile?.full_name || m.profile?.email || t.common.unknownMember,
            firstName: extractMemberFirstName(
              m.profile?.full_name,
              m.profile?.email,
              activeFamily?.name,
              t.common.unknownMember,
              householdSurnames
            ),
            avatar: m.profile?.avatar_url,
            role: m.role,
          },
        ])
      ),
    [members, activeFamily?.name, householdSurnames, t.common.unknownMember]
  );

  const walletById = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  const walletByUserId = useMemo(
    () => new Map(wallets.map((w) => [w.child_user_id, w])),
    [wallets]
  );

  const pendingLoans = useMemo(
    () => loans.filter((l) => l.status === "pending"),
    [loans]
  );

  const activeLoansByWallet = useMemo(() => {
    const map = new Map<string, MiniLoan[]>();
    for (const l of loans) {
      if (l.status !== "active") continue;
      const list = map.get(l.wallet_id) ?? [];
      list.push(l);
      map.set(l.wallet_id, list);
    }
    return map;
  }, [loans]);

  const handleSaveInterestRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = roundCents(
      Math.max(0, Math.min(100, Number(displayedRateDraft) || 0))
    );
    setSavingRate(true);
    try {
      await updateModuleSettings({ kids_loan_interest_rate: parsed });
      setRateDraft(null);
      showToast(t.family.modules.savedToast, "success");
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setSavingRate(false);
    }
  };

  const handleCreateWalletForMember = async (userId: string) => {
    if (!activeFamily) return;
    setCreatingForUserId(userId);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("kid_wallets").insert({
        household_id: activeFamily.id,
        child_user_id: userId,
      });
      if (error) throw error;
      await loadAdminData();
    } catch (err) {
      showToast(extractSupabaseError(err, t.errors.generic).message, "error");
    } finally {
      setCreatingForUserId(null);
    }
  };

  const handleApproveLoan = async (loan: MiniLoan) => {
    if (!activeFamily) return;
    const targetWallet = walletById.get(loan.wallet_id);
    if (!targetWallet) return;

    setBusyLoanId(loan.id);
    try {
      const supabase = createClient();
      const principal = roundCents(Number(loan.principal_amount));
      const totalBefore = getWalletTotalBalance(targetWallet);
      const totalAfter = roundCents(totalBefore + principal);
      const nextSpendable = roundCents(
        Number(targetWallet.spendable_balance) + principal
      );
      const nextDueDate = addLoanPeriodToDate(
        todayLocalDateInput(),
        targetWallet.loan_period_type ?? "weekly"
      );

      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          spendable_balance: nextSpendable,
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetWallet.id);

      if (walletError) throw walletError;

      const txOk = await safeInsertWalletTx(supabase, {
        wallet_id: targetWallet.id,
        household_id: activeFamily.id,
        type: "loan_disbursement",
        bucket: "spendable",
        amount: principal,
        source_or_bucket: "spendable",
        item_description: `${kw.loanSheetTitle}: ${loan.item_name}`,
        transaction_date: todayLocalDateInput(),
        tithing_delta: 0,
        fast_offering_delta: 0,
        charity_delta: 0,
        savings_delta: 0,
        investments_delta: 0,
        spendable_delta: principal,
        balance_before: totalBefore,
        balance_after: totalAfter,
      });

      if (!txOk) throw new Error(t.errors.generic);

      const { error: loanError } = await supabase
        .from("mini_loans")
        .update({
          status: "active",
          next_due_date: nextDueDate,
        })
        .eq("id", loan.id);

      if (loanError) throw loanError;

      showToast(kw.loanApprovedToast, "success");
      await loadAdminData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setBusyLoanId(null);
    }
  };

  const handleDeclineLoan = async (loan: MiniLoan) => {
    setBusyLoanId(loan.id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("mini_loans")
        .update({ status: "declined" })
        .eq("id", loan.id);
      if (error) throw error;
      showToast(kw.loanDeclinedToast, "info");
      await loadAdminData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setBusyLoanId(null);
    }
  };

  const handleCollectInstallment = async (loan: MiniLoan) => {
    if (!activeFamily) return;
    const targetWallet = walletById.get(loan.wallet_id);
    if (!targetWallet) return;

    setBusyLoanId(loan.id);
    try {
      const supabase = createClient();
      const installment = roundCents(Number(loan.installment_amount));
      const totalBefore = getWalletTotalBalance(targetWallet);
      const totalAfter = roundCents(totalBefore - installment);
      const nextRemaining = Math.max(0, loan.remaining_installments - 1);
      const nextStatus = nextRemaining === 0 ? "paid" : "active";
      const nextDue =
        nextRemaining === 0
          ? null
          : addLoanPeriodToDate(
              loan.next_due_date || todayLocalDateInput(),
              targetWallet.loan_period_type ?? "weekly"
            );

      const { error: walletError } = await supabase
        .from("kid_wallets")
        .update({
          spendable_balance: roundCents(
            Number(targetWallet.spendable_balance) - installment
          ),
          updated_at: new Date().toISOString(),
        })
        .eq("id", targetWallet.id);

      if (walletError) throw walletError;

      const txOk = await safeInsertWalletTx(supabase, {
        wallet_id: targetWallet.id,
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

      if (!txOk) throw new Error(t.errors.generic);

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
      await loadAdminData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setBusyLoanId(null);
    }
  };

  if (!moduleSettings.kids_wallet_enabled) return null;

  // Compact Hub Banner Mode (only renders when there are pending loan requests)
  if (mode === "hub-pending") {
    if (loading || pendingLoans.length === 0) return null;

    return (
      <section className="surface-card rounded-2xl border-[#EAD9B0] bg-[#FFFDF8] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FAF4E6] text-[#9E7022]">
              <Landmark className="h-3.5 w-3.5" />
            </span>
            <h2 className="font-display text-xs font-bold text-[#1A1816] sm:text-sm">
              {kw.admin.parentHubBannerTitle} ({pendingLoans.length})
            </h2>
          </div>
          <span className="text-[10.5px] font-medium text-[#855F1C]">
            {kw.admin.parentHubBannerSub}
          </span>
        </div>

        <ul className="space-y-2">
          {pendingLoans.map((loan) => {
            const w = walletById.get(loan.wallet_id);
            const child = w ? memberMap.get(w.child_user_id) : null;
            const busy = busyLoanId === loan.id;
            return (
              <li
                key={loan.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#1A1816]">
                    {child?.firstName || t.common.unknownMember} ·{" "}
                    {loan.item_name}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#6B655E]">
                    {formatCurrency(Number(loan.principal_amount))} →{" "}
                    {formatCurrency(Number(loan.installment_amount))}
                    {kw.admin.perWeekSuffix} × {loan.total_installments} (
                    {formatCurrency(Number(loan.total_repayment))})
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeclineLoan(loan)}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2 py-1 text-[11px] font-semibold text-[#524D47] transition hover:bg-[#FDF5F3] hover:text-[#C45D3E] cursor-pointer disabled:opacity-50"
                  >
                    <X className="h-3 w-3" />
                    <span>{kw.admin.declineBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveLoan(loan)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2C4C3B] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#213B2D] cursor-pointer disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    <span>{kw.admin.approveBtn}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  // Full Admin Control Panel inside Family Screen
  return (
    <div className="mt-3 space-y-3 border-t border-black/[0.06] pt-3">
      {/* Default Loan Interest Rate Config (Custom Numeric Input) */}
      <form
        onSubmit={handleSaveInterestRate}
        className="flex flex-col gap-2.5 rounded-xl bg-[#FAF8F5] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <label
            htmlFor="admin-default-loan-rate"
            className="block text-xs font-semibold text-[#1A1816]"
          >
            {kw.admin.interestRateLabel}
          </label>
          <p className="text-[11px] text-[#78726A]">
            {kw.admin.interestRateHint}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative w-24">
            <input
              id="admin-default-loan-rate"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.5"
              required
              value={displayedRateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              className="input-base w-full py-1.5 pr-6 text-right font-semibold tabular-nums"
            />
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs font-semibold text-[#6B655E]">
              %
            </span>
          </div>
          <button
            type="submit"
            disabled={savingRate}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            {savingRate ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              t.common.save
            )}
          </button>
        </div>
      </form>

      {/* Pending Loan Requests */}
      <div>
        <p className="mb-1.5 text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
          {kw.admin.pendingLoansTitle} ({pendingLoans.length})
        </p>

        {loading ? (
          <div className="flex justify-center py-3">
            <Loader2 className="h-4 w-4 animate-spin text-[#78726A]" />
          </div>
        ) : pendingLoans.length === 0 ? (
          <p className="rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs text-[#78726A]">
            {kw.admin.noPendingLoans}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {pendingLoans.map((loan) => {
              const w = walletById.get(loan.wallet_id);
              const child = w ? memberMap.get(w.child_user_id) : null;
              const busy = busyLoanId === loan.id;
              return (
                <li
                  key={loan.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAD9B0] bg-[#FFFDF8] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#1A1816]">
                      {child?.name || t.common.unknownMember} · {loan.item_name}
                    </p>
                    <p className="text-[11px] tabular-nums text-[#6B655E]">
                      {formatCurrency(Number(loan.principal_amount))} ·{" "}
                      {formatCurrency(Number(loan.installment_amount))}
                      {kw.admin.perWeekSuffix} × {loan.total_installments} (
                      {formatCurrency(Number(loan.total_repayment))})
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeclineLoan(loan)}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#524D47] transition hover:bg-[#FDF5F3] hover:text-[#C45D3E] cursor-pointer disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      <span>{kw.admin.declineBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApproveLoan(loan)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#2C4C3B] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#213B2D] cursor-pointer disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      <span>{kw.admin.approveBtn}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Household Wallets Summary */}
      <div>
        <p className="mb-1.5 text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
          {kw.admin.childWalletsTitle}
        </p>

        <ul className="space-y-1.5">
          {members.map((member) => {
            const w = walletByUserId.get(member.user_id);
            const activeMemberLoans = w
              ? (activeLoansByWallet.get(w.id) ?? [])
              : [];
            const displayName =
              member.profile?.full_name ||
              member.profile?.email ||
              t.common.unknownMember;

            return (
              <li
                key={member.id}
                className="rounded-xl border border-black/[0.06] bg-[#FAF8F5] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar
                      src={member.profile?.avatar_url}
                      name={displayName}
                      size="xs"
                    />
                    <span className="truncate text-xs font-bold text-[#1A1816]">
                      {displayName}
                    </span>
                  </div>

                  {w ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#1F3A2C]">
                      <Wallet className="h-3 w-3" />
                      {formatCurrency(Number(w.spendable_balance))}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={creatingForUserId === member.user_id}
                      onClick={() =>
                        void handleCreateWalletForMember(member.user_id)
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-black/[0.09] bg-white px-2 py-1 text-[11px] font-semibold text-[#2C4C3B] transition hover:bg-[#EAF2ED] cursor-pointer disabled:opacity-50"
                    >
                      {creatingForUserId === member.user_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                      <span>{kw.admin.initWalletBtn}</span>
                    </button>
                  )}
                </div>

                {w && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] tabular-nums text-[#6B655E]">
                    <span>
                      {kw.buckets.giving}:{" "}
                      <strong className="text-[#1A1816]">
                        {formatCurrency(
                          roundCents(
                            (Number(w.tithing_balance) || 0) +
                              (Number(w.fast_offering_balance) || 0) +
                              (Number(w.charity_balance) || 0)
                          )
                        )}
                      </strong>
                    </span>
                    <span>
                      {kw.shortBuckets.save}:{" "}
                      <strong className="text-[#1A1816]">
                        {formatCurrency(Number(w.savings_balance) || 0)}
                      </strong>
                    </span>
                    <span>
                      {kw.shortBuckets.invest}:{" "}
                      <strong className="text-[#1A1816]">
                        {formatCurrency(Number(w.investments_balance) || 0)}
                      </strong>
                    </span>
                  </div>
                )}

                {activeMemberLoans.length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {activeMemberLoans.map((loan) => (
                      <div
                        key={loan.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#FBF0EC] px-2 py-1 text-[10.5px] font-semibold text-[#923D23]"
                      >
                        <span className="truncate">
                          {loan.item_name} ·{" "}
                          {kw.admin.activeLoanLabel(
                            loan.remaining_installments,
                            loan.total_installments,
                            formatCurrency(Number(loan.installment_amount))
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={busyLoanId === loan.id}
                          onClick={() => void handleCollectInstallment(loan)}
                          className="shrink-0 rounded bg-[#2C4C3B] px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-50"
                        >
                          {busyLoanId === loan.id
                            ? "..."
                            : kw.admin.collectPaymentBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
