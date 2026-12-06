import type {
  Language,
  LoanInstallmentOption,
  WalletIncomeSource,
  WalletSpendBucket,
} from "@/types/database";

export interface KidsWalletDictionary {
  tabLabel: string;
  walletPossessive: (name: string) => string;
  myWalletFallback: string;
  addMoneyBtn: string;
  spendBtn: string;
  requestLoanBtn: string;
  spendableHeroLabel: string;
  activeLoanDueBadge: (
    amount: string,
    dueDay: string,
    remaining: number,
    total: number
  ) => string;
  pendingLoanBadge: (item: string, amount: string) => string;
  payInstallmentBtn: string;
  buckets: {
    tithing: string;
    charity: string;
    savings: string;
    spendable: string;
  };
  shortBuckets: {
    tithe: string;
    charity: string;
    save: string;
    spend: string;
  };
  recentActivityTitle: string;
  noTransactionsYet: string;
  spendSheetTitle: string;
  spendStepBucket: string;
  spendStepAmount: string;
  spendStepItemDate: string;
  spendItemPlaceholder: string;
  confirmSpendBtn: string;
  spendBucketOptions: Record<WalletSpendBucket, string>;
  incomeSheetTitle: string;
  incomeStepSource: string;
  incomeStepAmount: string;
  incomeStepItemDate: string;
  incomeItemPlaceholder: string;
  incomeSourceOptions: Record<WalletIncomeSource, string>;
  liveSplitLabel: string;
  confirmIncomeBtn: string;
  todayPill: string;
  loanSheetTitle: string;
  loanItemLabel: string;
  loanItemPlaceholder: string;
  loanAmountLabel: string;
  loanTermLabel: string;
  weeksShort: (n: LoanInstallmentOption) => string;
  realityCheckTitle: string;
  borrowNowLabel: string;
  borrowNowLine: (
    weekly: string,
    weeks: number,
    total: string,
    extra: string
  ) => string;
  saveFirstLabel: string;
  saveFirstLine: (
    weekly: string,
    weeks: number,
    principal: string,
    kept: string
  ) => string;
  submitLoanBtn: string;
  insufficientBucketToast: string;
  spendSavedToast: string;
  incomeSavedToast: string;
  loanRequestedToast: string;
  loanApprovedToast: string;
  loanDeclinedToast: string;
  loanPaymentToast: string;
  admin: {
    householdModulesTitle: string;
    kidsWalletToggleTitle: string;
    kidsWalletToggleDesc: string;
    interestRateLabel: string;
    interestRateHint: string;
    perWeekSuffix: string;
    pendingLoansTitle: string;
    noPendingLoans: string;
    approveBtn: string;
    declineBtn: string;
    childWalletsTitle: string;
    noWalletsYet: string;
    initWalletBtn: string;
    activeLoanLabel: (remaining: number, total: number, weekly: string) => string;
    collectPaymentBtn: string;
    parentHubBannerTitle: string;
    parentHubBannerSub: string;
  };
}

