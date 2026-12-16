import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Printer,
  Search,
} from 'lucide-react';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { useToast } from '../../../../hooks/useToast';
import { fetchClassRapotanData } from '../../../../services/rapotanGuideService';
import {
  buildRapotanGuideCards,
  buildRapotanPrintHtml,
  buildRapotanWhatsAppText,
  formatIndonesianShortDate,
  type RapotanStudentCard,
} from '../utils/rapotanGuideBuilder';

interface BintangRapotanGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string;
  classNameTitle: string;
  schoolName: string;
  teacherName: string;
  semesterId?: string | null;
  semesterLabel: string;
  semesterStartDate?: string | null;
  semesterEndDate?: string | null;
}

type FilterKey =
  | 'all'
  | 'khusus'
  | 'pembiasaan'
  | 'apresiasi'
  | 'has_violation'
  | 'no_violation'
  | 'pending';

interface LocalGuideState {
  pickedUp: Record<string, boolean>;
  notes: Record<string, string>;
}

function getStorageKey(classId: string, semesterId?: string | null): string {
  return `rapotan_guide_v1:${classId}:${semesterId || 'active'}`;
}

function loadLocalGuideState(key: string): LocalGuideState {
  if (typeof window === 'undefined') return { pickedUp: {}, notes: {} };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { pickedUp: {}, notes: {} };
    const parsed = JSON.parse(raw) as Partial<LocalGuideState> | null;
    return {
      pickedUp: parsed?.pickedUp || {},
      notes: parsed?.notes || {},
    };
  } catch {
    return { pickedUp: {}, notes: {} };
  }
}

