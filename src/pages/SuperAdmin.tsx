import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  Banknote,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { addDoc, collection, doc, getDoc, getDocs, setDoc } from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { db } from "../firebase";
import RowActionsMenu from "../components/RowActionsMenu";
import {
  FOUNDING_ORG_ID,
  buildWelcomeHandoverText,
  computeExpiryDateForPlan,
  evaluateOrgSubscription,
  slugifyOrgName,
  type OrganizationRecord,
  type SubscriptionPlan,
  type SubscriptionStatus,
  type TenantHandoverCard,
} from "../utils/tenant";
import { updateOrganizationFields } from "../utils/tenantDb";
import {
  computeStackedExpiryIso,
  DEFAULT_SUBSCRIPTION_PLANS,
  formatBillingMoney,
  formatPaymentMethod,
  type PaymentProvider,
  type SubscriptionPaymentRecord,
  type SubscriptionPlanRecord,
} from "../utils/billing";

type SuperAdminTab = "workspaces" | "ledger" | "plans";

const SuperAdmin: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, registerNewUser } = useAuth();
  const { organizations, activeOrg, switchActiveOrg } = useData();
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [handoverCard, setHandoverCard] = useState<TenantHandoverCard | null>(null);
  const [copiedHandover, setCopiedHandover] = useState(false);
  const [showTempPassword, setShowTempPassword] = useState(false);

  const [newOrgForm, setNewOrgForm] = useState({
    companyName: "",
    managementCompany: "",
    ownerName: "",
    ownerEmail: "",
    tempPassword: "",
    contactPhone: "",
    plan: "monthly" as SubscriptionPlan,
    gracePeriodDays: 3,
    currency: "UGX" as "UGX" | "USD",
  });

  const [editOrg, setEditOrg] = useState<OrganizationRecord | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    plan: "monthly" as SubscriptionPlan,
    status: "active" as SubscriptionStatus,
    expiresDate: "",
    gracePeriodDays: 3,
    monthlyFeeOverride: "",
    isActive: true,
    notes: "",
  });

  const [activeTab, setActiveTab] = useState<SuperAdminTab>("workspaces");
  const [payments, setPayments] = useState<SubscriptionPaymentRecord[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [savingPlans, setSavingPlans] = useState(false);

  const [cashOrg, setCashOrg] = useState<OrganizationRecord | null>(null);
  const [cashForm, setCashForm] = useState({
    provider: "cash" as PaymentProvider,
    amount: "150000",
    currency: "UGX" as "UGX" | "USD",
    durationDays: 30,
    note: "",
  });
  const [savingCash, setSavingCash] = useState(false);

  const isSuperAdmin = currentUser?.role === "super_admin";

  useEffect(() => {
    if (!isSuperAdmin || !currentUser) return;
    const bootstrapRef = doc(db, "platform", "bootstrap");
    getDoc(bootstrapRef)
      .then((snap) => {
        if (!snap.exists()) {
          return setDoc(bootstrapRef, {
            superAdminClaimed: true,
            claimedByUid: currentUser.uid,
            claimedByEmail: currentUser.email,
            claimedAt: new Date().toISOString(),
          });
        }
        return undefined;
      })
      .catch(() => undefined);
  }, [isSuperAdmin, currentUser]);

  const loadBillingAdminData = async () => {
    if (!isSuperAdmin) return;
    setLoadingPayments(true);
    try {
      const [paySnap, planSnap] = await Promise.all([
        getDocs(collection(db, "subscriptionPayments")),
        getDocs(collection(db, "subscriptionPlans")),
      ]);
      const loadedPayments = paySnap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubscriptionPaymentRecord, "id">),
        }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setPayments(loadedPayments);

      if (!planSnap.empty) {
        const loadedPlans = planSnap.docs
          .map((d) => ({
            code: d.id,
            ...(d.data() as Omit<SubscriptionPlanRecord, "code">),
          }))
          .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
        setPlans(loadedPlans);
      }
    } catch (err) {
      console.error("[SuperAdmin] Failed to load billing data:", err);
    } finally {
      setLoadingPayments(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      loadBillingAdminData();
    }
  }, [isSuperAdmin]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let graceOrTrial = 0;
    let lockedCount = 0;
    for (const org of organizations) {
      const sub = evaluateOrgSubscription(org);
      if (sub.isLocked) lockedCount += 1;
      else if (sub.inGracePeriod || org.subscriptionStatus === "trial") graceOrTrial += 1;
      else activeCount += 1;
    }
    return { total: organizations.length, activeCount, graceOrTrial, lockedCount };
  }, [organizations]);

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.managementCompany || "").toLowerCase().includes(q) ||
        o.slug.toLowerCase().includes(q) ||
        (o.ownerEmail || "").toLowerCase().includes(q)
    );
  }, [organizations, search]);

  if (!isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-gray-400">
        <AlertTriangle size={40} className="mb-3 text-orange-400" />
        <p className="font-bold text-lg text-gray-700">Platform Super Admin Only</p>
        <p className="text-sm text-center max-w-md mt-1">
          Only the platform administrator can onboard and manage client organizations.
        </p>
      </div>
    );
  }

  const handleCreateOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newOrgForm.companyName.trim();
    const cleanEmail = newOrgForm.ownerEmail.trim().toLowerCase();
    if (!cleanName || !cleanEmail) {
      alert("Company name and admin email are required.");
      return;
    }
    if (newOrgForm.tempPassword.length < 6) {
      alert("Temporary password must be at least 6 characters.");
      return;
    }

    const baseSlug = slugifyOrgName(cleanName);
    const exists = organizations.some((o) => o.id === baseSlug);
    const orgId = exists
      ? `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`
      : baseSlug;

    const nowIso = new Date().toISOString();
    const expiresAt = computeExpiryDateForPlan(newOrgForm.plan);
    const newOrg: Omit<OrganizationRecord, "id"> = {
      name: cleanName,
      managementCompany: newOrgForm.managementCompany.trim() || cleanName,
      slug: orgId,
      ownerEmail: cleanEmail,
      contactPhone: newOrgForm.contactPhone.trim(),
      brandingMode: "custom",
      useRootCollections: false,
      addressLines: [],
      contactLine: newOrgForm.contactPhone.trim()
        ? `Tel: ${newOrgForm.contactPhone.trim()}`
        : "",
      emailLine: `Email: ${cleanEmail}`,
      primaryColor: "#132333",
      currency: newOrgForm.currency,
      subscriptionStatus: newOrgForm.plan === "trial" ? "trial" : "active",
      subscriptionPlan: newOrgForm.plan,
      subscriptionExpiresAt: expiresAt,
      gracePeriodDays: Math.max(0, Number(newOrgForm.gracePeriodDays) || 0),
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setIsCreating(true);
    try {
      await setDoc(doc(db, "organizations", orgId), newOrg);
      await registerNewUser(
        cleanEmail,
        newOrgForm.tempPassword,
        newOrgForm.ownerName.trim() || `${cleanName} Admin`,
        "admin",
        orgId
      );

      setHandoverCard({
        orgId,
        companyName: cleanName,
        slug: orgId,
        ownerEmail: cleanEmail,
        tempPassword: newOrgForm.tempPassword,
        plan: newOrgForm.plan,
        expiresAt,
        appUrl: window.location.origin,
        createdAt: nowIso,
      });
      setCopiedHandover(false);
      setShowCreateModal(false);
      setNewOrgForm({
        companyName: "",
        managementCompany: "",
        ownerName: "",
        ownerEmail: "",
        tempPassword: "",
        contactPhone: "",
        plan: "monthly",
        gracePeriodDays: 3,
        currency: "UGX",
      });
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || "Unknown error";
      alert(`Could not create organization: ${msg}`);
    } finally {
      setIsCreating(false);
    }
  };

  const openManageModal = (org: OrganizationRecord) => {
    setEditOrg(org);
    setEditForm({
      name: org.name,
      plan: org.subscriptionPlan,
      status: org.subscriptionStatus,
      expiresDate: (org.subscriptionExpiresAt || "").slice(0, 10),
      gracePeriodDays: org.gracePeriodDays ?? 3,
      monthlyFeeOverride:
        typeof org.monthlyFeeOverride === "number" && org.monthlyFeeOverride > 0
          ? String(org.monthlyFeeOverride)
          : "",
      isActive: org.isActive,
      notes: org.notes || "",
    });
  };

  const handleSaveOrgChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrg) return;
    const expiresIso = editForm.expiresDate
      ? new Date(`${editForm.expiresDate}T23:59:59.000Z`).toISOString()
      : editOrg.subscriptionExpiresAt;
    const parsedOverride = Number(editForm.monthlyFeeOverride);

    try {
      await updateOrganizationFields(db, editOrg.id, {
        name: editForm.name.trim() || editOrg.name,
        subscriptionPlan: editForm.plan,
        subscriptionStatus: editForm.status,
        subscriptionExpiresAt: expiresIso,
        gracePeriodDays: Math.max(0, Number(editForm.gracePeriodDays) || 0),
        monthlyFeeOverride:
          Number.isFinite(parsedOverride) && parsedOverride > 0 ? parsedOverride : null,
        isActive: editForm.isActive,
        notes: editForm.notes.trim(),
      });
      setEditOrg(null);
    } catch (err) {
      alert("Failed to update organization: " + err);
    }
  };

  const openCashModal = (org: OrganizationRecord) => {
    const defaultPlan = plans.find((p) => p.code === "monthly") || DEFAULT_SUBSCRIPTION_PLANS[0];
    const defaultAmount =
      typeof org.monthlyFeeOverride === "number" && org.monthlyFeeOverride > 0
        ? org.monthlyFeeOverride
        : defaultPlan.amount;
    setCashOrg(org);
    setCashForm({
      provider: "cash",
      amount: String(defaultAmount),
      currency: org.currency || "UGX",
      durationDays: defaultPlan.durationDays,
      note: "",
    });
  };

  const handleRecordCashRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashOrg || !currentUser) return;
    setSavingCash(true);
    try {
      const nowIso = new Date().toISOString();
      const durationDays = Math.max(1, Math.round(Number(cashForm.durationDays) || 30));
      const amount = Math.max(0, Number(cashForm.amount) || 0);
      const prefix =
        cashForm.provider === "bank_transfer"
          ? "BANK"
          : cashForm.provider === "manual"
            ? "MAN"
            : "CASH";
      const merchantTx = `${prefix}-${Date.now().toString().slice(-6)}`;
      const nextExpiry = computeStackedExpiryIso(cashOrg.subscriptionExpiresAt, durationDays);
      const mappedPlan: SubscriptionPlan =
        durationDays >= 360 ? "annual" : durationDays >= 85 ? "quarterly" : "monthly";

      await addDoc(collection(db, "subscriptionPayments"), {
        orgId: cashOrg.id,
        orgName: cashOrg.name,
        initiatedByUid: currentUser.uid,
        initiatedByName: currentUser.username,
        initiatedByEmail: currentUser.email,
        planCode: mappedPlan,
        planName: `${durationDays}-Day Offline Renewal`,
        durationDays,
        amount,
        currency: cashForm.currency,
        provider: cashForm.provider,
        payerMobile: null,
        merchantTx,
        providerTid: null,
        status: "completed",
        statusMessage: cashForm.note.trim() || `Recorded by ${currentUser.username} (${cashForm.provider})`,
        appliedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      await updateOrganizationFields(db, cashOrg.id, {
        subscriptionPlan: mappedPlan,
        subscriptionStatus: "active",
        isActive: true,
        subscriptionExpiresAt: nextExpiry,
        subscriptionLastRenewedAt: nowIso,
        notes: cashForm.note.trim() || cashOrg.notes || "",
      });

      setCashOrg(null);
      await loadBillingAdminData();
    } catch (err) {
      alert("Failed to record cash renewal: " + err);
    } finally {
      setSavingCash(false);
    }
  };

  const handleSavePlans = async () => {
    setSavingPlans(true);
    try {
      const nowIso = new Date().toISOString();
      await Promise.all(
        plans.map((p, idx) =>
          setDoc(doc(db, "subscriptionPlans", p.code), {
            code: p.code,
            name: p.name.trim() || p.code,
            mappedPlan: p.mappedPlan,
            durationDays: Math.max(1, Math.round(Number(p.durationDays) || 30)),
            amount: Math.max(0, Number(p.amount) || 0),
            currency: p.currency,
            isActive: p.isActive,
            sortOrder: idx + 1,
            updatedAt: nowIso,
          })
        )
      );
      await loadBillingAdminData();
    } catch (err) {
      alert("Failed to save subscription plans: " + err);
    } finally {
      setSavingPlans(false);
    }
  };

  const quickExtend = async (org: OrganizationRecord, plan: SubscriptionPlan) => {
    const baseMs = Math.max(
      Date.now(),
      Date.parse(org.subscriptionExpiresAt || "") || Date.now()
    );
    const nextExpiry = computeExpiryDateForPlan(plan, undefined, new Date(baseMs));
    await updateOrganizationFields(db, org.id, {
      subscriptionPlan: plan,
      subscriptionStatus: "active",
      isActive: true,
      subscriptionExpiresAt: nextExpiry,
    });
  };

  const toggleOrgActive = async (org: OrganizationRecord) => {
    const nextActive = !org.isActive;
    await updateOrganizationFields(db, org.id, {
      isActive: nextActive,
      subscriptionStatus: nextActive ? "active" : "suspended",
    });
  };

  const handleSwitchWorkspace = (orgId: string) => {
    switchActiveOrg(orgId);
    navigate("/");
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 pb-6 text-left">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3.5 bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
              Platform Administration
            </h1>
            <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-md text-[10px] font-bold uppercase tracking-wider">
              Multi-Tenant SaaS
            </span>
          </div>
          <p className="text-gray-500 text-xs mt-0.5">
            Active preview: <b>{activeOrg.name}</b> ({activeOrg.id})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={16}
            />
            <input
              type="text"
              placeholder="Search firms, slugs, emails..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="bg-[#132333] hover:bg-[#1d344c] text-white px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Plus size={16} />
            Onboard Firm
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-gray-200 shadow-sm w-fit">
        {(
          [
            { id: "workspaces", label: "Workspaces", icon: Building2 },
            { id: "ledger", label: "Payments Ledger", icon: CreditCard },
            { id: "plans", label: "Plans & Pricing", icon: Banknote },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? "bg-[#132333] text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "workspaces" && (
        <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-400">Organizations</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{metrics.total}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-emerald-600">Active</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">
            {metrics.activeCount}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-amber-600">Trial / Grace</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">
            {metrics.graceOrTrial}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-red-600">
            Paused / Expired
          </p>
          <p className="text-2xl font-bold text-red-700 mt-1">{metrics.lockedCount}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="md:hidden divide-y divide-gray-100">
          {filteredOrgs.map((org) => {
            const sub = evaluateOrgSubscription(org);
            const isSelected = activeOrg.id === org.id;
            const isFounding = org.id === FOUNDING_ORG_ID;
            const expiryLabel =
              org.subscriptionPlan === "lifetime"
                ? "Never"
                : new Date(org.subscriptionExpiresAt).toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  });

            return (
              <div key={org.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                      {org.logoDataUrl ? (
                        <img
                          src={org.logoDataUrl}
                          alt=""
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Building2 size={16} className="text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 text-sm truncate">{org.name}</p>
                      <p className="text-[11px] text-gray-500 truncate">{org.id}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                      sub.isLocked
                        ? "bg-red-50 text-red-700 border-red-200"
                        : sub.inGracePeriod
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : org.subscriptionStatus === "trial"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {sub.isLocked
                      ? org.isActive
                        ? "Expired"
                        : "Suspended"
                      : sub.inGracePeriod
                      ? `Grace (${sub.graceDaysRemaining}d)`
                      : org.subscriptionStatus}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs bg-gray-50 rounded-xl px-3 py-2">
                  <span className="uppercase font-bold text-gray-700">{org.subscriptionPlan}</span>
                  <span className="text-gray-500">Expires: <b className="text-gray-900">{expiryLabel}</b></span>
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchWorkspace(org.id)}
                    disabled={isSelected}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                      isSelected
                        ? "bg-gray-100 text-gray-400 cursor-default"
                        : "bg-blue-900 hover:bg-blue-800 text-white"
                    }`}
                  >
                    <ArrowRightLeft size={12} />
                    {isSelected ? "Active" : "Switch"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openManageModal(org)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 text-xs font-semibold"
                  >
                    <Settings2 size={12} />
                    Manage
                  </button>
                  <RowActionsMenu
                    ariaLabel={`More controls for ${org.name}`}
                    items={[
                      {
                        label: "Record Cash / Offline Renewal",
                        icon: <Banknote size={14} />,
                        onClick: () => openCashModal(org),
                      },
                      {
                        label: "Extend +30 Days",
                        icon: <ShieldCheck size={14} />,
                        onClick: () => quickExtend(org, "monthly"),
                      },
                      {
                        label: "Extend +1 Year",
                        icon: <ShieldCheck size={14} />,
                        onClick: () => quickExtend(org, "annual"),
                      },
                      {
                        label: org.isActive ? "Suspend Access" : "Reactivate Access",
                        icon: org.isActive ? (
                          <PauseCircle size={14} />
                        ) : (
                          <PlayCircle size={14} />
                        ),
                        onClick: () => toggleOrgActive(org),
                        danger: org.isActive,
                        dividerBefore: true,
                        disabled: isFounding,
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-xs font-bold text-gray-500 uppercase tracking-wider">
                <th className="px-4 py-2.5">Organization</th>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5">Subscription Status</th>
                <th className="px-4 py-2.5">Expiry</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {filteredOrgs.map((org) => {
                const sub = evaluateOrgSubscription(org);
                const isSelected = activeOrg.id === org.id;
                const isFounding = org.id === FOUNDING_ORG_ID;
                const expiryLabel =
                  org.subscriptionPlan === "lifetime"
                    ? "Never"
                    : new Date(org.subscriptionExpiresAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      });

                return (
                  <tr key={org.id} className="hover:bg-gray-50/70 transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                          {org.logoDataUrl ? (
                            <img
                              src={org.logoDataUrl}
                              alt=""
                              className="w-full h-full object-contain p-1"
                            />
                          ) : (
                            <Building2 size={16} className="text-slate-600" />
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-gray-900 flex items-center gap-2">
                            {org.name}
                            {isFounding && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold uppercase">
                                Founding
                              </span>
                            )}
                            {isSelected && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold uppercase">
                                Viewing
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500">
                            {org.id}
                            {org.ownerEmail ? ` • ${org.ownerEmail}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="uppercase text-xs font-bold text-gray-700">
                        {org.subscriptionPlan}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          sub.isLocked
                            ? "bg-red-50 text-red-700 border-red-200"
                            : sub.inGracePeriod
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : org.subscriptionStatus === "trial"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {sub.isLocked
                          ? org.isActive
                            ? "Expired"
                            : "Suspended"
                          : sub.inGracePeriod
                          ? `Grace (${sub.graceDaysRemaining}d)`
                          : org.subscriptionStatus}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium text-gray-600">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={12} className="text-gray-400" />
                        {expiryLabel}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSwitchWorkspace(org.id)}
                          disabled={isSelected}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            isSelected
                              ? "bg-gray-100 text-gray-400 cursor-default"
                              : "bg-blue-900 hover:bg-blue-800 text-white"
                          }`}
                        >
                          <ArrowRightLeft size={12} />
                          {isSelected ? "Active" : "Switch"}
                        </button>

                        <button
                          type="button"
                          onClick={() => openManageModal(org)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold"
                        >
                          <Settings2 size={12} />
                          Manage
                        </button>

                        <RowActionsMenu
                          ariaLabel={`More controls for ${org.name}`}
                          items={[
                            {
                              label: "Record Cash / Offline Renewal",
                              icon: <Banknote size={14} />,
                              onClick: () => openCashModal(org),
                            },
                            {
                              label: "Extend +30 Days",
                              icon: <ShieldCheck size={14} />,
                              onClick: () => quickExtend(org, "monthly"),
                            },
                            {
                              label: "Extend +1 Year",
                              icon: <ShieldCheck size={14} />,
                              onClick: () => quickExtend(org, "annual"),
                            },
                            {
                              label: org.isActive ? "Suspend Access" : "Reactivate Access",
                              icon: org.isActive ? (
                                <PauseCircle size={14} />
                              ) : (
                                <PlayCircle size={14} />
                              ),
                              onClick: () => toggleOrgActive(org),
                              danger: org.isActive,
                              dividerBefore: true,
                              disabled: isFounding,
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
        </>
      )}

      {activeTab === "ledger" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase text-gray-400">
                Collected Revenue (UGX)
              </p>
              <p className="text-xl font-extrabold text-emerald-700 mt-1">
                {formatBillingMoney(
                  payments
                    .filter((p) => p.status === "completed" && p.currency === "UGX")
                    .reduce((sum, p) => sum + Number(p.amount || 0), 0),
                  "UGX"
                )}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase text-gray-400">
                Collected Revenue (USD)
              </p>
              <p className="text-xl font-extrabold text-blue-700 mt-1">
                {formatBillingMoney(
                  payments
                    .filter((p) => p.status === "completed" && p.currency === "USD")
                    .reduce((sum, p) => sum + Number(p.amount || 0), 0),
                  "USD"
                )}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase text-gray-400">Transactions</p>
                <p className="text-xl font-extrabold text-gray-900 mt-1">{payments.length}</p>
              </div>
              <button
                type="button"
                onClick={loadBillingAdminData}
                className="px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5"
              >
                <RefreshCw size={13} className={loadingPayments ? "animate-spin" : ""} />
                Refresh
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="md:hidden divide-y divide-gray-100">
              {payments.length === 0 ? (
                <p className="px-4 py-8 text-center text-gray-500 text-xs">
                  No subscription payments recorded yet.
                </p>
              ) : (
                payments.map((pay) => (
                  <div key={pay.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900 truncate">
                          {pay.orgName || pay.orgId}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {pay.planName || pay.planCode} ({pay.durationDays}d) •{" "}
                          {formatPaymentMethod(pay.provider)}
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
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono text-[10px] text-gray-400">
                        {pay.merchantTx}
                      </span>
                      <span className="font-bold text-gray-900">
                        {formatBillingMoney(pay.amount, pay.currency)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100 text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Organization</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5">Plan / Days</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                        No subscription payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                          {new Date(pay.createdAt).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-900">
                          {pay.orgName || pay.orgId}
                        </td>
                        <td className="px-4 py-3 font-mono text-gray-800">
                          <div>{pay.merchantTx}</div>
                          {pay.providerTid && (
                            <div className="text-[10px] text-gray-400">TID: {pay.providerTid}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-700">
                          {formatPaymentMethod(pay.provider)}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {pay.planName || pay.planCode} ({pay.durationDays}d)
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "plans" && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-gray-900">Subscription Plans &amp; Pricing</h2>
              <p className="text-xs text-gray-500">
                Configure standard checkout prices shown in the Mobile Money renewal modal.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSavePlans}
              disabled={savingPlans}
              className="px-4 py-2 rounded-xl bg-[#132333] hover:bg-[#1d344c] disabled:opacity-60 text-white text-xs font-bold"
            >
              {savingPlans ? "Saving Plans..." : "Save Plans to Firestore"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((plan, idx) => (
              <div
                key={plan.code}
                className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    {plan.code}
                  </span>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                    <input
                      type="checkbox"
                      checked={plan.isActive}
                      onChange={(e) => {
                        const next = [...plans];
                        next[idx] = { ...plan, isActive: e.target.checked };
                        setPlans(next);
                      }}
                    />
                    Active
                  </label>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-500">Display Name</label>
                  <input
                    value={plan.name}
                    onChange={(e) => {
                      const next = [...plans];
                      next[idx] = { ...plan, name: e.target.value };
                      setPlans(next);
                    }}
                    className="w-full mt-1 px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-500">Days</label>
                    <input
                      type="number"
                      min="1"
                      value={plan.durationDays}
                      onChange={(e) => {
                        const next = [...plans];
                        next[idx] = { ...plan, durationDays: Number(e.target.value) };
                        setPlans(next);
                      }}
                      className="w-full mt-1 px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-500">Currency</label>
                    <select
                      value={plan.currency}
                      onChange={(e) => {
                        const next = [...plans];
                        next[idx] = { ...plan, currency: e.target.value as "UGX" | "USD" };
                        setPlans(next);
                      }}
                      className="w-full mt-1 px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                    >
                      <option value="UGX">UGX</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-500">Amount</label>
                  <input
                    type="number"
                    min="0"
                    value={plan.amount}
                    onChange={(e) => {
                      const next = [...plans];
                      next[idx] = { ...plan, amount: Number(e.target.value) };
                      setPlans(next);
                    }}
                    className="w-full mt-1 px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-bold bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ONBOARD NEW ORGANIZATION MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <h2 className="font-bold text-gray-900 text-base">
                Onboard Client Organization
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateOrganization} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Organization Name *
                  </label>
                  <input
                    required
                    value={newOrgForm.companyName}
                    onChange={(e) =>
                      setNewOrgForm({ ...newOrgForm, companyName: e.target.value })
                    }
                    placeholder="e.g. Horizon Estates Ltd"
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Receipt / Document Brand Name
                  </label>
                  <input
                    value={newOrgForm.managementCompany}
                    onChange={(e) =>
                      setNewOrgForm({
                        ...newOrgForm,
                        managementCompany: e.target.value,
                      })
                    }
                    placeholder="Optional trading name"
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Admin Full Name *
                  </label>
                  <input
                    required
                    value={newOrgForm.ownerName}
                    onChange={(e) =>
                      setNewOrgForm({ ...newOrgForm, ownerName: e.target.value })
                    }
                    placeholder="e.g. Sarah Namukasa"
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Admin Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newOrgForm.ownerEmail}
                    onChange={(e) =>
                      setNewOrgForm({ ...newOrgForm, ownerEmail: e.target.value })
                    }
                    placeholder="admin@horizon.co.ug"
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Temporary Password *
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showTempPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={newOrgForm.tempPassword}
                      onChange={(e) =>
                        setNewOrgForm({ ...newOrgForm, tempPassword: e.target.value })
                      }
                      placeholder="Min 6 characters"
                      className="w-full px-3 py-2 pr-10 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword((prev) => !prev)}
                      aria-label={showTempPassword ? "Hide password" : "Show password"}
                      title={showTempPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                    >
                      {showTempPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Contact Phone
                  </label>
                  <input
                    value={newOrgForm.contactPhone}
                    onChange={(e) =>
                      setNewOrgForm({ ...newOrgForm, contactPhone: e.target.value })
                    }
                    placeholder="e.g. 0772 123 456"
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Plan
                  </label>
                  <select
                    value={newOrgForm.plan}
                    onChange={(e) =>
                      setNewOrgForm({
                        ...newOrgForm,
                        plan: e.target.value as SubscriptionPlan,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="trial">Trial (14d)</option>
                    <option value="monthly">Monthly (30d)</option>
                    <option value="quarterly">Quarterly (90d)</option>
                    <option value="annual">Annual (365d)</option>
                    <option value="lifetime">Lifetime</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Grace Days
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newOrgForm.gracePeriodDays}
                    onChange={(e) =>
                      setNewOrgForm({
                        ...newOrgForm,
                        gracePeriodDays: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Currency
                  </label>
                  <select
                    value={newOrgForm.currency}
                    onChange={(e) =>
                      setNewOrgForm({
                        ...newOrgForm,
                        currency: e.target.value as "UGX" | "USD",
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="UGX">UGX</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 bg-[#132333] hover:bg-[#1d344c] text-white rounded-lg text-sm font-semibold disabled:opacity-60"
                >
                  {isCreating ? "Provisioning..." : "Create Organization"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HANDOVER CREDENTIALS MODAL */}
      {handoverCard && (
        <div className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                <CheckCircle2 size={20} />
                Workspace Provisioned
              </div>
              <button
                type="button"
                onClick={() => setHandoverCard(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <pre className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs whitespace-pre-wrap font-sans text-gray-700">
              {buildWelcomeHandoverText(handoverCard)}
            </pre>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    buildWelcomeHandoverText(handoverCard)
                  );
                  setCopiedHandover(true);
                }}
                className="flex-1 py-2 px-3 bg-[#132333] text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {copiedHandover ? <Check size={14} /> : <Copy size={14} />}
                {copiedHandover ? "Copied" : "Copy Credentials"}
              </button>
              <a
                href={`mailto:${handoverCard.ownerEmail}?subject=${encodeURIComponent(
                  `Your Property Manager Portal — ${handoverCard.companyName}`
                )}&body=${encodeURIComponent(buildWelcomeHandoverText(handoverCard))}`}
                className="flex-1 py-2 px-3 border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Mail size={14} />
                Email Admin
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MANAGE / SUBSCRIPTION EDIT MODAL */}
      {editOrg && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <h2 className="font-bold text-gray-900 text-base">
                Manage Subscription: {editOrg.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditOrg(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveOrgChanges} className="p-5 space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase">
                  Organization Name
                </label>
                <input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Plan
                  </label>
                  <select
                    value={editForm.plan}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        plan: e.target.value as SubscriptionPlan,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="trial">Trial</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                    <option value="lifetime">Lifetime</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Status
                  </label>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        status: e.target.value as SubscriptionStatus,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="past_due">Past Due</option>
                    <option value="suspended">Suspended</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={editForm.expiresDate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, expiresDate: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">
                    Grace Days
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editForm.gracePeriodDays}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        gracePeriodDays: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase">
                  Custom Monthly Fee Override (Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  value={editForm.monthlyFeeOverride}
                  onChange={(e) =>
                    setEditForm({ ...editForm, monthlyFeeOverride: e.target.value })
                  }
                  placeholder="Leave blank to use standard plan pricing"
                  className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 pt-1">
                <input
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(e) =>
                    setEditForm({ ...editForm, isActive: e.target.checked })
                  }
                />
                Workspace Active (unchecking immediately locks client access)
              </label>

              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase">
                  Suspension / Admin Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  placeholder="Optional message shown on lock screen..."
                  className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOrg(null)}
                  className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#132333] hover:bg-[#1d344c] text-white rounded-lg text-sm font-semibold"
                >
                  Save Subscription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECORD CASH / OFFLINE RENEWAL MODAL */}
      {cashOrg && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <h2 className="font-bold text-gray-900 text-base">
                Record Cash / Offline Renewal
              </h2>
              <button
                type="button"
                onClick={() => setCashOrg(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRecordCashRenewal} className="p-5 space-y-3">
              <p className="text-xs text-gray-600">
                Workspace: <b className="text-gray-900">{cashOrg.name}</b>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">Method</label>
                  <select
                    value={cashForm.provider}
                    onChange={(e) =>
                      setCashForm({ ...cashForm, provider: e.target.value as PaymentProvider })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="manual">Manual Grace</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">Duration (Days)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={cashForm.durationDays}
                    onChange={(e) =>
                      setCashForm({ ...cashForm, durationDays: Number(e.target.value) })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">Amount Collected</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={cashForm.amount}
                    onChange={(e) => setCashForm({ ...cashForm, amount: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">Currency</label>
                  <select
                    value={cashForm.currency}
                    onChange={(e) =>
                      setCashForm({ ...cashForm, currency: e.target.value as "UGX" | "USD" })
                    }
                    className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                  >
                    <option value="UGX">UGX</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-500 uppercase">
                  Receipt / Reference Note
                </label>
                <input
                  value={cashForm.note}
                  onChange={(e) => setCashForm({ ...cashForm, note: e.target.value })}
                  placeholder="e.g. Cash paid at office / Bank slip #123"
                  className="w-full mt-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCashOrg(null)}
                  className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCash}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold"
                >
                  {savingCash ? "Recording..." : "Record & Renew"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdmin;
