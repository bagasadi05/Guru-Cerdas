/**
 * Teacher CBT Management Dashboard for Guru-Cerdas
 * Route: /cbt (inside <PrivateRoutes /> in src/App.tsx)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calendar,
  Eye,
  Lock,
  Pencil,
  X,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  FileSpreadsheet,
  FileUp,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  StopCircle,
  Trash2,
  Unlock,
  Volume2,
} from 'lucide-react';
import type { CbtExam, CbtQuestion, CbtQuestionBank, CbtQuestionType } from '@/types/cbt';
import * as cbtService from '@/services/cbtService';
import {
  type CbtClassSummary,
  type CbtEssayAnswerRow,
  type CbtMonitoringRow,
  type CbtItemAnalysisRow,
  type CbtResultRow,
  extendParticipantDeadline,
  finalizeExpiredParticipants,
  forceSubmitParticipant,
  generateExamToken,
  getExamMonitoring,
  getExamItemAnalysis,
  getExamResults,
  gradeEssayAnswer,
  listActiveClasses,
  listEssayAnswers,
  listExams,
  listQuestionBanks,
  listQuestionsByBank,
  listStudentsForExamCards,
  resetStudentSession,
  softDeleteExam,
  softDeleteQuestion,
  softDeleteQuestionBank,
  syncResultsToAcademicRecords,
  updateExamStatus,
  uploadCbtImage,
  upsertExamWithSnapshot,
  upsertQuestionBank,
  upsertQuestionWithOptions,
} from '@/services/cbtService';
import { parseDocxQuestions, toUpsertQuestionInput } from './cbtWordImporter';
import { exportCbtResultsToExcel, printParticipantLoginCards } from './cbtExportUtils';
import { schoolDate } from '@/utils/reminderDates';
import { useSemester } from '@/contexts/SemesterContext';
import { useToast } from '@/hooks/useToast';
import { getSemesterDisplayName } from '@/utils/semesterUtils';
import { CbtMathText } from './components/CbtMathText';
import { CbtExamPreviewModal } from './components/CbtExamPreviewModal';

type TabKey = 'banks' | 'exams' | 'monitoring' | 'results';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent transition';

const LABEL_CLASS =
  'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5';

const CARD_CLASS =
  'rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 shadow-sm';

function extractCbtMediaPath(publicUrl: string): string | null {
  if (!publicUrl) return null;
  const marker = '/cbt_media/';
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = publicUrl.slice(idx + marker.length).split('?')[0];
  if (!rawPath) return null;
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

const CbtDashboardPage: React.FC = () => {
  const toast = useToast();
  const { activeSemester, activeAcademicYear, semesters, isLoading: semesterLoading, isLocked } = useSemester();

  const [activeTab, setActiveTab] = useState<TabKey>('banks');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  // Semester target for Academic Records sync (#3 CRITICAL)
  const [syncSemesterId, setSyncSemesterId] = useState<string>('');

  // Controlled essay grading state (#15 HIGH)
  const [essayDraftScores, setEssayDraftScores] = useState<Record<string, string>>({});
  const [essaySavingIds, setEssaySavingIds] = useState<Record<string, boolean>>({});
  const [essayErrorMap, setEssayErrorMap] = useState<Record<string, string>>({});
  const essaySavePromisesRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const operationalInFlightRef = useRef(false);
  const operationalRequestSeqRef = useRef(0);

  const [classes, setClasses] = useState<CbtClassSummary[]>([]);
  const [banks, setBanks] = useState<CbtQuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [exams, setExams] = useState<CbtExam[]>([]);

  // Monitoring & results state
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [monitoringRows, setMonitoringRows] = useState<CbtMonitoringRow[]>([]);
  const [expandedCheatId, setExpandedCheatId] = useState<string | null>(null);
  const [resultRows, setResultRows] = useState<CbtResultRow[]>([]);
  const [essayRows, setEssayRows] = useState<CbtEssayAnswerRow[]>([]);

  // Quick Bank form
  const [bankTitle, setBankTitle] = useState('');
  const [bankSubject, setBankSubject] = useState('');
  const [bankGrade, setBankGrade] = useState('');

  // Question form (supports all 5 types + edit mode + image + audio + discussion)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qType, setQType] = useState<CbtQuestionType>('PG');
  const [qText, setQText] = useState('');
  const [qImageUrl, setQImageUrl] = useState('');
  const [qAudioUrl, setQAudioUrl] = useState('');
  const [qAudioMaxPlays, setQAudioMaxPlays] = useState<number>(2);
  const [uploadingAudio, setUploadingAudio] = useState<boolean>(false);
  const newlyUploadedAudioPathRef = useRef<string | null>(null);
  const [qDiscussion, setQDiscussion] = useState('');
  const [qWeight, setQWeight] = useState(1);
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [optE, setOptE] = useState('');
  const [preservedOptImages, setPreservedOptImages] = useState<Record<string, string>>({});
  const [uploadingImageTarget, setUploadingImageTarget] = useState<string | null>(null);
  const [autoRefreshMon, setAutoRefreshMon] = useState<boolean>(false);
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');
  const [pairC, setPairC] = useState('');
  const [pairD, setPairD] = useState('');
  const [bsA, setBsA] = useState<'BENAR' | 'SALAH'>('BENAR');
  const [bsB, setBsB] = useState<'BENAR' | 'SALAH'>('SALAH');
  const [bsC, setBsC] = useState<'BENAR' | 'SALAH'>('BENAR');
  const [bsD, setBsD] = useState<'BENAR' | 'SALAH'>('SALAH');
  const [qKey, setQKey] = useState('A');

  // Preview modal, Reopen modal, Token rotation & Item Analysis state
  const [previewModalState, setPreviewModalState] = useState<{
    isOpen: boolean;
    title: string;
    subject?: string;
    durationMinutes?: number;
    randomizeOptions?: boolean;
    questions: Array<CbtQuestion & { question_audio_url?: string | null }>;
  }>({
    isOpen: false,
    title: '',
    questions: [],
  });
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [reopenTarget, setReopenTarget] = useState<CbtMonitoringRow | null>(null);
  const [reopenExtraMinutes, setReopenExtraMinutes] = useState<number>(15);
  const [reopening, setReopening] = useState<boolean>(false);
  const [rotatingTokenExamId, setRotatingTokenExamId] = useState<string | null>(null);
  const [analysisRows, setAnalysisRows] = useState<CbtItemAnalysisRow[]>([]);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  // Quick Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examBankId, setExamBankId] = useState('');
  const [examClassIds, setExamClassIds] = useState<string[]>([]);
  const [examDate, setExamDate] = useState(() => schoolDate());
  const [examStart, setExamStart] = useState('07:30');
  const [examEnd, setExamEnd] = useState('10:00');
  const [examDuration, setExamDuration] = useState(60);
  const [examMaxCheat, setExamMaxCheat] = useState(3);
  const [examToken, setExamToken] = useState(() => generateExamToken());

  const notify = useCallback(
    (type: 'success' | 'error', text: string) => {
      setFeedback({ type, text });
      if (type === 'success') {
        toast.success(text);
      } else {
        toast.error(text);
      }
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedback(null);
        feedbackTimerRef.current = null;
      }, 5000);
    },
    [toast]
  );

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!syncSemesterId && activeSemester?.id) {
      setSyncSemesterId(activeSemester.id);
    }
  }, [activeSemester?.id, syncSemesterId]);

  const effectiveSyncSemesterId = syncSemesterId || activeSemester?.id || '';
  const selectedSyncSemester = useMemo(
    () => semesters.find((s) => s.id === effectiveSyncSemesterId) ?? null,
    [semesters, effectiveSyncSemesterId]
  );
  const isSyncSemesterLocked = Boolean(
    effectiveSyncSemesterId && (selectedSyncSemester?.is_locked || isLocked(effectiveSyncSemesterId))
  );

  const formatSemesterOptionLabel = useCallback(
    (sem: {
      name?: string | null;
      start_date?: string | null;
      is_active?: boolean | null;
      is_locked?: boolean | null;
      academic_years?: { name?: string | null } | null;
    }) => {
      const yearPrefix = sem.academic_years?.name ? `${sem.academic_years.name} — ` : '';
      const semName = getSemesterDisplayName(sem.name, sem.start_date, 'full');
      const flags: string[] = [];
      if (sem.is_active) flags.push('Aktif');
      if (sem.is_locked) flags.push('Terkunci');
      return `${yearPrefix}${semName}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}`;
    },
    []
  );

  const savingEssayCount = useMemo(
    () => Object.values(essaySavingIds).filter(Boolean).length,
    [essaySavingIds]
  );
  const hasSavingEssays = savingEssayCount > 0;

  const hasInvalidEssays = useMemo(
    () =>
      essayRows.some((er) => {
        if (essayErrorMap[er.id]) return true;
        const raw = (essayDraftScores[er.id] ?? String(er.score_obtained)).trim();
        if (raw === '') return true;
        const num = Number(raw);
        return !Number.isFinite(num) || num < 0 || num > er.max_score;
      }),
    [essayRows, essayDraftScores, essayErrorMap]
  );

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsList, bankList, examList] = await Promise.all([
        listActiveClasses(),
        listQuestionBanks(),
        listExams(),
      ]);
      setClasses(clsList);
      setBanks(bankList);
      setExams(examList);
      setSelectedBankId((prev) => (prev && bankList.some((b) => b.id === prev) ? prev : (bankList[0]?.id ?? '')));
      setExamBankId((prev) => (prev && bankList.some((b) => b.id === prev) ? prev : (bankList[0]?.id ?? '')));
      setSelectedExamId((prev) => (prev && examList.some((e) => e.id === prev) ? prev : (examList[0]?.id ?? '')));
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat data CBT.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    if (!selectedBankId) {
      setQuestions([]);
      return;
    }
    void listQuestionsByBank(selectedBankId)
      .then(setQuestions)
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal memuat soal.'));
  }, [selectedBankId, notify]);

  const loadExamOperationalData = useCallback(
    async (
      examId: string,
      options?: { background?: boolean; scope?: 'monitoring' | 'results' | 'all' }
    ) => {
      if (!examId) return;
      const isBackground = options?.background ?? false;
      const scope = options?.scope ?? 'all';

      if (isBackground && operationalInFlightRef.current) {
        return;
      }

      const seq = ++operationalRequestSeqRef.current;
      operationalInFlightRef.current = true;
      if (!isBackground) {
        setLoading(true);
      }

      try {
        if (scope === 'monitoring') {
          const mon = await getExamMonitoring(examId);
          if (seq !== operationalRequestSeqRef.current) return;
          setMonitoringRows(mon);
        } else if (scope === 'results') {
          const [res, ess] = await Promise.all([
            getExamResults(examId),
            listEssayAnswers(examId),
          ]);
          if (seq !== operationalRequestSeqRef.current) return;
          setResultRows(res);
          setEssayRows(ess);
          setEssayDraftScores(Object.fromEntries(ess.map((er) => [er.id, String(er.score_obtained)])));
          setEssayErrorMap({});
        } else {
          const [mon, res, ess] = await Promise.all([
            getExamMonitoring(examId),
            getExamResults(examId),
            listEssayAnswers(examId),
          ]);
          if (seq !== operationalRequestSeqRef.current) return;
          setMonitoringRows(mon);
          setResultRows(res);
          setEssayRows(ess);
          setEssayDraftScores(Object.fromEntries(ess.map((er) => [er.id, String(er.score_obtained)])));
          setEssayErrorMap({});
        }
      } catch (err) {
        if (seq !== operationalRequestSeqRef.current) return;
        if (!isBackground) {
          notify('error', err instanceof Error ? err.message : 'Gagal memuat monitoring/hasil.');
        }
      } finally {
        if (seq === operationalRequestSeqRef.current) {
          operationalInFlightRef.current = false;
        }
        if (!isBackground) {
          setLoading(false);
        }
      }
    },
    [notify]
  );

  useEffect(() => {
    setAnalysisRows([]);
    setExpandedCheatId(null);
    setEssayDraftScores({});
    setEssaySavingIds({});
    setEssayErrorMap({});
    if (activeTab === 'monitoring' && selectedExamId) {
      void loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
    } else if (activeTab === 'results' && selectedExamId) {
      void loadExamOperationalData(selectedExamId, { scope: 'results' });
    }
  }, [activeTab, selectedExamId, loadExamOperationalData]);

  useEffect(() => {
    if (activeTab !== 'monitoring' || !autoRefreshMon || !selectedExamId) return;
    const id = window.setInterval(() => {
      void loadExamOperationalData(selectedExamId, { background: true, scope: 'monitoring' });
    }, 20000);
    return () => window.clearInterval(id);
  }, [activeTab, autoRefreshMon, selectedExamId, loadExamOperationalData]);

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankTitle.trim() || !bankSubject.trim()) return;
    try {
      const created = await upsertQuestionBank({
        title: bankTitle,
        subject: bankSubject,
        grade_level: bankGrade,
      });
      setBankTitle('');
      setBankSubject('');
      setBankGrade('');
      setSelectedBankId(created.id);
      await loadCoreData();
      notify('success', 'Bank soal berhasil dibuat.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat bank soal.');
    }
  };

  const cleanupUnsavedAudio = useCallback(() => {
    const pendingPath = newlyUploadedAudioPathRef.current;
    if (pendingPath) {
      newlyUploadedAudioPathRef.current = null;
      void cbtService.removeCbtMediaPaths([pendingPath]);
    }
  }, []);

  const resetQuestionForm = (shouldCleanupUnsavedAudio = true) => {
    if (shouldCleanupUnsavedAudio) {
      cleanupUnsavedAudio();
    } else {
      newlyUploadedAudioPathRef.current = null;
    }
    setEditingQuestionId(null);
    setQText('');
    setQImageUrl('');
    setQAudioUrl('');
    setQAudioMaxPlays(2);
    setQDiscussion('');
    setQWeight(1);
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setOptE('');
    setPreservedOptImages({});
    setPairA('');
    setPairB('');
    setPairC('');
    setPairD('');
    setBsA('BENAR');
    setBsB('SALAH');
    setBsC('BENAR');
    setBsD('SALAH');
    setQKey('A');
  };

  const handleStartEditQuestion = (q: CbtQuestion) => {
    cleanupUnsavedAudio();
    setEditingQuestionId(q.id);
    setQType(q.question_type);
    setQText(q.question_text);
    setQImageUrl(q.question_image_url ?? '');
    setQAudioUrl(q.audio_url ?? '');
    setQAudioMaxPlays(
      typeof q.audio_max_plays === 'number' && Number.isFinite(q.audio_max_plays)
        ? q.audio_max_plays
        : 2
    );
    setQDiscussion(q.discussion ?? '');
    setQWeight(Number(q.weight ?? 1));
    const opts = q.options ?? [];
    const byLbl = (lbl: string) => opts.find((o) => o.option_label.toUpperCase() === lbl);
    setOptA(byLbl('A')?.option_text ?? '');
    setOptB(byLbl('B')?.option_text ?? '');
    setOptC(byLbl('C')?.option_text ?? '');
    setOptD(byLbl('D')?.option_text ?? '');
    setOptE(byLbl('E')?.option_text ?? '');
    const imgMap: Record<string, string> = {};
    for (const o of opts) {
      if (o.option_image_url) imgMap[o.option_label.toUpperCase()] = o.option_image_url;
    }
    setPreservedOptImages(imgMap);
    setPairA(byLbl('A')?.pair_text ?? '');
    setPairB(byLbl('B')?.pair_text ?? '');
    setPairC(byLbl('C')?.pair_text ?? '');
    setPairD(byLbl('D')?.pair_text ?? '');
    const keyObj = (q.answer_key_json && typeof q.answer_key_json === 'object' && !Array.isArray(q.answer_key_json))
      ? (q.answer_key_json as Record<string, string>)
      : {};
    if (q.question_type === 'BENAR_SALAH') {
      setBsA((keyObj.A ?? 'BENAR').toUpperCase() === 'SALAH' ? 'SALAH' : 'BENAR');
      setBsB((keyObj.B ?? 'SALAH').toUpperCase() === 'SALAH' ? 'SALAH' : 'BENAR');
      setBsC((keyObj.C ?? 'BENAR').toUpperCase() === 'SALAH' ? 'SALAH' : 'BENAR');
      setBsD((keyObj.D ?? 'SALAH').toUpperCase() === 'SALAH' ? 'SALAH' : 'BENAR');
    } else if (q.question_type === 'PGK' && Array.isArray(q.answer_key_json)) {
      setQKey((q.answer_key_json as string[]).join(', '));
    } else if (typeof q.answer_key_json === 'string') {
      setQKey(q.answer_key_json);
    } else {
      setQKey('A');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBankId || !qText.trim()) return;
    if (uploadingImageTarget !== null || uploadingAudio) {
      notify('error', 'Tunggu proses unggah media selesai sebelum menyimpan soal.');
      return;
    }
    try {
      const rawItems = [
        { lbl: 'A', text: optA, pair: pairA, bs: bsA, img: preservedOptImages.A ?? '' },
        { lbl: 'B', text: optB, pair: pairB, bs: bsB, img: preservedOptImages.B ?? '' },
        { lbl: 'C', text: optC, pair: pairC, bs: bsC, img: preservedOptImages.C ?? '' },
        { lbl: 'D', text: optD, pair: pairD, bs: bsD, img: preservedOptImages.D ?? '' },
        { lbl: 'E', text: optE, pair: '', bs: 'SALAH' as const, img: preservedOptImages.E ?? '' },
      ].filter((item) => item.text.trim().length > 0 || item.img.trim().length > 0);

      if (qType !== 'ESSAY' && rawItems.length < 2) {
        notify('error', 'Minimal 2 opsi/pernyataan wajib diisi.');
        return;
      }

      let options: Array<{ option_label: string; option_text: string; option_image_url?: string; pair_text?: string; is_correct: boolean }> = [];
      let answerKey: unknown = null;

      if (qType === 'PG') {
        const cleanKey = qKey.trim().toUpperCase();
        options = rawItems.map((i) => ({ option_label: i.lbl, option_text: i.text, option_image_url: i.img, is_correct: i.lbl === cleanKey }));
        answerKey = cleanKey;
      } else if (qType === 'PGK') {
        const keys = qKey.toUpperCase().split(',').map((s) => s.trim()).filter(Boolean);
        options = rawItems.map((i) => ({ option_label: i.lbl, option_text: i.text, option_image_url: i.img, is_correct: keys.includes(i.lbl) }));
        answerKey = keys;
      } else if (qType === 'BENAR_SALAH') {
        const map: Record<string, string> = {};
        options = rawItems.map((i) => {
          map[i.lbl] = i.bs;
          return { option_label: i.lbl, option_text: i.text, option_image_url: i.img, is_correct: i.bs === 'BENAR' };
        });
        answerKey = map;
      } else if (qType === 'MENJODOHKAN') {
        const map: Record<string, string> = {};
        options = rawItems.map((i) => {
          map[i.lbl] = i.pair.trim();
          return { option_label: i.lbl, option_text: i.text, option_image_url: i.img, pair_text: i.pair.trim(), is_correct: true };
        });
        answerKey = map;
      }

      await upsertQuestionWithOptions({
        ...(editingQuestionId ? { id: editingQuestionId } : {}),
        bank_id: selectedBankId,
        question_type: qType,
        question_text: qText,
        question_image_url: qImageUrl,
        audio_url: qAudioUrl.trim() || null,
        audio_max_plays: qAudioMaxPlays,
        discussion: qDiscussion,
        weight: qWeight,
        answer_key_json: answerKey,
        options,
      });

      const wasEdit = Boolean(editingQuestionId);
      resetQuestionForm(false);
      const updated = await listQuestionsByBank(selectedBankId);
      setQuestions(updated);
      notify('success', wasEdit ? 'Perubahan butir soal disimpan.' : 'Butir soal berhasil disimpan.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    }
  };

  const handleLoadItemAnalysis = async () => {
    if (!selectedExamId) return;
    setAnalysisLoading(true);
    try {
      const rows = await getExamItemAnalysis(selectedExamId);
      setAnalysisRows(rows);
      if (rows.length === 0) notify('error', 'Belum ada peserta selesai untuk dianalisis.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghitung analisis butir soal.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleUploadQuestionImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImageTarget('question');
    try {
      const url = await uploadCbtImage(file, 'question');
      setQImageUrl(url);
      notify('success', 'Gambar soal berhasil diunggah.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunggah gambar soal.');
    } finally {
      setUploadingImageTarget(null);
    }
  };

  const handleUploadOptionImage = async (label: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImageTarget(label);
    try {
      const url = await uploadCbtImage(file, 'option');
      setPreservedOptImages((prev) => ({ ...prev, [label]: url }));
      notify('success', `Gambar Opsi ${label} berhasil diunggah.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : `Gagal mengunggah gambar Opsi ${label}.`);
    } finally {
      setUploadingImageTarget(null);
    }
  };

  const handleUploadQuestionAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAudio(true);
    try {
      const uploaded = await cbtService.uploadCbtAudio(file);
      if (
        newlyUploadedAudioPathRef.current &&
        newlyUploadedAudioPathRef.current !== uploaded.storagePath
      ) {
        void cbtService.removeCbtMediaPaths([newlyUploadedAudioPathRef.current]);
      }
      newlyUploadedAudioPathRef.current = uploaded.storagePath;
      setQAudioUrl(uploaded.url);
      notify('success', 'Audio soal berhasil diunggah.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunggah audio soal.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleRemoveQuestionAudio = () => {
    cleanupUnsavedAudio();
    setQAudioUrl('');
  };

  const mapQuestionsForPreview = (list: CbtQuestion[]) =>
    list.map((item) => ({
      ...item,
      question_audio_url: item.audio_url ?? null,
    }));

  const handleOpenBankPreview = async () => {
    if (!selectedBankId) return;
    setPreviewLoadingId(`bank:${selectedBankId}`);
    try {
      const list = questions.length > 0 ? questions : await cbtService.listQuestionsByBank(selectedBankId);
      if (list.length === 0) {
        notify('error', 'Belum ada butir soal pada bank ini untuk dipratinjau.');
        return;
      }
      const bank = banks.find((b) => b.id === selectedBankId);
      setPreviewModalState({
        isOpen: true,
        title: bank?.title ?? 'Bank Soal',
        subject: bank?.subject,
        questions: mapQuestionsForPreview(list),
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat soal untuk pratinjau.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleOpenExamPreview = async (exam: CbtExam) => {
    setPreviewLoadingId(exam.id);
    try {
      const list = await cbtService.listQuestionsByBank(exam.bank_id);
      if (list.length === 0) {
        notify('error', 'Bank soal untuk ujian ini masih kosong.');
        return;
      }
      setPreviewModalState({
        isOpen: true,
        title: exam.title,
        subject: exam.subject,
        durationMinutes: exam.duration_minutes,
        randomizeOptions: exam.randomize_options,
        questions: mapQuestionsForPreview(list),
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat pratinjau ujian.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleImportWord = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedBankId) return;
    setLoading(true);
    let importedCount = 0;
    let uploadedImages = 0;
    let failedCount = 0;
    let lastErrorMsg = '';
    try {
      const parsed = await parseDocxQuestions(file);
      const validItems = parsed.filter((p) => p.valid);
      const skippedInvalid = parsed.length - validItems.length;
      if (validItems.length === 0) {
        notify('error', 'Tidak ada soal valid ditemukan. Pastikan setiap soal diawali [SOAL] dan memiliki teks/opsi/KUNCI lengkap.');
        return;
      }
      for (const item of validItems) {
        const uploadedPathsForQuestion: string[] = [];
        let questionUploadedCount = 0;
        try {
          if (item.question_image_blob && !item.question_image_url) {
            item.question_image_url = await uploadCbtImage(item.question_image_blob, 'question');
            const qPath = extractCbtMediaPath(item.question_image_url);
            if (qPath) uploadedPathsForQuestion.push(qPath);
            questionUploadedCount += 1;
          }
          for (const opt of item.options) {
            if (opt.option_image_blob && !opt.option_image_url) {
              opt.option_image_url = await uploadCbtImage(opt.option_image_blob, 'option');
              const optPath = extractCbtMediaPath(opt.option_image_url);
              if (optPath) uploadedPathsForQuestion.push(optPath);
              questionUploadedCount += 1;
            }
          }
          await upsertQuestionWithOptions(toUpsertQuestionInput(selectedBankId, item));
          importedCount += 1;
          uploadedImages += questionUploadedCount;
        } catch (itemErr) {
          if (uploadedPathsForQuestion.length > 0) {
            const removeMedia = (
              cbtService as unknown as { removeCbtMediaPaths?: (paths: string[]) => Promise<unknown> }
            ).removeCbtMediaPaths;
            if (typeof removeMedia === 'function') {
              await removeMedia(uploadedPathsForQuestion).catch(() => undefined);
            }
          }
          failedCount += 1;
          lastErrorMsg = itemErr instanceof Error ? itemErr.message : 'Gagal menyimpan salah satu soal.';
        }
      }
      const imgNote = uploadedImages > 0 ? ` dan ${uploadedImages} gambar` : '';
      const skipNote = skippedInvalid > 0 ? ` (${skippedInvalid} blok tidak valid dilewati)` : '';
      if (failedCount > 0) {
        notify(
          'error',
          `Impor parsial: ${importedCount} soal${imgNote} tersimpan, ${failedCount} gagal${skipNote}. Detail: ${lastErrorMsg}`
        );
      } else {
        notify('success', `Berhasil mengimpor ${importedCount} soal${imgNote} dari Word${skipNote}.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca file .docx.');
    } finally {
      if (importedCount > 0 && selectedBankId) {
        try {
          const updated = await listQuestionsByBank(selectedBankId);
          setQuestions(updated);
        } catch {
          // Ignore refresh error on partial recovery
        }
      }
      setLoading(false);
    }
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const bank = banks.find((b) => b.id === examBankId);
    if (!bank || !examTitle.trim()) {
      notify('error', 'Pilih bank soal dan isi judul ujian.');
      return;
    }
    setLoading(true);
    try {
      await upsertExamWithSnapshot({
        bank_id: bank.id,
        title: examTitle,
        subject: bank.subject,
        semester_id: activeSemester?.id ?? null,
        target_class_ids: examClassIds,
        exam_date: examDate,
        start_time: examStart,
        end_time: examEnd,
        duration_minutes: examDuration,
        max_cheat_violations: examMaxCheat,
        token: examToken,
        status: 'Aktif',
      });
      setExamTitle('');
      setExamToken(generateExamToken());
      await loadCoreData();
      notify('success', 'Jadwal ujian berhasil diterbitkan dengan snapshot soal terkunci.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat jadwal ujian.');
    } finally {
      setLoading(false);
    }
  };

  const handleEssayScoreChange = (er: CbtEssayAnswerRow, rawValue: string) => {
    setEssayDraftScores((prev) => ({ ...prev, [er.id]: rawValue }));
    const trimmed = rawValue.trim();
    if (trimmed === '') {
      setEssayErrorMap((prev) => ({ ...prev, [er.id]: 'Skor wajib diisi.' }));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setEssayErrorMap((prev) => ({ ...prev, [er.id]: 'Skor harus berupa angka valid.' }));
      return;
    }
    setEssayErrorMap((prev) => {
      if (!(er.id in prev)) return prev;
      const next = { ...prev };
      delete next[er.id];
      return next;
    });
  };

  const commitEssayScore = useCallback(
    async (er: CbtEssayAnswerRow, rawOverride?: string): Promise<boolean> => {
      const inFlight = essaySavePromisesRef.current.get(er.id);
      if (inFlight) {
        return inFlight;
      }

      const raw = (rawOverride ?? essayDraftScores[er.id] ?? String(er.score_obtained)).trim();
      if (raw === '') {
        setEssayErrorMap((prev) => ({ ...prev, [er.id]: 'Skor wajib diisi.' }));
        notify('error', `Skor essay ${er.student_name} wajib diisi.`);
        return false;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        setEssayErrorMap((prev) => ({ ...prev, [er.id]: 'Skor harus berupa angka valid.' }));
        notify('error', `Skor essay ${er.student_name} tidak valid.`);
        return false;
      }

      const clamped = Math.min(er.max_score, Math.max(0, parsed));
      setEssayDraftScores((prev) => ({ ...prev, [er.id]: String(clamped) }));
      setEssayErrorMap((prev) => {
        if (!(er.id in prev)) return prev;
        const next = { ...prev };
        delete next[er.id];
        return next;
      });

      if (clamped === er.score_obtained) {
        return true;
      }

      setEssaySavingIds((prev) => ({ ...prev, [er.id]: true }));
      const savePromise = (async (): Promise<boolean> => {
        try {
          const res = await gradeEssayAnswer(er.id, clamped);
          const savedScore =
            typeof res.score_obtained === 'number' && Number.isFinite(res.score_obtained)
              ? res.score_obtained
              : clamped;

          setEssayRows((prev) =>
            prev.map((row) => (row.id === er.id ? { ...row, score_obtained: savedScore } : row))
          );
          setEssayDraftScores((prev) => ({ ...prev, [er.id]: String(savedScore) }));
          setEssayErrorMap((prev) => {
            if (!(er.id in prev)) return prev;
            const next = { ...prev };
            delete next[er.id];
            return next;
          });

          if (selectedExamId) {
            try {
              const refreshedResults = await getExamResults(selectedExamId);
              setResultRows(refreshedResults);
            } catch {
              // Keep saved essay score even if results table refresh fails transiently
            }
          }

          notify(
            'success',
            `Skor essay ${er.student_name} disimpan (${savedScore}/${er.max_score}, Nilai akhir: ${res.final_grade ?? '-'}).`
          );
          return true;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Gagal menyimpan skor essay.';
          setEssayErrorMap((prev) => ({ ...prev, [er.id]: errMsg }));
          notify('error', errMsg);
          return false;
        } finally {
          setEssaySavingIds((prev) => {
            const next = { ...prev };
            delete next[er.id];
            return next;
          });
        }
      })();

      essaySavePromisesRef.current.set(er.id, savePromise);
      try {
        return await savePromise;
      } finally {
        if (essaySavePromisesRef.current.get(er.id) === savePromise) {
          essaySavePromisesRef.current.delete(er.id);
        }
      }
    },
    [essayDraftScores, notify, selectedExamId]
  );

  const handleSyncToAcademicRecords = async () => {
    if (!selectedExamId) return;

    if (hasSavingEssays || essaySavePromisesRef.current.size > 0) {
      notify('error', 'Masih ada skor esai yang sedang disimpan. Tunggu hingga selesai sebelum sinkronisasi.');
      return;
    }

    if (hasInvalidEssays) {
      notify('error', 'Perbaiki skor esai yang belum valid sebelum menyinkronkan nilai.');
      return;
    }

    // Flush any pending modified essay inputs before syncing
    const dirtyEssays = essayRows.filter((er) => {
      const raw = (essayDraftScores[er.id] ?? String(er.score_obtained)).trim();
      const num = Number(raw);
      if (!Number.isFinite(num)) return false;
      const clamped = Math.min(er.max_score, Math.max(0, num));
      return clamped !== er.score_obtained;
    });
    if (dirtyEssays.length > 0) {
      const saveResults = await Promise.all(dirtyEssays.map((er) => commitEssayScore(er)));
      if (saveResults.some((ok) => !ok)) {
        notify('error', 'Sinkronisasi dibatalkan karena sebagian skor esai gagal disimpan.');
        return;
      }
    }

    const targetSemesterId = effectiveSyncSemesterId || activeSemester?.id || null;
    if (!targetSemesterId) {
      notify('error', 'Semester tujuan belum tersedia. Aktifkan atau pilih semester sebelum menyinkronkan nilai.');
      return;
    }
    if (isSyncSemesterLocked) {
      notify('error', 'Semester tujuan sedang terkunci. Pilih semester yang aktif dan tidak terkunci.');
      return;
    }

    setLoading(true);
    try {
      const res = await syncResultsToAcademicRecords(selectedExamId, undefined, targetSemesterId);
      if (res && res.success) {
        await loadExamOperationalData(selectedExamId, { scope: 'results' });
        const semLabel = selectedSyncSemester
          ? formatSemesterOptionLabel(selectedSyncSemester)
          : activeSemester
            ? formatSemesterOptionLabel(activeSemester)
            : 'semester aktif';
        notify('success', `${res.synced_count ?? 0} nilai siswa disinkronkan ke Nilai Akademik (${semLabel}).`);
      } else {
        const errMsg =
          (res as { message?: string; error?: string } | null)?.message ||
          (res as { message?: string; error?: string } | null)?.error ||
          'Sinkronisasi gagal.';
        notify('error', errMsg);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal sinkronisasi nilai.');
    } finally {
      setLoading(false);
    }
  };

  const copyText = (text: string, successMessage: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => notify('success', successMessage))
      .catch(() => notify('error', `Gagal menyalin otomatis. Salin manual: ${text}`));
  };

  const copyStudentLink = () => {
    const url = `${window.location.origin}/cbt/ujian`;
    copyText(url, `Link ujian siswa disalin: ${url}`);
  };

  const handlePrintCards = async (exam: CbtExam) => {
    setLoading(true);
    try {
      const students = await listStudentsForExamCards(exam.target_class_ids);
      if (students.length === 0) {
        notify('error', 'Tidak ada siswa aktif pada kelas peserta ujian ini.');
        return;
      }
      const examSemester = exam.semester_id
        ? semesters.find((s) => s.id === exam.semester_id) ?? null
        : null;
      const rawAcademicYear =
        examSemester?.academic_years?.name ||
        selectedSyncSemester?.academic_years?.name ||
        activeAcademicYear?.name ||
        (activeSemester as { academic_year?: string | null; academic_years?: { name?: string | null } | null } | null)?.academic_year ||
        (activeSemester as { academic_years?: { name?: string | null } | null } | null)?.academic_years?.name ||
        '';
      const examYearNum = Number(exam.exam_date?.slice(0, 4));
      const examMonthNum = Number(exam.exam_date?.slice(5, 7));
      const fallbackYearRange =
        Number.isFinite(examYearNum) && examYearNum > 2000
          ? examMonthNum >= 7
            ? `${examYearNum}/${examYearNum + 1}`
            : `${examYearNum - 1}/${examYearNum}`
          : '';
      const resolvedAcademicYear = rawAcademicYear.trim() || fallbackYearRange;
      const academicYear = resolvedAcademicYear
        ? /tahun pelajaran/i.test(resolvedAcademicYear)
          ? resolvedAcademicYear
          : `Tahun Pelajaran ${resolvedAcademicYear}`
        : undefined;

      await printParticipantLoginCards({
        examTitle: exam.title,
        subject: exam.subject,
        examDate: exam.exam_date,
        examTime: `${exam.start_time.slice(0, 5)}–${exam.end_time.slice(0, 5)}`,
        examToken: exam.token,
        examUrl: `${window.location.origin}/cbt/ujian`,
        ...(academicYear ? { academicYear } : {}),
        students,
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyiapkan kartu peserta.');
    } finally {
      setLoading(false);
    }
  };

  const handleForceSubmit = async (row: CbtMonitoringRow) => {
    if (!window.confirm(`Paksa kumpulkan ujian atas nama "${row.student_name}" sekarang?`)) return;
    setLoading(true);
    try {
      const res = await forceSubmitParticipant(row.id);
      if (!res || res.success === false) {
        const errMsg =
          (res as { message?: string; error?: string } | null)?.message ||
          (res as { message?: string; error?: string } | null)?.error ||
          'Gagal memaksa kumpulkan ujian.';
        notify('error', errMsg);
        return;
      }
      notify('success', `Ujian ${row.student_name} berhasil dipaksa kumpulkan.`);
      await loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memaksa kumpulkan ujian.');
    } finally {
      setLoading(false);
    }
  };

  const handleExtendDeadline = async (row: CbtMonitoringRow, extraMinutes = 15) => {
    setLoading(true);
    try {
      const res = await extendParticipantDeadline(row.id, extraMinutes);
      if (!res || res.success === false) {
        const errMsg =
          (res as { message?: string; error?: string } | null)?.message ||
          (res as { message?: string; error?: string } | null)?.error ||
          'Gagal menambah waktu peserta.';
        notify('error', errMsg);
        return;
      }
      notify('success', `Waktu ${row.student_name} ditambah +${extraMinutes} menit.`);
      await loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambah waktu peserta.');
    } finally {
      setLoading(false);
    }
  };

  const handleFinalizeExpired = async () => {
    if (!selectedExamId) return;
    setLoading(true);
    try {
      const res = await finalizeExpiredParticipants(selectedExamId);
      if (!res || res.success === false) {
        const errMsg =
          (res as { message?: string; error?: string } | null)?.message ||
          (res as { message?: string; error?: string } | null)?.error ||
          'Gagal finalisasi peserta kedaluwarsa.';
        notify('error', errMsg);
        return;
      }
      notify('success', `${res.finalized_count ?? 0} peserta kedaluwarsa berhasil difinalisasi.`);
      await loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal finalisasi massal.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetStudentSession = async (row: CbtMonitoringRow) => {
    if (row.status === 'SUBMITTED' || row.status === 'FORCE_SUBMITTED') {
      const confirmed = window.confirm(
        `Peserta "${row.student_name}" sudah berstatus ${row.status}. Yakin ingin mereset sesi login peserta ini?`
      );
      if (!confirmed) return;
    }
    try {
      await resetStudentSession(row.exam_id, row.student_id);
      notify('success', `Sesi login ${row.student_name} berhasil direset.`);
      await loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mereset sesi siswa.');
    }
  };

  const openReopenDialog = (row: CbtMonitoringRow) => {
    setReopenTarget(row);
    setReopenExtraMinutes(15);
  };

  const handleConfirmReopen = async () => {
    if (!reopenTarget) return;
    setReopening(true);
    try {
      const res = await cbtService.reopenParticipant(reopenTarget.id, reopenExtraMinutes);
      if (!res || res.success === false) {
        notify('error', res?.message || 'Gagal membuka ulang sesi ujian peserta.');
        return;
      }
      notify(
        'success',
        `Sesi ujian ${reopenTarget.student_name} berhasil dibuka ulang (+${reopenExtraMinutes} menit).`
      );
      setReopenTarget(null);
      if (selectedExamId) {
        await loadExamOperationalData(selectedExamId, { scope: 'monitoring' });
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuka ulang sesi ujian peserta.');
    } finally {
      setReopening(false);
    }
  };

  const handleRotateExamToken = async (exam: CbtExam) => {
    const confirmed = window.confirm(
      'Ganti token ujian? Siswa yang sedang mengerjakan tidak akan terganggu, tetapi token lama tidak bisa dipakai login baru.'
    );
    if (!confirmed) return;
    setRotatingTokenExamId(exam.id);
    try {
      const res = await cbtService.rotateExamToken(exam.id);
      setExams((prev) =>
        prev.map((item) => (item.id === res.exam_id ? { ...item, token: res.exam_token } : item))
      );
      notify('success', `Token ujian "${exam.title}" berhasil diganti: ${res.exam_token}`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengganti token ujian.');
    } finally {
      setRotatingTokenExamId(null);
    }
  };

  const handleExportExcel = async () => {
    const activeExam = exams.find((e) => e.id === selectedExamId);
    if (!activeExam || resultRows.length === 0) return;
    setLoading(true);
    try {
      await exportCbtResultsToExcel(activeExam.title, activeExam.subject, resultRows);
      notify('success', 'Rekap hasil CBT (.xlsx) berhasil diunduh.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengekspor Excel.');
    } finally {
      setLoading(false);
    }
  };

  const activeExamCount = exams.filter((e) => e.status === 'Aktif').length;
  const selectedBank = banks.find((b) => b.id === selectedBankId);
  const selectedExam = exams.find((e) => e.id === selectedExamId) ?? null;

  const questionMediaSummary = useMemo(() => {
    let imageCount = 0;
    let audioCount = 0;
    let formulaCount = 0;
    for (const q of questions) {
      if (q.question_image_url || q.options?.some((o) => o.option_image_url)) imageCount++;
      if (q.audio_url) audioCount++;
      if (/\$|\\\(|\\frac/.test(q.question_text) || q.options?.some((o) => /\$|\\\(|\\frac/.test(o.option_text))) {
        formulaCount++;
      }
    }
    return { imageCount, audioCount, formulaCount };
  }, [questions]);

  const monitoringProgress = useMemo(() => {
    const total = monitoringRows.length;
    const submitted = monitoringRows.filter((r) => r.status === 'SUBMITTED' || r.status === 'FORCE_SUBMITTED').length;
    const inProgress = monitoringRows.filter((r) => r.status === 'IN_PROGRESS').length;
    const flagged = monitoringRows.filter((r) => r.cheat_count > 0).length;
    const submittedPct = total > 0 ? Math.round((submitted / total) * 100) : 0;
    return { total, submitted, inProgress, flagged, submittedPct };
  }, [monitoringRows]);

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-4 md:py-6 pb-24 lg:pb-8 space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white flex items-center justify-center shadow-lg shadow-brand-600/20 shrink-0">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight font-serif text-slate-900 dark:text-white leading-tight">
              CBT Ujian Online
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Bank soal, jadwal ujian, monitoring live, dan nilai.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={copyStudentLink}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-md shadow-brand-600/20 active:scale-[0.98] transition-all w-full md:w-auto shrink-0 cursor-pointer"
        >
          <ClipboardCopy className="w-4 h-4 shrink-0" />
          <span>Salin Link Ujian Siswa</span>
        </button>
      </div>

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`${CARD_CLASS} p-3.5 sm:p-4 flex items-center gap-3`}>
          <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Bank Soal
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
              {banks.length}
            </div>
          </div>
        </div>
        <div className={`${CARD_CLASS} p-3.5 sm:p-4 flex items-center gap-3`}>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Ujian Aktif
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
              {activeExamCount}
            </div>
          </div>
        </div>
        <div className={`${CARD_CLASS} p-3.5 sm:p-4 flex items-center gap-3`}>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Total Jadwal
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
              {exams.length}
            </div>
          </div>
        </div>
        <div className={`${CARD_CLASS} p-3.5 sm:p-4 flex items-center gap-3`}>
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Soal Bank Aktif
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
              {questions.length}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-xl text-sm font-medium border shadow-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 w-full sm:w-auto">
        {(
          [
            { id: 'banks', label: 'Bank Soal', icon: BookOpen },
            { id: 'exams', label: 'Jadwal Ujian', icon: CalendarClock },
            { id: 'monitoring', label: 'Monitoring Live', icon: Activity },
            { id: 'results', label: 'Hasil & Nilai', icon: CheckCircle2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 min-h-[44px] py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/20'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BANK SOAL */}
      {activeTab === 'banks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={handleCreateBank} className={`${CARD_CLASS} p-4 sm:p-5 space-y-3.5`}>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                Buat Bank Soal
              </h2>
              <div>
                <label htmlFor="cbt-bank-title" className={LABEL_CLASS}>
                  Judul Bank Soal
                </label>
                <input
                  id="cbt-bank-title"
                  type="text"
                  placeholder="Contoh: SAS Ganjil Matematika"
                  value={bankTitle}
                  onChange={(e) => setBankTitle(e.target.value)}
                  required
                  className={INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cbt-bank-subject" className={LABEL_CLASS}>
                    Mata Pelajaran
                  </label>
                  <input
                    id="cbt-bank-subject"
                    type="text"
                    placeholder="Contoh: Matematika"
                    value={bankSubject}
                    onChange={(e) => setBankSubject(e.target.value)}
                    required
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="cbt-bank-grade" className={LABEL_CLASS}>
                    Kelas (Opsional)
                  </label>
                  <input
                    id="cbt-bank-grade"
                    type="text"
                    placeholder="Contoh: 6"
                    value={bankGrade}
                    onChange={(e) => setBankGrade(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm shadow-brand-600/20 active:scale-[0.98] transition-all cursor-pointer"
              >
                Simpan Bank Soal
              </button>
            </form>

            <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Daftar Bank Soal ({banks.length})
                </h3>
              </div>
              {banks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  Belum ada bank soal. Buat bank soal pertama Anda di atas.
                </p>
              ) : (
                <div className="space-y-2">
                  {banks.map((b) => {
                    const isSelected = selectedBankId === b.id;
                    return (
                      <div
                        key={b.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedBankId(b.id)}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            setSelectedBankId(b.id);
                          }
                        }}
                        className={`p-3.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-all ${
                          isSelected
                            ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/35 ring-1 ring-brand-500/30'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {b.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {b.subject}
                            {b.grade_level ? ` • Kelas ${b.grade_level}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus bank soal ${b.title}`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (window.confirm(`Hapus bank soal "${b.title}"?`)) {
                              void softDeleteQuestionBank(b.id)
                                .then(loadCoreData)
                                .catch((err) =>
                                  notify('error', err instanceof Error ? err.message : 'Gagal menghapus bank soal.')
                                );
                            }
                          }}
                          className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg shrink-0 transition-colors cursor-pointer"
                          title="Hapus Bank Soal"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selectedBankId ? (
              <>
                <form onSubmit={handleCreateQuestion} className={`${CARD_CLASS} p-4 sm:p-5 space-y-4`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {editingQuestionId ? 'Edit Butir Soal' : 'Tambah Butir Soal'}
                      </h2>
                      {selectedBank && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Bank aktif: <span className="font-semibold text-brand-600 dark:text-brand-400">{selectedBank.title}</span>
                        </p>
                      )}
                    </div>
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[42px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm cursor-pointer active:scale-[0.98] transition-all">
                      <FileUp className="w-4 h-4 shrink-0" />
                      <span>Impor Word (.docx)</span>
                      <input type="file" accept=".docx" onChange={handleImportWord} className="hidden" />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="cbt-q-type" className={LABEL_CLASS}>
                        Jenis Soal
                      </label>
                      <select
                        id="cbt-q-type"
                        value={qType}
                        onChange={(e) => setQType(e.target.value as CbtQuestionType)}
                        className={INPUT_CLASS}
                      >
                        <option value="PG">Pilihan Ganda (PG)</option>
                        <option value="PGK">PG Kompleks (PGK)</option>
                        <option value="BENAR_SALAH">Benar / Salah</option>
                        <option value="MENJODOHKAN">Menjodohkan</option>
                        <option value="ESSAY">Essay (Koreksi Manual)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cbt-q-weight" className={LABEL_CLASS}>
                        Bobot Nilai
                      </label>
                      <input
                        id="cbt-q-weight"
                        type="number"
                        min={1}
                        step={0.5}
                        value={qWeight}
                        onChange={(e) => setQWeight(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="cbt-q-key" className={LABEL_CLASS}>
                        {qType === 'PGK' ? 'Kunci (pisahkan koma)' : 'Kunci Jawaban'}
                      </label>
                      <input
                        id="cbt-q-key"
                        type="text"
                        value={qKey}
                        onChange={(e) => setQKey(e.target.value)}
                        placeholder={qType === 'PGK' ? 'Contoh: A, C' : 'Contoh: A'}
                        disabled={qType === 'ESSAY' || qType === 'BENAR_SALAH' || qType === 'MENJODOHKAN'}
                        className={`${INPUT_CLASS} disabled:opacity-50`}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="cbt-q-text" className={LABEL_CLASS}>
                      Pertanyaan
                    </label>
                    <textarea
                      id="cbt-q-text"
                      rows={3}
                      placeholder="Tulis teks soal di sini... (mendukung rumus LaTeX seperti $x^2 + y^2$ atau $$\frac{a}{b}$$)"
                      value={qText}
                      onChange={(e) => setQText(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
                    />
                    {qText.includes('$') && (
                      <div className="mt-2 p-2.5 rounded-xl border border-brand-200/70 dark:border-brand-800/60 bg-brand-50/40 dark:bg-brand-950/20 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                          Pratinjau Rumus Matematika
                        </div>
                        <div className="text-sm text-slate-900 dark:text-white leading-relaxed">
                          <CbtMathText text={qText} />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 min-h-[42px] rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/70 hover:bg-brand-100/80 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 text-xs font-semibold cursor-pointer transition shrink-0">
                          {uploadingImageTarget === 'question' ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ImagePlus className="w-4 h-4" />
                          )}
                          <span>{uploadingImageTarget === 'question' ? 'Mengunggah...' : 'Upload Gambar'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={uploadingImageTarget !== null}
                            onChange={(e) => void handleUploadQuestionImage(e)}
                            className="hidden"
                          />
                        </label>
                        <input
                          type="url"
                          aria-label="URL Gambar Soal"
                          placeholder="Atau tempel URL gambar (opsional)"
                          value={qImageUrl}
                          onChange={(e) => setQImageUrl(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      {qImageUrl && (
                        <div className="relative inline-flex items-start gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                          <img
                            src={qImageUrl}
                            alt="Preview gambar soal"
                            className="max-h-28 max-w-[220px] rounded-lg object-contain"
                          />
                          <button
                            type="button"
                            onClick={() => setQImageUrl('')}
                            aria-label="Hapus gambar soal"
                            className="p-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
                            title="Hapus gambar soal"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label="Pembahasan Soal"
                      placeholder="Pembahasan singkat (opsional)"
                      value={qDiscussion}
                      onChange={(e) => setQDiscussion(e.target.value)}
                      className={`${INPUT_CLASS} self-start`}
                    />
                  </div>

                  {/* Audio Soal (Listening) + Maksimal Putar */}
                  <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div className="space-y-1.5">
                        <span className={LABEL_CLASS}>Audio Soal (Listening, opsional)</span>
                        <label className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[42px] w-full sm:w-auto rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 hover:bg-sky-100/80 dark:bg-sky-950/50 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-xs font-semibold cursor-pointer transition">
                          {uploadingAudio ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                          <span>{uploadingAudio ? 'Mengunggah audio...' : qAudioUrl ? 'Ganti Audio Soal' : 'Upload Audio Soal'}</span>
                          <input
                            type="file"
                            accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/webm,audio/aac,audio/x-m4a,audio/*"
                            disabled={uploadingAudio || uploadingImageTarget !== null}
                            onChange={(e) => void handleUploadQuestionAudio(e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <div>
                        <label htmlFor="cbt-q-audio-max-plays" className={LABEL_CLASS}>
                          Maksimal Putar Audio
                        </label>
                        <select
                          id="cbt-q-audio-max-plays"
                          value={qAudioMaxPlays}
                          onChange={(e) => setQAudioMaxPlays(Number(e.target.value))}
                          className={INPUT_CLASS}
                        >
                          <option value={0}>Tak terbatas</option>
                          <option value={1}>1x putar</option>
                          <option value={2}>2x putar (Default)</option>
                          <option value={3}>3x putar</option>
                          <option value={5}>5x putar</option>
                        </select>
                      </div>
                    </div>
                    {qAudioUrl && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <audio controls src={qAudioUrl} className="h-9 max-w-full flex-1 min-w-[200px]" />
                        <button
                          type="button"
                          onClick={handleRemoveQuestionAudio}
                          aria-label="Hapus audio soal"
                          className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
                          title="Hapus audio soal"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Hapus Audio</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {(qType === 'PG' || qType === 'PGK') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          { lbl: 'A', val: optA, setVal: setOptA, placeholder: 'Opsi A', spanFull: false },
                          { lbl: 'B', val: optB, setVal: setOptB, placeholder: 'Opsi B', spanFull: false },
                          { lbl: 'C', val: optC, setVal: setOptC, placeholder: 'Opsi C', spanFull: false },
                          { lbl: 'D', val: optD, setVal: setOptD, placeholder: 'Opsi D', spanFull: false },
                          { lbl: 'E', val: optE, setVal: setOptE, placeholder: 'Opsi E (opsional)', spanFull: true },
                        ] as const
                      ).map((opt) => {
                        const optImg = preservedOptImages[opt.lbl] ?? '';
                        return (
                          <div key={opt.lbl} className={`space-y-1.5 ${opt.spanFull ? 'sm:col-span-2' : ''}`}>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                aria-label={`Opsi ${opt.lbl}`}
                                placeholder={opt.placeholder}
                                value={opt.val}
                                onChange={(e) => opt.setVal(e.target.value)}
                                className={INPUT_CLASS}
                              />
                              <label
                                className="inline-flex items-center justify-center w-10 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-brand-50 dark:bg-slate-800/80 dark:hover:bg-brand-950/50 text-slate-600 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 cursor-pointer transition shrink-0"
                                title={`Upload gambar Opsi ${opt.lbl}`}
                              >
                                {uploadingImageTarget === opt.lbl ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <ImagePlus className="w-4 h-4" />
                                )}
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif"
                                  disabled={uploadingImageTarget !== null}
                                  onChange={(e) => void handleUploadOptionImage(opt.lbl, e)}
                                  className="hidden"
                                />
                              </label>
                            </div>
                            {optImg && (
                              <div className="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                                <img
                                  src={optImg}
                                  alt={`Gambar Opsi ${opt.lbl}`}
                                  className="max-h-14 max-w-[120px] rounded object-contain"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreservedOptImages((prev) => {
                                      const next = { ...prev };
                                      delete next[opt.lbl];
                                      return next;
                                    })
                                  }
                                  aria-label={`Hapus gambar Opsi ${opt.lbl}`}
                                  className="p-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {qType === 'BENAR_SALAH' && (
                    <div className="space-y-2.5">
                      {(
                        [
                          { lbl: 'A', val: optA, setVal: setOptA, bs: bsA, setBs: setBsA },
                          { lbl: 'B', val: optB, setVal: setOptB, bs: bsB, setBs: setBsB },
                          { lbl: 'C', val: optC, setVal: setOptC, bs: bsC, setBs: setBsC },
                          { lbl: 'D', val: optD, setVal: setOptD, bs: bsD, setBs: setBsD },
                        ] as const
                      ).map((row) => (
                        <div key={row.lbl} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            placeholder={`Pernyataan ${row.lbl}`}
                            value={row.val}
                            onChange={(e) => row.setVal(e.target.value)}
                            className={`${INPUT_CLASS} sm:col-span-3`}
                          />
                          <select
                            value={row.bs}
                            onChange={(e) => row.setBs(e.target.value as 'BENAR' | 'SALAH')}
                            className={INPUT_CLASS}
                          >
                            <option value="BENAR">Benar</option>
                            <option value="SALAH">Salah</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}

                  {qType === 'MENJODOHKAN' && (
                    <div className="space-y-2.5">
                      {(
                        [
                          { lbl: 'A', val: optA, setVal: setOptA, pair: pairA, setPair: setPairA },
                          { lbl: 'B', val: optB, setVal: setOptB, pair: pairB, setPair: setPairB },
                          { lbl: 'C', val: optC, setVal: setOptC, pair: pairC, setPair: setPairC },
                          { lbl: 'D', val: optD, setVal: setOptD, pair: pairD, setPair: setPairD },
                        ] as const
                      ).map((row) => (
                        <div key={row.lbl} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder={`Sisi Kiri ${row.lbl}`}
                            value={row.val}
                            onChange={(e) => row.setVal(e.target.value)}
                            className={INPUT_CLASS}
                          />
                          <input
                            type="text"
                            placeholder={`Pasangan Benar ${row.lbl}`}
                            value={row.pair}
                            onChange={(e) => row.setPair(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2">
                    {editingQuestionId && (
                      <button
                        type="button"
                        onClick={() => resetQuestionForm(true)}
                        className="px-4 min-h-[44px] py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold cursor-pointer"
                      >
                        Batal Edit
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={uploadingImageTarget !== null || uploadingAudio}
                      className="w-full sm:w-auto px-5 min-h-[44px] py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm shadow-brand-600/20 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      {uploadingImageTarget !== null
                        ? 'Mengunggah gambar...'
                        : uploadingAudio
                          ? 'Mengunggah audio...'
                          : editingQuestionId
                            ? 'Simpan Perubahan'
                            : 'Simpan Soal'}
                    </button>
                  </div>
                </form>

                <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Daftar Soal ({questions.length})
                      </h3>
                      {questionMediaSummary.imageCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                          <ImagePlus className="w-3 h-3" />
                          {questionMediaSummary.imageCount} Gambar
                        </span>
                      )}
                      {questionMediaSummary.audioCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-[11px] font-semibold">
                          <Volume2 className="w-3 h-3" />
                          {questionMediaSummary.audioCount} Audio
                        </span>
                      )}
                      {questionMediaSummary.formulaCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 text-[11px] font-semibold">
                          {questionMediaSummary.formulaCount} Rumus
                        </span>
                      )}
                    </div>
                    {questions.length > 0 && (
                      <button
                        type="button"
                        disabled={previewLoadingId === `bank:${selectedBankId}`}
                        onClick={() => void handleOpenBankPreview()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-brand-300 dark:border-brand-700 text-brand-700 dark:text-brand-300 text-xs font-semibold hover:bg-brand-50 dark:hover:bg-brand-950/40 cursor-pointer disabled:opacity-50"
                      >
                        {previewLoadingId === `bank:${selectedBankId}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>Pratinjau Ujian</span>
                      </button>
                    )}
                  </div>
                  {questions.length === 0 ? (
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                      Belum ada soal. Tambah manual atau impor file Word (.docx).
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {questions.map((q, idx) => {
                        const hasImg = Boolean(q.question_image_url) || Boolean(q.options?.some((o) => o.option_image_url));
                        const hasFormula = /\$|\\\(|\\frac/.test(q.question_text) || Boolean(q.options?.some((o) => /\$|\\\(|\\frac/.test(o.option_text)));
                        return (
                        <div
                          key={q.id}
                          className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-[11px] font-bold">
                                #{idx + 1} • {q.question_type}
                              </span>
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Bobot {q.weight}
                              </span>
                              {hasImg && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                  <ImagePlus className="w-3 h-3" />
                                  Gambar
                                </span>
                              )}
                              {hasFormula && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 text-[11px] font-semibold">
                                  Rumus
                                </span>
                              )}
                              {q.audio_url && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-semibold">
                                  <Volume2 className="w-3 h-3" />
                                  Audio ({q.audio_max_plays && q.audio_max_plays > 0 ? `maks ${q.audio_max_plays}x` : 'tak terbatas'})
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                              <CbtMathText text={q.question_text} />
                            </div>
                            {q.audio_url && (
                              <audio controls src={q.audio_url} className="h-8 max-w-xs" />
                            )}
                            {q.question_image_url && (
                              <img
                                src={q.question_image_url}
                                alt={`Gambar soal #${idx + 1}`}
                                className="max-h-36 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-900"
                              />
                            )}
                            {q.options && q.options.length > 0 && (
                              <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1.5 pt-0.5">
                                {q.options.map((o) => (
                                  <span
                                    key={o.id}
                                    className={`inline-flex items-center gap-1.5 ${o.is_correct ? 'font-bold text-emerald-600 dark:text-emerald-400' : ''}`}
                                  >
                                    <span>
                                      {o.option_label}. <CbtMathText text={o.option_text} />
                                      {o.pair_text ? (
                                        <>
                                          {' ↔ '}
                                          <CbtMathText text={o.pair_text} />
                                        </>
                                      ) : null}
                                    </span>
                                    {o.option_image_url && (
                                      <img
                                        src={o.option_image_url}
                                        alt={`Gambar opsi ${o.option_label}`}
                                        className="h-8 w-auto rounded border border-slate-200 dark:border-slate-700 object-contain"
                                      />
                                    )}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Edit soal nomor ${idx + 1}`}
                            onClick={() => handleStartEditQuestion(q)}
                            className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/40 rounded-lg shrink-0 transition-colors cursor-pointer"
                            title="Edit Soal"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus soal nomor ${idx + 1}`}
                            onClick={() => {
                              void softDeleteQuestion(q.id)
                                .then(() => listQuestionsByBank(selectedBankId).then(setQuestions))
                                .catch((err) =>
                                  notify('error', err instanceof Error ? err.message : 'Gagal menghapus soal.')
                                );
                            }}
                            className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg shrink-0 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 sm:p-10 text-center text-sm text-slate-500 dark:text-slate-400 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/50">
                Pilih atau buat Bank Soal di kiri untuk mulai menambah soal.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL UJIAN */}
      {activeTab === 'exams' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <form onSubmit={handleCreateExam} className={`lg:col-span-4 ${CARD_CLASS} p-4 sm:p-5 space-y-3.5 h-fit`}>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Buat Jadwal Ujian Baru
            </h2>
            <div>
              <label htmlFor="cbt-exam-title" className={LABEL_CLASS}>
                Judul Ujian
              </label>
              <input
                id="cbt-exam-title"
                type="text"
                placeholder="Contoh: SAS Ganjil Matematika"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                required
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="cbt-exam-bank" className={LABEL_CLASS}>
                Bank Soal Sumber
              </label>
              <select
                id="cbt-exam-bank"
                value={examBankId}
                onChange={(e) => setExamBankId(e.target.value)}
                required
                className={INPUT_CLASS}
              >
                <option value="">-- Pilih Bank Soal --</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.subject})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className={LABEL_CLASS}>
                Kelas Peserta <span className="font-normal text-slate-400">(kosongkan = semua kelas)</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1">
                {classes.map((c) => {
                  const checked = examClassIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setExamClassIds((prev) =>
                          checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`px-3 min-h-[36px] py-1 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        checked
                          ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="cbt-exam-date" className={LABEL_CLASS}>
                  Tanggal
                </label>
                <input
                  id="cbt-exam-date"
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  required
                  className="w-full px-2.5 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div className="grid grid-cols-2 sm:contents gap-2.5">
                <div>
                  <label htmlFor="cbt-exam-start" className={LABEL_CLASS}>
                    Mulai
                  </label>
                  <input
                    id="cbt-exam-start"
                    type="time"
                    value={examStart}
                    onChange={(e) => setExamStart(e.target.value)}
                    required
                    className="w-full px-2.5 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                <div>
                  <label htmlFor="cbt-exam-end" className={LABEL_CLASS}>
                    Selesai
                  </label>
                  <input
                    id="cbt-exam-end"
                    type="time"
                    value={examEnd}
                    onChange={(e) => setExamEnd(e.target.value)}
                    required
                    className="w-full px-2.5 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="cbt-exam-duration" className={LABEL_CLASS}>
                  Durasi (mnt)
                </label>
                <input
                  id="cbt-exam-duration"
                  type="number"
                  min={5}
                  value={examDuration}
                  onChange={(e) => setExamDuration(Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cbt-exam-cheat" className={LABEL_CLASS}>
                  Maks. Curang
                </label>
                <input
                  id="cbt-exam-cheat"
                  type="number"
                  min={0}
                  value={examMaxCheat}
                  onChange={(e) => setExamMaxCheat(Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="cbt-exam-token" className={LABEL_CLASS}>
                  Token
                </label>
                <input
                  id="cbt-exam-token"
                  type="text"
                  value={examToken}
                  onChange={(e) => setExamToken(e.target.value.toUpperCase())}
                  className={`${INPUT_CLASS} font-mono font-bold uppercase tracking-wider text-center`}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm shadow-brand-600/20 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
            >
              Terbitkan Ujian
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {exams.length === 0 ? (
              <div className="p-8 sm:p-10 text-center text-sm text-slate-500 dark:text-slate-400 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/50">
                Belum ada jadwal ujian. Buat jadwal ujian baru di sebelah kiri.
              </div>
            ) : (
              exams.map((ex) => (
                <div
                  key={ex.id}
                  className={`${CARD_CLASS} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base text-slate-900 dark:text-white">
                        {ex.title}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          ex.status === 'Aktif'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : ex.status === 'Selesai'
                              ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {ex.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{ex.subject}</span>
                      <span>•</span>
                      <span>
                        {ex.exam_date} ({ex.start_time.slice(0, 5)}–{ex.end_time.slice(0, 5)} WIB)
                      </span>
                      <span>•</span>
                      <span>{ex.duration_minutes} menit</span>
                    </div>
                    <div className="pt-0.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(ex.token, `Token ujian disalin: ${ex.token}`)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border border-brand-200/80 dark:border-brand-800/70 text-xs font-mono font-bold tracking-wider hover:bg-brand-100 dark:hover:bg-brand-900/60 transition cursor-pointer"
                        title="Klik untuk menyalin token"
                      >
                        <span>TOKEN: {ex.token}</span>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={loading || rotatingTokenExamId === ex.id}
                        onClick={() => void handleRotateExamToken(ex)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer disabled:opacity-50"
                        title="Ganti token login ujian baru"
                      >
                        {rotatingTokenExamId === ex.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="w-3.5 h-3.5" />
                        )}
                        <span>Rotasi Token</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loading || previewLoadingId === ex.id}
                      onClick={() => void handleOpenExamPreview(ex)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-semibold text-sky-700 dark:text-sky-300 transition cursor-pointer disabled:opacity-50"
                    >
                      {previewLoadingId === ex.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>Pratinjau Ujian</span>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handlePrintCards(ex)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] py-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/70 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-xs font-semibold text-brand-700 dark:text-brand-300 transition cursor-pointer disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak Kartu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateExamStatus(ex.id, ex.status === 'Aktif' ? 'Selesai' : 'Aktif')
                          .then(loadCoreData)
                          .catch((err) =>
                            notify('error', err instanceof Error ? err.message : 'Gagal mengubah status ujian.')
                          )
                      }
                      className="flex-1 sm:flex-none px-3.5 min-h-[40px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                    >
                      {ex.status === 'Aktif' ? 'Tutup Ujian' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ujian ${ex.title}`}
                      onClick={() => {
                        if (window.confirm(`Hapus ujian "${ex.title}"?`)) {
                          void softDeleteExam(ex.id)
                            .then(loadCoreData)
                            .catch((err) =>
                              notify('error', err instanceof Error ? err.message : 'Gagal menghapus ujian.')
                            );
                        }
                      }}
                      className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MONITORING LIVE */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <select
              aria-label="Pilih ujian untuk monitoring"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className={`${INPUT_CLASS} sm:max-w-md`}
            >
              {exams.length === 0 && <option value="">Belum ada ujian</option>}
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.token})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadExamOperationalData(selectedExamId, { scope: 'monitoring' })}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan Data</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoRefreshMon((prev) => !prev)}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ${
                autoRefreshMon
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
              }`}
            >
              {autoRefreshMon ? 'Live 20d: ON' : 'Live 20d: OFF'}
            </button>
            {selectedExam && (
              <button
                type="button"
                disabled={loading || rotatingTokenExamId === selectedExam.id}
                onClick={() => void handleRotateExamToken(selectedExam)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50"
                title="Ganti token login ujian terpilih"
              >
                {rotatingTokenExamId === selectedExam.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>Rotasi Token</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading || !selectedExamId}
              onClick={() => void handleFinalizeExpired()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50"
            >
              Finalisasi Expired
            </button>
          </div>

          {monitoringProgress.total > 0 && (
            <div className={`${CARD_CLASS} p-4 space-y-2.5`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Progres Peserta
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold tabular-nums">
                    Selesai {monitoringProgress.submitted}/{monitoringProgress.total} ({monitoringProgress.submittedPct}%)
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold tabular-nums">
                    Mengerjakan {monitoringProgress.inProgress}
                  </span>
                </div>
                {monitoringProgress.flagged > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold tabular-nums">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {monitoringProgress.flagged} terindikasi curang
                  </span>
                )}
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-label="Progres pengumpulan peserta CBT">
                {monitoringProgress.submitted > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${(monitoringProgress.submitted / monitoringProgress.total) * 100}%` }}
                  />
                )}
                {monitoringProgress.inProgress > 0 && (
                  <div
                    className="h-full bg-sky-500 transition-all duration-300"
                    style={{ width: `${(monitoringProgress.inProgress / monitoringProgress.total) * 100}%` }}
                  />
                )}
              </div>
            </div>
          )}

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {monitoringRows.length === 0 ? (
              <div className={`${CARD_CLASS} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
                Belum ada peserta pada ujian ini.
              </div>
            ) : (
              monitoringRows.map((row) => {
                const isExpanded = expandedCheatId === row.id;
                return (
                  <div key={row.id} className={`${CARD_CLASS} p-4 space-y-3`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {row.student_name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.student_nis && row.student_nis !== '-' ? `NIS ${row.student_nis} • ` : ''}
                          {row.class_name}
                        </div>
                      </div>
                      {row.cheat_count > 0 ? (
                        <button
                          type="button"
                          onClick={() => setExpandedCheatId(isExpanded ? null : row.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-xs font-semibold shrink-0 cursor-pointer"
                          title="Klik untuk melihat detail pelanggaran"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" /> {row.cheat_count}x
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-semibold shrink-0">
                          Aman
                        </span>
                      )}
                    </div>
                    {isExpanded && row.cheat_details.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 space-y-1 text-xs">
                        <div className="font-bold text-rose-700 dark:text-rose-300">Riwayat Pelanggaran:</div>
                        {row.cheat_details.map((d, idx) => (
                          <div key={`${row.id}-m-${idx}`} className="flex items-center justify-between gap-2 text-rose-800 dark:text-rose-200">
                            <span className="font-mono text-[11px]">{d.violation_type}</span>
                            <span className="text-[11px] opacity-80 shrink-0">
                              {new Date(d.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Status: {row.status}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {row.status === 'IN_PROGRESS' && (
                          <>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => void handleForceSubmit(row)}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:text-rose-300 text-rose-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              <StopCircle className="w-3.5 h-3.5" /> Paksa Kumpulkan
                            </button>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => void handleExtendDeadline(row, 15)}
                              className="inline-flex items-center gap-1 px-2.5 min-h-[38px] py-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 dark:bg-sky-950/60 dark:text-sky-300 text-sky-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                              title="Tambah waktu 15 menit"
                            >
                              +15m
                            </button>
                          </>
                        )}
                        {(row.status === 'SUBMITTED' || row.status === 'FORCE_SUBMITTED') && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => openReopenDialog(row)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 text-emerald-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Buka Ulang
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleResetStudentSession(row)}
                          className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 text-amber-800 text-xs font-semibold transition cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" /> Reset Login
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className={`hidden md:block overflow-x-auto ${CARD_CLASS}`}>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">Siswa</th>
                  <th className="px-4 py-3.5">Kelas</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Pelanggaran</th>
                  <th className="px-4 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {monitoringRows.map((row) => {
                  const isExpanded = expandedCheatId === row.id;
                  return (
                    <React.Fragment key={row.id}>
                      <tr className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white">
                          {row.student_name}
                          {row.student_nis && row.student_nis !== '-' && (
                            <span className="text-xs font-normal text-slate-400"> ({row.student_nis})</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">{row.class_name}</td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300">{row.status}</td>
                        <td className="px-4 py-3.5">
                          {row.cheat_count > 0 ? (
                            <button
                              type="button"
                              onClick={() => setExpandedCheatId(isExpanded ? null : row.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
                              title="Klik untuk melihat detail log kecurangan"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" /> {row.cheat_count}x (Detail)
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Aman</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {row.status === 'IN_PROGRESS' && (
                              <>
                                <button
                                  type="button"
                                  disabled={loading}
                                  onClick={() => void handleForceSubmit(row)}
                                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:text-rose-300 text-rose-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                                >
                                  <StopCircle className="w-3.5 h-3.5" /> Paksa Kumpulkan
                                </button>
                                <button
                                  type="button"
                                  disabled={loading}
                                  onClick={() => void handleExtendDeadline(row, 15)}
                                  className="inline-flex items-center gap-1 px-2.5 min-h-[36px] py-1.5 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-950/60 dark:text-sky-300 text-sky-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                                  title="Tambah waktu 15 menit"
                                >
                                  +15m
                                </button>
                              </>
                            )}
                            {(row.status === 'SUBMITTED' || row.status === 'FORCE_SUBMITTED') && (
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => openReopenDialog(row)}
                                className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 text-emerald-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Buka Ulang
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleResetStudentSession(row)}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 text-amber-800 text-xs font-semibold transition cursor-pointer"
                            >
                              <Unlock className="w-3.5 h-3.5" /> Reset Login
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && row.cheat_details.length > 0 && (
                        <tr className="bg-rose-50/50 dark:bg-rose-950/20">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="text-xs font-bold text-rose-700 dark:text-rose-300 mb-1.5">
                              Detail Log Pelanggaran — {row.student_name}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {row.cheat_details.map((d, idx) => (
                                <span
                                  key={`${row.id}-d-${idx}`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-[11px] font-medium text-rose-800 dark:text-rose-200"
                                >
                                  <span className="font-mono font-bold">{d.violation_type}</span>
                                  <span className="text-slate-400">•</span>
                                  <span>
                                    {new Date(d.created_at).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {monitoringRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada peserta pada ujian ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: HASIL & SINKRONISASI NILAI */}
      {activeTab === 'results' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                <select
                  aria-label="Pilih ujian untuk hasil nilai"
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className={`${INPUT_CLASS} sm:max-w-sm`}
                >
                  {exams.length === 0 && <option value="">Belum ada ujian</option>}
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.subject})
                    </option>
                  ))}
                </select>
                <div className="relative flex items-center sm:min-w-[260px]">
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 absolute left-3 pointer-events-none" />
                  <select
                    aria-label="Pilih semester tujuan sinkronisasi"
                    value={effectiveSyncSemesterId}
                    onChange={(e) => setSyncSemesterId(e.target.value)}
                    disabled={semesterLoading || loading}
                    className={`${INPUT_CLASS} pl-9`}
                  >
                    {semesters.length === 0 && !activeSemester && (
                      <option value="">
                        {semesterLoading ? 'Memuat semester...' : 'Belum ada semester aktif'}
                      </option>
                    )}
                    {semesters.length === 0 && activeSemester && (
                      <option value={activeSemester.id}>
                        {formatSemesterOptionLabel(activeSemester)}
                      </option>
                    )}
                    {semesters.map((sem) => (
                      <option key={sem.id} value={sem.id}>
                        {formatSemesterOptionLabel(sem)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  disabled={loading || resultRows.length === 0}
                  className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2.5 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/70 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-700 dark:text-brand-300 text-sm font-semibold disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Ekspor Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSyncToAcademicRecords()}
                  disabled={
                    loading ||
                    semesterLoading ||
                    resultRows.length === 0 ||
                    !effectiveSyncSemesterId ||
                    isSyncSemesterLocked ||
                    hasSavingEssays ||
                    hasInvalidEssays
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition-all cursor-pointer"
                >
                  {hasSavingEssays ? (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {hasSavingEssays
                      ? `Menyimpan Skor Esai (${savingEssayCount})...`
                      : 'Sinkronkan ke Nilai Akademik'}
                  </span>
                </button>
              </div>
            </div>

            {/* Semester Target & Sync Readiness Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80">
              {isSyncSemesterLocked ? (
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-medium">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    Semester tujuan terkunci — nilai tidak dapat disinkronkan. Pilih semester aktif yang tidak terkunci.
                  </span>
                </div>
              ) : !effectiveSyncSemesterId && !semesterLoading ? (
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Semester aktif belum ditemukan. Atur semester aktif di Pengaturan Semester agar nilai muncul di Daftar Nilai &amp; Rapor.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Target sinkronisasi Daftar Nilai &amp; Rapor:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedSyncSemester
                        ? formatSemesterOptionLabel(selectedSyncSemester)
                        : activeSemester
                          ? formatSemesterOptionLabel(activeSemester)
                          : 'Memuat...'}
                    </strong>
                  </span>
                </div>
              )}
              {hasInvalidEssays && (
                <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Perbaiki skor esai tidak valid sebelum sinkronisasi
                </span>
              )}
            </div>
          </div>

          {/* Mobile Result Cards */}
          <div className="space-y-3 md:hidden">
            {resultRows.length === 0 ? (
              <div className={`${CARD_CLASS} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
                Belum ada hasil ujian yang masuk.
              </div>
            ) : (
              resultRows.map((r) => (
                <div key={r.id} className={`${CARD_CLASS} p-4 flex items-center justify-between gap-3`}>
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {r.student_name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      NIS {r.student_nis} • {r.class_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      B: {r.correct_count} / S: {r.wrong_count} / K: {r.unanswered_count} •{' '}
                      <span className={r.synced_to_academic_records ? 'text-emerald-600 font-semibold' : ''}>
                        {r.synced_to_academic_records ? 'Sudah Sinkron' : 'Belum Sinkron'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-2xl font-extrabold leading-none ${
                        r.is_passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {r.final_grade}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mt-1">
                      {r.is_passed ? 'Tuntas' : 'Remidi'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Result Table */}
          <div className={`hidden md:block overflow-x-auto ${CARD_CLASS}`}>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3.5">Siswa</th>
                  <th className="px-4 py-3.5">Kelas</th>
                  <th className="px-4 py-3.5">Benar / Salah / Kosong</th>
                  <th className="px-4 py-3.5">Nilai Akhir</th>
                  <th className="px-4 py-3.5">Status Sinkron</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {resultRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white">
                      {r.student_name}{' '}
                      <span className="text-xs font-normal text-slate-400">({r.student_nis})</span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">{r.class_name}</td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {r.correct_count} / {r.wrong_count} / {r.unanswered_count}
                    </td>
                    <td className="px-4 py-3.5 font-extrabold">
                      <span className={r.is_passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                        {r.final_grade}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full font-semibold ${
                          r.synced_to_academic_records
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {r.synced_to_academic_records ? 'Sudah Sinkron' : 'Belum'}
                      </span>
                    </td>
                  </tr>
                ))}
                {resultRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada hasil ujian yang masuk.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {essayRows.length > 0 && (
            <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-3`}>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Koreksi Jawaban Essay ({essayRows.length})
              </h3>
              <div className="space-y-3">
                {essayRows.map((er) => {
                  const draftValue = essayDraftScores[er.id] ?? String(er.score_obtained);
                  const isSavingThis = Boolean(essaySavingIds[er.id]);
                  const serverError = essayErrorMap[er.id];
                  const trimmedDraft = draftValue.trim();
                  const parsedDraft = Number(trimmedDraft);
                  const isOutOfRange =
                    trimmedDraft !== '' &&
                    Number.isFinite(parsedDraft) &&
                    (parsedDraft < 0 || parsedDraft > er.max_score);
                  const isModified =
                    trimmedDraft !== '' &&
                    Number.isFinite(parsedDraft) &&
                    Math.min(er.max_score, Math.max(0, parsedDraft)) !== er.score_obtained;

                  return (
                    <div
                      key={er.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {er.student_name} <span className="font-normal text-slate-400">({er.student_nis})</span>
                        <div className="font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                          {er.question_text}
                        </div>
                      </div>
                      <div className="text-sm text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700 whitespace-pre-line">
                        {er.student_answer || '(Tidak dijawab)'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label
                          htmlFor={`essay-score-${er.id}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Skor:
                        </label>
                        <input
                          id={`essay-score-${er.id}`}
                          type="number"
                          min={0}
                          max={er.max_score}
                          step={0.5}
                          value={draftValue}
                          disabled={isSavingThis}
                          onChange={(e) => handleEssayScoreChange(er, e.target.value)}
                          onBlur={(e) => void commitEssayScore(er, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitEssayScore(er, e.currentTarget.value);
                            }
                          }}
                          className={`w-24 px-3 py-1.5 min-h-[40px] rounded-xl border bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 disabled:opacity-60 ${
                            serverError || isOutOfRange
                              ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-500'
                              : 'border-slate-300 dark:border-slate-700 focus:ring-brand-500'
                          }`}
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">/ maks {er.max_score}</span>
                        {isSavingThis ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-400">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Menyimpan...
                          </span>
                        ) : isModified ? (
                          <button
                            type="button"
                            onClick={() => void commitEssayScore(er)}
                            className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition cursor-pointer"
                          >
                            Simpan
                          </button>
                        ) : (
                          !serverError &&
                          !isOutOfRange && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Tersimpan
                            </span>
                          )
                        )}
                      </div>
                      {(serverError || isOutOfRange) && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                          {serverError ||
                            `Nilai harus antara 0 dan ${er.max_score} (akan otomatis disesuaikan saat disimpan).`}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Analisis Butir Soal (27% Atas/Bawah) */}
          <div className={`${CARD_CLASS} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-brand-600" />
                  Analisis Butir Soal (Metode 27% Atas/Bawah)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Menghitung Tingkat Kesukaran (P) dan Daya Pembeda (D) dari hasil ujian terpilih.
                </p>
              </div>
              <button
                type="button"
                disabled={analysisLoading || !selectedExamId}
                onClick={() => void handleLoadItemAnalysis()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                {analysisLoading ? 'Menghitung...' : 'Hitung Analisis Butir'}
              </button>
            </div>
            {analysisRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Tipe</th>
                      <th className="px-3 py-2">Benar</th>
                      <th className="px-3 py-2">Kesukaran (P)</th>
                      <th className="px-3 py-2">Daya Beda (D)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {analysisRows.map((a) => (
                      <tr key={a.question_id}>
                        <td className="px-3 py-2 font-semibold">#{a.order_number}</td>
                        <td className="px-3 py-2">{a.question_type}</td>
                        <td className="px-3 py-2">{a.correct_count}/{a.total_participants}</td>
                        <td className="px-3 py-2">{a.difficulty_p} ({a.difficulty_label})</td>
                        <td className="px-3 py-2 font-medium">{a.discrimination_d} ({a.discrimination_label})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Pratinjau Ujian (Student Preview Mode) */}
      <CbtExamPreviewModal
        isOpen={previewModalState.isOpen}
        onClose={() => setPreviewModalState((prev) => ({ ...prev, isOpen: false }))}
        title={previewModalState.title}
        subject={previewModalState.subject}
        durationMinutes={previewModalState.durationMinutes}
        randomizeOptions={previewModalState.randomizeOptions}
        questions={previewModalState.questions}
      />

      {/* Modal Buka Ulang Sesi Peserta */}
      {reopenTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cbt-reopen-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2
                  id="cbt-reopen-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Buka Ulang Ujian Peserta</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {reopenTarget.student_name}
                  {reopenTarget.student_nis && reopenTarget.student_nis !== '-'
                    ? ` (NIS ${reopenTarget.student_nis})`
                    : ''}{' '}
                  • {reopenTarget.class_name}
                </p>
              </div>
              <button
                type="button"
                disabled={reopening}
                onClick={() => setReopenTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer disabled:opacity-50"
                aria-label="Tutup dialog buka ulang"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Status peserta akan dikembalikan ke <strong>IN_PROGRESS</strong> dan jawaban yang sudah tersimpan tetap aman. Pilih tambahan waktu pengerjaan:
              </p>
              <div className="grid grid-cols-4 gap-2">
                {[15, 30, 45, 60].map((mins) => {
                  const selected = reopenExtraMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={reopening}
                      onClick={() => setReopenExtraMinutes(mins)}
                      className={`min-h-[42px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                        selected
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      +{mins} mnt
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={reopening}
                onClick={() => setReopenTarget(null)}
                className="px-4 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={reopening}
                onClick={() => void handleConfirmReopen()}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
              >
                {reopening ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>{reopening ? 'Membuka Ulang...' : `Buka Ulang (+${reopenExtraMinutes} mnt)`}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CbtDashboardPage;
