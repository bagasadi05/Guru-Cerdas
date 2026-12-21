import React from 'react';
import { BookOpen, CheckCircle2, AlertCircle } from 'lucide-react';
import type { RapotanStudentCard } from '../../utils/rapotanGuideBuilder';

interface RapotanAcademicSectionProps {
  academic: RapotanStudentCard['academic'];
  isParentMode?: boolean;
  sectionRef?: React.Ref<HTMLDivElement>;
}

export const RapotanAcademicSection: React.FC<RapotanAcademicSectionProps> = ({
  academic,
  isParentMode = false,
  sectionRef,
}) => {
  const passedCount = academic.subjects.filter((s) => !s.belowKkm).length;
  const belowCount = academic.belowKkmSubjects.length;
  const kkmClamped = Math.max(0, Math.min(100, academic.kkm));

  return (
    <section
      ref={sectionRef}
      aria-label="Nilai Akademik Lengkap"
      className={`rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${
        isParentMode ? 'p-4 sm:p-5 space-y-4' : 'p-3.5 sm:p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <h4
            className={`${
              isParentMode ? 'text-sm sm:text-base' : 'text-xs uppercase tracking-wide'
            } font-semibold text-slate-800 dark:text-slate-100`}
          >
            {isParentMode ? 'Capaian Nilai Akademik' : 'Nilai Akademik Lengkap'}
          </h4>
        </div>

        {academic.hasData && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium">
              KKM {academic.kkm}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-medium">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              {passedCount} tuntas
            </span>
            {belowCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-medium">
                <AlertCircle className="w-3 h-3" aria-hidden="true" />
                {belowCount} perlu penguatan
              </span>
            )}
          </div>
        )}
      </div>

      {!academic.hasData ? (
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Belum ada nilai akademik yang tercatat pada semester ini.
        </p>
      ) : (
        <>
          {/* Quick visual bar chart with KKM reference line */}
          <div className="space-y-2 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Perbandingan rata-rata per mata pelajaran</span>
              <span className="tabular-nums">Garis putus: KKM {academic.kkm}</span>
            </div>
            <div className="space-y-2 pt-0.5">
              {academic.subjects.map((sub) => {
                const widthPct = Math.max(0, Math.min(100, sub.average));
                const barColor = sub.belowKkm
                  ? 'bg-amber-500'
                  : sub.average >= 85
                  ? 'bg-emerald-600'
                  : 'bg-sky-600';
                return (
                  <div
                    key={sub.subject}
                    className="grid grid-cols-[minmax(96px,150px)_1fr_56px] sm:grid-cols-[170px_1fr_72px] items-center gap-2.5 text-xs"
                  >
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200" title={sub.subject}>
                      {sub.subject}
                    </span>
                    <div
                      aria-hidden="true"
                      className="relative h-3 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-visible"
                    >
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${widthPct}%` }}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -bottom-0.5 w-px border-l border-dashed border-slate-600/70 dark:border-slate-300/60"
                        style={{ left: `${kkmClamped}%` }}
                      />
                    </div>
                    <span
                      className={`text-right font-semibold tabular-nums ${
                        sub.belowKkm
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {sub.average}
                      <span className="hidden sm:inline text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        {' '}
                        {sub.average >= 85 ? 'SB' : sub.belowKkm ? '!' : 'B'}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Full per-subject breakdown table (desktop) */}
          <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">Mata Pelajaran</th>
                  <th className="py-2 px-3 font-semibold">Rincian Penilaian</th>
                  <th className="py-2 px-3 font-semibold text-right">Rata-rata</th>
                  <th className="py-2 px-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {academic.subjects.map((sub) => (
                  <tr key={sub.subject} className="align-top">
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {sub.subject}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        {sub.assessments.map((a, idx) => (
                          <span
                            key={`${sub.subject}-${a.name}-${idx}`}
                            title={a.notes || undefined}
                            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] tabular-nums ${
                              a.score < academic.kkm
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200'
                                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="text-slate-500 dark:text-slate-400">{a.name}:</span>
                            <strong className="font-semibold">{a.score}</strong>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">{sub.average}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{sub.predicate}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          sub.belowKkm
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        }`}
                      >
                        {sub.belowKkm ? 'Perlu Penguatan' : 'Tuntas'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="sm:hidden space-y-2">
            {academic.subjects.map((sub) => (
              <div
                key={sub.subject}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {sub.subject}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{sub.predicate}</div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{sub.average}</span>
                    <div
                      className={`text-[10px] font-medium ${
                        sub.belowKkm
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {sub.belowKkm ? 'Perlu Penguatan' : 'Tuntas'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {sub.assessments.map((a, idx) => (
                    <span
                      key={`${sub.subject}-${a.name}-${idx}`}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] tabular-nums ${
                        a.score < academic.kkm
                          ? 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span className="text-slate-500 dark:text-slate-400">{a.name}:</span>
                      <strong>{a.score}</strong>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
};
