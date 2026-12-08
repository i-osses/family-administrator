import type { LoanPeriodType } from "@/types/database";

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

export function addLoanPeriodToDate(
  baseDateStr: string,
  periodType: LoanPeriodType = "weekly"
): string {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  if (periodType === "monthly") {
    const dt = new Date(y, (m || 1) - 1 + 1, d || 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(dt.getDate()).padStart(2, "0")}`;
  }
  const days =
    periodType === "daily" ? 1 : periodType === "biweekly" ? 14 : 7;
  return addDaysToLocalDate(baseDateStr, days);
}

export interface KidsIncomeSplit {
  tithing: number;
  savings: number;
  investments: number;
  spendable: number;
}

/**
 * Automatic income split: deducts Tithing, Savings, and Investments only,
 * leaving the remainder in Spendable. Fast Offering & Charity are 0% auto.
 */
export function calculateKidsIncomeSplit(
  amount: number,
  tithingPct = 10,
  savingsPct = 30,
  investmentsPct = 10
): KidsIncomeSplit {
  const safe = Number.isFinite(amount) && amount > 0 ? roundCents(amount) : 0;
  const tithing = roundCents((safe * tithingPct) / 100);
  const savings = roundCents((safe * savingsPct) / 100);
  const investments = roundCents((safe * investmentsPct) / 100);
  const spendable = roundCents(
    Math.max(0, safe - tithing - savings - investments)
  );
  return { tithing, savings, investments, spendable };
}

export interface MiniLoanSimulation {
  principal: number;
  interestRatePct: number;
  totalInstallments: number;
  periodType: LoanPeriodType;
  extraInterest: number;
  totalRepayment: number;
  installmentPayment: number;
  saveFirstPayment: number;
}

export function calculateMiniLoanSimulation(
  principalAmount: number,
  interestRatePct: number,
  totalInstallments: number,
  periodType: LoanPeriodType = "weekly"
): MiniLoanSimulation {
  const principal =
    Number.isFinite(principalAmount) && principalAmount > 0
      ? roundCents(principalAmount)
      : 0;
  const safeRate =
    Number.isFinite(interestRatePct) && interestRatePct >= 0
      ? interestRatePct
      : 0;
  const safeInstallments =
    Number.isFinite(totalInstallments) && totalInstallments >= 1
      ? Math.min(365, Math.floor(totalInstallments))
      : 1;

  const extraInterest = roundCents(
    principal * (safeRate / 100) * safeInstallments
  );
  const totalRepayment = roundCents(principal + extraInterest);
  const installmentPayment = roundCents(totalRepayment / safeInstallments);
  const saveFirstPayment = roundCents(principal / safeInstallments);

  return {
    principal,
    interestRatePct: safeRate,
    totalInstallments: safeInstallments,
    periodType,
    extraInterest,
    totalRepayment,
    installmentPayment,
    saveFirstPayment,
  };
}
