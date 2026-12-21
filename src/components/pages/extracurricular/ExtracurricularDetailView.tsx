import React, { useRef, useState } from 'react';
import {
    ArrowLeft,
    Users,
    Calendar,
    GraduationCap,
    Clock,
    UserCog,
    Pencil,
    Sparkles,
    Lock,
} from 'lucide-react';
import { Extracurricular } from './types';

export type DetailTabType = 'members' | 'attendance' | 'grades';

interface ExtracurricularDetailViewProps {
    extracurricular: Extracurricular;
    onBack: () => void;
    onEdit?: (extracurricular: Extracurricular) => void;
    canEdit?: boolean;
    isSemesterLocked?: boolean;
    enrolledCount?: number;
    attendanceFilledCount?: number;
    gradedCount?: number;
    semesterLabel?: string;
    activeTab?: DetailTabType;
    onTabChange?: (tab: DetailTabType) => void;
    children: (activeTab: DetailTabType) => React.ReactNode;
}

export const ExtracurricularDetailView: React.FC<ExtracurricularDetailViewProps> = ({
    extracurricular,
    onBack,
    onEdit,
    canEdit = true,
    isSemesterLocked = false,
    enrolledCount = 0,
    attendanceFilledCount,
    gradedCount,
    semesterLabel,
    activeTab: controlledTab,
    onTabChange,
    children,
}) => {
    const [internalTab, setInternalTab] = useState<DetailTabType>('members');
    const activeTab = controlledTab ?? internalTab;
    const tabRefs = useRef<Partial<Record<DetailTabType, HTMLButtonElement | null>>>({});

    const handleTabSelect = (nextTab: DetailTabType) => {
        if (onTabChange) {
            onTabChange(nextTab);
        } else {
            setInternalTab(nextTab);
        }
    };

    const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        const order: DetailTabType[] = ['members', 'attendance', 'grades'];
        let targetIndex: number | null = null;
        if (e.key === 'ArrowRight') {
            targetIndex = (currentIndex + 1) % order.length;
        } else if (e.key === 'ArrowLeft') {
            targetIndex = (currentIndex - 1 + order.length) % order.length;
        } else if (e.key === 'Home') {
            targetIndex = 0;
        } else if (e.key === 'End') {
            targetIndex = order.length - 1;
        }
        if (targetIndex === null) return;
        e.preventDefault();
        const nextTab = order[targetIndex];
        handleTabSelect(nextTab);
        tabRefs.current[nextTab]?.focus();
    };

    const maxParticipants = extracurricular.max_participants || 30;
    const isActive = extracurricular.is_active !== false;

    const tabs: Array<{
        id: DetailTabType;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
        badge?: string;
    }> = [
        {
            id: 'members',
            label: 'Anggota',
            icon: Users,
            badge: `${enrolledCount}`,
        },
        {
            id: 'attendance',
            label: 'Presensi',
            icon: Calendar,
            badge:
                attendanceFilledCount !== undefined && enrolledCount > 0
                    ? `${attendanceFilledCount}/${enrolledCount}`
                    : undefined,
        },
        {
            id: 'grades',
            label: 'Nilai',
            icon: GraduationCap,
            badge:
                gradedCount !== undefined && enrolledCount > 0
                    ? `${gradedCount}/${enrolledCount}`
                    : undefined,
        },
    ];

    return (
        <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-500">
            {/* Header Hero */}
            <div className="relative bg-gradient-to-br from-slate-900 to-slate-800 dark:from-slate-950 dark:to-slate-900 rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 mb-3 sm:mb-5 overflow-hidden shadow-xl">
                {/* Decorative Elements */}
                <div className="absolute top-0 right-0 w-48 sm:w-64 h-48 sm:h-64 bg-amber-500/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none" />
                <div className="absolute bottom-0 left-0 w-40 sm:w-48 h-40 sm:h-48 bg-orange-500/20 rounded-full blur-3xl translate-y-1/2 -translate-x-1/4 pointer-events-none" />

                <div className="relative z-10">
                    <div className="flex items-center justify-between gap-2 mb-3 sm:mb-5">
                        <button
                            type="button"
                            onClick={onBack}
                            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[40px] py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-all text-xs sm:text-sm font-medium backdrop-blur-sm active:scale-95"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" />
                            <span className="sm:hidden">Kembali</span>
                            <span className="hidden sm:inline">Kembali ke Daftar</span>
                        </button>

                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                            {semesterLabel && (
                                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-medium text-amber-200 backdrop-blur-sm truncate">
                                    <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    {semesterLabel}
                                </span>
                            )}
                            {canEdit && onEdit && (
                                <button
                                    type="button"
                                    disabled={isSemesterLocked}
                                    title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                    onClick={() => onEdit(extracurricular)}
                                    className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[40px] py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold border border-white/15 transition-all backdrop-blur-sm active:scale-95 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Pencil className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span className="sm:hidden">Edit Info</span>
                                    <span className="hidden sm:inline">Edit Info Ekskul</span>
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-row gap-3 sm:gap-5 items-center">
                        <div className="w-12 h-12 sm:w-[72px] sm:h-[72px] rounded-xl sm:rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/30 shrink-0">
                            <span className="text-lg sm:text-2xl font-bold text-white uppercase">
                                {extracurricular.name.substring(0, 2)}
                            </span>
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                                <h2 className="text-lg sm:text-2xl lg:text-3xl font-bold text-white leading-tight truncate">
                                    {extracurricular.name}
                                </h2>
                                <span className="px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xxs sm:text-xs font-semibold backdrop-blur-md">
                                    {extracurricular.category || 'Lainnya'}
                                </span>
                                {!isActive && (
                                    <span className="px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-200 text-xxs sm:text-xs font-semibold backdrop-blur-md">
                                        Nonaktif
                                    </span>
                                )}
                            </div>
                            {extracurricular.description ? (
                                <p className="text-slate-300 text-xs sm:text-sm max-w-2xl line-clamp-1 sm:line-clamp-2 mt-1">
                                    {extracurricular.description}
                                </p>
                            ) : (
                                <p className="hidden sm:block text-slate-300 text-sm max-w-2xl mt-1">
                                    Belum ada deskripsi kegiatan ekstrakurikuler.
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-2.5 mt-3 overflow-x-auto pb-0.5 scrollbar-hide text-xxs sm:text-xs text-slate-200">
                        <div className="flex items-center gap-1.5 bg-white/5 px-2.5 sm:px-3 py-1.5 rounded-xl backdrop-blur-sm border border-white/10 whitespace-nowrap shrink-0">
                            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                                {extracurricular.schedule_day || 'Jadwal belum diatur'}
                                {extracurricular.schedule_time
                                    ? ` • ${extracurricular.schedule_time}`
                                    : ''}
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white/5 px-2.5 sm:px-3 py-1.5 rounded-xl backdrop-blur-sm border border-white/10 whitespace-nowrap shrink-0">
                            <UserCog className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Pembina: {extracurricular.coach_name || 'Belum diatur'}</span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white/5 px-2.5 sm:px-3 py-1.5 rounded-xl backdrop-blur-sm border border-white/10 whitespace-nowrap shrink-0">
                            <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                                Anggota: <strong className="text-white">{enrolledCount}</strong> / {maxParticipants}
                            </span>
                        </div>
                        {semesterLabel && (
                            <div className="sm:hidden flex items-center gap-1.5 bg-white/5 px-2.5 py-1.5 rounded-xl backdrop-blur-sm border border-white/10 whitespace-nowrap shrink-0 text-amber-200">
                                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>{semesterLabel}</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {isSemesterLocked && (
                <div
                    role="status"
                    className="mb-3 sm:mb-4 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-200 text-xs sm:text-sm font-medium"
                >
                    <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                        Semester ini sedang dikunci. Anda hanya dapat melihat dan mengekspor data ekstrakurikuler (perubahan data dinonaktifkan).
                    </span>
                </div>
            )}

            {/* Sticky Tab Navigation */}
            <div className="sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md py-2 sm:py-3 border-b border-slate-200/80 dark:border-slate-800 mb-3 sm:mb-5 -mx-1 px-1 sm:mx-0 sm:px-0">
                <div className="flex justify-center w-full">
                    <div
                        className="grid grid-cols-3 gap-1.5 sm:gap-3 w-full max-w-2xl"
                        role="tablist"
                        aria-label="Menu Kelola Ekstrakurikuler"
                    >
                        {tabs.map((tab, index) => {
                            const Icon = tab.icon;
                            const isTabActive = activeTab === tab.id;
                            return (
                                <button
                                    ref={(el) => {
                                        tabRefs.current[tab.id] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    id={`ekskul-tab-${tab.id}`}
                                    aria-controls={`ekskul-tabpanel-${tab.id}`}
                                    aria-selected={isTabActive}
                                    tabIndex={isTabActive ? 0 : -1}
                                    key={tab.id}
                                    onClick={() => handleTabSelect(tab.id)}
                                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                                    className={`relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-2 sm:px-5 min-h-[48px] sm:min-h-[44px] py-1.5 sm:py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all border cursor-pointer active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                                        isTabActive
                                            ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-sm border-amber-300 dark:border-amber-800/80 ring-1 ring-amber-400/20'
                                            : 'bg-white/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                                    }`}
                                >
                                    <div className="flex items-center gap-1 sm:gap-2">
                                        <Icon className={`w-4 h-4 shrink-0 ${isTabActive ? 'text-amber-500' : ''}`} />
                                        <span className="truncate">{tab.label}</span>
                                    </div>
                                    {tab.badge && (
                                        <span
                                            className={`px-1.5 sm:px-2 py-0.5 rounded-full text-xxs sm:text-xs font-bold shrink-0 leading-none ${
                                                isTabActive
                                                    ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                                                    : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                            }`}
                                        >
                                            {tab.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div
                role="tabpanel"
                id={`ekskul-tabpanel-${activeTab}`}
                aria-labelledby={`ekskul-tab-${activeTab}`}
                tabIndex={0}
                className="flex-1 min-h-0 bg-white dark:bg-slate-900 rounded-2xl shadow-sm transition-all border border-slate-200 dark:border-slate-800 p-3 sm:p-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
                {children(activeTab)}
            </div>
        </div>
    );
};
