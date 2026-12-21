import React from 'react';
import { Button } from '../../../../ui/Button';
import { BrainCircuitIcon, SparklesIcon } from '../../../../Icons';
import { ParentMeetingBriefingCard } from './ParentMeetingBriefingCard';
import { PeriodComparison } from './PeriodComparison';
import { SingleRadarSection } from './SingleRadarSection';
import { SubjectPerformanceChart } from './SubjectPerformanceChart';
import type { SubjectAverage, PeriodStats } from '../types/childDevelopmentTypes';
import type { ParentMeetingBriefing } from '../utils/parentMeetingBriefing';

interface SingleAnalysisEmptyStateProps {
  subjectAverages: SubjectAverage[];
  periodStats: PeriodStats;
  studentScores: number[];
  subjects: string[];
  overallAverage: number;
  kkm: number;
  isRadarChartValid: boolean;
  parentBriefing: ParentMeetingBriefing;
  onGenerateAnalysis: () => void;
  onCopyParentSummary: (options?: { showPoints?: boolean }) => Promise<boolean> | boolean;
  onSendParentWhatsApp: (options?: { showPoints?: boolean }) => void;
}

export const SingleAnalysisEmptyState: React.FC<SingleAnalysisEmptyStateProps> = ({
  subjectAverages,
  periodStats,
  studentScores,
  subjects,
  overallAverage,
  kkm,
  isRadarChartValid,
  parentBriefing,
  onGenerateAnalysis,
  onCopyParentSummary,
  onSendParentWhatsApp,
}) => {
  return (
    <div className="space-y-6">
      {/* Panduan Penyampaian ke Wali Murid tersedia instan tanpa menunggu AI */}
      <ParentMeetingBriefingCard
        briefing={parentBriefing}
        onCopySummary={onCopyParentSummary}
        onSendWhatsApp={onSendParentWhatsApp}
      />

      {/* Period Comparison Stats */}
      {subjectAverages.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <PeriodComparison
            currentAvg={periodStats.currentAvg}
            previousAvg={periodStats.previousAvg}
            label="Rata-rata Semester"
          />
          <div className="bg-gradient-to-br from-emerald-700 to-emerald-800 rounded-xl p-4 text-white shadow-lg shadow-emerald-500/20">
            <p className="text-xs opacity-80">Nilai Tertinggi</p>
            <p className="text-2xl font-bold">{Math.max(...studentScores, 0)}</p>
          </div>
          <div className="bg-gradient-to-br from-amber-700 to-orange-800 rounded-xl p-4 text-white shadow-lg shadow-amber-500/20">
            <p className="text-xs opacity-80">Nilai Terendah</p>
            <p className="text-2xl font-bold">{studentScores.length > 0 ? Math.min(...studentScores) : 0}</p>
          </div>
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl p-4 text-white shadow-lg shadow-slate-500/20">
            <p className="text-xs opacity-80">Jumlah Mapel</p>
            <p className="text-2xl font-bold">{subjects.length}</p>
          </div>
        </div>
      )}

      {/* Charts */}
      {subjectAverages.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SingleRadarSection
            title="Peta Kekuatan per Mapel"
            subjects={subjects}
            studentScores={studentScores}
            overallAverage={overallAverage}
            isRadarChartValid={isRadarChartValid}
          />
          <SubjectPerformanceChart subjects={subjectAverages} kkmLine={kkm} />
        </div>
      )}

      {/* AI Analysis CTA */}
      <div className="flex flex-col items-center justify-center py-10 px-4 bg-gradient-to-br from-brand-50 to-brand-100/80 dark:from-brand-950/30 dark:to-slate-900 rounded-2xl border border-brand-200 dark:border-brand-800/60">
        <div className="bg-white/90 dark:bg-brand-900/30 border border-brand-200/60 dark:border-brand-700/40 rounded-full p-4 mb-4 shadow-sm">
          <BrainCircuitIcon className="w-12 h-12 text-brand-600 dark:text-brand-400" />
        </div>
        <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2 text-center">
          Narasi Perkembangan Lengkap & Laporan PDF
        </h3>
        <p className="text-slate-600 dark:text-slate-400 text-center max-w-md mb-6 text-sm leading-relaxed">
          Buat narasi mendalam untuk aspek akademik, sikap, keterampilan, rencana 3-6 bulan, serta file PDF siap cetak untuk wali murid.
        </p>
        <Button
          onClick={onGenerateAnalysis}
          size="lg"
          className="bg-brand-600 hover:bg-brand-700 text-white font-bold px-8 shadow-md"
        >
          <SparklesIcon className="w-5 h-5 mr-2" />
          Buat Narasi & Laporan PDF
        </Button>
      </div>
    </div>
  );
};
