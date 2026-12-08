import React, { useCallback, useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  CreditCard,
  Printer,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  X,
} from "lucide-react";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import {
  formatBillingMoney,
  formatPaymentMethod,
  type SubscriptionPaymentRecord,
} from "../utils/billing";
import { getOrgBrandDisplayName } from "../utils/tenant";
import SubscriptionRenewModal from "../components/SubscriptionRenewModal";

const BillingSubscription: React.FC = () => {
  const { currentUser } = useAuth();
  const { activeOrg, subscriptionInfo, refreshOrganization } = useData();
  const [payments, setPayments] = useState<SubscriptionPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [renewOpen, setRenewOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<SubscriptionPaymentRecord | null>(null);

  const canManageBilling =
    currentUser?.role === "admin" || currentUser?.role === "super_admin";

  const loadPayments = useCallback(async () => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, "subscriptionPayments"), where("orgId", "==", activeOrg.id))
      );
      const rows = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubscriptionPaymentRecord, "id">),
        }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setPayments(rows);
    } catch (err) {
      console.error("[BillingSubscription] Failed to load payments:", err);
    } finally {
      setLoading(false);
    }
  }, [activeOrg.id, canManageBilling]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  if (!canManageBilling) {
    return (
      <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center max-w-lg mx-auto mt-8">
        <ShieldAlert size={32} className="mx-auto text-amber-500 mb-3" />
        <h2 className="text-lg font-bold text-gray-900">Restricted Area</h2>
        <p className="text-sm text-gray-600 mt-1">
          Only Organization Administrators can view billing history or renew subscriptions.
        </p>
      </div>
    );
  }

  const expiryDisplay =
    activeOrg.subscriptionPlan === "lifetime"
      ? "Lifetime"
      : activeOrg.subscriptionExpiresAt
        ? new Date(activeOrg.subscriptionExpiresAt).toLocaleDateString(undefined, {
            dateStyle: "medium",
          })
        : "N/A";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CreditCard size={22} className="text-blue-600" />
            Billing &amp; Subscription
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Manage workspace license status, Mobile Money renewals, and official receipts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await Promise.all([refreshOrganization(), loadPayments()]);
            }}
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setRenewOpen(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Smartphone size={14} />
            Renew with Mobile Money
          </button>
        </div>
      </div>

      {/* License Summary Card */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 print:hidden">
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            Workspace
          </p>
          <p className="text-sm font-bold text-gray-900 mt-1 truncate">
            {getOrgBrandDisplayName(activeOrg)}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            Status
          </p>
          <p
            className={`text-sm font-extrabold uppercase mt-1 ${
              subscriptionInfo.isLocked
                ? "text-red-600"
                : subscriptionInfo.inGracePeriod
                  ? "text-amber-600"
                  : "text-emerald-600"
            }`}
          >
            {subscriptionInfo.inGracePeriod ? "Grace Period" : activeOrg.subscriptionStatus}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            Current Plan
          </p>
          <p className="text-sm font-bold uppercase text-gray-900 mt-1">
            {activeOrg.subscriptionPlan}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            Expiry Date
          </p>
          <p className="text-sm font-bold text-gray-900 mt-1">{expiryDisplay}</p>
        </div>
      </div>

      {/* Payments Ledger */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden print:hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">Payment History &amp; Receipts</h2>
          <span className="text-xs text-gray-500">{payments.length} record(s)</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading payment records...</div>
        ) : payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No subscription payments recorded yet for this workspace.
          </div>
        ) : (
          <>
          <div className="md:hidden divide-y divide-gray-100">
            {payments.map((pay) => (
              <div key={pay.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 truncate">
                      {pay.planName || pay.planCode || "Custom"} ({pay.durationDays}d)
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {new Date(pay.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}{" "}
                      • {formatPaymentMethod(pay.provider)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      pay.status === "completed"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : pay.status === "pending"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-red-50 text-red-700 border border-red-200"
                    }`}
                  >
                    {pay.status}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div>
                    <p className="font-bold text-gray-900">
                      {formatBillingMoney(pay.amount, pay.currency)}
                    </p>
                    <p className="font-mono text-[10px] text-gray-400">{pay.merchantTx}</p>
                  </div>
                  {pay.status === "completed" && (
                    <button
                      type="button"
                      onClick={() => setReceiptPayment(pay)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Printer size={12} />
                      Receipt
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-500 uppercase tracking-wider text-[10px]">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">Plan / Days</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                      {new Date(pay.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </td>
                    <td className="px-4 py-3 font-mono text-gray-900">
                      <div>{pay.merchantTx}</div>
                      {pay.providerTid && (
                        <div className="text-[10px] text-gray-400">TID: {pay.providerTid}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      <span className="font-semibold">{pay.planName || pay.planCode || "Custom"}</span>
                      <span className="text-gray-400 ml-1">({pay.durationDays}d)</span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-700">
                      {formatPaymentMethod(pay.provider)}
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-900">
                      {formatBillingMoney(pay.amount, pay.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          pay.status === "completed"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : pay.status === "pending"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {pay.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {pay.status === "completed" ? (
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(pay)}
                          className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-700 font-semibold inline-flex items-center gap-1"
                        >
                          <Printer size={12} />
                          Receipt
                        </button>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Receipt Print Modal */}
      {receiptPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 print:shadow-none print:border-0">
            <div className="flex items-start justify-between print:hidden">
              <h3 className="text-sm font-bold text-gray-900">Official Subscription Receipt</h3>
              <button
                type="button"
                onClick={() => setReceiptPayment(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X size={16} />
              </button>
            </div>

            <div className="border-b border-gray-200 pb-3">
              <p className="text-base font-extrabold text-gray-900">
                {getOrgBrandDisplayName(activeOrg)}
              </p>
              <p className="text-xs text-gray-500">Subscription Payment Receipt</p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500">Receipt Reference</span>
                <span className="font-mono font-bold text-gray-900">
                  {receiptPayment.merchantTx}
                </span>
              </div>
              {receiptPayment.providerTid && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Gateway TID</span>
                  <span className="font-mono text-gray-900">{receiptPayment.providerTid}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">Date</span>
                <span className="text-gray-900">
                  {new Date(receiptPayment.appliedAt || receiptPayment.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Plan</span>
                <span className="font-semibold text-gray-900">
                  {receiptPayment.planName || receiptPayment.planCode} ({receiptPayment.durationDays} days)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Method</span>
                <span className="font-semibold text-gray-900">
                  {formatPaymentMethod(receiptPayment.provider)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-200 text-sm">
                <span className="font-bold text-gray-900">Amount Paid</span>
                <span className="font-extrabold text-emerald-700">
                  {formatBillingMoney(receiptPayment.amount, receiptPayment.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptPayment(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-[#132333] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer size={14} />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      <SubscriptionRenewModal
        open={renewOpen}
        onClose={() => setRenewOpen(false)}
        onSuccess={loadPayments}
      />
    </div>
  );
};

export default BillingSubscription;
