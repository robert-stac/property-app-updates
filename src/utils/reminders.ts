export interface ContactChannels {
  email: string | null;
  phoneDigits: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Extracts a normalized email address or international phone digits (defaulting 07xxxxxxxx
 * Ugandan local numbers to 256xxxxxxxxx) from a raw contact string.
 */
export function parseContactChannels(contact?: string | null): ContactChannels {
  if (!contact || typeof contact !== "string") {
    return { email: null, phoneDigits: null };
  }

  const trimmed = contact.trim();
  if (!trimmed) return { email: null, phoneDigits: null };

  const tokens = trimmed.split(/[\s,;/|]+/).filter(Boolean);
  let email: string | null = null;
  let phoneDigits: string | null = null;

  for (const token of tokens) {
    if (!email && EMAIL_PATTERN.test(token)) {
      email = token.toLowerCase();
      continue;
    }
    if (!phoneDigits) {
      const candidate = normalizePhoneForWhatsApp(token);
      if (candidate) phoneDigits = candidate;
    }
  }

  if (!email && EMAIL_PATTERN.test(trimmed)) {
    email = trimmed.toLowerCase();
  }
  if (!phoneDigits && !email) {
    phoneDigits = normalizePhoneForWhatsApp(trimmed);
  }

  return { email, phoneDigits };
}

/**
 * Normalizes a phone string to WhatsApp digits without leading '+'.
 * Converts Ugandan 10-digit 07xxxxxxxx / 03xxxxxxxx numbers to 256xxxxxxxxx.
 */
export function normalizePhoneForWhatsApp(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (raw.includes("@")) return null;

  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (!cleaned) return null;

  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return null;

  if (hasPlus) {
    return digits.length >= 9 && digits.length <= 15 ? digits : null;
  }

  if (digits.startsWith("00") && digits.length >= 11) {
    const intl = digits.slice(2);
    return intl.length <= 15 ? intl : null;
  }

  if (digits.startsWith("0") && digits.length === 10) {
    return `256${digits.slice(1)}`;
  }

  if (digits.length === 9 && /^[2347]/.test(digits)) {
    return `256${digits}`;
  }

  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export interface RentReminderParams {
  tenantName: string;
  propertyName: string;
  effectiveArrears: number;
  rentAmount: number;
  paidUntilDisplay: string;
  daysLate: number;
  formatAmount: (ugx: number) => string;
  senderName?: string;
}

/**
 * Builds a polite rent reminder message tailored to arrears vs upcoming due date.
 */
export function buildRentReminderMessage(params: RentReminderParams): {
  subject: string;
  body: string;
} {
  const {
    tenantName,
    propertyName,
    effectiveArrears,
    rentAmount,
    paidUntilDisplay,
    daysLate,
    formatAmount,
    senderName = "Buwembo & Co. Advocates",
  } = params;
  const unit = propertyName || "your rented unit";

  if (effectiveArrears > 0) {
    const overdueClause =
      daysLate > 0
        ? ` (paid period ended ${paidUntilDisplay}, ${daysLate} day${daysLate === 1 ? "" : "s"} overdue)`
        : ` (paid period through ${paidUntilDisplay})`;
    return {
      subject: `Rent Arrears Reminder - ${unit}`,
      body: `Hello ${tenantName},\n\nThis is a polite reminder from ${senderName} regarding ${unit}. Your account currently shows an outstanding balance of ${formatAmount(effectiveArrears)}${overdueClause}.\n\nKindly arrange payment at your earliest convenience and share your payment reference so we can issue an official receipt.\n\nThank you.`,
    };
  }

  return {
    subject: `Upcoming Rent Reminder - ${unit}`,
    body: `Hello ${tenantName},\n\nThis is a friendly reminder from ${senderName} that your rent of ${formatAmount(rentAmount)} for ${unit} is due by ${paidUntilDisplay}.\n\nPlease share your payment confirmation once settled so we can update your records and issue a receipt.\n\nThank you.`,
  };
}

/**
 * Builds a pre-filled WhatsApp click-to-chat URL.
 */
export function buildWhatsAppReminderUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

/**
 * Builds a pre-filled mailto: URL.
 */
export function buildMailtoReminderUrl(
  email: string,
  subject: string,
  message: string
): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}
