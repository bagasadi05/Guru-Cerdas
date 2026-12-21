import React, { useState, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { queryKeys } from '../../lib/queryKeys';
import { AttendanceStatus, AttendanceRecord, StudentRow } from '../../types';
import { statusOptions } from '../../constants';
import { ShieldCheckIcon, AlertTriangle } from 'lucide-react';
import { Button } from '../ui/Button';

interface Props {
  students: StudentRow[];
  attendanceRecords: Record<string, AttendanceRecord>;
  selectedDate?: string;
  isHomeroom: boolean;
  isSemesterLocked?: boolean;
}

interface PendingBulkAction {
  status: AttendanceStatus;
  ids: string[];
  label: string;
}

export const AttendanceOfficialPanel: React.FC<Props> = ({
  students,
  attendanceRecords,
  isHomeroom,
  isSemesterLocked = false,
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [pendingBulkAction, setPendingBulkAction] = useState<PendingBulkAction | null>(null);

  const filteredStudents = useMemo(() => {
    return students.filter(s => attendanceRecords[s.id]);
  }, [students, attendanceRecords]);

  const getDisplayStatus = (studentId: string): AttendanceStatus | null => {
    const rec = attendanceRecords[studentId];
    if (rec?.official_status) return rec.official_status;
    return null;
  };

  const { mutate: setOfficial, isPending } = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: AttendanceStatus }) => {
      if (!user?.id) throw new Error('Sesi pengguna tidak ditemukan.');
      if (isSemesterLocked) throw new Error('Semester ini sedang terkunci dan tidak dapat diubah.');
      if (ids.length === 0) return;

      const { error } = await (supabase.from('attendance') as any)
        .update({
          official_status: status,
          official_by: user.id,
          official_at: new Date().toISOString(),
        })
        .in('id', ids)
        .is('deleted_at', null);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendanceData', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['attendanceCalendar'] });
      queryClient.invalidateQueries({ queryKey: ['attendanceHistory'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.dashboard.all, 'attendance'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.attendanceWidget() });
      queryClient.invalidateQueries({ queryKey: ['analyticsData'] });
      queryClient.invalidateQueries({ queryKey: ['class-analytics-rpc-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['class-analytics-fallback-attendance'] });
      toast.success('Status resmi disimpan!');
      setPendingBulkAction(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isDisabled = isPending || isSemesterLocked;

  const handleBulkSet = (status: AttendanceStatus, label: string) => {
    if (isDisabled) return;
    const ids = filteredStudents
      .filter(s => !getDisplayStatus(s.id))
      .map(s => attendanceRecords[s.id]?.id)
      .filter(Boolean) as string[];
    if (ids.length === 0) return;
    setPendingBulkAction({ status, ids, label });
  };

  const confirmBulkSet = () => {
    if (!pendingBulkAction || isDisabled) return;
    setOfficial({ ids: pendingBulkAction.ids, status: pendingBulkAction.status });
  };

  if (!isHomeroom) return null;

  return (
    <div className="border border-brand-200 dark:border-brand-800 rounded-xl p-4 bg-brand-50/50 dark:bg-brand-900/10">
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheckIcon className="w-5 h-5 text-brand-600" />
        <h3 className="font-bold text-brand-800 dark:text-brand-300">Panel Wali Kelas: Status Resmi</h3>
      </div>
      <p className="text-xs text-brand-600/70 dark:text-brand-400/70 mb-3">
        Tetapkan status resmi untuk rekap harian. Menggantikan status dari guru mapel jika ada.
      </p>

      {isSemesterLocked && (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 mb-3">
          Semester sedang terkunci. Status resmi tidak dapat diubah.
        </p>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        {statusOptions.map(opt => (
          <Button key={opt.value} size="sm" variant="outline"
            onClick={() => handleBulkSet(opt.value as AttendanceStatus, opt.label)}
            disabled={isDisabled}
          >
            {opt.label} Semua
          </Button>
        ))}
      </div>

      {pendingBulkAction && (
        <div
          role="alertdialog"
          aria-labelledby="bulk-official-confirm-title"
          className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p id="bulk-official-confirm-title" className="text-xs text-amber-900 dark:text-amber-200">
              Tetapkan status resmi <strong>{pendingBulkAction.label}</strong> untuk <strong>{pendingBulkAction.ids.length} siswa</strong> yang belum memiliki status resmi?
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setPendingBulkAction(null)}
              disabled={isPending}
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={confirmBulkSet}
              disabled={isDisabled}
              className="bg-brand-600 hover:bg-brand-700 text-white"
            >
              {isPending ? 'Menyimpan...' : 'Ya, Terapkan'}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2 max-h-80 sm:max-h-72 overflow-y-auto pr-1">
        {filteredStudents.map(s => {
          const current = getDisplayStatus(s.id);
          const recordId = attendanceRecords[s.id]?.id;
          return (
            <div key={s.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-2 px-2.5 rounded-xl bg-white/40 dark:bg-slate-900/30 hover:bg-white/70 dark:hover:bg-white/5 border border-slate-200/50 dark:border-slate-800/60">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{s.name}</span>
              <div className="grid grid-cols-5 sm:flex gap-1.5 shrink-0">
                {statusOptions.map(opt => {
                  const val = opt.value as AttendanceStatus;
                  const active = current === val;
                  return (
                    <button type="button"
                      key={val}
                      onClick={() => {
                        if (!recordId || isDisabled) return;
                        setOfficial({ ids: [recordId], status: val });
                      }}
                      disabled={isDisabled || !recordId}
                      className={`min-h-[44px] sm:min-h-[34px] px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-brand-600 text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
