import React, { useEffect, useState } from "react";
import {
  Database,
  Download,
  Upload,
  ShieldCheck,
  Server,
  CloudSync,
  Building2,
  Crown,
  ImagePlus,
  Trash2,
  Check,
} from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { exportCloudBackup, restoreCloudBackup, type BackupPayload } from "../utils/backup";
import {
  FOUNDING_ORG_ID,
  getOrgBrandDisplayName,
} from "../utils/tenant";
import { saveOrganizationProfile } from "../utils/tenantDb";

async function resizeImageToDataUrl(file: File, maxSize = 260): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

const SystemManager: React.FC = () => {
  const { currentUser, claimPlatformSuperAdmin } = useAuth();
  const { activeOrg, subscriptionInfo } = useData();
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSavingBrand, setIsSavingBrand] = useState(false);
  const [brandSaved, setBrandSaved] = useState(false);
  const [canClaimSuperAdmin, setCanClaimSuperAdmin] = useState(false);
  const [claimingSuperAdmin, setClaimingSuperAdmin] = useState(false);

  const isAdmin =
    currentUser?.role === "admin" || currentUser?.role === "super_admin";
  const isFounding = activeOrg.brandingMode === "founding";

  const [brandForm, setBrandForm] = useState({
    name: activeOrg.name,
    managementCompany: activeOrg.managementCompany || "",
    address1: activeOrg.addressLines[0] || "",
    address2: activeOrg.addressLines[1] || "",
    contactLine: activeOrg.contactLine || "",
    emailLine: activeOrg.emailLine || "",
    logoDataUrl: activeOrg.logoDataUrl || "",
    primaryColor: activeOrg.primaryColor || "#132333",
  });

  useEffect(() => {
    setBrandForm({
      name: activeOrg.name,
      managementCompany: activeOrg.managementCompany || "",
      address1: activeOrg.addressLines[0] || "",
      address2: activeOrg.addressLines[1] || "",
      contactLine: activeOrg.contactLine || "",
      emailLine: activeOrg.emailLine || "",
      logoDataUrl: activeOrg.logoDataUrl || "",
      primaryColor: activeOrg.primaryColor || "#132333",
    });
  }, [activeOrg]);

  useEffect(() => {
    let active = true;
    if (
      currentUser?.orgId !== FOUNDING_ORG_ID ||
      currentUser?.role !== "admin"
    ) {
      setCanClaimSuperAdmin(false);
      return;
    }

    getDoc(doc(db, "platform", "bootstrap"))
      .then((snap) => {
        if (active) setCanClaimSuperAdmin(!snap.exists());
      })
      .catch(() => {
        if (active) setCanClaimSuperAdmin(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser?.orgId, currentUser?.role]);

  const exportData = async () => {
    setIsSyncing(true);
    try {
      await exportCloudBackup(db, activeOrg);
    } catch {
      alert("Export failed. Please check your internet connection.");
    } finally {
      setIsSyncing(false);
    }
  };

  const importData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(String(e.target?.result || "")) as BackupPayload;
        if (
          window.confirm(
            `WARNING: This will restore records into "${activeOrg.name}" in the cloud and update all linked devices. Continue?`
          )
        ) {
          setIsSyncing(true);
          const count = await restoreCloudBackup(db, data, activeOrg);
          alert(`Cloud Database restored and synchronized (${count} records)!`);
        }
      } catch (err: unknown) {
        const msg = (err as { message?: string })?.message || "Invalid backup file or restore failed.";
        alert(msg);
      } finally {
        setIsSyncing(false);
        inputEl.value = "";
      }
    };
    reader.readAsText(file);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setBrandForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch (err: unknown) {
      alert((err as { message?: string })?.message || "Failed to process logo.");
    } finally {
      e.target.value = "";
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setIsSavingBrand(true);
    setBrandSaved(false);
    try {
      const addressLines = [brandForm.address1.trim(), brandForm.address2.trim()].filter(
        Boolean
      );
      await saveOrganizationProfile(db, activeOrg.id, {
        name: brandForm.name.trim() || activeOrg.name,
        managementCompany: brandForm.managementCompany.trim(),
        addressLines,
        contactLine: brandForm.contactLine.trim(),
        emailLine: brandForm.emailLine.trim(),
        logoDataUrl: brandForm.logoDataUrl || "",
        primaryColor: brandForm.primaryColor || "#132333",
      });
      setBrandSaved(true);
      setTimeout(() => setBrandSaved(false), 2500);
    } catch (err: unknown) {
      alert("Failed to save branding: " + ((err as { message?: string })?.message || err));
    } finally {
      setIsSavingBrand(false);
    }
  };

  const handleClaimSuperAdmin = async () => {
    if (
      !window.confirm(
        "Claim Platform Super Admin ownership on this account? Only one founding admin should claim this once to onboard other companies."
      )
    ) {
      return;
    }
    setClaimingSuperAdmin(true);
    try {
      await claimPlatformSuperAdmin();
      setCanClaimSuperAdmin(false);
      alert("Platform Super Admin unlocked! You can now open 'Platform Admin' in the sidebar.");
    } catch (err: unknown) {
      alert((err as { message?: string })?.message || "Could not claim Super Admin.");
    } finally {
      setClaimingSuperAdmin(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-blue-900 text-white rounded-xl shadow-md">
          <Server size={22} />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
            System Settings
          </h2>
          <p className="text-gray-500 font-semibold text-[11px] uppercase tracking-wider">
            {activeOrg.name} • Cloud Configuration, Branding &amp; Backups
          </p>
        </div>
      </div>

      {canClaimSuperAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-100 text-amber-700 rounded-xl shrink-0">
              <Crown size={20} />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-950">
                Enable Multi-Tenant Platform Admin
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Promote your founding administrator account to Platform Super Admin so
                you can onboard client companies, assign logos, and manage subscriptions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClaimSuperAdmin}
            disabled={claimingSuperAdmin}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0 transition-colors"
          >
            {claimingSuperAdmin ? "Claiming..." : "Claim Platform Super Admin"}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base text-gray-800 tracking-tight">
                Workspace Plan
              </h3>
              <span className="bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest border border-blue-100">
                {activeOrg.subscriptionPlan}
              </span>
            </div>
            <div className="space-y-1.5 text-xs text-gray-600">
              <p>
                Workspace ID: <b className="text-gray-900">{activeOrg.id}</b>
              </p>
              <p>
                Status:{" "}
                <b className="uppercase text-emerald-700">
                  {subscriptionInfo.inGracePeriod
                    ? `Grace (${subscriptionInfo.graceDaysRemaining}d left)`
                    : activeOrg.subscriptionStatus}
                </b>
              </p>
              <p>
                Expires:{" "}
                <b className="text-gray-900">
                  {activeOrg.subscriptionPlan === "lifetime"
                    ? "Lifetime"
                    : new Date(activeOrg.subscriptionExpiresAt).toLocaleDateString(
                        undefined,
                        { dateStyle: "medium" }
                      )}
                </b>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 p-3 bg-blue-50/50 rounded-xl text-blue-700">
            <ShieldCheck size={18} className="text-blue-600" />
            <span className="text-xs font-bold uppercase tracking-widest">
              Cloud Sync Active
            </span>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
          <div className="flex items-center justify-between mb-4 border-b border-gray-100 pb-3">
            <h3 className="font-bold text-base text-gray-800 tracking-tight">
              Cloud Data Management ({activeOrg.name})
            </h3>
            <Database className="text-blue-900/15" size={24} />
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <h4 className="font-bold text-xs text-gray-700 uppercase tracking-wide">
                Download Cloud Backup
              </h4>
              <p className="text-xs text-gray-500 leading-relaxed">
                Generate a JSON snapshot scoped to this workspace&apos;s properties,
                tenants, repairs, and archived records.
              </p>
              <button
                onClick={exportData}
                disabled={isSyncing}
                className="w-full bg-blue-900 text-white py-2.5 rounded-xl font-bold text-xs hover:bg-blue-800 flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] disabled:opacity-50"
              >
                <Download size={16} /> {isSyncing ? "SYNCING..." : "DOWNLOAD BACKUP"}
              </button>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-xs text-gray-700 uppercase tracking-wide">
                Restore to Cloud
              </h4>
              <p className="text-xs text-gray-500 leading-relaxed">
                Upload a backup JSON file to restore records into <b>{activeOrg.name}</b>{" "}
                without affecting any other organization.
              </p>
              <label
                className={`w-full border-2 border-dashed border-gray-200 text-gray-500 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer hover:border-blue-400 hover:text-blue-600 transition-all text-xs ${
                  isSyncing ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <Upload size={16} /> {isSyncing ? "UPLOADING..." : "UPLOAD BACKUP FILE"}
                <input
                  type="file"
                  className="hidden"
                  onChange={importData}
                  accept=".json"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* ORGANIZATION PROFILE & LETTERHEAD BRANDING */}
      {isAdmin && (
        <form
          onSubmit={handleSaveBrand}
          className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <Building2 size={18} className="text-blue-700" />
              <div>
                <h3 className="font-bold text-base text-gray-800">
                  Organization Profile &amp; Document Branding
                </h3>
                <p className="text-xs text-gray-500">
                  {isFounding
                    ? "Founding workspace keeps official Fisk (U) Limited & BCA Demand Notice letterheads."
                    : "Used across receipts, statements, financial reports, demand notices, and reminders."}
                </p>
              </div>
            </div>
            {brandSaved && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                <Check size={14} /> Saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Sidebar Organization Name
              </label>
              <input
                value={brandForm.name}
                onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Document / Receipt Header Name
              </label>
              <input
                value={brandForm.managementCompany}
                onChange={(e) =>
                  setBrandForm({ ...brandForm, managementCompany: e.target.value })
                }
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Brand Accent Color
              </label>
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="color"
                  value={brandForm.primaryColor}
                  onChange={(e) =>
                    setBrandForm({ ...brandForm, primaryColor: e.target.value })
                  }
                  className="h-9 w-12 rounded border border-gray-200 cursor-pointer"
                />
                <input
                  type="text"
                  value={brandForm.primaryColor}
                  onChange={(e) =>
                    setBrandForm({ ...brandForm, primaryColor: e.target.value })
                  }
                  className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Office Address Line 1
              </label>
              <input
                value={brandForm.address1}
                onChange={(e) => setBrandForm({ ...brandForm, address1: e.target.value })}
                placeholder="Street / Building"
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Office Address Line 2
              </label>
              <input
                value={brandForm.address2}
                onChange={(e) => setBrandForm({ ...brandForm, address2: e.target.value })}
                placeholder="P.O. Box / City"
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Phone Line
              </label>
              <input
                value={brandForm.contactLine}
                onChange={(e) =>
                  setBrandForm({ ...brandForm, contactLine: e.target.value })
                }
                placeholder="Tel: ..."
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-gray-500 uppercase">
                Email Line
              </label>
              <input
                value={brandForm.emailLine}
                onChange={(e) => setBrandForm({ ...brandForm, emailLine: e.target.value })}
                placeholder="Email: info@company.com"
                className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
            </div>

            {!isFounding && (
              <div>
                <label className="block text-[11px] font-bold text-gray-500 uppercase">
                  Company Logo
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer">
                    <ImagePlus size={14} />
                    {brandForm.logoDataUrl ? "Change Logo" : "Upload Logo"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {brandForm.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setBrandForm({ ...brandForm, logoDataUrl: "" })}
                      className="p-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                      title="Remove Logo"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSavingBrand}
              className="px-4 py-2 bg-[#132333] hover:bg-[#1d344c] text-white rounded-lg text-xs font-semibold disabled:opacity-60"
            >
              {isSavingBrand ? "Saving..." : "Save Organization Branding"}
            </button>
          </div>
        </form>
      )}

      <div className="bg-blue-900 p-4 sm:p-5 rounded-2xl flex flex-col md:flex-row gap-4 items-center shadow-lg">
        <div className="p-3 bg-blue-800 text-white rounded-xl shadow-inner shrink-0">
          <CloudSync size={22} />
        </div>
        <div>
          <p className="text-[11px] text-blue-200 font-bold uppercase mb-0.5 tracking-wider">
            Multi-Tenant Cloud Synchronization
          </p>
          <p className="text-xs text-white leading-relaxed font-medium">
            <strong>{getOrgBrandDisplayName(activeOrg)}</strong> records are isolated in
            real time and synchronized across authorized staff devices in your
            workspace.
          </p>
        </div>
      </div>
    </div>
  );
};

export default SystemManager;
