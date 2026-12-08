import type {
  Language,
  LoanInstallmentOption,
  LoanPeriodType,
  WalletIncomeSource,
  WalletOfferingTarget,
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
    giving: string;
    tithing: string;
    fast_offering: string;
    charity: string;
    savings: string;
    investments: string;
    spendable: string;
  };
  shortBuckets: {
    tithe: string;
    fastOffering: string;
    charity: string;
    save: string;
    invest: string;
    spend: string;
  };
  allocateOfferingBtn: string;
  allocateOfferingTitle: string;
  allocateTargetLabel: string;
  allocateNotePlaceholder: string;
  allocateConfirmBtn: string;
  allocateSavedToast: string;
  offeringTargetOptions: Record<WalletOfferingTarget, string>;
  voluntaryHint: string;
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
    fastOfferingPaid: string;
    charityPaid: string;
    savingsPaid: string;
    investmentsPaid: string;
    offeringAllocated: string;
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
  spendBtn: "− Spend",
  requestLoanBtn: "Loan",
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
    giving: "Giving & Offerings",
    tithing: "Tithing",
    fast_offering: "Fast Offering",
    charity: "Charity",
    savings: "Savings",
    investments: "Investments",
    spendable: "Spendable",
  },
  shortBuckets: {
    tithe: "Tithe",
    fastOffering: "Fast Off.",
    charity: "Charity",
    save: "Save",
    invest: "Invest",
    spend: "Spend",
  },
  allocateOfferingBtn: "Allocate Offering",
  allocateOfferingTitle: "Allocate Offering",
  allocateTargetLabel: "Transfer from Spendable to",
  allocateNotePlaceholder: "e.g., Monthly Fast Offering, Food bank...",
  allocateConfirmBtn: "Confirm Transfer",
  allocateSavedToast: "Offering allocated from Spendable.",
  offeringTargetOptions: {
    fast_offering: "Fast Offering",
    charity: "Charity",
  },
  voluntaryHint: "Voluntary (0% auto from income)",
  recentActivityTitle: "Recent Activity",
  noTransactionsYet: "No transactions yet. Tap + Money to record your first deposit.",
  runningBalancePrefix: "Balance",
  txBadges: {
    allowance: "Allowance",
    chores: "Chores",
    gift: "Gift",
    other: "Other",
    spend: "Spend",
    tithingPaid: "Tithing Paid",
    fastOfferingPaid: "Fast Offering Paid",
    charityPaid: "Charity Paid",
    savingsPaid: "Savings Used",
    investmentsPaid: "Investments Used",
    offeringAllocated: "Offering Allocated",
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
  settingsAllocationsHeading: "Automatic Income Split (Total must equal 100%)",
  settingsTotalSum: "Total",
  settingsSumMustEqual100: "Allocation percentages must add up to exactly 100%.",
  settingsLoanHeading: "Bank of Mom & Dad Loan Terms",
  settingsInterestRateLabel: "Mini-Loan Interest Rate (%)",
  settingsPeriodLabel: "Installment Period",
  periodOptions: {
    daily: "Days",
    weekly: "Weeks",
    biweekly: "Bi-Weekly",
    monthly: "Months",
  },
  periodShortSuffix: {
    daily: "/day",
    weekly: "/wk",
    biweekly: "/2wk",
    monthly: "/mo",
  },
  periodPlural: {
    daily: "days",
    weekly: "weeks",
    biweekly: "bi-weeks",
    monthly: "months",
  },
  settingsSavedToast: "Wallet rates & allocation saved.",
  spendSheetTitle: "Record Spend",
  spendFromLabel: "Pay From",
  amountLabel: "Amount",
  itemAndDateLabel: "Item & Date",
  spendItemPlaceholder: "e.g., Lego set, Tithing slip, Groceries...",
  confirmSpendBtn: "Confirm Spend",
  spendBucketOptions: {
    spendable: "Spendable",
    tithing: "Tithing",
    fast_offering: "Fast Offering",
    charity: "Charity",
    savings: "Savings",
    investments: "Investments",
  },
  incomeSheetTitle: "Add Money",
  incomeSourceLabel: "Source",
  incomeItemPlaceholder: "e.g., Paycheck, Weekly allowance, Mowing lawn...",
  incomeSourceOptions: {
    allowance: "Allowance",
    chores: "Chores",
    gift: "Gift",
    other: "Other",
  },
  liveSplitLabel: "Automatic Split (Fast Offering & Charity are voluntary)",
  confirmIncomeBtn: "Add Money",
  todayPill: "Today",
  loanSheetTitle: "Bank of Mom & Dad",
  loanItemLabel: "What are you buying?",
  loanItemPlaceholder: "e.g., Bike, Skateboard, Video game...",
  loanAmountLabel: "Amount needed",
  loanTermLabel: "Installments & Period",
  termShort: (n, period) =>
    period === "daily"
      ? `${n} d`
      : period === "monthly"
        ? `${n} mo`
        : period === "biweekly"
          ? `${n}×2w`
          : `${n} wks`,
  realityCheckTitle: "Borrow Now vs. Save First",
  borrowNowLabel: "Borrow Now",
  borrowNowLine: (payment, suffix, count, unitPlural, total, extra) =>
    `Pay ${payment}${suffix} for ${count} ${unitPlural} · Total ${total} (+${extra} extra)`,
  saveFirstLabel: "Save First (0% interest)",
  saveFirstLine: (payment, suffix, count, unitPlural, principal, kept) =>
    `Save ${payment}${suffix} for ${count} ${unitPlural} · Pay ${principal} (save ${kept}!)`,
  submitLoanBtn: "Request Loan Approval",
  insufficientBucketToast: "Not enough balance in that bucket.",
  spendSavedToast: "Spend recorded.",
  incomeSavedToast: "Money added and split across your buckets!",
  loanRequestedToast: "Loan request sent for approval.",
  loanApprovedToast: "Loan approved and funded to Spendable!",
  loanDeclinedToast: "Loan request declined.",
  loanPaymentToast: "Loan installment recorded.",
  admin: {
    householdModulesTitle: "Household Modules",
    kidsWalletToggleTitle: "Kids' Stewardship Wallet & Mini-Loans",
    kidsWalletToggleDesc:
      "Manage children's wallets from My Space and review Bank of Mom & Dad mini-loan requests.",
    interestRateLabel: "Default Mini-Loan Interest Rate",
    interestRateHint: "Default rate per installment period for new wallets.",
    perWeekSuffix: "% / period",
    pendingLoansTitle: "Pending Loan Requests",
    noPendingLoans: "No pending loan requests right now.",
    approveBtn: "Approve & Fund",
    declineBtn: "Decline",
    childWalletsTitle: "Member Wallets",
    noWalletsYet: "No wallets initialized yet.",
    initWalletBtn: "Initialize Wallet",
    activeLoanLabel: (remaining, total, payment) =>
      `Active loan · ${remaining}/${total} left (${payment}/period)`,
    collectPaymentBtn: "Collect Due",
    parentHubBannerTitle: "Bank of Mom & Dad",
    parentHubBannerSub: "Pending loan approval",
  },
};

