/**
 * Lightweight, Offline-Resilient Student Exam Runner for 100+ Concurrent Students
 * Route: /cbt/ujian (public standalone route in src/App.tsx)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid2X2,
  Maximize2,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CbtBatchAnswerItem,
  CbtSanitizedQuestion,
  CbtStartExamResponse,
  CbtSubmitExamResponse,
} from '@/types/cbt';
import {
  sanitizeCbtAudioUrl,
  studentRecordCheat,
  studentSaveAnswersBatch,
  studentStartExam,
  studentSubmitExam,
} from '@/services/cbtService';
import {
  ACTIVE_SESSION_KEY,
  CHEAT_QUEUE_PREFIX,
  ESSAY_MAX_LENGTH,
  QUEUE_KEY_PREFIX,
  formatClock,
  getOrCreateDeviceFingerprint,
  getOrientationAngle,
  isAnswerFilled,
  safeParseJson,
  safeReadSessionStorage,
  safeReadStorage,
  safeRemoveSessionStorage,
  safeRemoveStorage,
  safeWriteSessionStorage,
  safeWriteStorage,
  type PersistedCbtSession,
} from './utils/cbtStudentExamHelpers';
import { RetryableExamImage } from './components/RetryableExamImage';
import { CbtExamSubmittedScreen, type SubmittedReceiptMeta } from './components/CbtExamSubmittedScreen';
import { CbtExamLoginScreen } from './components/CbtExamLoginScreen';
import { CbtExamNavigatorSidebar } from './components/CbtExamNavigatorSidebar';
import { CbtMathText } from './components/CbtMathText';
import { CbtAudioPlayer } from './components/CbtAudioPlayer';

const CbtStudentExamPage: React.FC = () => {
  // Login state
  const [nis, setNis] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [examToken, setExamToken] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return (sp.get('token') ?? '').trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Active exam state
  const [session, setSession] = useState<CbtStartExamResponse | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [answers, setAnswers] = useState<Record<string, { answer: unknown; is_doubt: boolean }>>({});
  const [remainingSec, setRemainingSec] = useState(0);
  const [cheatCount, setCheatCount] = useState(0);
  const [cheatWarningBanner, setCheatWarningBanner] = useState<string>('');
  const [fullscreenBlocked, setFullscreenBlocked] = useState<boolean>(false);
  const [showSubmitModal, setShowSubmitModal] = useState<boolean>(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const initialViewportRef = useRef<{ w: number; h: number } | null>(null);
  const enteredFullscreenRef = useRef<boolean>(false);
  const isFlushingRef = useRef<boolean>(false);
  const flushPromiseRef = useRef<Promise<boolean> | null>(null);
  const deadlineMsRef = useRef<number>(0);
  const jitterTimerRef = useRef<number | null>(null);
  const [fontScale, setFontScale] = useState<'normal' | 'large'>('normal');
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'pending'>('idle');
  const [dirtyCount, setDirtyCount] = useState(0);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [submittedResult, setSubmittedResult] = useState<CbtSubmitExamResponse | null>(null);
  const [receiptMeta, setReceiptMeta] = useState<SubmittedReceiptMeta | null>(null);

  const dirtyQueueRef = useRef<Map<string, CbtBatchAnswerItem>>(new Map());
  const lastCheatTsRef = useRef<number>(0);
  const autoSubmittedRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const autoSubmitRetryCountRef = useRef<number>(0);
  const autoSubmitNextRetryAtRef = useRef<number>(0);
  const lastOrientationRef = useRef<number | null>(getOrientationAngle());
  const lastInternalInteractTsRef = useRef<number>(0);
  const blurTimerRef = useRef<number | null>(null);
  const restoredFromStorageRef = useRef<boolean>(false);
  const flushAnswerQueueRef = useRef<(forceHeartbeat?: boolean) => Promise<boolean>>(async () => false);
  const isFlushingCheatsRef = useRef<boolean>(false);
  const lastZoomEscTsRef = useRef<number>(0);
  const syncFeedbackTimerRef = useRef<number | null>(null);
  const answeredCountRef = useRef<number>(0);
  const totalQuestionsRef = useRef<number>(0);

  const clearSensitiveLoginInputs = useCallback(() => {
    setNis('');
    setAccessCode('');
  }, []);

  const clearActiveSessionStorage = useCallback(() => {
    safeRemoveSessionStorage(ACTIVE_SESSION_KEY);
  }, []);

  const questions: CbtSanitizedQuestion[] = useMemo(
    () => session?.questions ?? [],
    [session]
  );
  const currentQ = questions[currentIdx];

  const answeredCount = useMemo(
    () => questions.filter((q) => isAnswerFilled(answers[q.question_id]?.answer, q)).length,
    [answers, questions]
  );

  useEffect(() => {
    answeredCountRef.current = answeredCount;
    totalQuestionsRef.current = questions.length;
  }, [answeredCount, questions.length]);

  useEffect(() => {
    return () => {
      if (syncFeedbackTimerRef.current !== null) {
        window.clearTimeout(syncFeedbackTimerRef.current);
      }
    };
  }, []);

  const captureReceiptMeta = useCallback(
    (
      activeSession: CbtStartExamResponse,
      result: CbtSubmitExamResponse | null | undefined,
      statusLabel: string
    ) => {
      setReceiptMeta({
        examTitle: result?.result?.exam_title || activeSession.exam?.title || 'Ujian CBT',
        subject: activeSession.exam?.subject || undefined,
        studentName: activeSession.student?.name || 'Peserta Ujian',
        studentNis: activeSession.student?.nis ?? null,
        participantId: result?.result?.participant_id || activeSession.participant_id || '',
        submittedAt: result?.result?.submitted_at || new Date().toISOString(),
        answeredCount: answeredCountRef.current,
        totalQuestions: totalQuestionsRef.current,
        statusLabel,
      });
    },
    []
  );

  // Restore active exam metadata (without raw credentials) across reload or mobile tab eviction
  useEffect(() => {
    const raw = safeReadSessionStorage(ACTIVE_SESSION_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedCbtSession>;
      if (
        !parsed?.session?.session_token ||
        !parsed.session.participant_id ||
        !Array.isArray(parsed.session.questions)
      ) {
        safeRemoveSessionStorage(ACTIVE_SESSION_KEY);
        return;
      }

      const pid = parsed.session.participant_id;
      const merged: Record<string, { answer: unknown; is_doubt: boolean }> = {
        ...(parsed.session.saved_answers ?? {}),
        ...(parsed.answers ?? {}),
      };
      const rawQueue = safeReadStorage(`${QUEUE_KEY_PREFIX}${pid}`);
      dirtyQueueRef.current.clear();
      if (rawQueue) {
        try {
          const parsedQueue = JSON.parse(rawQueue);
          if (Array.isArray(parsedQueue)) {
            for (const item of parsedQueue as CbtBatchAnswerItem[]) {
              if (item && typeof item.question_id === 'string') {
                merged[item.question_id] = { answer: item.answer, is_doubt: Boolean(item.is_doubt) };
                dirtyQueueRef.current.set(item.question_id, item);
              }
            }
          }
        } catch {
          safeRemoveStorage(`${QUEUE_KEY_PREFIX}${pid}`);
        }
      }

      const restoredDeadline =
        typeof parsed.deadlineMs === 'number' && parsed.deadlineMs > 0
          ? parsed.deadlineMs
          : Date.now() + (parsed.session.remaining_seconds ?? 0) * 1000;
      const restoredRemaining = Math.max(0, Math.ceil((restoredDeadline - Date.now()) / 1000));
      const maxIdx = Math.max(0, parsed.session.questions.length - 1);
      const restoredIdx = Math.min(Math.max(0, Number(parsed.currentIdx) || 0), maxIdx);

      deadlineMsRef.current = restoredDeadline;
      autoSubmittedRef.current = false;
      autoSubmitRetryCountRef.current = 0;
      autoSubmitNextRetryAtRef.current = 0;
      restoredFromStorageRef.current = true;
      setAnswers(merged);
      setRemainingSec(restoredRemaining);
      setCurrentIdx(restoredIdx);
      setCheatCount(Number(parsed.cheatCount ?? parsed.session.cheat_count ?? 0));
      setDirtyCount(dirtyQueueRef.current.size);
      setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
      setSession(parsed.session);
    } catch {
      safeRemoveSessionStorage(ACTIVE_SESSION_KEY);
    }
  }, []);

  // Persist active exam metadata (without raw credentials) to sessionStorage
  useEffect(() => {
    if (!session?.session_token || !session.participant_id) return;
    const payload: PersistedCbtSession = {
      session,
      deadlineMs: deadlineMsRef.current,
      currentIdx,
      answers,
      cheatCount,
    };
    safeWriteSessionStorage(ACTIVE_SESSION_KEY, JSON.stringify(payload));
  }, [answers, cheatCount, currentIdx, session]);

  // Persist offline queue to localStorage so reload/signal drop never loses answers
  const persistDirtyQueue = useCallback((participantId: string) => {
    const arr = Array.from(dirtyQueueRef.current.values());
    safeWriteStorage(`${QUEUE_KEY_PREFIX}${participantId}`, JSON.stringify(arr));
  }, []);

  const flushAnswerQueue = useCallback(async (forceHeartbeat = false): Promise<boolean> => {
    if (!session?.session_token || !session.participant_id) return false;
    if (flushPromiseRef.current) return flushPromiseRef.current;
    if (!navigator.onLine) return dirtyQueueRef.current.size === 0;
    if (dirtyQueueRef.current.size === 0 && !forceHeartbeat) return true;

    const run = (async (): Promise<boolean> => {
      isFlushingRef.current = true;
      const batch = Array.from(dirtyQueueRef.current.values());
      if (batch.length > 0) {
        setSyncState('syncing');
      }
      try {
        const res = await studentSaveAnswersBatch(
          session.session_token!,
          session.participant_id!,
          batch
        );
        if (res.success) {
          for (const item of batch) {
            const latest = dirtyQueueRef.current.get(item.question_id);
            if (latest === item) dirtyQueueRef.current.delete(item.question_id);
          }
          if (batch.length > 0) {
            persistDirtyQueue(session.participant_id!);
          }
          if (typeof res.remaining_seconds === 'number') {
            deadlineMsRef.current = Date.now() + res.remaining_seconds * 1000;
            setRemainingSec(res.remaining_seconds);
            // If teacher granted +15m time extension, re-enable future auto-submit cleanly
            if (res.remaining_seconds > 5) {
              autoSubmittedRef.current = false;
              autoSubmitRetryCountRef.current = 0;
              autoSubmitNextRetryAtRef.current = 0;
            }
          }
          setDirtyCount(dirtyQueueRef.current.size);
          setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
          return true;
        }
        if (res.code === 'EXAM_CLOSED' || res.code === 'SESSION_EXPIRED' || res.code === 'TIME_EXPIRED') {
          setErrorMsg(res.message ?? 'Sesi ujian telah ditutup oleh server.');
          setFullscreenBlocked(false);
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => undefined);
          }
          if (res.code === 'EXAM_CLOSED') {
            const closedResult: CbtSubmitExamResponse = {
              success: true,
              message: res.message ?? 'Ujian telah ditutup atau dikumpulkan oleh pengawas.',
            };
            captureReceiptMeta(session, closedResult, 'Ditutup & Dikumpulkan oleh Pengawas');
            dirtyQueueRef.current.clear();
            setDirtyCount(0);
            safeRemoveStorage(`${QUEUE_KEY_PREFIX}${session.participant_id}`);
            clearActiveSessionStorage();
            clearSensitiveLoginInputs();
            setSubmittedResult(closedResult);
            setSession(null);
          } else if (res.code === 'SESSION_EXPIRED') {
            // Return to login cleanly while keeping localStorage queue intact for resume
            autoSubmittedRef.current = true;
            clearActiveSessionStorage();
            clearSensitiveLoginInputs();
            setSession(null);
          } else if (res.code === 'TIME_EXPIRED') {
            deadlineMsRef.current = Date.now();
            setRemainingSec(0);
          }
        }
        setDirtyCount(dirtyQueueRef.current.size);
        setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
        return false;
      } catch {
        setDirtyCount(dirtyQueueRef.current.size);
        setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
        return false;
      } finally {
        isFlushingRef.current = false;
        flushPromiseRef.current = null;
      }
    })();

    flushPromiseRef.current = run;
    return run;
  }, [captureReceiptMeta, clearActiveSessionStorage, clearSensitiveLoginInputs, persistDirtyQueue, session]);

  const flushCheatQueue = useCallback(async (): Promise<void> => {
    if (!session?.session_token || !session.participant_id) return;
    if (!navigator.onLine) return;
    if (isFlushingCheatsRef.current) return;

    const key = `${CHEAT_QUEUE_PREFIX}${session.participant_id}`;
    const raw = safeReadStorage(key);
    const parsed = safeParseJson<unknown>(raw, []);
    const queued = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
    if (queued.length === 0) {
      if (raw !== null) safeRemoveStorage(key);
      return;
    }

    isFlushingCheatsRef.current = true;
    try {
      const remaining: string[] = [];
      let failed = false;
      for (let i = 0; i < queued.length; i++) {
        if (failed || !navigator.onLine) {
          remaining.push(queued[i]);
          continue;
        }
        try {
          const res = await studentRecordCheat(session.session_token, session.participant_id, queued[i]);
          if (typeof res.cheat_count === 'number') {
            setCheatCount(res.cheat_count);
          }
          if (res.force_submitted && res.submit_result) {
            captureReceiptMeta(session, res.submit_result, 'Dihentikan Otomatis (Batas Pelanggaran)');
            safeRemoveStorage(key);
            dirtyQueueRef.current.clear();
            setDirtyCount(0);
            safeRemoveStorage(`${QUEUE_KEY_PREFIX}${session.participant_id}`);
            clearActiveSessionStorage();
            clearSensitiveLoginInputs();
            setFullscreenBlocked(false);
            if (document.fullscreenElement && document.exitFullscreen) {
              void document.exitFullscreen().catch(() => undefined);
            }
            setSubmittedResult(res.submit_result);
            setSession(null);
            return;
          }
        } catch {
          failed = true;
          remaining.push(queued[i]);
        }
      }
      if (remaining.length > 0) {
        safeWriteStorage(key, JSON.stringify(remaining.slice(-20)));
      } else {
        safeRemoveStorage(key);
      }
    } finally {
      isFlushingCheatsRef.current = false;
    }
  }, [captureReceiptMeta, clearActiveSessionStorage, clearSensitiveLoginInputs, session]);

  const handleManualSync = useCallback(async () => {
    if (!session?.session_token || !session.participant_id) return;
    if (syncFeedbackTimerRef.current !== null) {
      window.clearTimeout(syncFeedbackTimerRef.current);
      syncFeedbackTimerRef.current = null;
    }
    if (!navigator.onLine) {
      setIsOnline(false);
      setSyncFeedback({
        type: 'error',
        message: 'Perangkat sedang offline. Jawaban tetap aman tersimpan lokal.',
      });
      syncFeedbackTimerRef.current = window.setTimeout(() => setSyncFeedback(null), 4000);
      return;
    }

    setManualSyncing(true);
    try {
      const [ansOk] = await Promise.all([flushAnswerQueue(true), flushCheatQueue()]);
      if (ansOk && dirtyQueueRef.current.size === 0) {
        setSyncFeedback({
          type: 'success',
          message: 'Semua jawaban tersimpan di server',
        });
      } else {
        setSyncFeedback({
          type: 'error',
          message: 'Gagal menyinkronkan ke server. Periksa koneksi lalu coba lagi.',
        });
      }
    } catch {
      setSyncFeedback({
        type: 'error',
        message: 'Gagal menghubungi server. Jawaban tetap aman tersimpan lokal.',
      });
    } finally {
      setManualSyncing(false);
      syncFeedbackTimerRef.current = window.setTimeout(() => setSyncFeedback(null), 3500);
    }
  }, [flushAnswerQueue, flushCheatQueue, session]);

  useEffect(() => {
    flushAnswerQueueRef.current = flushAnswerQueue;
  }, [flushAnswerQueue]);

  // Immediately re-sync remaining time / force-submit status after restoring from sessionStorage
  useEffect(() => {
    if (!session || !restoredFromStorageRef.current) return;
    restoredFromStorageRef.current = false;
    void flushAnswerQueue(true);
    void flushCheatQueue();
  }, [flushAnswerQueue, flushCheatQueue, session]);

  // Close zoomed image modal on Escape without triggering cheat/fullscreen exit
  useEffect(() => {
    if (!zoomedImageUrl) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        lastZoomEscTsRef.current = Date.now();
        e.preventDefault();
        e.stopPropagation();
        setZoomedImageUrl(null);
      }
    };
    window.addEventListener('keydown', onEsc, { capture: true });
    return () => window.removeEventListener('keydown', onEsc, { capture: true });
  }, [zoomedImageUrl]);

  const minSubmitMinutes = Math.max(0, Number(session?.exam?.min_submit_minutes ?? 0));
  const totalDurationSec = Math.max(0, Number(session?.exam?.duration_minutes ?? 0) * 60);
  const elapsedExamSec = totalDurationSec > 0 ? Math.max(0, totalDurationSec - remainingSec) : 0;
  const minSubmitRemainingSec =
    minSubmitMinutes > 0 && remainingSec > 0
      ? Math.max(0, minSubmitMinutes * 60 - elapsedExamSec)
      : 0;
  const canManualSubmit = minSubmitRemainingSec <= 0;

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (!session?.session_token || !session.participant_id) return;
      if (!isAuto) {
        if (!canManualSubmit) return;
        setShowSubmitModal(true);
        return;
      }
      if (isSubmittingRef.current) return;
      if (jitterTimerRef.current !== null) {
        window.clearTimeout(jitterTimerRef.current);
        jitterTimerRef.current = null;
      }

      isSubmittingRef.current = true;
      autoSubmittedRef.current = true;
      setShowSubmitModal(false);
      setBusy(true);
      setErrorMsg('');

      if (!navigator.onLine) {
        autoSubmitRetryCountRef.current += 1;
        const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.min(autoSubmitRetryCountRef.current - 1, 4)));
        autoSubmitNextRetryAtRef.current = Date.now() + backoffMs;
        autoSubmittedRef.current = false;
        isSubmittingRef.current = false;
        setBusy(false);
        setErrorMsg('Koneksi internet terputus. Jawaban aman tersimpan lokal dan akan dikirim ulang otomatis saat online.');
        return;
      }

      try {
        await flushCheatQueue().catch(() => undefined);
        if (flushPromiseRef.current) {
          await flushPromiseRef.current;
        }
        const remainingDirty = Array.from(dirtyQueueRef.current.values());
        const res = await studentSubmitExam(
          session.session_token,
          session.participant_id,
          remainingDirty
        );
        if (res.success) {
          captureReceiptMeta(
            session,
            res,
            res.already_submitted ? 'Sudah Terkumpul & Terverifikasi' : 'Terkumpul & Terverifikasi'
          );
          dirtyQueueRef.current.clear();
          setDirtyCount(0);
          safeRemoveStorage(`${QUEUE_KEY_PREFIX}${session.participant_id}`);
          safeRemoveStorage(`${CHEAT_QUEUE_PREFIX}${session.participant_id}`);
          clearActiveSessionStorage();
          clearSensitiveLoginInputs();
          autoSubmitRetryCountRef.current = 0;
          autoSubmitNextRetryAtRef.current = 0;
          setFullscreenBlocked(false);
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => undefined);
          }
          setSubmittedResult(res);
          setSession(null);
        } else {
          const resCode = (res as CbtSubmitExamResponse & { code?: string }).code;
          if (resCode === 'SESSION_EXPIRED') {
            // Stop auto-submit loop permanently and prompt student to re-login (keeping local queue intact)
            autoSubmittedRef.current = true;
            clearActiveSessionStorage();
            clearSensitiveLoginInputs();
            setFullscreenBlocked(false);
            if (document.fullscreenElement && document.exitFullscreen) {
              void document.exitFullscreen().catch(() => undefined);
            }
            setErrorMsg(
              res.message ??
                'Sesi ujian Anda telah berakhir. Silakan login ulang dengan token ujian untuk melanjutkan atau mengumpulkan jawaban.'
            );
            setSession(null);
          } else {
            autoSubmitRetryCountRef.current += 1;
            const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.min(autoSubmitRetryCountRef.current - 1, 4)));
            autoSubmitNextRetryAtRef.current = Date.now() + backoffMs;
            autoSubmittedRef.current = false;
            setErrorMsg(res.message ?? 'Gagal mengumpulkan ujian.');
          }
        }
      } catch (err) {
        autoSubmitRetryCountRef.current += 1;
        const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.min(autoSubmitRetryCountRef.current - 1, 4)));
        autoSubmitNextRetryAtRef.current = Date.now() + backoffMs;
        autoSubmittedRef.current = false;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi server.');
      } finally {
        isSubmittingRef.current = false;
        setBusy(false);
      }
    },
    [canManualSubmit, captureReceiptMeta, clearActiveSessionStorage, clearSensitiveLoginInputs, flushCheatQueue, session]
  );

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      autoSubmitNextRetryAtRef.current = 0;
      void flushAnswerQueue(true);
      void flushCheatQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushAnswerQueue, flushCheatQueue]);

  // Periodic batched auto-save every 15-25s (jittered to smooth 100-student write bursts)
  useEffect(() => {
    if (!session) return;
    const intervalMs = 15000 + Math.floor(Math.random() * 10000);
    const id = window.setInterval(() => {
      void flushAnswerQueue();
      void flushCheatQueue();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [flushAnswerQueue, flushCheatQueue, session]);

  // Periodic heartbeat every 45-60s even when dirtyQueueRef is empty (syncs +15m extensions & teacher force-submit)
  useEffect(() => {
    if (!session) return;
    const heartbeatMs = 45000 + Math.floor(Math.random() * 15000);
    const id = window.setInterval(() => {
      void flushAnswerQueue(true);
    }, heartbeatMs);
    return () => window.clearInterval(id);
  }, [flushAnswerQueue, session]);

  // Wall-clock anchored countdown timer (zero drift on mobile background throttling)
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const left = Math.max(0, Math.ceil((deadlineMsRef.current - now) / 1000));
      setRemainingSec(left);
      if (
        left <= 0 &&
        !autoSubmittedRef.current &&
        !isSubmittingRef.current &&
        now >= autoSubmitNextRetryAtRef.current
      ) {
        if (!navigator.onLine) {
          autoSubmitRetryCountRef.current += 1;
          const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.min(autoSubmitRetryCountRef.current - 1, 4)));
          autoSubmitNextRetryAtRef.current = now + backoffMs;
          setErrorMsg('Waktu habis saat perangkat offline. Jawaban aman tersimpan lokal dan akan dikirim otomatis saat koneksi kembali.');
          return;
        }
        autoSubmittedRef.current = true;
        if (jitterTimerRef.current !== null) {
          window.clearTimeout(jitterTimerRef.current);
          jitterTimerRef.current = null;
        }
        const jitterMs = 2000 + Math.floor(Math.random() * 13000);
        jitterTimerRef.current = window.setTimeout(() => {
          jitterTimerRef.current = null;
          void handleSubmitExam(true);
        }, jitterMs);
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      if (jitterTimerRef.current !== null) {
        window.clearTimeout(jitterTimerRef.current);
        jitterTimerRef.current = null;
      }
    };
  }, [handleSubmitExam, session]);

  // Server-enforced Anti-Cheat listener (visibilitychange + blur with 1.5s debounce)
  useEffect(() => {
    if (!session?.session_token || !session.participant_id) return;
    const token = session.session_token;
    const pid = session.participant_id;

    const maxLimit = session.exam?.max_cheat_violations ?? 0;
    initialViewportRef.current = { w: window.innerWidth, h: window.innerHeight };
    lastOrientationRef.current = getOrientationAngle();

    const triggerCheat = async (reason: string) => {
      const now = Date.now();
      if (now - lastCheatTsRef.current < 1500) return;
      lastCheatTsRef.current = now;

      // Flush pending answers BEFORE recording violation so server-side force_submitted grades latest answers
      if (dirtyQueueRef.current.size > 0 && navigator.onLine) {
        await flushAnswerQueueRef.current(false).catch(() => false);
      }

      try {
        const res = await studentRecordCheat(token, pid, reason);
        setCheatCount((prev) => {
          const nextCnt = typeof res.cheat_count === 'number' ? res.cheat_count : prev + 1;
          setCheatWarningBanner(
            `Peringatan Pelanggaran #${nextCnt}${maxLimit > 0 ? '/' + maxLimit : ''}: Terdeteksi ${reason.replace(/_/g, ' ')}. Aktivitas ini dicatat ke pengawas.`
          );
          return nextCnt;
        });
        if (res.force_submitted) {
          let finalSubmitResult = res.submit_result;
          // Ensure any remaining unsynced dirty answers are flushed/submitted before clearing local queue
          if (flushPromiseRef.current) {
            await flushPromiseRef.current.catch(() => false);
          }
          if (dirtyQueueRef.current.size > 0 && navigator.onLine) {
            const remainingDirty = Array.from(dirtyQueueRef.current.values());
            await studentSaveAnswersBatch(token, pid, remainingDirty).catch(() => null);
            const fallbackSubmit = await studentSubmitExam(token, pid, remainingDirty).catch(() => null);
            if (!finalSubmitResult && fallbackSubmit?.success) {
              finalSubmitResult = fallbackSubmit;
            }
          }
          const resolvedSubmitResult: CbtSubmitExamResponse = finalSubmitResult ?? {
            success: true,
            message: 'Ujian dihentikan otomatis karena melewati batas pelanggaran.',
          };
          captureReceiptMeta(session, resolvedSubmitResult, 'Dihentikan Otomatis (Batas Pelanggaran)');
          dirtyQueueRef.current.clear();
          setDirtyCount(0);
          safeRemoveStorage(`${QUEUE_KEY_PREFIX}${pid}`);
          clearActiveSessionStorage();
          clearSensitiveLoginInputs();
          setFullscreenBlocked(false);
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => undefined);
          }
          setSubmittedResult(resolvedSubmitResult);
          setSession(null);
        }
      } catch {
        const raw = safeReadStorage(`${CHEAT_QUEUE_PREFIX}${pid}`);
        const parsed = safeParseJson<unknown>(raw, []);
        const queued: string[] = Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === 'string')
          : [];
        queued.push(reason);
        safeWriteStorage(`${CHEAT_QUEUE_PREFIX}${pid}`, JSON.stringify(queued.slice(-20)));
      }
    };

    const isInternalExamControl = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = (el.tagName ?? '').toUpperCase();
      if (
        tag === 'SELECT' ||
        tag === 'OPTION' ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'BUTTON' ||
        tag === 'AUDIO'
      ) {
        return true;
      }
      return Boolean((el as HTMLElement).closest?.('[role="dialog"], button, audio'));
    };

    const onInternalInteract = (ev: Event) => {
      const target = ev.target as Element | null;
      if (isInternalExamControl(target)) {
        lastInternalInteractTsRef.current = Date.now();
      }
    };

    const onVis = () => {
      if (document.hidden) {
        persistDirtyQueue(pid);
        void flushAnswerQueueRef.current(false);
        void triggerCheat('PINDAH_TAB_ATAU_MINIMIZE');
      }
    };
    const onPageHide = () => {
      persistDirtyQueue(pid);
      void flushAnswerQueueRef.current(false);
    };
    const onFocus = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      if (orientationTimer !== null) {
        window.clearTimeout(orientationTimer);
        orientationTimer = null;
      }
    };
    const onBlur = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      // Defer briefly so native <select> dropdowns / internal inputs / modals don't trigger false positives
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (document.hidden || document.hasFocus()) return;
        const activeEl = document.activeElement;
        if (isInternalExamControl(activeEl)) return;
        if (Date.now() - lastInternalInteractTsRef.current < 400 && activeEl && activeEl !== document.body) {
          return;
        }
        void triggerCheat('KELUAR_JENDELA_UJIAN');
      }, 150);
    };
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        enteredFullscreenRef.current = true;
        setFullscreenBlocked(false);
        initialViewportRef.current = { w: window.innerWidth, h: window.innerHeight };
      } else if (enteredFullscreenRef.current) {
        if (Date.now() - lastZoomEscTsRef.current < 1000) {
          setZoomedImageUrl(null);
          return;
        }
        setFullscreenBlocked(true);
        void triggerCheat('KELUAR_FULLSCREEN');
      }
    };
    let orientationTimer: number | null = null;
    const onOrientationChange = () => {
      lastOrientationRef.current = getOrientationAngle();
      if (orientationTimer !== null) {
        window.clearTimeout(orientationTimer);
      }
      orientationTimer = window.setTimeout(() => {
        orientationTimer = null;
        initialViewportRef.current = { w: window.innerWidth, h: window.innerHeight };
      }, 200);
    };
    const onResize = () => {
      const init = initialViewportRef.current;
      if (!init) return;
      const curW = window.innerWidth;
      const curH = window.innerHeight;
      const curAngle = getOrientationAngle();

      // Detect phone/tablet screen rotation (orientation angle changed or width/height swapped)
      const angleChanged =
        curAngle !== null && lastOrientationRef.current !== null && curAngle !== lastOrientationRef.current;
      const orientationFlipped = (init.w > init.h) !== (curW > curH);
      const dimsSwapped =
        orientationFlipped &&
        Math.abs(curW - init.h) / Math.max(1, init.h) < 0.3 &&
        Math.abs(curH - init.w) / Math.max(1, init.w) < 0.3;

      if (angleChanged || dimsSwapped) {
        lastOrientationRef.current = curAngle;
        initialViewportRef.current = { w: curW, h: curH };
        return;
      }

      if (curW >= init.w && curH >= init.h) {
        initialViewportRef.current = { w: curW, h: curH };
        return;
      }

      const activeTag = (document.activeElement?.tagName ?? '').toUpperCase();
      const isMobileOrInput = curW < 768 || activeTag === 'TEXTAREA' || activeTag === 'INPUT' || activeTag === 'SELECT';
      const wDrop = (init.w - curW) / Math.max(1, init.w);
      const hDrop = (init.h - curH) / Math.max(1, init.h);
      // On mobile or while typing in Essay/Input, ignore height-only drop caused by virtual soft keyboard
      if (wDrop > 0.25 || (!isMobileOrInput && hDrop > 0.25)) {
        void triggerCheat('SPLIT_SCREEN_RESIZE');
      }
    };
    const onContextMenu = (ev: MouseEvent) => ev.preventDefault();
    const onCopyCut = (ev: ClipboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      ev.preventDefault();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (
        ev.key === 'F12' ||
        (ctrl && ev.shiftKey && ['i', 'j', 'c'].includes(k)) ||
        (ctrl && ['u', 'p', 's'].includes(k))
      ) {
        ev.preventDefault();
      }
    };
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      persistDirtyQueue(pid);
      ev.preventDefault();
      ev.returnValue = '';
    };

    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('focusin', onInternalInteract);
    document.addEventListener('pointerdown', onInternalInteract);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('orientationchange', onOrientationChange);
    window.addEventListener('resize', onResize);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyCut);
    document.addEventListener('cut', onCopyCut);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('focusin', onInternalInteract);
      document.removeEventListener('pointerdown', onInternalInteract);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopyCut);
      document.removeEventListener('cut', onCopyCut);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [captureReceiptMeta, clearActiveSessionStorage, clearSensitiveLoginInputs, persistDirtyQueue, session]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await studentStartExam({
        nis: nis.trim(),
        accessCode: accessCode.trim(),
        examToken: examToken.trim().toUpperCase(),
        deviceFingerprint: getOrCreateDeviceFingerprint(),
      });
      if (!res.success || !res.participant_id) {
        setErrorMsg(res.message ?? 'Gagal memulai ujian.');
        return;
      }

      // Merge server saved answers with any un-synced local offline queue
      const merged = { ...(res.saved_answers ?? {}) };
      const rawQueue = safeReadStorage(`${QUEUE_KEY_PREFIX}${res.participant_id}`);
      dirtyQueueRef.current.clear();
      if (rawQueue) {
        try {
          const parsed = JSON.parse(rawQueue);
          if (Array.isArray(parsed)) {
            for (const item of parsed as CbtBatchAnswerItem[]) {
              if (item && typeof item.question_id === 'string') {
                merged[item.question_id] = { answer: item.answer, is_doubt: Boolean(item.is_doubt) };
                dirtyQueueRef.current.set(item.question_id, item);
              }
            }
          }
        } catch {
          safeRemoveStorage(`${QUEUE_KEY_PREFIX}${res.participant_id}`);
        }
      }

      autoSubmittedRef.current = false;
      autoSubmitRetryCountRef.current = 0;
      autoSubmitNextRetryAtRef.current = 0;
      clearSensitiveLoginInputs();
      setReceiptMeta(null);
      setSyncFeedback(null);
      setDirtyCount(dirtyQueueRef.current.size);
      setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
      setAnswers(merged);
      deadlineMsRef.current = Date.now() + (res.remaining_seconds ?? 0) * 1000;
      setRemainingSec(res.remaining_seconds ?? 0);
      setCheatCount(res.cheat_count ?? 0);
      setCurrentIdx(0);
      setShowMobileNav(false);
      setCheatWarningBanner('');
      setFullscreenBlocked(false);
      enteredFullscreenRef.current = false;
      if (document.fullscreenEnabled && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().then(() => {
          enteredFullscreenRef.current = true;
        }).catch(() => {
          // Graceful fallback on iOS/WebView where fullscreen API rejects after async call
          setFullscreenBlocked(false);
        });
      }
      setSession(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setBusy(false);
    }
  };

  const updateAnswer = (questionId: string, answer: unknown, isDoubt?: boolean) => {
    if (!session?.participant_id) return;
    const prev = answers[questionId] ?? { answer: null, is_doubt: false };
    const next = { answer, is_doubt: isDoubt ?? prev.is_doubt };
    setAnswers((map) => ({ ...map, [questionId]: next }));
    dirtyQueueRef.current.set(questionId, {
      question_id: questionId,
      answer: next.answer,
      is_doubt: next.is_doubt,
    });
    persistDirtyQueue(session.participant_id);
    setDirtyCount(dirtyQueueRef.current.size);
    setSyncState('pending');
  };

  // SCREEN 1: SUBMITTED RESULT
  if (submittedResult) {
    const resolvedReceipt: SubmittedReceiptMeta = receiptMeta ?? {
      examTitle: submittedResult.result?.exam_title || 'Ujian CBT',
      studentName: 'Peserta Ujian',
      studentNis: null,
      participantId: submittedResult.result?.participant_id || 'unknown',
      submittedAt: submittedResult.result?.submitted_at || new Date().toISOString(),
      answeredCount: answeredCountRef.current,
      totalQuestions: totalQuestionsRef.current,
      statusLabel: submittedResult.already_submitted
        ? 'Sudah Terkumpul & Terverifikasi'
        : 'Terkumpul & Terverifikasi',
    };
    return (
      <CbtExamSubmittedScreen
        submittedResult={submittedResult}
        receiptMeta={resolvedReceipt}
        onResetToLogin={() => {
          clearSensitiveLoginInputs();
          setSubmittedResult(null);
          setReceiptMeta(null);
        }}
      />
    );
  }

  // SCREEN 2: STUDENT LOGIN
  if (!session) {
    return (
      <CbtExamLoginScreen
        nis={nis}
        accessCode={accessCode}
        examToken={examToken}
        busy={busy}
        errorMsg={errorMsg}
        onChangeNis={setNis}
        onChangeAccessCode={setAccessCode}
        onChangeExamToken={setExamToken}
        onSubmit={handleStartExam}
      />
    );
  }

  // SCREEN 3: ACTIVE EXAM RUNNER
  const curAns = currentQ ? answers[currentQ.question_id] : undefined;
  const maxCheat = session.exam?.max_cheat_violations ?? 0;
  const randomizeOptions = Boolean(
    (session.exam as (NonNullable<CbtStartExamResponse['exam']> & { randomize_options?: boolean }) | undefined)
      ?.randomize_options
  );

  return (
    <div className="min-h-[100svh] bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <div className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
              {session.exam?.title}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {session.student?.name}
              {session.student?.nis ? ` (${session.student.nis})` : ''} • Terjawab {answeredCount}/{questions.length}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cheatCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {maxCheat > 0 ? `${cheatCount}/${maxCheat}` : `${cheatCount}x`}
              </span>
            )}
            {(() => {
              const isSyncing = syncState === 'syncing' || manualSyncing;
              const isPending = dirtyCount > 0;
              return (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleManualSync()}
                  title="Sinkronkan Sekarang & periksa koneksi server"
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
                    isSyncing
                      ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800'
                      : !isOnline
                        ? 'bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                        : isPending
                          ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200/80 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                          : 'bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  }`}
                >
                  {isSyncing ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Menyinkronkan...</span>
                    </>
                  ) : !isOnline ? (
                    <>
                      <WifiOff className="w-3.5 h-3.5 shrink-0" />
                      <span>{isPending ? `Sinkronkan (${dirtyCount})` : 'Offline'}</span>
                    </>
                  ) : isPending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      <span>Sinkronkan ({dirtyCount})</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Tersimpan</span>
                    </>
                  )}
                </button>
              );
            })()}
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono font-bold text-xs sm:text-sm shadow-sm ${
                remainingSec <= 300
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-brand-600 text-white'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              {formatClock(remainingSec)}
            </span>
          </div>
        </div>
      </header>

      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Konfirmasi Pengumpulan Ujian
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Periksa ringkasan jawaban Anda sebelum mengumpulkan. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
                <div className="text-lg font-extrabold text-emerald-600">{answeredCount}</div>
                <div className="text-[11px] text-slate-500">Terjawab</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40">
                <div className="text-lg font-extrabold text-amber-600">
                  {Object.values(answers).filter((a) => a?.is_doubt).length}
                </div>
                <div className="text-[11px] text-slate-500">Ragu-ragu</div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40">
                <div className="text-lg font-extrabold text-rose-600">
                  {Math.max(0, questions.length - answeredCount)}
                </div>
                <div className="text-[11px] text-slate-500">Kosong</div>
              </div>
            </div>
            {!canManualSubmit && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                Pengumpulan manual baru dapat dilakukan setelah {minSubmitMinutes} menit waktu pengerjaan. Sisa waktu tunggu:{' '}
                <span className="font-mono font-bold">{formatClock(minSubmitRemainingSec)}</span>.
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
              >
                Kembali Periksa
              </button>
              <button
                type="button"
                disabled={busy || !canManualSubmit}
                onClick={() => void handleSubmitExam(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy
                  ? 'Mengumpulkan...'
                  : !canManualSubmit
                    ? `Tunggu ${formatClock(minSubmitRemainingSec)}`
                    : 'Ya, Kumpulkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {fullscreenBlocked && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-800 p-6 text-center space-y-4 shadow-2xl">
            <AlertTriangle className="w-12 h-12 text-rose-600 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Mode Layar Penuh (Fullscreen) Wajib Aktif
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Anda keluar dari mode layar penuh. Soal disembunyikan sementara dan pelanggaran ini telah dicatat. Klik tombol di bawah untuk kembali ke ujian.
            </p>
            <button
              type="button"
              onClick={() => {
                if (document.documentElement.requestFullscreen) {
                  void document.documentElement.requestFullscreen().then(() => {
                    enteredFullscreenRef.current = true;
                    setFullscreenBlocked(false);
                  }).catch(() => {
                    setFullscreenBlocked(false);
                  });
                } else {
                  setFullscreenBlocked(false);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" /> Masuk Fullscreen & Lanjutkan Ujian
            </button>
          </div>
        </div>
      )}

      {syncFeedback && (
        <div className="max-w-6xl w-full mx-auto px-3 sm:px-5 pt-3">
          <div
            role="status"
            className={`p-3 rounded-xl text-xs sm:text-sm font-medium border flex items-center justify-between gap-3 ${
              syncFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {syncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              {syncFeedback.message}
            </span>
            <button
              type="button"
              onClick={() => setSyncFeedback(null)}
              className="text-xs underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {cheatWarningBanner && (
        <div className="max-w-6xl w-full mx-auto px-3 sm:px-5 pt-3">
          <div
            role="alert"
            className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-medium border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-3"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              {cheatWarningBanner}
            </span>
            <button
              type="button"
              onClick={() => setCheatWarningBanner('')}
              className="text-xs underline shrink-0 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="max-w-6xl w-full mx-auto px-3 sm:px-5 pt-3"
        >
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs sm:text-sm border border-rose-200 dark:border-rose-800">
            {errorMsg}
          </div>
        </div>
      )}

      {/* Mobile Compact Navigator Toggle */}
      <div className="lg:hidden max-w-6xl w-full mx-auto px-3 sm:px-5 pt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowMobileNav((v) => !v)}
          className="inline-flex items-center gap-2 px-3.5 min-h-[40px] py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-sm cursor-pointer"
        >
          <Grid2X2 className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          <span>{showMobileNav ? 'Tutup Daftar Soal' : `Daftar Soal (${answeredCount}/${questions.length})`}</span>
        </button>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
            isOnline
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
          }`}
        >
          {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          {isOnline ? 'Online' : 'Offline'}
        </span>
      </div>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-5 py-3 sm:py-5 grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Question Card */}
        <section className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-5 flex flex-col justify-between">
          {currentQ && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-xs font-bold">
                    Soal {currentIdx + 1} / {questions.length}
                  </span>
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {currentQ.question_type}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateAnswer(
                      currentQ.question_id,
                      curAns?.answer ?? null,
                      !(curAns?.is_doubt ?? false)
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    curAns?.is_doubt
                      ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" /> Ragu-ragu
                </button>
                <button
                  type="button"
                  onClick={() => setFontScale((prev) => (prev === 'normal' ? 'large' : 'normal'))}
                  className="px-2.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Ubah ukuran huruf soal"
                >
                  {fontScale === 'normal' ? 'A+' : 'A-'}
                </button>
              </div>

              <div className={`${fontScale === 'large' ? 'text-lg sm:text-xl' : 'text-base sm:text-[17px]'} leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-line select-none`}>
                <CbtMathText text={currentQ.question_text} />
              </div>

              {currentQ.question_image_url && (
                <div className="space-y-1">
                  <RetryableExamImage
                    src={currentQ.question_image_url}
                    alt="Lampiran soal"
                    loading="eager"
                    title="Ketuk untuk memperbesar gambar"
                    onClick={() => setZoomedImageUrl(currentQ.question_image_url ?? null)}
                    className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 object-contain transition hover:opacity-95 cursor-zoom-in"
                  />
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    Ketuk gambar untuk memperbesar
                  </p>
                </div>
              )}

              {(() => {
                const safeAudioUrl = sanitizeCbtAudioUrl(currentQ.audio_url);
                if (!safeAudioUrl) return null;
                return (
                  <CbtAudioPlayer
                    audioUrl={safeAudioUrl}
                    maxPlays={currentQ.audio_max_plays ?? 2}
                    storageKey={`cbt_audio_${session.participant_id}_${currentQ.question_id}`}
                  />
                );
              })()}

              {/* Answer Input by Question Type */}
              {currentQ.question_type === 'PG' && (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt, optIdx) => {
                    const selected = curAns?.answer === opt.option_label;
                    const visualLabel =
                      randomizeOptions && optIdx < 26 ? String.fromCharCode(65 + optIdx) : opt.option_label;
                    return (
                      <button
                        key={opt.option_label}
                        type="button"
                        onClick={() => updateAnswer(currentQ.question_id, opt.option_label)}
                        className={`w-full min-h-[52px] text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                          selected
                            ? 'border-brand-600 bg-brand-50/80 dark:bg-brand-950/40 ring-1 ring-brand-500/30 font-medium'
                            : 'border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            selected
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {visualLabel}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-sm sm:text-base leading-relaxed pt-0.5 select-none space-y-2">
                          <CbtMathText text={opt.option_text} />
                          {opt.option_image_url && (
                            <RetryableExamImage
                              src={opt.option_image_url}
                              alt={`Lampiran opsi ${visualLabel}`}
                              useSpanRetryTrigger
                              onClick={(e) => {
                                e.stopPropagation();
                                setZoomedImageUrl(opt.option_image_url ?? null);
                              }}
                              title="Ketuk gambar untuk memperbesar"
                              className="max-h-44 rounded-lg border border-slate-200 dark:border-slate-700 object-contain mt-1 cursor-zoom-in"
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQ.question_type === 'PGK' && (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pilih lebih dari satu jawaban yang benar:
                  </p>
                  {currentQ.options.map((opt, optIdx) => {
                    const arr = Array.isArray(curAns?.answer) ? (curAns.answer as string[]) : [];
                    const checked = arr.includes(opt.option_label);
                    const visualLabel =
                      randomizeOptions && optIdx < 26 ? String.fromCharCode(65 + optIdx) : opt.option_label;
                    return (
                      <button
                        key={opt.option_label}
                        type="button"
                        onClick={() => {
                          const next = checked
                            ? arr.filter((v) => v !== opt.option_label)
                            : [...arr, opt.option_label];
                          updateAnswer(currentQ.question_id, next);
                        }}
                        className={`w-full min-h-[52px] text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                          checked
                            ? 'border-brand-600 bg-brand-50/80 dark:bg-brand-950/40 ring-1 ring-brand-500/30 font-medium'
                            : 'border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                            checked
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {checked ? '✓' : visualLabel}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-sm sm:text-base leading-relaxed pt-0.5 select-none space-y-2">
                          <CbtMathText text={opt.option_text} />
                          {opt.option_image_url && (
                            <RetryableExamImage
                              src={opt.option_image_url}
                              alt={`Lampiran opsi ${visualLabel}`}
                              useSpanRetryTrigger
                              onClick={(e) => {
                                e.stopPropagation();
                                setZoomedImageUrl(opt.option_image_url ?? null);
                              }}
                              title="Ketuk gambar untuk memperbesar"
                              className="max-h-44 rounded-lg border border-slate-200 dark:border-slate-700 object-contain mt-1 cursor-zoom-in"
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQ.question_type === 'BENAR_SALAH' && (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const ansMap =
                      curAns?.answer && typeof curAns.answer === 'object' && !Array.isArray(curAns.answer)
                        ? (curAns.answer as Record<string, string>)
                        : {};
                    const chosen = (ansMap[opt.option_label] ?? '').toUpperCase();
                    return (
                      <div
                        key={opt.option_label}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-start gap-2.5 text-sm sm:text-base">
                          <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0">{opt.option_label}.</span>
                          <div className="min-w-0 space-y-1.5 break-words">
                            <CbtMathText text={opt.option_text} />
                            {opt.option_image_url && (
                              <RetryableExamImage
                                src={opt.option_image_url}
                                alt={`Lampiran pernyataan ${opt.option_label}`}
                                onClick={() => setZoomedImageUrl(opt.option_image_url ?? null)}
                                title="Ketuk gambar untuk memperbesar"
                                className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain cursor-zoom-in"
                              />
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 shrink-0">
                          {(['BENAR', 'SALAH'] as const).map((val) => {
                            const active = chosen === val;
                            return (
                              <button
                                key={val}
                                type="button"
                                onClick={() =>
                                  updateAnswer(currentQ.question_id, {
                                    ...ansMap,
                                    [opt.option_label]: val,
                                  })
                                }
                                className={`px-3.5 min-h-[42px] py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                  active
                                    ? val === 'BENAR'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-rose-600 text-white border-rose-600'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {val === 'BENAR' ? 'Benar' : 'Salah'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {currentQ.question_type === 'MENJODOHKAN' && (
                <div className="space-y-2.5">
                  {(() => {
                    const pairChoices =
                      currentQ.pair_choices && currentQ.pair_choices.length > 0
                        ? currentQ.pair_choices
                        : Array.from(new Set(currentQ.options.map((o) => o.pair_text).filter(Boolean)));
                    const ansMap =
                      curAns?.answer && typeof curAns.answer === 'object' && !Array.isArray(curAns.answer)
                        ? (curAns.answer as Record<string, string>)
                        : {};
                    return currentQ.options.map((opt) => (
                      <div
                        key={opt.option_label}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-start gap-2.5 text-sm sm:text-base">
                          <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0">{opt.option_label}.</span>
                          <div className="min-w-0 space-y-1.5 break-words">
                            <CbtMathText text={opt.option_text} />
                            {opt.option_image_url && (
                              <RetryableExamImage
                                src={opt.option_image_url}
                                alt={`Lampiran item ${opt.option_label}`}
                                onClick={() => setZoomedImageUrl(opt.option_image_url ?? null)}
                                title="Ketuk gambar untuk memperbesar"
                                className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain cursor-zoom-in"
                              />
                            )}
                          </div>
                        </div>
                        <select
                          aria-label={`Pasangan untuk ${opt.option_label}`}
                          value={ansMap[opt.option_label] ?? ''}
                          onChange={(e) =>
                            updateAnswer(currentQ.question_id, {
                              ...ansMap,
                              [opt.option_label]: e.target.value,
                            })
                          }
                          className="w-full sm:w-56 shrink-0 px-3 min-h-[44px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                        >
                          <option value="">-- Pilih Pasangan --</option>
                          {pairChoices.map((choice) => (
                            <option key={choice} value={choice}>
                              {choice}
                            </option>
                          ))}
                        </select>
                      </div>
                    ));
                  })()}
                </div>
              )}

              {currentQ.question_type === 'ESSAY' && (
                <div className="space-y-1.5">
                  <textarea
                    rows={5}
                    maxLength={ESSAY_MAX_LENGTH}
                    placeholder="Tulis jawaban Anda dengan jelas di sini..."
                    value={typeof curAns?.answer === 'string' ? curAns.answer : ''}
                    onChange={(e) =>
                      updateAnswer(currentQ.question_id, e.target.value.slice(0, ESSAY_MAX_LENGTH))
                    }
                    className="w-full p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/70 text-sm sm:text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
                  />
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Maksimal {ESSAY_MAX_LENGTH.toLocaleString('id-ID')} karakter</span>
                    <span
                      className={`font-mono font-semibold ${
                        (typeof curAns?.answer === 'string' ? curAns.answer.length : 0) >= ESSAY_MAX_LENGTH - 500
                          ? 'text-amber-600 dark:text-amber-400'
                          : ''
                      }`}
                    >
                      {(typeof curAns?.answer === 'string' ? curAns.answer.length : 0).toLocaleString('id-ID')} /{' '}
                      {ESSAY_MAX_LENGTH.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Prev / Next Navigation */}
          <div className="flex items-center justify-between gap-3 pt-4 mt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => {
                void flushAnswerQueue();
                setCurrentIdx((i) => Math.max(0, i - 1));
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[46px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold disabled:opacity-40 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>
            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  void flushAnswerQueue();
                  setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
                }}
                className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[46px] py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm shadow-brand-600/20 active:scale-[0.98] transition cursor-pointer"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !canManualSubmit}
                onClick={() => void handleSubmitExam(false)}
                title={!canManualSubmit ? `Menunggu minimal ${minSubmitMinutes} menit pengerjaan` : undefined}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[46px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {!canManualSubmit ? `Kumpulkan (${formatClock(minSubmitRemainingSec)})` : 'Kumpulkan Ujian'}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Navigator Sidebar (always visible on lg+, toggleable on mobile) */}
        <CbtExamNavigatorSidebar
          questions={questions}
          answers={answers}
          currentIdx={currentIdx}
          answeredCount={answeredCount}
          showMobileNav={showMobileNav}
          busy={busy}
          canManualSubmit={canManualSubmit}
          minSubmitMinutes={minSubmitMinutes}
          minSubmitRemainingSec={minSubmitRemainingSec}
          onSelectQuestion={(idx) => {
            setCurrentIdx(idx);
            setShowMobileNav(false);
          }}
          onRequestSubmit={() => void handleSubmitExam(false)}
        />
      </main>

      {zoomedImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Perbesar gambar soal"
          onClick={() => setZoomedImageUrl(null)}
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <div className="max-w-4xl w-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <img
              src={zoomedImageUrl}
              alt="Tampilan diperbesar"
              className="max-h-[82vh] max-w-full rounded-xl object-contain bg-white dark:bg-slate-900 shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="px-5 min-h-[42px] py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold shadow hover:bg-slate-100 cursor-pointer"
            >
              Tutup Gambar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CbtStudentExamPage;
