import React, { useEffect, useCallback, useRef, useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  HelpCircle,
  LogOutIcon,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';
import { useSound } from '../../hooks/useSound';
import { useHaptic } from '../../hooks/useHaptic';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useAccessibility } from '../ui/AccessibilityFeatures';
import {
  EASY_MODE_PATHS,
  SECTION_LABELS,
  SECTION_ORDER,
  type MenuSectionId,
} from '../navigation/menuRegistry';
import { AnimatePresence, MotionDiv } from '../ui/MotionComponents';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface MoreMenuItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section?: MenuSectionId;
}

interface MoreMenuBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  items: MoreMenuItem[];
}

const SWIPE_DISMISS_THRESHOLD = 72;

/**
 * More Menu Bottom Sheet Component
 * Features swipe-to-dismiss, sectioned destinations, mobile quick settings,
 * and a 2-step logout confirmation kept safely out of the sticky thumb zone.
 */
const MoreMenuBottomSheet: React.FC<MoreMenuBottomSheetProps> = ({
  isOpen,
  onClose,
  items,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { playClick } = useSound();
  const { triggerHaptic } = useHaptic();
  const { logout } = useAuth();
  const { theme, toggleTheme, isSystemTheme } = useTheme();
  const { isEasyMode, toggleEasyMode } = useAccessibility();
  const { shouldReduceMotion } = useReducedMotion();
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showAllEasyMenu, setShowAllEasyMenu] = useState(false);
  const [isConfirmingLogout, setIsConfirmingLogout] = useState(false);

  // Check if current path is active
  const isPathActive = (path: string) => {
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  // Easy Mode trims this sheet the same way it trims the desktop sidebar.
  // Without this, Easy Mode simplified navigation on desktop only — and most
  // teachers are on a phone.
  const isOutsideEasyMenu = items.some(
    (item) => !EASY_MODE_PATHS.has(item.href) && isPathActive(item.href),
  );

  const displayedItems = useMemo(() => {
    if (!isEasyMode || showAllEasyMenu || isOutsideEasyMenu) return items;
    return items.filter((item) => EASY_MODE_PATHS.has(item.href));
  }, [items, isEasyMode, showAllEasyMenu, isOutsideEasyMenu]);

  const groupedSections = useMemo(() => {
    const hasSectionMetadata = displayedItems.some((item) => Boolean(item.section));
    if (!hasSectionMetadata || (isEasyMode && !showAllEasyMenu && !isOutsideEasyMenu)) {
      return [{ id: 'all', label: null as string | null, items: displayedItems }];
    }

    const groups: Array<{ id: string; label: string | null; items: MoreMenuItem[] }> = SECTION_ORDER.map((sectionId) => ({
      id: sectionId,
      label: SECTION_LABELS[sectionId],
      items: displayedItems.filter((item) => item.section === sectionId),
    })).filter((group) => group.items.length > 0);

    const uncategorized = displayedItems.filter((item) => !item.section);
    if (uncategorized.length > 0) {
      groups.push({ id: 'other', label: 'Lainnya', items: uncategorized });
    }
    return groups;
  }, [displayedItems, isEasyMode, showAllEasyMenu, isOutsideEasyMenu]);

  // Reset transient state once the sheet is dismissed so the next open starts clean.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) {
      setShowAllEasyMenu(false);
      setIsConfirmingLogout(false);
      setDragOffset(0);
      setIsDragging(false);
    }
  }

  // Close handler - memoized to prevent stale closure
  const handleClose = useCallback(() => {
    playClick();
    triggerHaptic('light');
    onClose();
  }, [onClose, playClick, triggerHaptic]);

  // Prevent body scroll while preserving whatever overflow style existed before
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (isConfirmingLogout) {
          setIsConfirmingLogout(false);
        } else {
          handleClose();
        }
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, isConfirmingLogout, handleClose]);

  const handleDragStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    dragStartY.current = e.touches[0].clientY;
    setIsDragging(true);
  };

  const handleDragMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null || e.touches.length !== 1) return;
    const deltaY = Math.max(0, e.touches[0].clientY - dragStartY.current);
    setDragOffset(deltaY);
  };

  const handleDragEnd = () => {
    if (dragStartY.current === null) return;
    const shouldClose = dragOffset >= SWIPE_DISMISS_THRESHOLD;
    dragStartY.current = null;
    setIsDragging(false);
    setDragOffset(0);
    if (shouldClose) {
      handleClose();
    }
  };

  // Handle item click
  const handleItemClick = (href: string) => {
    playClick();
    triggerHaptic('medium');
    onClose();
    // Small delay to let animation start before navigation
    setTimeout(() => navigate(href), 50);
  };

  // Handle confirmed logout
  const handleConfirmLogout = async () => {
    playClick();
    triggerHaptic('medium');
    setIsConfirmingLogout(false);
    onClose();
    await logout();
    navigate('/', { replace: true });
  };

  const handleOpenHelp = () => {
    playClick();
    triggerHaptic('light');
    onClose();
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('open-help-center'));
    }, 60);
  };

  const themeLabel = isSystemTheme
    ? 'Otomatis'
    : theme === 'dark'
    ? 'Gelap'
    : 'Terang';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center pointer-events-none">
          {/* Backdrop */}
          <MotionDiv
            className="absolute inset-0 bg-black/50 backdrop-blur-sm pointer-events-auto"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            onClick={handleClose}
            onTouchEnd={(e) => {
              e.preventDefault();
              handleClose();
            }}
            aria-hidden="true"
          />

          {/* Bottom Sheet */}
          <MotionDiv
            ref={sheetRef}
            className="absolute bottom-0 left-0 right-0 z-[10001]
                      flex flex-col max-h-[85dvh]
                      bg-white dark:bg-slate-900 
                      rounded-t-3xl shadow-2xl 
                      border-t border-slate-200 dark:border-slate-700
                      pointer-events-auto"
            style={{
              paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)',
            }}
            initial={shouldReduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={shouldReduceMotion ? { opacity: 1 } : { y: dragOffset }}
            exit={shouldReduceMotion ? { opacity: 0 } : { y: '100%' }}
            transition={
              isDragging || shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.3, ease: [0.16, 1, 0.3, 1] }
            }
            role="dialog"
            aria-modal="true"
            aria-label="Menu Lainnya"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Swipeable Handle + Header Region */}
            <div
              className="touch-none shrink-0"
              onTouchStart={handleDragStart}
              onTouchMove={handleDragMove}
              onTouchEnd={handleDragEnd}
              onTouchCancel={handleDragEnd}
            >
              {/* Drag Handle (swipe down or tap to close) */}
              <button
                type="button"
                onClick={handleClose}
                className="w-full flex justify-center pt-3 pb-2 cursor-grab active:cursor-grabbing
                          hover:bg-slate-50 dark:hover:bg-slate-800/50 
                          transition-colors rounded-t-3xl"
                aria-label="Tutup menu"
              >
                <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-600 rounded-full" />
              </button>

              {/* Header */}
              <div className="px-6 pb-3 pt-1 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-lg font-bold text-slate-800 dark:text-white">
                  Menu Lainnya
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih menu atau pengaturan cepat
                </p>
              </div>
            </div>

            {/* Scrollable Body — flex-1 fills cleanly without magic vh subtraction */}
            <div className="flex-1 min-h-0 px-5 py-4 overflow-y-auto overscroll-contain space-y-5">
              {/* Mobile Quick Settings Strip (replaces crowded mobile header icons) */}
              <div className="sm:hidden">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 px-1">
                  Pengaturan Cepat
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      triggerHaptic('light');
                      toggleTheme();
                    }}
                    className="min-h-[48px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 active:scale-95 transition-all"
                    aria-label={`Ubah tema, saat ini ${themeLabel}`}
                  >
                    {isSystemTheme ? (
                      <Monitor className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                    ) : theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-brand-400" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500" />
                    )}
                    <span className="text-xs font-semibold leading-tight">{themeLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      triggerHaptic('light');
                      toggleEasyMode();
                    }}
                    aria-pressed={isEasyMode}
                    className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-xl border active:scale-95 transition-all ${
                      isEasyMode
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-900/40 dark:border-emerald-700 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-200'
                    }`}
                    aria-label={isEasyMode ? 'Nonaktifkan Mode Mudah' : 'Aktifkan Mode Mudah'}
                  >
                    <Eye className="w-4 h-4" />
                    <span className="text-xs font-semibold leading-tight">Mode Mudah</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenHelp}
                    className="min-h-[48px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 active:scale-95 transition-all"
                    aria-label="Pusat Bantuan dan Tutorial"
                  >
                    <HelpCircle className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                    <span className="text-xs font-semibold leading-tight">Bantuan</span>
                  </button>
                </div>
              </div>

              {/* Grouped Menu Sections */}
              {groupedSections.map((group) => (
                <section key={group.id} aria-label={group.label || 'Daftar Menu'}>
                  {group.label && (
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2.5 px-1">
                      {group.label}
                    </h4>
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    {group.items.map((item) => {
                      const isActive = isPathActive(item.href);
                      return (
                        <button
                          key={item.href}
                          type="button"
                          onClick={() => handleItemClick(item.href)}
                          className={`flex flex-col items-center justify-center gap-2.5 p-3.5 rounded-2xl
                                    transition-all duration-200 
                                    active:scale-95
                                    focus-visible:outline-none 
                                    focus-visible:ring-2 focus-visible:ring-emerald-500/60 
                                    focus-visible:ring-offset-2 ${
                                      isActive
                                        ? 'bg-emerald-50 dark:bg-emerald-500/20 ring-2 ring-emerald-500/50'
                                        : 'bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700'
                                    }`}
                          style={{ minHeight: '88px' }}
                          aria-current={isActive ? 'page' : undefined}
                        >
                          {/* Icon Container */}
                          <div
                            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform ${
                              isActive
                                ? 'bg-gradient-to-br from-emerald-500 to-emerald-600 shadow-lg shadow-emerald-500/30 scale-105'
                                : 'bg-white dark:bg-slate-700'
                            }`}
                          >
                            <item.icon
                              className={`w-5 h-5 ${
                                isActive ? 'text-white' : 'text-slate-600 dark:text-slate-400'
                              }`}
                            />
                          </div>

                          {/* Label */}
                          <span
                            className={`text-sm text-center leading-tight ${
                              isActive
                                ? 'font-bold text-emerald-700 dark:text-emerald-200'
                                : 'font-semibold text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              {/* Escape hatch: Easy Mode hides menus, it must never strand them. */}
              {isEasyMode && !isOutsideEasyMenu && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    triggerHaptic('light');
                    setShowAllEasyMenu((isShown) => !isShown);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
                  aria-expanded={showAllEasyMenu}
                >
                  {showAllEasyMenu ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  {showAllEasyMenu ? 'Tampilkan menu utama' : 'Tampilkan semua menu'}
                </button>
              )}

              {/* Account / Logout Section — tucked at the bottom of scroll body with 2-step confirmation */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                {!isConfirmingLogout ? (
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      triggerHaptic('light');
                      setIsConfirmingLogout(true);
                    }}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl
                              text-red-600 dark:text-red-400
                              hover:bg-red-50 dark:hover:bg-red-500/10
                              font-semibold text-sm
                              transition-colors duration-150
                              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60
                              flex items-center justify-center gap-2"
                  >
                    <LogOutIcon className="w-4 h-4" />
                    Keluar Akun
                  </button>
                ) : (
                  <div
                    role="alertdialog"
                    aria-label="Konfirmasi keluar akun"
                    className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 space-y-3"
                  >
                    <p className="text-sm font-semibold text-red-800 dark:text-red-200 text-center">
                      Yakin ingin keluar dari Portal Guru?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          setIsConfirmingLogout(false);
                        }}
                        className="min-h-[44px] py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold active:scale-95 transition-all"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmLogout}
                        className="min-h-[44px] py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold active:scale-95 transition-all flex items-center justify-center gap-1.5"
                      >
                        <LogOutIcon className="w-4 h-4" />
                        Ya, Keluar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Safe Footer — only Tutup sits in the primary bottom thumb zone */}
            <div className="shrink-0 px-5 pt-2.5 pb-1 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
              <button
                type="button"
                onClick={handleClose}
                className="w-full min-h-[48px] py-3 rounded-xl
                          bg-slate-100 dark:bg-slate-800 
                          hover:bg-slate-200 dark:hover:bg-slate-700
                          active:bg-slate-300 dark:active:bg-slate-600
                          text-slate-700 dark:text-slate-300 
                          font-semibold text-sm
                          transition-colors duration-150
                          focus-visible:outline-none focus-visible:ring-2 
                          focus-visible:ring-emerald-500/60
                          select-none"
              >
                Tutup
              </button>
            </div>
          </MotionDiv>
        </div>
      )}
    </AnimatePresence>
  );
};

export default MoreMenuBottomSheet;
export type { MoreMenuItem };

