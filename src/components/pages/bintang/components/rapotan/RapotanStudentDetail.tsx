import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Home,
  MessageSquare,
  ShieldCheck,
  Sparkles,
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

interface DisclosureSectionProps {
  isOpen: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
  title: string;
  summary: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}

const DisclosureSection: React.FC<DisclosureSectionProps> = ({
  isOpen,
  onToggle,
  icon,
  title,
  summary,
  badge,
  children,
}) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
              {title}
            </span>
            {badge}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            {summary}
          </p>
        </div>
      </div>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className={`shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
      />
    </button>
    {isOpen && (
      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        {children}
      </div>
    )}
  </div>
);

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
  const [showScript, setShowScript] = useState(false);
  const [showAcademic, setShowAcademic] = useState(false);
  const [showSocial, setShowSocial] = useState(false);
  const [showViolations, setShowViolations] = useState(false);

  const hasBintang = card.bintangLatest.month !== '-';
  const hasBintangNotes = Boolean(
    card.bintangLatest.adabNotes ||
      card.bintangLatest.kedisiplinanNotes ||
      card.bintangLatest.kerapianNotes ||
      card.bintangLatest.catatanWali
  );
  const hasParentPhone = Boolean(card.parentPhone.replace(/\D/g, '').length);

  const anyDetailOpen = showAcademic || showSocial || (card.violations.length > 0 && showViolations);
  const toggleAllDetails = () => {
    const next = !anyDetailOpen;
    setShowAcademic(next);
    setShowSocial(next);
    if (card.violations.length > 0) setShowViolations(next);
  };

  // Build concise 1-line summaries for collapsed accordions
  const academicSummary = !card.academic.hasData
    ? 'Belum ada nilai tercatat semester ini'
    : card.academic.belowKkmSubjects.length > 0
    ? `${card.academic.subjects.length} mapel · ${card.academic.belowKkmSubjects.length} perlu penguatan (${card.academic.belowKkmSubjects
        .slice(0, 2)
        .map((s) => s.subject)
        .join(', ')})`
    : `${card.academic.subjects.length} mapel · semua tuntas di atas KKM ${card.academic.kkm}`;

  const socialSummaryParts: string[] = [];
  if (card.bintangTrend.length > 0) socialSummaryParts.push(`${card.bintangTrend.length} bulan tren`);
  if (card.achievements.length > 0) socialSummaryParts.push(`${card.achievements.length} prestasi`);
  if (card.extracurriculars.length > 0) socialSummaryParts.push(`${card.extracurriculars.length} ekskul`);
  if (card.positiveObservations.length > 0) {
    socialSummaryParts.push(`${card.positiveObservations.length} momen positif`);
  }
  const socialSummary =
    socialSummaryParts.length > 0
      ? socialSummaryParts.join(' · ')
      : hasBintang
      ? 'Lihat rincian nilai & catatan Rapor BINTANG'
      : 'Belum ada tren atau catatan sosial tambahan';

  const coreApresiasi = card.apresiasi.slice(0, 2);
  const coreEvaluasi = card.fokusEvaluasi.slice(0, 2);
  const coreSaran = card.saranRumah.slice(0, 2);

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
        isParentMode ? 'p-4 sm:p-6 space-y-5' : 'p-4 sm:p-5 space-y-4 max-h-[68vh] overflow-y-auto'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isParentMode ? (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                {classNameTitle} · {semesterLabel}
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
          </div>

          <h3
            className={`${
              isParentMode ? 'text-xl sm:text-2xl' : 'text-lg'
            } font-bold text-slate-900 dark:text-white mt-1.5`}
          >
            {card.name}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Panggilan <strong className="text-slate-700 dark:text-slate-200">{card.callName}</strong>
            {card.parentName ? ` · Wali: ${card.parentName}` : ''}
          </p>
        </div>

        {!isParentMode && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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

      {/* 4 Crisp Headline Numbers — readable in 3 seconds */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Akademik</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className={`${isParentMode ? 'text-2xl' : 'text-xl'} font-bold text-slate-900 dark:text-white`}>
              {card.academic.hasData ? card.academic.overallAverage : '-'}
            </span>
            <span
              className={`text-xs font-medium ${
                !card.academic.hasData
                  ? 'text-slate-400'
                  : card.academic.overallAverage < card.academic.kkm
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {card.academic.hasData ? card.academic.predicate : 'Belum ada'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {card.academic.hasData
              ? card.academic.belowKkmSubjects.length > 0
                ? `${card.academic.belowKkmSubjects.length} mapel < KKM ${card.academic.kkm}`
                : `Semua tuntas (KKM ${card.academic.kkm})`
              : 'Menunggu nilai'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Kehadiran</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className={`${isParentMode ? 'text-2xl' : 'text-xl'} font-bold text-slate-900 dark:text-white`}>
              {card.attendance.total > 0 ? `${card.attendance.pct}%` : '-'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {card.attendance.total > 0
              ? `S:${card.attendance.sakit} · I:${card.attendance.izin} · A:${card.attendance.alpha}`
              : 'Belum ada absensi'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">BINTANG</span>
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
          <div className="mt-0.5 text-lg sm:text-xl font-bold tracking-wide tabular-nums">
            <span className={bintangGradeClass(card.bintangLatest.adab)}>{card.bintangLatest.adab}</span>
            <span className="text-slate-300 dark:text-slate-600 mx-1">/</span>
            <span className={bintangGradeClass(card.bintangLatest.kedisiplinan)}>
              {card.bintangLatest.kedisiplinan}
            </span>
            <span className="text-slate-300 dark:text-slate-600 mx-1">/</span>
            <span className={bintangGradeClass(card.bintangLatest.kerapian)}>
              {card.bintangLatest.kerapian}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {hasBintang
              ? `Adab · Disiplin · Rapi (${monthToShortLabel(card.bintangLatest.month)})`
              : 'Belum ada evaluasi'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tata Tertib</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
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
              {card.violationSummary.count === 0 ? 'catatan' : 'kejadian'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {!isParentMode && showPoints && card.violationSummary.count > 0
              ? `${card.violationSummary.totalPoints} poin pelanggaran`
              : card.violationSummary.count === 0
              ? 'Tertib sepanjang semester'
              : 'Perlu pendampingan'}
          </div>
        </div>
      </div>

      {/* 3 Core Talking Points — main anchor for the conversation */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-300">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isParentMode ? 'Hal yang Membanggakan' : '1. Apresiasi'}</span>
          </div>
          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {coreApresiasi.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isParentMode ? 'Yang Perlu Didampingi' : '2. Perlu Perhatian'}</span>
          </div>
          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {coreEvaluasi.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-600 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-sky-200/80 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/15 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-sky-900 dark:text-sky-300">
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isParentMode ? 'Langkah di Rumah' : '3. Saran Rumah'}</span>
          </div>
          <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {coreSaran.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-sky-600 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Quick key violation summary strip (always visible if any violations exist) */}
      {card.violationSummary.count > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400 font-medium mr-1">
            Ringkasan catatan:
          </span>
          {card.violationSummary.byType.slice(0, 4).map((t) => (
            <span
              key={t.label}
              className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
            >
              {t.label} <strong>({t.count}×)</strong>
            </span>
          ))}
          {card.violationSummary.byType.length > 4 && (
            <span className="text-slate-500">+{card.violationSummary.byType.length - 4} lainnya</span>
          )}
        </div>
      )}

      {/* Optional spoken paragraph toggle (Teacher Mode) */}
      {!isParentMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowScript((v) => !v)}
            aria-expanded={showScript}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>{showScript ? 'Sembunyikan draf kalimat bicara' : 'Lihat draf kalimat bicara'}</span>
          </button>

          <button
            type="button"
            onClick={toggleAllDetails}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {anyDetailOpen ? 'Ringkas semua rincian' : 'Buka semua rincian'}
          </button>
        </div>
      )}

      {!isParentMode && showScript && (
        <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
          “{card.skripBicara}”
        </div>
      )}

      {isParentMode && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={toggleAllDetails}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            {anyDetailOpen ? 'Ringkas rincian' : 'Buka semua rincian'}
          </button>
        </div>
      )}

      {/* Progressive Disclosure Details — opened only when needed */}
      <div className="space-y-2.5">
        <DisclosureSection
          isOpen={showAcademic}
          onToggle={() => setShowAcademic((v) => !v)}
          icon={<BookOpen size={16} />}
          title="Rincian Nilai Akademik"
          summary={academicSummary}
        >
          <RapotanAcademicSection academic={card.academic} isParentMode={isParentMode} />
        </DisclosureSection>

        <DisclosureSection
          isOpen={showSocial}
          onToggle={() => setShowSocial((v) => !v)}
          icon={<ShieldCheck size={16} />}
          title="Rapor BINTANG, Prestasi & Sosial"
          summary={socialSummary}
          badge={
            hasBintang && (!isParentMode || card.bintangLatest.isPublished) ? (
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                  card.bintangLatest.isPublished
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {card.bintangLatest.isPublished ? 'Terbit' : 'Draft'}
              </span>
            ) : undefined
          }
        >
          <div className="space-y-3">
            {(() => {
              const visibleTrend = isParentMode
                ? card.bintangTrend.filter((m) => m.isPublished)
                : card.bintangTrend;
              if (visibleTrend.length === 0) return null;
              return (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Tren bulanan (Adab / Disiplin / Rapi)</span>
                    {!isParentMode && visibleTrend.some((m) => !m.isPublished) && (
                      <span>* belum terbit (draft)</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {visibleTrend.map((m, idx) => (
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
                        <div className="font-bold tracking-wide mt-0.5">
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
              );
            })()}

            {hasBintangNotes && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {card.bintangLatest.catatanWali && (
                  <div className="md:col-span-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 p-2.5">
                    <div className="font-semibold text-slate-700 dark:text-slate-200 mb-0.5">
                      Catatan Wali Kelas
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {card.bintangLatest.catatanWali}
                    </p>
                  </div>
                )}
                {card.bintangLatest.adabNotes && (
                  <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <span className="font-semibold">Adab: </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {card.bintangLatest.adabNotes}
                    </span>
                  </div>
                )}
                {card.bintangLatest.kedisiplinanNotes && (
                  <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <span className="font-semibold">Kedisiplinan: </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {card.bintangLatest.kedisiplinanNotes}
                    </span>
                  </div>
                )}
                {card.bintangLatest.kerapianNotes && (
                  <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 p-2.5">
                    <span className="font-semibold">Kerapian: </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {card.bintangLatest.kerapianNotes}
                    </span>
                  </div>
                )}
              </div>
            )}

            {card.positiveObservations.length > 0 && (
              <div className="rounded-lg bg-emerald-50/40 dark:bg-emerald-950/15 border border-emerald-200/70 dark:border-emerald-900/40 p-2.5 space-y-1 text-xs">
                <div className="font-semibold text-emerald-900 dark:text-emerald-300">
                  Momen Positif di Kelas
                </div>
                <ul className="space-y-1 text-slate-700 dark:text-slate-200">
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

            {(card.achievements.length > 0 ||
              card.extracurriculars.length > 0 ||
              card.quizSummary.count > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {card.achievements.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1">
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
                {(card.extracurriculars.length > 0 || card.quizSummary.count > 0) && (
                  <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      Ekstrakurikuler &amp; Keaktifan
                    </div>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                      {card.extracurriculars.map((e, idx) => (
                        <li key={`${e.name}-${idx}`}>
                          <strong className="text-slate-800 dark:text-slate-100">{e.name}</strong>
                          {e.grade ? ` · ${e.grade}` : ''}
                          {e.score !== null ? ` (${e.score})` : ''}
                        </li>
                      ))}
                      {card.quizSummary.count > 0 && (
                        <li>
                          Keaktifan kelas: {card.quizSummary.count} aktivitas ({card.quizSummary.totalPoints}{' '}
                          poin)
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {!hasBintang &&
              !hasBintangNotes &&
              card.bintangTrend.length === 0 &&
              card.positiveObservations.length === 0 &&
              card.achievements.length === 0 &&
              card.extracurriculars.length === 0 &&
              card.quizSummary.count === 0 && (
                <p className="text-xs text-slate-500">
                  Belum ada catatan tambahan untuk ditampilkan.
                </p>
              )}
          </div>
        </DisclosureSection>

        {card.violations.length > 0 && (
          <DisclosureSection
            isOpen={showViolations}
            onToggle={() => setShowViolations((v) => !v)}
            icon={<AlertTriangle size={16} />}
            title={isParentMode ? 'Kronologi Pembinaan' : 'Kronologi Pelanggaran'}
            summary={`${card.violationSummary.count} kejadian tercatat${
              !isParentMode && showPoints ? ` · ${card.violationSummary.totalPoints} poin` : ''
            }`}
          >
            <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {card.violations.map((v, i) => (
                <div key={`${v.date}-${i}`} className="p-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] text-slate-500 mr-2">
                      {formatIndonesianShortDate(v.date)}
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {v.description}
                    </span>
                    {!isParentMode && v.context && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Keterangan: {v.context}
                      </p>
                    )}
                    {!isParentMode && v.followUp && (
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
          </DisclosureSection>
        )}
      </div>

      {/* Teacher-only parent note */}
      {!isParentMode && (
        <div className="space-y-1 pt-1">
          <label
            htmlFor={`rapotan-parent-note-${card.id}`}
            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Catatan Masukan Wali Murid (Tersimpan Otomatis)
          </label>
          <textarea
            id={`rapotan-parent-note-${card.id}`}
            rows={2}
            value={parentNote}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Catat pesan atau kesepakatan dengan orang tua..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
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
