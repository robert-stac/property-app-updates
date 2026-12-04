import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FOUNDING_ORG,
  FOUNDING_ORG_ID,
  buildWelcomeHandoverText,
  computeExpiryDateForPlan,
  evaluateOrgSubscription,
  getOrgBrandDisplayName,
  isFoundingRootOrg,
  resolveOrgCollectionSegments,
  resolveOrgDocSegments,
  slugifyOrgName,
} from "../src/utils/tenant.ts";

describe("organization path isolation", () => {
  it("keeps founding workspace on root collections while isolating client organizations", () => {
    assert.equal(DEFAULT_FOUNDING_ORG.id, FOUNDING_ORG_ID);
    assert.equal(isFoundingRootOrg(DEFAULT_FOUNDING_ORG), true);
    assert.deepEqual(
      resolveOrgCollectionSegments(DEFAULT_FOUNDING_ORG, "tenants"),
      ["tenants"]
    );
    assert.deepEqual(
      resolveOrgDocSegments(DEFAULT_FOUNDING_ORG, "properties", "prop-1"),
      ["properties", "prop-1"]
    );

    const clientOrg = {
      ...DEFAULT_FOUNDING_ORG,
      id: "kampala-estates",
      name: "Kampala Estates Ltd",
      brandingMode: "custom" as const,
      useRootCollections: false,
    };
    assert.equal(isFoundingRootOrg(clientOrg), false);
    assert.deepEqual(resolveOrgCollectionSegments(clientOrg, "tenants"), [
      "organizations",
      "kampala-estates",
      "tenants",
    ]);
    assert.deepEqual(resolveOrgDocSegments(clientOrg, "repairs", "rep-9"), [
      "organizations",
      "kampala-estates",
      "repairs",
      "rep-9",
    ]);
  });

  it("slugifies company names and resolves display branding safely", () => {
    assert.equal(slugifyOrgName("  Horizon Properties (U) Ltd! "), "horizon-properties-u-ltd");
    assert.equal(slugifyOrgName("***"), "workspace");
    assert.equal(getOrgBrandDisplayName(DEFAULT_FOUNDING_ORG), "Fisk (U) Limited");
    assert.equal(
      getOrgBrandDisplayName({
        name: "Kampala Estates Ltd",
        managementCompany: "Kampala Estates",
        brandingMode: "custom",
      }),
      "Kampala Estates"
    );
  });
});

describe("subscription evaluation and grace periods", () => {
  const baseOrg = {
    isActive: true,
    subscriptionStatus: "active" as const,
    subscriptionPlan: "monthly" as const,
    subscriptionExpiresAt: "2026-12-01T00:00:00.000Z",
    gracePeriodDays: 3,
  };

  it("allows active plans and computes grace period before hard lock", () => {
    const beforeExpiry = Date.parse("2026-11-28T00:00:00.000Z");
    const active = evaluateOrgSubscription(baseOrg, beforeExpiry);
    assert.equal(active.isLocked, false);
    assert.equal(active.inGracePeriod, false);
    assert.equal(active.daysRemaining, 3);

    const insideGrace = Date.parse("2026-12-02T12:00:00.000Z");
    const grace = evaluateOrgSubscription(baseOrg, insideGrace);
    assert.equal(grace.isLocked, false);
    assert.equal(grace.inGracePeriod, true);
    assert.equal(grace.graceDaysRemaining, 2);

    const pastGrace = Date.parse("2026-12-05T00:00:00.000Z");
    const locked = evaluateOrgSubscription(baseOrg, pastGrace);
    assert.equal(locked.isLocked, true);
    assert.equal(locked.inGracePeriod, false);
  });

  it("locks paused or cancelled orgs immediately and never expires lifetime plans", () => {
    const paused = evaluateOrgSubscription(
      { ...baseOrg, isActive: false, notes: "Overdue invoice" },
      Date.parse("2026-11-20T00:00:00.000Z")
    );
    assert.equal(paused.isLocked, true);
    assert.equal(paused.reason, "Overdue invoice");

    const lifetime = evaluateOrgSubscription(
      {
        ...baseOrg,
        subscriptionPlan: "lifetime",
        subscriptionExpiresAt: "2020-01-01T00:00:00.000Z",
      },
      Date.parse("2030-01-01T00:00:00.000Z")
    );
    assert.equal(lifetime.isLocked, false);
  });

  it("computes plan expiration dates and formats handover text", () => {
    const start = new Date("2026-11-01T00:00:00.000Z");
    assert.equal(
      computeExpiryDateForPlan("monthly", undefined, start),
      "2026-12-01T00:00:00.000Z"
    );
    assert.equal(
      computeExpiryDateForPlan("trial", 10, start),
      "2026-11-11T00:00:00.000Z"
    );

    const text = buildWelcomeHandoverText({
      orgId: "horizon-ltd",
      companyName: "Horizon Properties Ltd",
      slug: "horizon-ltd",
      ownerEmail: "admin@horizon.co.ug",
      tempPassword: "TempPassword123",
      plan: "annual",
      expiresAt: "2027-11-01T00:00:00.000Z",
      appUrl: "https://example.com",
      createdAt: start.toISOString(),
    });
    assert.match(text, /Horizon Properties Ltd/);
    assert.match(text, /admin@horizon\.co\.ug/);
    assert.match(text, /ANNUAL/);
  });
});
