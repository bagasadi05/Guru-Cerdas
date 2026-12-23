import React from 'react';
import {
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  StopCircle,
  Unlock,
} from 'lucide-react';
import type { CbtExam } from '@/types/cbt';
import type { CbtMonitoringRow } from '@/services/cbtService';

export interface CbtMonitoringProgress {
  total: number;
  submitted: number;
  inProgress: number;
  flagged: number;
  submittedPct: number;
}

export interface CbtMonitoringTabProps {
  exams: CbtExam[];
  selectedExamId: string;
  selectedExam: CbtExam | null;
  onSelectExamId: (examId: string) => void;
  monitoringRows: CbtMonitoringRow[];
  monitoringProgress: CbtMonitoringProgress;
  expandedCheatId: string | null;
  onToggleExpandCheat: (rowId: string | null) => void;
  autoRefreshMon: boolean;
  onToggleAutoRefresh: () => void;
  loading: boolean;
  rotatingTokenExamId: string | null;
  onRefresh: () => void;
  onRotateToken: (exam: CbtExam) => void;
  onFinalizeExpired: () => void;
  onForceSubmit: (row: CbtMonitoringRow) => void;
  onExtendDeadline: (row: CbtMonitoringRow, extraMinutes: number) => void;
  onOpenReopenDialog: (row: CbtMonitoringRow) => void;
  onResetStudentSession: (row: CbtMonitoringRow) => void;
  inputClass: string;
  cardClass: string;
}

export const CbtMonitoringTab: React.FC<CbtMonitoringTabProps> = ({
  exams,
  selectedExamId,
  selectedExam,
  onSelectExamId,
  monitoringRows,
  monitoringProgress,
  expandedCheatId,
  onToggleExpandCheat,
  autoRefreshMon,
  onToggleAutoRefresh,
  loading,
  rotatingTokenExamId,
  onRefresh,
  onRotateToken,
  onFinalizeExpired,
  onForceSubmit,
  onExtendDeadline,
  onOpenReopenDialog,
  onResetStudentSession,
  inputClass,
  cardClass,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <select
          aria-label="Pilih ujian untuk monitoring"
          value={selectedExamId}
          onChange={(e) => onSelectExamId(e.target.value)}
          className={`${inputClass} sm:max-w-md`}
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
          onClick={onRefresh}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Segarkan Data</span>
        </button>
        <button
          type="button"
          onClick={onToggleAutoRefresh}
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
            onClick={() => onRotateToken(selectedExam)}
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
          onClick={onFinalizeExpired}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50"
        >
          Finalisasi Expired
        </button>
      </div>

      {monitoringProgress.total > 0 && (
        <div className={`${cardClass} p-4 space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-white">Progres Peserta</span>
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
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            aria-label="Progres pengumpulan peserta CBT"
          >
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
          <div className={`${cardClass} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>
            Belum ada peserta pada ujian ini.
          </div>
        ) : (
          monitoringRows.map((row) => {
            const isExpanded = expandedCheatId === row.id;
            return (
              <div key={row.id} className={`${cardClass} p-4 space-y-3`}>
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
                      onClick={() => onToggleExpandCheat(isExpanded ? null : row.id)}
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
                      <div
                        key={`${row.id}-m-${idx}`}
                        className="flex items-center justify-between gap-2 text-rose-800 dark:text-rose-200"
                      >
                        <span className="font-mono text-[11px]">{d.violation_type}</span>
                        <span className="text-[11px] opacity-80 shrink-0">
                          {new Date(d.created_at).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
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
                          onClick={() => onForceSubmit(row)}
                          className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:text-rose-300 text-rose-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          <StopCircle className="w-3.5 h-3.5" /> Paksa Kumpulkan
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => onExtendDeadline(row, 15)}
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
                        onClick={() => onOpenReopenDialog(row)}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[38px] py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 text-emerald-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Buka Ulang
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onResetStudentSession(row)}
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
      <div className={`hidden md:block overflow-x-auto ${cardClass}`}>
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
                    <td className="px-4 py-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {row.status}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.cheat_count > 0 ? (
                        <button
                          type="button"
                          onClick={() => onToggleExpandCheat(isExpanded ? null : row.id)}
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
                              onClick={() => onForceSubmit(row)}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:text-rose-300 text-rose-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              <StopCircle className="w-3.5 h-3.5" /> Paksa Kumpulkan
                            </button>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => onExtendDeadline(row, 15)}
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
                            onClick={() => onOpenReopenDialog(row)}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 text-emerald-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Buka Ulang
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResetStudentSession(row)}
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
  );
};
