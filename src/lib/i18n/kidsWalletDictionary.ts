import type {
  Language,
  LoanInstallmentOption,
  LoanPeriodType,
  WalletIncomeSource,
  WalletSpendBucket,
} from "@/types/database";

export interface KidsWalletDictionary {
  tabLabel: string;
  walletPossessive: (name: string) => string;
  myWalletFallback: string;
  mePill: string;
  addMoneyBtn: string;
  spendBtn: string;
  requestLoanBtn: string;
  settingsBtn: string;
  totalWalletBalanceLabel: string;
  spendableSubtitle: (amount: string) => string;
  tapToViewBuckets: string;
  hideBuckets: string;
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
  runningBalancePrefix: string;
  txBadges: {
    allowance: string;
    chores: string;
    gift: string;
    other: string;
    spend: string;
    tithingPaid: string;
    charityPaid: string;
    loanFunded: string;
    loanPayment: string;
  };
  receiptTitle: string;
  receiptDateLabel: string;
  receiptCategoryLabel: string;
  receiptBreakdownTitle: string;
  receiptBalanceBefore: string;
  receiptBalanceAfter: string;
  receiptDeleteConfirm: string;
  receiptUpdatedToast: string;
  receiptDeletedToast: string;
  settingsSheetTitle: string;
  settingsAllocationsHeading: string;
  settingsTotalSum: string;
  settingsSumMustEqual100: string;
  settingsLoanHeading: string;
  settingsInterestRateLabel: string;
  settingsPeriodLabel: string;
  periodOptions: Record<LoanPeriodType, string>;
  periodShortSuffix: Record<LoanPeriodType, string>;
  periodPlural: Record<LoanPeriodType, string>;
  settingsSavedToast: string;
  spendSheetTitle: string;
  spendFromLabel: string;
  amountLabel: string;
  itemAndDateLabel: string;
  spendItemPlaceholder: string;
  confirmSpendBtn: string;
  spendBucketOptions: Record<WalletSpendBucket, string>;
  incomeSheetTitle: string;
  incomeSourceLabel: string;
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
  termShort: (n: LoanInstallmentOption, period: LoanPeriodType) => string;
  realityCheckTitle: string;
  borrowNowLabel: string;
  borrowNowLine: (
    payment: string,
    suffix: string,
    count: number,
    unitPlural: string,
    total: string,
    extra: string
  ) => string;
  saveFirstLabel: string;
  saveFirstLine: (
    payment: string,
    suffix: string,
    count: number,
    unitPlural: string,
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
    activeLoanLabel: (remaining: number, total: number, payment: string) => string;
    collectPaymentBtn: string;
    parentHubBannerTitle: string;
    parentHubBannerSub: string;
  };
}

