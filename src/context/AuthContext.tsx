import React, { createContext, useContext, useState, useEffect } from "react";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  type User as FirebaseUser,
} from "firebase/auth";
import { auth, db, getSecondaryAuth } from "../firebase";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  collection,
  query,
  where,
  getDocs,
  type DocumentSnapshot,
} from "firebase/firestore";
import { FOUNDING_ORG_ID, type UserRole } from "../utils/tenant";

export interface UserProfile {
  uid: string;
  docId: string;
  email: string;
  role: UserRole;
  username: string;
  orgId: string;
  lastActive?: string;
}

interface AuthContextType {
  currentUser: UserProfile | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  registerNewUser: (
    email: string,
    pass: string,
    username: string,
    role: "admin" | "user",
    orgId?: string
  ) => Promise<string>;
  loginWithGoogle: () => Promise<void>;
  resetUserPassword: (email: string) => Promise<void>;
  claimPlatformSuperAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SUPER_ADMIN_EMAILS = new Set(
  String(import.meta.env.VITE_SUPER_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function resolveUserRole(rawRole: unknown, email?: string | null): UserRole {
  if (rawRole === "super_admin") return "super_admin";
  if (email && SUPER_ADMIN_EMAILS.has(email.trim().toLowerCase())) {
    return "super_admin";
  }
  return rawRole === "admin" ? "admin" : "user";
}

function buildUserProfile(
  firebaseUser: FirebaseUser,
  docSnap: DocumentSnapshot,
  nowIso: string,
  resolvedDocId?: string
): UserProfile {
  const data = docSnap.data() || {};
  const email = firebaseUser.email || String(data.email || "");
  return {
    uid: firebaseUser.uid,
    docId: resolvedDocId || docSnap.id,
    email,
    role: resolveUserRole(data.role, email),
    username: String(data.username || firebaseUser.displayName || "User"),
    orgId: data.orgId ? String(data.orgId) : FOUNDING_ORG_ID,
    lastActive: nowIso,
  };
}

async function syncUserLoginRecord(
  firebaseUser: FirebaseUser,
  docSnap: DocumentSnapshot,
  nowIso: string
): Promise<string> {
  await updateDoc(doc(db, "users", docSnap.id), {
    lastActive: nowIso,
  }).catch(() => undefined);

  if (docSnap.id === firebaseUser.uid) {
    return docSnap.id;
  }

  const data = docSnap.data() || {};
  const email = (firebaseUser.email || String(data.email || "")).trim().toLowerCase();
  const orgId = data.orgId ? String(data.orgId) : FOUNDING_ORG_ID;
  const role = data.role === "super_admin" || data.role === "admin" ? data.role : "user";

  try {
    await setDoc(doc(db, "users", firebaseUser.uid), {
      username: String(data.username || firebaseUser.displayName || "User"),
      email,
      role,
      orgId,
      lastActive: nowIso,
      migratedFromDocId: docSnap.id,
    });
    return firebaseUser.uid;
  } catch {
    return docSnap.id;
  }
}

async function findRegisteredUserDoc(
  firebaseUser: FirebaseUser
): Promise<DocumentSnapshot | null> {
  try {
    const byUid = await getDoc(doc(db, "users", firebaseUser.uid));
    if (byUid.exists()) return byUid;
  } catch (err) {
    console.warn("User UID lookup failed:", err);
  }

  if (!firebaseUser.email) return null;

  try {
    const normalized = firebaseUser.email.trim().toLowerCase();
    const qLower = query(collection(db, "users"), where("email", "==", normalized));
    const lowerSnap = await getDocs(qLower);
    if (!lowerSnap.empty) return lowerSnap.docs[0];

    if (firebaseUser.email !== normalized) {
      const qExact = query(
        collection(db, "users"),
        where("email", "==", firebaseUser.email)
      );
      const exactSnap = await getDocs(qExact);
      if (!exactSnap.empty) return exactSnap.docs[0];
    }
  } catch (err) {
    console.warn("User email lookup failed:", err);
  }

  return null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (cancelled) return;
      setLoading(true);
      if (firebaseUser && db) {
        if (firebaseUser.isAnonymous) {
          await signOut(auth).catch(() => undefined);
          if (!cancelled) {
            setCurrentUser(null);
            setLoading(false);
          }
          return;
        }

        try {
          const docSnap = await findRegisteredUserDoc(firebaseUser);
          if (cancelled) return;
          if (docSnap && docSnap.exists()) {
            const nowIso = new Date().toISOString();
            const resolvedDocId = await syncUserLoginRecord(firebaseUser, docSnap, nowIso);
            if (cancelled) return;
            setCurrentUser(buildUserProfile(firebaseUser, docSnap, nowIso, resolvedDocId));
          } else {
            console.warn(
              `Access Denied: ${firebaseUser.email} is not registered in the system personnel directory.`
            );
            await signOut(auth).catch(() => undefined);
            if (!cancelled) setCurrentUser(null);
          }
        } catch (error) {
          console.error("Firestore verification error:", error);
          if (!cancelled) setCurrentUser(null);
        }
      } else if (!cancelled) {
        setCurrentUser(null);
      }
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const login = async (email: string, pass: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), pass);
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    if (!db) return;

    const docSnap = await findRegisteredUserDoc(user);
    if (!docSnap || !docSnap.exists()) {
      await signOut(auth).catch(() => undefined);
      setCurrentUser(null);
      throw new Error(
        `Access Denied: ${user.email} is not registered in the System Personnel directory. Please contact an Admin.`
      );
    }

    const nowIso = new Date().toISOString();
    const resolvedDocId = await syncUserLoginRecord(user, docSnap, nowIso);
    setCurrentUser(buildUserProfile(user, docSnap, nowIso, resolvedDocId));
  };

  const logout = async () => {
    await signOut(auth).catch(() => undefined);
    setCurrentUser(null);
  };

  const registerNewUser = async (
    email: string,
    pass: string,
    username: string,
    role: "admin" | "user",
    orgId?: string
  ): Promise<string> => {
    const normalizedEmail = email.trim().toLowerCase();
    const targetOrgId = orgId || currentUser?.orgId || FOUNDING_ORG_ID;
    const secondaryAuth = getSecondaryAuth();
    try {
      const res = await createUserWithEmailAndPassword(
        secondaryAuth,
        normalizedEmail,
        pass
      );
      if (!db) return res.user.uid;

      const nowIso = new Date().toISOString();
      await setDoc(doc(db, "users", res.user.uid), {
        username: username.trim(),
        role,
        email: normalizedEmail,
        orgId: targetOrgId,
        createdAt: nowIso,
        lastActive: nowIso,
      });
      return res.user.uid;
    } finally {
      await signOut(secondaryAuth).catch(() => undefined);
    }
  };

  const resetUserPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  };

