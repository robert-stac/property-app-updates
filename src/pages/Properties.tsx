import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { useData, type PropertyRecord as Property } from "../context/DataContext";
import { Search, Home, MapPin, Users, Edit3, Trash2, PlusCircle } from "lucide-react";
import { db } from "../firebase";
import {
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getOrgCollectionRef, getOrgDocRef } from "../utils/tenantDb";

const Properties: React.FC = () => {
  const { currentUser } = useAuth();
  const { formatUgx, formatAltCurrency, exchangeRate } = useCurrency();
  const { properties, tenants, activeOrg } = useData();
  const staffName = currentUser?.username || currentUser?.email || "Staff";
  const staffUid = currentUser?.uid || "";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const [formData, setFormData] = useState<Omit<Property, "id">>({
    name: "",
    location: "",
    price: 0,
    description: "",
  });

  const [usdDisplay, setUsdDisplay] = useState<string>("");

  const handleUgxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const num = Number(e.target.value);
    const ugxValue = Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
    setFormData({ ...formData, price: ugxValue });
    setUsdDisplay(ugxValue > 0 ? (ugxValue / exchangeRate).toFixed(2) : "");
  };

  const handleUsdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setUsdDisplay(raw);
    const usdValue = Number(raw);
    setFormData({
      ...formData,
      price: Number.isFinite(usdValue) ? Math.max(0, Math.round(usdValue * exchangeRate)) : 0,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formData.name.trim(),
      location: formData.location.trim(),
      price: Math.max(0, Math.round(Number(formData.price) || 0)),
      description: (formData.description || "").trim(),
    };
    if (!payload.name || !payload.location) {
      alert("Property name and location are required.");
      return;
    }

    try {
      if (editingId) {
        const propRef = getOrgDocRef(db, activeOrg, "properties", editingId);
        await updateDoc(propRef, {
          ...payload,
          orgId: activeOrg.id,
          updatedBy: staffName,
          updatedByUid: staffUid,
          updatedAt: serverTimestamp(),
        });
        setEditingId(null);
      } else {
        await addDoc(getOrgCollectionRef(db, activeOrg, "properties"), {
          ...payload,
          orgId: activeOrg.id,
          createdBy: staffName,
          createdByUid: staffUid,
          createdAt: serverTimestamp(),
        });
      }
      setFormData({ name: "", location: "", price: 0, description: "" });
      setUsdDisplay("");
    } catch (err) {
      console.error("Firebase Error:", err);
      alert("Failed to save property to the cloud.");
    }
  };

  const handleEdit = (property: Property) => {
    const price = Number(property.price || 0);
    setEditingId(property.id);
    setFormData({
      name: property.name || "",
      location: property.location || "",
      price,
      description: property.description || "",
    });
    setUsdDisplay(price > 0 ? (price / exchangeRate).toFixed(2) : "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id: string) => {
    const activeTenants = tenants.filter((t) => t.propertyId === id);
    if (activeTenants.length > 0) {
      alert(
        `Access Denied: Cannot delete. This property has ${activeTenants.length} active tenant(s).`
      );
      return;
    }
    if (
      !window.confirm(
        "Are you sure you want to permanently delete this property? This will sync for all users."
      )
    )
      return;

    try {
      await deleteDoc(getOrgDocRef(db, activeOrg, "properties", id));
    } catch {
      alert("Error deleting property from cloud.");
    }
  };

  const getTenantCount = (propertyId: string) =>
    tenants.filter((t) => t.propertyId === propertyId).length;

  const filteredProperties = properties.filter((p) => {
    const q = searchTerm.toLowerCase();
    return (
      (p.name || "").toLowerCase().includes(q) ||
      (p.location || "").toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-3">
            Properties
          </h1>
          <p className="text-gray-500 text-xs mt-0.5">Manage your real estate assets</p>
        </div>

        <div className="relative w-full md:w-72 group">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-blue-600 transition-colors"
            size={16}
          />
          <input
            type="text"
            placeholder="Search properties..."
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
            {editingId ? <Edit3 size={18} /> : <PlusCircle size={18} />}
          </div>
          <h2 className="text-base font-bold text-gray-900">
            {editingId ? "Edit Property Details" : "Register New Property"}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-1">
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Property Name
            </label>
            <input
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
              placeholder="e.g. Acacia Court"
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm transition-all"
            />
          </div>
          <div className="lg:col-span-1">
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Location
            </label>
            <input
              value={formData.location}
              onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              required
              placeholder="e.g. Kampala Central"
              className="w-full px-3.5 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm transition-all"
            />
          </div>

          <div className="relative">
            <label className="block text-xs font-medium text-blue-700 mb-1">
              Monthly Rent (UGX)
            </label>
            <input
              type="number"
              min="0"
              value={formData.price || ""}
              onChange={handleUgxChange}
              className="w-full px-3.5 py-2 border border-blue-200 bg-blue-50/50 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm font-semibold text-blue-900 transition-all"
              placeholder="0"
            />
          </div>

          <div className="relative">
            <label className="block text-xs font-medium text-green-700 mb-1">
              Equivalent (USD)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={usdDisplay}
              onChange={handleUsdChange}
              className="w-full px-3.5 py-2 border border-green-200 bg-green-50/50 rounded-lg focus:border-green-500 focus:ring-2 focus:ring-green-100 outline-none text-sm font-semibold text-green-900 transition-all"
              placeholder="0.00"
            />
          </div>
        </div>

        <div className="mt-3.5">
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Description / Notes
          </label>
          <textarea
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder="Add any additional details about amenities or condition..."
            className="w-full px-3.5 py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm transition-all resize-y min-h-[60px]"
            rows={2}
          />
        </div>

        <div className="flex gap-3 mt-4">
          <button
            type="submit"
            className={`px-5 py-2 rounded-lg font-semibold shadow-sm text-sm transition-all flex items-center gap-2 ${
              editingId
                ? "bg-orange-600 hover:bg-orange-700 text-white"
                : "bg-blue-600 hover:bg-blue-700 text-white"
            }`}
          >
            {editingId ? "Save Changes" : "Create Property"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setFormData({ name: "", location: "", price: 0, description: "" });
                setUsdDisplay("");
              }}
              className="px-5 py-2 rounded-lg border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50">
          <h3 className="font-bold text-gray-800 text-sm">Property Inventory</h3>
        </div>
        <div className="md:hidden divide-y divide-gray-100">
          {filteredProperties.length === 0 ? (
            <p className="p-6 text-center text-gray-400 text-sm">
              No properties found matching your search.
            </p>
          ) : (
            filteredProperties.map((p) => (
              <div key={p.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 shrink-0 bg-blue-50 rounded-lg flex items-center justify-center text-blue-600">
                      <Home size={17} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 text-sm truncate">
                        {p.name}
                      </p>
                      <p className="text-xs text-gray-500 flex items-center gap-1 truncate">
                        <MapPin size={12} className="text-gray-400 shrink-0" />
                        {p.location}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700">
                    <Users size={11} /> {getTenantCount(p.id)}
                  </span>
                </div>
                {p.description && (
                  <p className="text-xs text-gray-500 line-clamp-2">{p.description}</p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div>
                    <p className="font-bold text-gray-900 text-sm">
                      {formatUgx(Number(p.price || 0))}
                    </p>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">
                      {formatAltCurrency(Number(p.price || 0))}
                    </p>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleEdit(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      <Edit3 size={12} />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={12} />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-left">
                <th className="px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Property Details
                </th>
                <th className="px-4 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Location
                </th>
                <th className="px-4 py-2.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Tenants
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Rent
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredProperties.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-gray-400 text-sm">
                    No properties found matching your search.
                  </td>
                </tr>
              ) : (
                filteredProperties.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-gray-50 transition-colors group"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                          <Home size={17} />
                        </div>
                        <div>
                          <div className="font-semibold text-gray-900 text-sm">
                            {p.name}
                          </div>
                          <div className="text-xs text-gray-500 truncate max-w-xs">
                            {p.description || "No description"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 text-gray-600 text-sm">
                        <MapPin size={14} className="text-gray-400" />
                        {p.location}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                        <Users size={12} /> {getTenantCount(p.id)} Occupied
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="font-bold text-gray-900 text-sm">
                        {formatUgx(Number(p.price || 0))}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold uppercase">
                        {formatAltCurrency(Number(p.price || 0))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 shadow-2xs overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleEdit(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-700 transition-colors"
                          title="Edit Property"
                        >
                          <Edit3 size={12} />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                          title="Delete Property"
                        >
                          <Trash2 size={12} />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Properties;