const en: KidsWalletDictionary = {
  tabLabel: "Wallet",
  walletPossessive: (name) => `${name}'s Wallet`,
  myWalletFallback: "Stewardship Wallet",
  addMoneyBtn: "+ Money",
  spendBtn: "- Spend",
  requestLoanBtn: "Request Loan",
  spendableHeroLabel: "Spendable Balance",
  activeLoanDueBadge: (amount, dueDay, remaining, total) =>
    `-${amount} due ${dueDay} (${remaining} of ${total} left)`,
  pendingLoanBadge: (item, amount) =>
    `Loan request pending: ${item} (${amount})`,
  payInstallmentBtn: "Pay wk",
  buckets: {
    tithing: "Tithing",
    charity: "Charity & Offerings",
    savings: "Savings",
    spendable: "Spendable",
  },
  shortBuckets: {
    tithe: "Tithe",
    charity: "Charity",
    save: "Save",
    spend: "Spend",
  },
  recentActivityTitle: "Recent Activity",
  noTransactionsYet: "No wallet activity yet. Tap + Money to get started.",
  spendSheetTitle: "Record Spend",
  spendStepBucket: "1. Pay From",
  spendStepAmount: "2. Amount",
  spendStepItemDate: "3. Item & Date",
  spendItemPlaceholder: "What did you buy or pay?",
  confirmSpendBtn: "Confirm Spend",
  spendBucketOptions: {
    spendable: "Spendable",
    tithing: "Tithing",
    charity: "Charity",
  },
  incomeSheetTitle: "Add Money",
  incomeStepSource: "1. Income Source",
  incomeStepAmount: "2. Amount",
  incomeStepItemDate: "3. Item & Date",
  incomeItemPlaceholder: "What was this for?",
  incomeSourceOptions: {
    allowance: "Allowance",
    chores: "Chores",
    gift: "Gift",
    other: "Other",
  },
  liveSplitLabel: "Auto 4-Bucket Split",
  confirmIncomeBtn: "Confirm Income",
  todayPill: "Today",
  loanSheetTitle: "Bank of Mom & Dad",
  loanItemLabel: "Item Name",
  loanItemPlaceholder: "e.g., New soccer cleats or Lego set",
  loanAmountLabel: "Amount Needed",
  loanTermLabel: "Repayment Plan",
  weeksShort: (n) => `${n} wks`,
  realityCheckTitle: "Bank Reality Check",
  borrowNowLabel: "Borrow Now",
  borrowNowLine: (weekly, weeks, total, extra) =>
    `${weekly}/wk for ${weeks} weeks (${total} — ${extra} extra lost to interest)`,
  saveFirstLabel: "Save First Alternative",
  saveFirstLine: (weekly, weeks, principal, kept) =>
    `${weekly}/wk for ${weeks} weeks (${principal} total — you keep ${kept}!)`,
  submitLoanBtn: "Send Loan Request",
  insufficientBucketToast: "Not enough balance in this bucket.",
  spendSavedToast: "Spend recorded.",
  incomeSavedToast: "Income split across your 4 buckets!",
  loanRequestedToast: "Loan request sent to Mom & Dad!",
  loanApprovedToast: "Loan approved and credited to Spendable.",
  loanDeclinedToast: "Loan request declined.",
  loanPaymentToast: "Weekly loan payment recorded.",
  admin: {
    householdModulesTitle: "Household Modules",
    kidsWalletToggleTitle: "Kids' Stewardship Wallet & Mini-Loans",
    kidsWalletToggleDesc:
      "Enable 4-bucket stewardship wallets (Tithing, Charity, Savings, Spendable) and Bank of Mom & Dad mini-loans.",
    interestRateLabel: "Loan Interest Rate",
    interestRateHint: "Per weekly installment period",
    perWeekSuffix: "/wk",
    pendingLoansTitle: "Pending Loan Requests",
    noPendingLoans: "No pending loan requests.",
    approveBtn: "Approve",
    declineBtn: "Decline",
    childWalletsTitle: "Household Wallets",
    noWalletsYet: "No child wallets initialized yet.",
    initWalletBtn: "Create Wallet",
    activeLoanLabel: (remaining, total, weekly) =>
      `Active loan: ${remaining}/${total} left (${weekly}/wk)`,
    collectPaymentBtn: "Deduct wk",
    parentHubBannerTitle: "Bank of Mom & Dad Requests",
    parentHubBannerSub: "Awaiting parent decision",
  },
};

