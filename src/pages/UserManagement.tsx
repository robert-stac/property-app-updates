import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { db } from "../firebase";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
} from "firebase/firestore";
import { FOUNDING_ORG_ID } from "../utils/tenant";
import {
  UserPlus,
  Shield,
  User,
  Trash2,
  AlertTriangle,
  Mail,
  Loader2,
  Key,
  Eye,
  EyeOff,
} from "lucide-react";

interface StaffMember {
  uid: string;
  username: string;
  email: string;
  role: "super_admin" | "admin" | "user";
  orgId?: string;
}

const UserManagement: React.FC = () => {
  const { registerNewUser, currentUser, resetUserPassword } = useAuth();
  const { activeOrg } = useData();
  const [users, setUsers] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"admin" | "user">("user");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isAdmin =
    currentUser?.role === "admin" || currentUser?.role === "super_admin";

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const isFounding = activeOrg.id === FOUNDING_ORG_ID;
    const targetQuery = isFounding
      ? collection(db, "users")
      : query(collection(db, "users"), where("orgId", "==", activeOrg.id));

    const unsubscribe = onSnapshot(
      targetQuery,
      (snapshot) => {
        const userList = snapshot.docs
          .map((d) => ({
            uid: d.id,
            ...d.data(),
          })) as StaffMember[];

        const scoped = isFounding
          ? userList.filter((u) => !u.orgId || u.orgId === FOUNDING_ORG_ID)
          : userList;

        scoped.sort((a, b) => (a.username || "").localeCompare(b.username || ""));
        setUsers(scoped);
        setLoading(false);
      },
      (error) => {
        console.error("User Listener Error:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isAdmin, activeOrg.id]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      alert("Password must be at least 6 characters long.");
      return;
    }
    setIsSubmitting(true);
    try {
      await registerNewUser(
        email.trim(),
        password,
        username.trim(),
        role,
        activeOrg.id
      );
      const createdName = username.trim();
      setEmail("");
      setPassword("");
      setUsername("");
      setRole("user");
      alert(
        `Staff account for ${createdName} created in "${activeOrg.name}" successfully!`
      );
    } catch (error: unknown) {
      const msg = (error as { message?: string })?.message || "Unknown error";
      alert(`Creation Failed: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (targetEmail: string, name: string) => {
    if (window.confirm(`Send a password reset link to ${name} (${targetEmail})?`)) {
      try {
        await resetUserPassword(targetEmail);
        alert(`Reset link sent to ${targetEmail}. Please ask them to check their inbox.`);
      } catch (error: unknown) {
        const msg = (error as { message?: string })?.message || "Unknown error";
        alert("Error sending reset email: " + msg);
      }
    }
  };

  const toggleRole = async (uid: string, currentRole: string) => {
    if (uid === currentUser?.uid) {
      alert("Security Protocol: You cannot change your own administrative permissions.");
      return;
    }
    if (currentRole === "super_admin") {
      alert("Platform Super Admin permissions cannot be downgraded here.");
      return;
    }
    const newRole = currentRole === "admin" ? "user" : "admin";
    try {
      await updateDoc(doc(db, "users", uid), { role: newRole });
    } catch {
      alert("Permission denied. Check Firestore rules.");
    }
  };

  const handleDeleteUser = async (uid: string, name: string) => {
    if (uid === currentUser?.uid) {
      alert("Security Protocol: You cannot delete the active admin session.");
      return;
    }

    if (
      window.confirm(
        `Remove system directory access for ${name}? (They will be blocked from signing in to the app.)`
      )
    ) {
      try {
        await deleteDoc(doc(db, "users", uid));
      } catch {
        alert("Delete failed. Check Firestore permissions.");
      }
    }
  };

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center p-10 text-gray-400">
        <AlertTriangle size={40} className="mb-3 text-orange-400" />
        <p className="font-bold text-lg">Access Denied</p>
        <p className="text-sm italic">
          This directory is restricted to System Administrators only.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-6 text-left">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
          System Personnel
        </h1>
        <p className="text-gray-500 text-xs mt-0.5">
          Cloud Directory • {activeOrg.name}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-200 h-fit lg:sticky lg:top-6">
          <h3 className="font-bold text-gray-800 mb-3 flex items-center gap-2 text-sm uppercase tracking-wider">
            <UserPlus size={17} className="text-blue-600" /> Register Staff
          </h3>
          <form onSubmit={handleCreateUser} className="space-y-3">
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">
                Full Name
              </label>
              <input
                type="text"
                required
                className="w-full mt-1 px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Full Name"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">
                Email Address
              </label>
              <input
                type="email"
                required
                className="w-full mt-1 px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">
                Initial Password
              </label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  className="w-full px-3.5 py-2 pr-10 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">
                System Role
              </label>
              <select
                className="w-full mt-1 px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                value={role}
                onChange={(e) => setRole(e.target.value as "admin" | "user")}
              >
                <option value="user">Standard User (Properties/Tenants)</option>
                <option value="admin">Admin (Full Access + User Mgmt)</option>
              </select>
            </div>
            <button
              disabled={isSubmitting}
              className="w-full py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 shadow-md flex items-center justify-center gap-2 transition-all disabled:bg-blue-300"
            >
              {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : "Provision Account"}
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
            <h3 className="font-bold text-gray-800 text-sm uppercase tracking-wider">
              Cloud Directory
            </h3>
            <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md font-bold uppercase tracking-widest">
              Live Sync
            </span>
          </div>

          <div>
            {loading ? (
              <div className="p-10 flex flex-col items-center gap-3 text-gray-400">
                <Loader2 className="animate-spin" size={28} />
                <p className="text-xs font-medium uppercase tracking-widest">
                  Querying Firestore...
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-gray-100">
                  {users.map((u) => (
                    <div key={u.uid} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`p-2 rounded-xl shrink-0 ${
                              u.role === "admin"
                                ? "bg-purple-100 text-purple-600"
                                : "bg-blue-100 text-blue-600"
                            }`}
                          >
                            {u.role === "admin" ? <Shield size={16} /> : <User size={16} />}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-gray-900 text-sm truncate">
                                {u.username}
                              </span>
                              {u.uid === currentUser?.uid && (
                                <span className="text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded-lg font-bold uppercase">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-400 flex items-center gap-1 truncate">
                              <Mail size={10} className="shrink-0" /> {u.email}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleRole(u.uid, u.role)}
                          className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-lg uppercase border ${
                            u.role === "admin"
                              ? "bg-purple-50 text-purple-700 border-purple-100"
                              : "bg-blue-50 text-blue-700 border-blue-100"
                          }`}
                        >
                          {u.role}
                        </button>
                      </div>
                      <div className="flex justify-end">
                        <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u.email, u.username)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            <Key size={12} />
                            Reset
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.uid, u.username)}
                            disabled={u.uid === currentUser?.uid}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold ${
                              u.uid === currentUser?.uid
                                ? "text-gray-300 cursor-not-allowed bg-gray-50/50"
                                : "text-red-600 hover:bg-red-50"
                            }`}
                          >
                            <Trash2 size={12} />
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full">
                <thead className="bg-gray-50 text-gray-400 text-[10px] font-bold uppercase tracking-widest">
                  <tr>
                    <th className="px-4 py-2.5 text-left">User Profile</th>
                    <th className="px-4 py-2.5 text-left">Status/Role</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((u) => (
                    <tr key={u.uid} className="hover:bg-gray-50/80 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`p-2 rounded-xl ${
                              u.role === "admin"
                                ? "bg-purple-100 text-purple-600"
                                : "bg-blue-100 text-blue-600"
                            }`}
                          >
                            {u.role === "admin" ? <Shield size={17} /> : <User size={17} />}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-gray-900 text-sm">
                                {u.username}
                              </span>
                              {u.uid === currentUser?.uid && (
                                <span className="text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded-lg font-bold uppercase tracking-tighter">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                              <Mail size={10} /> {u.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          onClick={() => toggleRole(u.uid, u.role)}
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-lg uppercase tracking-tighter cursor-pointer hover:shadow-sm transition-all border ${
                            u.role === "admin"
                              ? "bg-purple-50 text-purple-700 border-purple-100"
                              : "bg-blue-50 text-blue-700 border-blue-100"
                          }`}
                        >
                          {u.role}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 shadow-2xs overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u.email, u.username)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-orange-700 transition-colors"
                            title="Send Password Reset Link"
                          >
                            <Key size={12} />
                            Reset
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.uid, u.username)}
                            disabled={u.uid === currentUser?.uid}
                            title="Remove Access"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold transition-colors ${
                              u.uid === currentUser?.uid
                                ? "text-gray-300 cursor-not-allowed bg-gray-50/50"
                                : "text-red-600 hover:bg-red-50"
                            }`}
                          >
                            <Trash2 size={12} />
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserManagement;
