import React, { useMemo, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SubmitHandler, useForm, useWatch } from 'react-hook-form';
import { violationRules, ViolationFormValues } from '../schemas';
import { validationResolver } from '../../../../utils/formValidation';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import { Textarea } from '../../../ui/Textarea';
import { ViolationRow } from '../types';
import { violationList, ViolationItem, type BintangAspect } from '../../../../services/violations.data';
import { SEVERITY_LEVELS, SeverityLevel } from '../violationMeta';
import { AlertTriangle, Camera, Upload, Search, ChevronDown, Check, X } from 'lucide-react';
import { schoolDate } from '../../../../utils/reminderDates';
import { useToast } from '../../../../hooks/useToast';
import { validateFile, SIZE_LIMITS } from '../../../../utils/fileValidation';

const ALLOWED_VIOLATION_EVIDENCE_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
] as const;

const MAX_VIOLATION_EVIDENCE_SIZE = SIZE_LIMITS.image; // 5MB

interface ViolationFormProps {
    defaultValues: ViolationRow | null;
    onSubmit: (data: ViolationFormValues & { evidence_file?: File; remove_evidence?: boolean }) => void;
    onClose: () => void;
    isPending: boolean;
    conflictFields?: string[];
}

const ASPECT_FILTERS: Array<{ value: 'SEMUA' | BintangAspect; label: string }> = [
    { value: 'SEMUA', label: 'Semua Aspek' },
    { value: 'ADAB', label: 'Adab' },
    { value: 'KEDISIPLINAN', label: 'Kedisiplinan' },
    { value: 'KERAPIAN', label: 'Kerapian' },
];

