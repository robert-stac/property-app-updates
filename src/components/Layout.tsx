import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { useData } from "../context/DataContext";
import {
  LayoutDashboard,
  Building2,
  Users,
  FileBarChart,
  Wrench,
  UserMinus,
  Settings,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ArrowRightLeft,
  Layers,
  CreditCard,
} from "lucide-react";
import InstallButton from "./InstallButton";
import UpdateHandler from "./UpdateHandler";
import SyncStatus from "./SyncStatus";

const MENU_ITEMS = [
  { path: "/", label: "Dashboard", icon: LayoutDashboard },
  { path: "/properties", label: "Properties", icon: Building2 },
  { path: "/tenants", label: "Tenants", icon: Users },
  { path: "/repairs", label: "Repairs", icon: Wrench },
  { path: "/reports", label: "Reports", icon: FileBarChart },
  { path: "/vacated", label: "Vacated", icon: UserMinus },
  { path: "/settings", label: "System Settings", icon: Settings },
];

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { currentUser, logout } = useAuth();
  const { currency, toggleCurrency } = useCurrency();
  const { loadingData, activeOrg, organizations, subscriptionInfo, switchActiveOrg } =
    useData();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isFounding = activeOrg.brandingMode === "founding";
  const isAdminOrSuper =
    currentUser?.role === "admin" || currentUser?.role === "super_admin";
  const isSuperAdmin = currentUser?.role === "super_admin";

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleSignOut = () => {
    if (window.confirm("Are you sure you want to logout?")) {
      logout();
    }
  };

  const renderSidebarBody = (onNavigate?: () => void) => (
    <>
      <div className="p-3.5 pb-2.5 mb-0.5">
        <div className="flex items-start justify-between gap-2">
          <h1
            className="font-bold uppercase leading-tight text-white truncate"
            style={{
              fontSize: "17px",
              letterSpacing: "0.01em",
              lineHeight: "1.1",
            }}
          >
            {isFounding ? (
              <>
                Buwembo &amp; Co.
                <span
                  className="block text-blue-400"
                  style={{ fontSize: "14px", marginTop: "2px" }}
                >
                  Advocates
                </span>
              </>
            ) : (
              <>
                {activeOrg.name}
                <span
                  className="block text-blue-300 truncate"
                  style={{ fontSize: "11px", marginTop: "2px" }}
                >
                  {activeOrg.managementCompany || "Property Management"}
                </span>
              </>
            )}
          </h1>
          {onNavigate && (
            <button
              type="button"
              onClick={onNavigate}
              aria-label="Close navigation menu"
              className="md:hidden p-1 rounded-lg text-blue-200 hover:bg-white/10 hover:text-white"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div className="mt-2.5 pt-2 border-t border-blue-800/50 flex flex-col gap-1.5">
          <p className="text-[10px] text-blue-200/60 font-bold uppercase tracking-[0.2em]">
            Property Management
          </p>
          <SyncStatus />
          {isSuperAdmin && organizations.length > 0 && (
            <div className="pt-1">
              <label className="block text-[9px] font-bold uppercase tracking-wider text-blue-300/70 mb-1">
                Active Workspace
              </label>
              <select
                value={activeOrg.id}
                onChange={(e) => {
                  switchActiveOrg(e.target.value);
                  if (onNavigate) onNavigate();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-blue-950/70 border border-blue-700/60 text-xs font-semibold text-white outline-none focus:border-blue-400"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id} className="text-gray-900 bg-white">
                    {org.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <UpdateHandler />

      <nav className="flex-1 px-2.5 space-y-0.5 overflow-y-auto">
        {MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onNavigate}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all text-[13px] font-semibold ${
                isActive
                  ? "bg-blue-600 text-white shadow-lg"
                  : "text-white hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon
                size={17}
                className={isActive ? "text-white" : "text-blue-300"}
              />
              {item.label}
            </Link>
          );
        })}

        {isAdminOrSuper && (
          <>
            <Link
              to="/users"
              onClick={onNavigate}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all text-[13px] font-semibold ${
                location.pathname === "/users"
                  ? "bg-purple-600 text-white shadow-lg"
                  : "text-purple-200 hover:bg-purple-500/10"
              }`}
            >
              <ShieldCheck
                size={17}
                className={
                  location.pathname === "/users" ? "text-white" : "text-purple-400"
                }
              />
              User Management
            </Link>

            <Link
              to="/billing"
              onClick={onNavigate}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all text-[13px] font-semibold ${
                location.pathname === "/billing"
                  ? "bg-emerald-600 text-white shadow-lg"
                  : "text-emerald-200 hover:bg-emerald-500/10"
              }`}
            >
              <CreditCard
                size={17}
                className={
                  location.pathname === "/billing" ? "text-white" : "text-emerald-400"
                }
              />
              Billing &amp; Plan
            </Link>
          </>
        )}

        {isSuperAdmin && (
          <Link
            to="/super-admin"
            onClick={onNavigate}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all text-[13px] font-semibold ${
              location.pathname === "/super-admin"
                ? "bg-amber-500 text-slate-950 shadow-lg"
                : "text-amber-200 hover:bg-amber-500/10"
            }`}
          >
            <Layers
              size={17}
              className={
                location.pathname === "/super-admin" ? "text-slate-950" : "text-amber-400"
              }
            />
            Platform Admin
          </Link>
        )}

        <div className="pt-2 mt-2 border-t border-blue-800/30">
          <InstallButton />
        </div>
      </nav>

      <div className="p-3 border-t border-blue-800/50 space-y-1.5">
        <button
          type="button"
          onClick={toggleCurrency}
          className="flex items-center justify-center gap-2 w-full bg-white/10 hover:bg-white/15 text-blue-100 py-1.5 rounded-xl text-[11px] font-bold transition uppercase tracking-widest"
        >
          <ArrowRightLeft size={13} />
          Display: {currency}
        </button>

        <button
          type="button"
          onClick={handleSignOut}
          className="flex items-center justify-center gap-2 w-full bg-white/5 hover:bg-red-500/20 text-red-400 py-2 rounded-xl text-[11px] font-bold transition border border-red-500/30 uppercase tracking-widest"
        >
          <LogOut size={14} />
          Sign Out
        </button>

        <div className="text-center">
          <p className="text-[10px] text-blue-300/40 font-medium italic">
            Logged in as {currentUser?.username}
          </p>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-gray-50">
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-40 bg-blue-900 text-white px-3.5 py-2.5 flex items-center justify-between shadow-md print:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="p-1.5 rounded-lg hover:bg-white/10 text-white"
        >
          <Menu size={21} />
        </button>
        <div className="text-center max-w-[180px] truncate">
          <p className="text-sm font-bold uppercase tracking-tight leading-none truncate">
            {isFounding ? "Buwembo & Co." : activeOrg.name}
          </p>
          <p className="text-[10px] text-blue-300 uppercase tracking-widest truncate">
            Property Manager
          </p>
        </div>
        <button
          type="button"
          onClick={toggleCurrency}
          className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold text-blue-100"
        >
          {currency}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] bg-blue-900 text-white flex flex-col h-full shadow-2xl">
            {renderSidebarBody(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="w-64 bg-blue-900 text-white flex-shrink-0 sticky top-0 h-screen hidden md:flex flex-col shadow-2xl print:hidden">
        {renderSidebarBody()}
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto bg-[#f8fafc] min-w-0">
        <div className="p-3 sm:p-4 md:p-6 max-w-[1440px] mx-auto text-left">
          {subscriptionInfo.inGracePeriod && (
            <div className="mb-3 px-3.5 py-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-semibold flex flex-wrap items-center justify-between gap-2 print:hidden">
              <span>
                Subscription Grace Period ({subscriptionInfo.graceDaysRemaining} day
                {subscriptionInfo.graceDaysRemaining === 1 ? "" : "s"} remaining) —{" "}
                {subscriptionInfo.reason}
              </span>
              {isAdminOrSuper && (
                <Link
                  to="/billing"
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                >
                  Renew Now
                </Link>
              )}
            </div>
          )}
          {loadingData && (
            <div className="mb-3 px-3.5 py-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-xs font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
              Loading cloud records...
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;
