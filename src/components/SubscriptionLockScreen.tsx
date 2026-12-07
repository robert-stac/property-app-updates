import React, { useState } from "react";
import { Building2, LogOut, RefreshCw, ShieldAlert, Smartphone } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { getOrgBrandDisplayName } from "../utils/tenant";
import SubscriptionRenewModal from "./SubscriptionRenewModal";

const SubscriptionLockScreen: React.FC = () => {
  const { activeOrg, subscriptionInfo, refreshOrganization } = useData();
  const { currentUser, logout } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const canSelfRenew = currentUser?.role === "admin" || currentUser?.role === "super_admin";

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshOrganization();
    } finally {
      setRefreshing(false);
    }
  };

  const expiryDisplay = activeOrg.subscriptionExpiresAt
    ? new Date(activeOrg.subscriptionExpiresAt).toLocaleDateString(undefined, {
        dateStyle: "medium",
      })
    : "N/A";

  const displayName = getOrgBrandDisplayName(activeOrg);

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 sm:p-7 text-center space-y-4">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-slate-100 border border-gray-200 flex items-center justify-center overflow-hidden">
          {activeOrg.logoDataUrl ? (
            <img
              src={activeOrg.logoDataUrl}
              alt={`${displayName} logo`}
              className="w-full h-full object-contain p-1.5"
            />
          ) : activeOrg.brandingMode === "founding" ? (
            <img
              src="/fisk-logo.png"
              alt="Fisk Logo"
              className="w-full h-full object-contain p-1.5"
            />
          ) : (
            <Building2 size={28} className="text-slate-700" />
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold uppercase tracking-wider">
          <ShieldAlert size={13} />
          Access Suspended
        </div>

        <div>
          <h1 className="text-xl font-bold text-gray-900">Subscription Required</h1>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700 mt-1">
            {displayName}
          </p>
          <p className="text-sm text-gray-600 mt-2 leading-relaxed">
            {subscriptionInfo.reason ||
              "Your workspace subscription has expired or been paused by the platform administrator."}
          </p>
        </div>

        <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 text-xs space-y-2 text-left">
          <div className="flex justify-between">
            <span className="text-gray-500 font-medium">Status</span>
            <span className="font-bold uppercase text-red-600">
              {activeOrg.subscriptionStatus}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500 font-medium">Plan</span>
            <span className="font-bold uppercase text-gray-900">
              {activeOrg.subscriptionPlan}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500 font-medium">Ended / Expiry Date</span>
            <span className="font-semibold text-gray-900">{expiryDisplay}</span>
          </div>
        </div>

        <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-blue-900 text-left">
          <p className="font-bold mb-0.5">How to reconnect</p>
          <p className="text-blue-800/80">
            {canSelfRenew ? (
              <>
                Renew instantly using <b>Mobile Money (JPesa)</b> below, or contact your
                platform administrator and click <b>Check Status &amp; Unlock</b>.
              </>
            ) : (
              <>
                Ask your <b>Organization Administrator</b> to sign in and renew your
                workspace subscription, then click <b>Check Status &amp; Unlock</b>.
              </>
            )}
          </p>
        </div>

        <div className="space-y-2 pt-1">
          {canSelfRenew && (
            <button
              type="button"
              onClick={() => setRenewOpen(true)}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Smartphone size={15} />
              Renew License with Mobile Money (JPesa)
            </button>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="w-full py-2.5 px-4 bg-[#132333] hover:bg-[#1d344c] disabled:opacity-60 text-white rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Checking Subscription..." : "Check Status & Unlock"}
          </button>

          <button
            type="button"
            onClick={logout}
            className="w-full py-2 px-4 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </div>

      <SubscriptionRenewModal open={renewOpen} onClose={() => setRenewOpen(false)} />
    </div>
  );
};

export default SubscriptionLockScreen;
