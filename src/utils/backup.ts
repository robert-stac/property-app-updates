import { getDocs, writeBatch, type Firestore } from "firebase/firestore";
import { FOUNDING_ORG_ID, type OrganizationRecord } from "./tenant";
import { getOrgCollectionRef, getOrgDocRef } from "./tenantDb";

export const BACKUP_COLLECTIONS = [
  "properties",
  "tenants",
  "repairs",
  "vacatedTenants",
] as const;

export type BackupPayload = {
  timestamp?: string;
  orgId?: string;
  properties?: Array<Record<string, unknown> & { id: string }>;
  tenants?: Array<Record<string, unknown> & { id: string }>;
  repairs?: Array<Record<string, unknown> & { id: string }>;
  vacatedTenants?: Array<Record<string, unknown> & { id: string }>;
};

const MAX_BATCH_OPS = 450;

/**
 * Downloads a JSON snapshot scoped strictly to the active organization's cloud collections.
 */
export async function exportCloudBackup(
  db: Firestore,
  org?: Pick<OrganizationRecord, "id" | "slug" | "useRootCollections"> | null
): Promise<void> {
  const orgId = org?.id || FOUNDING_ORG_ID;
  const backup: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    orgId,
  };

  for (const colName of BACKUP_COLLECTIONS) {
    const snapshot = await getDocs(getOrgCollectionRef(db, org, colName));
    backup[colName] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const prefix = org?.slug || orgId;
  link.download = `${prefix}_Cloud_Backup_${new Date().toISOString().split("T")[0]}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  localStorage.setItem(`last_backup_date_${orgId}`, new Date().toISOString());
  localStorage.setItem("last_backup_date", new Date().toISOString());
}

/**
 * Restores a backup payload into Firestore strictly inside the active organization in <= 450-op chunks.
 */
export async function restoreCloudBackup(
  db: Firestore,
  data: BackupPayload,
  org?: Pick<OrganizationRecord, "id" | "useRootCollections"> | null
): Promise<number> {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid backup structure.");
  }

  const targetOrgId = org?.id || FOUNDING_ORG_ID;
  if (data.orgId && data.orgId !== targetOrgId) {
    const proceed = window.confirm(
      `This backup belongs to workspace "${data.orgId}", but you are restoring into "${targetOrgId}". Continue anyway?`
    );
    if (!proceed) {
      throw new Error("Restore cancelled to protect workspace isolation.");
    }
  }

  const operations: Array<{
    collectionName: (typeof BACKUP_COLLECTIONS)[number];
    docId: string;
    payload: Record<string, unknown>;
  }> = [];

  for (const colName of BACKUP_COLLECTIONS) {
    const records = data[colName];
    if (!Array.isArray(records)) continue;
    for (const record of records) {
      if (!record || typeof record !== "object" || !record.id) continue;
      const { id, ...fields } = record;
      operations.push({
        collectionName: colName,
        docId: String(id),
        payload: { ...fields, orgId: targetOrgId },
      });
    }
  }

  if (operations.length === 0) {
    throw new Error("Backup file contains no valid records to restore.");
  }

  for (let i = 0; i < operations.length; i += MAX_BATCH_OPS) {
    const chunk = operations.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(getOrgDocRef(db, org, op.collectionName, op.docId), op.payload);
    }
    await batch.commit();
  }

  return operations.length;
}
