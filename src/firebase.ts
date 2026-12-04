import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, initializeAuth, inMemoryPersistence, type Auth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: "buwembo-property-app",
  storageBucket: "buwembo-property-app.firebasestorage.app",
  messagingSenderId: "549237684790",
  appId: "1:549237684790:web:77b14ad3b7bfd6916df697",
  measurementId: "G-DB07FG1451",
};

const isExistingDefaultApp = getApps().some((a) => a.name === "[DEFAULT]");
const app = isExistingDefaultApp ? getApp() : initializeApp(firebaseConfig);

function createFirestore(): Firestore {
  if (isExistingDefaultApp) {
    return getFirestore(app);
  }
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    return getFirestore(app);
  }
}

export const db = createFirestore();
export const auth = getAuth(app);

/**
 * Returns an isolated secondary Auth instance with in-memory persistence so an admin
 * can create new user accounts without overwriting their active session.
 */
export function getSecondaryAuth(): Auth {
  const secondaryName = "secondary-user-provisioning";
  const existing = getApps().find((a) => a.name === secondaryName);
  if (existing) {
    return getAuth(existing);
  }
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  try {
    return initializeAuth(secondaryApp, { persistence: inMemoryPersistence });
  } catch {
    return getAuth(getApp(secondaryName));
  }
}

isSupported()
  .then((supported) => {
    if (supported) getAnalytics(app);
  })
  .catch(() => undefined);
