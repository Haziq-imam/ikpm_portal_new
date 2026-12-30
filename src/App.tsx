import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { SyncProvider } from './contexts/SyncContext';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ROLE_PAGES, type PageKey } from './lib/pages';

// Pages are loaded when first opened so the first load stays small
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const FirstAdminSetupPage = lazy(() => import('./pages/auth/FirstAdminSetupPage').then((m) => ({ default: m.FirstAdminSetupPage })));

const PAGE_COMPONENTS: Record<PageKey, React.ComponentType> = {
  'my-sales': lazy(() => import('./pages/MySales')),
  leads: lazy(() => import('./pages/Leads')),
  calendar: lazy(() => import('./pages/Calendar')),
  'align-service': lazy(() => import('./pages/AlignService')),
  'monthly-status': lazy(() => import('./pages/MonthlyStatus')),
  inspections: lazy(() => import('./pages/Inspections')),
  manage: lazy(() => import('./pages/Manage')),
  clients: lazy(() => import('./pages/Clients')),
  employees: lazy(() => import('./pages/Employees')),
  'pco-costs': lazy(() => import('./pages/PcoCosts')),
  settings: lazy(() => import('./pages/Settings')),
  documents: lazy(() => import('./pages/Documents')),
  'service-status': lazy(() => import('./pages/ServiceStatus')),
};

/** Only the current role's pages exist; any other address goes to the first one. */
function Portal() {
  const { role } = useAuth();
  if (!role) return <LoadingSpinner />;
  const pages = ROLE_PAGES[role];
  return (
    <Routes>
      <Route element={<AppLayout />}>
        {pages.map((key) => {
          const Component = PAGE_COMPONENTS[key];
          return <Route key={key} path={`${key}/:tab?`} element={<Component />} />;
        })}
        <Route path="*" element={<Navigate to={`/${pages[0]}`} replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <NotificationProvider>
          <SyncProvider>
            <AuthProvider>
              <Suspense fallback={<LoadingSpinner />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/setup-first-admin" element={<FirstAdminSetupPage />} />
                  <Route path="/*" element={<ProtectedRoute><Portal /></ProtectedRoute>} />
                </Routes>
              </Suspense>
            </AuthProvider>
          </SyncProvider>
        </NotificationProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
