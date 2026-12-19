import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  RotateCcw,
  Shuffle,
  X,
} from 'lucide-react';
import type {
  CbtQuestion,
  CbtQuestionOption,
  CbtSanitizedOption,
  CbtSanitizedQuestion,
} from '@/types/cbt';
import { sanitizeCbtAudioUrl } from '@/services/cbtService';
import { CbtMathText } from './CbtMathText';
import { CbtAudioPlayer } from './CbtAudioPlayer';

export interface CbtExamPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subject?: string;
  durationMinutes?: number;
  randomizeOptions?: boolean;
  questions: Array<CbtQuestion | CbtSanitizedQuestion>;
}

interface NormalizedOption {
  option_label: string;
  option_text: string;
  option_image_url: string;
  pair_text: string;
  is_correct?: boolean;
}

interface NormalizedQuestion {
  id: string;
  question_type: CbtQuestion['question_type'];
  question_text: string;
  question_image_url: string;
  question_audio_url?: string | null;
  audio_max_plays?: number | null;
  weight: number;
  discussion?: string;
  answer_key_json?: unknown;
  options: NormalizedOption[];
  pair_choices?: string[];
}

function isSanitizedQuestion(q: CbtQuestion | CbtSanitizedQuestion): q is CbtSanitizedQuestion {
  return 'question_id' in q;
}

function normalizeQuestion(q: CbtQuestion | CbtSanitizedQuestion): NormalizedQuestion {
  const audioMeta = q as {
    question_audio_url?: string | null;
    audio_max_plays?: number | null;
  };

  if (isSanitizedQuestion(q)) {
    return {
      id: q.question_id,
      question_type: q.question_type,
      question_text: q.question_text,
      question_image_url: q.question_image_url,
      question_audio_url: sanitizeCbtAudioUrl(q.audio_url ?? audioMeta.question_audio_url ?? null),
      audio_max_plays: audioMeta.audio_max_plays ?? null,
      weight: q.weight,
      options: (q.options ?? []).map((opt: CbtSanitizedOption) => ({
        option_label: opt.option_label,
        option_text: opt.option_text,
        option_image_url: opt.option_image_url,
        pair_text: opt.pair_text,
      })),
      pair_choices: q.pair_choices,
    };
  }

  return {
    id: q.id,
    question_type: q.question_type,
    question_text: q.question_text,
    question_image_url: q.question_image_url,
    question_audio_url: sanitizeCbtAudioUrl(q.audio_url ?? audioMeta.question_audio_url ?? null),
    audio_max_plays: audioMeta.audio_max_plays ?? null,
    weight: q.weight,
    discussion: q.discussion,
    answer_key_json: q.answer_key_json,
    options: (q.options ?? [])
      .slice()
      .sort((a: CbtQuestionOption, b: CbtQuestionOption) => a.sort_order - b.sort_order)
      .map((opt: CbtQuestionOption) => ({
        option_label: opt.option_label,
        option_text: opt.option_text,
        option_image_url: opt.option_image_url,
        pair_text: opt.pair_text,
        is_correct: opt.is_correct,
      })),
  };
}

