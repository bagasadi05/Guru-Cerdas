import React, { useRef } from 'react';
import { SingleAnalysisEmptyState } from './SingleAnalysisEmptyState';
import { SingleAnalysisDetailView } from './SingleAnalysisDetailView';
import { RegenerateConfirmModal } from './RegenerateConfirmModal';
import type {
  ComprehensiveChildAnalysis,
  ChildDevelopmentData,
} from '../../../../../services/childDevelopmentAnalysis';
import type {
  SubjectAverage,
  PeriodStats,
  GlanceSummary,
  DevelopmentBadges,
  ActionableRecommendationItem,
} from '../types/childDevelopmentTypes';
import type { ParentMeetingBriefing } from '../utils/parentMeetingBriefing';

interface SingleAnalysisViewProps {
  studentData: ChildDevelopmentData;
  analysis: ComprehensiveChildAnalysis | null;
  generatedAt: string | null;
  isDataDrifted: boolean;
  kkm: number;
  parentBriefing: ParentMeetingBriefing;
  overallAverage: number;
  characterScore: number;
  keaktifan: number;
  glanceSummary: GlanceSummary | null;
  developmentBadges: DevelopmentBadges;
  isDetailsExpanded: boolean;
  onToggleDetails: () => void;
  subjectAverages: SubjectAverage[];
  periodStats: PeriodStats;
  subjects: string[];
  studentScores: number[];
  isRadarChartValid: boolean;
  actionableRecommendations: ActionableRecommendationItem[];
  showRegenerateConfirm: boolean;
  onCancelRegenerate: () => void;
  onConfirmRegenerate: () => void;
  onGenerateAnalysis: () => void;
  onExportReport: () => void;
  onCopyParentSummary: (options?: { showPoints?: boolean }) => Promise<boolean> | boolean;
  onSendParentWhatsApp: (options?: { showPoints?: boolean }) => void;
}

export const SingleAnalysisView: React.FC<SingleAnalysisViewProps> = ({
  studentData,
  analysis,
  generatedAt,
  isDataDrifted,
  kkm,
  parentBriefing,
  overallAverage,
  characterScore,
  keaktifan,
  glanceSummary,
  developmentBadges,
  isDetailsExpanded,
  onToggleDetails,
  subjectAverages,
  periodStats,
  subjects,
  studentScores,
  isRadarChartValid,
  actionableRecommendations,
  showRegenerateConfirm,
  onCancelRegenerate,
  onConfirmRegenerate,
  onGenerateAnalysis,
  onExportReport,
  onCopyParentSummary,
  onSendParentWhatsApp,
}) => {
  const reportRef = useRef<HTMLDivElement>(null);

  if (!analysis) {
    return (
      <SingleAnalysisEmptyState
        subjectAverages={subjectAverages}
        periodStats={periodStats}
        studentScores={studentScores}
        subjects={subjects}
        overallAverage={overallAverage}
        kkm={kkm}
        isRadarChartValid={isRadarChartValid}
        parentBriefing={parentBriefing}
        onGenerateAnalysis={onGenerateAnalysis}
        onCopyParentSummary={onCopyParentSummary}
        onSendParentWhatsApp={onSendParentWhatsApp}
      />
    );
  }

  return (
    <div className="space-y-6" ref={reportRef}>
      <SingleAnalysisDetailView
        analysis={analysis}
        studentData={studentData}
        overallAverage={overallAverage}
        characterScore={characterScore}
        keaktifan={keaktifan}
        kkm={kkm}
        generatedAt={generatedAt}
        isDataDrifted={isDataDrifted}
        parentBriefing={parentBriefing}
        glanceSummary={glanceSummary}
        developmentBadges={developmentBadges}
        isDetailsExpanded={isDetailsExpanded}
        onToggleDetails={onToggleDetails}
        periodStats={periodStats}
        subjects={subjects}
        studentScores={studentScores}
        subjectAverages={subjectAverages}
        isRadarChartValid={isRadarChartValid}
        actionableRecommendations={actionableRecommendations}
        onExportReport={onExportReport}
        onGenerateAnalysis={onGenerateAnalysis}
        onCopyParentSummary={onCopyParentSummary}
        onSendParentWhatsApp={onSendParentWhatsApp}
      />

      {/* Regenerate Confirmation Modal */}
      <RegenerateConfirmModal
        isOpen={showRegenerateConfirm}
        title="Perbarui Analisis Perkembangan?"
        description="Narasi baru akan dibuat menggunakan data nilai, kehadiran, dan perilaku terbaru. Lanjutkan?"
        onConfirm={onConfirmRegenerate}
        onCancel={onCancelRegenerate}
      />
    </div>
  );
};
