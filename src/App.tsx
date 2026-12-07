import React, { Suspense, useEffect, useState } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";
import SystemManager from "./components/SystemManager";
import SplashScreen from "./components/SplashScreen";
import ErrorBoundary from "./components/ErrorBoundary";

import Dashboard from "./pages/dashboard";
import Properties from "./pages/Properties";
import Tenants from "./pages/Tenants";
import Reports from "./pages/Reports";
import VacatedTenants from "./pages/VacatedTenants";
import Repairs from "./pages/Repairs";
import Login from "./pages/Login";
import UserManagement from "./pages/UserManagement";
import SuperAdmin from "./pages/SuperAdmin";
import BillingSubscription from "./pages/BillingSubscription";
import SubscriptionLockScreen from "./components/SubscriptionLockScreen";

import { CurrencyProvider } from "./context/CurrencyContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { DataProvider, useData } from "./context/DataContext";

const AppContent: React.FC = () => {
  const { currentUser, loading } = useAuth();
  const { isOrgLocked } = useData();
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsInitialLoading(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  if (loading || isInitialLoading) {
    return <SplashScreen />;
  }

  if (!currentUser) {
    return <Login />;
  }

  if (isOrgLocked) {
    return <SubscriptionLockScreen />;
  }

  return (
    <Layout>
      <Suspense fallback={<SplashScreen />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/properties" element={<Properties />} />
          <Route path="/add-property" element={<Navigate to="/properties" replace />} />
          <Route path="/tenants" element={<Tenants />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/repairs" element={<Repairs />} />
          <Route path="/vacated" element={<VacatedTenants />} />
          <Route path="/settings" element={<SystemManager />} />
          <Route path="/users" element={<UserManagement />} />
          <Route path="/billing" element={<BillingSubscription />} />
          <Route path="/super-admin" element={<SuperAdmin />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
};

const App: React.FC = () => {
  useEffect(() => {
    const CURRENT_VERSION = "3.1";
    const installedVersion = localStorage.getItem("app_version");
    if (installedVersion !== CURRENT_VERSION) {
      localStorage.setItem("app_version", CURRENT_VERSION);
    }
  }, []);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <DataProvider>
          <CurrencyProvider>
            <Router basename="/">
              <div className="min-h-screen bg-gray-50 font-sans antialiased">
                <AppContent />
              </div>
            </Router>
          </CurrencyProvider>
        </DataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;