  const claimPlatformSuperAdmin = async () => {
    if (!currentUser || currentUser.orgId !== FOUNDING_ORG_ID) {
      throw new Error("Only a Founding Organization Admin can claim initial Super Admin.");
    }
    if (currentUser.role === "super_admin") return;

    const bootstrapRef = doc(db, "platform", "bootstrap");
    try {
      const bootstrapSnap = await getDoc(bootstrapRef);
      if (bootstrapSnap.exists()) {
        throw new Error(
          "Platform Super Admin has already been claimed. Contact an existing Super Admin."
        );
      }

      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);
      batch.update(doc(db, "users", currentUser.docId), {
        role: "super_admin",
        lastActive: nowIso,
      });
      batch.set(bootstrapRef, {
        superAdminClaimed: true,
        claimedByUid: currentUser.uid,
        claimedByEmail: currentUser.email,
        claimedAt: nowIso,
      });
      await batch.commit();

      setCurrentUser({
        ...currentUser,
        role: "super_admin",
        lastActive: nowIso,
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const msg = (err as { message?: string })?.message || "";
      if (code === "permission-denied" || msg.toLowerCase().includes("insufficient permissions")) {
        throw new Error(
          "Missing or insufficient permissions. Please publish the latest firestore.rules in Firebase Console (https://console.firebase.google.com/project/buwembo-property-app/firestore/rules), refresh this page, and try again."
        );
      }
      throw err;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        login,
        logout,
        registerNewUser,
        loginWithGoogle,
        resetUserPassword,
        claimPlatformSuperAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};
