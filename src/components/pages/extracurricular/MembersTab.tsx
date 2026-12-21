import React, { useEffect, useMemo, useState } from 'react';
import {
    Search,
    Users,
    Plus,
    UserPlus,
    UserMinus,
    CheckSquare,
    Square,
    Pencil,
    X,
    CheckCircle2,
    AlertTriangle,
} from 'lucide-react';
import { EnrollmentView, ParticipantOption } from './types';
import { compareEnrollmentsByClassAndName, compareClassNames } from './extracurricularUtils';

interface MembersTabProps {
    extracurricularId: string;
    enrollments: EnrollmentView[];
    participants: ParticipantOption[];
    enrolledParticipantIds: Set<string>;
    classes: Array<{ id: string; name: string }>;
    selectedClassId: string;
    onClassIdChange: (id: string) => void;
    onEnrollmentChange: (
        studentId: string,
        studentType: 'student' | 'extracurricular_student',
        action: 'enroll' | 'unenroll'
    ) => void;
    onBulkEnroll?: (
        items: Array<{ studentId: string; studentType: 'student' | 'extracurricular_student' }>
    ) => void;
    isEnrolling?: boolean;
    maxParticipants?: number | null;
    canEdit?: boolean;
    isSemesterLocked?: boolean;
    onAddExternalStudent: () => void;
    onEditExternalStudent: (id: string) => void;
}

