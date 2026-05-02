import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuthStore } from './store/auth';
import AuthLayout from './layouts/AuthLayout';
import AppLayout from './layouts/AppLayout';
import AdminLayout from './layouts/AdminLayout';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import DashboardPage from './pages/app/DashboardPage';
import ApiKeysPage from './pages/app/ApiKeysPage';
import DevicesPage from './pages/app/DevicesPage';
import ProfilePage from './pages/app/ProfilePage';
import CliAuthPage from './pages/CliAuthPage';
import AccountsPage from './pages/admin/AccountsPage';
import ProxiesPage from './pages/admin/ProxiesPage';
import StatsPage from './pages/admin/StatsPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (token) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const token = useAuthStore((s) => s.token);
  return <Navigate to={token ? '/dashboard' : '/login'} replace />;
}

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      {/* CLI authorization page — standalone, outside both auth wrappers */}
      <Route path="/cli-auth" element={<CliAuthPage />} />

      <Route
        element={
          <RedirectIfAuthed>
            <AuthLayout />
          </RedirectIfAuthed>
        }
      >
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/keys" element={<ApiKeysPage />} />
        <Route path="/devices" element={<DevicesPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      {/* Admin routes - requires admin role (checked in AdminLayout) */}
      <Route
        element={
          <RequireAuth>
            <AdminLayout />
          </RequireAuth>
        }
      >
        <Route path="/admin/stats" element={<StatsPage />} />
        <Route path="/admin/accounts" element={<AccountsPage />} />
        <Route path="/admin/proxies" element={<ProxiesPage />} />
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
