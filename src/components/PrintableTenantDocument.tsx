import React from "react";
import { Printer, X } from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { useData, type TenantRecord } from "../context/DataContext";
import { getOrgBrandDisplayName } from "../utils/tenant";
import {
  calculateTenantLedgerState,
  formatDisplayDate,
  getTenantTotalPaid,
  type PaymentHistoryEntry,
} from "../utils/ledger";
import FiskHeader from "./FiskHeader";

export type PrintableDocRequest =
  | { type: "receipt"; tenant: TenantRecord; entry: PaymentHistoryEntry }
  | { type: "statement"; tenant: TenantRecord }
  | { type: "demand"; tenant: TenantRecord };

interface Props {
  docRequest: PrintableDocRequest | null;
  propertyName: string;
  onClose: () => void;
}

const PrintableTenantDocument: React.FC<Props> = ({
  docRequest,
  propertyName,
  onClose,
}) => {
  const { formatUgx, formatAltCurrency } = useCurrency();
  const { activeOrg } = useData();

  if (!docRequest) return null;

  const isFounding = activeOrg.brandingMode === "founding";
  const issuerName = getOrgBrandDisplayName(activeOrg);
  const watermarkSrc = isFounding ? "/fisk-watermark.png" : activeOrg.logoDataUrl;

  const { tenant } = docRequest;
  const ledger = calculateTenantLedgerState(tenant);
  const totalPaid = getTenantTotalPaid(tenant);
  const unitLabel = propertyName || "Unassigned Unit";
  const todayFormatted = new Date().toLocaleDateString(undefined, {
    dateStyle: "long",
  });

  if (docRequest.type === "demand") {
    const demandLetterContent = (
      <>
        <div className="flex justify-between items-start text-[12.5px] sm:text-[13.5px] text-gray-800 mb-4">
          <div>
            <p className="font-bold">
              {isFounding ? "Our Ref: BCA/PROP/DN" : `Our Ref: ${activeOrg.slug.toUpperCase()}/DN`}
            </p>
          </div>
          <div className="text-right">
            <p className="font-bold">{todayFormatted}</p>
          </div>
        </div>

        <div className="mb-4 text-[13px] sm:text-[14px]">
          <p className="font-bold uppercase text-gray-900">{tenant.name}</p>
          <p className="text-gray-800">{unitLabel}</p>
          {tenant.contact && <p className="text-gray-800">Tel / Email: {tenant.contact}</p>}
        </div>

        <p className="font-bold underline uppercase tracking-wide text-gray-900 mb-3.5 text-[13px] sm:text-[14px]">
          RE: DEMAND NOTICE FOR OUTSTANDING RENT ARREARS
        </p>

        <div className="space-y-3 text-justify">
          <p>Dear Sir/Madam,</p>

          <p>
            {isFounding ? (
              <>
                We act on behalf of our client, <b>Fisk (U) Limited</b>, the property
                managers for <b>{unitLabel}</b>, and write to formally bring to your
                attention the status of your rent account.
              </>
            ) : (
              <>
                On behalf of <b>{issuerName}</b>, the property managers for{" "}
                <b>{unitLabel}</b>, we write to formally bring to your attention the status
                of your rent account.
              </>
            )}
          </p>

          <p>
            According to the property management ledger, your last paid rent period expired
            on <b>{formatDisplayDate(tenant.paidUntil)}</b>
            {ledger.daysLate > 0 ? ` (${ledger.daysLate} days overdue)` : ""}, and your
            account presently reflects an outstanding arrears balance of{" "}
            <b>
              {formatUgx(ledger.effectiveArrears)} (
              {formatAltCurrency(ledger.effectiveArrears)})
            </b>
            .
          </p>

          <p>
            <b>TAKE NOTICE</b> that you are hereby required to settle the said sum of{" "}
            <b>{formatUgx(ledger.effectiveArrears)}</b> within <b>seven (7) days</b> from
            the date hereof and forward proof of payment to the property management office
            so an official receipt can be issued.
          </p>

          <p>
            Should payment have already been made prior to receipt of this notice, kindly
            furnish us with your transaction reference for immediate reconciliation.
            Failing settlement as demanded, our instructions are to pursue further legal
            and recovery remedies without further notice.
          </p>
        </div>

        <div className="mt-6 text-[13px] sm:text-[14px]">
          <p>Yours faithfully,</p>
          <div className="mt-7 border-b border-gray-500 w-52 mb-1" />
          <p
            className={`font-bold uppercase ${isFounding ? "text-[#4e261f]" : "text-gray-900"}`}
          >
            {isFounding ? "Buwembo & Company Advocates" : issuerName}
          </p>
        </div>
      </>
    );

    return (
      <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm overflow-y-auto p-4 sm:p-6 flex items-start justify-center print:static print:inset-auto print:bg-white print:p-0 print:block">
        <div className="w-full max-w-[780px] bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden my-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none print:my-0">
          {/* Toolbar (hidden on print) */}
          <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between print:hidden">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              {isFounding
                ? "Demand Notice Preview (Buwembo & Company Advocates Letterhead)"
                : `Demand Notice Preview (${issuerName})`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#4e261f] text-white rounded-lg text-xs font-bold hover:opacity-90 transition-all shadow-sm"
              >
                <Printer size={15} />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {isFounding ? (
            /* Official BCA Letterhead Canvas (Founding workspace only) */
            <div className="relative w-full aspect-[1379/1950] bg-white overflow-hidden print:w-full print:h-[268mm] print:aspect-auto">
              <img
                src="/bca-letterhead.jpg"
                alt="Buwembo & Company Advocates Letterhead"
                className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              />
              <div className="font-goudy relative z-10 h-full flex flex-col justify-start px-[10%] pt-[16%] pb-[15%] text-gray-900 text-[13px] sm:text-[14px] leading-[1.55]">
                {demandLetterContent}
              </div>
            </div>
          ) : (
            /* Client Organization Branded Demand Notice */
            <div className="relative p-8 sm:p-10 bg-white overflow-hidden print:p-4">
              {watermarkSrc && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
                >
                  <img
                    src={watermarkSrc}
                    alt=""
                    className="w-[55%] max-w-[340px] object-contain opacity-10 mix-blend-multiply"
                  />
                </div>
              )}
              <div className="relative z-10 space-y-6">
                <FiskHeader documentTitle="DEMAND NOTICE" />
                <div className="font-goudy text-gray-900 text-[14px] sm:text-[15px] leading-[1.6]">
                  {demandLetterContent}
                </div>
                <div className="pt-4 border-b border-[#002060]" />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const titleByType: Record<"receipt" | "statement", string> = {
    receipt: "OFFICIAL RENT PAYMENT RECEIPT",
    statement: "TENANT ACCOUNT STATEMENT",
  };

  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm overflow-y-auto p-4 sm:p-6 flex items-start justify-center print:static print:inset-auto print:bg-white print:p-0 print:block">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden my-auto print:shadow-none print:border-0 print:rounded-none print:max-w-none print:my-0">
        {/* Toolbar (hidden on print) */}
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between print:hidden">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Document Print Preview
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#132333] text-white rounded-lg text-xs font-bold hover:bg-[#1d344c] transition-all shadow-sm"
            >
              <Printer size={15} />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className="p-2 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Organization Sheet */}
        <div className="relative p-8 sm:p-10 text-gray-900 bg-white overflow-hidden print:p-4">
          {watermarkSrc && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
            >
              <img
                src={watermarkSrc}
                alt=""
                className={`w-[70%] max-w-[420px] object-contain mix-blend-multiply ${
                  isFounding ? "opacity-95" : "opacity-10"
                }`}
              />
            </div>
          )}

          <div className="relative z-10 space-y-6">
            <FiskHeader documentTitle={titleByType[docRequest.type]} />

            {/* Tenant & Unit Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/75 p-4 rounded-xl border border-gray-200 text-xs">
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase text-gray-400">
                  Tenant Details
                </p>
                <p className="font-bold text-sm text-gray-900">{tenant.name}</p>
                <p className="text-gray-600">Contact: {tenant.contact || "—"}</p>
                <p className="text-gray-600">Unit: {unitLabel}</p>
              </div>
              <div className="space-y-1 sm:text-right">
                <p className="text-[10px] font-bold uppercase text-gray-400">
                  Account Terms
                </p>
                <p className="text-gray-700">
                  Cycle Rent: <b>{formatUgx(tenant.rentAmount || 0)}</b> (
                  {tenant.rentFrequency || "Monthly"})
                </p>
                <p className="text-gray-700">
                  Paid Until: <b>{formatDisplayDate(tenant.paidUntil)}</b>
                </p>
                <p className="text-gray-700">
                  Current Status:{" "}
                  <b
                    className={
                      ledger.effectiveArrears > 0 ? "text-red-700" : "text-emerald-700"
                    }
                  >
                    {ledger.effectiveArrears > 0
                      ? `Arrears ${formatUgx(ledger.effectiveArrears)}`
                      : ledger.creditBalance > 0
                      ? `Advance Credit ${formatUgx(ledger.creditBalance)}`
                      : "Cleared"}
                  </b>
                </p>
              </div>
            </div>

            {/* Receipt Body */}
            {docRequest.type === "receipt" &&
              (() => {
                const { entry } = docRequest;
                const amount = Number(entry.amount || 0);
                return (
                  <div className="space-y-5">
                    <div className="flex flex-wrap justify-between gap-2 text-xs border-b border-gray-200 pb-3">
                      <div>
                        <span className="text-gray-500">Receipt No: </span>
                        <span className="font-bold text-gray-900">
                          {entry.receiptNo || "N/A"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500">Payment Date: </span>
                        <span className="font-semibold text-gray-900">{entry.date}</span>
                      </div>
                    </div>

                    <table className="w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                      <thead className="bg-gray-100/80 text-gray-600 uppercase text-[10px]">
                        <tr>
                          <th className="p-3 text-left">Description</th>
                          <th className="p-3 text-left">Method</th>
                          <th className="p-3 text-left">Reference</th>
                          <th className="p-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-t border-gray-200">
                          <td className="p-3 font-semibold">
                            {entry.description || "Rent Payment"}
                          </td>
                          <td className="p-3">{entry.paymentMethod || "Standard"}</td>
                          <td className="p-3 font-mono text-[11px]">
                            {entry.reference || "—"}
                          </td>
                          <td className="p-3 text-right font-black text-emerald-700 text-sm">
                            {formatUgx(amount)}
                            <div className="text-[10px] font-semibold text-gray-500">
                              {formatAltCurrency(amount)}
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {entry.notes && (
                      <div className="text-xs bg-gray-50/75 p-3 rounded-lg border border-gray-200">
                        <span className="font-bold text-gray-500 uppercase text-[10px] block mb-0.5">
                          Notes
                        </span>
                        <p className="text-gray-700">{entry.notes}</p>
                      </div>
                    )}

                    <div className="pt-6 border-t border-gray-200 flex flex-col sm:flex-row justify-between gap-6 text-xs">
                      <div>
                        <p className="text-gray-500">
                          Received By:{" "}
                          <span className="font-semibold text-gray-900">
                            {entry.recordedBy || "Authorized Staff"}
                          </span>
                        </p>
                        <p className="text-[11px] text-gray-400 mt-1">
                          Issued by {issuerName}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <div className="border-b border-gray-400 w-48 sm:ml-auto mb-1 h-6" />
                        <p className="text-[10px] text-gray-500 uppercase font-semibold">
                          Authorized Signature / Stamp
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

            {/* Statement Body */}
            {docRequest.type === "statement" && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 text-center text-xs">
                  <div className="p-3 rounded-lg bg-emerald-50/75 border border-emerald-100">
                    <p className="text-[10px] font-bold uppercase text-emerald-600">
                      Total Paid
                    </p>
                    <p className="font-black text-sm text-emerald-800 mt-0.5">
                      {formatUgx(totalPaid)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-red-50/75 border border-red-100">
                    <p className="text-[10px] font-bold uppercase text-red-500">
                      Arrears Due
                    </p>
                    <p className="font-black text-sm text-red-700 mt-0.5">
                      {formatUgx(ledger.effectiveArrears)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-blue-50/75 border border-blue-100">
                    <p className="text-[10px] font-bold uppercase text-blue-600">
                      Advance Credit
                    </p>
                    <p className="font-black text-sm text-blue-800 mt-0.5">
                      {formatUgx(ledger.creditBalance)}
                    </p>
                  </div>
                </div>

                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100/80 text-gray-600 uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5 text-left">Date</th>
                        <th className="p-2.5 text-left">Particulars</th>
                        <th className="p-2.5 text-left">Method / Ref</th>
                        <th className="p-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {tenant.paymentHistory && tenant.paymentHistory.length > 0 ? (
                        tenant.paymentHistory.map((h, idx) => {
                          const isCharge = h.type === "charge";
                          const isVoided = Boolean(h.voided);
                          return (
                            <tr key={idx} className={isVoided ? "opacity-50" : ""}>
                              <td className="p-2.5 whitespace-nowrap text-gray-600">
                                {h.date}
                              </td>
                              <td className="p-2.5">
                                <span
                                  className={
                                    isVoided ? "line-through" : "font-semibold"
                                  }
                                >
                                  {isCharge
                                    ? h.description || "Rent Charge"
                                    : h.description || "Payment Received"}
                                </span>
                                {isVoided && (
                                  <span className="ml-1.5 text-[9px] uppercase font-bold text-gray-500">
                                    (VOIDED)
                                  </span>
                                )}
                                {h.recordedBy && (
                                  <div className="text-[10px] text-gray-400">
                                    By {h.recordedBy}
                                  </div>
                                )}
                              </td>
                              <td className="p-2.5 text-gray-600">
                                {[h.paymentMethod, h.reference || h.receiptNo]
                                  .filter(Boolean)
                                  .join(" • ") || "—"}
                              </td>
                              <td
                                className={`p-2.5 text-right font-bold whitespace-nowrap ${
                                  isVoided
                                    ? "line-through text-gray-400"
                                    : isCharge
                                    ? "text-red-600"
                                    : "text-emerald-700"
                                }`}
                              >
                                {isCharge ? "+" : "-"}
                                {formatUgx(Number(h.amount || 0))}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-gray-400">
                            No recorded ledger transactions.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Official Fisk bottom accent line */}
            <div className="pt-4 border-b border-[#002060]" />
          </div>
        </div>
      </div>
    </div>
  );
};

export default PrintableTenantDocument;
