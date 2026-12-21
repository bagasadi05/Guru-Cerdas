import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardCheck, HelpCircle, Star, X } from 'lucide-react';
import {
    BarChartIcon,
    BookOpenIcon,
    CalendarIcon,
    ClockIcon,
    FileTextIcon,
    HomeIcon,
    LogoutIcon,
    MoreHorizontalIcon,
    SendIcon,
    SettingsIcon,
    ShieldAlertIcon,
} from '../../Icons';
import { MotionDiv } from '../../ui/MotionComponents';
import ThemeToggle from '../../ui/ThemeToggle';
import { getStudentAvatar } from '../../../utils/avatarUtils';
import type { PortalMoreSection, PortalPrimaryTab, PortalStudentInfo } from './types';

export interface PortalNavMeta {
    value: PortalPrimaryTab;
    label: string;
    shortLabel: string;
    description: string;
    icon: React.ElementType;
}

export const PORTAL_PRIMARY_TABS: PortalNavMeta[] = [
    { value: 'beranda', label: 'Beranda', shortLabel: 'Beranda', description: 'Ringkasan utama siswa', icon: HomeIcon },
    { value: 'perkembangan', label: 'Perkembangan', shortLabel: 'Nilai', description: 'Nilai dan capaian belajar', icon: BarChartIcon },
    { value: 'kehadiran', label: 'Kehadiran', shortLabel: 'Absen', description: 'Rekap presensi semester', icon: ClockIcon },
    { value: 'bintang', label: 'Rapor BINTANG', shortLabel: 'Bintang', description: 'Karakter & Kedisiplinan', icon: Star },
    { value: 'komunikasi', label: 'Komunikasi', shortLabel: 'Pesan', description: 'Pesan dengan guru', icon: SendIcon },
];

export const PORTAL_MOBILE_PRIMARY_TABS: PortalNavMeta[] = [
    PORTAL_PRIMARY_TABS[0], // Beranda
    PORTAL_PRIMARY_TABS[1], // Nilai
    PORTAL_PRIMARY_TABS[2], // Absen
    PORTAL_PRIMARY_TABS[4], // Pesan
];

export const PORTAL_MORE_SECTION_ITEMS: Array<{
    section: PortalMoreSection;
    label: string;
    description: string;
    icon: React.ElementType;
}> = [
    { section: 'tugas', label: 'Tugas & PR', description: 'Daftar tugas aktif & tenggat', icon: BookOpenIcon },
    { section: 'jadwal', label: 'Jadwal & ASH', description: 'Jadwal pelajaran & asesmen', icon: CalendarIcon },
    { section: 'perilaku', label: 'Catatan Perilaku', description: 'Kedisiplinan & poin karakter', icon: ShieldAlertIcon },
    { section: 'dokumen', label: 'Dokumen & Rapor', description: 'Laporan dan unduhan PDF', icon: FileTextIcon },
];

export function getPortalPageMeta(activeTab: PortalPrimaryTab, activeMoreSection: PortalMoreSection): { label: string; description: string } {
    if (activeTab === 'lainnya') {
        const found = PORTAL_MORE_SECTION_ITEMS.find((i) => i.section === activeMoreSection);
        if (found) return { label: found.label, description: found.description };
        return { label: 'Layanan Lain', description: 'Tugas, jadwal, perilaku, dan dokumen' };
    }
    const tab = PORTAL_PRIMARY_TABS.find((t) => t.value === activeTab);
    return tab
        ? { label: tab.label, description: tab.description }
        : { label: 'Beranda', description: 'Ringkasan utama siswa' };
}

// ============================================
// 1. DESKTOP SIDEBAR (Exact Portal Guru DashboardSidebar Design)
// ============================================

interface PortalSidebarProps {
    student: PortalStudentInfo;
    activeTab: PortalPrimaryTab;
    activeMoreSection: PortalMoreSection;
    unreadMessagesCount: number;
    attentionCount: number;
    onSelectTab: (tab: PortalPrimaryTab) => void;
    onSelectMoreSection: (section: PortalMoreSection) => void;
    onOpenCbt: () => void;
    onOpenSettings: () => void;
    onOpenTutorial?: () => void;
    onRequestLogout: () => void;
}

