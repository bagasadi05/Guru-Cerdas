import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../../../ui/Button';
import {
  CopyIcon,
  CheckIcon,
  MessageSquareIcon,
  AwardIcon,
  AlertTriangleIcon,
  HomeIcon,
  BookOpenIcon,
  ShieldIcon,
} from '../../../../Icons';
import type { ParentMeetingBriefing } from '../utils/parentMeetingBriefing';

interface ParentMeetingBriefingCardProps {
  briefing: ParentMeetingBriefing;
  isDataDrifted?: boolean;
  onCopySummary: () => Promise<boolean> | boolean;
  onSendWhatsApp: () => void;
}

export const ParentMeetingBriefingCard: React.FC<ParentMeetingBriefingCardProps> = ({
  briefing,
  isDataDrifted = false,
  onCopySummary,
  onSendWhatsApp,
}) => {
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyClick = async () => {
    try {
      const ok = await onCopySummary();
      if (ok) {
        setCopied(true);
        if (copyTimeoutRef.current !== null) {
          window.clearTimeout(copyTimeoutRef.current);
        }
        copyTimeoutRef.current = window.setTimeout(() => {
          setCopied(false);
          copyTimeoutRef.current = null;
        }, 2000);
      }
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      aria-label="Panduan Penyampaian ke Wali Murid"
      className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 sm:px-5 py-4 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-teal-950/20 border-b border-emerald-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Panduan Penyampaian ke Wali Murid
            </h3>
            <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              Data Live · {briefing.semesterLabel}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Poin siap sampaikan untuk orang tua Ananda{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {briefing.displayName}
            </span>{' '}
            saat pengambilan rapor.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-1.5 flex-shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyClick}
              className="gap-1.5 min-h-[44px] sm:min-h-[36px] border-slate-200 dark:border-slate-700"
            >
              {copied ? (
                <>
                  <CheckIcon className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  Tersalin
                </>
              ) : (
                <>
                  <CopyIcon className="w-4 h-4" aria-hidden="true" />
                  Salin Ringkasan
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onSendWhatsApp}
              disabled={!briefing.hasParentPhone}
              title={
                briefing.hasParentPhone
                  ? 'Buka WhatsApp untuk mengirim ringkasan ke wali murid'
                  : 'Nomor WA orang tua belum diisi di profil siswa'
              }
              className="gap-1.5 min-h-[44px] sm:min-h-[36px] bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              <MessageSquareIcon className="w-4 h-4" aria-hidden="true" />
              Kirim WA Orang Tua
            </Button>
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            {copied ? 'Ringkasan panduan berhasil disalin.' : ''}
          </span>
          {!briefing.hasParentPhone && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Nomor WhatsApp orang tua belum diisi di profil siswa.
            </p>
          )}
        </div>
      </div>

      {/* Live drift warning when cached AI narrative is behind current data */}
      {isDataDrifted && (
        <div className="px-3.5 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/40 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangleIcon className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Data nilai, kehadiran, atau pelanggaran telah berubah sejak analisis AI terakhir dibuat.
            Angka dan poin di panduan ini sudah memakai <strong>data terbaru</strong> — klik{' '}
            <strong>Perbarui</strong> untuk menyegarkan narasi AI di bawah.
          </span>
        </div>
      )}

      {/* 4 Live Fact Pills */}
      <div className="px-3.5 sm:px-5 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Average */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <BookOpenIcon className="w-3.5 h-3.5 text-blue-500" />
            Rata-rata Nilai
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold text-slate-900 dark:text-white">
              {briefing.hasAcademicData ? briefing.overallAverage : '-'}
            </span>
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              {briefing.academicPredicate}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            KKM Sekolah: {briefing.kkm}
          </p>
        </div>

        {/* Top Subjects */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <AwardIcon className="w-3.5 h-3.5 text-emerald-500" />
            Mapel Unggulan
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
            {briefing.topSubjects.length > 0
              ? briefing.topSubjects.map((s) => `${s.subject} (${s.average})`).join(', ')
              : 'Belum ada data nilai'}
          </p>
        </div>

        {/* Focus Subjects */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <AlertTriangleIcon
              className={`w-3.5 h-3.5 ${
                briefing.belowKkmCount > 0 ? 'text-amber-500' : 'text-emerald-500'
              }`}
            />
            Perlu Penguatan
          </div>
          {briefing.belowKkmCount > 0 ? (
            <p className="mt-1 text-sm font-semibold text-amber-700 dark:text-amber-300 leading-snug">
              {briefing.focusSubjects.map((s) => `${s.subject} (${s.average})`).join(', ')}
            </p>
          ) : briefing.hasAcademicData ? (
            <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300 leading-snug">
              Semua mapel tuntas (≥ {briefing.kkm})
            </p>
          ) : (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Belum ada data nilai</p>
          )}
        </div>

        {/* Attendance & Discipline */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <ShieldIcon className="w-3.5 h-3.5 text-teal-500" />
            Kehadiran & Sikap
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
            {briefing.attendance.total > 0
              ? `${briefing.attendance.hadir}/${briefing.attendance.total} hari (${briefing.attendance.rate}%)`
              : 'Belum ada absensi'}
          </p>
          <p
            className={`text-[11px] mt-0.5 font-medium ${
              briefing.violationCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {briefing.violationCount === 0
              ? '0 pelanggaran tata tertib'
              : `${briefing.violationCount} catatan pelanggaran (${briefing.violationPoints} poin)`}
          </p>
        </div>
      </div>

      {/* 3 Talking Points Columns */}
      <div className="px-3.5 sm:px-5 py-4 sm:py-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Apresiasi */}
        <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold">
              1
            </span>
            <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
              Hal yang Membanggakan
            </h4>
          </div>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.apresiasi.map((item) => (
              <li key={`apresiasi-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* 2. Perlu Perhatian */}
        <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-600 text-white text-xs font-bold">
              2
            </span>
            <h4 className="text-sm font-bold text-amber-900 dark:text-amber-300">
              Hal yang Perlu Ditingkatkan
            </h4>
          </div>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.perluPerhatian.map((item) => (
              <li key={`perhatian-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* 3. Saran di Rumah */}
        <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-blue-50/40 dark:bg-blue-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold">
              3
            </span>
            <h4 className="text-sm font-bold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
              <HomeIcon className="w-3.5 h-3.5" />
              Saran Pendampingan di Rumah
            </h4>
          </div>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.saranRumah.map((item) => (
              <li key={`saran-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
