import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  onSnapshotsInSync,
  orderBy,
  query,
} from "firebase/firestore";
import { auth, db } from "../firebase";
import { useAuth } from "./AuthContext";
import type { PaymentHistoryEntry, TenantLedgerRecord } from "../utils/ledger";
import {
  DEFAULT_FOUNDING_ORG,
  FOUNDING_ORG_ID,
  evaluateOrgSubscription,
  type OrganizationRecord,
  type SubscriptionEvaluation,
} from "../utils/tenant";
import { getOrgCollectionRef, hydrateOrganizationRecord } from "../utils/tenantDb";

export interface PropertyRecord {
  id: string;
  name: string;
  location: string;
  price: number;
  description: string;
}

export interface TenantRecord extends TenantLedgerRecord {
  id: string;
  name: string;
  contact?: string;
  propertyId: string;
  rentAmount: number;
  rentFrequency: string;
  paidUntil: string;
  balance: number;
  cumulativeBalance?: number;
  lastAmountPaid: number;
  paymentHistory?: PaymentHistoryEntry[];
}

export interface RepairRecord {
  id: string;
  propertyId: string;
  issue: string;
  description: string;
  cost: number;
  status: "Pending" | "In Progress" | "Completed";
  date: string;
}

export interface VacatedTenantRecord {
  id: string;
  name: string;
  contact?: string;
  propertyId: string;
  rent: number;
  rentFrequency?: string;
  amountPaid: number;
  totalPaid?: number;
  lastAmountPaid?: number;
  balance: number;
  cumulativeBalance?: number;
  nextPaymentDate?: string;
  expiryDate: string;
  vacatedDate: string;
  reason: string;
  paymentHistory?: PaymentHistoryEntry[];
}

interface DataContextType {
  properties: PropertyRecord[];
  tenants: TenantRecord[];
  repairs: RepairRecord[];
  vacatedTenants: VacatedTenantRecord[];
  activeOrg: OrganizationRecord;
  organizations: OrganizationRecord[];
  subscriptionInfo: SubscriptionEvaluation;
  isOrgLocked: boolean;
  switchActiveOrg: (orgId: string) => void;
  refreshOrganization: () => Promise<void>;
  loadingData: boolean;
  isSynced: boolean;
  lastSynced: Date | null;
}

const DataContext = createContext<DataContextType | undefined>(undefined);
const SUPER_ADMIN_ORG_KEY = "property_app_super_admin_org";

