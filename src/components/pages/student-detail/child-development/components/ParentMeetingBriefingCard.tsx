import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  EyeIcon,
  EyeOffIcon,
  ChevronDownIcon,
} from '../../../../Icons';
import { parseDateOnly, isDateOnly } from '../../../../../utils/dateHelpers';
import type {
  ParentMeetingBriefing,
  ParentMeetingViolationSeverity,
} from '../utils/parentMeetingBriefing';

interface ParentMeetingBriefingCardProps {
  briefing: ParentMeetingBriefing;
  isDataDrifted?: boolean;
  onCopySummary: (options?: { showPoints?: boolean }) => Promise<boolean> | boolean;
  onSendWhatsApp: (options?: { showPoints?: boolean }) => void;
}

const SEVERITY_BADGE_MAP: Record<ParentMeetingViolationSeverity, { label: string; className: string }> = {
  ringan: {
    label: 'Ringan',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  sedang: {
    label: 'Sedang',
    className:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/70',
  },
  berat: {
    label: 'Berat',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/70',
  },
};

const FOLLOW_UP_LABELS: Record<string, string> = {
  pending: 'Menunggu',
  in_progress: 'Ditindaklanjuti',
  resolved: 'Selesai',
  escalated: 'Eskalasi',
};

function formatViolationDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parsed = isDateOnly(isoDate) ? parseDateOnly(isoDate) : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const ParentMeetingBriefingCard: React.FC<ParentMeetingBriefingCardProps> = ({
  briefing,
  isDataDrifted = false,
  onCopySummary,
  onSendWhatsApp,
}) => {
  const [copied, setCopied] = useState(false);
  const [showPoints, setShowPoints] = useState(true);
  const [isViolationListOpen, setIsViolationListOpen] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | ParentMeetingViolationSeverity>('all');
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const { violationSummary } = briefing;
  const activeSeverityCount = (['ringan', 'sedang', 'berat'] as const).filter(
    (s) => violationSummary.bySeverity[s] > 0
  ).length;

  const filteredViolations = useMemo(() => {
    if (severityFilter === 'all') return violationSummary.records;
    return violationSummary.records.filter((r) => r.severity === severityFilter);
  }, [severityFilter, violationSummary.records]);

  const handleCopyClick = async () => {
    try {
      const ok = await onCopySummary({ showPoints });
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

  const passedSubjectCount =
    briefing.hasAcademicData && briefing.belowKkmCount === 0
      ? 'Semua mapel tuntas'
      : briefing.belowKkmCount > 0
      ? `${briefing.belowKkmCount} mapel < KKM`
      : 'Menunggu nilai';

  return (
    <section
      aria-label="Panduan Penyampaian ke Wali Murid"
      className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-teal-950/20 border-b border-emerald-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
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

        <div className="flex flex-col lg:items-end gap-1 flex-shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {violationSummary.count > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={showPoints}
                onClick={() => setShowPoints((v) => !v)}
                className="gap-1.5 min-h-[44px] sm:min-h-[36px] border-slate-200 dark:border-slate-700 text-xs"
              >
                {showPoints ? (
                  <EyeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <EyeOffIcon className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{showPoints ? 'Poin: Tampil' : 'Poin: Sembunyi'}</span>
              </Button>
            )}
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
              onClick={() => onSendWhatsApp({ showPoints })}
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
        <div className="px-4 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/40 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangleIcon className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Data nilai, kehadiran, atau pelanggaran telah berubah sejak analisis AI terakhir dibuat.
            Angka dan poin di panduan ini sudah memakai <strong>data terbaru</strong> — klik{' '}
            <strong>Perbarui</strong> untuk menyegarkan narasi AI di bawah.
          </span>
        </div>
      )}

      {/* 4 Crisp Fact Cards */}
      <div className="px-4 sm:px-5 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Average */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <BookOpenIcon className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
            Rata-rata Nilai
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {briefing.hasAcademicData ? briefing.overallAverage : '-'}
            </span>
            <span
              className={`text-xs font-semibold ${
                !briefing.hasAcademicData
                  ? 'text-slate-400'
                  : briefing.overallAverage < briefing.kkm
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {briefing.academicPredicate}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            KKM {briefing.kkm} · {passedSubjectCount}
          </p>
        </div>

        {/* Top Subjects */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <AwardIcon className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            Mapel Unggulan
          </div>
          {briefing.topSubjects.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {briefing.topSubjects.map((s) => (
                <span
                  key={s.subject}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-2 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-200 tabular-nums"
                >
                  <span>{s.subject}</span>
                  <strong className="font-bold">{s.average}</strong>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Belum ada data nilai</p>
          )}
        </div>

        {/* Focus Subjects — shows ALL below-KKM subjects so count & list match */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <AlertTriangleIcon
              className={`w-3.5 h-3.5 ${
                briefing.belowKkmCount > 0 ? 'text-amber-500' : 'text-emerald-500'
              }`}
              aria-hidden="true"
            />
            Perlu Penguatan
          </div>
          {briefing.belowKkmCount > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {briefing.focusSubjects.map((s) => (
                <span
                  key={s.subject}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-2 py-1 text-xs font-medium text-amber-800 dark:text-amber-200 tabular-nums"
                >
                  <span>{s.subject}</span>
                  <strong className="font-bold">{s.average}</strong>
                </span>
              ))}
            </div>
          ) : briefing.hasAcademicData ? (
            <p className="mt-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300 leading-snug">
              Semua mapel tuntas (≥ {briefing.kkm})
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Belum ada data nilai</p>
          )}
        </div>

        {/* Attendance & Conduct */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <ShieldIcon className="w-3.5 h-3.5 text-teal-500" aria-hidden="true" />
            Kehadiran &amp; Sikap
          </div>
          <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {briefing.attendance.total > 0
              ? `${briefing.attendance.hadir}/${briefing.attendance.total} hari (${briefing.attendance.rate}%)`
              : 'Belum ada absensi'}
          </p>
          {briefing.attendance.total > 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              H:{briefing.attendance.hadir} · S:{briefing.attendance.sakit} · I:{briefing.attendance.izin} · A:{briefing.attendance.alpha}
            </p>
          )}
          <p
            className={`text-[11px] mt-1 font-semibold tabular-nums ${
              violationSummary.count > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {violationSummary.count === 0
              ? '0 catatan pelanggaran'
              : `${violationSummary.count} catatan pembinaan${showPoints ? ` (${violationSummary.totalPoints} poin)` : ''}`}
          </p>
        </div>
      </div>

      {/* 3 Talking Points Columns */}
      <div className="px-4 sm:px-5 pt-4 grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* 1. Hal yang Membanggakan */}
        <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold shrink-0">
              1
            </span>
            <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
              Hal yang Membanggakan
            </h4>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.apresiasi.map((item) => (
              <li key={`apresiasi-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* 2. Hal yang Perlu Didampingi */}
        <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-600 text-white text-xs font-bold shrink-0">
              2
            </span>
            <h4 className="text-sm font-bold text-amber-900 dark:text-amber-300">
              Hal yang Perlu Didampingi
            </h4>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.perluPerhatian.map((item) => (
              <li key={`perhatian-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* 3. Saran Pendampingan di Rumah */}
        <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-blue-50/40 dark:bg-blue-950/15 p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold shrink-0">
              3
            </span>
            <h4 className="text-sm font-bold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
              <HomeIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Saran Pendampingan di Rumah</span>
            </h4>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {briefing.talkingPoints.saranRumah.map((item) => (
              <li key={`saran-${item}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-500 flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Data Pelanggaran & Pembinaan */}
      <div className="px-4 sm:px-5 py-4">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangleIcon
                className={`w-4 h-4 shrink-0 ${
                  violationSummary.count > 0
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Data Pelanggaran &amp; Pembinaan
              </h4>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  violationSummary.count > 0
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                }`}
              >
                {violationSummary.count} kejadian
              </span>
              {violationSummary.count > 0 && showPoints && (
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-mono font-semibold tabular-nums bg-slate-200/80 text-slate-700 dark:bg-slate-700/70 dark:text-slate-200">
                  {violationSummary.totalPoints} poin
                </span>
              )}
            </div>

            {violationSummary.count > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                {(['ringan', 'sedang', 'berat'] as const).map((sev) =>
                  violationSummary.bySeverity[sev] > 0 ? (
                    <span
                      key={sev}
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${SEVERITY_BADGE_MAP[sev].className}`}
                    >
                      {SEVERITY_BADGE_MAP[sev].label}: {violationSummary.bySeverity[sev]}
                    </span>
                  ) : null
                )}
              </div>
            )}
          </div>

          {violationSummary.count === 0 ? (
            <p className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-400">
              Tidak ada catatan pelanggaran tata tertib pada semester ini.
            </p>
          ) : (
            <>
              {/* Grouped pattern chips — instant insight without reading 10 rows */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Rekap per jenis pelanggaran:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {violationSummary.byType.map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 px-2.5 py-1 text-xs text-amber-900 dark:text-amber-200 tabular-nums"
                    >
                      <span>{item.label}</span>
                      <strong className="font-bold">({item.count}×)</strong>
                      {showPoints && item.totalPoints > 0 && (
                        <span className="text-[10px] text-amber-700 dark:text-amber-300/90">
                          · {item.totalPoints}p
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              {/* Expandable chronological list */}
              <div className="pt-1">
                <button
                  type="button"
                  aria-expanded={isViolationListOpen}
                  onClick={() => setIsViolationListOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
                >
                  <ChevronDownIcon
                    className={`w-4 h-4 transition-transform ${isViolationListOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isViolationListOpen
                      ? 'Sembunyikan rincian kejadian'
                      : `Lihat rincian tanggal & catatan (${violationSummary.count} kejadian)`}
                  </span>
                </button>
              </div>

              {isViolationListOpen && (
                <div className="space-y-2.5 pt-1">
                  {activeSeverityCount > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'ringan', 'sedang', 'berat'] as const).map((sev) => {
                        const count =
                          sev === 'all' ? violationSummary.count : violationSummary.bySeverity[sev];
                        if (sev !== 'all' && count === 0) return null;
                        const label = sev === 'all' ? `Semua (${count})` : `${SEVERITY_BADGE_MAP[sev].label} (${count})`;
                        return (
                          <button
                            key={sev}
                            type="button"
                            onClick={() => setSeverityFilter(sev)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                              severityFilter === sev
                                ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredViolations.map((v, idx) => {
                      const sevMeta = SEVERITY_BADGE_MAP[v.severity];
                      const followStatusLabel = v.followUpStatus
                        ? FOLLOW_UP_LABELS[v.followUpStatus.toLowerCase()] || v.followUpStatus
                        : '';
                      return (
                        <div
                          key={`${v.date}-${v.description}-${idx}`}
                          className="p-3 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatViolationDate(v.date)}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${sevMeta.className}`}
                              >
                                {sevMeta.label}
                              </span>
                              {followStatusLabel && (
                                <span className="inline-flex items-center rounded-md bg-sky-50 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/60 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                                  {followStatusLabel}
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {v.description}
                            </p>
                            {v.contextNotes && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Keterangan: {v.contextNotes}
                              </p>
                            )}
                            {v.followUpNotes && (
                              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                Tindak lanjut: {v.followUpNotes}
                              </p>
                            )}
                            {v.recordedByName && (
                              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                Dicatat oleh: {v.recordedByName}
                              </p>
                            )}
                          </div>
                          {showPoints && (
                            <span className="shrink-0 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                              {v.points} poin
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
