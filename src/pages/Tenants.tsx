import React, { useState } from "react";
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  CheckCircle,
  AlertCircle,
  Clock,
  DollarSign,
  ArrowRightLeft,
  History,
  X,
  Receipt,
  RotateCcw,
  Printer,
  Send,
} from "lucide-react";
import { useCurrency } from "../context/CurrencyContext";
import { useAuth } from "../context/AuthContext";
import { useData, type TenantRecord } from "../context/DataContext";
import PrintableTenantDocument, {
  type PrintableDocRequest,
} from "../components/PrintableTenantDocument";
import ReminderModal from "../components/ReminderModal";
import RowActionsMenu from "../components/RowActionsMenu";
import { db } from "../firebase";
import {
  addDoc,
  updateDoc,
  writeBatch,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { getOrgCollectionRef, getOrgDocRef } from "../utils/tenantDb";
import {
  PAYMENT_METHODS,
  calculateChargeUpdate,
  calculatePaymentSettlement,
  calculateTenantLedgerState,
  computeStoredBalanceForTarget,
  formatDisplayDate,
  generateReceiptNumber,
  getTenantTotalPaid,
  getTodayISOLocal,
  getTodayLocal,
  parseISODateLocal,
  voidLedgerEntry,
  type PaymentHistoryEntry,
} from "../utils/ledger";

const Tenants: React.FC = () => {
  const { formatUgx, formatAltCurrency, toggleCurrency, currency, exchangeRate } =
    useCurrency();
  const { currentUser } = useAuth();
  const { tenants, properties, activeOrg } = useData();
  const [showModal, setShowModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [viewHistoryId, setViewHistoryId] = useState<string | null>(null);
  const viewHistory = tenants.find((t) => t.id === viewHistoryId) || null;
  const [printDoc, setPrintDoc] = useState<PrintableDocRequest | null>(null);
  const [reminderTenant, setReminderTenant] = useState<TenantRecord | null>(null);

  const staffName = currentUser?.username || currentUser?.email || "Staff";
  const staffUid = currentUser?.uid || "";

  const [vacateModal, setVacateModal] = useState<{
    show: boolean;
    tenant: TenantRecord | null;
    reason: string;
  }>({
    show: false,
    tenant: null,
    reason: "",
  });

  const [paymentModal, setPaymentModal] = useState<{
    show: boolean;
    tenant: TenantRecord | null;
    amount: number;
    usdInput: string;
    paymentMethod: string;
    reference: string;
    receiptNo: string;
    notes: string;
    openReceiptOnSave: boolean;
  }>({
    show: false,
    tenant: null,
    amount: 0,
    usdInput: "0.00",
    paymentMethod: "Cash",
    reference: "",
    receiptNo: "",
    notes: "",
    openReceiptOnSave: true,
  });

  const [chargeModal, setChargeModal] = useState<{
    show: boolean;
    tenant: TenantRecord | null;
    amount: number;
    description: string;
    applySurcharge: boolean;
    surchargeRate: number;
    advanceBillingCycle: boolean;
  }>({
    show: false,
    tenant: null,
    amount: 0,
    description: "",
    applySurcharge: false,
    surchargeRate: 5,
    advanceBillingCycle: true,
  });

  const [newTenant, setNewTenant] = useState({
    id: "",
    name: "",
    contact: "",
    propertyId: "",
    rentAmount: 0,
    rentFrequency: "Monthly",
    paidUntil: getTodayISOLocal(),
    balance: 0,
    editBalance: 0,
    lastAmountPaid: 0,
    paymentHistory: [] as PaymentHistoryEntry[],
  });
  const [rentUsdInput, setRentUsdInput] = useState("0.00");
  const [paidUsdInput, setPaidUsdInput] = useState("0.00");
  const [displayBalanceDraft, setDisplayBalanceDraft] = useState<string | null>(null);
  const [baseBalanceDraft, setBaseBalanceDraft] = useState<string | null>(null);

  const handleRentInputChange = (value: string, inputType: "UGX" | "USD") => {
    if (inputType === "USD") {
      setRentUsdInput(value);
      const num = Number(value);
      setNewTenant((prev) => ({
        ...prev,
        rentAmount: Number.isFinite(num) ? Math.max(0, Math.round(num * exchangeRate)) : 0,
      }));
    } else {
      const num = Number(value);
      const ugx = Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
      setNewTenant((prev) => ({ ...prev, rentAmount: ugx }));
      setRentUsdInput((ugx / exchangeRate).toFixed(2));
    }
  };

  const handlePaidInputChange = (value: string, inputType: "UGX" | "USD") => {
    if (inputType === "USD") {
      setPaidUsdInput(value);
      const num = Number(value);
      setNewTenant((prev) => ({
        ...prev,
        lastAmountPaid: Number.isFinite(num) ? Math.max(0, Math.round(num * exchangeRate)) : 0,
      }));
    } else {
      const num = Number(value);
      const ugx = Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
      setNewTenant((prev) => ({ ...prev, lastAmountPaid: ugx }));
      setPaidUsdInput((ugx / exchangeRate).toFixed(2));
    }
  };

  const getTenantStatus = (tenant: TenantRecord) => {
    const { effectiveArrears, creditBalance } = calculateTenantLedgerState(tenant);
    const today = getTodayLocal();
    const dueDate = parseISODateLocal(tenant.paidUntil);

    if (effectiveArrears > 0) {
      return {
        label: "ARREARS",
        color: "bg-red-100 text-red-700 border-red-200",
        icon: AlertCircle,
      };
    }

    if (creditBalance > 0) {
      return {
        label: "CREDIT",
        color: "bg-blue-100 text-blue-700 border-blue-200",
        icon: CheckCircle,
      };
    }

    if (!dueDate || today > dueDate) {
      return {
        label: "UNBILLED",
        color: "bg-orange-100 text-orange-700 border-orange-200",
        icon: Clock,
      };
    }

    const diffDays = Math.round(
      (dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays > 0 && diffDays <= 7) {
      return {
        label: "DUE SOON",
        color: "bg-yellow-100 text-yellow-800 border-yellow-200",
        icon: Clock,
      };
    }
    return {
      label: "ACTIVE",
      color: "bg-emerald-100 text-emerald-700 border-emerald-200",
      icon: CheckCircle,
    };
  };

  const resetForm = () => {
    setNewTenant({
      id: "",
      name: "",
      contact: "",
      propertyId: "",
      rentAmount: 0,
      rentFrequency: "Monthly",
      paidUntil: getTodayISOLocal(),
      balance: 0,
      editBalance: 0,
      lastAmountPaid: 0,
      paymentHistory: [],
    });
    setRentUsdInput("0.00");
    setPaidUsdInput("0.00");
    setDisplayBalanceDraft(null);
    setBaseBalanceDraft(null);
  };

  const saveTenant = async () => {
    const trimmedName = newTenant.name.trim();
    if (!trimmedName) {
      alert("Please enter the tenant's name.");
      return;
    }

    const isEditing = !!newTenant.id;
    const existingTenant = tenants.find((t) => t.id === newTenant.id);
    const rentAmount = Math.max(0, Math.round(Number(newTenant.rentAmount) || 0));
    const initialPaid = Math.max(0, Math.round(Number(newTenant.lastAmountPaid) || 0));

    const preservedBalance = isEditing
      ? Number.isFinite(Number(newTenant.editBalance))
        ? Math.round(Number(newTenant.editBalance))
        : 0
      : rentAmount - initialPaid;

    let paymentHistory: PaymentHistoryEntry[] = newTenant.paymentHistory || [];
    if (!isEditing && initialPaid > 0 && paymentHistory.length === 0) {
      paymentHistory = [
        {
          date: new Date().toLocaleString(),
          isoDate: getTodayISOLocal(),
          amount: initialPaid,
          type: "payment",
          description: "Opening Payment",
          currency: "UGX",
          altAmount: `USD $${(initialPaid / exchangeRate).toFixed(2)}`,
          receiptNo: generateReceiptNumber(),
          paymentMethod: "Cash",
          recordedBy: staffName,
          recordedByUid: staffUid,
        },
      ];
    }

    const baseData = {
      name: trimmedName,
      contact: newTenant.contact.trim(),
      propertyId: newTenant.propertyId || "",
      rentAmount,
      rentFrequency: newTenant.rentFrequency || "Monthly",
      paidUntil: newTenant.paidUntil || getTodayISOLocal(),
      balance: preservedBalance,
      cumulativeBalance: preservedBalance,
      lastAmountPaid: isEditing ? Number(existingTenant?.lastAmountPaid || 0) : initialPaid,
      paymentHistory,
      orgId: activeOrg.id,
      updatedBy: staffName,
      updatedByUid: staffUid,
      updatedAt: serverTimestamp(),
    };

    try {
      if (isEditing) {
        await updateDoc(getOrgDocRef(db, activeOrg, "tenants", newTenant.id), baseData);
      } else {
        await addDoc(getOrgCollectionRef(db, activeOrg, "tenants"), {
          ...baseData,
          createdBy: staffName,
          createdByUid: staffUid,
          createdAt: serverTimestamp(),
        });
      }
      setShowModal(false);
      resetForm();
    } catch (err) {
      alert("Error saving: " + err);
    }
  };

  const handleVacateConfirm = async () => {
    const { tenant, reason } = vacateModal;
    if (!tenant) return;

    const ledger = calculateTenantLedgerState(tenant);
    const totalPaid = getTenantTotalPaid(tenant);

    const vacatedRecord = {
      name: tenant.name || "",
      contact: tenant.contact || "",
      propertyId: tenant.propertyId || "",
      rent: tenant.rentAmount || 0,
      rentFrequency: tenant.rentFrequency || "Monthly",
      amountPaid: totalPaid,
      totalPaid,
      lastAmountPaid: tenant.lastAmountPaid || 0,
      balance: ledger.effectiveArrears,
      cumulativeBalance: ledger.rawBalance,
      expiryDate: tenant.paidUntil || "",
      paymentHistory: tenant.paymentHistory || [],
      vacatedDate: getTodayISOLocal(),
      reason: reason || "Standard Vacation",
      orgId: activeOrg.id,
      vacatedBy: staffName,
      vacatedByUid: staffUid,
      archivedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      const vacatedRef = doc(getOrgCollectionRef(db, activeOrg, "vacatedTenants"));
      batch.set(vacatedRef, vacatedRecord);
      batch.delete(getOrgDocRef(db, activeOrg, "tenants", tenant.id));
      await batch.commit();
      setVacateModal({ show: false, tenant: null, reason: "" });
    } catch (err) {
      alert("Error archiving: " + err);
    }
  };

  const handleVoidEntry = async (tenant: TenantRecord, entryIndex: number) => {
    const entry = tenant.paymentHistory?.[entryIndex];
    if (!entry || entry.voided) return;
    const isCharge = entry.type === "charge";
    const confirmed = window.confirm(
      `Void this ${isCharge ? "charge" : "payment"} of ${formatUgx(Number(entry.amount || 0))}? This will reverse its effect on the tenant's balance${isCharge ? "" : " and Gross Revenue"}.`
    );
    if (!confirmed) return;

    try {
      const { newBalance, newLastAmountPaid, updatedHistory } = voidLedgerEntry(
        tenant,
        entryIndex,
        staffName
      );
      await updateDoc(getOrgDocRef(db, activeOrg, "tenants", tenant.id), {
        cumulativeBalance: newBalance,
        balance: newBalance,
        lastAmountPaid: newLastAmountPaid,
        paymentHistory: updatedHistory,
        updatedBy: staffName,
        updatedByUid: staffUid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      alert("Failed to void entry: " + err);
    }
  };

  const deleteTenant = (tenant: TenantRecord) => {
    setVacateModal({ show: true, tenant, reason: "" });
  };

  const handleEdit = (tenant: TenantRecord) => {
    const currentStoredBalance = Number(tenant.cumulativeBalance ?? tenant.balance ?? 0);
    const rent = Number(tenant.rentAmount || 0);
    const lastPaid = Number(tenant.lastAmountPaid || 0);
    setNewTenant({
      id: tenant.id,
      name: tenant.name || "",
      contact: tenant.contact || "",
      propertyId: tenant.propertyId || "",
      rentAmount: rent,
      rentFrequency: tenant.rentFrequency || "Monthly",
      paidUntil: tenant.paidUntil || getTodayISOLocal(),
      balance: currentStoredBalance,
      editBalance: currentStoredBalance,
      lastAmountPaid: lastPaid,
      paymentHistory: tenant.paymentHistory || [],
    });
    setRentUsdInput((rent / exchangeRate).toFixed(2));
    setPaidUsdInput((lastPaid / exchangeRate).toFixed(2));
    setDisplayBalanceDraft(null);
    setBaseBalanceDraft(null);
    setShowModal(true);
  };

  const recordPayment = (tenant: TenantRecord) => {
    const { effectiveArrears } = calculateTenantLedgerState(tenant);
    setPaymentModal({
      show: true,
      tenant,
      amount: effectiveArrears,
      usdInput: (effectiveArrears / exchangeRate).toFixed(2),
      paymentMethod: "Cash",
      reference: "",
      receiptNo: generateReceiptNumber(),
      notes: "",
      openReceiptOnSave: true,
    });
  };

  const openChargeModal = (tenant: TenantRecord) => {
    setChargeModal({
      show: true,
      tenant,
      amount: Number(tenant.rentAmount) || 0,
      description: "",
      applySurcharge: false,
      surchargeRate: 5,
      advanceBillingCycle: Number(tenant.rentAmount || 0) > 0,
    });
  };

  const handleProcessPayment = async () => {
    const {
      tenant,
      amount,
      paymentMethod,
      reference,
      receiptNo,
      notes,
      openReceiptOnSave,
    } = paymentModal;
    const cleanAmount = Math.round(Number(amount));
    if (!tenant || !Number.isFinite(cleanAmount) || cleanAmount <= 0) return;

    const { newBalance, newPaidUntil } = calculatePaymentSettlement(tenant, cleanAmount);

    const existingHistory = Array.isArray(tenant.paymentHistory)
      ? tenant.paymentHistory
      : [];
    const hasExistingPaymentEntries = existingHistory.some(
      (h) => h.type === "payment" || !h.type
    );
    const legacyOpeningPayment: PaymentHistoryEntry[] =
      !hasExistingPaymentEntries && Number(tenant.lastAmountPaid || 0) > 0
        ? [
            {
              date: "Prior Record",
              amount: Number(tenant.lastAmountPaid),
              type: "payment",
              description: "Prior Payment",
              currency: "UGX",
              altAmount: `USD $${(Number(tenant.lastAmountPaid) / exchangeRate).toFixed(2)}`,
            },
          ]
        : [];

    const newTransaction: PaymentHistoryEntry = {
      date: new Date().toLocaleString(),
      isoDate: getTodayISOLocal(),
      amount: cleanAmount,
      type: "payment",
      currency: "UGX",
      altAmount: `USD $${(cleanAmount / exchangeRate).toFixed(2)}`,
      receiptNo: receiptNo.trim() || generateReceiptNumber(),
      paymentMethod: paymentMethod || "Cash",
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      recordedBy: staffName,
      recordedByUid: staffUid,
    };

    const updatedHistory = [newTransaction, ...existingHistory, ...legacyOpeningPayment];

    try {
      await updateDoc(getOrgDocRef(db, activeOrg, "tenants", tenant.id), {
        cumulativeBalance: newBalance,
        balance: newBalance,
        lastAmountPaid: cleanAmount,
        paidUntil: newPaidUntil,
        paymentHistory: updatedHistory,
        updatedBy: staffName,
        updatedByUid: staffUid,
        updatedAt: serverTimestamp(),
      });
      setPaymentModal({
        show: false,
        tenant: null,
        amount: 0,
        usdInput: "0.00",
        paymentMethod: "Cash",
        reference: "",
        receiptNo: "",
        notes: "",
        openReceiptOnSave: true,
      });
      if (openReceiptOnSave) {
        setPrintDoc({
          type: "receipt",
          tenant: {
            ...tenant,
            cumulativeBalance: newBalance,
            balance: newBalance,
            lastAmountPaid: cleanAmount,
            paidUntil: newPaidUntil,
            paymentHistory: updatedHistory,
          },
          entry: newTransaction,
        });
      }
    } catch (err) {
      alert("Payment failed: " + err);
    }
  };

  const handleAddCharge = async () => {
    const {
      tenant,
      amount,
      description,
      applySurcharge,
      surchargeRate,
      advanceBillingCycle,
    } = chargeModal;
    const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
    if (!tenant) return;

    const { surchargeAmount, newBalance, newPaidUntil } = calculateChargeUpdate(
      tenant,
      cleanAmount,
      {
        applySurcharge,
        surchargeRate,
        advanceBillingCycle,
      }
    );

    const newTransactions: PaymentHistoryEntry[] = [];
    if (cleanAmount > 0) {
      newTransactions.push({
        date: new Date().toLocaleString(),
        isoDate: getTodayISOLocal(),
        amount: cleanAmount,
        type: "charge",
        description: description.trim() || "Rent Charge",
        currency: "UGX",
        altAmount: `USD $${(cleanAmount / exchangeRate).toFixed(2)}`,
        recordedBy: staffName,
        recordedByUid: staffUid,
      });
    }
    if (surchargeAmount > 0) {
      newTransactions.push({
        date: new Date().toLocaleString(),
        isoDate: getTodayISOLocal(),
        amount: surchargeAmount,
        type: "charge",
        description: `${surchargeRate}% Surcharge`,
        currency: "UGX",
        altAmount: `USD $${(surchargeAmount / exchangeRate).toFixed(2)}`,
        recordedBy: staffName,
        recordedByUid: staffUid,
      });
    }

    if (newTransactions.length === 0) return;

    try {
      await updateDoc(getOrgDocRef(db, activeOrg, "tenants", tenant.id), {
        cumulativeBalance: newBalance,
        balance: newBalance,
        paidUntil: newPaidUntil,
        paymentHistory: [...newTransactions, ...(tenant.paymentHistory || [])],
        updatedBy: staffName,
        updatedByUid: staffUid,
        updatedAt: serverTimestamp(),
      });
      setChargeModal({
        show: false,
        tenant: null,
        amount: 0,
        description: "",
        applySurcharge: false,
        surchargeRate: 5,
        advanceBillingCycle: true,
      });
    } catch (err) {
      alert("Charge failed: " + err);
    }
  };

  const filteredTenants = tenants.filter((t) => {
    const queryStr = searchTerm.toLowerCase();
    const propName = properties.find((p) => p.id === t.propertyId)?.name || "";
    return (
      (t.name || "").toLowerCase().includes(queryStr) ||
      propName.toLowerCase().includes(queryStr)
    );
  });

  return (
    <>
      <div className={`max-w-7xl mx-auto space-y-4 pb-6 ${printDoc ? "print:hidden" : ""}`}>
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3.5 bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
            Tenant Directory
          </h1>
          <p className="text-gray-500 text-xs mt-0.5 font-medium">
            1 USD = {Math.round(exchangeRate).toLocaleString()} UGX
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64 lg:w-60 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Search tenants..."
              className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-gray-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-gray-50 focus:bg-white text-sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <button
            onClick={toggleCurrency}
            className="flex items-center gap-2 px-3.5 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-all shadow-sm active:scale-95"
          >
            <ArrowRightLeft size={16} className="text-blue-600" />
            <span>{currency}</span>
          </button>

          <button
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="bg-blue-900 text-white px-4 py-2 rounded-lg flex items-center gap-1.5 hover:bg-blue-800 transition-all font-semibold shadow-sm active:scale-95 text-sm"
          >
            <Plus size={16} /> Add Tenant
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="md:hidden divide-y divide-gray-100">
          {filteredTenants.length === 0 ? (
            <p className="p-6 text-center text-gray-400 text-sm">
              No tenants match your search.
            </p>
          ) : (
            filteredTenants.map((tenant) => {
              const property = properties.find((p) => p.id === tenant.propertyId);
              const status = getTenantStatus(tenant);
              const { effectiveArrears, creditBalance } =
                calculateTenantLedgerState(tenant);
              const totalPaid = getTenantTotalPaid(tenant);

              return (
                <div key={tenant.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 text-sm truncate">
                        {tenant.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-gray-500">
                          {property?.name || "No Unit"}
                        </span>
                        <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 text-[10px] font-bold rounded uppercase border border-blue-100">
                          {tenant.rentFrequency || "Monthly"}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${status.color}`}
                    >
                      {status.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-gray-50/80 rounded-xl p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">Rent</p>
                      <p className="font-semibold text-gray-900">
                        {formatUgx(tenant.rentAmount || 0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">Total Paid</p>
                      <p className="font-bold text-emerald-600">
                        {formatUgx(totalPaid)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">
                        Arrears / Credit
                      </p>
                      {effectiveArrears > 0 ? (
                        <p className="font-bold text-red-600">
                          {formatUgx(effectiveArrears)}
                        </p>
                      ) : creditBalance > 0 ? (
                        <p className="font-bold text-blue-600">
                          +{formatUgx(creditBalance)}
                        </p>
                      ) : (
                        <p className="font-bold text-gray-400">CLEARED</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-gray-400">Paid Until</p>
                      <p className="font-medium text-gray-700">
                        {formatDisplayDate(tenant.paidUntil)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => recordPayment(tenant)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      <DollarSign size={13} />
                      Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewHistoryId(tenant.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 text-xs font-semibold"
                    >
                      <History size={13} className="text-gray-500" />
                      Ledger
                    </button>
                    <RowActionsMenu
                      ariaLabel={`More actions for ${tenant.name}`}
                      items={[
                        {
                          label: "Send Reminder",
                          icon: <Send size={14} />,
                          onClick: () => setReminderTenant(tenant),
                        },
                        {
                          label: "Bill New Charge",
                          icon: <Receipt size={14} />,
                          onClick: () => openChargeModal(tenant),
                        },
                        {
                          label: "Print Statement",
                          icon: <Printer size={14} />,
                          onClick: () => setPrintDoc({ type: "statement", tenant }),
                        },
                        ...(effectiveArrears > 0
                          ? [
                              {
                                label: "Demand Notice",
                                icon: <Printer size={14} />,
                                onClick: () =>
                                  setPrintDoc({ type: "demand", tenant }),
                              },
                            ]
                          : []),
                        {
                          label: "Edit Tenant",
                          icon: <Edit2 size={14} />,
                          onClick: () => handleEdit(tenant),
                          dividerBefore: true,
                        },
                        {
                          label: "Vacate Tenant",
                          icon: <Trash2 size={14} />,
                          onClick: () => deleteTenant(tenant),
                          danger: true,
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50 border-b border-gray-100">
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Tenant
                </th>
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Rent Amount
                </th>
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Total Paid
                </th>
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider text-red-600">
                  Arrears / Credit
                </th>
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-2.5 text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Paid Until
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredTenants.map((tenant) => {
                const property = properties.find((p) => p.id === tenant.propertyId);
                const status = getTenantStatus(tenant);
                const { effectiveArrears, creditBalance } =
                  calculateTenantLedgerState(tenant);
                const totalPaid = getTenantTotalPaid(tenant);

                return (
                  <tr
                    key={tenant.id}
                    className="hover:bg-gray-50/80 transition-colors group"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-gray-900">{tenant.name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-gray-400">
                          {property?.name || "No Unit"}
                        </span>
                        <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 text-[10px] font-bold rounded uppercase border border-blue-100">
                          {tenant.rentFrequency || "Monthly"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-gray-900">
                        {formatUgx(tenant.rentAmount || 0)}
                      </div>
                      <div className="text-[10px] text-gray-400 font-bold uppercase">
                        {formatAltCurrency(tenant.rentAmount || 0)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-emerald-600 font-bold">
                        {formatUgx(totalPaid)}
                      </div>
                      <div className="text-[10px] text-emerald-400 font-bold uppercase">
                        {formatAltCurrency(totalPaid)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {effectiveArrears > 0 ? (
                        <>
                          <div className="font-black text-red-600">
                            {formatUgx(effectiveArrears)}
                          </div>
                          <div className="text-[10px] text-red-400 font-bold uppercase">
                            {formatAltCurrency(effectiveArrears)}
                          </div>
                        </>
                      ) : creditBalance > 0 ? (
                        <>
                          <div className="font-black text-blue-600">
                            +{formatUgx(creditBalance)}
                          </div>
                          <div className="text-[10px] text-blue-400 font-bold uppercase">
                            Advance Credit
                          </div>
                        </>
                      ) : (
                        <div className="font-black text-gray-300">CLEARED</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${status.color}`}
                      >
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-sm font-medium text-gray-600">
                      {formatDisplayDate(tenant.paidUntil)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => recordPayment(tenant)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold transition-colors shadow-2xs"
                        >
                          <DollarSign size={13} />
                          Pay
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewHistoryId(tenant.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-700 text-xs font-semibold transition-colors"
                        >
                          <History size={13} className="text-gray-500" />
                          Ledger
                        </button>
                        <RowActionsMenu
                          ariaLabel={`More actions for ${tenant.name}`}
                          items={[
                            {
                              label: "Send Reminder",
                              icon: <Send size={14} />,
                              onClick: () => setReminderTenant(tenant),
                            },
                            {
                              label: "Bill New Charge",
                              icon: <Receipt size={14} />,
                              onClick: () => openChargeModal(tenant),
                            },
                            {
                              label: "Print Statement",
                              icon: <Printer size={14} />,
                              onClick: () =>
                                setPrintDoc({ type: "statement", tenant }),
                            },
                            ...(effectiveArrears > 0
                              ? [
                                  {
                                    label: "Demand Notice",
                                    icon: <Printer size={14} />,
                                    onClick: () =>
                                      setPrintDoc({ type: "demand", tenant }),
                                  },
                                ]
                              : []),
                            {
                              label: "Edit Tenant",
                              icon: <Edit2 size={14} />,
                              onClick: () => handleEdit(tenant),
                              dividerBefore: true,
                            },
                            {
                              label: "Vacate Tenant",
                              icon: <Trash2 size={14} />,
                              onClick: () => deleteTenant(tenant),
                              danger: true,
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* VACATE CONFIRMATION MODAL */}
      {vacateModal.show && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[70]">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden border border-gray-100">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 size={32} />
              </div>
              <h2 className="font-bold text-gray-800 text-xl">Vacate Tenant?</h2>
              <p className="text-sm text-gray-500 mt-2">
                This will move <b>{vacateModal.tenant?.name}</b> to the archive. They will no
                longer appear in active units.
              </p>
            </div>
            <div className="px-6 pb-6 space-y-4">
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase ml-1">
                  Reason for Vacating
                </label>
                <select
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none text-sm font-medium"
                  value={vacateModal.reason}
                  onChange={(e) =>
                    setVacateModal({ ...vacateModal, reason: e.target.value })
                  }
                >
                  <option value="">Select a reason...</option>
                  <option value="End of Lease">End of Lease</option>
                  <option value="Relocation">Relocation</option>
                  <option value="Eviction">Eviction</option>
                  <option value="Personal Reasons">Personal Reasons</option>
                </select>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() =>
                    setVacateModal({ show: false, tenant: null, reason: "" })
                  }
                  className="flex-1 py-3 bg-gray-100 text-gray-600 rounded-xl font-bold hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleVacateConfirm}
                  className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 shadow-lg active:scale-95 transition-all"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BILL NEW CHARGE MODAL */}
      {chargeModal.show &&
        chargeModal.tenant &&
        (() => {
          const { effectiveArrears } = calculateTenantLedgerState(chargeModal.tenant);
          const { surchargeAmount, totalCharge, newPaidUntil } = calculateChargeUpdate(
            chargeModal.tenant,
            Math.max(0, Math.round(Number(chargeModal.amount) || 0)),
            {
              applySurcharge: chargeModal.applySurcharge,
              surchargeRate: chargeModal.surchargeRate,
              advanceBillingCycle: chargeModal.advanceBillingCycle,
            }
          );
          return (
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-[65]">
              <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-gray-100 overflow-hidden">
                <div className="bg-orange-50 px-6 py-4 border-b border-orange-100 flex justify-between items-center">
                  <div>
                    <h2 className="font-bold text-gray-800 text-lg">Bill New Charge</h2>
                    <p className="text-xs text-orange-600 font-semibold">
                      {chargeModal.tenant.name}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      setChargeModal({
                        show: false,
                        tenant: null,
                        amount: 0,
                        description: "",
                        applySurcharge: false,
                        surchargeRate: 5,
                        advanceBillingCycle: true,
                      })
                    }
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X size={20} />
                  </button>
                </div>
                <div className="p-6 space-y-4">
                  <div className="bg-gray-50 p-3 rounded-xl text-center border border-gray-100">
                    <p className="text-[10px] font-bold text-gray-400 uppercase">
                      Current Outstanding Arrears
                    </p>
                    <p className="font-black text-red-700 text-lg">
                      {formatUgx(effectiveArrears)}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase">
                      Description
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Quarter 3 (Feb – Apr 2026)"
                      className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none text-sm"
                      value={chargeModal.description}
                      onChange={(e) =>
                        setChargeModal({ ...chargeModal, description: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-500 uppercase">
                      Charge Amount (UGX)
                    </label>
                    <input
                      type="number"
                      min="0"
                      className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none font-bold"
                      value={chargeModal.amount}
                      onChange={(e) =>
                        setChargeModal({
                          ...chargeModal,
                          amount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                    />
                  </div>
                  {chargeModal.amount > 0 && (
                    <label className="flex items-start gap-3 p-3 bg-blue-50 border border-blue-100 rounded-xl cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chargeModal.advanceBillingCycle}
                        onChange={(e) =>
                          setChargeModal({
                            ...chargeModal,
                            advanceBillingCycle: e.target.checked,
                          })
                        }
                        className="w-4 h-4 mt-0.5 accent-blue-600"
                      />
                      <div>
                        <p className="text-xs font-bold text-blue-900">
                          Advance Paid-Until by 1 cycle
                        </p>
                        <p className="text-[10px] text-blue-600">
                          {chargeModal.advanceBillingCycle
                            ? `Updates Paid Until to ${formatDisplayDate(newPaidUntil)} (prevents double-billing)`
                            : "Additional fee only (keeps current Paid Until date)"}
                        </p>
                      </div>
                    </label>
                  )}
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-col gap-2">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chargeModal.applySurcharge}
                        onChange={(e) =>
                          setChargeModal({
                            ...chargeModal,
                            applySurcharge: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-orange-500"
                      />
                      <div>
                        <p className="text-sm font-bold text-amber-800">Apply Surcharge</p>
                        <p className="text-[10px] text-amber-600">
                          on current arrears of {formatUgx(effectiveArrears)}
                        </p>
                      </div>
                    </label>
                    {chargeModal.applySurcharge && (
                      <div className="flex items-center gap-2 mt-2">
                        <div className="relative w-24">
                          <input
                            type="number"
                            min="0"
                            value={chargeModal.surchargeRate}
                            onChange={(e) =>
                              setChargeModal({
                                ...chargeModal,
                                surchargeRate: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full p-2 bg-white border border-amber-300 rounded outline-none font-bold text-amber-900 pr-8 text-sm"
                          />
                          <span className="absolute right-3 top-2 text-amber-600 font-bold">
                            %
                          </span>
                        </div>
                        <span className="ml-auto font-black text-orange-700 text-sm">
                          +{formatUgx(surchargeAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="bg-orange-50 p-3 rounded-xl border border-orange-200 flex justify-between items-center">
                    <span className="text-xs font-bold text-orange-600 uppercase">
                      Total to Add
                    </span>
                    <span className="font-black text-orange-700 text-lg">
                      {formatUgx(totalCharge)}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() =>
                        setChargeModal({
                          show: false,
                          tenant: null,
                          amount: 0,
                          description: "",
                          applySurcharge: false,
                          surchargeRate: 5,
                          advanceBillingCycle: true,
                        })
                      }
                      className="flex-1 py-3 bg-gray-100 text-gray-600 rounded-xl font-bold hover:bg-gray-200"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddCharge}
                      className="flex-1 py-3 bg-orange-600 text-white rounded-xl font-bold hover:bg-orange-700 shadow-lg active:scale-95"
                    >
                      Confirm Charge
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* PAYMENT HISTORY MODAL */}
      {viewHistory && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl p-6">
            <div className="flex justify-between items-center border-b pb-4 mb-4 gap-3">
              <h2 className="font-bold text-xl text-gray-800 truncate">
                History: {viewHistory.name}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                {calculateTenantLedgerState(viewHistory).effectiveArrears > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPrintDoc({ type: "demand", tenant: viewHistory })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-50 text-orange-700 hover:bg-orange-100 rounded-lg text-xs font-bold transition-colors"
                  >
                    <Printer size={14} />
                    Demand Notice
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setPrintDoc({ type: "statement", tenant: viewHistory })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-bold transition-colors"
                >
                  <Printer size={14} />
                  Print Statement
                </button>
                <button
                  onClick={() => setViewHistoryId(null)}
                  className="text-gray-400 hover:text-gray-600 p-1"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {viewHistory.paymentHistory && viewHistory.paymentHistory.length > 0 ? (
                viewHistory.paymentHistory.map((h, i) => {
                  const isCharge = h.type === "charge";
                  const isVoided = Boolean(h.voided);
                  const entryAmount = Number(h.amount || 0);
                  const metaLine = [
                    h.paymentMethod,
                    h.reference,
                    h.receiptNo,
                  ]
                    .filter(Boolean)
                    .join(" • ");
                  return (
                    <div
                      key={i}
                      className={`flex justify-between items-center gap-3 p-3 rounded-xl border ${
                        isVoided
                          ? "bg-gray-50 border-gray-200 opacity-60"
                          : isCharge
                          ? "bg-red-50 border-red-100"
                          : "bg-emerald-50 border-emerald-100"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] text-gray-400 font-bold uppercase">
                          {h.date}
                        </p>
                        <p
                          className={`font-bold text-sm ${
                            isVoided
                              ? "line-through text-gray-500"
                              : isCharge
                              ? "text-red-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {isCharge
                            ? h.description || "Rent Charge"
                            : h.description || "Payment Received"}
                        </p>
                        {metaLine && (
                          <p className="text-[10px] text-gray-500 font-medium truncate">
                            {metaLine}
                          </p>
                        )}
                        {h.recordedBy && (
                          <p className="text-[10px] text-gray-400">
                            Recorded by {h.recordedBy}
                          </p>
                        )}
                        {isVoided && (
                          <span className="inline-block mt-0.5 text-[9px] font-bold uppercase px-1.5 py-0.5 bg-gray-200 text-gray-600 rounded">
                            Voided {h.voidedAt ? `• ${h.voidedAt}` : ""}
                            {h.voidedBy ? ` by ${h.voidedBy}` : ""}
                          </span>
                        )}
                        {isCharge && Number(h.surcharge || 0) > 0 && (
                          <p className="text-[10px] text-orange-500 font-bold">
                            incl. {formatUgx(Number(h.surcharge))} surcharge
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <p
                            className={`font-black ${
                              isVoided
                                ? "line-through text-gray-400"
                                : isCharge
                                ? "text-red-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {isCharge ? "+" : "-"}
                            {formatUgx(entryAmount)}
                          </p>
                          <p className="text-[10px] text-gray-400 font-bold uppercase">
                            {formatAltCurrency(entryAmount)}
                          </p>
                        </div>
                        {!isVoided && (
                          <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 overflow-hidden shadow-2xs">
                            {!isCharge && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintDoc({
                                    type: "receipt",
                                    tenant: viewHistory,
                                    entry: h,
                                  })
                                }
                                title="Print Receipt"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50 hover:text-blue-700 transition-colors"
                              >
                                <Printer size={12} />
                                Receipt
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleVoidEntry(viewHistory, i)}
                              title="Void / Reverse Entry"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 transition-colors"
                            >
                              <RotateCcw size={12} />
                              Void
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-center text-gray-400 py-10">No history available</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {paymentModal.show && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-gray-100 overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="p-6 text-center border-b border-gray-50">
              <h2 className="font-bold text-gray-800 text-lg">Record Payment</h2>
              <p className="text-sm text-gray-500">{paymentModal.tenant?.name}</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-blue-50 p-3 rounded-xl text-center">
                <p className="text-[10px] font-bold text-blue-400 uppercase">
                  Total Arrears Due
                </p>
                <p className="font-black text-blue-900">
                  {formatUgx(
                    paymentModal.tenant
                      ? calculateTenantLedgerState(paymentModal.tenant).effectiveArrears
                      : paymentModal.amount
                  )}
                </p>
              </div>
              {paymentModal.tenant &&
                (() => {
                  const previewSettlement = calculatePaymentSettlement(
                    paymentModal.tenant,
                    Math.max(0, Math.round(Number(paymentModal.amount) || 0))
                  );
                  const afterLedger = calculateTenantLedgerState({
                    ...paymentModal.tenant,
                    paidUntil: previewSettlement.newPaidUntil,
                    balance: previewSettlement.newBalance,
                    cumulativeBalance: previewSettlement.newBalance,
                  });
                  return (
                    <div className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap justify-between items-center gap-2">
                      <div>
                        <span className="text-gray-500">New Paid Until: </span>
                        <b className="text-gray-900">
                          {formatDisplayDate(previewSettlement.newPaidUntil)}
                        </b>
                      </div>
                      <div>
                        {afterLedger.effectiveArrears > 0 ? (
                          <span className="font-bold text-red-600">
                            Remaining: {formatUgx(afterLedger.effectiveArrears)}
                          </span>
                        ) : afterLedger.creditBalance > 0 ? (
                          <span className="font-bold text-blue-600">
                            Credit: +{formatUgx(afterLedger.creditBalance)}
                          </span>
                        ) : (
                          <span className="font-bold text-emerald-600">
                            Account Cleared
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <span className="absolute left-3 top-3 text-gray-400 text-xs font-bold uppercase">
                    USD
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full pl-12 p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none font-bold text-sm"
                    placeholder="0.00"
                    value={paymentModal.usdInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      const num = Number(val);
                      setPaymentModal((prev) => ({
                        ...prev,
                        usdInput: val,
                        amount: Number.isFinite(num)
                          ? Math.max(0, Math.round(num * exchangeRate))
                          : 0,
                      }));
                    }}
                  />
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-3 text-gray-400 text-xs font-bold uppercase">
                    UGX
                  </span>
                  <input
                    type="number"
                    min="0"
                    className="w-full pl-12 p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none font-bold text-sm"
                    placeholder="0"
                    value={paymentModal.amount}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      const ugx = Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
                      setPaymentModal((prev) => ({
                        ...prev,
                        amount: ugx,
                        usdInput: (ugx / exchangeRate).toFixed(2),
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentModal.paymentMethod}
                    onChange={(e) =>
                      setPaymentModal((prev) => ({
                        ...prev,
                        paymentMethod: e.target.value,
                      }))
                    }
                    className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none text-xs font-semibold"
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                    Receipt No.
                  </label>
                  <input
                    type="text"
                    value={paymentModal.receiptNo}
                    onChange={(e) =>
                      setPaymentModal((prev) => ({
                        ...prev,
                        receiptNo: e.target.value,
                      }))
                    }
                    className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                    Reference / TxID (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="MoMo ID / Bank Ref / Cheque #"
                    value={paymentModal.reference}
                    onChange={(e) =>
                      setPaymentModal((prev) => ({
                        ...prev,
                        reference: e.target.value,
                      }))
                    }
                    className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Paid by office courier"
                    value={paymentModal.notes}
                    onChange={(e) =>
                      setPaymentModal((prev) => ({
                        ...prev,
                        notes: e.target.value,
                      }))
                    }
                    className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={paymentModal.openReceiptOnSave}
                  onChange={(e) =>
                    setPaymentModal((prev) => ({
                      ...prev,
                      openReceiptOnSave: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-emerald-600"
                />
                Open printable receipt after saving
              </label>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() =>
                    setPaymentModal({
                      show: false,
                      tenant: null,
                      amount: 0,
                      usdInput: "0.00",
                      paymentMethod: "Cash",
                      reference: "",
                      receiptNo: "",
                      notes: "",
                      openReceiptOnSave: true,
                    })
                  }
                  className="flex-1 py-3 bg-gray-100 text-gray-600 rounded-xl font-bold hover:bg-gray-200 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleProcessPayment}
                  className="flex-1 py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 shadow-lg active:scale-95 transition-all"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT/ADD MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden border border-gray-100 max-h-[90vh] overflow-y-auto">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-100 flex justify-between items-center sticky top-0">
              <h2 className="font-bold text-gray-800 text-lg">
                {newTenant.id ? "Edit Tenant" : "New Tenant"}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-gray-600 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-200"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-500 uppercase">
                  Tenant Name
                </label>
                <input
                  type="text"
                  required
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
                  value={newTenant.name}
                  onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input
                  type="text"
                  placeholder="Contact"
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
                  value={newTenant.contact}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, contact: e.target.value })
                  }
                />
                <select
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none text-sm"
                  value={newTenant.propertyId}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, propertyId: e.target.value })
                  }
                >
                  <option value="">Select Unit</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  className="w-full p-3 bg-blue-50 border border-blue-100 text-blue-900 rounded-xl outline-none font-bold text-sm"
                  value={newTenant.rentFrequency}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, rentFrequency: e.target.value })
                  }
                >
                  <option value="Monthly">Monthly</option>
                  <option value="3 Months">Quarterly (3m)</option>
                  <option value="6 Months">Bi-Annual (6m)</option>
                  <option value="Yearly">Yearly</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-500 uppercase ml-1">
                  Total Rent Amount
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <div className="relative">
                    <span className="absolute left-3 top-3.5 text-gray-400 text-xs font-bold">
                      USD
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="w-full pl-12 p-3 bg-blue-50 border border-blue-100 rounded-xl outline-none font-bold text-blue-900"
                      value={rentUsdInput}
                      onChange={(e) => handleRentInputChange(e.target.value, "USD")}
                    />
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-3.5 text-gray-400 text-xs font-bold">
                      UGX
                    </span>
                    <input
                      type="number"
                      min="0"
                      className="w-full pl-12 p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none font-bold"
                      value={newTenant.rentAmount}
                      onChange={(e) => handleRentInputChange(e.target.value, "UGX")}
                    />
                  </div>
                </div>
              </div>

              {!newTenant.id ? (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase ml-1">
                    Opening Payment (Paid So Far)
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="relative">
                      <span className="absolute left-3 top-3.5 text-emerald-400 text-xs font-bold">
                        USD
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-full pl-12 p-3 bg-emerald-50 border border-emerald-100 rounded-xl outline-none font-bold text-emerald-800"
                        value={paidUsdInput}
                        onChange={(e) => handlePaidInputChange(e.target.value, "USD")}
                      />
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-3.5 text-emerald-400 text-xs font-bold">
                        UGX
                      </span>
                      <input
                        type="number"
                        min="0"
                        className="w-full pl-12 p-3 bg-emerald-50 border border-emerald-200 rounded-xl outline-none font-bold text-emerald-800"
                        value={newTenant.lastAmountPaid}
                        onChange={(e) => handlePaidInputChange(e.target.value, "UGX")}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-emerald-50/60 border border-emerald-100 rounded-xl text-xs text-emerald-800">
                  Total Paid in Ledger:{" "}
                  <b>
                    {formatUgx(
                      getTenantTotalPaid({
                        lastAmountPaid: newTenant.lastAmountPaid,
                        paymentHistory: newTenant.paymentHistory,
                      })
                    )}
                  </b>{" "}
                  (use Record Payment to log new payments)
                </div>
              )}

              {newTenant.id ? (
                (() => {
                  const previewLedger = calculateTenantLedgerState({
                    rentAmount: newTenant.rentAmount,
                    rentFrequency: newTenant.rentFrequency,
                    paidUntil: newTenant.paidUntil,
                    balance: newTenant.editBalance,
                    cumulativeBalance: newTenant.editBalance,
                  });
                  const accruedAmount =
                    previewLedger.cyclesElapsed *
                    Math.max(0, Number(newTenant.rentAmount) || 0);
                  const displayedRaw = previewLedger.rawBalance;
                  const displayedInputValue =
                    displayBalanceDraft !== null
                      ? displayBalanceDraft
                      : String(displayedRaw);
                  const baseInputValue =
                    baseBalanceDraft !== null
                      ? baseBalanceDraft
                      : String(newTenant.editBalance);

                  return (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/80 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase text-gray-600">
                            Arrears / Balance Preview
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDisplayBalanceDraft(null);
                                setBaseBalanceDraft(null);
                                setNewTenant((prev) => ({
                                  ...prev,
                                  editBalance: computeStoredBalanceForTarget(
                                    0,
                                    prev.rentAmount,
                                    prev.rentFrequency,
                                    prev.paidUntil
                                  ),
                                }));
                              }}
                              className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 text-[11px] font-semibold text-gray-700 transition-colors"
                            >
                              Clear Displayed (0)
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const todayIso = getTodayISOLocal();
                                setDisplayBalanceDraft(null);
                                setBaseBalanceDraft(null);
                                setNewTenant((prev) => ({
                                  ...prev,
                                  paidUntil: todayIso,
                                  editBalance: 0,
                                }));
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
                            >
                              Settled to Today (0)
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-red-600 uppercase mb-1">
                              Displayed in Table (UGX)
                            </label>
                            <input
                              type="number"
                              className="w-full px-3 py-2 bg-white border border-red-200 rounded-lg outline-none font-bold text-red-700 text-sm focus:border-red-400"
                              value={displayedInputValue}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setDisplayBalanceDraft(raw);
                                setBaseBalanceDraft(null);
                                if (raw.trim() === "" || raw.trim() === "-") return;
                                const parsed = Number(raw);
                                if (!Number.isFinite(parsed)) return;
                                setNewTenant((prev) => ({
                                  ...prev,
                                  editBalance: computeStoredBalanceForTarget(
                                    parsed,
                                    prev.rentAmount,
                                    prev.rentFrequency,
                                    prev.paidUntil
                                  ),
                                }));
                              }}
                              onBlur={() => setDisplayBalanceDraft(null)}
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                              Stored Ledger Base (UGX)
                            </label>
                            <input
                              type="number"
                              className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg outline-none font-bold text-gray-800 text-sm focus:border-blue-400"
                              value={baseInputValue}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setBaseBalanceDraft(raw);
                                setDisplayBalanceDraft(null);
                                if (raw.trim() === "" || raw.trim() === "-") return;
                                const parsed = Number(raw);
                                if (!Number.isFinite(parsed)) return;
                                setNewTenant((prev) => ({
                                  ...prev,
                                  editBalance: Math.round(parsed),
                                }));
                              }}
                              onBlur={() => setBaseBalanceDraft(null)}
                            />
                          </div>
                        </div>

                        <div className="text-[11px] bg-white border border-gray-200 rounded-lg p-2.5 space-y-1 text-gray-600">
                          <div className="flex justify-between">
                            <span>Stored Base Balance</span>
                            <span className="font-semibold text-gray-900">
                              {newTenant.editBalance < 0
                                ? `-${formatUgx(Math.abs(newTenant.editBalance))}`
                                : formatUgx(newTenant.editBalance)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>
                              Auto-Accrued ({previewLedger.cyclesElapsed} cycle
                              {previewLedger.cyclesElapsed === 1 ? "" : "s"} since Paid Until)
                            </span>
                            <span
                              className={`font-semibold ${
                                accruedAmount > 0 ? "text-amber-700" : "text-gray-500"
                              }`}
                            >
                              +{formatUgx(accruedAmount)}
                            </span>
                          </div>
                          <div className="flex justify-between border-t border-gray-100 pt-1 font-bold">
                            <span>Table Will Show</span>
                            <span
                              className={
                                previewLedger.effectiveArrears > 0
                                  ? "text-red-600"
                                  : previewLedger.creditBalance > 0
                                  ? "text-blue-600"
                                  : "text-emerald-600"
                              }
                            >
                              {previewLedger.effectiveArrears > 0
                                ? `ARREARS ${formatUgx(previewLedger.effectiveArrears)}`
                                : previewLedger.creditBalance > 0
                                ? `ADVANCE CREDIT +${formatUgx(previewLedger.creditBalance)}`
                                : "CLEARED (UGX 0)"}
                            </span>
                          </div>
                        </div>

                        {previewLedger.cyclesElapsed > 0 && (
                          <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-medium">
                            Paid Until ({formatDisplayDate(newTenant.paidUntil)}) is{" "}
                            <b>{previewLedger.cyclesElapsed}</b> cycle
                            {previewLedger.cyclesElapsed === 1 ? "" : "s"} overdue, adding{" "}
                            <b>+{formatUgx(accruedAmount)}</b>. If past periods were already
                            paid, update <b>Paid Until</b> below or click{" "}
                            <b>Settled to Today (0)</b>.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const openingDiff = newTenant.rentAmount - newTenant.lastAmountPaid;
                  const isCredit = openingDiff < 0;
                  return (
                    <div
                      className={`p-3 rounded-xl border text-center ${
                        isCredit
                          ? "bg-blue-50 border-blue-100"
                          : "bg-red-50 border-red-100"
                      }`}
                    >
                      <label
                        className={`text-xs font-bold uppercase ${
                          isCredit ? "text-blue-500" : "text-red-400"
                        }`}
                      >
                        {isCredit ? "Opening Advance Credit" : "Opening Balance"}
                      </label>
                      <div
                        className={`text-lg font-black ${
                          isCredit ? "text-blue-700" : "text-red-700"
                        }`}
                      >
                        {formatUgx(Math.abs(openingDiff))}
                      </div>
                      <p
                        className={`text-[10px] font-bold uppercase ${
                          isCredit ? "text-blue-500" : "text-red-500"
                        }`}
                      >
                        {formatAltCurrency(Math.abs(openingDiff))}
                      </p>
                    </div>
                  );
                })()
              )}

              <div>
                <label className="text-xs font-bold text-gray-500 uppercase ml-1">
                  Paid Until
                </label>
                <input
                  type="date"
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none"
                  value={newTenant.paidUntil}
                  onChange={(e) =>
                    setNewTenant({ ...newTenant, paidUntil: e.target.value })
                  }
                />
              </div>

              <button
                onClick={saveTenant}
                className="w-full py-3 bg-blue-900 text-white rounded-xl font-bold hover:bg-blue-800 transition-all shadow-md active:scale-95"
              >
                Save Tenant Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

    <ReminderModal
      tenant={reminderTenant}
      propertyName={
        reminderTenant
          ? properties.find((p) => p.id === reminderTenant.propertyId)?.name || "No Unit"
          : ""
      }
      onClose={() => setReminderTenant(null)}
      onPrintDemandNotice={(t) => setPrintDoc({ type: "demand", tenant: t })}
    />

    <PrintableTenantDocument
      docRequest={printDoc}
      propertyName={
        printDoc
          ? properties.find((p) => p.id === printDoc.tenant.propertyId)?.name || "No Unit"
          : ""
      }
      onClose={() => setPrintDoc(null)}
    />
    </>
  );
};

export default Tenants;
