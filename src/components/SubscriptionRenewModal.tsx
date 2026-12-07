import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {
  CheckCircle2,
  Loader2,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from "lucide-react";
import { db } from "../firebase";
import { useData } from "../context/DataContext";
import {
  checkJpesaPaymentStatus,
  computeStackedExpiryIso,
  DEFAULT_SUBSCRIPTION_PLANS,
  formatBillingMoney,
  initiateJpesaPayment,
  normalizePhoneForJpesa,
  resolvePlanPriceForOrg,
  type SubscriptionPlanRecord,
} from "../utils/billing";

interface SubscriptionRenewModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type ModalStep = "select" | "waiting" | "confirmed" | "failed";

const SubscriptionRenewModal: React.FC<SubscriptionRenewModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const { activeOrg, refreshOrganization } = useData();
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [selectedCode, setSelectedCode] = useState<string>("monthly");
  const [mobile, setMobile] = useState<string>(activeOrg.contactPhone || "");
  const [step, setStep] = useState<ModalStep>("select");
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [paymentId, setPaymentId] = useState<string>("");
  const [merchantTx, setMerchantTx] = useState<string>("");
  const [providerTid, setProviderTid] = useState<string>("");
  const [confirmedExpiry, setConfirmedExpiry] = useState<string>("");
  const [statusNote, setStatusNote] = useState<string>("");

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("select");
    setErrorMsg("");
    setStatusNote("");
    setPaymentId("");
    setMerchantTx("");
    setProviderTid("");
    setConfirmedExpiry("");
    if (activeOrg.contactPhone && !mobile) {
      setMobile(activeOrg.contactPhone);
    }

    let cancelled = false;
    const loadPlans = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "subscriptionPlans"), where("isActive", "==", true))
        );
        if (cancelled) return;
        if (!snap.empty) {
          const loaded = snap.docs
            .map((d) => ({ code: d.id, ...(d.data() as Omit<SubscriptionPlanRecord, "code">) }))
            .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
          setPlans(loaded);
          if (!loaded.some((p) => p.code === selectedCode)) {
            setSelectedCode(loaded[0].code);
          }
        } else {
          setPlans(DEFAULT_SUBSCRIPTION_PLANS);
        }
      } catch {
        if (!cancelled) setPlans(DEFAULT_SUBSCRIPTION_PLANS);
      }
    };
    loadPlans();

    return () => {
      cancelled = true;
    };
  }, [open, activeOrg.contactPhone]);

  useEffect(() => {
    if (step !== "waiting" || !paymentId) {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    const pollOnce = async () => {
      try {
        const res = await checkJpesaPaymentStatus({ paymentId, orgId: activeOrg.id });
        if (res.payment.status === "completed") {
          setProviderTid(res.payment.providerTid || "");
          setConfirmedExpiry(res.subscriptionExpiresAt || "");
          setStatusNote(res.payment.statusMessage || "Subscription renewed successfully.");
          setStep("confirmed");
          await refreshOrganization();
          if (onSuccess) onSuccess();
        } else if (res.payment.status === "failed" || res.payment.status === "cancelled") {
          setErrorMsg(
            res.payment.statusMessage || "Mobile Money payment was cancelled or failed."
          );
          setStep("failed");
        }
      } catch {
        // Keep polling silently on transient network glitches
      }
    };

    pollTimerRef.current = window.setInterval(pollOnce, 4000);
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [step, paymentId, activeOrg.id, refreshOrganization, onSuccess]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.code === selectedCode) || plans[0] || DEFAULT_SUBSCRIPTION_PLANS[0],
    [plans, selectedCode]
  );

  const priced = useMemo(
    () => resolvePlanPriceForOrg(selectedPlan, activeOrg),
    [selectedPlan, activeOrg]
  );

  const previewNewExpiry = useMemo(() => {
    const iso = computeStackedExpiryIso(activeOrg.subscriptionExpiresAt, selectedPlan.durationDays);
    return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
  }, [activeOrg.subscriptionExpiresAt, selectedPlan.durationDays]);

  const normalizedPreview = useMemo(
    () => normalizePhoneForJpesa(mobile, activeOrg.phoneCountryCode || "256"),
    [mobile, activeOrg.phoneCountryCode]
  );

  if (!open) return null;

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!normalizedPreview) {
      setErrorMsg("Enter a valid Ugandan Mobile Money number (e.g. 0772123456 or 256772123456).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await initiateJpesaPayment({
        orgId: activeOrg.id,
        planCode: selectedPlan.code,
        mobile: normalizedPreview,
      });
      setPaymentId(res.paymentId);
      setMerchantTx(res.merchantTx);
      setStatusNote(res.message);
      setStep("waiting");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not initiate Mobile Money prompt.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualCheck = async () => {
    if (!paymentId) return;
    setChecking(true);
    setErrorMsg("");
    try {
      const res = await checkJpesaPaymentStatus({ paymentId, orgId: activeOrg.id });
      if (res.payment.status === "completed") {
        setProviderTid(res.payment.providerTid || "");
        setConfirmedExpiry(res.subscriptionExpiresAt || "");
        setStatusNote(res.payment.statusMessage || "Subscription renewed successfully.");
        setStep("confirmed");
        await refreshOrganization();
        if (onSuccess) onSuccess();
      } else if (res.payment.status === "failed" || res.payment.status === "cancelled") {
        setErrorMsg(
          res.payment.statusMessage || "Mobile Money payment was cancelled or failed."
        );
        setStep("failed");
      } else {
        setStatusNote("Still waiting for Mobile Money confirmation. Approve the PIN prompt on your phone.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to verify payment status.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#132333] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Smartphone size={18} className="text-blue-300" />
            <div>
              <h2 className="text-sm font-bold">Renew Workspace License (JPesa)</h2>
              <p className="text-[11px] text-blue-200/80">{activeOrg.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close renewal modal"
            className="p-1.5 rounded-lg text-blue-200 hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {step === "select" && (
          <form onSubmit={handleInitiate} className="p-5 space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">
                1. Choose Subscription Plan
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {plans.map((plan) => {
                  const p = resolvePlanPriceForOrg(plan, activeOrg);
                  const active = plan.code === selectedPlan.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      onClick={() => setSelectedCode(plan.code)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        active
                          ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-100"
                          : "border-gray-200 hover:border-gray-300 bg-white"
                      }`}
                    >
                      <p className="text-xs font-bold text-gray-900">{plan.name}</p>
                      <p className="text-sm font-extrabold text-blue-700 mt-1">
                        {formatBillingMoney(p.amount, p.currency)}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">{plan.durationDays} days</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs flex items-center justify-between">
              <div>
                <p className="text-gray-500">New Expiry After Payment</p>
                <p className="font-bold text-gray-900">{previewNewExpiry}</p>
              </div>
              <div className="text-right">
                <p className="text-gray-500">Amount Due</p>
                <p className="font-extrabold text-blue-700">
                  {formatBillingMoney(priced.amount, priced.currency)}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                2. MTN / Airtel Mobile Money Number
              </label>
              <div className="relative">
                <Phone
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="0772123456 or 256772123456"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-gray-900 outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              {normalizedPreview && (
                <p className="text-[11px] text-emerald-700 font-medium mt-1">
                  Will prompt handset: +{normalizedPreview}
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                {submitting ? "Sending Prompt..." : "Send Mobile Money Prompt"}
              </button>
            </div>
          </form>
        )}

        {step === "waiting" && (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center">
              <Loader2 size={26} className="text-blue-600 animate-spin" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">Waiting for Mobile Money PIN</h3>
              <p className="text-xs text-gray-600 mt-1.5 leading-relaxed">
                {statusNote || "Check your phone and enter your Mobile Money PIN to approve the payment."}
              </p>
              {merchantTx && (
                <p className="text-[11px] font-mono text-gray-500 mt-2">
                  Reference: {merchantTx}
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={handleManualCheck}
                disabled={checking}
                className="flex-1 py-2.5 px-4 bg-[#132333] hover:bg-[#1d344c] disabled:opacity-60 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <RefreshCw size={14} className={checking ? "animate-spin" : ""} />
                {checking ? "Verifying..." : "I Entered My PIN — Verify Now"}
              </button>
              <button
                type="button"
                onClick={() => setStep("select")}
                className="py-2.5 px-4 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-xl text-xs font-semibold"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {step === "confirmed" && (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 size={28} className="text-emerald-600" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">License Renewed!</h3>
              <p className="text-xs text-gray-600 mt-1">
                {statusNote || "Your workspace is active and unlocked."}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5 text-left">
              <div className="flex justify-between">
                <span className="text-gray-500">Reference</span>
                <span className="font-mono font-semibold text-gray-900">{merchantTx}</span>
              </div>
              {providerTid && (
                <div className="flex justify-between">
                  <span className="text-gray-500">JPesa TID</span>
                  <span className="font-mono font-semibold text-gray-900">{providerTid}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">New Expiry</span>
                <span className="font-bold text-emerald-700">
                  {confirmedExpiry
                    ? new Date(confirmedExpiry).toLocaleDateString(undefined, { dateStyle: "medium" })
                    : previewNewExpiry}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
            >
              Continue to Workspace
            </button>
          </div>
        )}

        {step === "failed" && (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
              <XCircle size={28} className="text-red-600" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">Payment Not Completed</h3>
              <p className="text-xs text-red-600 mt-1.5">
                {errorMsg || "The Mobile Money prompt was cancelled or declined."}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setStep("select");
                }}
                className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-4 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SubscriptionRenewModal;
