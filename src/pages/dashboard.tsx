import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCurrency } from "../context/CurrencyContext";
import { useData, type TenantRecord } from "../context/DataContext";
import PrintableTenantDocument, {
  type PrintableDocRequest,
} from "../components/PrintableTenantDocument";
import ReminderModal from "../components/ReminderModal";
import packageInfo from "../../package.json";
import {
  Building2,
  Users,
  AlertCircle,
  Download,
  Upload,
  ShieldCheck,
  TrendingUp,
  Clock,
  Hammer,
  RefreshCcw,
  Database,
  Send,
} from "lucide-react";
import { db } from "../firebase";
import {
  calculateTenantLedgerState,
  getTenantTotalPaid,
  getVacatedTenantTotalPaid,
} from "../utils/ledger";
import { exportCloudBackup, restoreCloudBackup, type BackupPayload } from "../utils/backup";

const SystemStatus: React.FC<{ lastBackup: string | null }> = ({ lastBackup }) => {
  const navigate = useNavigate();
  const [isOnline, setIsOnline] = useState(window.navigator.onLine);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const isBackupOverdue = () => {
    if (!lastBackup) return true;
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    return new Date(lastBackup) < sevenDaysAgo;
  };

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200 shadow-sm text-left">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              isOnline ? "bg-green-500" : "bg-orange-500 animate-pulse"
            }`}
          />
          <span className="text-xs font-medium text-gray-500">
            Version {packageInfo.version} {isOnline ? "Online" : "Offline"}
          </span>
        </div>
        {isOnline ? (
          <ShieldCheck size={16} className="text-green-500" />
        ) : (
          <AlertCircle size={16} className="text-orange-500" />
        )}
      </div>

      <div
        className={`flex items-center gap-3 p-3 rounded-xl mb-3 border ${
          isBackupOverdue()
            ? "bg-red-50 border-red-100"
            : "bg-gray-50 border-gray-100"
        }`}
      >
        <Database
          size={18}
          className={isBackupOverdue() ? "text-red-500" : "text-gray-400"}
        />
        <div>
          <p className="text-xs text-gray-500 font-medium">Cloud Backup Status</p>
          <p
            className={`text-sm font-semibold ${
              isBackupOverdue() ? "text-red-700" : "text-gray-900"
            }`}
          >
            {lastBackup ? "Backup Recent" : "Initial Backup Required"}
          </p>
        </div>
      </div>

      <button
        onClick={() => navigate("/settings")}
        className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-50 text-blue-700 rounded-lg text-sm font-semibold hover:bg-blue-100 transition-all"
      >
        <RefreshCcw size={16} />
        System Settings
      </button>
    </div>
  );
};

const Dashboard: React.FC = () => {
  const { formatUgx, formatAltCurrency } = useCurrency();
  const { properties, tenants, repairs, vacatedTenants, activeOrg } = useData();
  const backupStorageKey = `last_backup_date_${activeOrg.id}`;
  const [lastBackup, setLastBackup] = useState<string | null>(
    () => localStorage.getItem(backupStorageKey) || localStorage.getItem("last_backup_date")
  );
  const [reminderTenant, setReminderTenant] = useState<TenantRecord | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocRequest | null>(null);

  useEffect(() => {
    setLastBackup(
      localStorage.getItem(`last_backup_date_${activeOrg.id}`) ||
        localStorage.getItem("last_backup_date")
    );
  }, [activeOrg.id]);

  const { overdueTenants, pendingRepairs, stats } = useMemo(() => {
    const processed = tenants.map((t) => {
      const { effectiveArrears, daysLate } = calculateTenantLedgerState(t);
      return { ...t, effectiveArrears, daysLate };
    });

    const overdue = processed
      .filter((t) => t.effectiveArrears > 0)
      .sort((a, b) => b.effectiveArrears - a.effectiveArrears);

    const activeRevenue = tenants.reduce(
      (acc, t) => acc + getTenantTotalPaid(t),
      0
    );
    const archivedRevenue = vacatedTenants.reduce(
      (acc, v) => acc + getVacatedTenantTotalPaid(v),
      0
    );
    const totalBalance = processed.reduce(
      (acc, t) => acc + t.effectiveArrears,
      0
    );
    const totalRepairs = repairs.reduce(
      (acc, r) => acc + (Number(r.cost) || 0),
      0
    );

    return {
      overdueTenants: overdue,
      pendingRepairs: repairs.slice(-4).reverse(),
      stats: {
        totalProperties: properties.length,
        activeTenants: tenants.length,
        totalRepairs,
        totalRevenue: activeRevenue + archivedRevenue,
        totalBalance,
      },
    };
  }, [properties.length, tenants, vacatedTenants, repairs]);

  const handleExport = async () => {
    try {
      await exportCloudBackup(db, activeOrg);
      setLastBackup(localStorage.getItem(backupStorageKey));
    } catch {
      alert("Export failed. Please check your internet connection.");
    }
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(String(e.target?.result || "")) as BackupPayload;
        if (!window.confirm(`Upload this backup to ${activeOrg.name} in the cloud?`)) return;
        await restoreCloudBackup(db, data, activeOrg);
        alert("Cloud synchronization successful!");
      } catch (err) {
        console.error("Restore failed:", err);
        alert("Failed to sync backup file.");
      } finally {
        inputEl.value = "";
      }
    };
    reader.readAsText(file);
  };

  return (
    <>
    <div className={`w-full max-w-7xl mx-auto space-y-4 pb-6 text-left ${printDoc ? "print:hidden" : ""}`}>
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Dashboard</h1>
        <p className="text-gray-500 text-xs mt-0.5">Real-time Cloud Management</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          icon={<Building2 size={20} />}
          label="Total Units"
          value={stats.totalProperties}
          color="blue"
        />
        <StatCard
          icon={<Users size={20} />}
          label="Active Tenants"
          value={stats.activeTenants}
          color="green"
        />
        <StatCard
          icon={<TrendingUp size={20} />}
          label="Gross Revenue"
          value={formatUgx(stats.totalRevenue)}
          subValue={formatAltCurrency(stats.totalRevenue)}
          color="purple"
        />
        <StatCard
          icon={<AlertCircle size={20} />}
          label="Total Arrears"
          value={formatUgx(stats.totalBalance)}
          subValue={formatAltCurrency(stats.totalBalance)}
          color="red"
        />
      </div>

      <div className="flex flex-col xl:flex-row gap-5">
        <div className="flex-1 min-w-0 space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <h3 className="font-bold text-gray-800 text-sm flex items-center gap-2">
                <Clock className="text-red-600" size={17} /> Overdue Payments
              </h3>
            </div>
            <div className="md:hidden divide-y divide-gray-100">
              {overdueTenants.length === 0 ? (
                <p className="p-6 text-center text-gray-400 text-sm">
                  All accounts are settled
                </p>
              ) : (
                overdueTenants.map((t) => (
                  <div key={t.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900 text-sm truncate">
                          {t.name}
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {properties.find((p) => p.id === t.propertyId)?.name || "N/A"}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          t.daysLate > 0
                            ? "bg-red-100 text-red-800"
                            : "bg-orange-100 text-orange-800"
                        }`}
                      >
                        {t.daysLate > 0 ? `${t.daysLate} days late` : "Balance Owed"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div>
                        <p className="font-bold text-red-600 text-sm">
                          {formatUgx(t.effectiveArrears)}
                        </p>
                        <p className="text-[10px] text-red-400 font-bold uppercase">
                          {formatAltCurrency(t.effectiveArrears)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReminderTenant(t)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:border-blue-600 hover:text-blue-700 rounded-lg transition-colors shadow-2xs"
                      >
                        <Send size={12} />
                        Remind
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 font-medium text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Tenant</th>
                    <th className="px-4 py-2.5 text-left">Unit</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                    <th className="px-4 py-2.5 text-right">Total Owed</th>
                    <th className="px-4 py-2.5 text-right">Remind</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {overdueTenants.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-gray-400">
                        All accounts are settled
                      </td>
                    </tr>
                  ) : (
                    overdueTenants.map((t) => (
                      <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-2.5 font-semibold text-gray-900">
                          {t.name}
                        </td>
                        <td className="px-4 py-2.5 text-gray-600">
                          {properties.find((p) => p.id === t.propertyId)?.name || "N/A"}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              t.daysLate > 0
                                ? "bg-red-100 text-red-800"
                                : "bg-orange-100 text-orange-800"
                            }`}
                          >
                            {t.daysLate > 0
                              ? `${t.daysLate} days late`
                              : "Balance Owed"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="font-bold text-red-600">
                            {formatUgx(t.effectiveArrears)}
                          </div>
                          <div className="text-[10px] text-red-400 font-bold uppercase">
                            {formatAltCurrency(t.effectiveArrears)}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setReminderTenant(t)}
                            title="Send Reminder (WhatsApp / Email)"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:border-blue-600 hover:text-blue-700 rounded-lg transition-colors shadow-2xs"
                          >
                            <Send size={12} />
                            Remind
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100">
              <h3 className="font-bold text-gray-800 text-sm flex items-center gap-2">
                <Hammer className="text-orange-500" size={17} /> Recent Maintenance
              </h3>
            </div>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingRepairs.length === 0 ? (
                <p className="col-span-2 text-center py-6 text-gray-400 text-sm">
                  No recent repairs
                </p>
              ) : (
                pendingRepairs.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 border border-gray-100 rounded-xl bg-gray-50/30"
                  >
                    <div className="flex justify-between items-start mb-1">
                      <h4 className="font-semibold text-gray-900 text-sm">
                        {r.issue}
                      </h4>
                      <span className="font-bold text-blue-600 text-sm">
                        {formatUgx(Number(r.cost || 0))}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500">
                      {properties.find((p) => p.id === r.propertyId)?.name ||
                        "General Property"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="w-full xl:w-72 space-y-4">
          <div className="bg-blue-600 p-4 sm:p-5 rounded-2xl text-white shadow-lg relative overflow-hidden">
            <ShieldCheck
              className="absolute top-[-10px] right-[-10px] text-white opacity-10"
              size={90}
            />
            <h3 className="text-base font-bold mb-1">Cloud Sync</h3>
            <p className="text-blue-100 text-xs mb-4">
              Backup your cloud data or restore from a JSON file.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={handleExport}
                className="bg-white text-blue-700 py-2.5 rounded-lg font-semibold text-xs flex flex-col items-center justify-center gap-1 hover:bg-blue-50 transition-all"
              >
                <Download size={15} /> Backup
              </button>
              <label className="border border-blue-400 bg-blue-700 text-white py-2.5 rounded-lg font-semibold text-xs flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-blue-800 transition-all">
                <Upload size={15} /> Restore
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImport}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="bg-gray-900 p-4 sm:p-5 rounded-2xl text-white shadow-lg">
            <p className="text-gray-400 text-xs font-medium uppercase mb-1">
              Net Cash Flow
            </p>
            <p className="text-2xl font-bold text-emerald-400">
              {formatUgx(stats.totalRevenue - stats.totalRepairs)}
            </p>
            <p className="text-xs font-bold text-emerald-500/80 mt-0.5">
              {formatAltCurrency(stats.totalRevenue - stats.totalRepairs)}
            </p>
          </div>

          <SystemStatus lastBackup={lastBackup} />
        </div>
      </div>
    </div>

    <ReminderModal
      tenant={reminderTenant}
      propertyName={
        reminderTenant
          ? properties.find((p) => p.id === reminderTenant.propertyId)?.name || "N/A"
          : ""
      }
      onClose={() => setReminderTenant(null)}
      onPrintDemandNotice={(t) => setPrintDoc({ type: "demand", tenant: t })}
    />

    <PrintableTenantDocument
      docRequest={printDoc}
      propertyName={
        printDoc
          ? properties.find((p) => p.id === printDoc.tenant.propertyId)?.name || "N/A"
          : ""
      }
      onClose={() => setPrintDoc(null)}
    />
    </>
  );
};

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subValue?: string;
  color: "blue" | "green" | "purple" | "red";
}

const StatCard: React.FC<StatCardProps> = ({
  icon,
  label,
  value,
  subValue,
  color,
}) => {
  const colors: Record<StatCardProps["color"], string> = {
    blue: "text-blue-600 bg-blue-50 border-blue-100",
    green: "text-emerald-600 bg-emerald-50 border-emerald-100",
    purple: "text-purple-600 bg-purple-50 border-purple-100",
    red: "text-red-600 bg-red-50 border-red-100",
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm transition-all hover:shadow-md h-full">
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2.5 ${colors[color]}`}
      >
        {icon}
      </div>
      <p className="text-gray-500 text-xs font-medium uppercase mb-0.5">{label}</p>
      <p className="text-xl sm:text-2xl font-bold text-gray-900">{value}</p>
      {subValue && (
        <p className={`text-[10px] font-bold mt-0.5 ${colors[color].split(" ")[0]}`}>
          {subValue}
        </p>
      )}
    </div>
  );
};

export default Dashboard;