const en: KidsWalletDictionary = {
  tabLabel: "Wallet",
  walletPossessive: (name) => `${name}'s Wallet`,
  myWalletFallback: "Stewardship Wallet",
  mePill: "Me",
  addMoneyBtn: "+ Money",
  spendBtn: "- Spend",
  requestLoanBtn: "Request Loan",
  settingsBtn: "Settings / Rates",
  totalWalletBalanceLabel: "Total Wallet Balance",
  spendableSubtitle: (amount) => `Spendable: ${amount}`,
  tapToViewBuckets: "Tap to view 4 buckets",
  hideBuckets: "Hide 4 buckets",
  spendableHeroLabel: "Spendable Balance",
  activeLoanDueBadge: (amount, dueDay, remaining, total) =>
    `-${amount} due ${dueDay} (${remaining} of ${total} left)`,
  pendingLoanBadge: (item, amount) =>
    `Loan request pending: ${item} (${amount})`,
  payInstallmentBtn: "Pay due",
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
  noTransactionsYet: "No transactions yet. Tap + Money to record your first deposit.",
  runningBalancePrefix: "Bal",
  txBadges: {
    allowance: "Allowance",
    chores: "Chores",
    gift: "Gift",
    other: "Other",
    spend: "Spend",
    tithingPaid: "Tithing Paid",
    charityPaid: "Charity Paid",
    loanFunded: "Loan Funded",
    loanPayment: "Loan Payment",
  },
  receiptTitle: "Transaction Receipt",
  receiptDateLabel: "Date",
  receiptCategoryLabel: "Category",
  receiptBreakdownTitle: "Bucket Breakdown Applied",
  receiptBalanceBefore: "Balance Before",
  receiptBalanceAfter: "Balance After",
  receiptDeleteConfirm:
    "Delete this transaction and reverse its balance changes?",
  receiptUpdatedToast: "Transaction updated.",
  receiptDeletedToast: "Transaction deleted and balance restored.",
  settingsSheetTitle: "Wallet Rates & Allocation",
  settingsAllocationsHeading: "Income Split Allocation (Total must equal 100%)",
  settingsTotalSum: "Total",
  settingsSumMustEqual100: "Allocation percentages must add up to exactly 100%.",
  settingsLoanHeading: "Bank of Mom & Dad Loan Terms",
  settingsInterestRateLabel: "Mini-Loan Interest Rate (%)",
  settingsPeriodLabel: "Installment Period",
  periodOptions: {
    weekly: "Weekly",
    biweekly: "Bi-Weekly",
    monthly: "Monthly",
  },
  periodShortSuffix: {
    weekly: "/wk",
    biweekly: "/2 wks",
    monthly: "/mo",
  },
  periodPlural: {
    weekly: "weeks",
    biweekly: "bi-weeks",
    monthly: "months",
  },
  settingsSavedToast: "Wallet rates and percentages saved.",
  spendSheetTitle: "Record Spend",
  spendFromLabel: "Pay From",
  amountLabel: "Amount",
  itemAndDateLabel: "Item Description & Date",
  spendItemPlaceholder: "What did you buy or pay?",
  confirmSpendBtn: "Confirm Spend",
  spendBucketOptions: {
    spendable: "Spendable",
    tithing: "Tithing",
    charity: "Charity",
  },
  incomeSheetTitle: "Add Money",
  incomeSourceLabel: "Income Source",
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
  loanItemPlaceholder: "e.g., Soccer cleats or Lego set",
  loanAmountLabel: "Amount Needed",
  loanTermLabel: "Installments",
  termShort: (n, period) =>
    period === "monthly"
      ? `${n} mo`
      : period === "biweekly"
        ? `${n}×2w`
        : `${n} wks`,
  realityCheckTitle: "Bank Reality Check",
  borrowNowLabel: "Borrow Now",
  borrowNowLine: (payment, suffix, count, unitPlural, total, extra) =>
    `${payment}${suffix} for ${count} ${unitPlural} (${total} — ${extra} extra lost to interest)`,
  saveFirstLabel: "Save First Alternative",
  saveFirstLine: (payment, suffix, count, unitPlural, principal, kept) =>
    `${payment}${suffix} for ${count} ${unitPlural} (${principal} total — you keep ${kept}!)`,
  submitLoanBtn: "Send Loan Request",
  insufficientBucketToast: "Not enough balance in this bucket.",
  spendSavedToast: "Spend recorded.",
  incomeSavedToast: "Income split across your 4 buckets!",
  loanRequestedToast: "Loan request sent to Mom & Dad!",
  loanApprovedToast: "Loan approved and credited to Spendable.",
  loanDeclinedToast: "Loan request declined.",
  loanPaymentToast: "Loan installment payment recorded.",
  admin: {
    householdModulesTitle: "Household Modules",
    kidsWalletToggleTitle: "Kids' Stewardship Wallet & Mini-Loans",
    kidsWalletToggleDesc:
      "Enable child wallet switching, stewardship splits, and Bank of Mom & Dad mini-loans.",
    interestRateLabel: "Default Loan Interest Rate",
    interestRateHint: "Per installment period",
    perWeekSuffix: "/period",
    pendingLoansTitle: "Pending Loan Requests",
    noPendingLoans: "No pending loan requests.",
    approveBtn: "Approve",
    declineBtn: "Decline",
    childWalletsTitle: "Household Wallets",
    noWalletsYet: "No wallets initialized yet.",
    initWalletBtn: "Create Wallet",
    activeLoanLabel: (remaining, total, payment) =>
      `Active loan: ${remaining}/${total} left (${payment})`,
    collectPaymentBtn: "Deduct",
    parentHubBannerTitle: "Pending Loan Approvals",
    parentHubBannerSub: "Bank of Mom & Dad",
  },
};

