import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import {
  DEFAULT_FOUNDING_ORG,
  FOUNDING_ORG_ID,
  resolveOrgCollectionSegments,
  resolveOrgDocSegments,
  slugifyOrgName,
  type OrgCollectionName,
  type OrganizationRecord,
} from "./tenant";

/**
 * Returns a Firestore collection reference scoped strictly to the active organization.
 */
export function getOrgCollectionRef(
  db: Firestore,
  org: Pick<OrganizationRecord, "id" | "useRootCollections"> | null | undefined,
  colName: OrgCollectionName
): CollectionReference<DocumentData> {
  const segments = resolveOrgCollectionSegments(org, colName);
  if (segments.length === 1) {
    return collection(db, segments[0]);
  }
  return collection(db, segments[0], segments[1], segments[2]);
}

/**
 * Returns a Firestore document reference scoped strictly to the active organization.
 */
export function getOrgDocRef(
  db: Firestore,
  org: Pick<OrganizationRecord, "id" | "useRootCollections"> | null | undefined,
  colName: OrgCollectionName,
  docId: string
): DocumentReference<DocumentData> {
  const segments = resolveOrgDocSegments(org, colName, docId);
  if (segments.length === 2) {
    return doc(db, segments[0], segments[1]);
  }
  return doc(db, segments[0], segments[1], segments[2], segments[3]);
}

/**
 * Normalizes a raw Firestore organization document with safe defaults.
 */
export function hydrateOrganizationRecord(
  id: string,
  raw: Record<string, unknown> | undefined
): OrganizationRecord {
  if (!raw && id === FOUNDING_ORG_ID) {
    return DEFAULT_FOUNDING_ORG;
  }
  const data = raw || {};
  const isFounding = id === FOUNDING_ORG_ID;
  const fallback = isFounding ? DEFAULT_FOUNDING_ORG : undefined;

  return {
    id,
    name: String(data.name || fallback?.name || "Unnamed Workspace"),
    managementCompany: data.managementCompany
      ? String(data.managementCompany)
      : fallback?.managementCompany,
    slug: String(data.slug || fallback?.slug || slugifyOrgName(String(data.name || id))),
    ownerEmail: data.ownerEmail ? String(data.ownerEmail) : undefined,
    contactPhone: data.contactPhone ? String(data.contactPhone) : undefined,
    brandingMode:
      data.brandingMode === "founding" || data.brandingMode === "custom"
        ? data.brandingMode
        : isFounding
        ? "founding"
        : "custom",
    useRootCollections:
      typeof data.useRootCollections === "boolean"
        ? data.useRootCollections
        : isFounding,
    addressLines: Array.isArray(data.addressLines)
      ? data.addressLines.map(String)
      : fallback?.addressLines || [],
    contactLine: String(data.contactLine ?? fallback?.contactLine ?? ""),
    emailLine: String(data.emailLine ?? fallback?.emailLine ?? ""),
    logoDataUrl: data.logoDataUrl ? String(data.logoDataUrl) : undefined,
    primaryColor: String(data.primaryColor || fallback?.primaryColor || "#132333"),
    currency: data.currency === "USD" ? "USD" : "UGX",
    subscriptionStatus: (data.subscriptionStatus as OrganizationRecord["subscriptionStatus"]) ||
      fallback?.subscriptionStatus ||
      "active",
    subscriptionPlan: (data.subscriptionPlan as OrganizationRecord["subscriptionPlan"]) ||
      fallback?.subscriptionPlan ||
      "monthly",
    subscriptionExpiresAt: String(
      data.subscriptionExpiresAt ||
        fallback?.subscriptionExpiresAt ||
        new Date().toISOString()
    ),
    gracePeriodDays: Number(data.gracePeriodDays ?? fallback?.gracePeriodDays ?? 3),
    isActive: typeof data.isActive === "boolean" ? data.isActive : true,
    notes: data.notes ? String(data.notes) : undefined,
    createdAt: String(data.createdAt || fallback?.createdAt || new Date().toISOString()),
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

/**
 * Ensures the founding organization document exists in Firestore when edited or viewed.
 */
export async function saveOrganizationProfile(
  db: Firestore,
  orgId: string,
  payload: Partial<OrganizationRecord>
): Promise<void> {
  const ref = doc(db, "organizations", orgId);
  const patch = {
    ...payload,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(ref, patch, { merge: true });
}

/**
 * Lists all organizations for Super Admin management, guaranteeing the founding workspace appears.
 */
export async function listOrganizations(db: Firestore): Promise<OrganizationRecord[]> {
  const snap = await getDocs(
    query(collection(db, "organizations"), orderBy("createdAt", "desc"))
  );
  const map = new Map<string, OrganizationRecord>();
  for (const d of snap.docs) {
    map.set(d.id, hydrateOrganizationRecord(d.id, d.data()));
  }
  if (!map.has(FOUNDING_ORG_ID)) {
    map.set(FOUNDING_ORG_ID, DEFAULT_FOUNDING_ORG);
  }
  return Array.from(map.values());
}

/**
 * Updates fields on an existing organization document.
 */
export async function updateOrganizationFields(
  db: Firestore,
  orgId: string,
  patch: Record<string, unknown>
): Promise<void> {
  await updateDoc(doc(db, "organizations", orgId), {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}
