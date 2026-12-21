import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useToast } from '../../../../../hooks/useToast';
import {
  generateComprehensiveChildAnalysis,
  ComprehensiveChildAnalysis,
  ChildDevelopmentData,
  saveAnalysisToDb,
  getLatestAnalysisFromDb,
  getAnalysisForSemesterFromDb,
} from '../../../../../services/childDevelopmentAnalysis';
import { stripMarkdown, sanitizeAnalysisData } from '../../../../../utils/textSanitizer';
import { createWhatsAppLink } from '../../../../../utils/whatsappUtils';
import { exportSingleChildDevelopmentPDF } from '../utils/childDevelopmentPdfExport';
import {
  buildParentMeetingBriefing,
  buildParentMeetingShareText,
} from '../utils/parentMeetingBriefing';
import * as childStats from '../../../../../services/childDevelopmentStats';
import type { SemesterRow, AcademicYearRow } from '../../../../../types';
import type { SemesterWithYear } from '../../../../../contexts/SemesterContext';
import type {
  SubjectAverage,
  PeriodStats,
  GlanceSummary,
  DevelopmentBadges,
  ActionableRecommendationItem,
} from '../types/childDevelopmentTypes';

interface UseSingleChildAnalysisParams {
  studentData: ChildDevelopmentData;
  selectedSemesterId?: string | null;
  selectedAcademicYearId?: string | null;
  semesters: (SemesterRow | SemesterWithYear)[];
  activeAcademicYear: AcademicYearRow | null;
  schoolName: string;
  principalName?: string;
}

