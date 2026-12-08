import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { useData, type RepairRecord as Repair } from "../context/DataContext";
import {
  Wrench,
  Plus,
  Search,
  Trash2,
  Edit3,
  AlertCircle,
  Building2,
  Clock,
  FileText,
  CheckCircle2,
  Hammer,
} from "lucide-react";
import { db } from "../firebase";
import {
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getTodayISOLocal } from "../utils/ledger";
import { getOrgCollectionRef, getOrgDocRef } from "../utils/tenantDb";

const Repairs: React.FC = () => {
  const { currentUser } = useAuth();
  const { formatUgx, formatAltCurrency, exchangeRate } = useCurrency();
  const { properties, repairs, activeOrg } = useData();
  const staffName = currentUser?.username || currentUser?.email || "Staff";
  const staffUid = currentUser?.uid || "";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const [formData, setFormData] = useState<Omit<Repair, "id">>({
    propertyId: "",
    issue: "",
    description: "",
    cost: 0,
    status: "Pending",
    date: getTodayISOLocal(),
  });

  const [usdCost, setUsdCost] = useState<string>("");

  const handleUgxChange = (raw: string) => {
    const num = Number(raw);
    const val = Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
    setFormData({ ...formData, cost: val });
    setUsdCost(val > 0 ? (val / exchangeRate).toFixed(2) : "");
  };

  const handleUsdChange = (raw: string) => {
    setUsdCost(raw);
    const val = Number(raw);
    setFormData({
      ...formData,
      cost: Number.isFinite(val) ? Math.max(0, Math.round(val * exchangeRate)) : 0,
    });
  };

  const resetForm = () => {
    setFormData({
      propertyId: "",
      issue: "",
      description: "",
      cost: 0,
      status: "Pending",
      date: getTodayISOLocal(),
    });
    setUsdCost("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      propertyId: formData.propertyId,
      issue: formData.issue.trim(),
      description: (formData.description || "").trim(),
      cost: Math.max(0, Math.round(Number(formData.cost) || 0)),
      status: formData.status || "Pending",
      date: formData.date || getTodayISOLocal(),
    };
    if (!payload.propertyId || !payload.issue) {
      alert("Please select a property and describe the issue.");
      return;
    }

    try {
      if (editingId) {
        const repairRef = getOrgDocRef(db, activeOrg, "repairs", editingId);
        await updateDoc(repairRef, {
          ...payload,
          orgId: activeOrg.id,
          updatedBy: staffName,
          updatedByUid: staffUid,
          updatedAt: serverTimestamp(),
        });
        setEditingId(null);
      } else {
        await addDoc(getOrgCollectionRef(db, activeOrg, "repairs"), {
          ...payload,
          orgId: activeOrg.id,
          createdBy: staffName,
          createdByUid: staffUid,
          createdAt: serverTimestamp(),
        });
      }
      resetForm();
    } catch (err) {
      console.error("Firebase Error:", err);
      alert("Failed to save the repair record to the cloud.");
    }
  };

  const handleDelete = async (id: string) => {
    if (
      window.confirm(
        "Permanently delete this maintenance record? This will sync for all users."
      )
    ) {
      try {
        await deleteDoc(getOrgDocRef(db, activeOrg, "repairs", id));
      } catch {
        alert("Error deleting record from cloud.");
      }
    }
  };

  const filtered = repairs.filter((r) => {
    const property = properties.find((p) => p.id === r.propertyId);
    const q = searchTerm.toLowerCase();
    return (
      (r.issue || "").toLowerCase().includes(q) ||
      (property?.name || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-3">
            Repairs &amp; Maintenance
          </h1>
          <p className="text-gray-500 text-xs mt-0.5">
            Track property upkeep and service costs
          </p>
        </div>

        <div className="relative w-full md:w-72 group">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-blue-600 transition-colors"
            size={16}
          />
          <input
            type="text"
            placeholder="Search by issue or property..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full py-2 pl-9 pr-4 rounded-lg border border-gray-200 bg-white shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm font-medium transition-all"
          />
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-200"
      >
        <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-gray-100">
          <div
            className={`p-1.5 rounded-lg ${
              editingId ? "bg-orange-50 text-orange-600" : "bg-blue-50 text-blue-600"
            }`}
          >
            {editingId ? <Edit3 size={18} /> : <Plus size={18} />}
          </div>
          <h2 className="text-base font-bold text-gray-900">
            {editingId ? "Update Maintenance Record" : "Log New Repair Task"}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                <Building2 size={14} className="text-gray-400" /> Property
              </label>
              <select
                value={formData.propertyId}
                onChange={(e) =>
                  setFormData({ ...formData, propertyId: e.target.value })
                }
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:border-blue-500 outline-none"
                required
              >
                <option value="">Select a unit...</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                <Wrench size={14} className="text-gray-400" /> Issue Summary
              </label>
              <input
                type="text"
                value={formData.issue}
                onChange={(e) => setFormData({ ...formData, issue: e.target.value })}
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm focus:border-blue-500 outline-none"
                placeholder="e.g., Plumbing Leak"
                required
              />
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1.5">
              <Clock size={14} className="text-gray-400" /> Status &amp; Date
            </label>
            <select
              value={formData.status}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  status: e.target.value as Repair["status"],
                })
              }
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:border-blue-500 outline-none"
            >
              <option value="Pending">Pending Review</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
            <input
              type="date"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 focus:border-blue-500 outline-none"
            />
          </div>

          <div className="space-y-3 lg:col-span-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-blue-700 mb-1">
                  Estimated Cost (UGX)
                </label>
                <input
                  type="number"
                  min="0"
                  value={formData.cost || ""}
                  onChange={(e) => handleUgxChange(e.target.value)}
                  className="w-full px-3.5 py-2 border border-blue-200 bg-blue-50/30 rounded-lg text-sm font-semibold focus:border-blue-500 outline-none"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-green-700 mb-1">
                  Estimated Cost (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={usdCost}
                  onChange={(e) => handleUsdChange(e.target.value)}
                  className="w-full px-3.5 py-2 border border-green-200 bg-green-50/30 rounded-lg text-sm font-semibold focus:border-green-500 outline-none"
                  placeholder="0.00"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                <FileText size={14} className="text-gray-400" /> Description / Notes
              </label>
              <textarea
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm focus:border-blue-500 outline-none resize-none"
                rows={1}
                placeholder="Optional details..."
              />
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-gray-100 flex gap-3">
          <button
            type="submit"
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-all shadow-sm"
          >
            {editingId ? "Update Record" : "Save Record"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                resetForm();
              }}
              className="px-5 py-2 border border-gray-300 rounded-lg text-sm font-medium"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
          <h3 className="font-bold text-gray-800 text-sm">Maintenance Log</h3>
          <span className="text-xs text-gray-400 font-medium">
            {filtered.length} entries found
          </span>
        </div>
        <div className="md:hidden divide-y divide-gray-100">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-gray-400 italic text-sm">
              <AlertCircle size={28} className="mx-auto mb-1.5 opacity-20" />
              No records matching your search.
            </div>
          ) : (
            filtered.map((r) => {
              const property = properties.find((p) => p.id === r.propertyId);
              const cost = Number(r.cost || 0);
              return (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 text-sm">{r.issue}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] text-blue-600 font-medium flex items-center gap-1">
                          <Building2 size={11} />
                          {property?.name || "Unknown Property"}
                        </span>
                        <span className="text-[11px] text-gray-400">• {r.date}</span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        r.status === "Completed"
                          ? "bg-emerald-100 text-emerald-700"
                          : r.status === "In Progress"
                          ? "bg-orange-100 text-orange-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  {r.description && (
                    <p className="text-xs text-gray-500 italic line-clamp-2">
                      &ldquo;{r.description}&rdquo;
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div>
                      <p className="font-bold text-gray-900 text-sm">{formatUgx(cost)}</p>
                      <p className="text-[10px] text-gray-400 font-bold uppercase">
                        {formatAltCurrency(cost)}
                      </p>
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          const repairCost = Number(r.cost || 0);
                          setEditingId(r.id);
                          setFormData({
                            propertyId: r.propertyId || "",
                            issue: r.issue || "",
                            description: r.description || "",
                            cost: repairCost,
                            status: r.status || "Pending",
                            date: r.date || getTodayISOLocal(),
                          });
                          setUsdCost(
                            repairCost > 0
                              ? (repairCost / exchangeRate).toFixed(2)
                              : ""
                          );
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        <Edit3 size={12} />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th className="px-4 py-2.5">Issue Details</th>
                <th className="px-4 py-2.5 text-center">Status</th>
                <th className="px-4 py-2.5 text-right">Costing</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-gray-400 italic">
                    <AlertCircle size={28} className="mx-auto mb-1.5 opacity-20" />
                    No records matching your search.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const property = properties.find((p) => p.id === r.propertyId);
                  const cost = Number(r.cost || 0);
                  return (
                    <tr key={r.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-gray-900 text-sm">
                          {r.issue}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[10px] text-blue-600 font-medium flex items-center gap-1">
                            <Building2 size={10} />{" "}
                            {property?.name || "Unknown Property"}
                          </span>
                          <span className="text-[10px] text-gray-400">• {r.date}</span>
                        </div>
                        {r.description && (
                          <div className="text-xs text-gray-400 mt-0.5 italic truncate max-w-xs">
                            &ldquo;{r.description}&rdquo;
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                            r.status === "Completed"
                              ? "bg-emerald-100 text-emerald-700"
                              : r.status === "In Progress"
                              ? "bg-orange-100 text-orange-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {r.status === "Completed" && <CheckCircle2 size={10} />}
                          {r.status === "In Progress" && <Hammer size={10} />}
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="font-bold text-gray-900 text-sm">
                          {formatUgx(cost)}
                        </div>
                        <div className="text-[10px] text-gray-400 font-bold uppercase">
                          {formatAltCurrency(cost)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 shadow-2xs overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const repairCost = Number(r.cost || 0);
                              setEditingId(r.id);
                              setFormData({
                                propertyId: r.propertyId || "",
                                issue: r.issue || "",
                                description: r.description || "",
                                cost: repairCost,
                                status: r.status || "Pending",
                                date: r.date || getTodayISOLocal(),
                              });
                              setUsdCost(
                                repairCost > 0
                                  ? (repairCost / exchangeRate).toFixed(2)
                                  : ""
                              );
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-700 transition-colors"
                            title="Edit Maintenance Record"
                          >
                            <Edit3 size={12} />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                            title="Delete Record"
                          >
                            <Trash2 size={12} />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Repairs;