export const BintangRapotanGuideModal: React.FC<BintangRapotanGuideModalProps> = ({
  isOpen,
  onClose,
  classId,
  classNameTitle,
  schoolName,
  teacherName,
  semesterId,
  semesterLabel,
  semesterStartDate,
  semesterEndDate,
}) => {
  const toast = useToast();
  const storageKey = getStorageKey(classId, semesterId);

  const [cards, setCards] = useState<RapotanStudentCard[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [showPoints, setShowPoints] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [localState, setLocalState] = useState<LocalGuideState>(() =>
    loadLocalGuideState(storageKey)
  );

  useEffect(() => {
    if (!isOpen || !classId) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      setLocalState(loadLocalGuideState(storageKey));
      try {
        const raw = await fetchClassRapotanData({
          classId,
          semesterId,
          startDate: semesterStartDate,
          endDate: semesterEndDate,
        });
        if (cancelled) return;
        const built = buildRapotanGuideCards(raw);
        setCards(built);
        setSelectedId((prev) => (prev && built.some((c) => c.id === prev) ? prev : built[0]?.id || null));
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Gagal memuat data pegangan rapotan.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, classId, semesterId, semesterStartDate, semesterEndDate, storageKey]);

  const persistLocalState = (next: LocalGuideState) => {
    setLocalState(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const counts = useMemo(() => {
    let khusus = 0;
    let pembiasaan = 0;
    let apresiasi = 0;
    let hasViolation = 0;
    let noViolation = 0;
    let picked = 0;
    for (const c of cards) {
      if (c.priority === 'khusus') khusus += 1;
      else if (c.priority === 'pembiasaan') pembiasaan += 1;
      else apresiasi += 1;
      if (c.violationSummary.count > 0) hasViolation += 1;
      else noViolation += 1;
      if (localState.pickedUp[c.id]) picked += 1;
    }
    return { khusus, pembiasaan, apresiasi, hasViolation, noViolation, picked };
  }, [cards, localState.pickedUp]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (activeFilter === 'khusus' && c.priority !== 'khusus') return false;
      if (activeFilter === 'pembiasaan' && c.priority !== 'pembiasaan') return false;
      if (activeFilter === 'apresiasi' && c.priority !== 'apresiasi') return false;
      if (activeFilter === 'has_violation' && c.violationSummary.count === 0) return false;
      if (activeFilter === 'no_violation' && c.violationSummary.count > 0) return false;
      if (activeFilter === 'pending' && localState.pickedUp[c.id]) return false;
      if (q) {
        const hay = `${c.no} ${c.name} ${c.callName} ${c.nisn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cards, activeFilter, searchQuery, localState.pickedUp]);

  const activeCard = useMemo(
    () => filteredCards.find((c) => c.id === selectedId) || filteredCards[0] || null,
    [filteredCards, selectedId]
  );

  const activeIndex = activeCard ? filteredCards.findIndex((c) => c.id === activeCard.id) : -1;

  const handleTogglePickedUp = (studentId: string, callName: string) => {
    const nextVal = !localState.pickedUp[studentId];
    persistLocalState({
      ...localState,
      pickedUp: { ...localState.pickedUp, [studentId]: nextVal },
    });
    toast.success(
      nextVal
        ? `${callName} ditandai sudah diambil walinya`
        : `Status ${callName} dikembalikan ke belum diambil`
    );
  };

  const handleNoteChange = (studentId: string, value: string) => {
    persistLocalState({
      ...localState,
      notes: { ...localState.notes, [studentId]: value },
    });
  };

  const handleCopySummary = async (card: RapotanStudentCard) => {
    const text = buildRapotanWhatsAppText(
      card,
      classNameTitle,
      semesterLabel,
      showPoints,
      localState.notes[card.id] || ''
    );
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Ringkasan ${card.callName} berhasil disalin`);
    } catch {
      toast.error('Gagal menyalin ringkasan ke clipboard');
    }
  };

  const handlePrint = (targetCards: RapotanStudentCard[]) => {
    if (targetCards.length === 0) return;
    const html = buildRapotanPrintHtml(
      targetCards,
      {
        schoolName,
        className: classNameTitle,
        semesterLabel,
        teacherName,
      },
      showPoints,
      localState.notes
    );
    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) {
      toast.error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak pegangan rapotan.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  const priorityDot = (p: RapotanStudentCard['priority']) => {
    if (p === 'khusus') return 'bg-rose-500';
    if (p === 'pembiasaan') return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  const priorityPill = (p: RapotanStudentCard['priority']) => {
    if (p === 'khusus') return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
    if (p === 'pembiasaan') return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  };

  const filterButtons: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: `Semua (${cards.length})` },
    { key: 'khusus', label: `Obrolan Khusus (${counts.khusus})` },
    { key: 'pembiasaan', label: `Pembiasaan (${counts.pembiasaan})` },
    { key: 'apresiasi', label: `Apresiasi (${counts.apresiasi})` },
    { key: 'has_violation', label: `Ada Pelanggaran (${counts.hasViolation})` },
    { key: 'no_violation', label: `0 Pelanggaran (${counts.noViolation})` },
    { key: 'pending', label: `Belum Diambil (${cards.length - counts.picked})` },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Pegangan Rapotan Wali Kelas — ${classNameTitle}`}
      maxWidth="max-w-6xl"
    >
      <div className="space-y-4 pt-2">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {schoolName} • {semesterLabel} • {cards.length} siswa
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              <div className="w-36 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${cards.length ? Math.round((counts.picked / cards.length) * 100) : 0}%` }}
                />
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {counts.picked}/{cards.length} wali hadir
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowPoints((v) => !v)}
              className="text-xs gap-1.5"
            >
              {showPoints ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{showPoints ? 'Poin: Tampil' : 'Poin: Sembunyi'}</span>
            </Button>
            {activeCard && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handlePrint([activeCard])}
                className="text-xs gap-1.5"
              >
                <Printer size={14} />
                <span>Cetak Anak Ini</span>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={cards.length === 0}
              onClick={() => handlePrint(cards)}
              className="text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Printer size={14} />
              <span>Cetak Semua ({cards.length})</span>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            <span className="text-xs">Menyusun pegangan rapotan {classNameTitle}...</span>
          </div>
        ) : loadError ? (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
            {loadError}
          </div>
        ) : cards.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Belum ada siswa aktif pada kelas ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Roster Sidebar */}
            <div
              className={`lg:col-span-4 space-y-2.5 ${mobileShowDetail ? 'hidden lg:block' : 'block'}`}
            >
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa / NISN..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {filterButtons.map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setActiveFilter(btn.key)}
                    className={`px-2 py-1 text-[11px] rounded-lg border transition-colors cursor-pointer ${
                      activeFilter === btn.key
                        ? 'bg-emerald-600 text-white border-emerald-600 font-medium'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 max-h-[55vh] overflow-y-auto pr-1">
                {filteredCards.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Tidak ada siswa yang cocok dengan filter.
                  </p>
                ) : (
                  filteredCards.map((c) => {
                    const isSelected = activeCard?.id === c.id;
                    const isPicked = Boolean(localState.pickedUp[c.id]);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(c.id);
                          setMobileShowDetail(true);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                            : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 w-5 shrink-0">
                            {String(c.no).padStart(2, '0')}
                          </span>
                          <span className={`w-2 h-2 rounded-full shrink-0 ${priorityDot(c.priority)}`} />
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-medium truncate ${
                                isPicked ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {c.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {c.bintangLatest.adab}/{c.bintangLatest.kedisiplinan}/{c.bintangLatest.kerapian} • Hadir {c.attendance.pct}% • {c.violationSummary.count} cat.
                            </div>
                          </div>
                        </div>
                        {isPicked ? (
                          <Check size={14} className="text-emerald-600 shrink-0" />
                        ) : (
                          <ChevronRight size={14} className="text-slate-400 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Detail Pane */}
            <div
              className={`lg:col-span-8 space-y-4 ${mobileShowDetail ? 'block' : 'hidden lg:block'}`}
            >
              {mobileShowDetail && (
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  <ChevronLeft size={14} /> Kembali ke daftar siswa
                </button>
              )}

              {activeCard && (
                <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-4 max-h-[65vh] overflow-y-auto">
                  {/* Student Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          No. {String(activeCard.no).padStart(2, '0')}
                        </span>
                        <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${priorityPill(activeCard.priority)}`}>
                          {activeCard.priorityLabel}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-1.5">
                        {activeCard.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Panggilan: <strong>{activeCard.callName}</strong> • {activeCard.gender}
                        {activeCard.nisn ? ` • NISN ${activeCard.nisn}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={localState.pickedUp[activeCard.id] ? 'primary' : 'outline'}
                        onClick={() => handleTogglePickedUp(activeCard.id, activeCard.callName)}
                        className="text-xs gap-1.5"
                      >
                        <Check size={14} />
                        <span>
                          {localState.pickedUp[activeCard.id] ? 'Sudah Diambil' : 'Tandai Diambil'}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopySummary(activeCard)}
                        className="text-xs gap-1.5"
                      >
                        <Copy size={14} />
                        <span>Salin WA</span>
                      </Button>
                    </div>
                  </div>

                  {/* Spoken Script */}
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300 mb-1">
                      <BookOpen size={13} />
                      <span>Poin Bicara Siap Ucap (Apa Adanya &amp; Sopan)</span>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                      “{activeCard.skripBicara}”
                    </p>
                  </div>

                  {/* Attendance + BINTANG */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                        <span>Kehadiran Semester</span>
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                          {activeCard.attendance.pct}%
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-center text-xs tabular-nums">
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold text-emerald-600">{activeCard.attendance.hadir}</div>
                          <div className="text-[10px] text-slate-500">Hadir</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold text-amber-600">{activeCard.attendance.sakit}</div>
                          <div className="text-[10px] text-slate-500">Sakit</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold text-blue-600">{activeCard.attendance.izin}</div>
                          <div className="text-[10px] text-slate-500">Izin</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold text-rose-600">{activeCard.attendance.alpha}</div>
                          <div className="text-[10px] text-slate-500">Alpa</div>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                        <span>Rapor BINTANG Terakhir</span>
                        <span className="text-[11px] font-normal text-slate-500">
                          {activeCard.bintangLatest.month}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold">{activeCard.bintangLatest.adab}</div>
                          <div className="text-[10px] text-slate-500">Adab</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold">{activeCard.bintangLatest.kedisiplinan}</div>
                          <div className="text-[10px] text-slate-500">Disiplin</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
                          <div className="font-bold">{activeCard.bintangLatest.kerapian}</div>
                          <div className="text-[10px] text-slate-500">Kerapian</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Violations Chronological Section */}
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                        Rekam Pelanggaran Semester Ini
                      </h4>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium tabular-nums">
                          {activeCard.violationSummary.count} kejadian
                        </span>
                        {showPoints && activeCard.violationSummary.count > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                            {activeCard.violationSummary.totalPoints} poin
                          </span>
                        )}
                      </div>
                    </div>

                    {activeCard.violations.length === 0 ? (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        0 catatan pelanggaran sepanjang semester ini.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {activeCard.violationSummary.byType.map((t) => (
                            <span
                              key={t.label}
                              className="text-[11px] px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
                            >
                              {t.label} <strong>({t.count}×)</strong>
                            </span>
                          ))}
                        </div>
                        <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                          {activeCard.violations.map((v, i) => (
                            <div key={`${v.date}-${i}`} className="p-2 flex items-start justify-between gap-3">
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
                              </div>
                              {showPoints && (
                                <span className="text-[11px] font-mono text-rose-600 dark:text-rose-400 shrink-0">
                                  {v.points} poin
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Three Coaching Sections */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-800">
                      <h4 className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                        Apresiasi &amp; Kelebihan
                      </h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                        {activeCard.apresiasi.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-800">
                      <h4 className="font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
                        Evaluasi &amp; Saran Rumah
                      </h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                        {activeCard.fokusEvaluasi.map((item, idx) => (
                          <li key={`f-${idx}`}>{item}</li>
                        ))}
                        {activeCard.saranRumah.map((item, idx) => (
                          <li key={`s-${idx}`} className="text-slate-600 dark:text-slate-400">
                            <em>Saran:</em> {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Parent Discussion Notes */}
                  <div className="space-y-1">
                    <label
                      htmlFor="rapotan-parent-note"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Catatan Masukan Wali Murid (Tersimpan Otomatis)
                    </label>
                    <textarea
                      id="rapotan-parent-note"
                      rows={2}
                      value={localState.notes[activeCard.id] || ''}
                      onChange={(e) => handleNoteChange(activeCard.id, e.target.value)}
                      placeholder="Catat pesan atau kesepakatan dengan orang tua saat pengambilan rapor..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Prev / Next Footer */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={activeIndex <= 0}
                      onClick={() => {
                        if (activeIndex > 0) setSelectedId(filteredCards[activeIndex - 1].id);
                      }}
                      className="text-xs gap-1"
                    >
                      <ChevronLeft size={14} /> Sebelumnya
                    </Button>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {activeIndex + 1} / {filteredCards.length}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={activeIndex < 0 || activeIndex >= filteredCards.length - 1}
                      onClick={() => {
                        if (activeIndex >= 0 && activeIndex < filteredCards.length - 1) {
                          setSelectedId(filteredCards[activeIndex + 1].id);
                        }
                      }}
                      className="text-xs gap-1"
                    >
                      Berikutnya <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default BintangRapotanGuideModal;
