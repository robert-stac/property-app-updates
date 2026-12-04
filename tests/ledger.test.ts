import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addMonthsSafe,
  calculateChargeUpdate,
  calculatePaymentSettlement,
  calculateTenantLedgerState,
  computeStoredBalanceForTarget,
  formatDisplayDate,
  formatISODateLocal,
  generateReceiptNumber,
  getElapsedBillingCycles,
  getTenantTotalPaid,
  getVacatedTenantTotalPaid,
  parseISODateLocal,
  voidLedgerEntry,
} from "../src/utils/ledger.ts";

describe("local date helpers", () => {
  it("parses and formats YYYY-MM-DD in local time without off-by-one UTC drift", () => {
    const parsed = parseISODateLocal("2026-10-01");
    assert.ok(parsed);
    assert.equal(parsed.getFullYear(), 2026);
    assert.equal(parsed.getMonth(), 9);
    assert.equal(parsed.getDate(), 1);
    assert.equal(formatISODateLocal(parsed), "2026-10-01");
  });

  it("returns null for invalid or missing date strings", () => {
    assert.equal(parseISODateLocal(undefined), null);
    assert.equal(parseISODateLocal(""), null);
    assert.equal(parseISODateLocal("2026-02-30"), null);
    assert.equal(formatDisplayDate(undefined), "—");
  });

  it("clamps month-end additions safely and preserves anchor day", () => {
    const jan31 = new Date(2026, 0, 31);
    const feb = addMonthsSafe(jan31, 1, 31);
    const mar = addMonthsSafe(jan31, 2, 31);
    assert.equal(formatISODateLocal(feb), "2026-02-28");
    assert.equal(formatISODateLocal(mar), "2026-03-31");
  });
});

describe("billing cycles and arrears calculation", () => {
  it("counts 0 elapsed cycles on or before paidUntil", () => {
    const today = new Date(2026, 10, 26); // 2026-11-26
    const sameDay = getElapsedBillingCycles("2026-11-26", "Monthly", today);
    assert.equal(sameDay.cyclesElapsed, 0);
    assert.equal(sameDay.daysLate, 0);

    const future = getElapsedBillingCycles("2026-12-15", "Monthly", today);
    assert.equal(future.cyclesElapsed, 0);
    assert.equal(future.daysLate, 0);
  });

  it("counts exact elapsed cycles using strict cursor < today boundary", () => {
    const today = new Date(2026, 10, 26); // 2026-11-26
    // Exactly 1 month after 2026-10-26 is still within the 1st overdue cycle
    const oneMonthLater = getElapsedBillingCycles("2026-10-26", "Monthly", today);
    assert.equal(oneMonthLater.cyclesElapsed, 1);
    assert.equal(formatISODateLocal(oneMonthLater.nextCycleCursor), "2026-11-26");
    assert.equal(oneMonthLater.daysLate, 31);

    // 1 day after the 1-month anniversary enters the 2nd overdue cycle
    const twoCycles = getElapsedBillingCycles("2026-10-25", "Monthly", today);
    assert.equal(twoCycles.cyclesElapsed, 2);
    assert.equal(formatISODateLocal(twoCycles.nextCycleCursor), "2026-12-25");
  });

  it("handles quarterly and yearly frequencies", () => {
    const today = new Date(2026, 10, 26); // 2026-11-26
    const quarterly = getElapsedBillingCycles("2026-05-26", "3 Months", today);
    // 2026-05-26 -> +3m = 2026-08-26 (< today) -> +3m = 2026-11-26 (== today, stops) => 2 cycles
    assert.equal(quarterly.cyclesElapsed, 2);
    assert.equal(formatISODateLocal(quarterly.nextCycleCursor), "2026-11-26");
  });

  it("preserves negative credit against elapsed auto-accrual", () => {
    const today = new Date(2026, 10, 26);
    const state = calculateTenantLedgerState(
      {
        rentAmount: 1_000_000,
        rentFrequency: "Monthly",
        paidUntil: "2026-10-26",
        cumulativeBalance: -1_200_000,
      },
      today
    );
    assert.equal(state.cyclesElapsed, 1);
    assert.equal(state.rawBalance, -200_000);
    assert.equal(state.effectiveArrears, 0);
    assert.equal(state.creditBalance, 200_000);
  });

  it("computes stored baseBalance needed to match an exact displayed balance", () => {
    const today = new Date(2026, 10, 27);
    const storedForZero = computeStoredBalanceForTarget(
      0,
      500_000,
      "Monthly",
      "2026-10-01",
      today
    );
    assert.equal(storedForZero, -1_000_000);
    const clearedCheck = calculateTenantLedgerState(
      {
        rentAmount: 500_000,
        rentFrequency: "Monthly",
        paidUntil: "2026-10-01",
        cumulativeBalance: storedForZero,
      },
      today
    );
    assert.equal(clearedCheck.rawBalance, 0);
    assert.equal(clearedCheck.effectiveArrears, 0);

    const storedForArrears = computeStoredBalanceForTarget(
      1_500_000,
      500_000,
      "Monthly",
      "2026-10-01",
      today
    );
    assert.equal(storedForArrears, 500_000);
    const arrearsCheck = calculateTenantLedgerState(
      {
        rentAmount: 500_000,
        rentFrequency: "Monthly",
        paidUntil: "2026-10-01",
        cumulativeBalance: storedForArrears,
      },
      today
    );
    assert.equal(arrearsCheck.effectiveArrears, 1_500_000);
  });
});

