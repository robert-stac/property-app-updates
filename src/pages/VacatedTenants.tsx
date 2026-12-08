import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { useData } from "../context/DataContext";
import FiskHeader from "../components/FiskHeader";
import {
  RotateCcw,
  Printer,
  FileDown,
  Search,
  Users,
  Building2,
  CalendarDays,
} from "lucide-react";
import { db } from "../firebase";
import {
  doc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { downloadCsv } from "../utils/csv";
import {
  getTodayISOLocal,
  getVacatedTenantTotalPaid,
} from "../utils/ledger";
import { getOrgCollectionRef, getOrgDocRef } from "../utils/tenantDb";

const VacatedTenants: React.FC = () => {
  const { currentUser } = useAuth();
  const { formatUgx, formatAltCurrency } = useCurrency();
  const { vacatedTenants: vacated, properties, activeOrg } = useData();
  const staffName = currentUser?.username || currentUser?.email || "Staff";
  const staffUid = currentUser?.uid || "";
  const [searchTerm, setSearchTerm] = useState("");

  const handleRestore = async (id: string) => {
    const tenantToRestore = vacated.find((t) => t.id === id);
    if (!tenantToRestore) return;

    if (!window.confirm(`Restore ${tenantToRestore.name} to active tenants?`)) return;

    const restoredBalance = Number(
      tenantToRestore.cumulativeBalance ?? tenantToRestore.balance ?? 0
    );

    try {
      const batch = writeBatch(db);
      const newTenantRef = doc(getOrgCollectionRef(db, activeOrg, "tenants"));
      batch.set(newTenantRef, {
        name: tenantToRestore.name || "Unnamed",
        contact: tenantToRestore.contact || "",
        propertyId: tenantToRestore.propertyId || "",
        rentAmount: Number(tenantToRestore.rent || 0),
        lastAmountPaid: Number(
          tenantToRestore.lastAmountPaid ?? tenantToRestore.amountPaid ?? 0
        ),
        balance: restoredBalance,
        cumulativeBalance: restoredBalance,
        paidUntil: tenantToRestore.expiryDate || getTodayISOLocal(),
        rentFrequency: tenantToRestore.rentFrequency || "Monthly",
        paymentHistory: Array.isArray(tenantToRestore.paymentHistory)
          ? tenantToRestore.paymentHistory
          : [],
        orgId: activeOrg.id,
        restoredBy: staffName,
        restoredByUid: staffUid,
        restoredAt: serverTimestamp(),
      });
      batch.delete(getOrgDocRef(db, activeOrg, "vacatedTenants", id));
      await batch.commit();
    } catch (err) {
      console.error("Restore failed:", err);
      alert("Failed to restore tenant. Please check your connection.");
    }
  };

  const filtered = vacated.filter((t) => {
    const property = properties.find((p) => p.id === t.propertyId);
    const searchStr = searchTerm.toLowerCase();
    return (
      (t.name || "").toLowerCase().includes(searchStr) ||
      (property?.name || "").toLowerCase().includes(searchStr) ||
      (t.reason || "").toLowerCase().includes(searchStr)
    );
  });

  const exportCSV = () => {
    const header = [
      "Name",
      "Property",
      "Total Paid (UGX)",
      "Final Balance (UGX)",
      "Reason",
      "Vacated Date",
    ];
    const rows = filtered.map((t) => [
      t.name || "",
      properties.find((p) => p.id === t.propertyId)?.name || "N/A",
      getVacatedTenantTotalPaid(t),
      Number(t.balance || 0),
      t.reason || "N/A",
      t.vacatedDate || "",
    ]);
    downloadCsv(`Vacated_Archive_${getTodayISOLocal()}.csv`, [header, ...rows]);
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6">
      <FiskHeader printOnly documentTitle="VACATED TENANTS ARCHIVE" />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-3">
            Vacated Tenants Archive
          </h1>
          <p className="text-gray-500 text-xs mt-0.5 font-medium">
            Historical records and final account balances
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 w-full md:w-auto">
          <div className="relative flex-grow md:w-72 group">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-blue-600 transition-colors"
              size={16}
            />
            <input
              type="text"
              placeholder="Search name, unit or reason..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full py-2 pl-9 pr-4 rounded-lg border border-gray-200 bg-white shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm font-medium transition-all"
            />
          </div>

          <button
            onClick={() => window.print()}
            className="bg-white border border-gray-200 px-3.5 py-2 rounded-lg hover:bg-gray-50 text-gray-700 font-semibold text-sm flex items-center gap-2 transition-all"
          >
            <Printer size={16} /> Print
          </button>

          <button
            onClick={exportCSV}
            className="bg-emerald-600 text-white px-3.5 py-2 rounded-lg hover:bg-emerald-700 shadow-sm font-semibold text-sm flex items-center gap-2 transition-all"
          >
            <FileDown size={16} /> Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden w-full">
        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
          <h3 className="font-bold text-gray-800 text-sm">Historical Ledger</h3>
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            {filtered.length} Archived Records
          </span>
        </div>

        <div className="md:hidden divide-y divide-gray-100">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <div className="flex flex-col items-center opacity-30">
                <Users size={40} />
                <p className="mt-2 font-bold text-gray-500 text-sm">
                  No vacated records found
                </p>
              </div>
            </div>
          ) : (
            filtered.map((t) => {
              const property = properties.find((p) => p.id === t.propertyId);
              const totalPaid = getVacatedTenantTotalPaid(t);
              const finalBal = Number(t.balance || 0);
              return (
                <div key={t.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 text-sm truncate">{t.name}</p>
                      <p className="text-[11px] text-blue-600 font-semibold flex items-center gap-1">
                        <Building2 size={11} /> {property?.name || "Unit Not Found"}
                      </p>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-100 rounded-lg text-[10px] font-bold uppercase">
                      {t.reason || "N/A"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 bg-gray-50 rounded-xl p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">Total Paid</p>
                      <p className="font-semibold text-gray-900">{formatUgx(totalPaid)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">Final Balance</p>
                      <p
                        className={`font-bold ${
                          finalBal > 0 ? "text-red-600" : "text-emerald-600"
                        }`}
                      >
                        {finalBal > 0 ? `-${formatUgx(finalBal)}` : "Settled"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-gray-100 rounded-full text-[10px] font-bold text-gray-600 uppercase">
                      <CalendarDays size={10} /> {t.vacatedDate}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRestore(t.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-900 text-white rounded-lg hover:bg-blue-600 text-[11px] font-bold uppercase print:hidden"
                    >
                      <RotateCcw size={12} /> Restore
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100">
                <th className="px-4 py-2.5">Tenant &amp; Previous Unit</th>
                <th className="px-4 py-2.5 text-right">Total Paid</th>
                <th className="px-4 py-2.5 text-right">Final Balance</th>
                <th className="px-4 py-2.5 text-center">Reason</th>
                <th className="px-4 py-2.5 text-center">Departure Date</th>
                <th className="px-4 py-2.5 text-center print:hidden">Reinstatement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center">
                    <div className="flex flex-col items-center opacity-30">
                      <Users size={40} />
                      <p className="mt-2 font-bold text-gray-500 text-sm">
                        No vacated records found
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const property = properties.find((p) => p.id === t.propertyId);
                  const totalPaid = getVacatedTenantTotalPaid(t);
                  const finalBal = Number(t.balance || 0);
                  return (
                    <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-gray-900 text-sm">{t.name}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[10px] text-blue-600 font-bold flex items-center gap-1">
                            <Building2 size={10} /> {property?.name || "Unit Not Found"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="font-semibold text-gray-900 text-sm">
                          {formatUgx(totalPaid)}
                        </div>
                        <div className="text-[10px] text-gray-400 font-bold uppercase tracking-tight">
                          {formatAltCurrency(totalPaid)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div
                          className={`font-bold text-sm ${
                            finalBal > 0 ? "text-red-600" : "text-emerald-600"
                          }`}
                        >
                          {finalBal > 0 ? `-${formatUgx(finalBal)}` : "Settled"}
                        </div>
                        {finalBal > 0 && (
                          <div className="text-[10px] text-red-400 font-bold uppercase tracking-tight">
                            {formatAltCurrency(finalBal)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-100 rounded-lg text-[10px] font-bold uppercase">
                          {t.reason || "N/A"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-gray-100 rounded-full text-[10px] font-bold text-gray-600 uppercase">
                          <CalendarDays size={10} /> {t.vacatedDate}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center print:hidden">
                        <button
                          onClick={() => handleRestore(t.id)}
                          className="inline-flex items-center gap-2 px-4 py-1.5 bg-gray-900 text-white rounded-lg hover:bg-blue-600 transition-all text-[10px] font-bold uppercase tracking-tight shadow-sm active:scale-95"
                        >
                          <RotateCcw size={12} /> Restore
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="hidden print:block pt-2 border-b border-[#002060]" />

      <style>{`
        @media print {
          body { background: white !important; font-size: 10pt; }
          .max-w-7xl { max-width: 100% !important; margin: 0 !important; }
          .shadow-sm { box-shadow: none !important; }
          .rounded-2xl { border-radius: 4px !important; }
          .bg-gray-50 { background-color: #f9fafb !important; -webkit-print-color-adjust: exact; }
          .print\\:hidden { display: none !important; }
          th { border-bottom: 2px solid #000 !important; }
        }
      `}</style>
    </div>
  );
};

export default VacatedTenants;
