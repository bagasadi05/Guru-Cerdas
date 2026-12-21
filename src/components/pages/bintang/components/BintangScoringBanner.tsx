import React, { useState } from 'react';
import { Info, ChevronDown, AlertTriangle, Sparkles, Star, Minus, ArrowRight } from 'lucide-react';

export const BintangScoringBanner: React.FC = () => {
    const [showInfoBanner, setShowInfoBanner] = useState(false);

    return (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <button
                type="button"
                aria-expanded={showInfoBanner}
                aria-controls="bintang-scoring-banner-panel"
                onClick={() => setShowInfoBanner(v => !v)}
                className="w-full flex items-center justify-between px-4 py-2.5 sm:px-5 sm:py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-brand-600 flex items-center justify-center shrink-0 shadow-sm shadow-brand-600/20">
                        <Info size={16} className="text-white" />
                    </div>
                    <p className="font-bold text-sm text-slate-800 dark:text-white leading-tight truncate">
                        Rumus Skor BINTANG
                    </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-3 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span className="hidden sm:inline">{showInfoBanner ? 'Tutup' : 'Lihat'}</span>
                    <ChevronDown size={15} className={`text-slate-500 transition-transform duration-200 ${showInfoBanner ? 'rotate-180' : ''}`} />
                </div>
            </button>
            {showInfoBanner && (
                <div
                    id="bintang-scoring-banner-panel"
                    className="px-4 pb-4 pt-3 sm:px-5 sm:pb-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-3"
                >
                    {/* Visual Formula Flow */}
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-500/30">
                            <AlertTriangle size={14} />
                            Poin Pelanggaran
                        </span>
                        <Minus size={14} className="text-slate-400 shrink-0" />
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                            <Sparkles size={14} />
                            Offset Keaktifan (+1)
                        </span>
                        <ArrowRight size={14} className="text-slate-400 shrink-0" />
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-500/30">
                            <Star size={14} />
                            Grade Adab · Disiplin · Rapi
                        </span>
                    </div>

                    {/* Visual Grade Threshold Legend */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                            Hijau: 0 poin
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                            Kuning: 1–9 poin
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium">
                            <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                            Oranye: 10–19 poin
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-medium">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                            Merah: ≥20 poin
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
};