describe("payment settlement and charge updates", () => {
  it("settles overdue rent + partial advance credit and advances paidUntil without UTC shift", () => {
    const today = new Date(2026, 10, 26); // 2026-11-26
    const result = calculatePaymentSettlement(
      {
        rentAmount: 1_000_000,
        rentFrequency: "Monthly",
        paidUntil: "2026-10-01", // 2 cycles elapsed (2026-11-01, 2026-12-01)
        cumulativeBalance: 0,
      },
      2_500_000,
      today
    );
    // Accrued 2M -> 2.5M payment covers 2M + 500k partial credit, paidUntil advances to 2026-12-01
    assert.equal(result.newPaidUntil, "2026-12-01");
    assert.equal(result.newBalance, -500_000);
  });

  it("advances full extra cycles when overpayment exceeds rentAmount", () => {
    const today = new Date(2026, 10, 26);
    const result = calculatePaymentSettlement(
      {
        rentAmount: 500_000,
        rentFrequency: "Monthly",
        paidUntil: "2026-12-01",
        cumulativeBalance: -200_000, // 200k existing credit
      },
      800_000,
      today
    );
    // Total credit = 1,000,000 = 2 full months ahead -> 2027-02-01, 0 balance
    assert.equal(result.newPaidUntil, "2027-02-01");
    assert.equal(result.newBalance, 0);
  });

  it("advances paidUntil only by cycles covered when paying part of multi-month arrears", () => {
    const today = new Date(2026, 11, 4); // 2026-12-04
    const initial = {
      rentAmount: 500_000,
      rentFrequency: "Monthly",
      paidUntil: "2026-09-30", // 3 cycles elapsed: Oct 30, Nov 30, Dec 30
      cumulativeBalance: 0,
    };

    // Paying 1 month should advance Sep 30 -> Oct 30 (NOT Dec 30) and preserve 2M arrears
    const afterOneMonth = calculatePaymentSettlement(initial, 500_000, today);
    assert.equal(afterOneMonth.newPaidUntil, "2026-10-30");
    assert.equal(afterOneMonth.newBalance, 0);

    const nextState = calculateTenantLedgerState(
      {
        ...initial,
        paidUntil: afterOneMonth.newPaidUntil,
        cumulativeBalance: afterOneMonth.newBalance,
      },
      today
    );
    assert.equal(nextState.effectiveArrears, 1_000_000);
    assert.equal(nextState.cyclesElapsed, 2);
    assert.equal(nextState.daysLate, 35);

    // Partial < 1 month payment keeps paidUntil at Sep 30, then completion advances to Oct 30
    const partial = calculatePaymentSettlement(initial, 300_000, today);
    assert.equal(partial.newPaidUntil, "2026-09-30");
    assert.equal(partial.newBalance, -300_000);

    const partialState = calculateTenantLedgerState(
      {
        ...initial,
        paidUntil: partial.newPaidUntil,
        cumulativeBalance: partial.newBalance,
      },
      today
    );
    assert.equal(partialState.effectiveArrears, 1_200_000);

    const completedFirstMonth = calculatePaymentSettlement(
      {
        ...initial,
        paidUntil: partial.newPaidUntil,
        cumulativeBalance: partial.newBalance,
      },
      200_000,
      today
    );
    assert.equal(completedFirstMonth.newPaidUntil, "2026-10-30");
    assert.equal(completedFirstMonth.newBalance, 0);
  });

  it("avoids double-billing when manually billing a rent cycle and computes surcharge on effective arrears", () => {
    const today = new Date(2026, 10, 26);
    const tenant = {
      rentAmount: 1_000_000,
      rentFrequency: "Monthly",
      paidUntil: "2026-10-26", // 1 cycle elapsed => 1M effective arrears
      cumulativeBalance: 0,
    };
    const charge = calculateChargeUpdate(
      tenant,
      1_000_000,
      {
        applySurcharge: true,
        surchargeRate: 5,
        advanceBillingCycle: true,
      },
      today
    );
    assert.equal(charge.surchargeAmount, 50_000);
    assert.equal(charge.totalCharge, 1_050_000);
    assert.equal(charge.newPaidUntil, "2026-11-26");
    assert.equal(charge.newBalance, 1_050_000);

    // Verify resulting state does NOT double-bill the 1M cycle
    const updatedState = calculateTenantLedgerState(
      {
        ...tenant,
        paidUntil: charge.newPaidUntil,
        cumulativeBalance: charge.newBalance,
      },
      today
    );
    assert.equal(updatedState.effectiveArrears, 1_050_000);
  });
});

