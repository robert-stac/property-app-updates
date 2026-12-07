export type UserRole = "super_admin" | "admin" | "user";

export type SubscriptionStatus =
  | "active"
  | "trial"
  | "past_due"
  | "suspended"
  | "cancelled";

export type SubscriptionPlan =
  | "trial"
  | "monthly"
  | "quarterly"
  | "annual"
  | "lifetime";

export type BrandingMode = "founding" | "custom";

export type OrgCollectionName =
  | "properties"
  | "tenants"
  | "repairs"
  | "vacatedTenants";

export interface OrganizationRecord {
  id: string;
  name: string;
  managementCompany?: string;
  slug: string;
  ownerEmail?: string;
  contactPhone?: string;
  brandingMode: BrandingMode;
  useRootCollections?: boolean;
  addressLines: string[];
  contactLine: string;
  emailLine: string;
  logoDataUrl?: string;
  primaryColor?: string;
  currency: "UGX" | "USD";
  billingCurrency?: "UGX" | "USD" | "CHOICE";
  monthlyFeeOverride?: number | null;
  phoneCountryCode?: string;
  subscriptionStatus: SubscriptionStatus;
  subscriptionPlan: SubscriptionPlan;
  subscriptionExpiresAt: string;
  subscriptionLastRenewedAt?: string;
  gracePeriodDays: number;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SubscriptionEvaluation {
  isLocked: boolean;
  inGracePeriod: boolean;
  daysRemaining: number;
  graceDaysRemaining: number;
  reason?: string;
}

export interface TenantHandoverCard {
  orgId: string;
  companyName: string;
  slug: string;
  ownerEmail: string;
  tempPassword: string;
  plan: SubscriptionPlan;
  expiresAt: string;
  appUrl: string;
  createdAt: string;
}

export const FOUNDING_ORG_ID = "fisk-buwembo";

export const PLAN_DURATION_DAYS: Record<SubscriptionPlan, number> = {
  trial: 14,
  monthly: 30,
  quarterly: 90,
  annual: 365,
  lifetime: 36500,
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_FOUNDING_ORG: OrganizationRecord = {
  id: FOUNDING_ORG_ID,
  name: "Buwembo & Co. Advocates",
  managementCompany: "Fisk (U) Limited",
  slug: "fisk-buwembo",
  brandingMode: "founding",
  useRootCollections: true,
  addressLines: [
    "34 Hannington Road, George Courts, Ground Floor.",
    "P.O. Box 8251, Kampala.",
  ],
  contactLine: "Office Line: 0414-351335 or Tel: 0786328754.",
  emailLine: "Email: fiskugandaltd@gmail.com / kawooyagw@gmail.com",
  primaryColor: "#132333",
  currency: "UGX",
  subscriptionStatus: "active",
  subscriptionPlan: "lifetime",
  subscriptionExpiresAt: "2099-12-31T23:59:59.000Z",
  gracePeriodDays: 7,
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

/**
 * Normalizes a company name or identifier into a lowercase Firestore-safe slug.
 */
export function slugifyOrgName(raw: string): string {
  const cleaned = (raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "workspace";
}

/**
 * Returns true when an organization uses legacy top-level Firestore collections
 * (reserved strictly for the founding Buwembo / Fisk workspace).
 */
export function isFoundingRootOrg(org?: Pick<OrganizationRecord, "id" | "useRootCollections"> | null): boolean {
  if (!org) return true;
  if (typeof org.useRootCollections === "boolean") {
    return org.useRootCollections;
  }
  return org.id === FOUNDING_ORG_ID;
}

/**
 * Resolves the Firestore path segments for a tenant-scoped collection.
 */
export function resolveOrgCollectionSegments(
  org: Pick<OrganizationRecord, "id" | "useRootCollections"> | null | undefined,
  colName: OrgCollectionName
): [string] | [string, string, string] {
  if (!org || isFoundingRootOrg(org)) {
    return [colName];
  }
  return ["organizations", org.id, colName];
}

/**
 * Resolves the Firestore path segments for a single tenant-scoped document.
 */
export function resolveOrgDocSegments(
  org: Pick<OrganizationRecord, "id" | "useRootCollections"> | null | undefined,
  colName: OrgCollectionName,
  docId: string
): [string, string] | [string, string, string, string] {
  if (!org || isFoundingRootOrg(org)) {
    return [colName, docId];
  }
  return ["organizations", org.id, colName, docId];
}

/**
 * Returns the formal display name used on headers, lock screens, and reminders.
 */
export function getOrgBrandDisplayName(
  org?: Pick<OrganizationRecord, "name" | "managementCompany" | "brandingMode"> | null
): string {
  if (!org) return "Buwembo & Co. Advocates";
  if (org.brandingMode === "founding") {
    return org.managementCompany?.trim() || "Fisk (U) Limited";
  }
  return org.managementCompany?.trim() || org.name.trim() || "Property Management";
}

/**
 * Computes an ISO expiration timestamp for the selected subscription plan.
 */
export function computeExpiryDateForPlan(
  plan: SubscriptionPlan,
  customDays?: number,
  fromDate: Date = new Date()
): string {
  const days =
    typeof customDays === "number" && Number.isFinite(customDays) && customDays > 0
      ? Math.round(customDays)
      : PLAN_DURATION_DAYS[plan] ?? 30;
  return new Date(fromDate.getTime() + days * MS_PER_DAY).toISOString();
}

/**
 * Evaluates whether an organization's subscription currently allows workspace access.
 */
export function evaluateOrgSubscription(
  org: Pick<
    OrganizationRecord,
    | "isActive"
    | "subscriptionStatus"
    | "subscriptionPlan"
    | "subscriptionExpiresAt"
    | "gracePeriodDays"
    | "notes"
  >,
  nowMs: number = Date.now()
): SubscriptionEvaluation {
  if (!org.isActive || org.subscriptionStatus === "suspended") {
    return {
      isLocked: true,
      inGracePeriod: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      reason:
        org.notes?.trim() ||
        "This workspace has been paused by the platform administrator.",
    };
  }

  if (org.subscriptionStatus === "cancelled") {
    return {
      isLocked: true,
      inGracePeriod: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      reason:
        org.notes?.trim() ||
        "This subscription has been cancelled. Contact support to reactivate.",
    };
  }

  if (org.subscriptionPlan === "lifetime") {
    return {
      isLocked: false,
      inGracePeriod: false,
      daysRemaining: Number.POSITIVE_INFINITY,
      graceDaysRemaining: 0,
    };
  }

  const expiryMs = Date.parse(org.subscriptionExpiresAt || "");
  if (Number.isNaN(expiryMs)) {
    return {
      isLocked: false,
      inGracePeriod: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
    };
  }

  const graceDays = Math.max(0, Math.round(Number(org.gracePeriodDays ?? 3)));
  const cutoffMs = expiryMs + graceDays * MS_PER_DAY;

  if (nowMs <= expiryMs) {
    return {
      isLocked: false,
      inGracePeriod: false,
      daysRemaining: Math.max(0, Math.ceil((expiryMs - nowMs) / MS_PER_DAY)),
      graceDaysRemaining: graceDays,
    };
  }

  if (nowMs <= cutoffMs) {
    return {
      isLocked: false,
      inGracePeriod: true,
      daysRemaining: 0,
      graceDaysRemaining: Math.max(1, Math.ceil((cutoffMs - nowMs) / MS_PER_DAY)),
      reason:
        "Your subscription period has ended and is currently in its grace window. Please renew soon.",
    };
  }

  return {
    isLocked: true,
    inGracePeriod: false,
    daysRemaining: 0,
    graceDaysRemaining: 0,
    reason:
      "Subscription and grace period have expired. Renew your plan to unlock operations.",
  };
}

/**
 * Formats onboarding credentials for copying or emailing to a newly registered org admin.
 */
export function buildWelcomeHandoverText(card: TenantHandoverCard): string {
  const expiryDisplay = new Date(card.expiresAt).toLocaleDateString(undefined, {
    dateStyle: "medium",
  });
  return [
    `Welcome to Property Management Portal — ${card.companyName}`,
    "",
    `Workspace ID: ${card.orgId}`,
    `Portal URL: ${card.appUrl}`,
    `Admin Email: ${card.ownerEmail}`,
    `Temporary Password: ${card.tempPassword}`,
    `Plan: ${card.plan.toUpperCase()} (Valid until ${expiryDisplay})`,
    "",
    "Please sign in and use 'Forgot password?' or contact your admin after first login to set a personal password.",
    "You can also upload your company logo and letterhead details inside System Settings.",
  ].join("\n");
}