export const MembersTab: React.FC<MembersTabProps> = ({
    extracurricularId: _extracurricularId,
    enrollments,
    participants,
    enrolledParticipantIds,
    classes,
    selectedClassId,
    onClassIdChange,
    onEnrollmentChange,
    onBulkEnroll,
    isEnrolling = false,
    maxParticipants = 30,
    canEdit = true,
    isSemesterLocked = false,
    onAddExternalStudent,
    onEditExternalStudent,
}) => {
    const [viewMode, setViewMode] = useState<'enrolled' | 'add'>('enrolled');
    const [searchTerm, setSearchTerm] = useState('');
    const [memberTypeFilter, setMemberTypeFilter] = useState<'all' | 'student' | 'extracurricular_student'>('all');
    const [memberClassFilter, setMemberClassFilter] = useState<string>('all');
    const [showEnrolledInAddView, setShowEnrolledInAddView] = useState(false);
    const [selectedCandidates, setSelectedCandidates] = useState<Set<string>>(new Set());
    const [confirmUnenrollTarget, setConfirmUnenrollTarget] = useState<EnrollmentView | null>(null);
    const [quotaWarning, setQuotaWarning] = useState<string | null>(null);

    const maxCap = maxParticipants || 30;
    const remainingQuota = Math.max(0, maxCap - enrollments.length);
    const isActionDisabled = isSemesterLocked || isEnrolling;

    useEffect(() => {
        if (!confirmUnenrollTarget) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isEnrolling) {
                e.preventDefault();
                setConfirmUnenrollTarget(null);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [confirmUnenrollTarget, isEnrolling]);

    // Unique class names among enrolled members
    const enrolledClassNames = useMemo(() => {
        const set = new Set<string>();
        enrollments.forEach((e) => {
            if (e.className) set.add(e.className);
        });
        return Array.from(set).sort(compareClassNames);
    }, [enrollments]);

    // Filtered enrolled members
    const filteredEnrollments = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return enrollments
            .filter((e) => {
                if (memberTypeFilter !== 'all' && e.participantType !== memberTypeFilter) return false;
                if (memberClassFilter !== 'all' && (e.className || '') !== memberClassFilter) return false;
                if (!query) return true;
                return (
                    e.name.toLowerCase().includes(query) ||
                    (e.className && e.className.toLowerCase().includes(query))
                );
            })
            .sort(compareEnrollmentsByClassAndName);
    }, [enrollments, searchTerm, memberTypeFilter, memberClassFilter]);

    // Filtered candidate participants for "Daftarkan Siswa" mode
    const filteredCandidates = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return participants
            .filter((p) => {
                const key = `${p.type}:${p.id}`;
                const isEnrolled = enrolledParticipantIds.has(key);
                if (!showEnrolledInAddView && isEnrolled) return false;
                if (memberTypeFilter !== 'all' && p.type !== memberTypeFilter) return false;
                if (!query) return true;
                return (
                    p.name.toLowerCase().includes(query) ||
                    (p.className && p.className.toLowerCase().includes(query))
                );
            })
            .sort(compareEnrollmentsByClassAndName);
    }, [participants, enrolledParticipantIds, showEnrolledInAddView, memberTypeFilter, searchTerm]);

    const selectableCandidates = useMemo(() => {
        return filteredCandidates.filter((p) => !enrolledParticipantIds.has(`${p.type}:${p.id}`));
    }, [filteredCandidates, enrolledParticipantIds]);

    const allSelectableChecked =
        selectableCandidates.length > 0 &&
        selectableCandidates.every((p) => selectedCandidates.has(`${p.type}:${p.id}`));

    const toggleCandidateSelection = (key: string) => {
        if (isActionDisabled) return;
        setSelectedCandidates((prev) => {
            const next = new Set(prev);
            if (next.has(key)) {
                next.delete(key);
                setQuotaWarning(null);
            } else {
                if (remainingQuota <= 0) {
                    setQuotaWarning(`Kuota peserta sudah penuh (${enrollments.length}/${maxCap}).`);
                    return prev;
                }
                if (next.size >= remainingQuota) {
                    setQuotaWarning(
                        `Jumlah pilihan melebihi sisa kuota (${remainingQuota} slot tersisa).`
                    );
                    return prev;
                }
                next.add(key);
                setQuotaWarning(null);
            }
            return next;
        });
    };

    const toggleSelectAllCandidates = () => {
        if (isActionDisabled) return;
        if (allSelectableChecked) {
            setSelectedCandidates((prev) => {
                const next = new Set(prev);
                selectableCandidates.forEach((p) => next.delete(`${p.type}:${p.id}`));
                return next;
            });
            setQuotaWarning(null);
        } else {
            if (remainingQuota <= 0) {
                setQuotaWarning(`Kuota peserta sudah penuh (${enrollments.length}/${maxCap}).`);
                return;
            }
            setSelectedCandidates((prev) => {
                const next = new Set(prev);
                let skipped = 0;
                selectableCandidates.forEach((p) => {
                    const key = `${p.type}:${p.id}`;
                    if (next.has(key)) return;
                    if (next.size < remainingQuota) {
                        next.add(key);
                    } else {
                        skipped += 1;
                    }
                });
                if (skipped > 0) {
                    setQuotaWarning(
                        `Hanya ${remainingQuota} siswa yang dipilih sesuai sisa kuota (${skipped} lainnya melebihi kapasitas ${maxCap}).`
                    );
                } else {
                    setQuotaWarning(null);
                }
                return next;
            });
        }
    };

    const handleBulkEnrollSubmit = () => {
        if (isActionDisabled || selectedCandidates.size === 0) return;
        if (selectedCandidates.size > remainingQuota) {
            setQuotaWarning(
                `Tidak dapat mendaftarkan ${selectedCandidates.size} siswa karena sisa kuota hanya ${remainingQuota}.`
            );
            return;
        }
        const items = Array.from(selectedCandidates).map((key) => {
            const [type, id] = key.split(':');
            return {
                studentId: id,
                studentType: (type === 'student' ? 'student' : 'extracurricular_student') as
                    | 'student'
                    | 'extracurricular_student',
            };
        });

        setQuotaWarning(null);
        if (onBulkEnroll) {
            onBulkEnroll(items);
        } else {
            items.forEach((item) => onEnrollmentChange(item.studentId, item.studentType, 'enroll'));
        }
        setSelectedCandidates(new Set());
    };

    return (
        <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-300">
            {/* Header & Mode Switcher */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                            <Users className="w-5 h-5 text-amber-500 shrink-0" />
                            <span>Manajemen Anggota</span>
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                            {viewMode === 'enrolled'
                                ? 'Daftar siswa yang aktif mengikuti kegiatan ekstrakurikuler ini.'
                                : 'Pilih satu atau beberapa siswa reguler maupun eksternal untuk didaftarkan.'}
                        </p>
                    </div>
                    {/* Compact mobile quota pill */}
                    <div className="sm:hidden flex items-center gap-1 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/50 shrink-0">
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                            {enrollments.length}/{maxCap}
                        </span>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                    {/* Desktop Quota Pill */}
                    <div className="hidden sm:flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-900/50">
                        <span className="text-xs sm:text-sm font-medium text-amber-800 dark:text-amber-300">
                            Terdaftar:
                        </span>
                        <span className="text-sm sm:text-base font-bold text-amber-600 dark:text-amber-400">
                            {enrollments.length} / {maxCap}
                        </span>
                    </div>

                    {canEdit && (
                        <div className="grid grid-cols-2 sm:flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 w-full sm:w-auto">
                            <button
                                type="button"
                                aria-pressed={viewMode === 'enrolled'}
                                onClick={() => setViewMode('enrolled')}
                                className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[36px] py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                                    viewMode === 'enrolled'
                                        ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                                }`}
                            >
                                <Users className="w-4 h-4 shrink-0" />
                                <span className="truncate">Anggota ({enrollments.length})</span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={viewMode === 'add'}
                                onClick={() => setViewMode('add')}
                                className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[36px] py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                                    viewMode === 'add'
                                        ? 'bg-amber-500 text-white shadow-sm'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                                }`}
                            >
                                <UserPlus className="w-4 h-4 shrink-0" />
                                <span className="truncate">+ Daftarkan Siswa</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 bg-slate-50 dark:bg-slate-900/50 p-2.5 sm:p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                        type="text"
                        aria-label="Cari nama siswa atau kelas"
                        placeholder={
                            viewMode === 'enrolled'
                                ? 'Cari nama anggota atau kelas...'
                                : 'Cari nama calon anggota atau kelas...'
                        }
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-11 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            aria-label="Bersihkan pencarian"
                            className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    {viewMode === 'enrolled' ? (
                        <select
                            aria-label="Filter kelas anggota terdaftar"
                            value={memberClassFilter}
                            onChange={(e) => setMemberClassFilter(e.target.value)}
                            className="w-full sm:w-auto min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-amber-500"
                        >
                            <option value="all">Semua Kelas</option>
                            {enrolledClassNames.map((cn) => (
                                <option key={cn} value={cn}>
                                    {cn}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <select
                            aria-label="Filter kelas calon anggota"
                            value={selectedClassId}
                            onChange={(e) => onClassIdChange(e.target.value)}
                            className="w-full sm:w-auto min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-amber-500 sm:min-w-[140px]"
                        >
                            <option value="">Semua Kelas (Reguler)</option>
                            {classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    )}

                    <select
                        aria-label="Filter jenis siswa"
                        value={memberTypeFilter}
                        onChange={(e) =>
                            setMemberTypeFilter(
                                e.target.value as 'all' | 'student' | 'extracurricular_student'
                            )
                        }
                        className="w-full sm:w-auto min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white focus:ring-2 focus:ring-amber-500"
                    >
                        <option value="all">Semua Jenis Siswa</option>
                        <option value="student">Siswa Reguler</option>
                        <option value="extracurricular_student">Siswa Eksternal</option>
                    </select>

                    {canEdit && (
                        <button
                            type="button"
                            disabled={isActionDisabled}
                            title={isSemesterLocked ? 'Semester dikunci' : undefined}
                            onClick={onAddExternalStudent}
                            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] py-2 bg-slate-800 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-semibold rounded-xl hover:bg-slate-700 dark:hover:bg-slate-100 active:scale-[0.98] transition-all whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Plus className="w-4 h-4 shrink-0" />
                            <span>Siswa Ekskul Baru</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Quota Warning Banner */}
            {viewMode === 'add' && (quotaWarning || remainingQuota === 0) && (
                <div
                    role="alert"
                    className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-medium"
                >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                        {quotaWarning ||
                            `Kuota maksimal peserta (${maxCap}) sudah terpenuhi. Keluarkan anggota terlebih dahulu untuk mendaftarkan siswa baru.`}
                    </span>
                </div>
            )}

            {/* Bulk Selection Banner in Add Mode */}
            {viewMode === 'add' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50">
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={toggleSelectAllCandidates}
                            disabled={selectableCandidates.length === 0 || isActionDisabled || remainingQuota <= 0}
                            className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {allSelectableChecked ? (
                                <CheckSquare className="w-4 h-4 text-amber-600" />
                            ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                            )}
                            Pilih Semua ({selectableCandidates.length} siswa belum terdaftar)
                        </button>
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={showEnrolledInAddView}
                                onChange={(e) => setShowEnrolledInAddView(e.target.checked)}
                                className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                            Tampilkan yang sudah terdaftar
                        </label>
                    </div>

                    {selectedCandidates.size > 0 && (
                        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] inset-x-3 z-40 sm:static sm:inset-x-auto sm:z-auto flex items-center gap-2 bg-white/95 dark:bg-slate-900/95 sm:bg-transparent sm:dark:bg-transparent backdrop-blur-md sm:backdrop-blur-none p-2 sm:p-0 rounded-2xl sm:rounded-none border border-amber-200 dark:border-amber-800/60 sm:border-0 shadow-2xl sm:shadow-none">
                            <span className="hidden sm:inline text-xs font-semibold text-amber-800 dark:text-amber-300">
                                {selectedCandidates.size} dipilih (Sisa kuota: {remainingQuota})
                            </span>
                            <button
                                type="button"
                                disabled={isEnrolling}
                                onClick={() => {
                                    setSelectedCandidates(new Set());
                                    setQuotaWarning(null);
                                }}
                                className="px-3.5 sm:px-2.5 min-h-[44px] sm:min-h-0 py-2 sm:py-1.5 text-xs font-semibold sm:font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 sm:bg-transparent sm:hover:bg-white/60 dark:sm:hover:bg-slate-800/60 rounded-xl sm:rounded-lg shrink-0 disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={
                                    isActionDisabled ||
                                    remainingQuota <= 0 ||
                                    selectedCandidates.size > remainingQuota
                                }
                                onClick={handleBulkEnrollSubmit}
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-0 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md sm:shadow-sm active:scale-[0.98] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                <UserPlus className="w-4 h-4 shrink-0" />
                                {isEnrolling
                                    ? 'Mendaftarkan...'
                                    : `Daftarkan ${selectedCandidates.size} Siswa`}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* VIEW 1: ENROLLED MEMBERS TABLE */}
            {viewMode === 'enrolled' ? (
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 shadow-sm">
                    {enrollments.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <Users className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                            <h4 className="text-base font-bold text-slate-700 dark:text-slate-200 mb-1">
                                Belum Ada Anggota Terdaftar
                            </h4>
                            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-5">
                                Kegiatan ekstrakurikuler ini belum memiliki peserta. Silakan daftarkan siswa dari kelas reguler atau tambahkan siswa eksternal.
                            </p>
                            {canEdit && (
                                <button
                                    type="button"
                                    disabled={isSemesterLocked}
                                    title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                    onClick={() => setViewMode('add')}
                                    className="inline-flex items-center gap-2 px-5 min-h-[44px] sm:min-h-0 py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold rounded-xl shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <UserPlus className="w-4 h-4" />
                                    Daftarkan Anggota Sekarang
                                </button>
                            )}
                        </div>
                    ) : filteredEnrollments.length === 0 ? (
                        <div className="px-6 py-12 text-center text-slate-500 dark:text-slate-400">
                            Tidak ada anggota terdaftar yang cocok dengan filter pencarian.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full block lg:table" aria-label="Tabel Anggota Terdaftar">
                                <thead className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700 hidden lg:table-header-group">
                                    <tr>
                                        <th className="px-4 py-3.5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider w-14">
                                            No
                                        </th>
                                        <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                            Nama Anggota
                                        </th>
                                        <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                            Kelas / Asal
                                        </th>
                                        <th className="px-6 py-3.5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                            Kategori Siswa
                                        </th>
                                        {canEdit && (
                                            <th className="px-6 py-3.5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                                Aksi
                                            </th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50 block lg:table-row-group">
                                    {filteredEnrollments.map((member, idx) => (
                                        <tr
                                            key={member.id}
                                            className="block lg:table-row p-4 lg:p-0 hover:bg-slate-50/80 dark:hover:bg-slate-700/30 transition-colors"
                                        >
                                            <td className="hidden lg:table-cell px-4 py-4 text-center text-sm font-semibold text-slate-400">
                                                {idx + 1}
                                            </td>
                                            <td className="block lg:table-cell lg:px-6 lg:py-4 pb-2 lg:pb-4">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold text-sm shrink-0">
                                                            {member.name.charAt(0).toUpperCase()}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-semibold text-slate-800 dark:text-white flex items-center gap-2 flex-wrap">
                                                                <span>{member.name}</span>
                                                                {member.gender && (
                                                                    <span
                                                                        className={`px-1.5 py-0.5 rounded text-xxs font-bold ${
                                                                            member.gender === 'Laki-laki'
                                                                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300'
                                                                                : 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300'
                                                                        }`}
                                                                    >
                                                                        {member.gender === 'Laki-laki' ? 'L' : 'P'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="lg:hidden text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                                Kelas: {member.className || '-'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <span className="lg:hidden inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                                                        Terdaftar
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="hidden lg:table-cell px-6 py-4 text-sm font-medium text-slate-600 dark:text-slate-300">
                                                {member.className || '-'}
                                            </td>
                                            <td className="hidden lg:table-cell px-6 py-4 text-center">
                                                {member.participantType === 'extracurricular_student' ? (
                                                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                                                        Siswa Eksternal
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                                                        Siswa Reguler
                                                    </span>
                                                )}
                                            </td>
                                            {canEdit && (
                                                <td className="block lg:table-cell lg:px-6 lg:py-4 pt-2.5 lg:pt-4 border-t border-dashed border-slate-100 dark:border-slate-700/60 lg:border-none">
                                                    <div className="flex items-center justify-end lg:justify-center gap-2">
                                                        {member.participantType === 'extracurricular_student' && (
                                                            <button
                                                                type="button"
                                                                disabled={isActionDisabled}
                                                                title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                                                onClick={() =>
                                                                    onEditExternalStudent(member.participantId)
                                                                }
                                                                className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 px-3 min-h-[44px] lg:min-h-0 py-2 lg:py-1.5 text-xs font-semibold rounded-xl lg:rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
                                                            >
                                                                <Pencil className="w-3.5 h-3.5" />
                                                                Edit
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            disabled={isActionDisabled}
                                                            title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                                            onClick={() => setConfirmUnenrollTarget(member)}
                                                            aria-label={`Keluarkan ${member.name}`}
                                                            className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 px-3.5 min-h-[44px] lg:min-h-0 py-2 lg:py-1.5 text-xs font-semibold rounded-xl lg:rounded-lg bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                        >
                                                            <UserMinus className="w-3.5 h-3.5" />
                                                            Keluarkan
                                                        </button>
                                                    </div>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            ) : (
                /* VIEW 2: ADD / ENROLL PARTICIPANTS TABLE */
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full block lg:table" aria-label="Tabel Pendaftaran Anggota Ekstrakurikuler">
                            <thead className="bg-slate-50 dark:bg-slate-900/50 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700 hidden lg:table-header-group">
                                <tr>
                                    <th className="px-4 py-3.5 text-center w-12">
                                        <span className="sr-only">Pilih</span>
                                    </th>
                                    <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider min-w-[200px]">
                                        Nama Siswa
                                    </th>
                                    <th className="px-6 py-3.5 text-left text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider min-w-[120px]">
                                        Kelas / Asal
                                    </th>
                                    <th className="px-6 py-3.5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider min-w-[100px]">
                                        Status
                                    </th>
                                    <th className="px-6 py-3.5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider min-w-[180px]">
                                        Aksi
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50 block lg:table-row-group">
                                {filteredCandidates.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={5}
                                            className="px-6 py-12 text-center text-slate-500 dark:text-slate-400"
                                        >
                                            Tidak ada calon anggota yang ditemukan (atau semua siswa di filter ini sudah terdaftar).
                                        </td>
                                    </tr>
                                ) : (
                                    filteredCandidates.map((student) => {
                                        const key = `${student.type}:${student.id}`;
                                        const isEnrolled = enrolledParticipantIds.has(key);
                                        const isChecked = selectedCandidates.has(key);
                                        const isQuotaBlocked = !isEnrolled && remainingQuota <= 0;
                                        const isCheckboxDisabled =
                                            isActionDisabled ||
                                            isQuotaBlocked ||
                                            (!isChecked && selectedCandidates.size >= remainingQuota);

                                        return (
                                            <tr
                                                key={key}
                                                className={`block lg:table-row p-3.5 sm:p-4 lg:p-0 transition-colors ${
                                                    isEnrolled
                                                        ? 'bg-emerald-50/30 dark:bg-emerald-900/10'
                                                        : isChecked
                                                            ? 'bg-amber-50/60 dark:bg-amber-900/20'
                                                            : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'
                                                }`}
                                            >
                                                <td className="hidden lg:table-cell px-4 py-4 text-center">
                                                    {!isEnrolled && (
                                                        <input
                                                            type="checkbox"
                                                            aria-label={`Pilih ${student.name}`}
                                                            checked={isChecked}
                                                            disabled={isCheckboxDisabled}
                                                            onChange={() => toggleCandidateSelection(key)}
                                                            className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                                        />
                                                    )}
                                                </td>
                                                <td className="block lg:table-cell lg:px-6 lg:py-4 pb-2.5 lg:pb-4">
                                                    <div className="flex justify-between items-start gap-2">
                                                        <div className="flex items-start gap-3 min-w-0">
                                                            {!isEnrolled && (
                                                                <input
                                                                    type="checkbox"
                                                                    aria-label={`Pilih ${student.name}`}
                                                                    checked={isChecked}
                                                                    disabled={isCheckboxDisabled}
                                                                    onChange={() => toggleCandidateSelection(key)}
                                                                    className="lg:hidden mt-0.5 w-5 h-5 rounded-md border-slate-300 text-amber-600 focus:ring-amber-500 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                                                                />
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="font-medium text-sm sm:text-base text-slate-800 dark:text-white flex items-center gap-2 flex-wrap">
                                                                    <span>{student.name}</span>
                                                                    {student.gender && (
                                                                        <span className="text-xxs font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                                                            {student.gender === 'Laki-laki' ? 'L' : 'P'}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="lg:hidden text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                                    {student.className || '-'}
                                                                </div>
                                                                {student.type === 'extracurricular_student' && (
                                                                    <span className="inline-flex items-center px-2 py-0.5 mt-1 rounded text-xxs font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                                                                        Siswa Eksternal
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <div className="lg:hidden shrink-0">
                                                            <span
                                                                className={`inline-flex whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-semibold ${
                                                                    isEnrolled
                                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                                                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                                                }`}
                                                            >
                                                                {isEnrolled ? 'Terdaftar' : 'Belum'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="hidden lg:table-cell px-6 py-4 text-sm text-slate-600 dark:text-slate-400">
                                                    {student.className || '-'}
                                                </td>
                                                <td className="hidden lg:table-cell px-6 py-4 text-center">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                                            isEnrolled
                                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                                                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                                        }`}
                                                    >
                                                        {isEnrolled && <CheckCircle2 className="w-3.5 h-3.5" />}
                                                        {isEnrolled ? 'Terdaftar' : 'Belum'}
                                                    </span>
                                                </td>
                                                <td className="block lg:table-cell lg:px-6 lg:py-4">
                                                    <div className="flex items-center justify-end lg:justify-center gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={isActionDisabled || isQuotaBlocked}
                                                            title={
                                                                isSemesterLocked
                                                                    ? 'Semester dikunci'
                                                                    : isQuotaBlocked
                                                                        ? `Kuota penuh (${enrollments.length}/${maxCap})`
                                                                        : undefined
                                                            }
                                                            onClick={() => {
                                                                if (isActionDisabled) return;
                                                                if (!isEnrolled && remainingQuota <= 0) {
                                                                    setQuotaWarning(
                                                                        `Kuota peserta sudah penuh (${enrollments.length}/${maxCap}).`
                                                                    );
                                                                    return;
                                                                }
                                                                setQuotaWarning(null);
                                                                onEnrollmentChange(
                                                                    student.id,
                                                                    student.type,
                                                                    isEnrolled ? 'unenroll' : 'enroll'
                                                                );
                                                            }}
                                                            className={`px-4 min-h-[44px] lg:min-h-0 py-2 lg:py-1.5 text-xs sm:text-sm font-semibold rounded-xl lg:rounded-lg transition-all active:scale-[0.98] w-full lg:w-auto disabled:opacity-50 disabled:cursor-not-allowed ${
                                                                isEnrolled
                                                                    ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40'
                                                                    : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                                                            }`}
                                                        >
                                                            {isEnrolled ? 'Keluarkan' : isQuotaBlocked ? 'Kuota Penuh' : 'Daftarkan'}
                                                        </button>

                                                        {student.type === 'extracurricular_student' && (
                                                            <button
                                                                type="button"
                                                                disabled={isActionDisabled}
                                                                title={isSemesterLocked ? 'Semester dikunci' : undefined}
                                                                onClick={() => onEditExternalStudent(student.id)}
                                                                className="px-3 min-h-[44px] lg:min-h-0 py-2 lg:py-1.5 text-xs sm:text-sm font-medium rounded-xl lg:rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-600 w-full lg:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
                                                            >
                                                                Edit
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Confirm Unenroll Modal */}
            {confirmUnenrollTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        role="presentation"
                        aria-hidden="true"
                        onClick={() => {
                            if (!isEnrolling) setConfirmUnenrollTarget(null);
                        }}
                        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                    />
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="unenroll-dialog-title"
                        aria-describedby="unenroll-dialog-desc"
                        className="relative w-full max-w-sm bg-white dark:bg-slate-800 rounded-2xl shadow-2xl p-6 border border-slate-200 dark:border-slate-700"
                    >
                        <h4
                            id="unenroll-dialog-title"
                            className="text-lg font-bold text-slate-800 dark:text-white mb-2"
                        >
                            Keluarkan Anggota?
                        </h4>
                        <p
                            id="unenroll-dialog-desc"
                            className="text-sm text-slate-600 dark:text-slate-300 mb-5"
                        >
                            Keluarkan <strong>{confirmUnenrollTarget.name}</strong> dari ekstrakurikuler ini? Riwayat presensi dan nilai sebelumnya tetap aman.
                        </p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                disabled={isEnrolling}
                                onClick={() => setConfirmUnenrollTarget(null)}
                                className="flex-1 min-h-[44px] py-2 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={isActionDisabled}
                                onClick={() => {
                                    if (isActionDisabled) return;
                                    onEnrollmentChange(
                                        confirmUnenrollTarget.participantId,
                                        confirmUnenrollTarget.participantType,
                                        'unenroll'
                                    );
                                    setConfirmUnenrollTarget(null);
                                }}
                                className="flex-1 min-h-[44px] py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Ya, Keluarkan
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
