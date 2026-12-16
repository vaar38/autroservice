import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldX } from 'lucide-react';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import type { Role } from './types';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import ServicesPage from './pages/ServicesPage';
import GaragePage from './pages/GaragePage';
import OrdersPage from './pages/OrdersPage';
import OrderDetailPage from './pages/OrderDetailPage';
import StockPage from './pages/StockPage';
import CatalogPage from './pages/CatalogPage';
import TeamPage from './pages/TeamPage';
import ReportsPage from './pages/ReportsPage';
import ProfilePage from './pages/ProfilePage';

function RoleGuard({ roles, children }: { roles: Role[]; children?: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role))
    return (
      <div className="not-found">
        <ShieldX size={42} />
        <h1>Раздел недоступен</h1>
        <p>Для вашей роли предусмотрены другие разделы личного кабинета.</p>
        <Link className="button primary" to="/dashboard">
          Вернуться к обзору
        </Link>
      </div>
    );
  return children || <Outlet />;
}

export default function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);
  if (loading)
    return (
      <div className="app-loading">
        <Loading label="Открываем автосервис…" />
      </div>
    );
  if (!user)
    return (
      <Routes>
        <Route path="/" element={<ServicesPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/register" element={<AuthPage register />} />
        <Route
          path="*"
          element={
            <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
          }
        />
      </Routes>
    );
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route element={<RoleGuard roles={['customer']} />}>
          <Route path="vehicles" element={<GaragePage />} />
        </Route>
        <Route element={<RoleGuard roles={['admin']} />}>
          <Route path="stock" element={<StockPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="reports" element={<ReportsPage />} />
        </Route>
        <Route path="login" element={<Navigate to="/dashboard" replace />} />
        <Route path="register" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="*"
          element={
            <div className="not-found">
              <h1>Страница не найдена</h1>
              <Link className="button primary" to="/dashboard">
                Вернуться к обзору
              </Link>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}