const es: KidsWalletDictionary = {
  tabLabel: "Billetera",
  walletPossessive: (name) => `Billetera de ${name}`,
  myWalletFallback: "Billetera de Mayordomía",
  addMoneyBtn: "+ Dinero",
  spendBtn: "- Gastar",
  requestLoanBtn: "Pedir Préstamo",
  spendableHeroLabel: "Disponible para Gastar",
  activeLoanDueBadge: (amount, dueDay, remaining, total) =>
    `-${amount} vence ${dueDay} (${remaining} de ${total} rest.)`,
  pendingLoanBadge: (item, amount) =>
    `Préstamo pendiente: ${item} (${amount})`,
  payInstallmentBtn: "Pagar sem.",
  buckets: {
    tithing: "Diezmo",
    charity: "Ofrendas y Caridad",
    savings: "Ahorros",
    spendable: "Disponible",
  },
  shortBuckets: {
    tithe: "Diezmo",
    charity: "Caridad",
    save: "Ahorro",
    spend: "Gasto",
  },
  recentActivityTitle: "Actividad Reciente",
  noTransactionsYet: "Sin movimientos aún. Toca + Dinero para empezar.",
  spendSheetTitle: "Registrar Gasto",
  spendStepBucket: "1. Pagar Desde",
  spendStepAmount: "2. Monto",
  spendStepItemDate: "3. Concepto y Fecha",
  spendItemPlaceholder: "¿Qué compraste o pagaste?",
  confirmSpendBtn: "Confirmar Gasto",
  spendBucketOptions: {
    spendable: "Disponible",
    tithing: "Diezmo",
    charity: "Caridad",
  },
  incomeSheetTitle: "Agregar Dinero",
  incomeStepSource: "1. Fuente de Ingreso",
  incomeStepAmount: "2. Monto",
  incomeStepItemDate: "3. Concepto y Fecha",
  incomeItemPlaceholder: "¿Por qué fue este ingreso?",
  incomeSourceOptions: {
    allowance: "Mesada",
    chores: "Tareas",
    gift: "Regalo",
    other: "Otro",
  },
  liveSplitLabel: "Reparto Automático (4 Cubetas)",
  confirmIncomeBtn: "Confirmar Ingreso",
  todayPill: "Hoy",
  loanSheetTitle: "Banco de Mamá y Papá",
  loanItemLabel: "Artículo",
  loanItemPlaceholder: "ej., Zapatos de fútbol o set de Lego",
  loanAmountLabel: "Monto Necesario",
  loanTermLabel: "Plan de Pagos",
  weeksShort: (n) => `${n} sem`,
  realityCheckTitle: "Chequeo de Realidad del Banco",
  borrowNowLabel: "Pedir Prestado Ahora",
  borrowNowLine: (weekly, weeks, total, extra) =>
    `${weekly}/sem por ${weeks} semanas (${total} — ${extra} extra perdidos en interés)`,
  saveFirstLabel: "Alternativa: Ahorrar Primero",
  saveFirstLine: (weekly, weeks, principal, kept) =>
    `${weekly}/sem por ${weeks} semanas (${principal} total — ¡te quedas con ${kept}!)`,
  submitLoanBtn: "Enviar Solicitud",
  insufficientBucketToast: "No hay saldo suficiente en esta cubeta.",
  spendSavedToast: "Gasto registrado.",
  incomeSavedToast: "¡Ingreso repartido en tus 4 cubetas!",
  loanRequestedToast: "¡Solicitud enviada a Mamá y Papá!",
  loanApprovedToast: "Préstamo aprobado y acreditado a Disponible.",
  loanDeclinedToast: "Solicitud de préstamo rechazada.",
  loanPaymentToast: "Cuota semanal del préstamo registrada.",
  admin: {
    householdModulesTitle: "Módulos del Hogar",
    kidsWalletToggleTitle: "Billetera de Mayordomía y Mini-Préstamos",
    kidsWalletToggleDesc:
      "Activa billeteras de 4 cubetas (Diezmo, Caridad, Ahorros, Disponible) y mini-préstamos del Banco de Mamá y Papá.",
    interestRateLabel: "Tasa de Interés del Préstamo",
    interestRateHint: "Por período semanal de cuota",
    perWeekSuffix: "/sem",
    pendingLoansTitle: "Solicitudes de Préstamo Pendientes",
    noPendingLoans: "Sin solicitudes de préstamo pendientes.",
    approveBtn: "Aprobar",
    declineBtn: "Rechazar",
    childWalletsTitle: "Billeteras del Hogar",
    noWalletsYet: "Aún no hay billeteras creadas.",
    initWalletBtn: "Crear Billetera",
    activeLoanLabel: (remaining, total, weekly) =>
      `Préstamo activo: ${remaining}/${total} rest. (${weekly}/sem)`,
    collectPaymentBtn: "Cobrar sem.",
    parentHubBannerTitle: "Solicitudes del Banco de Mamá y Papá",
    parentHubBannerSub: "Esperando decisión de padres",
  },
};

export function getKidsWalletDictionary(
  language: Language
): KidsWalletDictionary {
  return language === "es" ? es : en;
}