function deterministicShuffle<T>(items: T[], seedText: string): T[] {
  const arr = items.slice();
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function isPreviewAnswerFilled(ans: unknown, q: NormalizedQuestion): boolean {
  if (ans === undefined || ans === null) return false;
  if (q.question_type === 'ESSAY' || typeof ans === 'string') {
    return typeof ans === 'string' && ans.trim().length > 0;
  }
  if (Array.isArray(ans)) return ans.length > 0;
  if (typeof ans === 'object') {
    const map = ans as Record<string, unknown>;
    if (
      (q.question_type === 'BENAR_SALAH' || q.question_type === 'MENJODOHKAN') &&
      q.options.length > 0
    ) {
      return q.options.every((opt) => {
        const v = map[opt.option_label];
        return v !== undefined && v !== null && String(v).trim() !== '';
      });
    }
    const vals = Object.values(map);
    return vals.length > 0 && vals.every((v) => v !== undefined && v !== null && String(v).trim() !== '');
  }
  return false;
}

function isOptionMarkedCorrect(opt: NormalizedOption, q: NormalizedQuestion): boolean {
  if (opt.is_correct === true) return true;
  if (q.answer_key_json === undefined || q.answer_key_json === null) return false;
  if (typeof q.answer_key_json === 'string') {
    return q.answer_key_json === opt.option_label;
  }
  if (Array.isArray(q.answer_key_json)) {
    return q.answer_key_json.includes(opt.option_label);
  }
  return false;
}

function getBenarSalahKey(opt: NormalizedOption, q: NormalizedQuestion): 'BENAR' | 'SALAH' | null {
  if (typeof opt.is_correct === 'boolean') {
    return opt.is_correct ? 'BENAR' : 'SALAH';
  }
  if (q.answer_key_json && typeof q.answer_key_json === 'object' && !Array.isArray(q.answer_key_json)) {
    const val = (q.answer_key_json as Record<string, unknown>)[opt.option_label];
    if (typeof val === 'string') {
      const upper = val.toUpperCase();
      if (upper === 'BENAR' || upper === 'SALAH') return upper;
    }
    if (typeof val === 'boolean') return val ? 'BENAR' : 'SALAH';
  }
  return null;
}

export const CbtExamPreviewModal: React.FC<CbtExamPreviewModalProps> = (props) => {
  if (!props.isOpen) return null;
  return <CbtExamPreviewModalContent {...props} />;
};

const CbtExamPreviewModalContent: React.FC<CbtExamPreviewModalProps> = ({
  onClose,
  title,
  subject,
  durationMinutes,
  randomizeOptions = false,
  questions,
}) => {
  const normalizedQuestions = useMemo(
    () => questions.map(normalizeQuestion),
    [questions]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [simulateRandomOptions, setSimulateRandomOptions] = useState(randomizeOptions);
  const [showKeyAndDiscussion, setShowKeyAndDiscussion] = useState(false);
  const [localAnswers, setLocalAnswers] = useState<Record<string, unknown>>({});

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const safeIdx = Math.min(currentIdx, Math.max(0, normalizedQuestions.length - 1));
  const currentQ = normalizedQuestions[safeIdx];

  const displayedOptions = useMemo(() => {
    if (!currentQ) return [];
    if (
      simulateRandomOptions &&
      (currentQ.question_type === 'PG' || currentQ.question_type === 'PGK')
    ) {
      return deterministicShuffle(currentQ.options, `${currentQ.id}-preview-shuffle`);
    }
    return currentQ.options;
  }, [currentQ, simulateRandomOptions]);

  const setAnswer = useCallback((questionId: string, value: unknown) => {
    setLocalAnswers((prev) => ({ ...prev, [questionId]: value }));
  }, []);

  const answeredCount = useMemo(
    () =>
      normalizedQuestions.filter((q) => isPreviewAnswerFilled(localAnswers[q.id], q)).length,
    [localAnswers, normalizedQuestions]
  );

  const curAns = currentQ ? localAnswers[currentQ.id] : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Ujian: ${title}`}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-brand-100 dark:bg-brand-950/70 text-brand-700 dark:text-brand-300 text-[11px] font-bold uppercase tracking-wide">
                Simulasi Siswa
              </span>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {title}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {subject && <span>{subject}</span>}
              {typeof durationMinutes === 'number' && durationMinutes > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {durationMinutes} menit
                </span>
              )}
              <span>
                • Terjawab {answeredCount}/{normalizedQuestions.length}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulateRandomOptions((v) => !v)}
              aria-pressed={simulateRandomOptions}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                simulateRandomOptions
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              Simulasi Acak Opsi
            </button>

            <button
              type="button"
              onClick={() => setShowKeyAndDiscussion((v) => !v)}
              aria-pressed={showKeyAndDiscussion}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                showKeyAndDiscussion
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {showKeyAndDiscussion ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              Tampilkan Kunci &amp; Pembahasan
            </button>

            <button
              type="button"
              onClick={() => setLocalAnswers({})}
              title="Reset jawaban simulasi"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        {normalizedQuestions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada soal untuk dipratinjau.
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-5">
            {/* Question Area */}
            <section className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 flex flex-col justify-between gap-5">
              {currentQ && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 text-xs font-bold">
                        Soal {safeIdx + 1} / {normalizedQuestions.length}
                      </span>
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        {currentQ.question_type}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Bobot: {currentQ.weight}
                    </span>
                  </div>

                  {/* Question Text */}
                  <div className="text-base leading-relaxed text-slate-900 dark:text-slate-100">
                    <CbtMathText text={currentQ.question_text} />
                  </div>

                  {/* Question Image */}
                  {currentQ.question_image_url && (
                    <div>
                      <img
                        src={currentQ.question_image_url}
                        alt={`Lampiran soal ${safeIdx + 1}`}
                        className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                      />
                    </div>
                  )}

                  {/* Question Audio */}
                  {currentQ.question_audio_url && (
                    <CbtAudioPlayer
                      audioUrl={currentQ.question_audio_url}
                      maxPlays={currentQ.audio_max_plays}
                      isPreview={true}
                    />
                  )}

                  {/* PG */}
                  {currentQ.question_type === 'PG' && (
                    <div className="space-y-2.5">
                      {displayedOptions.map((opt, optIdx) => {
                        const selected = curAns === opt.option_label;
                        const visualLabel =
                          simulateRandomOptions && optIdx < 26
                            ? String.fromCharCode(65 + optIdx)
                            : opt.option_label;
                        const isCorrect =
                          showKeyAndDiscussion && isOptionMarkedCorrect(opt, currentQ);

                        return (
                          <button
                            key={opt.option_label}
                            type="button"
                            onClick={() => setAnswer(currentQ.id, opt.option_label)}
                            className={`w-full min-h-[52px] text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 ring-1 ring-emerald-500/30'
                                : selected
                                  ? 'border-brand-600 bg-brand-50/80 dark:bg-brand-950/40 ring-1 ring-brand-500/30 font-medium'
                                  : 'border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                isCorrect
                                  ? 'bg-emerald-600 text-white'
                                  : selected
                                    ? 'bg-brand-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {visualLabel}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1.5 pt-0.5 text-sm sm:text-base text-slate-800 dark:text-slate-100">
                              <div className="flex flex-wrap items-center gap-2">
                                <CbtMathText text={opt.option_text} />
                                {simulateRandomOptions && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                    Asli: {opt.option_label}
                                  </span>
                                )}
                                {isCorrect && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                    <CheckCircle2 className="w-3 h-3" /> Kunci
                                  </span>
                                )}
                              </div>
                              {opt.option_image_url && (
                                <img
                                  src={opt.option_image_url}
                                  alt={`Lampiran opsi ${visualLabel}`}
                                  className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* PGK */}
                  {currentQ.question_type === 'PGK' && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Pilih lebih dari satu jawaban yang benar:
                      </p>
                      {displayedOptions.map((opt, optIdx) => {
                        const arr = Array.isArray(curAns) ? (curAns as string[]) : [];
                        const checked = arr.includes(opt.option_label);
                        const visualLabel =
                          simulateRandomOptions && optIdx < 26
                            ? String.fromCharCode(65 + optIdx)
                            : opt.option_label;
                        const isCorrect =
                          showKeyAndDiscussion && isOptionMarkedCorrect(opt, currentQ);

                        return (
                          <button
                            key={opt.option_label}
                            type="button"
                            onClick={() => {
                              const next = checked
                                ? arr.filter((v) => v !== opt.option_label)
                                : [...arr, opt.option_label];
                              setAnswer(currentQ.id, next);
                            }}
                            className={`w-full min-h-[52px] text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 ring-1 ring-emerald-500/30'
                                : checked
                                  ? 'border-brand-600 bg-brand-50/80 dark:bg-brand-950/40 ring-1 ring-brand-500/30 font-medium'
                                  : 'border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                                checked
                                  ? 'bg-brand-600 text-white'
                                  : isCorrect
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {checked ? '✓' : visualLabel}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1.5 pt-0.5 text-sm sm:text-base text-slate-800 dark:text-slate-100">
                              <div className="flex flex-wrap items-center gap-2">
                                <CbtMathText text={opt.option_text} />
                                {simulateRandomOptions && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                    Asli: {opt.option_label}
                                  </span>
                                )}
                                {isCorrect && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                    <CheckCircle2 className="w-3 h-3" /> Kunci
                                  </span>
                                )}
                              </div>
                              {opt.option_image_url && (
                                <img
                                  src={opt.option_image_url}
                                  alt={`Lampiran opsi ${visualLabel}`}
                                  className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* BENAR_SALAH */}
                  {currentQ.question_type === 'BENAR_SALAH' && (
                    <div className="space-y-2.5">
                      {currentQ.options.map((opt) => {
                        const ansMap =
                          curAns && typeof curAns === 'object' && !Array.isArray(curAns)
                            ? (curAns as Record<string, string>)
                            : {};
                        const chosen = (ansMap[opt.option_label] ?? '').toUpperCase();
                        const keyVal = showKeyAndDiscussion ? getBenarSalahKey(opt, currentQ) : null;

                        return (
                          <div
                            key={opt.option_label}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex items-start gap-2.5 text-sm sm:text-base text-slate-800 dark:text-slate-100">
                              <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0">
                                {opt.option_label}.
                              </span>
                              <div className="min-w-0 space-y-1.5">
                                <CbtMathText text={opt.option_text} />
                                {keyVal && (
                                  <div>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                      Kunci: {keyVal === 'BENAR' ? 'Benar' : 'Salah'}
                                    </span>
                                  </div>
                                )}
                                {opt.option_image_url && (
                                  <img
                                    src={opt.option_image_url}
                                    alt={`Lampiran pernyataan ${opt.option_label}`}
                                    className="max-h-36 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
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
                                      setAnswer(currentQ.id, {
                                        ...ansMap,
                                        [opt.option_label]: val,
                                      })
                                    }
                                    className={`px-3.5 min-h-[40px] py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                      active
                                        ? val === 'BENAR'
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-rose-600 text-white border-rose-600'
                                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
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

                  {/* MENJODOHKAN */}
                  {currentQ.question_type === 'MENJODOHKAN' && (
                    <div className="space-y-2.5">
                      {(() => {
                        const pairChoices =
                          currentQ.pair_choices && currentQ.pair_choices.length > 0
                            ? currentQ.pair_choices
                            : Array.from(
                                new Set(currentQ.options.map((o) => o.pair_text).filter(Boolean))
                              );
                        const ansMap =
                          curAns && typeof curAns === 'object' && !Array.isArray(curAns)
                            ? (curAns as Record<string, string>)
                            : {};

                        return currentQ.options.map((opt) => (
                          <div
                            key={opt.option_label}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex items-start gap-2.5 text-sm sm:text-base text-slate-800 dark:text-slate-100">
                              <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0">
                                {opt.option_label}.
                              </span>
                              <div className="min-w-0 space-y-1.5">
                                <CbtMathText text={opt.option_text} />
                                {showKeyAndDiscussion && opt.pair_text && (
                                  <div>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                      Kunci: <CbtMathText text={opt.pair_text} className="ml-1" />
                                    </span>
                                  </div>
                                )}
                                {opt.option_image_url && (
                                  <img
                                    src={opt.option_image_url}
                                    alt={`Lampiran item ${opt.option_label}`}
                                    className="max-h-36 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                                  />
                                )}
                              </div>
                            </div>
                            <select
                              aria-label={`Pasangan untuk ${opt.option_label}`}
                              value={ansMap[opt.option_label] ?? ''}
                              onChange={(e) =>
                                setAnswer(currentQ.id, {
                                  ...ansMap,
                                  [opt.option_label]: e.target.value,
                                })
                              }
                              className="w-full sm:w-56 shrink-0 px-3 min-h-[42px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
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

                  {/* ESSAY */}
                  {currentQ.question_type === 'ESSAY' && (
                    <div className="space-y-2">
                      <textarea
                        rows={5}
                        value={typeof curAns === 'string' ? curAns : ''}
                        onChange={(e) => setAnswer(currentQ.id, e.target.value)}
                        placeholder="Ketik jawaban simulasi uraian di sini (hanya lokal, tidak tersimpan ke server)..."
                        className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                      {showKeyAndDiscussion &&
                        typeof currentQ.answer_key_json === 'string' &&
                        currentQ.answer_key_json.trim().length > 0 && (
                          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                            <div className="font-bold">Pedoman / Kunci Jawaban Uraian:</div>
                            <CbtMathText text={currentQ.answer_key_json} />
                          </div>
                        )}
                    </div>
                  )}

                  {/* Discussion Box */}
                  {showKeyAndDiscussion && (
                    <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sm text-sky-950 dark:text-sky-100 space-y-1">
                      <div className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                        Pembahasan
                      </div>
                      {currentQ.discussion && currentQ.discussion.trim().length > 0 ? (
                        <CbtMathText text={currentQ.discussion} />
                      ) : (
                        <p className="text-xs text-sky-700/80 dark:text-sky-300/80 italic">
                          Tidak ada pembahasan untuk soal ini.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Prev / Next Footer */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={safeIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={safeIdx >= normalizedQuestions.length - 1}
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(normalizedQuestions.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Selanjutnya
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Question Grid Sidebar */}
            <aside className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Navigasi Soal
                </h3>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {answeredCount}/{normalizedQuestions.length}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {normalizedQuestions.map((q, idx) => {
                  const isCurrent = idx === safeIdx;
                  const isFilled = isPreviewAnswerFilled(localAnswers[q.id], q);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-9 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isCurrent
                          ? 'bg-brand-600 text-white border-brand-600 ring-2 ring-brand-500/30'
                          : isFilled
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-300'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
                Mode pratinjau bersifat baca-saja. Semua jawaban uji coba hanya disimpan sementara di memori browser.
              </p>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
};

export default CbtExamPreviewModal;
