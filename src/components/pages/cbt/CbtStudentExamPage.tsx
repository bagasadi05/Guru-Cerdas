/**
 * Lightweight, Offline-Resilient Student Exam Runner for 100+ Concurrent Students (Fase 3)
 * Place at: src/components/pages/cbt/CbtStudentExamPage.tsx
 * Route   : /cbt/ujian (public standalone route in src/App.tsx, outside teacher sidebar)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  LogIn,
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
  studentRecordCheat,
  studentSaveAnswersBatch,
  studentStartExam,
  studentSubmitExam,
} from '@/services/cbtService';

const DEVICE_FP_KEY = 'guru_cerdas_cbt_device_fp';
const QUEUE_KEY_PREFIX = 'guru_cerdas_cbt_queue_';

function safeReadStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

function getOrCreateDeviceFingerprint(): string {
  const existing = safeReadStorage(DEVICE_FP_KEY);
  if (existing) return existing;
  const created = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  safeWriteStorage(DEVICE_FP_KEY, created);
  return created;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

const CbtStudentExamPage: React.FC = () => {
  // Login state
  const [nis, setNis] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [examToken, setExamToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Active exam state
  const [session, setSession] = useState<CbtStartExamResponse | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, { answer: unknown; is_doubt: boolean }>>({});
  const [remainingSec, setRemainingSec] = useState(0);
  const [cheatCount, setCheatCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'pending'>('idle');
  const [submittedResult, setSubmittedResult] = useState<CbtSubmitExamResponse | null>(null);

  const dirtyQueueRef = useRef<Map<string, CbtBatchAnswerItem>>(new Map());
  const lastCheatTsRef = useRef<number>(0);
  const autoSubmittedRef = useRef<boolean>(false);

  const questions: CbtSanitizedQuestion[] = useMemo(
    () => session?.questions ?? [],
    [session]
  );
  const currentQ = questions[currentIdx];

  // Persist offline queue to localStorage so reload/signal drop never loses answers
  const persistDirtyQueue = useCallback((participantId: string) => {
    const arr = Array.from(dirtyQueueRef.current.values());
    safeWriteStorage(`${QUEUE_KEY_PREFIX}${participantId}`, JSON.stringify(arr));
  }, []);

  const flushAnswerQueue = useCallback(async () => {
    if (!session?.session_token || !session.participant_id) return;
    if (dirtyQueueRef.current.size === 0 || !navigator.onLine) return;

    const batch = Array.from(dirtyQueueRef.current.values());
    setSyncState('syncing');
    try {
      const res = await studentSaveAnswersBatch(
        session.session_token,
        session.participant_id,
        batch
      );
      if (res.success) {
        for (const item of batch) {
          const latest = dirtyQueueRef.current.get(item.question_id);
          if (latest === item) dirtyQueueRef.current.delete(item.question_id);
        }
        persistDirtyQueue(session.participant_id);
        if (typeof res.remaining_seconds === 'number') {
          setRemainingSec(res.remaining_seconds);
        }
        setSyncState(dirtyQueueRef.current.size > 0 ? 'pending' : 'idle');
      } else {
        setSyncState('pending');
      }
    } catch {
      setSyncState('pending');
    }
  }, [persistDirtyQueue, session]);

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (!session?.session_token || !session.participant_id) return;
      if (!isAuto && !window.confirm('Yakin ingin mengumpulkan ujian sekarang?')) return;
      setBusy(true);
      setErrorMsg('');
      try {
        await flushAnswerQueue();
        const res = await studentSubmitExam(session.session_token, session.participant_id);
        if (res.success) {
          safeRemoveStorage(`${QUEUE_KEY_PREFIX}${session.participant_id}`);
          setSubmittedResult(res);
          setSession(null);
        } else {
          setErrorMsg(res.message ?? 'Gagal mengumpulkan ujian.');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi server.');
      } finally {
        setBusy(false);
      }
    },
    [flushAnswerQueue, session]
  );

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushAnswerQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushAnswerQueue]);

  // Periodic batched auto-save every 15 seconds (reduces DB write bursts for 100 students)
  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      void flushAnswerQueue();
    }, 15000);
    return () => window.clearInterval(id);
  }, [flushAnswerQueue, session]);

  // Countdown timer + randomized 1-5s jitter on auto-submit to prevent thundering herd
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            const jitterMs = 1000 + Math.floor(Math.random() * 4000);
            window.setTimeout(() => {
              void handleSubmitExam(true);
            }, jitterMs);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleSubmitExam, session]);

  // Server-enforced Anti-Cheat listener (visibilitychange + blur with 1.5s debounce)
  useEffect(() => {
    if (!session?.session_token || !session.participant_id) return;
    const token = session.session_token;
    const pid = session.participant_id;

    const triggerCheat = (reason: string) => {
      const now = Date.now();
      if (now - lastCheatTsRef.current < 1500) return;
      lastCheatTsRef.current = now;
      void studentRecordCheat(token, pid, reason)
        .then((res) => {
          if (typeof res.cheat_count === 'number') setCheatCount(res.cheat_count);
          if (res.force_submitted) {
            safeRemoveStorage(`${QUEUE_KEY_PREFIX}${pid}`);
            setSubmittedResult(
              res.submit_result ?? {
                success: true,
                message: 'Ujian dihentikan otomatis karena melewati batas pelanggaran.',
              }
            );
            setSession(null);
          }
        })
        .catch(() => undefined);
    };

    const onVis = () => {
      if (document.hidden) triggerCheat('PINDAH_TAB_ATAU_MINIMIZE');
    };
    const onBlur = () => triggerCheat('KELUAR_JENDELA_UJIAN');

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
    };
  }, [session]);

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
      setAnswers(merged);
      setRemainingSec(res.remaining_seconds ?? 0);
      setCheatCount(res.cheat_count ?? 0);
      setCurrentIdx(0);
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
    setSyncState('pending');
  };

  // SCREEN 1: SUBMITTED RESULT
  if (submittedResult) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Ujian Selesai Dikumpulkan</h1>
          {submittedResult.show_score && submittedResult.result?.final_grade !== undefined ? (
            <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40">
              <div className="text-xs text-slate-500 uppercase">Nilai Akhir</div>
              <div className="text-4xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {submittedResult.result.final_grade}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Jawaban Anda sudah tersimpan aman. Nilai akan diumumkan oleh guru.
            </p>
          )}
          <button
            type="button"
            onClick={() => setSubmittedResult(null)}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
          >
            Kembali ke Halaman Login Ujian
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 2: STUDENT LOGIN
  if (!session) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-900 via-blue-800 to-sky-700 flex items-center justify-center p-4">
        <form
          onSubmit={handleStartExam}
          className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl p-6 space-y-4"
        >
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Portal Ujian CBT</h1>
            <p className="text-xs text-slate-500">Masukkan NIS, Kode Akses Siswa, dan Token Ujian</p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <input
              type="text"
              placeholder="NIS Siswa"
              value={nis}
              onChange={(e) => setNis(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <input
              type="password"
              placeholder="Kode Akses Siswa"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <input
              type="text"
              placeholder="Token Ujian (6 huruf)"
              value={examToken}
              onChange={(e) => setExamToken(e.target.value.toUpperCase())}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono uppercase tracking-widest"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" /> {busy ? 'Memverifikasi...' : 'Mulai Ujian'}
          </button>
        </form>
      </div>
    );
  }

  // SCREEN 3: ACTIVE EXAM RUNNER
  const curAns = currentQ ? answers[currentQ.question_id] : undefined;
  const maxCheat = session.exam?.max_cheat_violations ?? 0;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-sm sm:text-base">{session.exam?.title}</div>
          <div className="text-xs text-slate-500">
            {session.student?.name} ({session.student?.nis})
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {cheatCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 text-xs font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {maxCheat > 0 ? `${cheatCount}/${maxCheat}` : `${cheatCount}x`}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
              isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {syncState === 'syncing'
              ? 'Menyimpan...'
              : syncState === 'pending'
                ? 'Antre Lokal'
                : 'Tersimpan'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-mono font-bold text-sm ${
              remainingSec <= 300
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-indigo-600 text-white'
            }`}
          >
            <Clock className="w-4 h-4" /> {formatClock(remainingSec)}
          </span>
        </div>
      </header>

      {errorMsg && (
        <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 text-rose-700 text-xs border border-rose-200">
          {errorMsg}
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Question Card */}
        <section className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          {currentQ && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Soal No. {currentIdx + 1} dari {questions.length} ({currentQ.question_type})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateAnswer(
                      currentQ.question_id,
                      curAns?.answer ?? null,
                      !(curAns?.is_doubt ?? false)
                    )
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-medium border ${
                    curAns?.is_doubt
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" /> Ragu-ragu
                </button>
              </div>

              <div className="text-base leading-relaxed whitespace-pre-line">
                {currentQ.question_text}
              </div>

              {currentQ.question_image_url && (
                <img
                  src={currentQ.question_image_url}
                  alt="Lampiran soal"
                  className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                />
              )}

              {/* Answer Input by Question Type */}
              {currentQ.question_type === 'PG' && (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const selected = curAns?.answer === opt.option_label;
                    return (
                      <button
                        key={opt.option_label}
                        type="button"
                        onClick={() => updateAnswer(currentQ.question_id, opt.option_label)}
                        className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 font-medium'
                            : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                        }`}
                      >
                        <span className="font-bold text-indigo-600">{opt.option_label}.</span>
                        <span>{opt.option_text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQ.question_type === 'PGK' && (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const arr = Array.isArray(curAns?.answer) ? (curAns.answer as string[]) : [];
                    const checked = arr.includes(opt.option_label);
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
                        className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 ${
                          checked
                            ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 font-medium'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <span className="font-bold text-indigo-600">
                          [{checked ? '✓' : ' '}] {opt.option_label}.
                        </span>
                        <span>{opt.option_text}</span>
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
                        <div className="flex items-start gap-2.5 text-sm">
                          <span className="font-bold text-indigo-600">{opt.option_label}.</span>
                          <span>{opt.option_text}</span>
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
                                className={`px-3.5 min-h-[40px] py-1.5 rounded-lg text-xs font-semibold border transition ${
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
                    const pairChoices = Array.from(
                      new Set(currentQ.options.map((o) => o.pair_text).filter(Boolean))
                    );
                    const ansMap =
                      curAns?.answer && typeof curAns.answer === 'object' && !Array.isArray(curAns.answer)
                        ? (curAns.answer as Record<string, string>)
                        : {};
                    return currentQ.options.map((opt) => (
                      <div
                        key={opt.option_label}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 text-sm">
                          <span className="font-bold text-indigo-600">{opt.option_label}.</span>
                          <span>{opt.option_text}</span>
                        </div>
                        <select
                          value={ansMap[opt.option_label] ?? ''}
                          onChange={(e) =>
                            updateAnswer(currentQ.question_id, {
                              ...ansMap,
                              [opt.option_label]: e.target.value,
                            })
                          }
                          className="sm:w-56 px-3 min-h-[42px] py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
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
                <textarea
                  rows={5}
                  placeholder="Tulis jawaban Anda di sini..."
                  value={typeof curAns?.answer === 'string' ? curAns.answer : ''}
                  onChange={(e) => updateAnswer(currentQ.question_id, e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
              )}

              {/* Prev / Next Navigation */}
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => {
                    void flushAnswerQueue();
                    setCurrentIdx((i) => Math.max(0, i - 1));
                  }}
                  className="px-4 min-h-[44px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      void flushAnswerQueue();
                      setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
                    }}
                    className="px-4 min-h-[44px] py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
                  >
                    Selanjutnya
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSubmitExam(false)}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                  >
                    <Send className="w-4 h-4" /> Kumpulkan Ujian
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* Navigator Sidebar */}
        <aside className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 h-fit">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Navigasi Soal
          </div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const st = answers[q.question_id];
              const answered =
                st?.answer !== undefined &&
                st?.answer !== null &&
                st?.answer !== '' &&
                (!Array.isArray(st.answer) || st.answer.length > 0);
              return (
                <button
                  key={q.question_id}
                  type="button"
                  onClick={() => {
                    void flushAnswerQueue();
                    setCurrentIdx(idx);
                  }}
                  className={`h-9 rounded-lg text-xs font-bold border transition ${
                    idx === currentIdx
                      ? 'ring-2 ring-indigo-500 border-indigo-600'
                      : ''
                  } ${
                    st?.is_doubt
                      ? 'bg-amber-400 text-slate-900 border-amber-500'
                      : answered
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmitExam(false)}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Send className="w-4 h-4" /> Selesai & Kumpulkan
          </button>
        </aside>
      </main>
    </div>
  );
};

export default CbtStudentExamPage;
