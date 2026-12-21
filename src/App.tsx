import './styles/designSystem.css';
import './styles/accessibility.css';
import './styles/mobilePolish.css';
import './styles/print.css';
import './styles/shellStyles.css';

import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AsyncErrorBoundary } from './components/ErrorBoundary';
import { useAuth } from './hooks/useAuth';
import { useClickSound } from './hooks/useClickSound';
import PwaPrompt from './components/PwaPrompt';
import { queryClient } from './services/queryClient';
import { AppProviders } from './components/AppProviders';
import { SWUpdateBanner } from './components/StatusIndicators';
import { GlobalSearchProvider, useGlobalSearch } from './components/GlobalSearchContext';
import { TourProvider } from './components/onboarding/TourContext';
import { useKeyboardShortcuts } from './components/advanced-features/useKeyboardShortcuts';
import { SkipToMainContent } from './utils/pageAccessibility';
import { useAppSearch } from './hooks/useAppSearch';
import { useNavigate } from 'react-router-dom';
import { useSessionTimeout } from './hooks/useSessionTimeout';
import { SessionTimeoutWarning } from './components/ui/SessionTimeoutWarning';

// Keep only the primary landing route skeleton eager; other routes use a
// compact generic layout placeholder so 15 secondary skeletons stay out of app-*.js.
import DashboardPageSkeleton from '@/components/skeletons/DashboardPageSkeleton';


// Lazy load shell and pages for code splitting using path aliases
const Layout = lazy(() => import('./components/Layout'));
const RoleSelectionPage = lazy(() => import('@/components/pages/RoleSelectionPage'));
const LoginPage = lazy(() => import('@/components/pages/LoginPage'));
const DashboardPage = lazy(() => import('@/components/pages/DashboardPage'));
const AttendancePage = lazy(() => import('@/components/pages/AttendancePage'));
const StudentsPage = lazy(() => import('@/components/pages/StudentsPage'));
const StudentDetailPage = lazy(() => import('@/components/pages/StudentDetailPage'));
const SchedulePage = lazy(() => import('@/components/pages/SchedulePage'));
const SettingsPage = lazy(() => import('@/components/pages/SettingsPage'));
const TasksPage = lazy(() => import('@/components/pages/TasksPage'));
const ReportPage = lazy(() => import('@/components/pages/ReportPage'));
const MassInputPage = lazy(() => import('@/components/pages/MassInputPage'));
const PortalLoginPage = lazy(() => import('@/components/pages/PortalLoginPage'));
// FIX: The lazy import for ParentPortalPage was failing because the component is a named export, not a default one.
// The import has been updated to correctly resolve the named export for React.lazy.
const ParentPortalPage = lazy(() => import('@/components/pages/ParentPortalPage').then(module => ({ default: module.ParentPortalPage })));
const AnalyticsPage = lazy(() => import('@/components/pages/AnalyticsPage'));
const AdminPage = lazy(() => import('@/components/pages/AdminPage'));
const ExtracurricularPage = lazy(() => import('@/components/pages/ExtracurricularPage'));
const NotFoundPage = lazy(() => import('@/components/pages/NotFoundPage'));
const BrankasPage = lazy(() => import('@/components/pages/BrankasPage'));
const PemulihanPage = lazy(() => import('@/components/pages/PemulihanPage'));

const BintangDashboardPage = lazy(() => import('@/components/pages/bintang/BintangDashboardPage'));
const PerangkatAjarPage = lazy(() => import('@/components/pages/perangkat-ajar/PerangkatAjarPage'));
const CbtDashboardPage = lazy(() => import('@/components/pages/cbt/CbtDashboardPage'));
const CbtStudentExamPage = lazy(() => import('@/components/pages/cbt/CbtStudentExamPage'));