const es: KidsWalletDictionary = {
  tabLabel: "Billetera",
  walletPossessive: (name) => `Billetera de ${name}`,
  myWalletFallback: "Billetera de Mayordomía",
  mePill: "Yo",
  addMoneyBtn: "+ Dinero",
  spendBtn: "- Gastar",
  requestLoanBtn: "Pedir Préstamo",
  settingsBtn: "Tasas y Reparto",
  totalWalletBalanceLabel: "Saldo Total de Billetera",
  spendableSubtitle: (amount) => `Disponible: ${amount}`,
  tapToViewBuckets: "Toca para ver las 4 cubetas",
  hideBuckets: "Ocultar 4 cubetas",
  spendableHeroLabel: "Disponible para Gastar",
  activeLoanDueBadge: (amount, dueDay, remaining, total) =>
    `-${amount} vence ${dueDay} (${remaining} de ${total} rest.)`,
  pendingLoanBadge: (item, amount) =>
    `Préstamo pendiente: ${item} (${amount})`,
  payInstallmentBtn: "Pagar cuota",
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
  noTransactionsYet: "Sin movimientos aún. Toca + Dinero para registrar un ingreso.",
  runningBalancePrefix: "Saldo",
  txBadges: {
    allowance: "Mesada",
    chores: "Tareas",
    gift: "Regalo",
    other: "Otro",
    spend: "Gasto",
    tithingPaid: "Diezmo Pagado",
    charityPaid: "Ofrenda Pagada",
    loanFunded: "Préstamo Recibido",
    loanPayment: "Pago de Préstamo",
  },
  receiptTitle: "Detalle de Movimiento",
  receiptDateLabel: "Fecha",
  receiptCategoryLabel: "Categoría",
  receiptBreakdownTitle: "Desglose por Cubetas",
  receiptBalanceBefore: "Saldo Anterior",
  receiptBalanceAfter: "Saldo Posterior",
  receiptDeleteConfirm:
    "¿Eliminar este movimiento y revertir los cambios de saldo?",
  receiptUpdatedToast: "Movimiento actualizado.",
  receiptDeletedToast: "Movimiento eliminado y saldo restaurado.",
  settingsSheetTitle: "Tasas y Porcentajes",
  settingsAllocationsHeading: "Reparto de Ingresos (Debe sumar 100%)",
  settingsTotalSum: "Total",
  settingsSumMustEqual100: "Los porcentajes deben sumar exactamente 100%.",
  settingsLoanHeading: "Condiciones del Banco de Mamá y Papá",
  settingsInterestRateLabel: "Tasa de Interés del Préstamo (%)",
  settingsPeriodLabel: "Frecuencia de Cuotas",
  periodOptions: {
    weekly: "Semanal",
    biweekly: "Quincenal",
    monthly: "Mensual",
  },
  periodShortSuffix: {
    weekly: "/sem",
    biweekly: "/2 sem",
    monthly: "/mes",
  },
  periodPlural: {
    weekly: "semanas",
    biweekly: "quincenas",
    monthly: "meses",
  },
  settingsSavedToast: "Porcentajes y tasas guardados.",
  spendSheetTitle: "Registrar Gasto",
  spendFromLabel: "Pagar Desde",
  amountLabel: "Monto",
  itemAndDateLabel: "Concepto y Fecha",
  spendItemPlaceholder: "¿Qué compraste o pagaste?",
  confirmSpendBtn: "Confirmar Gasto",
  spendBucketOptions: {
    spendable: "Disponible",
    tithing: "Diezmo",
    charity: "Caridad",
  },
  incomeSheetTitle: "Agregar Dinero",
  incomeSourceLabel: "Fuente de Ingreso",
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
  loanTermLabel: "Cuotas",
  termShort: (n, period) =>
    period === "monthly"
      ? `${n} mes`
      : period === "biweekly"
        ? `${n}×2s`
        : `${n} sem`,
  realityCheckTitle: "Chequeo de Realidad del Banco",
  borrowNowLabel: "Pedir Prestado Ahora",
  borrowNowLine: (payment, suffix, count, unitPlural, total, extra) =>
    `${payment}${suffix} por ${count} ${unitPlural} (${total} — ${extra} extra en interés)`,
  saveFirstLabel: "Alternativa: Ahorrar Primero",
  saveFirstLine: (payment, suffix, count, unitPlural, principal, kept) =>
    `${payment}${suffix} por ${count} ${unitPlural} (${principal} total — ¡te quedas con ${kept}!)`,
  submitLoanBtn: "Enviar Solicitud",
  insufficientBucketToast: "No hay saldo suficiente en esta cubeta.",
  spendSavedToast: "Gasto registrado.",
  incomeSavedToast: "¡Ingreso repartido en tus 4 cubetas!",
  loanRequestedToast: "¡Solicitud enviada a Mamá y Papá!",
  loanApprovedToast: "Préstamo aprobado y acreditado a Disponible.",
  loanDeclinedToast: "Solicitud de préstamo rechazada.",
  loanPaymentToast: "Cuota del préstamo registrada.",
  admin: {
    householdModulesTitle: "Módulos del Hogar",
    kidsWalletToggleTitle: "Billetera de Mayordomía y Mini-Préstamos",
    kidsWalletToggleDesc:
      "Activa el selector de billeteras para hijos y mini-préstamos del Banco de Mamá y Papá.",
    interestRateLabel: "Tasa de Interés Predeterminada",
    interestRateHint: "Por período de cuota",
    perWeekSuffix: "/cuota",
    pendingLoansTitle: "Solicitudes Pendientes",
    noPendingLoans: "Sin solicitudes pendientes.",
    approveBtn: "Aprobar",
    declineBtn: "Rechazar",
    childWalletsTitle: "Billeteras del Hogar",
    noWalletsYet: "Aún no hay billeteras creadas.",
    initWalletBtn: "Crear Billetera",
    activeLoanLabel: (remaining, total, payment) =>
      `Préstamo activo: ${remaining}/${total} rest. (${payment})`,
    collectPaymentBtn: "Cobrar",
    parentHubBannerTitle: "Aprobaciones de Préstamo",
    parentHubBannerSub: "Banco de Mamá y Papá",
  },
};

export function getKidsWalletDictionary(
  language: Language
): KidsWalletDictionary {
  return language === "es" ? es : en;
}
