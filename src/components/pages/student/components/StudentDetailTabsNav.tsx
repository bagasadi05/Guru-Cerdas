import React, { useEffect, useState } from 'react';
import { TabsList, TabsTrigger } from '../../../ui/Tabs';
import { useTabs } from '../../../ui/tabsContext';
import BottomSheet from '../../../ui/BottomSheet';
import {
    BookOpen,
    Zap,
    ShieldAlert,
    Compass,
    Trophy,
    MessageSquare,
    LayoutGrid,
    Check,
} from 'lucide-react';
import {
    FileTextIcon,
    BrainCircuitIcon,
    StarIcon,
} from '../../../Icons';

interface StudentDetailTabsNavProps {
    tabsScrollRef: React.RefObject<HTMLDivElement>;
    tabScrollState: { left: boolean; right: boolean };
    activeTab: string;
    totalViolationPoints: number;
    unreadMessagesCount: number;
}

type TabGroup = 'core' | 'activities';

interface StudentTabMeta {
    value: string;
    label: string;
    shortLabel: string;
    group: TabGroup;
    icon: React.ComponentType<{ className?: string }>;
    iconClassName: string;
}

const STUDENT_TABS: StudentTabMeta[] = [
    { value: 'grades', label: 'Nilai', shortLabel: 'Nilai', group: 'core', icon: BookOpen, iconClassName: 'text-emerald-500' },
    { value: 'activity', label: 'Keaktifan', shortLabel: 'Aktif', group: 'core', icon: Zap, iconClassName: 'text-amber-500' },
    { value: 'violations', label: 'Pelanggaran', shortLabel: 'Pelanggaran', group: 'core', icon: ShieldAlert, iconClassName: 'text-rose-500' },
    { value: 'bintang', label: 'BINTANG', shortLabel: 'BINTANG', group: 'core', icon: StarIcon, iconClassName: 'text-amber-500 fill-amber-500/20' },
    { value: 'extracurricular', label: 'Ekstra', shortLabel: 'Ekstra', group: 'activities', icon: Compass, iconClassName: 'text-teal-500' },
    { value: 'achievements', label: 'Prestasi', shortLabel: 'Prestasi', group: 'activities', icon: Trophy, iconClassName: 'text-amber-500' },
    { value: 'reports', label: 'Catatan Guru', shortLabel: 'Catatan', group: 'activities', icon: FileTextIcon, iconClassName: 'text-blue-500' },
    { value: 'development', label: 'Perkembangan', shortLabel: 'Perkembangan', group: 'core', icon: BrainCircuitIcon, iconClassName: 'text-indigo-500' },
    { value: 'communication', label: 'Komunikasi', shortLabel: 'Pesan', group: 'activities', icon: MessageSquare, iconClassName: 'text-sky-500' },
];

const MOBILE_PRIMARY_TAB_VALUES = ['grades', 'violations', 'development'] as const;