const safeUnsubscribe = (fn: (() => void) | undefined, label: string) => {
  if (!fn) return;
  try {
    fn();
  } catch (err) {
    console.warn(`Failed to unsubscribe ${label}:`, err);
  }
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(() =>
    sessionStorage.getItem(SUPER_ADMIN_ORG_KEY)
  );
  const [activeOrg, setActiveOrg] = useState<OrganizationRecord>(DEFAULT_FOUNDING_ORG);
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([
    DEFAULT_FOUNDING_ORG,
  ]);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [repairs, setRepairs] = useState<RepairRecord[]>([]);
  const [vacatedTenants, setVacatedTenants] = useState<VacatedTenantRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [isSynced, setIsSynced] = useState(true);
  const [lastSynced, setLastSynced] = useState<Date | null>(() => new Date());

  const isAuthenticated = Boolean(currentUser && auth.currentUser);
  const isSuperAdmin = currentUser?.role === "super_admin";
  const effectiveOrgId =
    isSuperAdmin && selectedOrgId
      ? selectedOrgId
      : currentUser?.orgId || FOUNDING_ORG_ID;

  useEffect(() => {
    if (!currentUser) {
      sessionStorage.removeItem(SUPER_ADMIN_ORG_KEY);
      setSelectedOrgId(null);
      setActiveOrg(DEFAULT_FOUNDING_ORG);
      setOrganizations([DEFAULT_FOUNDING_ORG]);
    }
  }, [currentUser]);

  const switchActiveOrg = useCallback(
    (orgId: string) => {
      if (!isSuperAdmin) return;
      const cleanId = orgId.trim() || FOUNDING_ORG_ID;
      sessionStorage.setItem(SUPER_ADMIN_ORG_KEY, cleanId);
      setSelectedOrgId(cleanId);
    },
    [isSuperAdmin]
  );

  const refreshOrganization = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const snap = await getDoc(doc(db, "organizations", effectiveOrgId));
      setActiveOrg(
        hydrateOrganizationRecord(
          effectiveOrgId,
          snap.exists() ? snap.data() : undefined
        )
      );
    } catch (err) {
      console.warn("Organization refresh warning:", err);
    }
  }, [isAuthenticated, effectiveOrgId]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubOrg = onSnapshot(
      doc(db, "organizations", effectiveOrgId),
      (snap) => {
        setActiveOrg(
          hydrateOrganizationRecord(
            effectiveOrgId,
            snap.exists() ? snap.data() : undefined
          )
        );
      },
      (err) => {
        console.warn("Active organization listener warning:", err);
        setActiveOrg(
          hydrateOrganizationRecord(
            effectiveOrgId,
            effectiveOrgId === FOUNDING_ORG_ID ? undefined : { name: "Organization" }
          )
        );
      }
    );

    return () => safeUnsubscribe(unsubOrg, "activeOrganization");
  }, [isAuthenticated, effectiveOrgId]);

  useEffect(() => {
    if (!isAuthenticated || !isSuperAdmin) {
      setOrganizations([activeOrg]);
      return;
    }

    const q = query(collection(db, "organizations"), orderBy("createdAt", "desc"));
    const unsubAllOrgs = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => hydrateOrganizationRecord(d.id, d.data()));
        if (!list.some((o) => o.id === FOUNDING_ORG_ID)) {
          list.unshift(DEFAULT_FOUNDING_ORG);
        }
        setOrganizations(list);
      },
      (err) => {
        console.warn("Organizations directory listener warning:", err);
      }
    );

    return () => safeUnsubscribe(unsubAllOrgs, "organizationsDirectory");
  }, [isAuthenticated, isSuperAdmin, activeOrg]);

  const subscriptionInfo = evaluateOrgSubscription(activeOrg);
  const isOrgLocked = Boolean(
    isAuthenticated && subscriptionInfo.isLocked && !isSuperAdmin
  );

  useEffect(() => {
    if (!isAuthenticated || isOrgLocked) {
      setProperties([]);
      setTenants([]);
      setRepairs([]);
      setVacatedTenants([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const ready = {
      properties: false,
      tenants: false,
      repairs: false,
      vacatedTenants: false,
    };
    const markReady = (key: keyof typeof ready) => {
      ready[key] = true;
      if (
        ready.properties &&
        ready.tenants &&
        ready.repairs &&
        ready.vacatedTenants
      ) {
        setLoadingData(false);
      }
    };

    const unsubProps = onSnapshot(
      getOrgCollectionRef(db, activeOrg, "properties"),
      (snap) => {
        setProperties(
          snap.docs.map((d) => ({
            id: d.id,
            name: String(d.data().name || ""),
            location: String(d.data().location || ""),
            price: Number(d.data().price || 0),
            description: String(d.data().description || ""),
          }))
        );
        markReady("properties");
      },
      (err) => {
        console.error("Properties listener error:", err);
        markReady("properties");
      }
    );

    const unsubTenants = onSnapshot(
      getOrgCollectionRef(db, activeOrg, "tenants"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as TenantRecord[];
        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setTenants(list);
        markReady("tenants");
      },
      (err) => {
        console.error("Tenants listener error:", err);
        markReady("tenants");
      }
    );

    const unsubRepairs = onSnapshot(
      getOrgCollectionRef(db, activeOrg, "repairs"),
      (snap) => {
        setRepairs(
          snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as RepairRecord[]
        );
        markReady("repairs");
      },
      (err) => {
        console.error("Repairs listener error:", err);
        markReady("repairs");
      }
    );

    const unsubVacated = onSnapshot(
      getOrgCollectionRef(db, activeOrg, "vacatedTenants"),
      (snap) => {
        setVacatedTenants(
          snap.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as VacatedTenantRecord[]
        );
        markReady("vacatedTenants");
      },
      (err) => {
        console.error("Vacated tenants listener error:", err);
        markReady("vacatedTenants");
      }
    );

    const unsubSync = onSnapshotsInSync(db, () => {
      setIsSynced(true);
      setLastSynced(new Date());
    });

    return () => {
      safeUnsubscribe(unsubProps, "properties");
      safeUnsubscribe(unsubTenants, "tenants");
      safeUnsubscribe(unsubRepairs, "repairs");
      safeUnsubscribe(unsubVacated, "vacatedTenants");
      safeUnsubscribe(unsubSync, "snapshotsInSync");
    };
  }, [isAuthenticated, isOrgLocked, activeOrg]);

  return (
    <DataContext.Provider
      value={{
        properties,
        tenants,
        repairs,
        vacatedTenants,
        activeOrg,
        organizations,
        subscriptionInfo,
        isOrgLocked,
        switchActiveOrg,
        refreshOrganization,
        loadingData,
        isSynced,
        lastSynced,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) throw new Error("useData must be used within DataProvider");
  return context;
};
