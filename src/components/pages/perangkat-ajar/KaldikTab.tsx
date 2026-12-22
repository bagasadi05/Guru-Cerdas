import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle,
  Clock,
  RotateCcw,
  Sparkles,
  School,
} from 'lucide-react';
import type {
  KaldikWeek,
  WeekType,
  RmeSummary,
} from '../../../types/perangkatAjar';
import {
  WEEK_TYPES,
  WEEK_TYPE_LABELS,
  WEEK_TYPE_STYLES,
  WEEK_TYPE_SHORT_LABELS,
  ACADEMIC_MONTHS,
} from '../../../types/perangkatAjar';

interface KaldikTabProps {
  weeks: KaldikWeek[];
  onUpdateWeek: (month: number, weekNumber: number, type: WeekType) => void;
  onResetToPreset: () => void;
  academicYear?: string;
  /** Semesters whose national holidays are not bundled yet; shown as a notice. */
  semestersWithoutHolidayData?: Array<1 | 2>;
  /** Publish time of a school Kaldik that differs from this one; null when there is none. */
  schoolKaldikUpdatedAt?: string | null;
  onUseSchoolKaldik?: () => void;
  /** Admins only: publish this Kaldik for every teacher. */
  onPublishSchoolKaldik?: () => void;
  /** The Kaldik shown is the school's published one. */
  isSchoolKaldik?: boolean;
  rmeSem1: RmeSummary;
  rmeSem2: RmeSummary;
  weeklyJpQuota: number;
  onChangeWeeklyJpQuota: (quota: number) => void;
  reserveJpSem1: number;
  onChangeReserveJpSem1: (val: number) => void;
  reserveJpSem2: number;
  onChangeReserveJpSem2: (val: number) => void;
}

