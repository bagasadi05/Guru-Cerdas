import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Printer,
  Search,
} from 'lucide-react';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { useToast } from '../../../../hooks/useToast';
import { createWhatsAppLink } from '../../../../utils/whatsappUtils';
import { fetchClassRapotanData } from '../../../../services/rapotanGuideService';
import {
  buildRapotanGuideCards,
  buildRapotanPrintHtml,
  buildRapotanWhatsAppText,
  type RapotanStudentCard,
} from '../utils/rapotanGuideBuilder';
import { RapotanStudentDetail } from './rapotan/RapotanStudentDetail';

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
  | 'below_kkm'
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
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [showPoints, setShowPoints] = useState(false);
  const [isParentMode, setIsParentMode] = useState(false);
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
      setPartialWarnings([]);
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
        setPartialWarnings(raw.partialLoadWarnings);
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
    let belowKkm = 0;
    let hasViolation = 0;
    let noViolation = 0;
    let picked = 0;
    for (const c of cards) {
      if (c.priority === 'khusus') khusus += 1;
      else if (c.priority === 'pembiasaan') pembiasaan += 1;
      else apresiasi += 1;
      if (c.academic.belowKkmSubjects.length > 0) belowKkm += 1;
      if (c.violationSummary.count > 0) hasViolation += 1;
      else noViolation += 1;
      if (localState.pickedUp[c.id]) picked += 1;
    }
    return { khusus, pembiasaan, apresiasi, belowKkm, hasViolation, noViolation, picked };
  }, [cards, localState.pickedUp]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (activeFilter === 'khusus' && c.priority !== 'khusus') return false;
      if (activeFilter === 'pembiasaan' && c.priority !== 'pembiasaan') return false;
      if (activeFilter === 'apresiasi' && c.priority !== 'apresiasi') return false;
      if (activeFilter === 'below_kkm' && c.academic.belowKkmSubjects.length === 0) return false;
      if (activeFilter === 'has_violation' && c.violationSummary.count === 0) return false;
      if (activeFilter === 'no_violation' && c.violationSummary.count > 0) return false;
      if (activeFilter === 'pending' && localState.pickedUp[c.id]) return false;
      if (q) {
        const hay = `${c.no} ${c.name} ${c.callName} ${c.nisn} ${c.parentName}`.toLowerCase();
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

  const handleSendWhatsApp = (card: RapotanStudentCard) => {
    if (!card.parentPhone.replace(/\D/g, '').length) {
      toast.error(`Nomor WhatsApp wali murid ${card.callName} belum diisi`);
      return;
    }
    const text = buildRapotanWhatsAppText(
      card,
      classNameTitle,
      semesterLabel,
      showPoints,
      localState.notes[card.id] || ''
    );
    const url = createWhatsAppLink(card.parentPhone, text);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      toast.error('Pop-up diblokir browser. Izinkan pop-up untuk membuka WhatsApp.');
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
    const win = window.open('', '_blank', 'width=960,height=740');
    if (!win) {
      toast.error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak pegangan rapotan.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      try {
        if (!win.closed) {
          win.print();
        }
      } catch {
        toast.error('Gagal membuka dialog cetak. Periksa izin pop-up browser Anda.');
      }
    }, 250);
  };

  const priorityDot = (p: RapotanStudentCard['priority']) => {
    if (p === 'khusus') return 'bg-rose-500';
    if (p === 'pembiasaan') return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  const primaryFilters: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: `Semua (${cards.length})` },
    { key: 'khusus', label: `Khusus (${counts.khusus})` },
    { key: 'below_kkm', label: `< KKM (${counts.belowKkm})` },
    { key: 'pending', label: `Belum (${cards.length - counts.picked})` },
  ];

  const extraFilters: Array<{ key: FilterKey; label: string }> = [
    { key: 'pembiasaan', label: `Pendampingan Pembiasaan (${counts.pembiasaan})` },
    { key: 'apresiasi', label: `Apresiasi & Teladan (${counts.apresiasi})` },
    { key: 'has_violation', label: `Ada Pelanggaran (${counts.hasViolation})` },
    { key: 'no_violation', label: `0 Pelanggaran (${counts.noViolation})` },
  ];

  const isExtraFilterActive = extraFilters.some((f) => f.key === activeFilter);

  const handlePrev = () => {
    if (activeIndex > 0) setSelectedId(filteredCards[activeIndex - 1].id);
  };

  const handleNext = () => {
    if (activeIndex >= 0 && activeIndex < filteredCards.length - 1) {
      setSelectedId(filteredCards[activeIndex + 1].id);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isParentMode
          ? `Laporan Perkembangan Siswa — ${classNameTitle}`
          : `Pegangan Rapotan Wali Kelas — ${classNameTitle}`
      }
      maxWidth="max-w-7xl"
    >
      <div className="space-y-4 pt-1">
        {/* Top Action Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="min-w-0">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {schoolName} • {semesterLabel} • {cards.length} siswa
            </div>
            {!isParentMode && (
              <div className="flex items-center gap-3 mt-1.5">
                <div className="w-36 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{
                      width: `${cards.length ? Math.round((counts.picked / cards.length) * 100) : 0}%`,
                    }}
                  />
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {counts.picked}/{cards.length} wali hadir
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={isParentMode ? 'primary' : 'outline'}
              size="sm"
              aria-pressed={isParentMode}
              onClick={() => setIsParentMode((v) => !v)}
              className={`text-xs gap-1.5 min-h-[36px] ${
                isParentMode ? 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-emerald-600 dark:hover:bg-emerald-700' : ''
              }`}
            >
              <Monitor size={14} aria-hidden="true" />
              <span>{isParentMode ? 'Keluar Mode Ortu' : 'Mode Layar Ortu'}</span>
            </Button>

            {!isParentMode && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={showPoints}
                  onClick={() => setShowPoints((v) => !v)}
                  className="text-xs gap-1.5 min-h-[36px]"
                >
                  {showPoints ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : (
                    <EyeOff size={14} aria-hidden="true" />
                  )}
                  <span>{showPoints ? 'Poin: Tampil' : 'Poin: Sembunyi'}</span>
                </Button>
                {activeCard && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handlePrint([activeCard])}
                    className="text-xs gap-1.5 min-h-[36px]"
                  >
                    <Printer size={14} aria-hidden="true" />
                    <span>Cetak Anak Ini</span>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={cards.length === 0}
                  onClick={() => handlePrint(cards)}
                  className="text-xs gap-1.5 min-h-[36px] bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>Cetak Semua ({cards.length})</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Partial data warning banner (teacher mode only) */}
        {!isParentMode && partialWarnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Sebagian data pelengkap belum dapat dimuat ({partialWarnings.join(', ')}). Data nilai akademik, absensi, BINTANG, dan pelanggaran tetap ditampilkan.
            </span>
          </div>
        )}

        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            <span className="text-xs">
              Menyusun data akademik &amp; sosial {classNameTitle}...
            </span>
          </div>
        ) : loadError ? (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
            {loadError}
          </div>
        ) : cards.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Belum ada siswa aktif pada kelas ini.
          </div>
        ) : isParentMode ? (
          activeCard ? (
            <RapotanStudentDetail
              key={activeCard.id}
              card={activeCard}
              classNameTitle={classNameTitle}
              semesterLabel={semesterLabel}
              isParentMode
              isPickedUp={Boolean(localState.pickedUp[activeCard.id])}
              showPoints={false}
              parentNote=""
              activeIndex={activeIndex}
              totalFiltered={filteredCards.length}
              onTogglePickedUp={() => handleTogglePickedUp(activeCard.id, activeCard.callName)}
              onCopySummary={() => void handleCopySummary(activeCard)}
              onSendWhatsApp={() => handleSendWhatsApp(activeCard)}
              onNoteChange={(val) => handleNoteChange(activeCard.id, val)}
              onPrev={handlePrev}
              onNext={handleNext}
            />
          ) : (
            <div className="py-10 text-center text-sm text-slate-500">
              Tidak ada siswa terpilih.
            </div>
          )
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
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa / NISN / wali..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {primaryFilters.map((btn) => (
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
                <select
                  aria-label="Filter tambahan siswa"
                  value={isExtraFilterActive ? activeFilter : ''}
                  onChange={(e) => {
                    const next = e.target.value as FilterKey | '';
                    setActiveFilter(next || 'all');
                  }}
                  className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                    isExtraFilterActive
                      ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 font-medium'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <option value="">Filter lain (opsional)...</option>
                  {extraFilters.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 max-h-[56vh] overflow-y-auto pr-1">
                {filteredCards.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Tidak ada siswa yang cocok dengan filter.
                  </p>
                ) : (
                  filteredCards.map((c) => {
                    const isSelected = activeCard?.id === c.id;
                    const isPicked = Boolean(localState.pickedUp[c.id]);
                    const isDraft = c.bintangLatest.month !== '-' && !c.bintangLatest.isPublished;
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
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-xs font-medium truncate ${
                                  isPicked
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {c.name}
                              </span>
                              {isDraft && (
                                <span className="text-[9px] font-semibold px-1 py-0 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 shrink-0">
                                  Draft
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                              {c.academic.hasData ? `Rata ${c.academic.overallAverage} · ` : ''}
                              {c.bintangLatest.adab}/{c.bintangLatest.kedisiplinan}/{c.bintangLatest.kerapian}
                              {' · '}
                              {c.attendance.pct}%
                              {' · '}
                              {c.violationSummary.count} cat.
                            </div>
                          </div>
                        </div>
                        {isPicked ? (
                          <Check size={14} className="text-emerald-600 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronRight size={14} className="text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Detail Pane */}
            <div
              className={`lg:col-span-8 space-y-3 ${mobileShowDetail ? 'block' : 'hidden lg:block'}`}
            >
              {mobileShowDetail && (
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Kembali ke daftar siswa
                </button>
              )}

              {activeCard && (
                <RapotanStudentDetail
                  key={activeCard.id}
                  card={activeCard}
                  classNameTitle={classNameTitle}
                  semesterLabel={semesterLabel}
                  isParentMode={false}
                  isPickedUp={Boolean(localState.pickedUp[activeCard.id])}
                  showPoints={showPoints}
                  parentNote={localState.notes[activeCard.id] || ''}
                  activeIndex={activeIndex}
                  totalFiltered={filteredCards.length}
                  onTogglePickedUp={() => handleTogglePickedUp(activeCard.id, activeCard.callName)}
                  onCopySummary={() => void handleCopySummary(activeCard)}
                  onSendWhatsApp={() => handleSendWhatsApp(activeCard)}
                  onNoteChange={(val) => handleNoteChange(activeCard.id, val)}
                  onPrev={handlePrev}
                  onNext={handleNext}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default BintangRapotanGuideModal;
