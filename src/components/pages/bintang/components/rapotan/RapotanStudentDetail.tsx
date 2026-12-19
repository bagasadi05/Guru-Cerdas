import React, { useRef } from 'react';
import {
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  MessageSquare,
  Sparkles,
  Home,
  AlertTriangle,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { Button } from '../../../../ui/Button';
import {
  formatIndonesianShortDate,
  monthToShortLabel,
  type RapotanStudentCard,
} from '../../utils/rapotanGuideBuilder';
import { RapotanAcademicSection } from './RapotanAcademicSection';

interface RapotanStudentDetailProps {
  card: RapotanStudentCard;
  classNameTitle: string;
  semesterLabel: string;
  isParentMode: boolean;
  isPickedUp: boolean;
  showPoints: boolean;
  parentNote: string;
  activeIndex: number;
  totalFiltered: number;
  onTogglePickedUp: () => void;
  onCopySummary: () => void;
  onSendWhatsApp: () => void;
  onNoteChange: (value: string) => void;
  onPrev: () => void;
  onNext: () => void;
}

function bintangGradeClass(grade: string): string {
  if (grade === 'A') return 'text-emerald-700 dark:text-emerald-300';
  if (grade === 'B') return 'text-sky-700 dark:text-sky-300';
  if (grade === 'C' || grade === 'D') return 'text-amber-700 dark:text-amber-300';
  return 'text-slate-400 dark:text-slate-500';
}

function priorityBadgeClass(p: RapotanStudentCard['priority']): string {
  if (p === 'khusus') {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
  }
  if (p === 'pembiasaan') {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
  }
  return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300';
}

export const RapotanStudentDetail: React.FC<RapotanStudentDetailProps> = ({
  card,
  classNameTitle,
  semesterLabel,
  isParentMode,
  isPickedUp,
  showPoints,
  parentNote,
  activeIndex,
  totalFiltered,
  onTogglePickedUp,
  onCopySummary,
  onSendWhatsApp,
  onNoteChange,
  onPrev,
  onNext,
}) => {
  const summaryRef = useRef<HTMLDivElement>(null);
  const academicRef = useRef<HTMLDivElement>(null);
  const socialRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLDivElement>(null);

  const hasBintang = card.bintangLatest.month !== '-';
  const hasBintangNotes = Boolean(
    card.bintangLatest.adabNotes ||
      card.bintangLatest.kedisiplinanNotes ||
      card.bintangLatest.kerapianNotes ||
      card.bintangLatest.catatanWali
  );
  const hasParentPhone = Boolean(card.parentPhone.replace(/\D/g, '').length);

  const jumpTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
        isParentMode ? 'p-4 sm:p-6 space-y-5' : 'p-4 sm:p-5 space-y-4 max-h-[68vh] overflow-y-auto'
      }`}
    >
      {/* Header */}
      <div
        ref={summaryRef}
        className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isParentMode ? (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                Laporan Perkembangan · {classNameTitle}
              </span>
            ) : (
              <>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                  No. {String(card.no).padStart(2, '0')}
                </span>
                <span
                  className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${priorityBadgeClass(
                    card.priority
                  )}`}
                >
                  {card.priorityLabel}
                </span>
              </>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{semesterLabel}</span>
          </div>

          <h3
            className={`${
              isParentMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
            } font-bold text-slate-900 dark:text-white mt-1.5`}
          >
            {card.name}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Panggilan: <strong className="text-slate-700 dark:text-slate-200">{card.callName}</strong>
            {' · '}
            {card.gender}
            {card.nisn ? ` · NISN ${card.nisn}` : ''}
            {card.parentName ? ` · Wali: ${card.parentName}` : ''}
          </p>
        </div>

        {!isParentMode && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant={isPickedUp ? 'primary' : 'outline'}
              onClick={onTogglePickedUp}
              className="text-xs gap-1.5 min-h-[36px]"
            >
              <Check size={14} aria-hidden="true" />
              <span>{isPickedUp ? 'Sudah Diambil' : 'Tandai Diambil'}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onCopySummary}
              className="text-xs gap-1.5 min-h-[36px]"
            >
              <Copy size={14} aria-hidden="true" />
              <span>Salin WA</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onSendWhatsApp}
              disabled={!hasParentPhone}
              title={
                hasParentPhone
                  ? `Kirim ringkasan ke WhatsApp ${card.parentName || 'wali murid'}`
                  : 'Nomor WhatsApp orang tua belum diisi di profil siswa'
              }
              className="text-xs gap-1.5 min-h-[36px] bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              <MessageSquare size={14} aria-hidden="true" />
              <span>Kirim WA</span>
            </Button>
          </div>
        )}
      </div>

      {/* Quick section jump pills in Teacher Mode */}
      {!isParentMode && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-400 mr-1">Lompat ke:</span>
          {[
            { label: 'Ringkasan', ref: summaryRef },
            { label: 'Akademik', ref: academicRef },
            { label: 'Sosial & BINTANG', ref: socialRef },
            { label: 'Catatan & Saran', ref: notesRef },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => jumpTo(item.ref)}
              className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Teacher-only spoken script */}
      {!isParentMode && (
        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 border-l-4 border-l-emerald-600">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300 mb-1">
            <BookOpen size={13} aria-hidden="true" />
            <span>Poin Bicara Siap Ucap (Akademik &amp; Sosial)</span>
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
            “{card.skripBicara}”
          </p>
        </div>
      )}

      {/* 4 Headline Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Academic */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Akademik
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className={`${isParentMode ? 'text-2xl' : 'text-xl'} font-bold text-slate-900 dark:text-white`}>
              {card.academic.hasData ? card.academic.overallAverage : '-'}
            </span>
            <span
              className={`text-xs font-semibold ${
                !card.academic.hasData
                  ? 'text-slate-400'
                  : card.academic.overallAverage < card.academic.kkm
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {card.academic.predicate}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {card.academic.hasData
              ? `${card.academic.subjects.length} mapel · KKM ${card.academic.kkm}`
              : 'Belum ada nilai tercatat'}
          </p>
        </div>

        {/* Attendance */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <span>Kehadiran</span>
            <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {card.attendance.total > 0 ? `${card.attendance.pct}%` : '-'}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-xs tabular-nums">
            <div>
              <div className="font-bold text-emerald-700 dark:text-emerald-400">{card.attendance.hadir}</div>
              <div className="text-[10px] text-slate-500">H</div>
            </div>
            <div>
              <div className="font-bold text-amber-700 dark:text-amber-400">{card.attendance.sakit}</div>
              <div className="text-[10px] text-slate-500">S</div>
            </div>
            <div>
              <div className="font-bold text-sky-700 dark:text-sky-400">{card.attendance.izin}</div>
              <div className="text-[10px] text-slate-500">I</div>
            </div>
            <div>
              <div className="font-bold text-rose-700 dark:text-rose-400">{card.attendance.alpha}</div>
              <div className="text-[10px] text-slate-500">A</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {card.attendance.total > 0 ? `${card.attendance.total} hari efektif` : 'Belum ada absensi'}
          </p>
        </div>

        {/* Rapor BINTANG */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              BINTANG
            </span>
            {hasBintang && (
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                  card.bintangLatest.isPublished
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {card.bintangLatest.isPublished ? 'Terbit' : 'Draft'}
              </span>
            )}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1 text-center text-xs">
            <div>
              <div className={`text-base font-bold ${bintangGradeClass(card.bintangLatest.adab)}`}>
                {card.bintangLatest.adab}
              </div>
              <div className="text-[10px] text-slate-500">Adab</div>
            </div>
            <div>
              <div className={`text-base font-bold ${bintangGradeClass(card.bintangLatest.kedisiplinan)}`}>
                {card.bintangLatest.kedisiplinan}
              </div>
              <div className="text-[10px] text-slate-500">Disiplin</div>
            </div>
            <div>
              <div className={`text-base font-bold ${bintangGradeClass(card.bintangLatest.kerapian)}`}>
                {card.bintangLatest.kerapian}
              </div>
              <div className="text-[10px] text-slate-500">Rapi</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {hasBintang ? `Bulan ${monthToShortLabel(card.bintangLatest.month)}` : 'Belum ada evaluasi'}
          </p>
        </div>

        {/* Highlights / Conduct */}
        <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {isParentMode ? 'Keaktifan & Tata Tertib' : 'Catatan & Keaktifan'}
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span
              className={`${isParentMode ? 'text-2xl' : 'text-xl'} font-bold ${
                card.violationSummary.count === 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {card.violationSummary.count}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {card.violationSummary.count === 0 ? 'catatan (tertib)' : 'catatan pembinaan'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {card.quizSummary.count > 0
              ? `${card.quizSummary.count} aktivitas keaktifan · ${card.achievements.length} prestasi`
              : card.achievements.length > 0
              ? `${card.achievements.length} prestasi tercatat`
              : card.extracurriculars.length > 0
              ? `${card.extracurriculars.length} ekstrakurikuler`
              : 'Belum ada data keaktifan'}
          </p>
        </div>
      </div>

      {/* In Parent Mode, place the 3 Warm Discussion Summary Cards right near the top for easy conversation flow */}
      {isParentMode && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-300">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Hal yang Membanggakan</span>
            </div>
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {card.apresiasi.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Yang Perlu Kita Dampingi</span>
            </div>
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {card.fokusEvaluasi.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-sky-200/80 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/15 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-sky-900 dark:text-sky-300">
              <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Langkah Bersama di Rumah</span>
            </div>
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {card.saranRumah.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 rounded-full bg-sky-600 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Full Academic Section */}
      <RapotanAcademicSection
        academic={card.academic}
        isParentMode={isParentMode}
        sectionRef={academicRef}
      />

      {/* Social & BINTANG Section */}
      <section
        ref={socialRef}
        aria-label="Aspek Sosial dan Rapor BINTANG"
        className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
          isParentMode ? 'p-4 sm:p-5 space-y-4' : 'p-3.5 sm:p-4 space-y-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <h4
              className={`${
                isParentMode ? 'text-sm sm:text-base' : 'text-xs uppercase tracking-wide'
              } font-semibold text-slate-800 dark:text-slate-100`}
            >
              {isParentMode ? 'Aspek Sosial, Karakter & Rapor BINTANG' : 'Aspek Sosial & Rapor BINTANG'}
            </h4>
          </div>
          {hasBintang && (
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                card.bintangLatest.isPublished
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
              }`}
            >
              {card.bintangLatest.isPublished
                ? `Terbit · ${monthToShortLabel(card.bintangLatest.month)}`
                : `Draft sementara · ${monthToShortLabel(card.bintangLatest.month)}`}
            </span>
          )}
        </div>

        {/* Monthly BINTANG Trend */}
        {card.bintangTrend.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Tren bulanan BINTANG (Adab / Kedisiplinan / Kerapian)</span>
              {card.bintangTrend.some((m) => !m.isPublished) && <span>* belum terbit (draft)</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              {card.bintangTrend.map((m, idx) => (
                <div
                  key={`${m.monthLabel}-${idx}`}
                  className={`rounded-xl border px-3 py-1.5 text-center text-xs ${
                    m.isPublished
                      ? 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
                      : 'border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20'
                  }`}
                >
                  <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {m.monthLabel}
                    {m.isPublished ? '' : '*'}
                  </div>
                  <div className="font-bold tracking-wide text-slate-900 dark:text-slate-100 mt-0.5">
                    <span className={bintangGradeClass(m.adab)}>{m.adab}</span>
                    <span className="text-slate-300 dark:text-slate-600 mx-0.5">/</span>
                    <span className={bintangGradeClass(m.kedisiplinan)}>{m.kedisiplinan}</span>
                    <span className="text-slate-300 dark:text-slate-600 mx-0.5">/</span>
                    <span className={bintangGradeClass(m.kerapian)}>{m.kerapian}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* BINTANG Aspect Notes & Catatan Wali */}
        {hasBintangNotes && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {card.bintangLatest.catatanWali && (
              <div className="md:col-span-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 p-3">
                <div className="font-semibold text-slate-700 dark:text-slate-200 mb-0.5">
                  Catatan Wali Kelas (Rapor BINTANG)
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {card.bintangLatest.catatanWali}
                </p>
              </div>
            )}
            {card.bintangLatest.adabNotes && (
              <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan Adab: </span>
                <span className="text-slate-600 dark:text-slate-300">{card.bintangLatest.adabNotes}</span>
              </div>
            )}
            {card.bintangLatest.kedisiplinanNotes && (
              <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan Kedisiplinan: </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {card.bintangLatest.kedisiplinanNotes}
                </span>
              </div>
            )}
            {card.bintangLatest.kerapianNotes && (
              <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan Kerapian: </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {card.bintangLatest.kerapianNotes}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Positive Daily Observations */}
        {card.positiveObservations.length > 0 && (
          <div className="rounded-xl bg-emerald-50/40 dark:bg-emerald-950/15 border border-emerald-200/70 dark:border-emerald-900/40 p-3 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
              Momen Positif di Kelas
            </div>
            <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
              {card.positiveObservations.map((obs, idx) => (
                <li key={`${obs.date}-${idx}`}>
                  <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                    {formatIndonesianShortDate(obs.date)}
                  </span>
                  <span className="font-medium text-emerald-800 dark:text-emerald-300 mr-1">
                    [{obs.aspect}]
                  </span>
                  {obs.observation}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Achievements & Extracurriculars */}
        {(card.achievements.length > 0 || card.extracurriculars.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {card.achievements.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <Award className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Prestasi</span>
                </div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                  {card.achievements.map((a, idx) => (
                    <li key={`${a.title}-${idx}`}>
                      <strong className="text-slate-800 dark:text-slate-100">{a.title}</strong>
                      {a.rank ? ` — ${a.rank}` : ''}
                      {a.level ? ` (${a.level})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {card.extracurriculars.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100">Ekstrakurikuler</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                  {card.extracurriculars.map((e, idx) => (
                    <li key={`${e.name}-${idx}`}>
                      <strong className="text-slate-800 dark:text-slate-100">{e.name}</strong>
                      {e.grade ? ` · Predikat ${e.grade}` : ''}
                      {e.score !== null ? ` (${e.score})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Conduct / Violations */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isParentMode ? 'Catatan Pembinaan Kedisiplinan' : 'Rekam Pelanggaran Semester Ini'}
            </h5>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium tabular-nums">
                {card.violationSummary.count} kejadian
              </span>
              {!isParentMode && showPoints && card.violationSummary.count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                  {card.violationSummary.totalPoints} poin
                </span>
              )}
            </div>
          </div>

          {card.violations.length === 0 ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              0 catatan pelanggaran sepanjang semester ini.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {card.violationSummary.byType.map((t) => (
                  <span
                    key={t.label}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
                  >
                    {t.label} <strong>({t.count}×)</strong>
                  </span>
                ))}
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {card.violations.map((v, i) => (
                  <div key={`${v.date}-${i}`} className="p-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-slate-500 mr-2">
                        {formatIndonesianShortDate(v.date)}
                      </span>
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {v.description}
                      </span>
                      {v.context && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Keterangan: {v.context}
                        </p>
                      )}
                      {v.followUp && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                          Tindak lanjut: {v.followUp}
                        </p>
                      )}
                    </div>
                    {!isParentMode && showPoints && (
                      <span className="text-[11px] font-mono text-rose-600 dark:text-rose-400 shrink-0 tabular-nums">
                        {v.points} poin
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Teacher Mode coaching columns + parent note textarea */}
      {!isParentMode && (
        <div ref={notesRef} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                Apresiasi &amp; Kelebihan
              </h4>
              <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                {card.apresiasi.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-800">
              <h4 className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
                Evaluasi &amp; Saran Rumah
              </h4>
              <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                {card.fokusEvaluasi.map((item, idx) => (
                  <li key={`f-${idx}`}>{item}</li>
                ))}
                {card.saranRumah.map((item, idx) => (
                  <li key={`s-${idx}`} className="text-slate-600 dark:text-slate-400">
                    <em>Saran:</em> {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="rapotan-parent-note"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Catatan Masukan Wali Murid (Tersimpan Otomatis di Perangkat Ini)
            </label>
            <textarea
              id="rapotan-parent-note"
              rows={2}
              value={parentNote}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder="Catat pesan atau kesepakatan dengan orang tua saat pengambilan rapor..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
      )}

      {/* Prev / Next Navigation Footer */}
      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={activeIndex <= 0}
          onClick={onPrev}
          className="text-xs gap-1 min-h-[38px]"
        >
          <ChevronLeft size={14} aria-hidden="true" /> Sebelumnya
        </Button>
        <span className="text-xs text-slate-500 tabular-nums">
          {activeIndex + 1} / {totalFiltered}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={activeIndex < 0 || activeIndex >= totalFiltered - 1}
          onClick={onNext}
          className="text-xs gap-1 min-h-[38px]"
        >
          Berikutnya <ChevronRight size={14} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};
