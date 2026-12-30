import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2, CalendarDays, ClipboardCheck, ClipboardList, FolderOpen, Gauge, LayoutGrid, LogOut,
  Settings, TrendingUp, Users, Wallet, Wrench, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSync } from '../../contexts/SyncContext';
import { PAGES, ROLE_PAGES, type PageKey } from '../../lib/pages';
import { roleLabel } from '../../lib/roles';

const ICONS: Record<PageKey, LucideIcon> = {
  'my-sales': TrendingUp,
  leads: Users,
  calendar: CalendarDays,
  'align-service': Wrench,
  'monthly-status': Gauge,
  inspections: ClipboardCheck,
  manage: LayoutGrid,
  clients: Building2,
  employees: ClipboardList,
  'pco-costs': Wallet,
  settings: Settings,
  documents: FolderOpen,
  'service-status': Gauge,
};

export const AppLayout: React.FC = () => {
  const { role, previewRole, setPreviewRole, logout } = useAuth();
  const { isOnline } = useSync();
  if (!role) return null;

  return (
    <div className="shell">
      {previewRole && (
        <div className="banner">
          Previewing the pages of: <strong>{roleLabel(previewRole)}</strong>
          <button className="btn btn-sm btn-secondary" onClick={() => setPreviewRole(null)}>Back to Admin</button>
        </div>
      )}
      {!isOnline && <div className="banner warn">Offline: you can read saved lists, but not save.</div>}
      <main className="page">
        <Outlet />
      </main>
      <nav className="bottom-bar" aria-label="Pages">
        {ROLE_PAGES[role].map((key) => {
          const Icon = ICONS[key];
          return (
            <NavLink key={key} to={`/${key}`} className="pill" title={PAGES[key]} aria-label={PAGES[key]}>
              <Icon size={20} />
              <span>{PAGES[key]}</span>
            </NavLink>
          );
        })}
        <button className="pill" onClick={() => logout()} title="Logout" aria-label="Logout">
          <LogOut size={20} />
        </button>
      </nav>
    </div>
  );
};
