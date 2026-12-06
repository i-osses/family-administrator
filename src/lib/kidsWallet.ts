import type { LoanInstallmentOption } from "@/types/database";

export function roundCents(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function todayLocalDateInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

export function addDaysToLocalDate(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(dt.getDate()).padStart(2, "0")}`;
}

export interface KidsIncomeSplit {
  tithing: number;
  charity: number;
  savings: number;
  spendable: number;
}

export function calculateKidsIncomeSplit(
  amount: number,
  tithingPct = 10,
  charityPct = 10,
  savingsPct = 30
): KidsIncomeSplit {
  const safe = Number.isFinite(amount) && amount > 0 ? roundCents(amount) : 0;
  const tithing = roundCents((safe * tithingPct) / 100);
  const charity = roundCents((safe * charityPct) / 100);
  const savings = roundCents((safe * savingsPct) / 100);
  const spendable = roundCents(Math.max(0, safe - tithing - charity - savings));
  return { tithing, charity, savings, spendable };
}

export interface MiniLoanSimulation {
  principal: number;
  interestRatePct: number;
  totalInstallments: LoanInstallmentOption;
  extraInterest: number;
  totalRepayment: number;
  weeklyInstallment: number;
  saveFirstWeekly: number;
}

/**
 * Simple periodic mini-loan simulation for teaching kids real borrowing costs:
 * - Each installment period adds `interestRatePct`% of principal.
 * - Longer installment schedules clearly show higher extra interest paid.
 */
export function calculateMiniLoanSimulation(
  principalAmount: number,
  interestRatePct: number,
  totalInstallments: LoanInstallmentOption
): MiniLoanSimulation {
  const principal =
    Number.isFinite(principalAmount) && principalAmount > 0
      ? roundCents(principalAmount)
      : 0;
  const safeRate =
    Number.isFinite(interestRatePct) && interestRatePct >= 0
      ? interestRatePct
      : 10;

  const extraInterest = roundCents(
    principal * (safeRate / 100) * totalInstallments
  );
  const totalRepayment = roundCents(principal + extraInterest);
  const weeklyInstallment =
    totalInstallments > 0
      ? roundCents(totalRepayment / totalInstallments)
      : totalRepayment;
  const saveFirstWeekly =
    totalInstallments > 0
      ? roundCents(principal / totalInstallments)
      : principal;

  return {
    principal,
    interestRatePct: safeRate,
    totalInstallments,
    extraInterest,
    totalRepayment,
    weeklyInstallment,
    saveFirstWeekly,
  };
}