export const StudentDetailTabsNav: React.FC<StudentDetailTabsNavProps> = ({
    tabsScrollRef,
    tabScrollState,
    activeTab,
    totalViolationPoints,
    unreadMessagesCount,
}) => {
    const { setActiveTab } = useTabs();
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const [isMobileViewport, setIsMobileViewport] = useState(() =>
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(max-width: 767px)').matches
            : false,
    );

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const mq = window.matchMedia('(max-width: 767px)');
        const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
        if (mq.addEventListener) {
            mq.addEventListener('change', onChange);
            return () => mq.removeEventListener('change', onChange);
        }
        mq.addListener(onChange);
        return () => mq.removeListener(onChange);
    }, []);

    // Auto-scroll active tab into view on tablet/desktop horizontal strip
    useEffect(() => {
        if (isMobileViewport || !tabsScrollRef.current) return;
        const activeTabEl = tabsScrollRef.current.querySelector('[data-state="active"]');
        if (activeTabEl) {
            activeTabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }, [activeTab, tabsScrollRef, isMobileViewport]);

    const handleSelectFromSheet = (value: string) => {
        setActiveTab(value);
        setIsSheetOpen(false);
    };

    const renderTabBadge = (value: string) => {
        if (value === 'violations' && totalViolationPoints > 0) {
            return (
                <span className="ml-1 text-xxs font-bold px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
                    {totalViolationPoints}
                </span>
            );
        }
        if (value === 'communication' && unreadMessagesCount > 0) {
            return (
                <span className="ml-1 min-w-4 h-4 px-1 bg-red-500 rounded-full text-xxs text-white inline-flex items-center justify-center font-bold">
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
            );
        }
        return null;
    };

    if (isMobileViewport) {
        const primaryTabs = MOBILE_PRIMARY_TAB_VALUES.map(
            (val) => STUDENT_TABS.find((t) => t.value === val)!,
        );
        const activeSecondaryTab = STUDENT_TABS.find(
            (t) => t.value === activeTab && !(MOBILE_PRIMARY_TAB_VALUES as readonly string[]).includes(t.value),
        );
        const coreGroup = STUDENT_TABS.filter((t) => t.group === 'core');
        const activitiesGroup = STUDENT_TABS.filter((t) => t.group === 'activities');

        return (
            <div className="border-b border-gray-200 dark:border-white/10 sticky top-0 z-30 bg-white/95 dark:bg-slate-800/95 backdrop-blur-sm rounded-t-2xl px-2 py-2">
                <TabsList
                    aria-label="Navigasi Detail Siswa"
                    className="flex items-stretch gap-1 w-full overflow-x-auto scrollbar-hide snap-x bg-slate-100/90 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/50 dark:border-slate-700/50"
                >
                    {primaryTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.value;
                        return (
                            <TabsTrigger
                                key={tab.value}
                                value={tab.value}
                                className="flex-1 min-w-[76px] min-h-[44px] h-auto px-2 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[11px] leading-tight cursor-pointer active:scale-95 transition-all select-none snap-start"
                            >
                                <span className="relative inline-flex items-center justify-center">
                                    <Icon
                                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : tab.iconClassName}`}
                                        aria-hidden="true"
                                    />
                                    {tab.value === 'violations' && totalViolationPoints > 0 && (
                                        <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                                            {totalViolationPoints}
                                        </span>
                                    )}
                                </span>
                                <span className="whitespace-nowrap">{tab.shortLabel}</span>
                            </TabsTrigger>
                        );
                    })}

                    {/* 4th slot: opens BottomSheet with all 9 sections */}
                    <button
                        type="button"
                        onClick={() => setIsSheetOpen(true)}
                        aria-haspopup="dialog"
                        aria-expanded={isSheetOpen}
                        aria-label="Pilih bagian detail siswa lainnya"
                        className={`flex-1 min-w-[76px] min-h-[44px] px-2 py-1.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] leading-tight font-medium transition-all active:scale-95 select-none snap-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                            activeSecondaryTab
                                ? 'bg-emerald-700 text-white font-semibold shadow-md'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80'
                        }`}
                    >
                        <span className="relative inline-flex items-center justify-center">
                            {activeSecondaryTab ? (
                                <activeSecondaryTab.icon className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                            ) : (
                                <LayoutGrid className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                            {unreadMessagesCount > 0 && (
                                <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                                    {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                                </span>
                            )}
                        </span>
                        <span className="whitespace-nowrap">
                            {activeSecondaryTab ? activeSecondaryTab.shortLabel : 'Lainnya (6)'}
                        </span>
                    </button>
                </TabsList>

                <BottomSheet
                    isOpen={isSheetOpen}
                    onClose={() => setIsSheetOpen(false)}
                    title="Bagian Detail Siswa"
                >
                    <div className="space-y-5">
                        <section aria-label="Akademik dan Karakter">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 px-1">
                                Akademik & Karakter
                            </p>
                            <div className="space-y-1.5">
                                {coreGroup.map((tab) => {
                                    const Icon = tab.icon;
                                    const isActive = activeTab === tab.value;
                                    return (
                                        <button
                                            key={tab.value}
                                            type="button"
                                            onClick={() => handleSelectFromSheet(tab.value)}
                                            className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] ${
                                                isActive
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/40 font-semibold'
                                                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                            }`}
                                        >
                                            <span className="flex items-center gap-3 min-w-0">
                                                <Icon className={`w-5 h-5 shrink-0 ${tab.iconClassName}`} aria-hidden="true" />
                                                <span className="text-sm truncate">{tab.label}</span>
                                                {renderTabBadge(tab.value)}
                                            </span>
                                            {isActive && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        <section aria-label="Kegiatan dan Wali Murid">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 px-1">
                                Kegiatan & Wali Murid
                            </p>
                            <div className="space-y-1.5">
                                {activitiesGroup.map((tab) => {
                                    const Icon = tab.icon;
                                    const isActive = activeTab === tab.value;
                                    return (
                                        <button
                                            key={tab.value}
                                            type="button"
                                            onClick={() => handleSelectFromSheet(tab.value)}
                                            className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] ${
                                                isActive
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/40 font-semibold'
                                                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                            }`}
                                        >
                                            <span className="flex items-center gap-3 min-w-0">
                                                <Icon className={`w-5 h-5 shrink-0 ${tab.iconClassName}`} aria-hidden="true" />
                                                <span className="text-sm truncate">{tab.label}</span>
                                                {renderTabBadge(tab.value)}
                                            </span>
                                            {isActive && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    </div>
                </BottomSheet>
            </div>
        );
    }

    return (
        <div className="border-b border-gray-200 dark:border-white/10 sticky top-0 z-30 bg-white/95 dark:bg-slate-800/95 rounded-t-2xl">
            <div className="relative">
                <div
                    className={`absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-white dark:from-slate-800 to-transparent pointer-events-none z-10 transition-opacity duration-300 ${
                        tabScrollState.left ? 'opacity-100' : 'opacity-0'
                    }`}
                />
                <div
                    className={`absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white dark:from-slate-800 to-transparent pointer-events-none z-10 transition-opacity duration-300 ${
                        tabScrollState.right ? 'opacity-100' : 'opacity-0'
                    }`}
                />
                <div
                    ref={tabsScrollRef}
                    className="flex justify-start px-2 sm:px-4 py-2 overflow-x-auto scrollbar-hide scroll-smooth snap-x snap-mandatory"
                >
                    <TabsList className="bg-slate-100/80 dark:bg-slate-900/50 p-1.5 rounded-xl w-full flex justify-between gap-1 min-w-max lg:min-w-0 flex-nowrap lg:flex-wrap xl:flex-nowrap border border-slate-200/50 dark:border-slate-700/50">
                        {STUDENT_TABS.map((tab) => {
                            const Icon = tab.icon;
                            return (
                                <TabsTrigger
                                    key={tab.value}
                                    value={tab.value}
                                    className="min-h-[44px] h-11 px-3 text-sm flex-1 lg:flex-none cursor-pointer active:scale-95 transition-all duration-150 select-none snap-start"
                                >
                                    {tab.value === 'communication' ? (
                                        <div className="relative inline-flex items-center">
                                            <Icon className={`w-3.5 h-3.5 mr-1.5 inline shrink-0 ${tab.iconClassName}`} aria-hidden="true" />
                                            {tab.label}
                                            {unreadMessagesCount > 0 && (
                                                <span className="absolute -top-1.5 -right-3 min-w-4 h-4 px-1 bg-red-500 rounded-full text-xxs text-white flex items-center justify-center font-bold">
                                                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                                                </span>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            <Icon className={`w-3.5 h-3.5 mr-1.5 inline shrink-0 ${tab.iconClassName}`} aria-hidden="true" />
                                            {tab.label}
                                            {tab.value === 'violations' && totalViolationPoints > 0 && (
                                                <span className="ml-1.5 text-xxs font-bold px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
                                                    {totalViolationPoints}
                                                </span>
                                            )}
                                        </>
                                    )}
                                </TabsTrigger>
                            );
                        })}
                    </TabsList>
                </div>
            </div>
        </div>
    );
};
