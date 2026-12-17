import React from 'react';
import { Send } from 'lucide-react';
import type { CbtSanitizedQuestion } from '@/types/cbt';
import { formatClock, isAnswerFilled, isAnswerPartial } from '../utils/cbtStudentExamHelpers';

interface CbtExamNavigatorSidebarProps {
  questions: CbtSanitizedQuestion[];
  answers: Record<string, { answer: unknown; is_doubt: boolean }>;
  currentIdx: number;
  answeredCount: number;
  showMobileNav: boolean;
  busy: boolean;
  canManualSubmit: boolean;
  minSubmitMinutes: number;
  minSubmitRemainingSec: number;
  onSelectQuestion: (idx: number) => void;
  onRequestSubmit: () => void;
}

export const CbtExamNavigatorSidebar: React.FC<CbtExamNavigatorSidebarProps> = ({
  questions,
  answers,
  currentIdx,
  answeredCount,
  showMobileNav,
  busy,
  canManualSubmit,
  minSubmitMinutes,
  minSubmitRemainingSec,
  onSelectQuestion,
  onRequestSubmit,
}) => {
  return (
    <aside
      className={`${
        showMobileNav ? 'block' : 'hidden lg:block'
      } bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-4 h-fit lg:sticky lg:top-20`}
    >
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Navigasi Soal
        </div>
        <span className="text-xs font-semibold text-brand-600 dark:text-brand-400">
          {answeredCount}/{questions.length}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {questions.map((q, idx) => {
          const st = answers[q.question_id];
          const answered = isAnswerFilled(st?.answer, q);
          const partial = isAnswerPartial(st?.answer, q);
          return (
            <button
              key={q.question_id}
              type="button"
              title={partial ? 'Sebagian terjawab' : undefined}
              onClick={() => onSelectQuestion(idx)}
              className={`h-10 rounded-xl text-xs font-bold border transition cursor-pointer ${
                idx === currentIdx
                  ? 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-slate-900 border-brand-600'
                  : ''
              } ${
                st?.is_doubt
                  ? 'bg-amber-400 text-slate-950 border-amber-500'
                  : answered
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : partial
                      ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border-sky-400 dark:border-sky-700'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Terjawab
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> Sebagian
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Ragu
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" /> Kosong
        </span>
      </div>
      <button
        type="button"
        disabled={busy || !canManualSubmit}
        onClick={onRequestSubmit}
        title={!canManualSubmit ? `Menunggu minimal ${minSubmitMinutes} menit pengerjaan` : undefined}
        className="w-full min-h-[46px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition cursor-pointer"
      >
        <Send className="w-4 h-4" />
        <span>
          {!canManualSubmit
            ? `Tunggu ${formatClock(minSubmitRemainingSec)}`
            : 'Selesai & Kumpulkan'}
        </span>
      </button>
      {!canManualSubmit && (
        <p className="text-[11px] text-center text-amber-700 dark:text-amber-300">
          Minimal pengerjaan {minSubmitMinutes} menit sebelum mengumpulkan.
        </p>
      )}
    </aside>
  );
};
