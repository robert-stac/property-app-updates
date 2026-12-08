import React, { useMemo, useState } from "react";
import { useCurrency } from "../context/CurrencyContext";
import { useData } from "../context/DataContext";
import FiskHeader from "../components/FiskHeader";
import {
  Printer,
  PieChart,
  FileDown,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Building2,
  Filter,
} from "lucide-react";
import {
  calculateTenantLedgerState,
  getTenantTotalPaid,
  getVacatedTenantTotalPaid,
} from "../utils/ledger";
import { downloadCsv } from "../utils/csv";
import { getOrgBrandDisplayName } from "../utils/tenant";

const Reports: React.FC = () => {
  const { formatUgx, formatAltCurrency } = useCurrency();
  const { tenants, properties, repairs, vacatedTenants, activeOrg } = useData();
  const [selectedProperty, setSelectedProperty] = useState<string>("all");
  const companyDisplay = getOrgBrandDisplayName(activeOrg);

  const {
    filteredOverdue,
    filteredRepairs,
    totalRevenue,
    totalArrears,
    totalRepairs,
    netPosition,
  } = useMemo(() => {
    const processedTenants = tenants.map((t) => {
      const { effectiveArrears, daysLate } = calculateTenantLedgerState(t);
      const property = properties.find((p) => p.id === t.propertyId);
      return {
        ...t,
        effectiveArrears,
        daysLate,
        propertyName: property?.name || "Unassigned Unit",
      };
    });

    const filteredTenants =
      selectedProperty === "all"
        ? processedTenants
        : processedTenants.filter((t) => t.propertyId === selectedProperty);

    const filteredVacated =
      selectedProperty === "all"
        ? vacatedTenants
        : vacatedTenants.filter((v) => v.propertyId === selectedProperty);

    const repairsSelection =
      selectedProperty === "all"
        ? repairs
        : repairs.filter((r) => r.propertyId === selectedProperty);

    const overdue = filteredTenants
      .filter((t) => t.effectiveArrears > 0)
      .sort((a, b) => b.effectiveArrears - a.effectiveArrears);

    const activeRev = filteredTenants.reduce(
      (acc, t) => acc + getTenantTotalPaid(t),
      0
    );
    const archivedRev = filteredVacated.reduce(
      (acc, v) => acc + getVacatedTenantTotalPaid(v),
      0
    );
    const revenue = activeRev + archivedRev;
    const arrears = filteredTenants.reduce((acc, t) => acc + t.effectiveArrears, 0);
    const repairsTotal = repairsSelection.reduce(
      (acc, r) => acc + (Number(r.cost) || 0),
      0
    );

    return {
      filteredOverdue: overdue,
      filteredRepairs: repairsSelection,
      totalRevenue: revenue,
      totalArrears: arrears,
      totalRepairs: repairsTotal,
      netPosition: revenue - repairsTotal,
    };
  }, [tenants, properties, repairs, vacatedTenants, selectedProperty]);

  const selectedPropertyLabel =
    selectedProperty === "all"
      ? "Full Portfolio"
      : properties.find((p) => p.id === selectedProperty)?.name || "Selected Property";

  const exportCSV = () => {
    const propertyName = selectedPropertyLabel;

    const sections: unknown[][] = [
      [`${companyDisplay.toUpperCase()} - FINANCIAL REPORT: ${propertyName.toUpperCase()}`],
      ["Generated", new Date().toLocaleString()],
      [""],
      ["Metric", "Value (UGX)"],
      ["Total Collected", totalRevenue],
      ["Total Arrears", totalArrears],
      ["Repairs Outlay", totalRepairs],
      ["Net Cash Position", netPosition],
      [""],
      ["ARREARS RISK TRACKING"],
      ["Tenant Name", "Status", "Total Owed (UGX)"],
      ...filteredOverdue.map((t) => [
        t.name || "",
        t.daysLate > 0 ? `${t.daysLate} Days Late` : "Balance Due",
        t.effectiveArrears,
      ]),
      [""],
      ["MAINTENANCE LOG"],
      ["Issue", "Cost (UGX)"],
      ...filteredRepairs.map((r) => [r.issue || "", Number(r.cost || 0)]),
    ];

    downloadCsv(`${propertyName.replace(/\s+/g, "_")}_Report_v3.csv`, sections);
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6 text-left">
      <FiskHeader
        printOnly
        documentTitle={`FINANCIAL REPORT — ${selectedPropertyLabel.toUpperCase()}`}
      />
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-200 gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
            <Building2 size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
              Property Analytics
            </h1>
            <p className="text-gray-500 text-xs font-medium uppercase tracking-wider">
              {companyDisplay} Management
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
          <div className="relative flex-grow md:w-60">
            <Filter
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={16}
            />
            <select
              value={selectedProperty}
              onChange={(e) => setSelectedProperty(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm font-semibold text-gray-700 outline-none focus:ring-2 focus:ring-blue-100 transition-all appearance-none"
            >
              <option value="all">All Properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg text-sm font-semibold hover:bg-gray-50 transition-all"
          >
            <Printer size={16} /> Print
          </button>

          <button
            onClick={exportCSV}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700 shadow-sm transition-all"
          >
            <FileDown size={16} /> Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start mb-2.5">
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
              <ArrowUpRight size={18} />
            </span>
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Gross Revenue
            </span>
          </div>
          <div className="text-xl font-bold text-gray-900">
            {formatUgx(totalRevenue)}
          </div>
          <div className="text-[10px] font-bold text-emerald-600 mt-0.5">
            {formatAltCurrency(totalRevenue)}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start mb-2.5">
            <span className="p-2 bg-red-50 text-red-600 rounded-lg">
              <ArrowDownRight size={18} />
            </span>
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Total Arrears
            </span>
          </div>
          <div className="text-xl font-bold text-gray-900">
            {formatUgx(totalArrears)}
          </div>
          <div className="text-[10px] font-bold text-red-600 mt-0.5">
            {formatAltCurrency(totalArrears)}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start mb-2.5">
            <span className="p-2 bg-orange-50 text-orange-600 rounded-lg">
              <PieChart size={18} />
            </span>
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
              Repairs
            </span>
          </div>
          <div className="text-xl font-bold text-gray-900">
            {formatUgx(totalRepairs)}
          </div>
          <div className="text-[10px] font-bold text-orange-600 mt-0.5">
            {formatAltCurrency(totalRepairs)}
          </div>
        </div>

        <div className="bg-blue-600 p-4 rounded-2xl shadow-lg text-white">
          <div className="flex justify-between items-start mb-2.5">
            <span className="p-2 bg-blue-500 text-white rounded-lg">
              <Wallet size={18} />
            </span>
            <span className="text-[10px] font-bold text-blue-100 uppercase tracking-widest">
              Net Position
            </span>
          </div>
          <div className="text-xl font-bold">{formatUgx(netPosition)}</div>
          <div className="text-[10px] font-bold text-blue-100 mt-0.5">
            {formatAltCurrency(netPosition)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden text-left">
          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50">
            <h3 className="text-sm font-bold text-gray-800">
              Aging Arrears Table (Dynamic)
            </h3>
          </div>
          <div className="md:hidden divide-y divide-gray-100">
            {filteredOverdue.length > 0 ? (
              filteredOverdue.map((t) => (
                <div key={t.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 text-sm truncate">{t.name}</p>
                    {selectedProperty === "all" && (
                      <p className="text-[10px] text-gray-400 font-bold uppercase truncate">
                        {t.propertyName}
                      </p>
                    )}
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        t.daysLate > 0
                          ? "bg-red-600 text-white"
                          : "bg-orange-100 text-orange-700"
                      }`}
                    >
                      {t.daysLate > 0 ? `${t.daysLate} Days Late` : "Balance Due"}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-red-600 text-sm">
                      {formatUgx(t.effectiveArrears)}
                    </p>
                    <p className="text-[10px] text-red-400 font-bold">
                      {formatAltCurrency(t.effectiveArrears)}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="px-4 py-6 text-center text-gray-400 italic text-sm">
                No arrears found for this selection.
              </p>
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-gray-100">
                {filteredOverdue.length > 0 ? (
                  filteredOverdue.map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-gray-900">{t.name}</div>
                        {selectedProperty === "all" && (
                          <div className="text-[10px] text-gray-400 font-bold uppercase">
                            {t.propertyName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            t.daysLate > 0
                              ? "bg-red-600 text-white"
                              : "bg-orange-100 text-orange-700"
                          }`}
                        >
                          {t.daysLate > 0 ? `${t.daysLate} Days Late` : "Balance Due"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="font-bold text-red-600">
                          {formatUgx(t.effectiveArrears)}
                        </div>
                        <div className="text-[10px] text-red-400 font-bold">
                          {formatAltCurrency(t.effectiveArrears)}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-4 py-6 text-center text-gray-400 italic text-sm">
                      No arrears found for this selection.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden text-left">
          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50">
            <h3 className="text-sm font-bold text-gray-800">
              Recent Maintenance Costs
            </h3>
          </div>
          <div className="p-4 space-y-2.5">
            {filteredRepairs.length > 0 ? (
              filteredRepairs
                .slice(-5)
                .reverse()
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex justify-between items-center p-3 bg-gray-50 rounded-xl border border-gray-100"
                  >
                    <div>
                      <p className="font-bold text-gray-800 text-sm">{r.issue}</p>
                      <p className="text-[10px] text-blue-600 font-bold uppercase">
                        {properties.find((p) => p.id === r.propertyId)?.name ||
                          "General Property"}
                      </p>
                    </div>
                    <div className="text-right font-bold text-gray-900 text-sm">
                      {formatUgx(Number(r.cost || 0))}
                    </div>
                  </div>
                ))
            ) : (
              <div className="py-6 text-center text-gray-400 italic text-sm">
                No repair records found.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="hidden print:block pt-2 border-b border-[#002060]" />
    </div>
  );
};

export default Reports;
