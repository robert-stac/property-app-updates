import React, { useEffect, useState } from "react";
import { Check, Copy, Mail, MessageSquare, Printer, X } from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { useData, type TenantRecord } from "../context/DataContext";
import { getOrgBrandDisplayName } from "../utils/tenant";
import { calculateTenantLedgerState, formatDisplayDate } from "../utils/ledger";
import {
  buildMailtoReminderUrl,
  buildRentReminderMessage,
  buildWhatsAppReminderUrl,
  normalizePhoneForWhatsApp,
  parseContactChannels,
} from "../utils/reminders";

interface Props {
  tenant: TenantRecord | null;
  propertyName: string;
  onClose: () => void;
  onPrintDemandNotice?: (tenant: TenantRecord) => void;
}

const ReminderModal: React.FC<Props> = ({
  tenant,
  propertyName,
  onClose,
  onPrintDemandNotice,
}) => {
  const { formatUgx } = useCurrency();
  const { activeOrg } = useData();
  const [phoneInput, setPhoneInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    const channels = parseContactChannels(tenant.contact);
    const ledger = calculateTenantLedgerState(tenant);
    const draft = buildRentReminderMessage({
      tenantName: tenant.name || "Tenant",
      propertyName,
      effectiveArrears: ledger.effectiveArrears,
      rentAmount: Number(tenant.rentAmount || 0),
      paidUntilDisplay: formatDisplayDate(tenant.paidUntil),
      daysLate: ledger.daysLate,
      formatAmount: formatUgx,
      senderName: getOrgBrandDisplayName(activeOrg),
    });
    setPhoneInput(channels.phoneDigits ? `+${channels.phoneDigits}` : tenant.contact && !channels.email ? tenant.contact : "");
    setEmailInput(channels.email || "");
    setSubject(draft.subject);
    setMessage(draft.body);
    setCopied(false);
  }, [tenant, propertyName, formatUgx, activeOrg]);

  if (!tenant) return null;

  const ledger = calculateTenantLedgerState(tenant);
  const normalizedPhone = normalizePhoneForWhatsApp(phoneInput);
  const trimmedEmail = emailInput.trim();
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Could not copy automatically. Please select and copy the message text.");
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-gray-100 overflow-hidden">
        <div className="bg-blue-50 px-6 py-4 border-b border-blue-100 flex justify-between items-center">
          <div>
            <h2 className="font-bold text-gray-900 text-lg flex items-center gap-2">
              <MessageSquare size={18} className="text-blue-700" />
              Send Rent Reminder
            </h2>
            <p className="text-xs text-blue-700 font-semibold">
              {tenant.name} • {propertyName || "Unassigned Unit"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                WhatsApp Phone
              </label>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="e.g. 0772123456"
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="tenant@email.com"
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
              Message Preview
            </label>
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs leading-relaxed outline-none focus:border-blue-500 resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={
                normalizedPhone
                  ? buildWhatsAppReminderUrl(normalizedPhone, message)
                  : undefined
              }
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (!normalizedPhone) {
                  e.preventDefault();
                  alert("Please enter a valid phone number for WhatsApp.");
                }
              }}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                normalizedPhone
                  ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
                  : "bg-gray-100 text-gray-400 cursor-not-allowed"
              }`}
            >
              <MessageSquare size={15} />
              WhatsApp
            </a>

            <a
              href={
                isValidEmail
                  ? buildMailtoReminderUrl(trimmedEmail, subject, message)
                  : undefined
              }
              onClick={(e) => {
                if (!isValidEmail) {
                  e.preventDefault();
                  alert("Please enter a valid email address.");
                }
              }}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                isValidEmail
                  ? "bg-blue-900 text-white hover:bg-blue-800 shadow-sm"
                  : "bg-gray-100 text-gray-400 cursor-not-allowed"
              }`}
            >
              <Mail size={15} />
              Email
            </a>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 py-2.5 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all"
            >
              {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              {copied ? "Copied!" : "Copy Text"}
            </button>
            {onPrintDemandNotice && ledger.effectiveArrears > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPrintDemandNotice(tenant);
                }}
                className="flex-1 py-2.5 px-3 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all"
              >
                <Printer size={14} />
                Demand Notice
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReminderModal;
