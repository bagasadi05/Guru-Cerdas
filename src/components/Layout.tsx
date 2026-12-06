import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePushSubscriptionSync } from '../hooks/useScheduleNotifications';
import { usePushClickNavigation } from '../hooks/usePushClickNavigation';
import { useAuth } from '../hooks/useAuth';
import PageTransition from './ui/PageTransition';
import { useOnboarding } from '../hooks/useOnboarding';
import { SearchTrigger } from './SearchTrigger';
import { SkipLinks } from './AccessibilityComponents';
import { UploadProgressIndicator } from './ui/PerformanceIndicators';
import { OfflineBanner } from './OfflineBanner';
import { InteractiveTutorialProvider } from './ui/InteractiveTutorial';
import { useParentMessageNotifications } from '../hooks/useParentMessageNotifications';
import PullToRefresh from './ui/PullToRefresh';
import { useQueryClient } from '@tanstack/react-query';
import { setNavigationInProgress } from '../utils/navigationState';
import { prefetchRoutesWhenIdle } from '../utils/routePreloader';
import { useQueuedGradeSync } from '../hooks/useQueuedGradeSync';

// Enhanced Mobile Navigation Components
import { useOrientation } from '../hooks/useOrientation';
import EnhancedMobileBottomNav from './mobile/EnhancedMobileBottomNav';
import LandscapeSideRail from './mobile/LandscapeSideRail';
import { getMobileNavItems } from './mobile/mobileNavConfig';
import DashboardSidebar from './navigation/DashboardSidebar';
import { getDashboardMoreMenuItems, getPageTitleForPath } from './navigation/dashboardMenuConfig';
import { ShellHeaderActions } from './layout/ShellHeaderActions';

// ── Lazy-loaded UI overlays ──
// These are only needed post-interaction (tour, tutorial, more menu sheet).
// Lazy-loading keeps them out of the app-shell parse cost.
const MoreMenuBottomSheet = React.lazy(() => import('./mobile/MoreMenuBottomSheet'));
const OnboardingTour = React.lazy(() =>
  import('./ui/OnboardingTour').then((m) => ({ default: m.OnboardingTour })),
);
const TutorialPicker = React.lazy(() =>
  import('./ui/InteractiveTutorial').then((m) => ({ default: m.TutorialPicker })),
);


