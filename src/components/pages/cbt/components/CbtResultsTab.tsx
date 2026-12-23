import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Lock,
  Send,
} from 'lucide-react';
import type { CbtExam } from '@/types/cbt';
import type {
  CbtEssayAnswerRow,
  CbtItemAnalysisRow,
  CbtResultRow,
} from '@/services/cbtService';

export interface SemesterOptionLike {
  id: string;
  name?: string | null;
  start_date?: string | null;
  is_active?: boolean | null;
  is_locked?: boolean | null;
  academic_years?: { name?: string | null } | null;
}

export interface CbtResultsTabProps {
  exams: CbtExam[];
  selectedExamId: string;
  onSelectExamId: (examId: string) => void;
  semesters: SemesterOptionLike[];
  activeSemester: SemesterOptionLike | null;
  selectedSyncSemester: SemesterOptionLike | null;
  effectiveSyncSemesterId: string;
  onChangeSyncSemesterId: (semesterId: string) => void;
  formatSemesterOptionLabel: (sem: SemesterOptionLike) => string;
  semesterLoading: boolean;
  isSyncSemesterLocked: boolean;
  loading: boolean;
  resultRows: CbtResultRow[];
  essayRows: CbtEssayAnswerRow[];
  essayDraftScores: Record<string, string>;
  essaySavingIds: Record<string, boolean>;
  essayErrorMap: Record<string, string>;
  hasSavingEssays: boolean;
  savingEssayCount: number;
  hasInvalidEssays: boolean;
  onEssayScoreChange: (row: CbtEssayAnswerRow, value: string) => void;
  onCommitEssayScore: (row: CbtEssayAnswerRow, rawValue?: string) => void;
  onExportExcel: () => void;
  onSyncToAcademicRecords: () => void;
  analysisRows: CbtItemAnalysisRow[];
  analysisLoading: boolean;
  onLoadItemAnalysis: () => void;
  inputClass: string;
  cardClass: string;
}

export const CbtResultsTab: React.FC<CbtResultsTabProps> = ({
  exams,
  selectedExamId,
  onSelectExamId,
  semesters,
  activeSemester,
  selectedSyncSemester,
  effectiveSyncSemesterId,
  onChangeSyncSemesterId,
  formatSemesterOptionLabel,
  semesterLoading,
  isSyncSemesterLocked,
  loading,
  resultRows,
  essayRows,
  essayDraftScores,
  essaySavingIds,
  essayErrorMap,
  hasSavingEssays,
  savingEssayCount,
  hasInvalidEssays,
  onEssayScoreChange,
  onCommitEssayScore,
  onExportExcel,
  onSyncToAcademicRecords,
  analysisRows,
  analysisLoading,
  onLoadItemAnalysis,
  inputClass,
  cardClass,
}) => {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <select
              aria-label="Pilih ujian untuk hasil nilai"
              value={selectedExamId}
              onChange={(e) => onSelectExamId(e.target.value)}
              className={`${inputClass} sm:max-w-sm`}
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
                onChange={(e) => onChangeSyncSemesterId(e.target.value)}
                disabled={semesterLoading || loading}
                className={`${inputClass} pl-9`}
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
              onClick={onExportExcel}
              disabled={loading || resultRows.length === 0}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2.5 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/70 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-700 dark:text-brand-300 text-sm font-semibold disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Ekspor Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onSyncToAcademicRecords}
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
          <div className={`${cardClass} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
            Belum ada hasil ujian yang masuk.
          </div>
        ) : (
          resultRows.map((r) => (
            <div key={r.id} className={`${cardClass} p-4 flex items-center justify-between gap-3`}>
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                  {r.student_name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {r.student_nis && r.student_nis !== '-' ? `NIS ${r.student_nis} • ` : ''}
                  {r.class_name}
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
      <div className={`hidden md:block overflow-x-auto ${cardClass}`}>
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
                  {r.student_nis && r.student_nis !== '-' && (
                    <span className="text-xs font-normal text-slate-400">({r.student_nis})</span>
                  )}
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
        <div className={`${cardClass} p-4 sm:p-5 space-y-3`}>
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
                    {er.student_name}{' '}
                    {er.student_nis && er.student_nis !== '-' && (
                      <span className="font-normal text-slate-400">({er.student_nis})</span>
                    )}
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
                      onChange={(e) => onEssayScoreChange(er, e.target.value)}
                      onBlur={(e) => onCommitEssayScore(er, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onCommitEssayScore(er, e.currentTarget.value);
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
                        onClick={() => onCommitEssayScore(er)}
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
      <div className={`${cardClass} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-brand-600" />
              Analisis Butir Soal (Metode 27% Atas/Bawah)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tingkat Kesukaran (P) dan Daya Pembeda (D) dari hasil ujian terpilih.
            </p>
          </div>
          <button
            type="button"
            disabled={analysisLoading || !selectedExamId}
            onClick={onLoadItemAnalysis}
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
                    <td className="px-3 py-2">
                      {a.correct_count}/{a.total_participants}
                    </td>
                    <td className="px-3 py-2">
                      {a.difficulty_p} ({a.difficulty_label})
                    </td>
                    <td className="px-3 py-2 font-medium">
                      {a.discrimination_d} ({a.discrimination_label})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
