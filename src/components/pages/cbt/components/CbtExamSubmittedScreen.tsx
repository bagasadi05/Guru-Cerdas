import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import type { CbtSubmitExamResponse } from '@/types/cbt';
import { CbtExamReceiptCard } from './CbtExamReceiptCard';

export interface SubmittedReceiptMeta {
  examTitle: string;
  subject?: string;
  studentName: string;
  studentNis?: string | null;
  participantId: string;
  submittedAt: string;
  answeredCount: number;
  totalQuestions: number;
  statusLabel: string;
}

interface CbtExamSubmittedScreenProps {
  submittedResult: CbtSubmitExamResponse;
  receiptMeta: SubmittedReceiptMeta;
  onResetToLogin: () => void;
}

export const CbtExamSubmittedScreen: React.FC<CbtExamSubmittedScreenProps> = ({
  submittedResult,
  receiptMeta,
  onResetToLogin,
}) => {
  const resultObj = submittedResult as CbtSubmitExamResponse & {
    has_ungraded_essay?: boolean;
    result?: NonNullable<CbtSubmitExamResponse['result']> & { has_ungraded_essay?: boolean };
  };
  const hasUngradedEssay = Boolean(
    resultObj.has_ungraded_essay ?? resultObj.result?.has_ungraded_essay
  );
  const canDisplayScore =
    submittedResult.show_score &&
    submittedResult.result?.final_grade !== undefined &&
    submittedResult.result?.final_grade !== null;

  return (
    <div className="min-h-[100svh] bg-gradient-to-br from-brand-950 via-brand-900 to-emerald-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-bold font-serif text-slate-900 dark:text-white">
            Ujian Selesai Dikumpulkan
          </h1>
          {submittedResult.message && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{submittedResult.message}</p>
          )}
        </div>
        {canDisplayScore ? (
          <div className="p-5 rounded-2xl bg-brand-50 dark:bg-brand-950/40 border border-brand-200/70 dark:border-brand-800/60 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
              {hasUngradedEssay ? 'Nilai Sementara (Menunggu Koreksi Esai)' : 'Nilai Akhir'}
            </div>
            <div className="text-5xl font-extrabold text-brand-700 dark:text-brand-300 tracking-tight">
              {submittedResult.result?.final_grade}
            </div>
            {hasUngradedEssay && (
              <div className="mt-2 inline-flex items-start gap-1.5 px-3 py-2 rounded-xl bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs text-left leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Soal esai belum dikoreksi oleh guru. Nilai di atas bersifat sementara dan akan diperbarui setelah koreksi selesai.
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Jawaban Anda sudah tersimpan aman di server. Nilai akan diumumkan oleh guru.
          </p>
        )}
        <div className="text-left">
          <CbtExamReceiptCard
            examTitle={receiptMeta.examTitle}
            subject={receiptMeta.subject}
            studentName={receiptMeta.studentName}
            studentNis={receiptMeta.studentNis}
            participantId={receiptMeta.participantId}
            submittedAt={receiptMeta.submittedAt}
            answeredCount={receiptMeta.answeredCount}
            totalQuestions={receiptMeta.totalQuestions}
            statusLabel={receiptMeta.statusLabel}
          />
        </div>
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onResetToLogin}
            className="w-full min-h-[48px] py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-md shadow-brand-600/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            Kembali ke Halaman Login Ujian
          </button>
          <Link
            to="/"
            className="w-full min-h-[44px] py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali ke Beranda Portal
          </Link>
        </div>
      </div>
    </div>
  );
};
