import React from 'react';
import { BarChartIcon, BookOpenIcon, ClockIcon, SendIcon, SparklesIcon } from '../../Icons';
import { TabsList, TabsTrigger } from '../../ui/Tabs';
import type { PortalPrimaryTab } from './types';

interface PortalNavigationProps {
    activeTab: PortalPrimaryTab;
    unreadMessagesCount: number;
    attentionCount: number;
}

const tabs: Array<{ value: PortalPrimaryTab; label: string; shortLabel: string; description: string; icon: React.ElementType }> = [
    { value: 'beranda', label: 'Beranda', shortLabel: 'Beranda', description: 'Ringkasan utama siswa', icon: SparklesIcon },
    { value: 'perkembangan', label: 'Perkembangan', shortLabel: 'Nilai', description: 'Nilai dan capaian belajar', icon: BarChartIcon },
    { value: 'kehadiran', label: 'Kehadiran', shortLabel: 'Absen', description: 'Rekap presensi semester', icon: ClockIcon },
    { value: 'bintang', label: 'Rapor BINTANG', shortLabel: 'Bintang', description: 'Karakter & Kedisiplinan', icon: SparklesIcon },
    { value: 'komunikasi', label: 'Komunikasi', shortLabel: 'Pesan', description: 'Pesan dengan guru', icon: SendIcon },
    { value: 'lainnya', label: 'Layanan Lain', shortLabel: 'Lainnya', description: 'Tugas, jadwal, dokumen', icon: BookOpenIcon },
];

export const PortalNavigation: React.FC<PortalNavigationProps> = ({ activeTab, unreadMessagesCount, attentionCount }) => {
    const activeMenu = tabs.find((tab) => tab.value === activeTab);

    return (
        <div className="p-0 md:border-b md:border-slate-200 md:bg-[linear-gradient(180deg,rgba(248,250,252,0.96)_0%,rgba(255,255,255,0.92)_100%)] md:p-5 dark:md:border-slate-800 dark:md:bg-[linear-gradient(180deg,rgba(15,23,42,0.92)_0%,rgba(15,23,42,0.82)_100%)]">
            {/* Header: Hidden on mobile to save precious vertical space */}
            <div className="hidden md:flex mb-4 flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Menu Portal</p>
                    <h3 className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">{activeMenu?.label}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{activeMenu?.description}</p>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                    {attentionCount > 0 ? `${attentionCount} perhatian` : 'Tidak ada perhatian mendesak'} • {unreadMessagesCount} pesan belum dibaca
                </div>
            </div>

            <TabsList className="bg-transparent p-0 w-full select-none block">
                {/* Desktop Grid Layout (Tall Cards) */}
                <div className="hidden md:grid md:grid-cols-6 gap-3">
                    {tabs.map((tab) => {
                        const isActive = activeTab === tab.value;

                        return (
                            <TabsTrigger
                                key={tab.value}
                                value={tab.value}
                                className="group h-auto min-h-[112px] min-w-0 flex-col items-start rounded-2xl border border-slate-200/80 bg-white px-4 py-4 text-left text-slate-600 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] data-[state=active]:border-slate-900 data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-[0_20px_45px_-28px_rgba(15,23,42,0.8)] dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-900 dark:data-[state=active]:border-amber-300/60 dark:data-[state=active]:bg-slate-800"
                            >
                                <div className="flex w-full items-start justify-between gap-3">
                                    <span className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl transition-colors ${isActive ? 'bg-white/10 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                                        <tab.icon className="h-5 w-5" />
                                    </span>
                                    {tab.value === 'komunikasi' && unreadMessagesCount > 0 && (
                                        <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xxs font-bold text-white shadow-md shadow-rose-500/20">{unreadMessagesCount}</span>
                                    )}
                                    {tab.value === 'beranda' && attentionCount > 0 && (
                                        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xxs font-bold text-white shadow-md shadow-amber-500/20">{attentionCount}</span>
                                    )}
                                </div>
                                <div className="mt-4">
                                    <span className="block text-sm font-semibold">{tab.label}</span>
                                    <span className="mt-1 block text-xs leading-5 text-current/75">{tab.description}</span>
                                </div>
                            </TabsTrigger>
                        );
                    })}
                </div>

                {/* Mobile Floating Sticky Tab Bar — grid-cols-6 prevents overflow on 360px phones */}
                <div
                    className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/96 dark:bg-slate-950/96 backdrop-blur-xl border-t border-slate-200/70 dark:border-slate-800/70 px-1 pt-1.5 grid grid-cols-6 items-center shadow-[0_-12px_40px_rgba(15,23,42,0.12)] animate-slide-up"
                    style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 0.5rem)' }}
                >
                    {tabs.map((tab) => {
                        const isActive = activeTab === tab.value;

                        return (
                            <TabsTrigger
                                key={tab.value}
                                value={tab.value}
                                className="group relative flex flex-col items-center justify-center min-h-[48px] h-auto min-w-0 px-0.5 py-1 bg-transparent text-slate-600 dark:text-slate-400 border-none rounded-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:focus-visible:ring-amber-400 active:scale-95 data-[state=active]:bg-transparent data-[state=active]:text-emerald-600 dark:data-[state=active]:text-amber-400 data-[state=active]:shadow-none shadow-none"
                            >
                                <span className={`relative inline-flex items-center justify-center rounded-xl p-1 transition-transform duration-200 ${isActive ? 'scale-105 bg-emerald-50 dark:bg-amber-400/10 text-emerald-600 dark:text-amber-400' : 'text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}>
                                    <tab.icon className="h-5 w-5" />
                                    {tab.value === 'komunikasi' && unreadMessagesCount > 0 && (
                                        <span className="absolute -top-1 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center shadow-md shadow-rose-500/20">
                                            {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                                        </span>
                                    )}
                                    {tab.value === 'beranda' && attentionCount > 0 && (
                                        <span className="absolute -top-1 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-amber-500 text-[9px] font-bold text-white flex items-center justify-center shadow-md shadow-amber-500/20">
                                            {attentionCount > 9 ? '9+' : attentionCount}
                                        </span>
                                    )}
                                </span>

                                <span className={`mt-0.5 text-[10px] leading-tight font-semibold truncate max-w-full transition-colors ${isActive ? 'text-emerald-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>
                                    {tab.shortLabel}
                                </span>

                                {/* Active indicator dot */}
                                {isActive && (
                                    <span className="absolute bottom-0.5 h-0.5 w-4 rounded-full bg-emerald-600 dark:bg-amber-400" />
                                )}
                            </TabsTrigger>
                        );
                    })}
                </div>
            </TabsList>
        </div>
    );
};
