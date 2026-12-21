import React from 'react';
import { Sparkles, BookOpen, CalendarRange, ArrowRight } from 'lucide-react';
import { isAiEnabled } from '../../../../services/supabase';
import type { PerangkatAjarMode } from '../types/perangkatAjarPageTypes';

interface PerangkatAjarHubProps {
  onSelectMode: (mode: NonNullable<PerangkatAjarMode>) => void;
}

export const PerangkatAjarHub: React.FC<PerangkatAjarHubProps> = ({ onSelectMode }) => {
  return (
    <div className="max-w-5xl mx-auto space-y-6 px-3.5 sm:px-6 pb-24 sm:pb-20 animate-fade-in">
      {/* Compact Hub Header */}
      <div className="text-center pt-3 sm:pt-8">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
          Perangkat Ajar
        </h1>
      </div>

      {/* 2 Visual Choice Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 pt-1">
        {/* Card 1: Modul Ajar (RPP) */}
        <button
          type="button"
          onClick={() => onSelectMode('modul-ajar')}
          className="group relative text-left bg-white dark:bg-slate-900 border-2 border-slate-200/90 dark:border-slate-800 hover:border-brand-500 dark:hover:border-brand-500 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
        >
          <div className="space-y-4 w-full">
            <div className="flex items-center justify-between gap-2">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 flex items-center justify-center text-brand-600 dark:text-brand-400 group-hover:scale-110 transition-transform shadow-sm">
                <BookOpen className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              {isAiEnabled && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 rounded-full border border-brand-200 dark:border-brand-800">
                  <Sparkles className="w-3 h-3" />
                  AI
                </span>
              )}
            </div>

            <div>
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                Modul Ajar &amp; RPP
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Kurikulum Merdeka siap cetak
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              {['TP & Pemantik', 'LKPD', 'Rubrik Asesmen', 'Word (.docx)'].map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-2 w-full">
            <span className="w-full min-h-[46px] py-2.5 px-4 rounded-xl sm:rounded-2xl bg-brand-600 group-hover:bg-brand-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-brand-500/20 transition-all group-hover:shadow-lg group-hover:shadow-brand-500/30">
              <span>Buat Modul Ajar</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </span>
          </div>
        </button>

        {/* Card 2: Prota & Promes */}
        <button
          type="button"
          onClick={() => onSelectMode('prota-promes')}
          className="group relative text-left bg-white dark:bg-slate-900 border-2 border-slate-200/90 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
        >
          <div className="space-y-4 w-full">
            <div className="flex items-center justify-between gap-2">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform shadow-sm">
                <CalendarRange className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <span className="px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded-full border border-emerald-200 dark:border-emerald-800">
                Semester 1 &amp; 2
              </span>
            </div>

            <div>
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                Prota &amp; Promes
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Alokasi JP tahunan &amp; mingguan
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              {['Kaldik', 'Minggu Efektif', 'Matriks JP', 'Word & Excel'].map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-2 w-full">
            <span className="w-full min-h-[46px] py-2.5 px-4 rounded-xl sm:rounded-2xl bg-emerald-600 group-hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-500/20 transition-all group-hover:shadow-lg group-hover:shadow-emerald-500/30">
              <span>Buka Prota &amp; Promes</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