export const KaldikTab: React.FC<KaldikTabProps> = ({
  weeks,
  onUpdateWeek,
  onResetToPreset,
  academicYear,
  semestersWithoutHolidayData = [],
  schoolKaldikUpdatedAt = null,
  onUseSchoolKaldik,
  onPublishSchoolKaldik,
  isSchoolKaldik = false,
  rmeSem1,
  rmeSem2,
  weeklyJpQuota,
  onChangeWeeklyJpQuota,
  reserveJpSem1,
  onChangeReserveJpSem1,
  reserveJpSem2,
  onChangeReserveJpSem2,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<{ month: number; weekNumber: number } | null>(null);

  const getWeekData = (month: number, weekNumber: number): KaldikWeek => {
    return (
      weeks.find((w) => w.month === month && w.weekNumber === weekNumber) || {
        month,
        weekNumber,
        type: 'KBM',
      }
    );
  };

  const handleSelectWeekType = (type: WeekType) => {
    if (!selectedSlot) return;
    onUpdateWeek(selectedSlot.month, selectedSlot.weekNumber, type);
    setSelectedSlot(null);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Global Settings & Actions */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-brand-50 dark:bg-brand-950/50 rounded-xl text-brand-600 dark:text-brand-400">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                Kalender Pendidikan & RME
              </h3>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                {rmeSem1.effectiveWeeks + rmeSem2.effectiveWeeks} pekan efektif / tahun
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Klik pekan untuk atur KBM, ujian, atau libur — JP terhitung otomatis.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full md:w-auto">
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 flex-1 sm:flex-none justify-between sm:justify-start">
            <div className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Jam Mengajar / Minggu:</span>
            </div>
            <input
              type="number"
              min={1}
              max={10}
              value={weeklyJpQuota}
              aria-label="Jumlah Jam Pelajaran per Minggu"
              onChange={(e) => onChangeWeeklyJpQuota(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-14 min-h-[38px] px-2 py-1 text-xs font-bold text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
            />
          </div>

          <button
            onClick={onResetToPreset}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors shadow-sm flex-1 sm:flex-none cursor-pointer"
            title="Susun ulang pekan dari tanggal tahun ajaran ini dan libur nasional SKB 3 Menteri"
            aria-label="Susun ulang Kaldik dari tanggal tahun ajaran ini"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Susun dari Tanggal</span>
          </button>
        </div>
      </div>

      {(schoolKaldikUpdatedAt !== null || isSchoolKaldik || onPublishSchoolKaldik) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 text-xs rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200">
          <p className="flex items-start gap-2">
            <School className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {schoolKaldikUpdatedAt !== null
                ? `Sekolah sudah menerbitkan Kaldik${academicYear ? ` ${academicYear}` : ''}${
                    schoolKaldikUpdatedAt
                      ? ` (diperbarui ${new Date(schoolKaldikUpdatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })})`
                      : ''
                  }, dan berbeda dari Kaldik Anda.`
                : isSchoolKaldik
                  ? 'Kaldik ini sama dengan Kaldik yang diterbitkan sekolah.'
                  : 'Belum ada Kaldik sekolah untuk tahun ajaran ini.'}
            </span>
          </p>
          <div className="flex gap-2 shrink-0">
            {schoolKaldikUpdatedAt !== null && onUseSchoolKaldik && (
              <button
                type="button"
                onClick={onUseSchoolKaldik}
                className="min-h-[36px] px-3 font-bold rounded-lg bg-sky-600 hover:bg-sky-700 text-white"
              >
                Pakai Kaldik sekolah
              </button>
            )}
            {onPublishSchoolKaldik && !isSchoolKaldik && (
              <button
                type="button"
                onClick={onPublishSchoolKaldik}
                title="Hanya admin. Guru yang belum mengatur Kaldik sendiri akan langsung memakainya."
                className="min-h-[36px] px-3 font-bold rounded-lg border border-sky-300 dark:border-sky-700 hover:bg-sky-100 dark:hover:bg-sky-900/40"
              >
                Terbitkan untuk semua guru
              </button>
            )}
          </div>
        </div>
      )}

      {semestersWithoutHolidayData.length > 0 && (
        <p className="p-3 text-xs rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">
          Libur nasional semester {semestersWithoutHolidayData.join(' & ')}
          {academicYear ? ` tahun ajaran ${academicYear}` : ''} belum tersedia di aplikasi karena SKB 3 Menteri-nya
          belum terbit. Tandai minggu libur secara manual.
        </p>
      )}

      {/* RME Summary Cards (Semester 1 & Semester 2) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Semester 1 Card */}
        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Semester 1 (Ganjil) — Juli s.d. Desember
              </h4>
            </div>
            <span className="text-xs px-2.5 py-0.5 font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-full">
              {rmeSem1.effectiveWeeks} Minggu Efektif
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Total Pekan</span>
              <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{rmeSem1.totalWeeks}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Pekan Non-KBM</span>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400">{rmeSem1.nonEffectiveWeeks}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Total Jam Tersedia</span>
              <p className="text-lg font-bold text-blue-600 dark:text-blue-400">{rmeSem1.totalAvailableJp} JP</p>
            </div>
            <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/30 rounded-xl border border-emerald-100 dark:border-emerald-900/40">
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">Jam Tatap Muka</span>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{rmeSem1.netTeachingJp} JP</p>
            </div>
          </div>

          {rmeSem1.totalWeeks > 0 && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>Efektif vs Non-KBM</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  {Math.round((rmeSem1.effectiveWeeks / rmeSem1.totalWeeks) * 100)}% KBM
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-rose-100 dark:bg-rose-950/50">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.round((rmeSem1.effectiveWeeks / rmeSem1.totalWeeks) * 100)}%` }}
                />
                <div
                  className="h-full bg-rose-400/80 transition-all duration-300"
                  style={{ width: `${Math.round((rmeSem1.nonEffectiveWeeks / rmeSem1.totalWeeks) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Jam Cadangan Input */}
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">JP Cadangan</span>
                <p className="text-[10px] text-slate-500">Remedial, pengayaan, atau jeda ujian.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <input
                type="number"
                min={0}
                max={20}
                value={reserveJpSem1}
                aria-label="Jam Cadangan Semester 1"
                onChange={(e) => onChangeReserveJpSem1(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-16 min-h-[38px] px-2 py-1 text-xs font-bold text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
              />
              <span className="text-xs font-semibold text-slate-500">JP</span>
            </div>
          </div>
        </div>

        {/* Semester 2 Card */}
        <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Semester 2 (Genap) — Januari s.d. Juni
              </h4>
            </div>
            <span className="text-xs px-2.5 py-0.5 font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 rounded-full">
              {rmeSem2.effectiveWeeks} Minggu Efektif
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Total Pekan</span>
              <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{rmeSem2.totalWeeks}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Pekan Non-KBM</span>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-400">{rmeSem2.nonEffectiveWeeks}</p>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Total Jam Tersedia</span>
              <p className="text-lg font-bold text-blue-600 dark:text-blue-400">{rmeSem2.totalAvailableJp} JP</p>
            </div>
            <div className="p-3 bg-blue-50/50 dark:bg-blue-950/30 rounded-xl border border-blue-100 dark:border-blue-900/40">
              <span className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">Jam Tatap Muka</span>
              <p className="text-lg font-bold text-blue-700 dark:text-blue-400">{rmeSem2.netTeachingJp} JP</p>
            </div>
          </div>

          {rmeSem2.totalWeeks > 0 && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span>Efektif vs Non-KBM</span>
                <span className="text-blue-600 dark:text-blue-400">
                  {Math.round((rmeSem2.effectiveWeeks / rmeSem2.totalWeeks) * 100)}% KBM
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-rose-100 dark:bg-rose-950/50">
                <div
                  className="h-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${Math.round((rmeSem2.effectiveWeeks / rmeSem2.totalWeeks) * 100)}%` }}
                />
                <div
                  className="h-full bg-rose-400/80 transition-all duration-300"
                  style={{ width: `${Math.round((rmeSem2.nonEffectiveWeeks / rmeSem2.totalWeeks) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Jam Cadangan Input */}
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">JP Cadangan</span>
                <p className="text-[10px] text-slate-500">Ujian sekolah, remedial, atau pengayaan.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <input
                type="number"
                min={0}
                max={20}
                value={reserveJpSem2}
                aria-label="Jam Cadangan Semester 2"
                onChange={(e) => onChangeReserveJpSem2(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-16 min-h-[38px] px-2 py-1 text-xs font-bold text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-brand-500 outline-none"
              />
              <span className="text-xs font-semibold text-slate-500">JP</span>
            </div>
          </div>
        </div>
      </div>

      {/* 12-Month Interactive Kaldik Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Jadwal Pekan (12 Bulan)
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            {WEEK_TYPES.map((type) => {
              const style = WEEK_TYPE_STYLES[type];
              return (
                <span
                  key={type}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: style.hex }}
                  />
                  <span>{WEEK_TYPE_LABELS[type]}</span>
                </span>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {ACADEMIC_MONTHS.map((month) => (
            <div
              key={month.monthNumber}
              className="p-3.5 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl"
            >
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200 dark:border-slate-700/60">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {month.name}
                </span>
                <span className="text-[10px] text-slate-500 font-medium">
                  Sem. {month.semesterNumber}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((weekNum) => {
                  const week = getWeekData(month.monthNumber, weekNum);
                  const style = WEEK_TYPE_STYLES[week.type];
                  const shortLabel = WEEK_TYPE_SHORT_LABELS[week.type];
                  const isSelected =
                    selectedSlot?.month === month.monthNumber &&
                    selectedSlot?.weekNumber === weekNum;

                  return (
                    <button
                      key={weekNum}
                      type="button"
                      onClick={() =>
                        setSelectedSlot(
                          isSelected ? null : { month: month.monthNumber, weekNumber: weekNum }
                        )
                      }
                      className={`relative flex flex-col items-center justify-center min-h-[44px] py-1 px-0.5 sm:p-1.5 rounded-xl border text-center transition-all cursor-pointer select-none active:scale-95 ${
                        style.bg
                      } ${style.border} ${style.text} ${
                        isSelected
                          ? 'ring-2 ring-brand-500 shadow-md scale-105 z-10'
                          : 'hover:scale-[1.02]'
                      }`}
                      title={`Minggu ${weekNum}: ${WEEK_TYPE_LABELS[week.type]}${week.label ? `\n${week.label}` : ''}`}
                      aria-label={`Bulan ${month.name} Minggu ${weekNum}: ${WEEK_TYPE_LABELS[week.type]}`}
                    >
                      <span className="text-[10px] font-bold opacity-80">M{weekNum}</span>
                      <span className="text-[9px] font-extrabold truncate max-w-full px-0.5">
                        {shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Selected Week Type Selector Popover / Drawer */}
        {selectedSlot && (
          <div
            role="region"
            aria-live="polite"
            className="p-4 bg-brand-50/70 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 rounded-2xl shadow-sm"
          >
            <div className="flex items-center justify-between mb-3 gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Ubah Jenis Kegiatan: Bulan {ACADEMIC_MONTHS.find((m) => m.monthNumber === selectedSlot.month)?.name} Pekan ke-{selectedSlot.weekNumber}
              </span>
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 shadow-xs cursor-pointer active:scale-95 transition-all"
                aria-label="Tutup pemilih jenis kegiatan"
              >
                Tutup Pilihan
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {WEEK_TYPES.map((type) => {
                const style = WEEK_TYPE_STYLES[type];
                const currentWeek = getWeekData(selectedSlot.month, selectedSlot.weekNumber);
                const isActive = currentWeek.type === type;

                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleSelectWeekType(type)}
                    className={`flex items-center gap-2 min-h-[44px] p-2.5 rounded-xl border text-left transition-all cursor-pointer active:scale-95 ${
                      style.bg
                    } ${style.border} ${style.text} ${
                      isActive ? 'ring-2 ring-brand-600 font-bold shadow-xs' : 'hover:opacity-90'
                    }`}
                    aria-label={`Pilih kategori ${WEEK_TYPE_LABELS[type]}`}
                  >
                    {isActive ? (
                      <CheckCircle className="w-4 h-4 shrink-0 text-brand-600 dark:text-brand-400" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-current shrink-0 opacity-60" />
                    )}
                    <span className="text-xs font-medium truncate">{WEEK_TYPE_LABELS[type]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