const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userRole, isAdmin } = useAuth();
  usePushSubscriptionSync(user?.id);
  useQueuedGradeSync();
  const { showTour, endTour } = useOnboarding();

  const [isTutorialOpen, setIsTutorialOpen] = useState(false);

  useEffect(() => {
    const handleOpenTutorial = () => setIsTutorialOpen(true);
    document.addEventListener('open-tutorial-picker', handleOpenTutorial);
    return () => document.removeEventListener('open-tutorial-picker', handleOpenTutorial);
  }, []);

  const dynamicMoreMenuItems = useMemo(() => {
    return getDashboardMoreMenuItems({ isAdmin, role: userRole });
  }, [isAdmin, userRole]);

  const dynamicMobileNavItems = useMemo(() => {
    return getMobileNavItems(userRole);
  }, [userRole]);

  // Warm up the bottom-nav pages after first paint so switching menus
  // renders from cache instead of waiting on a chunk download.
  useEffect(() => {
    return prefetchRoutesWhenIdle(dynamicMobileNavItems.map((item) => item.href));
  }, [dynamicMobileNavItems]);

  // Listen for real-time parent messages and show notifications
  useParentMessageNotifications();

  // Pull-to-refresh handler
  const queryClient = useQueryClient();
  const handleRefresh = useCallback(async () => {
    await queryClient.invalidateQueries({ type: 'active' });
  }, [queryClient]);

  // Enhanced Mobile Navigation Hooks
  const { isLandscape } = useOrientation();

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(max-width: 1023px)').matches;
    }
    return false;
  });
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [hasOpenedMoreMenu, setHasOpenedMoreMenu] = useState(false);

  const toggleMoreMenu = useCallback(() => {
    setHasOpenedMoreMenu(true);
    setIsMoreMenuOpen((prev) => !prev);
  }, []);

  // Track screen size for mobile navbar visibility using matchMedia (perfect sync with CSS)
  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    const checkMobile = (e: MediaQueryListEvent | MediaQueryList) => {
      setIsMobile(e.matches);
    };
    
    // Initial check
    checkMobile(mediaQuery);
    
    // Event listener
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', checkMobile);
      return () => mediaQuery.removeEventListener('change', checkMobile);
    } else {
      // Fallback for older browsers
      mediaQuery.addListener(checkMobile);
      return () => mediaQuery.removeListener(checkMobile);
    }
  }, []);

  useEffect(() => {
    // Mobile state updated
  }, [isMobile]);



  const location = useLocation();
  const mobilePageTitle = useMemo(() => getPageTitleForPath(location.pathname), [location.pathname]);

  useEffect(() => {
    setNavigationInProgress(300);
    // Blur any active element on navigation to dismiss visual keyboard
    if (document.activeElement && 'blur' in document.activeElement) {
      (document.activeElement as HTMLElement).blur();
    }
    // Force cleanup keyboard classes on navigation
    document.body.classList.remove('keyboard-visible');
    document.body.classList.remove('keyboard-hide-fab');
  }, [location.pathname]);

  return (
    <div className="flex h-[100svh] overflow-hidden bg-slate-50 dark:bg-slate-950/50">
      {/* Accessibility: Skip Links */}
      <SkipLinks />

      {/* Onboarding Tour managed globally via TourProvider */}

      {/* Mobile sidebar overlay */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-overlay lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Desktop sidebar - hidden on mobile */}
      <div
        className={`fixed lg:static inset-y-0 left-0 z-modal transform transition-transform duration-300 lg:translate-x-0 pb-20 lg:pb-0 ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${isMobileSidebarOpen ? 'block' : 'hidden lg:block'}`}
        id="main-navigation"
        role="navigation"
        aria-label="Main navigation"
      >
        <DashboardSidebar
          isAdmin={isAdmin}
          onLinkClick={() => setIsMobileSidebarOpen(false)}
        />
      </div>

      <div className="flex flex-col flex-1 w-full overflow-hidden relative z-10">
        {/* Header */}
        <header
          className="shrink-0 flex items-center justify-between px-4 lg:px-8 sticky top-0 z-sticky transition-all duration-300"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          role="banner"
        >
          <div className="absolute inset-0 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl border-b border-white/20 dark:border-white/5 shadow-sm"></div>

          <div className="relative z-10 flex items-center gap-3 w-full h-16 lg:h-20">
            {/* Desktop/tablet search bar */}
            <div id="search" className="hidden sm:block">
              <SearchTrigger className="hidden sm:flex" />
            </div>

            {/* Mobile active page title — gives instant orientation on small viewports */}
            <div className="sm:hidden min-w-0 flex-1 pr-1">
              <span className="block truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                {mobilePageTitle}
              </span>
            </div>

            <ShellHeaderActions
              user={user}
              onOpenTutorial={() => setIsTutorialOpen(true)}
            />
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 overflow-hidden"
          style={
            isMobile && isLandscape
              ? { paddingLeft: 'calc(4rem + env(safe-area-inset-left, 0px))' }
              : undefined
          }
          role="main"
        >
          <PullToRefresh
            onRefresh={handleRefresh}
            className="h-full mobile-content-safe lg:pb-6 px-4 lg:px-8 pt-4 lg:pt-6"
          >
            <div className="max-w-7xl mx-auto h-full">
              <PageTransition transitionKey={location.pathname}>
                {children}
              </PageTransition>
            </div>
          </PullToRefresh>
        </main>

        {/* Enhanced Mobile Navigation — rendered via portal to escape overflow/transform stacking contexts */}
        {isMobile && createPortal(
          <>
            {hasOpenedMoreMenu && (
              <Suspense fallback={null}>
                <MoreMenuBottomSheet
                  isOpen={isMoreMenuOpen}
                  onClose={() => setIsMoreMenuOpen(false)}
                  items={dynamicMoreMenuItems}
                />
              </Suspense>
            )}

            {!isLandscape && (
              <EnhancedMobileBottomNav
                moreMenuItems={dynamicMoreMenuItems}
                navItems={dynamicMobileNavItems}
                isMoreMenuOpen={isMoreMenuOpen}
                onMoreMenuToggle={toggleMoreMenu}
              />
            )}

            {isLandscape && (
              <LandscapeSideRail
                navItems={dynamicMobileNavItems}
                moreMenuItems={dynamicMoreMenuItems}
                isMoreMenuOpen={isMoreMenuOpen}
                onMoreMenuToggle={toggleMoreMenu}
              />
            )}
          </>,
          document.body
        )}
      </div>

      {/* Offline Status & Sync Banner */}
      <OfflineBanner />

      {/* Upload Progress Indicator - Floating */}
      <UploadProgressIndicator />

      {/* Tutorial Picker Modal — lazy, only loaded when user opens it */}
      {isTutorialOpen && (
        <Suspense fallback={null}>
          <TutorialPicker
            isOpen={isTutorialOpen}
            onClose={() => setIsTutorialOpen(false)}
          />
        </Suspense>
      )}

      {/* Onboarding Tour Overlay — lazy, only loaded for tour */}
      {showTour && (
        <Suspense fallback={null}>
          <OnboardingTour isOpen={showTour} onComplete={endTour} />
        </Suspense>
      )}
    </div>
  );
};

const LayoutWithTutorial: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  usePushClickNavigation();

  return (
    <InteractiveTutorialProvider onNavigate={(path) => navigate(path)}>
      <Layout>{children}</Layout>
    </InteractiveTutorialProvider>
  );
};

export default LayoutWithTutorial;