export const PortalSidebar: React.FC<PortalSidebarProps> = ({
    student,
    activeTab,
    activeMoreSection,
    unreadMessagesCount,
    attentionCount,
    onSelectTab,
    onSelectMoreSection,
    onOpenCbt,
    onOpenSettings,
    onOpenTutorial,
    onRequestLogout,
}) => {
    const avatarSrc = getStudentAvatar(student.avatar_url, student.gender, student.id, student.name);
    const initial = (student.name?.trim()?.[0] || 'S').toUpperCase();

    return (
        <aside className="relative w-72 h-full flex-shrink-0 p-4 font-sans">
            <div className="h-full rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden relative">
                <div className="relative z-10 flex flex-col h-full p-5">
                    {/* Brand Header — Identical to Portal Guru */}
                    <div className="flex items-center gap-4 px-2 mb-6 mt-2">
                        <div className="relative shrink-0">
                            <img
                                src="/logo_sekolah.png"
                                alt="Logo MI Al Irsyad"
                                className="relative w-12 h-12 object-contain drop-shadow-md"
                            />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-lg font-bold tracking-wide text-slate-800 dark:text-white uppercase font-serif truncate">
                                MI Al Irsyad
                            </h1>
                            <p className="text-xxs font-medium text-emerald-600 dark:text-emerald-400 tracking-[0.18em] uppercase opacity-85">
                                PORTAL SISWA
                            </p>
                        </div>
                    </div>

                    {/* Student Profile Card — Mirrors Portal Guru Profile Card */}
                    <div className="mb-5 p-1 rounded-2xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 relative overflow-hidden">
                        <div className="flex items-center gap-3 p-3 relative z-10">
                            <div className="relative shrink-0">
                                {avatarSrc ? (
                                    <img
                                        className="relative h-10 w-10 rounded-full object-cover border-2 border-white dark:border-white/20 shadow-md"
                                        src={avatarSrc}
                                        alt={student.name || 'Foto siswa'}
                                    />
                                ) : (
                                    <div
                                        className="relative h-10 w-10 rounded-full bg-emerald-600 text-white font-bold text-sm flex items-center justify-center border-2 border-white dark:border-white/20 shadow-md"
                                        aria-hidden="true"
                                    >
                                        {initial}
                                    </div>
                                )}
                            </div>
                            <div className="overflow-hidden">
                                <p className="font-semibold text-sm text-slate-800 dark:text-white truncate">
                                    {student.name}
                                </p>
                                <p className="text-xxs text-slate-500 dark:text-slate-400 truncate">
                                    Kelas {student.classes?.name || '-'}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Sectioned Vertical Navigation */}
                    <nav
                        id="navigation"
                        className="flex-1 space-y-5 overflow-y-auto scrollbar-hide pr-1"
                        aria-label="Navigasi Portal Siswa"
                    >
                        {/* Section 1: Menu Utama */}
                        <div>
                            <p className="px-4 pb-2 text-xxs font-medium uppercase tracking-[0.18em] text-slate-500/80 dark:text-slate-500/70">
                                Menu Utama
                            </p>
                            <div className="space-y-1">
                                {PORTAL_PRIMARY_TABS.map((item) => {
                                    const isActive = activeTab === item.value;
                                    const badge =
                                        item.value === 'komunikasi' && unreadMessagesCount > 0
                                            ? { count: unreadMessagesCount, tone: 'bg-rose-500' }
                                            : item.value === 'beranda' && attentionCount > 0
                                                ? { count: attentionCount, tone: 'bg-amber-500' }
                                                : null;

                                    return (
                                        <button
                                            key={item.value}
                                            type="button"
                                            onClick={() => onSelectTab(item.value)}
                                            aria-current={isActive ? 'page' : undefined}
                                            className={`relative flex items-center w-full gap-3 px-4 py-3 min-h-[44px] rounded-xl transition-all duration-300 group overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900 ${
                                                isActive
                                                    ? 'text-white shadow-lg shadow-emerald-500/20'
                                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
                                            }`}
                                        >
                                            {isActive && (
                                                <MotionDiv
                                                    layoutId="activePortalSidebarPill"
                                                    className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-emerald-600 z-0"
                                                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                                />
                                            )}
                                            {isActive && (
                                                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white/50 rounded-r-full blur-[1px]" />
                                            )}
                                            <item.icon
                                                className={`w-5 h-5 relative z-10 shrink-0 transition-transform duration-300 ${
                                                    isActive
                                                        ? 'scale-110 text-white'
                                                        : 'group-hover:scale-110 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                                                }`}
                                            />
                                            <span className={`relative z-10 text-sm tracking-wide truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                                                {item.label}
                                            </span>
                                            {badge && (
                                                <span
                                                    className={`relative z-10 ml-auto rounded-full px-2 py-0.5 text-xxs font-bold text-white shadow-sm ${
                                                        isActive ? 'bg-white/25' : badge.tone
                                                    }`}
                                                >
                                                    {badge.count > 9 ? '9+' : badge.count}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Section 2: Ujian & Layanan */}
                        <div className="pt-4 border-t border-slate-200/70 dark:border-white/5">
                            <p className="px-4 pb-2 text-xxs font-medium uppercase tracking-[0.18em] text-slate-500/80 dark:text-slate-500/70">
                                Ujian & Layanan
                            </p>
                            <div className="space-y-1">
                                {/* CBT / Ujian Online — Direct Entry */}
                                <button
                                    type="button"
                                    onClick={onOpenCbt}
                                    className="relative flex items-center w-full gap-3 px-4 py-3 min-h-[44px] rounded-xl text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-all duration-200 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                                >
                                    <ClipboardCheck className="w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                    <span className="text-sm font-semibold tracking-wide truncate">
                                        Ujian Online (CBT)
                                    </span>
                                </button>

                                {PORTAL_MORE_SECTION_ITEMS.map((item) => {
                                    const isActive = activeTab === 'lainnya' && activeMoreSection === item.section;
                                    return (
                                        <button
                                            key={item.section}
                                            type="button"
                                            onClick={() => onSelectMoreSection(item.section)}
                                            aria-current={isActive ? 'page' : undefined}
                                            className={`relative flex items-center w-full gap-3 px-4 py-3 min-h-[44px] rounded-xl transition-all duration-300 group overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900 ${
                                                isActive
                                                    ? 'text-white shadow-lg shadow-emerald-500/20'
                                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
                                            }`}
                                        >
                                            {isActive && (
                                                <MotionDiv
                                                    layoutId="activePortalSidebarPill"
                                                    className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-emerald-600 z-0"
                                                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                                />
                                            )}
                                            {isActive && (
                                                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white/50 rounded-r-full blur-[1px]" />
                                            )}
                                            <item.icon
                                                className={`w-5 h-5 relative z-10 shrink-0 transition-transform duration-300 ${
                                                    isActive
                                                        ? 'scale-110 text-white'
                                                        : 'group-hover:scale-110 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                                                }`}
                                            />
                                            <span className={`relative z-10 text-sm tracking-wide truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                                                {item.label}
                                            </span>
                                        </button>
                                    );
                                })}

                                <button
                                    type="button"
                                    onClick={onOpenSettings}
                                    className="relative flex items-center w-full gap-3 px-4 py-3 min-h-[44px] rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-all duration-200 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                                >
                                    <SettingsIcon className="w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:text-emerald-600 dark:group-hover:text-emerald-400" />
                                    <span className="text-sm font-medium tracking-wide truncate">
                                        Pengaturan Akun
                                    </span>
                                </button>

                                {onOpenTutorial && (
                                    <button
                                        type="button"
                                        onClick={onOpenTutorial}
                                        className="relative flex items-center w-full gap-3 px-4 py-3 min-h-[44px] rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-all duration-200 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                                    >
                                        <HelpCircle className="w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:text-emerald-600 dark:group-hover:text-emerald-400" />
                                        <span className="text-sm font-medium tracking-wide truncate">
                                            Panduan Wali Murid
                                        </span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </nav>

                    {/* Footer Logout Button — Mirrors Portal Guru */}
                    <div className="mt-auto pt-4 border-t border-slate-200 dark:border-white/5">
                        <button
                            type="button"
                            onClick={onRequestLogout}
                            className="flex items-center w-full gap-3 px-4 py-3 min-h-[44px] text-slate-500 dark:text-slate-400 rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-all duration-300 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
                        >
                            <LogoutIcon className="w-5 h-5 transition-transform group-hover:-translate-x-1" />
                            <span className="text-sm font-medium">Keluar Portal</span>
                        </button>
                    </div>
                </div>
            </div>
        </aside>
    );
};

// ============================================
// 2. MOBILE BOTTOM NAV (Exact EnhancedMobileBottomNav Design via createPortal)
// ============================================

interface PortalMobileBottomNavProps {
    activeTab: PortalPrimaryTab;
    unreadMessagesCount: number;
    attentionCount: number;
    isMoreMenuOpen: boolean;
    onSelectTab: (tab: PortalPrimaryTab) => void;
    onToggleMoreMenu: () => void;
}

export const PortalMobileBottomNav: React.FC<PortalMobileBottomNavProps> = ({
    activeTab,
    unreadMessagesCount,
    attentionCount,
    isMoreMenuOpen,
    onSelectTab,
    onToggleMoreMenu,
}) => {
    const isMoreActive = activeTab === 'bintang' || activeTab === 'lainnya';
    const isMoreHighlighted = isMoreMenuOpen || isMoreActive;

    const navContent = (
        <nav
            className="mobile-bottom-nav fixed bottom-0 left-0 right-0 w-full z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-[0_-2px_10px_rgba(0,0,0,0.1)] dark:shadow-[0_-2px_10px_rgba(0,0,0,0.4)]"
            style={{
                minHeight: '64px',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
            role="navigation"
            aria-label="Navigasi Mobile Portal Siswa"
        >
            <div className="flex items-center justify-around px-3 pt-1.5">
                {PORTAL_MOBILE_PRIMARY_TABS.map((item) => {
                    const isActive = activeTab === item.value && !isMoreMenuOpen;
                    const badgeCount =
                        item.value === 'komunikasi'
                            ? unreadMessagesCount
                            : item.value === 'beranda'
                                ? attentionCount
                                : 0;
                    const badgeTone = item.value === 'komunikasi' ? 'bg-rose-500' : 'bg-amber-500';

                    return (
                        <button
                            key={item.value}
                            type="button"
                            onClick={() => onSelectTab(item.value)}
                            className="flex flex-col items-center justify-center gap-1 relative touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 focus-visible:ring-offset-2 rounded-xl transition-all duration-200 cursor-pointer"
                            style={{ minWidth: '60px', minHeight: '52px' }}
                            aria-label={item.label}
                            aria-current={isActive ? 'page' : undefined}
                        >
                            {isActive && (
                                <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-6 h-[3px] bg-emerald-500 dark:bg-emerald-400 rounded-full shadow-[0_1px_4px_rgba(16,185,129,0.4)]" />
                            )}

                            <div
                                className={`relative p-1.5 rounded-xl transition-all duration-300 ${
                                    isActive
                                        ? 'bg-emerald-500/10 dark:bg-emerald-500/15 scale-105'
                                        : 'bg-transparent hover:bg-slate-100/50 dark:hover:bg-slate-800/30'
                                }`}
                                style={{ marginTop: '4px' }}
                            >
                                <item.icon
                                    className={`w-5 h-5 transition-colors duration-200 ${
                                        isActive
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                />
                                {badgeCount > 0 && (
                                    <span
                                        className={`absolute -top-1 -right-1.5 h-4 min-w-4 px-1 rounded-full ${badgeTone} text-xxs leading-none font-bold text-white flex items-center justify-center shadow-sm`}
                                    >
                                        {badgeCount > 9 ? '9+' : badgeCount}
                                    </span>
                                )}
                            </div>

                            <span
                                className={`text-xxs leading-4 transition-colors duration-200 ${
                                    isActive
                                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                        : 'font-medium text-slate-600 dark:text-slate-400'
                                }`}
                            >
                                {item.shortLabel}
                            </span>
                        </button>
                    );
                })}

                {/* More Button */}
                <button
                    type="button"
                    onClick={onToggleMoreMenu}
                    className="flex flex-col items-center justify-center gap-0.5 relative touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 focus-visible:ring-offset-2 rounded-xl transition-all duration-200 cursor-pointer"
                    style={{ minWidth: '60px', minHeight: '52px' }}
                    aria-label="Menu lainnya"
                    aria-expanded={isMoreMenuOpen}
                    aria-haspopup="dialog"
                    aria-current={isMoreActive ? 'page' : undefined}
                >
                    {isMoreHighlighted && (
                        <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-6 h-[3px] bg-emerald-500 dark:bg-emerald-400 rounded-full shadow-[0_1px_4px_rgba(16,185,129,0.4)]" />
                    )}

                    <div
                        className={`p-1.5 rounded-xl transition-all duration-300 ${
                            isMoreHighlighted
                                ? 'bg-emerald-500/10 dark:bg-emerald-500/15 scale-105'
                                : 'bg-transparent hover:bg-slate-100/50 dark:hover:bg-slate-800/30'
                        }`}
                        style={{ marginTop: '4px' }}
                    >
                        <MoreHorizontalIcon
                            className={`w-5 h-5 transition-colors duration-200 ${
                                isMoreHighlighted
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                            }`}
                        />
                    </div>

                    <span
                        className={`text-xxs leading-4 transition-colors duration-200 ${
                            isMoreHighlighted
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : 'font-medium text-slate-600 dark:text-slate-400'
                        }`}
                    >
                        Lainnya
                    </span>
                </button>
            </div>
        </nav>
    );

    return typeof document !== 'undefined' ? createPortal(navContent, document.body) : navContent;
};

// ============================================
// 3. MOBILE MORE BOTTOM SHEET (Exact MoreMenuBottomSheet Design + 2-Step Logout)
// ============================================

interface PortalMoreBottomSheetProps {
    isOpen: boolean;
    activeTab: PortalPrimaryTab;
    activeMoreSection: PortalMoreSection;
    onClose: () => void;
    onSelectTab: (tab: PortalPrimaryTab) => void;
    onSelectMoreSection: (section: PortalMoreSection) => void;
    onOpenCbt: () => void;
    onOpenSettings: () => void;
    onOpenTutorial?: () => void;
    onConfirmLogout: () => void;
}

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

function useModalFocusLock(
    isOpen: boolean,
    containerRef: React.RefObject<HTMLDivElement | null>,
    onEscape: () => void
) {
    useEffect(() => {
        if (!isOpen) return;
        const previousActive = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const container = containerRef.current;
        const getFocusable = () => (
            container
                ? Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
                    .filter((el) => el.offsetParent !== null)
                : []
        );

        const rafId = window.requestAnimationFrame(() => {
            const focusable = getFocusable();
            if (focusable.length > 0) {
                focusable[0].focus();
            } else {
                container?.focus();
            }
        });

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onEscape();
                return;
            }
            if (e.key !== 'Tab') return;
            const focusable = getFocusable();
            if (focusable.length === 0) {
                e.preventDefault();
                return;
            }
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement as HTMLElement | null;
            if (e.shiftKey) {
                if (!active || active === first || !container?.contains(active)) {
                    e.preventDefault();
                    last.focus();
                }
            } else if (!active || active === last || !container?.contains(active)) {
                e.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.cancelAnimationFrame(rafId);
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
            previousActive?.focus();
        };
    }, [isOpen, containerRef, onEscape]);
}

export const PortalMoreBottomSheet: React.FC<PortalMoreBottomSheetProps> = ({
    isOpen,
    activeTab,
    activeMoreSection,
    onClose,
    onSelectTab,
    onSelectMoreSection,
    onOpenCbt,
    onOpenSettings,
    onOpenTutorial,
    onConfirmLogout,
}) => {
    const [confirmingLogout, setConfirmingLogout] = useState(false);
    const sheetRef = useRef<HTMLDivElement>(null);

    const handleClose = useCallback(() => {
        setConfirmingLogout(false);
        onClose();
    }, [onClose]);

    useModalFocusLock(isOpen, sheetRef, handleClose);

    if (!isOpen) return null;

    const sheet = (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-sm"
            onClick={handleClose}
            role="dialog"
            aria-modal="true"
            aria-label="Menu lainnya Portal Siswa"
        >
            <div
                ref={sheetRef}
                tabIndex={-1}
                className="w-full max-w-lg rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col outline-none"
                style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)' }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Drag Handle */}
                <div className="flex justify-center pt-3 pb-1">
                    <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>

                {/* Sheet Header */}
                <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">Menu Lainnya</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Ujian online, rapor karakter, & pengaturan</p>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        aria-label="Tutup menu lainnya"
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="overflow-y-auto px-5 py-4 space-y-5">
                    {/* Quick Settings Row (ThemeToggle + Parent Settings) */}
                    <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                        <div className="flex items-center gap-2.5">
                            <ThemeToggle />
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Tampilan Tema</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                handleClose();
                                onOpenSettings();
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                        >
                            <SettingsIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Data Wali
                        </button>
                    </div>

                    {/* Section: Ujian & Akademik */}
                    <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 px-1">
                            Ujian & Akademik
                        </p>
                        <div className="grid grid-cols-2 gap-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    handleClose();
                                    onOpenCbt();
                                }}
                                className="flex items-center gap-3 p-3.5 min-h-[56px] rounded-2xl border border-emerald-200 dark:border-emerald-700/50 bg-emerald-50/80 dark:bg-emerald-950/30 text-left text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                            >
                                <ClipboardCheck className="w-5 h-5 shrink-0" />
                                <span className="text-xs font-bold leading-snug">Ujian Online (CBT)</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    onSelectTab('bintang');
                                    handleClose();
                                }}
                                aria-current={activeTab === 'bintang' ? 'page' : undefined}
                                className={`flex items-center gap-3 p-3.5 min-h-[56px] rounded-2xl border text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                                    activeTab === 'bintang'
                                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold'
                                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 font-semibold'
                                }`}
                            >
                                <Star className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-xs leading-snug">Rapor BINTANG</span>
                            </button>
                        </div>
                    </div>

                    {/* Section: Layanan & Dokumen */}
                    <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 px-1">
                            Layanan & Dokumen
                        </p>
                        <div className="grid grid-cols-2 gap-2.5">
                            {PORTAL_MORE_SECTION_ITEMS.map((item) => {
                                const isActive = activeTab === 'lainnya' && activeMoreSection === item.section;
                                return (
                                    <button
                                        key={item.section}
                                        type="button"
                                        onClick={() => {
                                            onSelectMoreSection(item.section);
                                            handleClose();
                                        }}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`flex items-center gap-3 p-3.5 min-h-[56px] rounded-2xl border text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                                            isActive
                                                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold'
                                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 font-semibold'
                                        }`}
                                    >
                                        <item.icon className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                        <span className="text-xs leading-snug">{item.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {onOpenTutorial && (
                        <button
                            type="button"
                            onClick={() => {
                                handleClose();
                                onOpenTutorial();
                            }}
                            className="flex items-center justify-center w-full gap-2 min-h-[46px] rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-sm font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                        >
                            <HelpCircle className="w-4 h-4" />
                            Panduan Penggunaan Portal
                        </button>
                    )}

                    {/* 2-Step Logout Confirmation */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                        {!confirmingLogout ? (
                            <button
                                type="button"
                                onClick={() => setConfirmingLogout(true)}
                                className="flex items-center justify-center w-full gap-2 min-h-[46px] rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-sm font-semibold hover:bg-red-100 dark:hover:bg-red-950/50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60"
                            >
                                <LogoutIcon className="w-4 h-4" />
                                Keluar Portal
                            </button>
                        ) : (
                            <div
                                role="alertdialog"
                                aria-label="Konfirmasi keluar portal"
                                className="p-3.5 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 space-y-2.5"
                            >
                                <p className="text-xs font-semibold text-red-700 dark:text-red-300 text-center">
                                    Yakin ingin keluar dari Portal Siswa?
                                </p>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setConfirmingLogout(false)}
                                        className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="button"
                                        onClick={onConfirmLogout}
                                        className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                                    >
                                        Ya, Keluar
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(sheet, document.body) : sheet;
};

// ============================================
// 4. DESKTOP 2-STEP LOGOUT CONFIRMATION MODAL
// ============================================

interface PortalLogoutConfirmModalProps {
    isOpen: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}

export const PortalLogoutConfirmModal: React.FC<PortalLogoutConfirmModalProps> = ({
    isOpen,
    onCancel,
    onConfirm,
}) => {
    const dialogRef = useRef<HTMLDivElement>(null);

    useModalFocusLock(isOpen, dialogRef, onCancel);

    if (!isOpen) return null;

    const modal = (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
            onClick={onCancel}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="portal-logout-title"
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="space-y-1.5">
                    <h3 id="portal-logout-title" className="text-base font-bold text-slate-900 dark:text-white">
                        Keluar dari Portal Siswa?
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        Anda perlu memasukkan kode akses siswa kembali untuk masuk ke portal ini.
                    </p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
                    >
                        Ya, Keluar
                    </button>
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

// Backward-compatible export if referenced elsewhere
export const PortalNavigation = PortalMobileBottomNav;