const SimpleHelpCenter = lazy(() => import('./components/SimpleHelpCenter').then(m => ({ default: m.SimpleHelpCenter })));
const GlobalSearchModal = lazy(() => import('./components/SearchSystem').then(m => ({ default: m.GlobalSearchModal })));
const KeyboardShortcutsPanel = lazy(() => import('./components/advanced-features/KeyboardShortcutsPanel').then(m => ({ default: m.KeyboardShortcutsPanel })));

const LazyGlobalSearchModal: React.FC<{ onSelect: (result: { id: string; type: string }) => void }> = ({ onSelect }) => {
  const { isOpen } = useGlobalSearch();
  if (!isOpen) return null;
  return (
    <Suspense fallback={null}>
      <GlobalSearchModal onSelect={onSelect} />
    </Suspense>
  );
};

// Re-export preloadRoute from dedicated utility for backward compatibility
export { preloadRoute } from './utils/routePreloader';



// A wrapper for routes that require authentication.
// It shows a loader while checking the session, redirects to login if not authenticated,
// or renders the main Layout with the requested page.
const AppLoadingScreen = () => (
  <div className="flex items-center justify-center h-[100svh] bg-slate-50 dark:bg-slate-950">
    <div className="w-16 h-16 border-4 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
  </div>
);

const GenericPageSkeleton: React.FC = () => (
  <div className="w-full max-w-7xl mx-auto p-4 md:p-6 space-y-5 animate-pulse" aria-busy="true" aria-label="Memuat halaman">
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-7 w-48 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-72 max-w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
      <div className="h-10 w-28 rounded-xl bg-slate-200 dark:bg-slate-800 hidden sm:block" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="h-24 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      ))}
    </div>
    <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
  </div>
);

const SessionTimeoutManager: React.FC = () => {
  const { logout } = useAuth();
  const handleTimeoutLogout = React.useCallback(() => {
    void logout();
  }, [logout]);

  const { isWarningVisible, remainingSeconds, extendSession } = useSessionTimeout({
    onLogout: handleTimeoutLogout,
  });

  return (
    <SessionTimeoutWarning
      isOpen={isWarningVisible}
      remainingSeconds={remainingSeconds}
      onExtend={extendSession}
      onLogout={handleTimeoutLogout}
    />
  );
};

const AuthOnlyRoute = () => {
  const { session, loading } = useAuth();

  if (loading) {
    return <AppLoadingScreen />;
  }

  return session ? (
    <>
      <SessionTimeoutManager />
      <Suspense fallback={<AppLoadingScreen />}>
        <Outlet />
      </Suspense>
    </>
  ) : (
    <Navigate to="/guru-login" replace />
  );
};

const PrivateRoutes = () => {
  const { session, loading } = useAuth();

  if (loading) {
    return <AppLoadingScreen />;
  }

  // Suspense sits inside Layout so the header and bottom nav stay on screen
  // while a page chunk loads, instead of the whole shell being swapped out.
  return session ? (
    <Layout>
      <SessionTimeoutManager />
      <Suspense fallback={<RouteAwareFallback />}>
        <Outlet />
      </Suspense>
    </Layout>
  ) : (
    <Navigate to="/guru-login" replace />
  );
};

/**
 * Gates admin-only routes before their chunk is requested.
 *
 * AdminPage already redirects non-admins, but only after React.lazy has pulled
 * down its ~100KB bundle. Checking here keeps that off the wire entirely.
 * This is a UX guard, not the security boundary — RLS on the server is.
 */
const AdminRoutes = () => {
  const { isAdmin, loading } = useAuth();

  if (loading) {
    return <AppLoadingScreen />;
  }

  return isAdmin ? <Outlet /> : <Navigate to="/dashboard" replace />;
};

const RouteAwareFallback: React.FC = () => {
  const location = useLocation();
  if (location.pathname.startsWith('/dashboard')) {
    return <DashboardPageSkeleton />;
  }
  if (location.pathname === '/' || location.pathname.startsWith('/guru-login') || location.pathname.startsWith('/portal-login')) {
    return <AppLoadingScreen />;
  }
  return <GenericPageSkeleton />;
};