describe("revenue totals", () => {
  it("sums payment entries and ignores charge entries, falling back to lastAmountPaid for legacy tenants", () => {
    assert.equal(
      getTenantTotalPaid({
        lastAmountPaid: 500_000,
        paymentHistory: [],
      }),
      500_000
    );

    assert.equal(
      getTenantTotalPaid({
        lastAmountPaid: 500_000,
        paymentHistory: [{ date: "today", amount: 1_000_000, type: "charge" }],
      }),
      500_000
    );

    assert.equal(
      getTenantTotalPaid({
        lastAmountPaid: 300_000,
        paymentHistory: [
          { date: "d2", amount: 300_000, type: "payment" },
          { date: "d1", amount: 500_000, type: "payment" },
          { date: "c1", amount: 800_000, type: "charge" },
        ],
      }),
      800_000
    );
  });

  it("reads vacated tenant revenue from totalPaid, paymentHistory, or legacy amountPaid", () => {
    assert.equal(getVacatedTenantTotalPaid({ totalPaid: 1_200_000, amountPaid: 400_000 }), 1_200_000);
    assert.equal(getVacatedTenantTotalPaid({ amountPaid: 400_000 }), 400_000);
  });
});

describe("voiding ledger entries", () => {
  it("reverses a mistaken payment, updates balance and lastAmountPaid, and excludes it from revenue", () => {
    const tenant = {
      cumulativeBalance: 200_000,
      lastAmountPaid: 300_000,
      paymentHistory: [
        { date: "d2", amount: 300_000, type: "payment" as const },
        { date: "d1", amount: 500_000, type: "payment" as const },
      ],
    };
    const res = voidLedgerEntry(tenant, 0);
    assert.equal(res.newBalance, 500_000);
    assert.equal(res.newLastAmountPaid, 500_000);
    assert.equal(res.updatedHistory[0].voided, true);
    assert.equal(
      getTenantTotalPaid({
        lastAmountPaid: res.newLastAmountPaid,
        paymentHistory: res.updatedHistory,
      }),
      500_000
    );
  });

  it("drops total paid to 0 when the only payment entry is voided", () => {
    const tenant = {
      cumulativeBalance: 0,
      lastAmountPaid: 400_000,
      paymentHistory: [{ date: "d1", amount: 400_000, type: "payment" as const }],
    };
    const res = voidLedgerEntry(tenant, 0);
    assert.equal(res.newBalance, 400_000);
    assert.equal(res.newLastAmountPaid, 0);
    assert.equal(
      getTenantTotalPaid({
        lastAmountPaid: res.newLastAmountPaid,
        paymentHistory: res.updatedHistory,
      }),
      0
    );
  });

  it("reverses a charge entry, stores voidedBy, and prevents double-voiding", () => {
    const tenant = {
      cumulativeBalance: 1_050_000,
      lastAmountPaid: 0,
      paymentHistory: [
        { date: "c2", amount: 50_000, type: "charge" as const, description: "5% Surcharge" },
        { date: "c1", amount: 1_000_000, type: "charge" as const, description: "Rent" },
      ],
    };
    const res = voidLedgerEntry(tenant, 0, "Admin User");
    assert.equal(res.newBalance, 1_000_000);
    assert.equal(res.updatedHistory[0].voidedBy, "Admin User");
    assert.throws(() => voidLedgerEntry({ ...tenant, paymentHistory: res.updatedHistory }, 0));
  });

  it("generates formatted receipt numbers with date prefix", () => {
    const receipt = generateReceiptNumber(new Date(2026, 10, 27));
    assert.match(receipt, /^RCP-20261127-[A-Z0-9]{4}$/);
  });
});
