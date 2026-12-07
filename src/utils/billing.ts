import { auth } from "../firebase";
import type { OrganizationRecord, SubscriptionPlan } from "./tenant";

export type PaymentProvider = "jpesa" | "cash" | "bank_transfer" | "manual";
export type PaymentStatus = "pending" | "completed" | "failed" | "cancelled";

export interface SubscriptionPlanRecord {
  code: string;
  name: string;
  mappedPlan: SubscriptionPlan;
  durationDays: number;
  amount: number;
  currency: "UGX" | "USD";
  isActive: boolean;
  sortOrder: number;
  updatedAt?: string;
}

export interface SubscriptionPaymentRecord {
  id: string;
  orgId: string;
  orgName: string;
  initiatedByUid: string;
  initiatedByName: string;
  initiatedByEmail?: string;
  planCode?: string | null;
  planName?: string;
  durationDays: number;
  amount: number;
  currency: "UGX" | "USD";
  gatewayAmount?: number;
  gatewayCurrency?: "UGX";
  provider: PaymentProvider;
  payerMobile?: string | null;
  merchantTx: string;
  providerTid?: string | null;
  status: PaymentStatus;
  statusMessage?: string | null;
  appliedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanRecord[] = [
  {
    code: "monthly",
    name: "1 Month Plan",
    mappedPlan: "monthly",
    durationDays: 30,
    amount: 150000,
    currency: "UGX",
    isActive: true,
    sortOrder: 1,
  },
  {
    code: "quarterly",
    name: "3 Months Plan",
    mappedPlan: "quarterly",
    durationDays: 90,
    amount: 400000,
    currency: "UGX",
    isActive: true,
    sortOrder: 2,
  },
  {
    code: "annual",
    name: "12 Months Plan",
    mappedPlan: "annual",
    durationDays: 365,
    amount: 1400000,
    currency: "UGX",
    isActive: true,
    sortOrder: 3,
  },
];

/**
 * Normalizes a Ugandan mobile number into JPesa's 2567XXXXXXXX format.
 * Returns null if the input is not a valid 9-digit local mobile suffix.
 */
export function normalizePhoneForJpesa(
  rawMobile: string,
  countryCode = "256"
): string | null {
  const digits = String(rawMobile || "").replace(/\D/g, "");
  const cc = String(countryCode || "256").replace(/\D/g, "") || "256";
  if (!digits) return null;

  let subscriber = digits;
  if (subscriber.startsWith(cc) && subscriber.length === cc.length + 9) {
    subscriber = subscriber.slice(cc.length);
  } else if (subscriber.startsWith("0") && subscriber.length === 10) {
    subscriber = subscriber.slice(1);
  }

  if (subscriber.length !== 9 || !/^[73]\d{8}$/.test(subscriber)) {
    return null;
  }
  return `${cc}${subscriber}`;
}

/**
 * Resolves the authoritative price for an organization & plan, applying any org-level
 * monthly fee override prorated by 30-day months.
 */
export function resolvePlanPriceForOrg(
  plan: Pick<SubscriptionPlanRecord, "amount" | "currency" | "durationDays">,
  org?: Pick<OrganizationRecord, "monthlyFeeOverride" | "currency" | "billingCurrency"> | null
): { amount: number; currency: "UGX" | "USD" } {
  const cur = plan.currency === "USD" ? "USD" : "UGX";
  const override = org?.monthlyFeeOverride;
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    const months = Math.max(1, Math.round(plan.durationDays / 30));
    const computed = override * months;
    return {
      amount: cur === "USD" ? Math.round(computed * 100) / 100 : Math.round(computed),
      currency: cur,
    };
  }
  return {
    amount: cur === "USD" ? Math.round(plan.amount * 100) / 100 : Math.round(plan.amount),
    currency: cur,
  };
}

export function formatBillingMoney(amount: number, currency: "UGX" | "USD" = "UGX"): string {
  const safe = Number(amount || 0);
  if (currency === "USD") {
    return `$${safe.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `UGX ${Math.round(safe).toLocaleString()}`;
}

export function formatPaymentMethod(provider: PaymentProvider): string {
  switch (provider) {
    case "jpesa":
      return "Mobile Money";
    case "bank_transfer":
      return "Bank Transfer";
    case "manual":
      return "Manual Grace";
    case "cash":
    default:
      return "Cash";
  }
}

export function computeStackedExpiryIso(
  existingExpiresAt: string | undefined,
  durationDays: number,
  nowMs: number = Date.now()
): string {
  const parsed = existingExpiresAt ? Date.parse(existingExpiresAt) : NaN;
  const baseMs = Number.isFinite(parsed) && parsed > nowMs ? parsed : nowMs;
  return new Date(baseMs + Math.max(1, Math.round(durationDays)) * 24 * 60 * 60 * 1000).toISOString();
}

export interface InitiateJpesaResult {
  paymentId: string;
  merchantTx: string;
  status: PaymentStatus;
  amount: number;
  currency: "UGX" | "USD";
  gatewayAmount: number;
  gatewayCurrency: "UGX";
  message: string;
}

export interface CheckJpesaStatusResult {
  payment: SubscriptionPaymentRecord;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("You must be signed in to perform billing actions.");
  }
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function initiateJpesaPayment(payload: {
  orgId: string;
  planCode: string;
  mobile: string;
}): Promise<InitiateJpesaResult> {
  const headers = await getAuthHeaders();
  const res = await fetch("/api/jpesa/initiate", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as InitiateJpesaResult & { error?: string };
  if (!res.ok) {
    if (res.status === 500 && !data.error) {
      throw new Error(
        "Billing API server is not running locally. Run `npx wrangler dev --port 8787` or test on your deployed Cloudflare Worker."
      );
    }
    throw new Error(data.error || `Payment initiation failed (${res.status}).`);
  }
  return data;
}

export async function checkJpesaPaymentStatus(payload: {
  paymentId: string;
  orgId: string;
}): Promise<CheckJpesaStatusResult> {
  const headers = await getAuthHeaders();
  const res = await fetch("/api/jpesa/check-status", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as CheckJpesaStatusResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Status check failed (${res.status}).`);
  }
  return data;
}
