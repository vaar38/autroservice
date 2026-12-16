import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  Boxes,
  CarFront,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../auth';
import { initials, roles } from '../format';

const navigation = [
  {
    to: '/dashboard',
    label: 'Обзор',
    icon: LayoutDashboard,
    roles: ['customer', 'advisor', 'mechanic', 'admin'],
  },
  { to: '/vehicles', label: 'Мой гараж', icon: CarFront, roles: ['customer'] },
  {
    to: '/orders',
    label: 'Заказ-наряды',
    icon: ClipboardList,
    roles: ['customer', 'advisor', 'mechanic', 'admin'],
  },
  {
    to: '/services',
    label: 'Услуги и цены',
    icon: Wrench,
    roles: ['customer', 'advisor', 'mechanic', 'admin'],
  },
  { to: '/stock', label: 'Склад запчастей', icon: Boxes, roles: ['admin'] },
  { to: '/catalog', label: 'Справочник услуг', icon: Settings2, roles: ['admin'] },
  { to: '/team', label: 'Пользователи', icon: Users, roles: ['admin'] },
  { to: '/reports', label: 'Отчёты', icon: ChartNoAxesCombined, roles: ['admin'] },
];

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      to="/"
      className={`brand ${light ? 'brand-light' : ''}`}
      aria-label="Автосервис — главная"
    >
      <span className="brand-mark">
        <Wrench size={22} strokeWidth={2} />
      </span>
      <span>
        АВТОСЕРВИС<small>ПОРЯДОК В КАЖДОЙ ДЕТАЛИ</small>
      </span>
    </Link>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const links = navigation.filter((link) => link.roles.includes(user!.role));
  const title =
    navigation.find((link) => location.pathname.startsWith(link.to))?.label || 'Заказ-наряд';
  return (
    <div className="app-shell">
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="Закрыть меню"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Основное меню">
        <div className="sidebar-brand">
          <Brand light />
          <button
            className="icon-button mobile-only"
            onClick={() => setOpen(false)}
            aria-label="Закрыть меню"
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace-label">
          ЛИЧНЫЙ КАБИНЕТ<span>01</span>
        </div>
        <nav>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setOpen(false)}>
              <Icon size={19} />
              <span>
                {label === 'Заказ-наряды' && user?.role === 'customer' ? 'Мои обращения' : label}
              </span>
              <ChevronRight size={14} className="nav-chevron" />
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <ShieldCheck size={20} />
            <p>
              От заявки до выдачи<small>Вся история — в одном месте</small>
            </p>
          </div>
          <Link to="/profile" className="sidebar-profile" onClick={() => setOpen(false)}>
            <span className="avatar">{initials(user!.full_name)}</span>
            <span>
              {user!.full_name}
              <small>{roles[user!.role]}</small>
            </span>
            <ArrowUpRight size={16} />
          </Link>
          <button className="logout" onClick={logout}>
            <LogOut size={17} />
            Выйти из аккаунта
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-only"
              onClick={() => setOpen(true)}
              aria-label="Открыть меню"
            >
              <Menu size={23} />
            </button>
            <span>Автосервис</span>
            <ChevronRight size={14} />
            <strong>{location.pathname === '/profile' ? 'Мой профиль' : title}</strong>
          </div>
          <div className="topbar-right">
            <span className="today-date">
              {new Intl.DateTimeFormat('ru-RU', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }).format(new Date())}
            </span>
            <span className="role-tag">{roles[user!.role]}</span>
          </div>
        </header>
        <main id="main-content" className="content" key={user!.id}>
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>Автосервис · Система управления обслуживанием</span>
          <span>Внимание к автомобилям. Уважение к людям.</span>
        </footer>
      </div>
    </div>
  );
}