export const useSingleChildAnalysis = ({
  studentData,
  selectedSemesterId = null,
  selectedAcademicYearId = null,
  semesters,
  activeAcademicYear,
  schoolName,
  principalName = '',
}: UseSingleChildAnalysisParams) => {
  const [analysis, setAnalysis] = useState<ComprehensiveChildAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState(1);
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);
  const [, setRetryCount] = useState(0);
  const singleRequestIdRef = useRef(0);
  const isGeneratingRef = useRef(false);
  const stepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      singleRequestIdRef.current += 1;
      isGeneratingRef.current = false;
      if (stepIntervalRef.current) {
        clearInterval(stepIntervalRef.current);
        stepIntervalRef.current = null;
      }
    };
  }, []);

  const toast = useToast();

  const resolvedKkm = studentData.kkm ?? 75;

  // Calculate subject averages for analytics
  const subjectAverages = useMemo<SubjectAverage[]>(
    () => childStats.computeSubjectAverages(studentData.academicRecords),
    [studentData.academicRecords]
  );

  // Calculate period comparison — time-based (median date), honest: no delta
  // when the data cannot support one (CD3).
  const periodStats = useMemo<PeriodStats>(() => {
    const records = studentData.academicRecords;
    const avg = childStats.averageScore(records);
    const trend = childStats.computeTrendFromRecords(records);
    if (trend.trend === null || trend.delta === null) {
      return { currentAvg: avg, previousAvg: avg };
    }
    return {
      currentAvg: Math.round(avg + trend.delta / 2),
      previousAvg: Math.round(avg - trend.delta / 2),
    };
  }, [studentData.academicRecords]);

  const subjects = useMemo(() => subjectAverages.map((s) => s.subject), [subjectAverages]);
  const studentScores = useMemo(() => subjectAverages.map((s) => s.average), [subjectAverages]);

  // CD2: canonical mean of ALL records — same method as the AI prompt.
  const overallAverage = useMemo(
    () => childStats.averageScore(studentData.academicRecords),
    [studentData.academicRecords]
  );

  const attendanceRate = useMemo(
    () => childStats.attendanceRate(studentData.attendanceRecords || []),
    [studentData.attendanceRecords]
  );

  const characterScore = useMemo(
    () => childStats.characterScore(studentData.attendanceRecords || [], studentData.violations || []),
    [studentData.attendanceRecords, studentData.violations]
  );

  const keaktifan = useMemo(
    () => childStats.engagementScore(studentData.quizPoints),
    [studentData.quizPoints]
  );

  const currentFingerprint = useMemo(
    () =>
      childStats.buildAnalysisDataFingerprint({
        academicRecords: studentData.academicRecords || [],
        attendanceRecords: studentData.attendanceRecords || [],
        violations: studentData.violations || [],
        quizPoints: studentData.quizPoints || [],
      }),
    [
      studentData.academicRecords,
      studentData.attendanceRecords,
      studentData.violations,
      studentData.quizPoints,
    ]
  );

  const isDataDrifted = useMemo(() => {
    if (!analysis) return false;
    if (analysis.dataFingerprint) {
      return analysis.dataFingerprint !== currentFingerprint;
    }
    // Legacy cached analyses saved before dataFingerprint existed cannot be trusted
    // to match live records when records are present.
    return (
      studentData.academicRecords.length > 0 ||
      studentData.attendanceRecords.length > 0 ||
      studentData.violations.length > 0
    );
  }, [
    analysis,
    currentFingerprint,
    studentData.academicRecords.length,
    studentData.attendanceRecords.length,
    studentData.violations.length,
  ]);

  const isRadarChartValid = subjects.length >= 3;

  const getStorageKey = useCallback(
    () =>
      `child_analysis_${studentData.student.id}${
        selectedSemesterId ? `_${selectedSemesterId}` : ''
      }`,
    [studentData.student.id, selectedSemesterId]
  );

  const selectedSemester = useMemo(() => {
    if (!selectedSemesterId) return null;
    return semesters.find((s) => s.id === selectedSemesterId);
  }, [semesters, selectedSemesterId]);

  const resolvedAcademicYearId =
    selectedAcademicYearId || selectedSemester?.academic_year_id || activeAcademicYear?.id;

  const selectedSemesterYearName =
    selectedSemester &&
    'academic_years' in selectedSemester &&
    selectedSemester.academic_years &&
    typeof selectedSemester.academic_years === 'object' &&
    'name' in selectedSemester.academic_years &&
    typeof selectedSemester.academic_years.name === 'string'
      ? selectedSemester.academic_years.name
      : undefined;

  const resolvedAcademicYearName =
    studentData.academicYearName ||
    selectedSemesterYearName ||
    activeAcademicYear?.name;

  const resolvedSemesterLabel =
    studentData.semesterLabel ||
    (selectedSemester
      ? `${resolvedAcademicYearName ? `${resolvedAcademicYearName} - ` : ''}${selectedSemester.name}`
      : 'Semua Semester');

  const parentBriefing = useMemo(
    () =>
      buildParentMeetingBriefing({
        studentData,
        subjectAverages,
        overallAverage,
        attendanceRate,
        kkm: resolvedKkm,
        semesterLabel: resolvedSemesterLabel,
      }),
    [
      studentData,
      subjectAverages,
      overallAverage,
      attendanceRate,
      resolvedKkm,
      resolvedSemesterLabel,
    ]
  );

  // Load from database / local storage on mount
  useEffect(() => {
    let cancelled = false;
    singleRequestIdRef.current += 1;

    setAnalysis(null);
    setGeneratedAt(null);
    setShowRegenerateConfirm(false);
    setIsLoading(false);
    setLoadingStep(1);

    const loadAnalysis = async () => {
      try {
        const dbAnalysis = selectedSemesterId
          ? await getAnalysisForSemesterFromDb(studentData.student.id, selectedSemesterId)
          : await getLatestAnalysisFromDb(studentData.student.id);

        if (cancelled) return;
        if (dbAnalysis) {
          setAnalysis(dbAnalysis);
          setGeneratedAt(dbAnalysis.generatedAt || null);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Gagal memuat analisis dari Supabase, mencoba localStorage:', err);
      }

      if (cancelled) return;
      const savedAnalysis = localStorage.getItem(getStorageKey());
      if (savedAnalysis) {
        try {
          const parsed = sanitizeAnalysisData(JSON.parse(savedAnalysis)) as ComprehensiveChildAnalysis;
          if (!cancelled) {
            setAnalysis(parsed);
            setGeneratedAt(parsed.generatedAt || null);
          }
        } catch (e) {
          console.error('Failed to parse saved analysis:', e);
          localStorage.removeItem(getStorageKey());
        }
      } else if (!cancelled) {
        setAnalysis(null);
        setGeneratedAt(null);
      }
    };

    loadAnalysis();

    return () => {
      cancelled = true;
    };
  }, [studentData.student.id, selectedSemesterId, activeAcademicYear?.id, getStorageKey]);

  // "30-Second Glance" summary calculation — falls back to live parentBriefing
  // whenever cached AI text has drifted from current semester data.
  const glanceSummary = useMemo<GlanceSummary | null>(() => {
    if (!analysis) return null;

    if (isDataDrifted) {
      return {
        superpower: parentBriefing.talkingPoints.apresiasi[0] || '',
        challenge: parentBriefing.talkingPoints.perluPerhatian[0] || '',
        homeTip: parentBriefing.talkingPoints.saranRumah[0] || '',
      };
    }

    const cleanText = (text: string) => {
      if (!text) return '';
      return stripMarkdown(text)
        .replace(/^(?:[\s\d•\-*🌟💡🎯🏠🏆👣🏫⭐🎒😇🔥👍👌💪★►]|🙋‍♂️|🏃‍♂️|🛠️)+/u, '')
        .trim();
    };

    const superpower =
      analysis?.cognitive?.strengths && analysis.cognitive.strengths.length > 0
        ? cleanText(analysis.cognitive.strengths[0])
        : parentBriefing.talkingPoints.apresiasi[0] ||
          'Menunjukkan motivasi belajar dan sikap yang baik di kelas.';

    const challenge =
      analysis?.cognitive?.areasForDevelopment && analysis.cognitive.areasForDevelopment.length > 0
        ? cleanText(analysis.cognitive.areasForDevelopment[0])
        : parentBriefing.talkingPoints.perluPerhatian[0] ||
          'Dukung kemandirian dalam memecahkan soal latihan tingkat lanjut.';

    const homeTip =
      analysis?.recommendations?.homeSupport && analysis.recommendations.homeSupport.length > 0
        ? cleanText(analysis.recommendations.homeSupport[0])
        : parentBriefing.talkingPoints.saranRumah[0] ||
          'Pertahankan jadwal belajar mandiri yang teratur di rumah.';

    return { superpower, challenge, homeTip };
  }, [analysis, isDataDrifted, parentBriefing]);

  // "Status Perkembangan" Badges (HSL colors)
  const developmentBadges = useMemo<DevelopmentBadges>(() => {
    let cognitiveLabel = 'Cukup';
    let cognitiveColor =
      'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
    let cognitiveDot = 'bg-amber-500';
    if (overallAverage >= childStats.ACADEMIC_TONE_THRESHOLDS.sangatBaik) {
      cognitiveLabel = 'Sangat Baik';
      cognitiveColor =
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50';
      cognitiveDot = 'bg-emerald-500';
    } else if (overallAverage >= resolvedKkm) {
      cognitiveLabel = 'Baik';
      cognitiveColor =
        'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50';
      cognitiveDot = 'bg-blue-500';
    } else if (overallAverage < Math.max(60, resolvedKkm - 10)) {
      cognitiveLabel = 'Perlu Pendampingan';
      cognitiveColor =
        'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50';
      cognitiveDot = 'bg-rose-500';
    }

    const totalViolations = (studentData.violations || []).length;
    let affectiveLabel = 'Cukup Disiplin';
    let affectiveColor =
      'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
    let affectiveDot = 'bg-amber-500';
    if (characterScore >= childStats.ATTENDANCE_TONE_THRESHOLDS.sangatBaik && totalViolations === 0) {
      affectiveLabel = 'Sangat Disiplin';
      affectiveColor =
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50';
      affectiveDot = 'bg-emerald-500';
    } else if (characterScore >= childStats.ATTENDANCE_TONE_THRESHOLDS.baik && totalViolations <= 1) {
      affectiveLabel = 'Disiplin';
      affectiveColor =
        'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50';
      affectiveDot = 'bg-blue-500';
    } else if (characterScore < childStats.ATTENDANCE_TONE_THRESHOLDS.cukup || totalViolations > 3) {
      affectiveLabel = 'Perlu Perhatian';
      affectiveColor =
        'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50';
      affectiveDot = 'bg-rose-500';
    }

    let psychomotorLabel = 'Cukup Aktif';
    let psychomotorColor =
      'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
    let psychomotorDot = 'bg-amber-500';

    const hasExtracurricular = (studentData.extracurriculars || []).length > 0;
    if (keaktifan >= 70 || (keaktifan >= 50 && hasExtracurricular)) {
      psychomotorLabel = 'Sangat Aktif';
      psychomotorColor =
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50';
      psychomotorDot = 'bg-emerald-500';
    } else if (keaktifan >= 35 || hasExtracurricular) {
      psychomotorLabel = 'Aktif';
      psychomotorColor =
        'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50';
      psychomotorDot = 'bg-blue-500';
    } else if (keaktifan < 15 && (studentData.quizPoints || []).length === 0) {
      psychomotorLabel = 'Perlu Dorongan';
      psychomotorColor =
        'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
      psychomotorDot = 'bg-amber-500';
    }

    return {
      cognitive: { label: cognitiveLabel, color: cognitiveColor, dot: cognitiveDot },
      affective: { label: affectiveLabel, color: affectiveColor, dot: affectiveDot },
      psychomotor: { label: psychomotorLabel, color: psychomotorColor, dot: psychomotorDot },
    };
  }, [overallAverage, resolvedKkm, characterScore, keaktifan, studentData]);

  const actionableRecommendations = useMemo<ActionableRecommendationItem[]>(() => {
    if (!analysis) return [];

    const recs: ActionableRecommendationItem[] = [];
    const cogStim = analysis?.recommendations?.neededStimulation?.cognitive || [];
    const affStim = analysis?.recommendations?.neededStimulation?.affective || [];
    const psyStim = analysis?.recommendations?.neededStimulation?.psychomotor || [];
    const homeSupport = analysis?.recommendations?.homeSupport || [];

    // Academic recommendations
    const cognitiveAreas = analysis?.cognitive?.areasForDevelopment || [];
    if (cognitiveAreas.length > 0 || parentBriefing.belowKkmCount > 0) {
      const focusSubjectNames = parentBriefing.focusSubjects.map((s) => s.subject).join(', ');
      recs.push({
        title:
          parentBriefing.belowKkmCount > 0
            ? `Penguatan Akademik (${focusSubjectNames})`
            : 'Jaga & Tingkatkan Capaian Akademik',
        description:
          parentBriefing.belowKkmCount > 0
            ? parentBriefing.talkingPoints.perluPerhatian[0]
            : cognitiveAreas[0] || parentBriefing.talkingPoints.perluPerhatian[0],
        priority: parentBriefing.belowKkmCount > 0 ? 'high' : 'medium',
        category: 'Akademik',
        actions:
          cogStim.length > 0
            ? cogStim.slice(0, 3)
            : [
                parentBriefing.talkingPoints.saranRumah[0],
                `Sesuaikan pendekatan belajar: ${analysis?.cognitive?.learningStyle || 'Visual dan diskusi singkat'}.`,
              ],
      });
    }

    // Character & discipline
    const affectiveAreas = analysis?.affective?.characterDevelopmentAreas || [];
    if (affectiveAreas.length > 0 || parentBriefing.violationCount > 0) {
      recs.push({
        title:
          parentBriefing.violationCount > 0
            ? 'Pendampingan Sikap & Kedisiplinan'
            : 'Penguatan Karakter & Kemandirian',
        description:
          parentBriefing.violationCount > 0
            ? `Tercatat ${parentBriefing.violationCount} catatan pembinaan (${parentBriefing.violationPoints} poin) yang perlu didampingi bersama.`
            : affectiveAreas[0],
        priority: parentBriefing.violationCount > 0 ? 'high' : 'medium',
        category: 'Sikap & Kehadiran',
        actions:
          affStim.length > 0
            ? affStim.slice(0, 3)
            : [
                'Bangun komunikasi terbuka antara Bapak/Ibu dan wali kelas.',
                'Berikan apresiasi spesifik setiap kali Ananda menunjukkan sikap tertib dan mandiri.',
              ],
      });
    }

    // Skills & engagement
    const psychomotorAreas = analysis?.psychomotor?.areasNeedingStimulation || [];
    if (psychomotorAreas.length > 0) {
      recs.push({
        title: 'Pengembangan Keterampilan & Keaktifan',
        description: psychomotorAreas[0],
        priority: 'low',
        category: 'Keterampilan',
        actions:
          psyStim.length > 0
            ? psyStim.slice(0, 3)
            : [
                'Dukung kegiatan ekstrakurikuler atau hobi positif yang diminati Ananda.',
                'Dorong keberanian bertanya dan tampil saat diskusi kelas.',
              ],
      });
    }

    // Home support
    if (homeSupport.length > 0) {
      recs.push({
        title: 'Pendampingan Praktis di Rumah',
        description: homeSupport[0],
        priority: 'high',
        category: 'Pendampingan Rumah',
        actions: homeSupport.slice(0, 3),
      });
    }

    return recs;
  }, [analysis, parentBriefing]);

  const handleCopyParentSummary = useCallback(
    async (options?: { showPoints?: boolean }): Promise<boolean> => {
      try {
        const text =
          options?.showPoints === false
            ? buildParentMeetingShareText(parentBriefing, { showPoints: false })
            : parentBriefing.shareableText;
        await navigator.clipboard.writeText(text);
        toast.success('Ringkasan perkembangan untuk wali murid berhasil disalin.');
        return true;
      } catch (err) {
        console.error('Failed to copy parent summary:', err);
        toast.error('Gagal menyalin ringkasan. Silakan coba lagi.');
        return false;
      }
    },
    [parentBriefing, toast]
  );

  const handleSendParentWhatsApp = useCallback(
    (options?: { showPoints?: boolean }) => {
      const phone = studentData.student.parentPhone?.trim();
      if (!phone) {
        toast.error('Nomor WhatsApp orang tua belum diisi di profil siswa.');
        return;
      }
      const text =
        options?.showPoints === false
          ? buildParentMeetingShareText(parentBriefing, { showPoints: false })
          : parentBriefing.shareableText;
      const url = createWhatsAppLink(phone, text);
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    [studentData.student.parentPhone, parentBriefing, toast]
  );

  const doGenerateAnalysis = async () => {
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    const requestId = ++singleRequestIdRef.current;
    const targetStudentId = studentData.student.id;
    const targetAcademicYearId = resolvedAcademicYearId;
    const targetSemesterId = selectedSemesterId;
    const targetStorageKey = getStorageKey();

    setShowRegenerateConfirm(false);
    setIsLoading(true);
    setLoadingStep(1);
    setRetryCount(0);

    if (stepIntervalRef.current) {
      clearInterval(stepIntervalRef.current);
    }
    const stepInterval = setInterval(() => {
      setLoadingStep((prev) => (prev < 5 ? prev + 1 : prev));
    }, 1200);
    stepIntervalRef.current = stepInterval;

    try {
      let result: ComprehensiveChildAnalysis | null = null;
      const maxRetries = 2;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          if (attempt > 0 && requestId === singleRequestIdRef.current) setRetryCount(attempt);
          result = await generateComprehensiveChildAnalysis(studentData, { bypassCache: true });
          if (requestId !== singleRequestIdRef.current) return;
          if (result && (!('error' in result) || result.summary)) break;
        } catch (retryError) {
          if (requestId !== singleRequestIdRef.current) return;
          if (attempt === maxRetries) throw retryError;
          await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
          if (requestId !== singleRequestIdRef.current) return;
        }
      }
      if (requestId !== singleRequestIdRef.current) return;
      if (!result) throw new Error('Gagal menghasilkan analisis setelah beberapa percobaan.');

      const resolvedSource: 'AI' | 'Offline Fallback' =
        result.generatedBy === 'Offline Fallback' ? 'Offline Fallback' : 'AI';
      result = sanitizeAnalysisData(result);
      const now = new Date().toISOString();
      result.generatedAt = now;
      result.generatedBy = resolvedSource;
      result.dataFingerprint = currentFingerprint;

      // Save to local storage for the originating student/semester
      localStorage.setItem(targetStorageKey, JSON.stringify(result));

      // Save to Supabase DB (silent sync, doesn't crash on offline)
      try {
        await saveAnalysisToDb(
          targetStudentId,
          result,
          resolvedSource,
          targetAcademicYearId,
          targetSemesterId
        );
      } catch (dbError) {
        console.error('Supabase Sync Error:', dbError);
      }

      if (requestId !== singleRequestIdRef.current) return;
      setGeneratedAt(now);
      setAnalysis(result);

      toast.success(
        resolvedSource === 'AI'
          ? 'Analisis perkembangan anak berhasil diperbarui!'
          : 'Ringkasan perkembangan dibuat menggunakan mode offline.'
      );
    } catch (error) {
      if (requestId !== singleRequestIdRef.current) return;
      toast.error('Gagal membuat analisis setelah beberapa percobaan. Silakan coba lagi.');
      console.error(error);
    } finally {
      clearInterval(stepInterval);
      if (stepIntervalRef.current === stepInterval) {
        stepIntervalRef.current = null;
      }
      if (requestId === singleRequestIdRef.current) {
        isGeneratingRef.current = false;
        setIsLoading(false);
        setLoadingStep(1);
        setRetryCount(0);
      }
    }
  };

  const handleGenerateAnalysis = async () => {
    if (analysis) {
      setShowRegenerateConfirm(true);
      return;
    }
    await doGenerateAnalysis();
  };

  const handleExportReport = async () => {
    if (!analysis) return;

    try {
      toast.info('Menyiapkan Laporan PDF Perkembangan...');
      await exportSingleChildDevelopmentPDF({
        analysis,
        studentData,
        schoolName,
        principalName,
        subjectAverages,
        kkm: resolvedKkm,
        semesterLabel: resolvedSemesterLabel,
        academicYearName: resolvedAcademicYearName,
        parentBriefing,
      });
      toast.success('Laporan PDF Perkembangan berhasil diunduh!');
    } catch (err) {
      console.error('Failed to export PDF:', err);
      toast.error('Gagal membuat ekspor PDF. Silakan coba kembali.');
    }
  };

  return {
    analysis,
    isLoading,
    loadingStep,
    isDetailsExpanded,
    setIsDetailsExpanded,
    generatedAt,
    isDataDrifted,
    resolvedKkm,
    parentBriefing,
    showRegenerateConfirm,
    setShowRegenerateConfirm,
    subjectAverages,
    periodStats,
    subjects,
    studentScores,
    overallAverage,
    attendanceRate,
    characterScore,
    keaktifan,
    isRadarChartValid,
    glanceSummary,
    developmentBadges,
    actionableRecommendations,
    handleGenerateAnalysis,
    doGenerateAnalysis,
    handleExportReport,
    handleCopyParentSummary,
    handleSendParentWhatsApp,
  };
};