function App() {
  useClickSound();

  return (
    <AppProviders queryClient={queryClient}>
      {/* startTransition keeps the current page visible and responsive while
          the next one renders, instead of flashing a fallback. */}
      <BrowserRouter future={{ v7_startTransition: true }}>
        <AppContent />
      </BrowserRouter>
    </AppProviders>
  );
}
function AppContent() {
  const navigate = useNavigate();
  const [showHelp, setShowHelp] = React.useState(false);
  const [showShortcuts, setShowShortcuts] = React.useState(false);
  const { registerShortcut } = useKeyboardShortcuts();

  React.useEffect(() => {
    const postReloadPath = sessionStorage.getItem('post-reload-path');
    if (postReloadPath) {
      sessionStorage.removeItem('post-reload-path');
      navigate(postReloadPath, { replace: true });
    }
  }, [navigate]);

  // Extracted hooks
  const { handleSearch, handleSearchResult } = useAppSearch();

  React.useEffect(() => {
    registerShortcut({
      key: '?',
      description: 'Panel Pintasan',
      category: 'Umum',
      action: () => setShowShortcuts(prev => !prev),
      modifiers: ['shift']
    });
  }, [registerShortcut]);

  const location = useLocation();
  const isCbtExamRoute =
    location.pathname === '/cbt/ujian' || location.pathname.startsWith('/cbt/ujian/');

  React.useEffect(() => {
    if (isCbtExamRoute) return;
    window.dispatchEvent(new CustomEvent('app-check-sw-update'));
  }, [location.pathname, isCbtExamRoute]);

  React.useEffect(() => {
    const handleOpenHelp = () => setShowHelp(true);
    document.addEventListener('open-help-center', handleOpenHelp);
    return () => document.removeEventListener('open-help-center', handleOpenHelp);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    let stopScheduler: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      void Promise.all([
        import('./services/CleanupService'),
        import('./utils/dataBackup'),
      ]).then(([cleanupMod, backupMod]) => {
        if (cancelled) return;
        cleanupMod.startCleanupScheduler();
        stopScheduler = cleanupMod.stopCleanupScheduler;
        void backupMod.cleanupExpiredBackups();
      }).catch(() => undefined);
    }, 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopScheduler?.();
    };
  }, []);

  return (
    <>
      <SkipToMainContent />
      <GlobalSearchProvider onSearch={handleSearch}>
        <TourProvider>
          <div id="main-content" tabIndex={-1} className="outline-none" />
          <Suspense fallback={<RouteAwareFallback />}>
            <Routes>
            <Route path="/" element={<AsyncErrorBoundary context="RoleSelectionPage"><RoleSelectionPage /></AsyncErrorBoundary>} />
            <Route path="/guru-login" element={<AsyncErrorBoundary context="LoginPage"><LoginPage /></AsyncErrorBoundary>} />
            <Route path="/portal-login" element={<AsyncErrorBoundary context="PortalLoginPage"><PortalLoginPage /></AsyncErrorBoundary>} />
            <Route path="/portal/:studentId" element={<AsyncErrorBoundary context="ParentPortalPage"><ParentPortalPage /></AsyncErrorBoundary>} />
            <Route path="/cbt/ujian" element={<AsyncErrorBoundary context="CbtStudentExamPage"><CbtStudentExamPage /></AsyncErrorBoundary>} />

            <Route element={<PrivateRoutes />}>
              <Route path="/dashboard" element={<AsyncErrorBoundary context="DashboardPage"><DashboardPage /></AsyncErrorBoundary>} />
              <Route path="/absensi" element={<AsyncErrorBoundary context="AttendancePage"><AttendancePage /></AsyncErrorBoundary>} />
              <Route path="/siswa" element={<AsyncErrorBoundary context="StudentsPage"><StudentsPage /></AsyncErrorBoundary>} />
              <Route path="/brankas" element={<AsyncErrorBoundary context="BrankasPage"><BrankasPage /></AsyncErrorBoundary>} />
              <Route path="/siswa/:studentId" element={<AsyncErrorBoundary context="StudentDetailPage"><StudentDetailPage /></AsyncErrorBoundary>} />
              <Route path="/jadwal" element={<AsyncErrorBoundary context="SchedulePage"><SchedulePage /></AsyncErrorBoundary>} />
              <Route path="/jadwal-ph" element={<Navigate to="/jadwal?tab=ph" replace />} />
              <Route path="/pengaturan" element={<AsyncErrorBoundary context="SettingsPage"><SettingsPage /></AsyncErrorBoundary>} />
              <Route path="/tugas" element={<AsyncErrorBoundary context="TasksPage"><TasksPage /></AsyncErrorBoundary>} />
              <Route path="/input-massal" element={<AsyncErrorBoundary context="MassInputPage"><MassInputPage /></AsyncErrorBoundary>} />
              <Route path="/input-nilai-cepat" element={<Navigate to="/input-massal" replace />} />
              <Route path="/katrol-nilai" element={<Navigate to="/input-massal" replace />} />
              <Route path="/sampah" element={<Navigate to="/pemulihan?tab=trash" replace />} />
              <Route path="/riwayat" element={<Navigate to="/pemulihan?tab=history" replace />} />
              <Route path="/analytics" element={<AsyncErrorBoundary context="AnalyticsPage"><AnalyticsPage /></AsyncErrorBoundary>} />
              <Route path="/ekstrakurikuler" element={<AsyncErrorBoundary context="ExtracurricularPage"><ExtracurricularPage /></AsyncErrorBoundary>} />
              <Route path="/jurnal" element={<Navigate to="/jadwal?tab=jurnal" replace />} />

              <Route path="/pemulihan" element={<AsyncErrorBoundary context="PemulihanPage"><PemulihanPage /></AsyncErrorBoundary>} />
              <Route path="/bintang" element={<AsyncErrorBoundary context="BintangDashboardPage"><BintangDashboardPage /></AsyncErrorBoundary>} />
              <Route path="/modul-ajar" element={<Navigate to="/perangkat-ajar?mode=modul-ajar" replace />} />
              <Route path="/perangkat-ajar" element={<AsyncErrorBoundary context="PerangkatAjarPage"><PerangkatAjarPage /></AsyncErrorBoundary>} />
              <Route path="/prota-promes" element={<Navigate to="/perangkat-ajar?mode=prota-promes" replace />} />
              <Route path="/cbt" element={<AsyncErrorBoundary context="CbtDashboardPage"><CbtDashboardPage /></AsyncErrorBoundary>} />

              <Route element={<AdminRoutes />}>
                <Route path="/admin" element={<AsyncErrorBoundary context="AdminPage"><AdminPage /></AsyncErrorBoundary>} />
              </Route>
            </Route>

            {/* Report page requires auth but has no main layout */}
            <Route element={<AuthOnlyRoute />}>
              <Route path="/cetak-rapot/:studentId" element={<AsyncErrorBoundary context="ReportPage"><ReportPage /></AsyncErrorBoundary>} />
            </Route>

            <Route path="*" element={<AsyncErrorBoundary context="NotFoundPage"><NotFoundPage /></AsyncErrorBoundary>} />
          </Routes>
          </Suspense>

          {!isCbtExamRoute && <PwaPrompt />}
          {!isCbtExamRoute && <SWUpdateBanner />}
          <LazyGlobalSearchModal onSelect={handleSearchResult} />
          {showHelp && (
            <Suspense fallback={null}>
              <SimpleHelpCenter
                isOpen={showHelp}
                onClose={() => setShowHelp(false)}
              />
            </Suspense>
          )}
          {showShortcuts && (
            <Suspense fallback={null}>
              <KeyboardShortcutsPanel isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />
            </Suspense>
          )}
        </TourProvider>
      </GlobalSearchProvider>
    </>
  );
}

export default App;
