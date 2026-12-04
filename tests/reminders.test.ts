import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMailtoReminderUrl,
  buildRentReminderMessage,
  buildWhatsAppReminderUrl,
  normalizePhoneForWhatsApp,
  parseContactChannels,
} from "../src/utils/reminders.ts";

describe("reminder contact normalization", () => {
  it("normalizes Ugandan local numbers to 256 format and preserves international numbers", () => {
    assert.equal(normalizePhoneForWhatsApp("0772 123 456"), "256772123456");
    assert.equal(normalizePhoneForWhatsApp("+256 701-555-888"), "256701555888");
    assert.equal(normalizePhoneForWhatsApp("772123456"), "256772123456");
    assert.equal(normalizePhoneForWhatsApp("tenant@example.com"), null);
    assert.equal(normalizePhoneForWhatsApp("12345"), null);
  });

  it("extracts both email and phone channels from mixed contact strings", () => {
    const both = parseContactChannels("0772123456 / john.doe@gmail.com");
    assert.equal(both.phoneDigits, "256772123456");
    assert.equal(both.email, "john.doe@gmail.com");

    const emailOnly = parseContactChannels("Tenant@Firm.ug");
    assert.equal(emailOnly.email, "tenant@firm.ug");
    assert.equal(emailOnly.phoneDigits, null);
  });
});

describe("reminder message and link builders", () => {
  it("builds overdue message and encodes WhatsApp/mailto URLs", () => {
    const draft = buildRentReminderMessage({
      tenantName: "Jane Doe",
      propertyName: "Buwembo Plaza Unit 2",
      effectiveArrears: 1_500_000,
      rentAmount: 1_500_000,
      paidUntilDisplay: "Nov 1, 2026",
      daysLate: 26,
      formatAmount: (v) => `UGX ${v.toLocaleString()}`,
    });

    assert.match(draft.subject, /Rent Arrears Reminder/);
    assert.match(draft.body, /Jane Doe/);
    assert.match(draft.body, /Buwembo Plaza Unit 2/);
    assert.match(draft.body, /1,500,000/);
    assert.match(draft.body, /26 days overdue/);

    const waUrl = buildWhatsAppReminderUrl("256772123456", draft.body);
    assert.ok(waUrl.startsWith("https://wa.me/256772123456?text="));

    const mailUrl = buildMailtoReminderUrl("jane@example.com", draft.subject, draft.body);
    assert.ok(mailUrl.startsWith("mailto:jane@example.com?subject="));
  });
});
