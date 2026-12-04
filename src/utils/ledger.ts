export type RentFrequency = "Monthly" | "3 Months" | "6 Months" | "Yearly" | string;

export const PAYMENT_METHODS = [
  "Cash",
  "Bank Transfer",
  "MTN MoMo",
  "Airtel Money",
  "Cheque",
  "Other",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number] | string;

export interface PaymentHistoryEntry {
  date: string;
  isoDate?: string;
  amount: number;
  type?: "payment" | "charge";
  description?: string;
  currency?: string;
  altAmount?: string;
  surcharge?: number;
  receiptNo?: string;
  paymentMethod?: PaymentMethod;
  reference?: string;
  notes?: string;
  recordedBy?: string;
  recordedByUid?: string;
  voided?: boolean;
  voidedAt?: string;
  voidedBy?: string;
}

/**
 * Generates a unique human-readable receipt number (e.g. RCP-20261127-4F9A).
 */
export function generateReceiptNumber(now = new Date()): string {
  const datePart = formatISODateLocal(now).replace(/-/g, "");
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RCP-${datePart}-${randomPart}`;
}

export interface TenantLedgerRecord {
  rentAmount?: number;
  rentFrequency?: RentFrequency;
  paidUntil?: string;
  balance?: number;
  cumulativeBalance?: number;
  lastAmountPaid?: number;
  paymentHistory?: PaymentHistoryEntry[];
}

export interface TenantLedgerState {
  baseBalance: number;
  cyclesElapsed: number;
  nextCycleCursor: Date;
  daysLate: number;
  rawBalance: number;
  effectiveArrears: number;
  creditBalance: number;
  paidUntilDate: Date | null;
}

/**
 * Returns today's calendar date at local midnight without UTC drift.
 */
export function getTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Formats a Date as a local YYYY-MM-DD calendar string.
 */
export function formatISODateLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns today's date as a local YYYY-MM-DD string.
 */
export function getTodayISOLocal(): string {
  return formatISODateLocal(getTodayLocal());
}

/**
 * Parses a YYYY-MM-DD (or ISO timestamp) string into local midnight without timezone shifts.
 */
export function parseISODateLocal(dateStr?: string | null): Date | null {
  if (!dateStr || typeof dateStr !== "string") return null;

  const isoPrefix = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    const year = Number(isoPrefix[1]);
    const month = Number(isoPrefix[2]);
    const day = Number(isoPrefix[3]);
    const parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
    return null;
  }

  const fallback = new Date(dateStr);
  if (Number.isNaN(fallback.getTime())) return null;
  return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}

/**
 * Formats a stored date string for UI display, falling back safely if invalid or missing.
 */
export function formatDisplayDate(dateStr?: string | null): string {
  const parsed = parseISODateLocal(dateStr);
  if (!parsed) return "—";
  return parsed.toLocaleDateString(undefined, { dateStyle: "medium" });
}

/**
 * Adds months to a local date while clamping to month end (e.g., Jan 31 + 1m -> Feb 28/29).
 */
export function addMonthsSafe(date: Date, months: number, targetDay = date.getDate()): Date {
  const targetMonthIndex = date.getMonth() + months;
  const firstOfTargetMonth = new Date(date.getFullYear(), targetMonthIndex, 1);
  const lastDayOfMonth = new Date(
    firstOfTargetMonth.getFullYear(),
    firstOfTargetMonth.getMonth() + 1,
    0
  ).getDate();
  return new Date(
    firstOfTargetMonth.getFullYear(),
    firstOfTargetMonth.getMonth(),
    Math.min(targetDay, lastDayOfMonth)
  );
}

/**
 * Maps a rent frequency label to the number of months per billing cycle.
 */
export function getMonthsPerCycle(rentFrequency?: RentFrequency): number {
  if (rentFrequency === "3 Months") return 3;
  if (rentFrequency === "6 Months") return 6;
  if (rentFrequency === "Yearly") return 12;
  return 1;
}

/**
 * Reads the persisted ledger balance (signed: positive = owed, negative = credit).
 */
export function getStoredBalance(tenant: TenantLedgerRecord): number {
  const raw = Number(tenant?.cumulativeBalance ?? tenant?.balance ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

/**
 * Computes elapsed billing cycles and lateness since paidUntil up to todayDate.
 */
export function getElapsedBillingCycles(
  paidUntil?: string | null,
  rentFrequency?: RentFrequency,
  todayDate = getTodayLocal()
): {
  paidUntilDate: Date | null;
  cyclesElapsed: number;
  nextCycleCursor: Date;
  daysLate: number;
} {
  const paidUntilDate = parseISODateLocal(paidUntil);
  if (!paidUntilDate) {
    return {
      paidUntilDate: null,
      cyclesElapsed: 0,
      nextCycleCursor: new Date(todayDate),
      daysLate: 0,
    };
  }

  if (todayDate <= paidUntilDate) {
    return {
      paidUntilDate,
      cyclesElapsed: 0,
      nextCycleCursor: new Date(paidUntilDate),
      daysLate: 0,
    };
  }

  const monthsPerCycle = getMonthsPerCycle(rentFrequency);
  const anchorDay = paidUntilDate.getDate();
  let cyclesElapsed = 0;
  let cursor = new Date(paidUntilDate);

  while (cursor < todayDate) {
    cyclesElapsed++;
    cursor = addMonthsSafe(paidUntilDate, cyclesElapsed * monthsPerCycle, anchorDay);
  }

  const daysLate = Math.max(
    0,
    Math.round((todayDate.getTime() - paidUntilDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  return {
    paidUntilDate,
    cyclesElapsed,
    nextCycleCursor: cursor,
    daysLate,
  };
}

/**
 * Single source of truth for tenant arrears, advance credits, and overdue cycle metrics.
 */
export function calculateTenantLedgerState(
  tenant: TenantLedgerRecord,
  todayDate = getTodayLocal()
): TenantLedgerState {
  const baseBalance = getStoredBalance(tenant);
  const rentAmount = Math.max(0, Number(tenant?.rentAmount || 0) || 0);
  const { paidUntilDate, cyclesElapsed, nextCycleCursor, daysLate } =
    getElapsedBillingCycles(tenant?.paidUntil, tenant?.rentFrequency, todayDate);

  const rawBalance = baseBalance + cyclesElapsed * rentAmount;

  return {
    baseBalance,
    cyclesElapsed,
    nextCycleCursor,
    daysLate,
    rawBalance,
    effectiveArrears: Math.max(0, rawBalance),
    creditBalance: rawBalance < 0 ? Math.abs(rawBalance) : 0,
    paidUntilDate,
  };
}

/**
 * Computes the stored baseBalance required so `calculateTenantLedgerState` yields
 * `targetRawBalance` for the tenant's rentAmount, rentFrequency, and paidUntil date.
 */
export function computeStoredBalanceForTarget(
  targetRawBalance: number,
  rentAmount: number,
  rentFrequency: RentFrequency | undefined,
  paidUntil: string | null | undefined,
  todayDate = getTodayLocal()
): number {
  const safeTarget = Number.isFinite(targetRawBalance)
    ? Math.round(targetRawBalance)
    : 0;
  const safeRent = Math.max(0, Math.round(Number(rentAmount) || 0));
  const { cyclesElapsed } = getElapsedBillingCycles(paidUntil, rentFrequency, todayDate);
  return safeTarget - cyclesElapsed * safeRent;
}

/**
 * Settles a tenant payment against accrued cycles and advances paidUntil only for the
 * full cycles actually covered, leaving any unpaid overdue cycles naturally past due.
 */
export function calculatePaymentSettlement(
  tenant: TenantLedgerRecord,
  paymentAmount: number,
  todayDate = getTodayLocal()
): { newBalance: number; newPaidUntil: string } {
  const { baseBalance, cyclesElapsed, rawBalance, paidUntilDate } =
    calculateTenantLedgerState(tenant, todayDate);
  const rentAmount = Math.max(0, Number(tenant?.rentAmount || 0) || 0);
  const monthsPerCycle = getMonthsPerCycle(tenant?.rentFrequency);
  const targetRawAfter = rawBalance - paymentAmount;

  if (!paidUntilDate || rentAmount <= 0) {
    return {
      newBalance: targetRawAfter,
      newPaidUntil: formatISODateLocal(paidUntilDate ?? todayDate),
    };
  }

  const netTowardsCycles = paymentAmount - baseBalance;
  const cyclesSettled =
    netTowardsCycles > 0 ? Math.floor(netTowardsCycles / rentAmount) : 0;

  const anchorDay = paidUntilDate.getDate();
  const newPaidUntilDate =
    cyclesSettled > 0
      ? addMonthsSafe(paidUntilDate, cyclesSettled * monthsPerCycle, anchorDay)
      : new Date(paidUntilDate);
  const newPaidUntil = formatISODateLocal(newPaidUntilDate);

  if (cyclesSettled >= cyclesElapsed) {
    const newBalance = baseBalance - paymentAmount + cyclesSettled * rentAmount;
    return {
      newBalance: newBalance === 0 ? 0 : newBalance,
      newPaidUntil,
    };
  }

  const { cyclesElapsed: cyclesRemaining } = getElapsedBillingCycles(
    newPaidUntil,
    tenant?.rentFrequency,
    todayDate
  );
  const newBalance = targetRawAfter - cyclesRemaining * rentAmount;

  return {
    newBalance: newBalance === 0 ? 0 : newBalance,
    newPaidUntil,
  };
}

/**
 * Calculates a new charge plus optional surcharge, optionally advancing paidUntil by 1 cycle
 * when manually billing a rent cycle so auto-accrual does not double-bill.
 */
export function calculateChargeUpdate(
  tenant: TenantLedgerRecord,
  chargeAmount: number,
  options: {
    applySurcharge: boolean;
    surchargeRate: number;
    advanceBillingCycle: boolean;
  },
  todayDate = getTodayLocal()
): {
  surchargeAmount: number;
  totalCharge: number;
  newBalance: number;
  newPaidUntil: string;
} {
  const { baseBalance, effectiveArrears, paidUntilDate } = calculateTenantLedgerState(
    tenant,
    todayDate
  );
  const safeRate = Math.max(0, Number(options.surchargeRate) || 0);
  const surchargeAmount =
    options.applySurcharge && effectiveArrears > 0
      ? Math.round(effectiveArrears * (safeRate / 100))
      : 0;
  const totalCharge = chargeAmount + surchargeAmount;
  const newBalance = baseBalance + totalCharge;

  let newPaidUntil = tenant?.paidUntil || formatISODateLocal(todayDate);
  if (options.advanceBillingCycle && chargeAmount > 0) {
    const start = paidUntilDate ?? todayDate;
    const monthsPerCycle = getMonthsPerCycle(tenant?.rentFrequency);
    newPaidUntil = formatISODateLocal(
      addMonthsSafe(start, monthsPerCycle, start.getDate())
    );
  }

  return {
    surchargeAmount,
    totalCharge,
    newBalance,
    newPaidUntil,
  };
}

/**
 * Sums confirmed non-voided payments for an active tenant, falling back to lastAmountPaid
 * only when paymentHistory has no payment entries (legacy records).
 */
export function getTenantTotalPaid(tenant: TenantLedgerRecord): number {
  const history = Array.isArray(tenant?.paymentHistory) ? tenant.paymentHistory : [];
  const allPaymentEntries = history.filter((h) => h.type === "payment" || !h.type);
  if (allPaymentEntries.length > 0) {
    return allPaymentEntries
      .filter((h) => !h.voided)
      .reduce((sum, h) => sum + (Number(h.amount) || 0), 0);
  }
  return Math.max(0, Number(tenant?.lastAmountPaid || 0) || 0);
}

/**
 * Sums confirmed non-voided payments for an archived vacated tenant.
 */
export function getVacatedTenantTotalPaid(vacatedTenant: {
  totalPaid?: number;
  amountPaid?: number;
  paymentHistory?: PaymentHistoryEntry[];
}): number {
  const history = Array.isArray(vacatedTenant?.paymentHistory)
    ? vacatedTenant.paymentHistory
    : [];
  const allPaymentEntries = history.filter((h) => h.type === "payment" || !h.type);
  if (allPaymentEntries.length > 0) {
    return allPaymentEntries
      .filter((h) => !h.voided)
      .reduce((sum, h) => sum + (Number(h.amount) || 0), 0);
  }
  if (typeof vacatedTenant?.totalPaid === "number" && Number.isFinite(vacatedTenant.totalPaid)) {
    return Math.max(0, vacatedTenant.totalPaid);
  }
  return Math.max(0, Number(vacatedTenant?.amountPaid || 0) || 0);
}

/**
 * Reverses a payment or charge entry in place while preserving an audit trail via `voided: true`.
 */
export function voidLedgerEntry(
  tenant: TenantLedgerRecord,
  entryIndex: number,
  voidedBy?: string
): {
  newBalance: number;
  newLastAmountPaid: number;
  updatedHistory: PaymentHistoryEntry[];
} {
  const history = Array.isArray(tenant?.paymentHistory) ? tenant.paymentHistory : [];
  const entry = history[entryIndex];
  if (!entry) {
    throw new Error("Ledger entry not found.");
  }
  if (entry.voided) {
    throw new Error("Ledger entry is already voided.");
  }

  const amount = Math.max(0, Number(entry.amount || 0) || 0);
  const baseBalance = getStoredBalance(tenant);
  const isCharge = entry.type === "charge";
  const newBalance = isCharge ? baseBalance - amount : baseBalance + amount;

  const updatedHistory = history.map((item, idx) =>
    idx === entryIndex
      ? {
          ...item,
          voided: true,
          voidedAt: new Date().toLocaleString(),
          ...(voidedBy ? { voidedBy } : {}),
        }
      : item
  );

  const latestActivePayment = updatedHistory.find(
    (h) => !h.voided && (h.type === "payment" || !h.type)
  );
  const newLastAmountPaid = latestActivePayment
    ? Math.max(0, Number(latestActivePayment.amount || 0) || 0)
    : 0;

  return {
    newBalance,
    newLastAmountPaid,
    updatedHistory,
  };
}