const es: KidsWalletDictionary = {
  tabLabel: "Cartera",
  walletPossessive: (name) => `Cartera de ${name}`,
  myWalletFallback: "Cartera de Mayordomía",
  mePill: "Yo",
  addMoneyBtn: "+ Dinero",
  spendBtn: "− Gasto",
  requestLoanBtn: "Préstamo",
  settingsBtn: "Tasas y Reparto",
  totalWalletBalanceLabel: "Saldo Total de Cartera",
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
    giving: "Diezmo y Ofrendas",
    tithing: "Diezmo",
    fast_offering: "Ofrenda de Ayuno",
    charity: "Caridad",
    savings: "Ahorros",
    investments: "Inversiones",
    spendable: "Disponible",
  },
  shortBuckets: {
    tithe: "Diezmo",
    fastOffering: "Ayuno",
    charity: "Caridad",
    save: "Ahorro",
    invest: "Invers.",
    spend: "Gasto",
  },
  allocateOfferingBtn: "Asignar Ofrenda",
  allocateOfferingTitle: "Asignar Ofrenda",
  allocateTargetLabel: "Transferir desde Disponible a",
  allocateNotePlaceholder: "ej., Ofrenda de ayuno mensual, Donación...",
  allocateConfirmBtn: "Confirmar Transferencia",
  allocateSavedToast: "Ofrenda asignada desde Disponible.",
  offeringTargetOptions: {
    fast_offering: "Ofrenda de Ayuno",
    charity: "Caridad",
  },
  voluntaryHint: "Voluntario (0% automático del ingreso)",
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
    fastOfferingPaid: "Ofrenda de Ayuno",
    charityPaid: "Caridad Pagada",
    savingsPaid: "Retiro de Ahorro",
    investmentsPaid: "Inversión Usada",
    offeringAllocated: "Ofrenda Asignada",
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
  settingsAllocationsHeading: "Reparto Automático de Ingresos (Debe sumar 100%)",
  settingsTotalSum: "Total",
  settingsSumMustEqual100: "Los porcentajes deben sumar exactamente 100%.",
  settingsLoanHeading: "Condiciones del Banco de Mamá y Papá",
  settingsInterestRateLabel: "Tasa de Interés del Préstamo (%)",
  settingsPeriodLabel: "Frecuencia de Pago",
  periodOptions: {
    daily: "Días",
    weekly: "Semanas",
    biweekly: "Quincenal",
    monthly: "Meses",
  },
  periodShortSuffix: {
    daily: "/día",
    weekly: "/sem",
    biweekly: "/2sem",
    monthly: "/mes",
  },
  periodPlural: {
    daily: "días",
    weekly: "semanas",
    biweekly: "quincenas",
    monthly: "meses",
  },
  settingsSavedToast: "Tasas y porcentajes guardados.",
  spendSheetTitle: "Registrar Gasto",
  spendFromLabel: "Pagar Desde",
  amountLabel: "Monto",
  itemAndDateLabel: "Concepto y Fecha",
  spendItemPlaceholder: "ej., Lego, Boleta de diezmo, Compras...",
  confirmSpendBtn: "Confirmar Gasto",
  spendBucketOptions: {
    spendable: "Disponible",
    tithing: "Diezmo",
    fast_offering: "Ofrenda de Ayuno",
    charity: "Caridad",
    savings: "Ahorros",
    investments: "Inversiones",
  },
  incomeSheetTitle: "Agregar Dinero",
  incomeSourceLabel: "Origen",
  incomeItemPlaceholder: "ej., Sueldo, Mesada semanal, Cortar el césped...",
  incomeSourceOptions: {
    allowance: "Mesada",
    chores: "Tareas",
    gift: "Regalo",
    other: "Otro",
  },
  liveSplitLabel: "Reparto Automático (Ayuno y Caridad son voluntarios)",
  confirmIncomeBtn: "Agregar Dinero",
  todayPill: "Hoy",
  loanSheetTitle: "Banco de Mamá y Papá",
  loanItemLabel: "¿Qué quieres comprar?",
  loanItemPlaceholder: "ej., Bicicleta, Patineta, Videojuego...",
  loanAmountLabel: "Monto necesario",
  loanTermLabel: "Cuotas y período",
  termShort: (n, period) =>
    period === "daily"
      ? `${n} d`
      : period === "monthly"
        ? `${n} mes`
        : period === "biweekly"
          ? `${n}×2s`
          : `${n} sem`,
  realityCheckTitle: "Pedir Prestado vs. Ahorrar Primero",
  borrowNowLabel: "Pedir Ahora",
  borrowNowLine: (payment, suffix, count, unitPlural, total, extra) =>
    `Paga ${payment}${suffix} por ${count} ${unitPlural} · Total ${total} (+${extra} extra)`,
  saveFirstLabel: "Ahorrar Primero (0% interés)",
  saveFirstLine: (payment, suffix, count, unitPlural, principal, kept) =>
    `Ahorra ${payment}${suffix} por ${count} ${unitPlural} · Pagas ${principal} (¡ahorras ${kept}!)`,
  submitLoanBtn: "Solicitar Aprobación",
  insufficientBucketToast: "Saldo insuficiente en esa cubeta.",
  spendSavedToast: "Gasto registrado.",
  incomeSavedToast: "¡Dinero agregado y dividido en tus cubetas!",
  loanRequestedToast: "Solicitud de préstamo enviada.",
  loanApprovedToast: "¡Préstamo aprobado y depositado en Disponible!",
  loanDeclinedToast: "Solicitud de préstamo rechazada.",
  loanPaymentToast: "Cuota del préstamo registrada.",
  admin: {
    householdModulesTitle: "Módulos del Hogar",
    kidsWalletToggleTitle: "Cartera de Mayordomía y Mini-Préstamos",
    kidsWalletToggleDesc:
      "Administra carteras infantiles desde Mi Espacio y aprueba solicitudes del Banco de Mamá y Papá.",
    interestRateLabel: "Tasa de Interés Predeterminada",
    interestRateHint: "Tasa predeterminada por período para nuevas carteras.",
    perWeekSuffix: "% / período",
    pendingLoansTitle: "Solicitudes Pendientes",
    noPendingLoans: "Sin solicitudes de préstamo pendientes.",
    approveBtn: "Aprobar y Depositar",
    declineBtn: "Rechazar",
    childWalletsTitle: "Carteras Familiares",
    noWalletsYet: "Aún no hay carteras inicializadas.",
    initWalletBtn: "Inicializar Cartera",
    activeLoanLabel: (remaining, total, payment) =>
      `Préstamo activo · ${remaining}/${total} rest. (${payment}/período)`,
    collectPaymentBtn: "Cobrar Cuota",
    parentHubBannerTitle: "Banco de Mamá y Papá",
    parentHubBannerSub: "Solicitud de préstamo pendiente",
  },
};

export function getKidsWalletDictionary(
  language: Language
): KidsWalletDictionary {
  return language === "es" ? es : en;
}