export const ViolationForm: React.FC<ViolationFormProps> = ({ defaultValues, onSubmit, onClose, isPending, conflictFields = [] }) => {
    const toast = useToast();
    const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
    const [evidencePreview, setEvidencePreview] = useState<string | null>(defaultValues?.evidence_url || null);
    const [evidenceError, setEvidenceError] = useState<string | null>(null);
    const [removeEvidence, setRemoveEvidence] = useState(false);
    const evidenceInputRef = useRef<HTMLInputElement>(null);
    const defaultSeverity = defaultValues?.severity;
    const normalizedSeverity =
        defaultSeverity === 'ringan' || defaultSeverity === 'sedang' || defaultSeverity === 'berat'
            ? defaultSeverity
            : null;

    const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<ViolationFormValues>({
        resolver: validationResolver<ViolationFormValues>(violationRules),
        defaultValues: {
            date: defaultValues?.date || schoolDate(),
            description: defaultValues?.description || '',
            severity: normalizedSeverity,
            context_notes: defaultValues?.context_notes || '',
        }
    });

    const selectedDescription = useWatch({ control, name: 'description' });
    const selectedSeverity = useWatch({ control, name: 'severity' });

    // ─── Custom Searchable Picker State (Inline popover on desktop, full sheet on <640px) ──
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [isMobilePicker, setIsMobilePicker] = useState(() =>
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(max-width: 639px)').matches
            : false,
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [activeCategoryTab, setActiveCategoryTab] = useState<'Semua' | 'Ringan' | 'Sedang' | 'Berat'>('Semua');
    const [activeAspectFilter, setActiveAspectFilter] = useState<'SEMUA' | BintangAspect>('SEMUA');
    const dropdownRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const mq = window.matchMedia('(max-width: 639px)');
        const onChange = (e: MediaQueryListEvent) => setIsMobilePicker(e.matches);
        if (mq.addEventListener) {
            mq.addEventListener('change', onChange);
            return () => mq.removeEventListener('change', onChange);
        }
        mq.addListener(onChange);
        return () => mq.removeListener(onChange);
    }, []);

    // Sync active category tab if user clicks severity radio
    const handleSeverityChange = (level: SeverityLevel) => {
        setValue('severity', level);
        if (level === 'ringan') setActiveCategoryTab('Ringan');
        else if (level === 'sedang') setActiveCategoryTab('Sedang');
        else if (level === 'berat') setActiveCategoryTab('Berat');
    };

    // Close on click outside (desktop popover) or Escape key
    useEffect(() => {
        if (!isDropdownOpen) return;

        const handleClickOutside = (e: MouseEvent) => {
            if (!isMobilePicker && dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setIsDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown, true);
        const focusTimer = setTimeout(() => searchInputRef.current?.focus(), 60);

        return () => {
            clearTimeout(focusTimer);
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [isDropdownOpen, isMobilePicker]);

    // Filtered violations based on tab, BINTANG aspect & search query
    const filteredViolations = useMemo(() => {
        let list = violationList;
        if (activeCategoryTab !== 'Semua') {
            list = list.filter(v => v.category === activeCategoryTab);
        }
        if (activeAspectFilter !== 'SEMUA') {
            list = list.filter(v => v.bintangAspect === activeAspectFilter);
        }
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            list = list.filter(v =>
                v.description.toLowerCase().includes(q) ||
                v.bintangAspect.toLowerCase().includes(q) ||
                v.category.toLowerCase().includes(q) ||
                v.code.includes(q)
            );
        }
        return list;
    }, [activeCategoryTab, activeAspectFilter, searchQuery]);

    // Category count metrics (aware of active aspect filter)
    const categoryCounts = useMemo(() => {
        const base = activeAspectFilter === 'SEMUA'
            ? violationList
            : violationList.filter(v => v.bintangAspect === activeAspectFilter);
        return {
            Semua: base.length,
            Ringan: base.filter(v => v.category === 'Ringan').length,
            Sedang: base.filter(v => v.category === 'Sedang').length,
            Berat: base.filter(v => v.category === 'Berat').length,
        };
    }, [activeAspectFilter]);

    // Currently selected violation object
    const currentViolation = useMemo(() => {
        return violationList.find(v => v.description === selectedDescription) || null;
    }, [selectedDescription]);

    const handleSelectViolation = (violation: ViolationItem) => {
        setValue('description', violation.description, { shouldValidate: true });
        setValue('severity', violation.category.toLowerCase() as SeverityLevel);
        setIsDropdownOpen(false);
        setSearchQuery('');
    };

    // Auto-detect severity based on selected violation
    const detectedSeverity = useMemo(() => {
        if (!selectedDescription) return null;
        const violation = violationList.find(v => v.description === selectedDescription);
        if (!violation) return null;
        return violation.category.toLowerCase() as SeverityLevel;
    }, [selectedDescription]);

    // Update severity when violation is selected
    useEffect(() => {
        if (detectedSeverity && !defaultValues?.severity) {
            setValue('severity', detectedSeverity);
        }
    }, [detectedSeverity, setValue, defaultValues?.severity]);

    // Get violation points
    const selectedPoints = useMemo(() => {
        if (!selectedDescription) return null;
        const violation = violationList.find(v => v.description === selectedDescription);
        return violation?.points || null;
    }, [selectedDescription]);

    const handleEvidenceChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (evidenceInputRef.current) {
            evidenceInputRef.current.value = '';
        }
        if (!file) return;

        const validation = await validateFile(file, {
            allowedTypes: ALLOWED_VIOLATION_EVIDENCE_TYPES,
            maxSize: MAX_VIOLATION_EVIDENCE_SIZE,
            checkSignature: true,
        });

        if (!validation.valid) {
            const message = validation.errors[0] || 'File bukti tidak valid. Gunakan gambar (JPG, PNG, WebP) atau PDF maksimal 5MB.';
            setEvidenceError(message);
            toast.error(message);
            return;
        }

        setEvidenceError(null);
        if (evidencePreview && !defaultValues?.evidence_url) {
            URL.revokeObjectURL(evidencePreview);
        }
        setEvidenceFile(file);
        setRemoveEvidence(false);
        if (file.type.startsWith('image/')) {
            setEvidencePreview(URL.createObjectURL(file));
        } else {
            setEvidencePreview(null);
        }
    };

    const clearEvidenceState = () => {
        setEvidenceFile(null);
        setEvidenceError(null);
        if (evidencePreview && !defaultValues?.evidence_url) {
            URL.revokeObjectURL(evidencePreview);
        }
        setEvidencePreview(null);
        if (defaultValues?.evidence_url) {
            setRemoveEvidence(true);
        }
    };

    const handleRemoveEvidence = () => {
        clearEvidenceState();
        if (evidenceInputRef.current) {
            evidenceInputRef.current.value = '';
        }
    };

    const handleFormSubmit: SubmitHandler<ViolationFormValues> = async (data) => {
        if (evidenceFile) {
            const validation = await validateFile(evidenceFile, {
                allowedTypes: ALLOWED_VIOLATION_EVIDENCE_TYPES,
                maxSize: MAX_VIOLATION_EVIDENCE_SIZE,
                checkSignature: true,
            });
            if (!validation.valid) {
                const message = validation.errors[0] || 'File bukti tidak valid. Gunakan gambar (JPG, PNG, WebP) atau PDF maksimal 5MB.';
                clearEvidenceState();
                setEvidenceError(message);
                toast.error(message);
                return;
            }
        }

        onSubmit({
            ...data,
            evidence_file: evidenceFile || undefined,
            remove_evidence: removeEvidence || undefined,
        });
    };

    const renderPickerFilters = () => (
        <>
            {/* Search Box */}
            <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari pelanggaran (cth: seragam, sepatu, kuku, hp, berantem)..."
                    className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-10 py-2 text-base sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                {searchQuery && (
                    <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Hapus pencarian"
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                        <X className="w-4 h-4" />
                    </button>
                )}
            </div>

            {/* Category Filter Tabs */}
            <div className="flex gap-1 mb-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl overflow-x-auto custom-scrollbar">
                {(['Semua', 'Ringan', 'Sedang', 'Berat'] as const).map(cat => (
                    <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategoryTab(cat)}
                        className={`min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                            activeCategoryTab === cat
                                ? 'bg-white dark:bg-slate-700 text-brand-600 dark:text-brand-300 shadow-sm'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                    >
                        {cat === 'Ringan' && '⚠️ '}
                        {cat === 'Sedang' && '🔶 '}
                        {cat === 'Berat' && '🔴 '}
                        {cat} ({categoryCounts[cat]})
                    </button>
                ))}
            </div>

            {/* BINTANG Aspect Filter Chips */}
            <div className="flex items-center gap-1.5 mb-2 overflow-x-auto custom-scrollbar pb-0.5">
                {ASPECT_FILTERS.map(opt => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => setActiveAspectFilter(opt.value)}
                        className={`min-h-[34px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs sm:text-[11px] font-semibold rounded-full transition-colors whitespace-nowrap ${
                            activeAspectFilter === opt.value
                                ? 'bg-brand-600 text-white shadow-sm'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>
        </>
    );

    const renderPickerList = () => (
        filteredViolations.length === 0 ? (
            <div className="py-10 text-center text-slate-500 text-sm">
                {searchQuery.trim()
                    ? `Tidak ada pelanggaran yang sesuai dengan pencarian "${searchQuery}"`
                    : 'Tidak ada pelanggaran pada kombinasi kategori & aspek ini.'}
            </div>
        ) : (
            filteredViolations.map(v => {
                const isSelected = selectedDescription === v.description;
                return (
                    <button
                        key={v.code}
                        type="button"
                        onClick={() => handleSelectViolation(v)}
                        className={`w-full min-h-[52px] sm:min-h-0 text-left px-3 py-2.5 sm:py-2 rounded-xl text-sm transition-colors flex items-center justify-between gap-2.5 ${
                            isSelected
                                ? 'bg-rose-50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800/50'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                    >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                                isSelected
                                    ? 'bg-rose-500 text-white'
                                    : 'border border-slate-300 dark:border-slate-600'
                            }`}>
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <div className="min-w-0">
                                <p className="font-medium text-sm leading-snug line-clamp-2 sm:line-clamp-1">
                                    {v.description}
                                </p>
                                <span className="text-[11px] sm:text-[10px] text-slate-400 dark:text-slate-500">
                                    {v.bintangAspect} • Kode {v.code}
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                v.category === 'Ringan'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                    : v.category === 'Sedang'
                                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                            }`}>
                                +{v.points} poin
                            </span>
                        </div>
                    </button>
                );
            })
        )
    );

    return (
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
            {/* Severity Selection */}
            <div>
                <label className="block text-sm font-medium mb-2">Tingkat Pelanggaran</label>
                <div className="grid grid-cols-3 gap-2">
                    {(Object.entries(SEVERITY_LEVELS) as [SeverityLevel, typeof SEVERITY_LEVELS[SeverityLevel]][]).map(([key, level]) => (
                        <label
                            key={key}
                            onClick={() => handleSeverityChange(key)}
                            className={`flex items-center justify-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-all ${selectedSeverity === key
                                    ? `${level.borderClass} ${level.bgClass}`
                                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                }`}
                        >
                            <input
                                type="radio"
                                value={key}
                                {...register('severity')}
                                className="sr-only"
                            />
                            <span className="text-xl">{level.icon}</span>
                            <div className="text-left">
                                <p className={`font-medium text-sm ${selectedSeverity === key ? level.textClass : 'text-slate-700 dark:text-slate-300'}`}>
                                    {level.label}
                                </p>
                                <p className="text-xs text-slate-400">{level.points} poin</p>
                            </div>
                        </label>
                    ))}
                </div>
            </div>

            {/* Date */}
            <div className={conflictFields.includes('date') ? 'p-3 rounded-lg border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20' : ''}>
                <label htmlFor="violation-date" className="block text-sm font-medium mb-1">
                    Tanggal Kejadian
                    {conflictFields.includes('date') && (
                        <span className="ml-2 text-xs text-amber-600 dark:text-amber-400 font-medium">
                            ⚠️ Sudah tercatat di tanggal ini
                        </span>
                    )}
                </label>
                <Input id="violation-date" aria-label="Tanggal Kejadian" type="date" {...register('date')} error={errors.date?.message} className={conflictFields.includes('date') ? 'border-amber-300 dark:border-amber-600' : ''} />
            </div>

            {/* Violation Type Selection (Inline Popover on desktop, Full 100dvh Sheet on mobile) */}
            <div className={conflictFields.includes('description') ? 'p-3 rounded-lg border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20' : ''}>
                <label className="block text-sm font-medium mb-1">
                    Jenis Pelanggaran <span className="text-rose-500">*</span>
                    {conflictFields.includes('description') && (
                        <span className="ml-2 text-xs text-amber-600 dark:text-amber-400 font-medium">
                            ⚠️ Jenis pelanggaran ini sudah tercatat
                        </span>
                    )}
                </label>

                {/* Hidden input for react-hook-form registration */}
                <input type="hidden" {...register('description')} />

                <div className="relative" ref={dropdownRef}>
                    <button
                        type="button"
                        onClick={() => setIsDropdownOpen(prev => !prev)}
                        className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all bg-slate-50 dark:bg-slate-800/60 ${
                            errors.description
                                ? 'border-rose-500 ring-1 ring-rose-500'
                                : isDropdownOpen
                                ? 'border-brand-500 ring-2 ring-brand-500/20 bg-white dark:bg-slate-800'
                                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                    >
                        {currentViolation ? (
                            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                                <span className="text-sm font-medium text-slate-800 dark:text-slate-100 line-clamp-1">
                                    {currentViolation.description}
                                </span>
                                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                                    currentViolation.category === 'Ringan'
                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                        : currentViolation.category === 'Sedang'
                                        ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300'
                                        : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                                }`}>
                                    +{currentViolation.points} poin
                                </span>
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                    {currentViolation.bintangAspect}
                                </span>
                            </div>
                        ) : (
                            <span className="text-sm text-slate-400 dark:text-slate-500 flex items-center gap-2">
                                <Search className="w-4 h-4 text-slate-400" />
                                Cari atau pilih jenis pelanggaran ({violationList.length} butir)...
                            </span>
                        )}
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Desktop Inline Popover Panel */}
                    {isDropdownOpen && !isMobilePicker && (
                        <div className="absolute z-50 mt-1.5 left-0 right-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden p-2.5">
                            {renderPickerFilters()}
                            <div className="max-h-60 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                                {renderPickerList()}
                            </div>
                        </div>
                    )}

                    {/* Mobile Full-Height Sheet Picker (survives virtual keyboard on <640px) */}
                    {isDropdownOpen && isMobilePicker && typeof document !== 'undefined' && createPortal(
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-label="Pilih Jenis Pelanggaran"
                            className="fixed inset-0 z-[10005] flex flex-col bg-white dark:bg-slate-900 h-[100dvh]"
                        >
                            {/* Sticky Header */}
                            <div
                                className="shrink-0 px-4 pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                                style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)' }}
                            >
                                <div>
                                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                                        Pilih Jenis Pelanggaran
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Menampilkan {filteredViolations.length} dari {violationList.length} butir
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsDropdownOpen(false)}
                                    aria-label="Tutup daftar pelanggaran"
                                    className="h-11 w-11 min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 active:scale-95 transition-all"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Sticky Search & Filters */}
                            <div className="shrink-0 px-4 pt-3 pb-1 border-b border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900">
                                {renderPickerFilters()}
                            </div>

                            {/* Full Remaining Height Scrollable List */}
                            <div
                                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-2 space-y-1.5"
                                style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}
                            >
                                {renderPickerList()}
                            </div>
                        </div>,
                        document.body
                    )}
                </div>

                {errors.description && (
                    <p className="text-xs text-rose-500 mt-1">{errors.description.message}</p>
                )}

                {/* Points & Aspect Preview */}
                {selectedPoints && (
                    <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/40 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                        <span className="text-xs text-rose-700 dark:text-rose-300">
                            Pelanggaran ini akan menambah <strong>{selectedPoints} poin</strong> ke aspek <strong>{currentViolation?.bintangAspect || 'terkait'}</strong>.
                        </span>
                    </div>
                )}
            </div>

            {/* Evidence Upload */}
            <div>
                <label className="block text-sm font-medium mb-1">Bukti Foto (Opsional)</label>
                {!evidencePreview && !evidenceFile ? (
                    <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg cursor-pointer hover:border-brand-500 dark:hover:border-brand-500 transition-colors">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                            <Upload className="w-8 h-8 mb-2 text-gray-400" />
                            <p className="text-sm text-gray-500 dark:text-gray-400">Klik untuk upload bukti foto atau dokumen</p>
                            <p className="text-xs text-gray-400">JPG, PNG, WebP, atau PDF (maks. 5MB)</p>
                        </div>
                        <input
                            ref={evidenceInputRef}
                            type="file"
                            className="hidden"
                            accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                            onChange={handleEvidenceChange}
                        />
                    </label>
                ) : (
                    <div className="relative">
                        {evidencePreview && (
                            <img
                                src={evidencePreview}
                                alt="Evidence preview"
                                className="w-full h-32 object-cover rounded-lg"
                            />
                        )}
                        {evidenceFile && !evidencePreview && (
                            <div className="flex items-center gap-2 p-3 bg-gray-100 dark:bg-gray-800 rounded-lg">
                                <Camera className="w-5 h-5 text-gray-500" />
                                <span className="text-sm text-gray-600 dark:text-gray-400">{evidenceFile.name}</span>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={handleRemoveEvidence}
                            aria-label="Hapus bukti foto"
                            className="absolute top-2 right-2 h-11 w-11 sm:h-8 sm:w-8 flex items-center justify-center bg-red-500 text-white rounded-full hover:bg-red-600 shadow-md"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                )}
                {evidenceError && (
                    <p className="text-xs text-rose-500 mt-1" role="alert">{evidenceError}</p>
                )}
            </div>

            {/* Keterangan / Konteks */}
            <div>
                <label className="block text-sm font-medium mb-1">Keterangan (Opsional)</label>
                <Textarea
                    {...register('context_notes')}
                    placeholder="Keterangan atau konteks tambahan terkait pelanggaran ini..."
                    rows={3}
                />
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="ghost" onClick={onClose}>Batal</Button>
                <Button type="submit" disabled={isPending} className="bg-red-600 hover:bg-red-700">
                    {isPending ? 'Menyimpan...' : 'Simpan Pelanggaran'}
                </Button>
            </div>
        </form>
    );
};