import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../services/supabase';
import { softDelete } from '../../services/SoftDeleteService';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { logger } from '../../services/logger';
import { Button } from '../ui/Button';
import { CardTitle, CardDescription } from '../ui/Card';
import { Modal } from '../ui/Modal';
import { PlusIcon, TrashIcon, CheckCircleIcon, LockIcon, UnlockIcon, CalendarIcon, ChevronDownIcon, ChevronRightIcon, AlertCircleIcon, Shuffle } from 'lucide-react';
import { AcademicYearRow, SemesterRow } from '../../types';
import { SettingsCard } from './SettingsCard';
import { GradePromotionModal } from '../pages/admin/GradePromotionModal';

interface AcademicYearWithSemesters extends AcademicYearRow {
    semesters: SemesterRow[];
}

const parseLocalDate = (dateStr: string): Date => {
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return new Date(dateStr);
};

const formatLocalDate = (dateStr: string): string => {
    return parseLocalDate(dateStr).toLocaleDateString('id-ID');
};

const parseLocalYear = (dateStr: string): number | null => {
    const match = /^(\d{4})-\d{2}-\d{2}$/.exec(dateStr);
    if (match) return Number(match[1]);
    const parsed = parseLocalDate(dateStr);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getFullYear();
};

export const SemesterManagement: React.FC = () => {
    const { user, isAdmin, loading: authLoading } = useAuth();
    const [years, setYears] = useState<AcademicYearWithSemesters[]>([]);
    const [loading, setLoading] = useState(true);
    const [creatingYear, setCreatingYear] = useState(false);
    const [isSavingYear, setIsSavingYear] = useState(false);
    const [creatingSemestersForYearId, setCreatingSemestersForYearId] = useState<string | null>(null);
    const [isActivating, setIsActivating] = useState(false);
    const [isTogglingLock, setIsTogglingLock] = useState(false);
    const [isDeletingYear, setIsDeletingYear] = useState(false);

    const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);
    const [newYearName, setNewYearName] = useState('');
    const [newYearStart, setNewYearStart] = useState('');
    const [newYearEnd, setNewYearEnd] = useState('');

    // Confirmation modal state
    const [yearToDelete, setYearToDelete] = useState<AcademicYearWithSemesters | null>(null);
    const [semesterToActivate, setSemesterToActivate] = useState<{ semester: SemesterRow; year: AcademicYearWithSemesters } | null>(null);
    const [semesterToToggleLock, setSemesterToToggleLock] = useState<SemesterRow | null>(null);

    // Expanded state for accordion
    const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());

    const fetchTimeoutRef = useRef<number | null>(null);
    const isMountedRef = useRef(true);
    const toast = useToast();

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (fetchTimeoutRef.current !== null) {
                window.clearTimeout(fetchTimeoutRef.current);
                fetchTimeoutRef.current = null;
            }
        };
    }, []);

    const clearFetchTimeout = () => {
        if (fetchTimeoutRef.current !== null) {
            window.clearTimeout(fetchTimeoutRef.current);
            fetchTimeoutRef.current = null;
        }
    };

    const fetchData = React.useCallback(async () => {
        if (!user || !user.id) return;
        setLoading(true);
        logger.debug('Fetching academic data', 'SemesterManagement');

        clearFetchTimeout();
        fetchTimeoutRef.current = window.setTimeout(() => {
            if (!isMountedRef.current) return;
            setLoading(prev => {
                if (prev) {
                    toast.error('Request timeout. Silakan coba lagi.');
                    return false;
                }
                return prev;
            });
        }, 10000);

        try {
            const { data: yearsData, error: yearsError } = await supabase
                .from('academic_years')
                .select('*')
                .is('deleted_at', null)
                .order('start_date', { ascending: false });

            if (yearsError) throw yearsError;

            const { data: semestersData, error: semestersError } = await supabase
                .from('semesters')
                .select('*')
                .is('deleted_at', null)
                .order('semester_number', { ascending: true });

            if (semestersError) throw semestersError;

            if (!isMountedRef.current) return;

            const validYears = yearsData || [];
            const validSemesters = semestersData || [];

            const combined: AcademicYearWithSemesters[] = validYears.map(year => ({
                ...year,
                semesters: validSemesters.filter(s => s.academic_year_id === year.id)
            }));

            setYears(combined);
            if (combined.length > 0) {
                setExpandedYears(prev => (prev.size > 0 ? prev : new Set([combined[0].id])));
            }
        } catch (error) {
            console.error('Error fetching academic data:', error);
            if (isMountedRef.current) {
                toast.error('Gagal memuat data akademik.');
            }
        } finally {
            clearFetchTimeout();
            if (isMountedRef.current) {
                setLoading(false);
            }
        }
    }, [user, toast]);

    useEffect(() => {
        if (authLoading) return;
        if (!user || !user.id) {
            setLoading(false);
            return;
        }
        fetchData();
    }, [authLoading, user, fetchData]);

    const toggleYearExpand = (yearId: string) => {
        setExpandedYears(prev => {
            const next = new Set(prev);
            if (next.has(yearId)) next.delete(yearId);
            else next.add(yearId);
            return next;
        });
    };

    const createDefaultSemesters = async (yearId: string, yearStart: string): Promise<boolean> => {
        if (!user?.id) {
            toast.error('Sesi pengguna tidak valid.');
            return false;
        }

        const startYear = parseLocalYear(yearStart);
        if (startYear === null) {
            toast.error('Tanggal mulai tahun ajaran tidak valid.');
            return false;
        }

        const sem1Start = `${startYear}-07-01`;
        const sem1End = `${startYear}-12-31`;
        const sem2Start = `${startYear + 1}-01-01`;
        const sem2End = `${startYear + 1}-06-30`;

        const semestersToInsert = [
            {
                academic_year_id: yearId,
                name: 'Ganjil',
                semester_number: 1,
                start_date: sem1Start,
                end_date: sem1End,
                is_active: false,
                is_locked: false,
                user_id: user.id
            },
            {
                academic_year_id: yearId,
                name: 'Genap',
                semester_number: 2,
                start_date: sem2Start,
                end_date: sem2End,
                is_active: false,
                is_locked: false,
                user_id: user.id
            }
        ];

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error } = await supabase.from('semesters').insert(semestersToInsert as any);
        if (error) {
            console.error('Error creating default semesters:', error);
            toast.error(`Gagal membuat semester default: ${error.message}`);
            return false;
        }
        return true;
    };

    const handleCreateYear = async () => {
        if (!isAdmin) {
            toast.error('Hanya administrator yang dapat membuat tahun ajaran.');
            return;
        }
        if (isSavingYear) return;
        if (!user) {
            toast.error('Sesi tidak valid.');
            return;
        }

        const trimmedName = newYearName.trim();
        if (!trimmedName || !newYearStart || !newYearEnd) {
            toast.error('Mohon lengkapi semua field.');
            return;
        }

        const startDate = parseLocalDate(newYearStart);
        const endDate = parseLocalDate(newYearEnd);
        if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
            toast.error('Format tanggal tidak valid.');
            return;
        }
        if (startDate >= endDate) {
            toast.error('Tanggal mulai harus sebelum tanggal selesai.');
            return;
        }

        setIsSavingYear(true);
        try {
            const { data, error } = await supabase
                .from('academic_years')
                .insert({
                    name: trimmedName,
                    start_date: newYearStart,
                    end_date: newYearEnd,
                    is_active: false,
                    user_id: user.id
                })
                .select()
                .single();

            if (error) throw error;

            let semestersOk = true;
            if (data) {
                semestersOk = await createDefaultSemesters(data.id, newYearStart);
            }

            if (semestersOk) {
                toast.success('Tahun ajaran dan semester default berhasil dibuat.');
            } else {
                toast.success('Tahun ajaran dibuat, namun semester default gagal dibuat. Anda dapat membuatnya secara manual.');
            }

            setCreatingYear(false);
            setNewYearName('');
            setNewYearStart('');
            setNewYearEnd('');

            await fetchData();
        } catch (error) {
            console.error('Error creating year:', error);
            toast.error('Gagal membuat tahun ajaran.');
        } finally {
            setIsSavingYear(false);
        }
    };

    const handleCreateDefaultSemestersForYear = async (year: AcademicYearWithSemesters) => {
        if (!isAdmin || creatingSemestersForYearId) return;
        setCreatingSemestersForYearId(year.id);
        try {
            const ok = await createDefaultSemesters(year.id, year.start_date);
            if (ok) {
                toast.success('Semester Ganjil & Genap berhasil dibuat.');
                await fetchData();
            }
        } finally {
            setCreatingSemestersForYearId(null);
        }
    };

    const handleConfirmActivateSemester = async () => {
        if (!isAdmin || !user || !semesterToActivate || isActivating) return;

        const { semester, year } = semesterToActivate;
        setIsActivating(true);
        try {
            const { error } = await supabase.rpc('activate_semester', {
                p_semester_id: semester.id,
                p_year_id: year.id
            });

            if (error) throw error;

            toast.success('Semester aktif diperbarui.');
            setSemesterToActivate(null);
            await fetchData();
            window.location.reload();
        } catch (error) {
            console.error('Error activating semester:', error);
            const message = error instanceof Error ? error.message : 'Gagal mengaktifkan semester.';
            toast.error(`Gagal mengaktifkan semester: ${message}`);
        } finally {
            setIsActivating(false);
        }
    };

    const handleConfirmToggleLock = async () => {
        if (!isAdmin || !semesterToToggleLock || isTogglingLock) return;

        const semester = semesterToToggleLock;
        setIsTogglingLock(true);
        try {
            const { error } = await supabase
                .from('semesters')
                .update({ is_locked: !semester.is_locked })
                .eq('id', semester.id);

            if (error) throw error;
            toast.success(semester.is_locked ? 'Semester dibuka.' : 'Semester dikunci.');
            setSemesterToToggleLock(null);
            await fetchData();
        } catch (error) {
            console.error(error);
            toast.error('Gagal mengubah status kunci.');
        } finally {
            setIsTogglingLock(false);
        }
    };

    const handleConfirmDeleteYear = async () => {
        if (!isAdmin || !yearToDelete || isDeletingYear) return;

        if (yearToDelete.is_active) {
            toast.error('Tahun ajaran aktif tidak dapat dihapus.');
            setYearToDelete(null);
            return;
        }

        const hasActiveOrLockedChild = yearToDelete.semesters.some(s => s.is_active || s.is_locked);
        if (hasActiveOrLockedChild) {
            toast.error('Tidak dapat menghapus tahun ajaran karena masih memiliki semester aktif atau terkunci.');
            setYearToDelete(null);
            return;
        }

        setIsDeletingYear(true);
        try {
            // Cascade soft-delete child semesters first
            for (const sem of yearToDelete.semesters) {
                const semResult = await softDelete('semesters', sem.id);
                if (!semResult.success) {
                    throw new Error(semResult.error || `Gagal menghapus semester ${sem.name}`);
                }
            }

            const result = await softDelete('academic_years', yearToDelete.id);
            if (!result.success) throw new Error(result.error);

            toast.success('Tahun ajaran dan semester terkait telah dihapus.');
            setYearToDelete(null);
            await fetchData();
        } catch (error) {
            console.error('Error deleting year:', error);
            const message = error instanceof Error ? error.message : 'Gagal menghapus tahun ajaran.';
            toast.error(message);
        } finally {
            setIsDeletingYear(false);
        }
    };

    return (
        <SettingsCard className="p-4 sm:p-6">
            {/* Header with subtle loader */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
                <div>
                    <CardTitle className="flex items-center gap-2">
                        Manajemen Semester
                        {loading && <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-brand-600"></div>}
                    </CardTitle>
                    <CardDescription>Atur Tahun Ajaran dan Semester Aktif</CardDescription>
                </div>
                {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="primary"
                            onClick={() => setIsPromotionModalOpen(true)}
                            className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            <Shuffle className="w-4 h-4 mr-2" />
                            Kenaikan Kelas & Musyawarah
                        </Button>
                        <Button
                            onClick={() => setCreatingYear(!creatingYear)}
                            className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            <PlusIcon className="w-4 h-4 mr-2" />
                            Buat Tahun Ajaran
                        </Button>
                    </div>
                )}
            </div>

            {!isAdmin && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
                    Mode lihat saja: hanya administrator yang dapat membuat, mengaktifkan, mengunci, atau menghapus tahun ajaran dan semester.
                </div>
            )}

            {isAdmin && creatingYear && (
                <div className="mb-6 p-4 sm:p-5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 animate-fade-in">
                    <h4 className="font-semibold mb-3">Tahun Ajaran Baru</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                        <div>
                            <label htmlFor="new-year-name" className="block text-sm font-medium mb-1">Nama (contoh: 2024/2025)</label>
                            <input
                                id="new-year-name"
                                type="text"
                                className="w-full min-h-[44px] h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearName}
                                onChange={e => setNewYearName(e.target.value)}
                                placeholder="2024/2025"
                                aria-label="Nama Tahun Ajaran"
                                disabled={isSavingYear}
                            />
                        </div>
                        <div>
                            <label htmlFor="new-year-start" className="block text-sm font-medium mb-1">Mulai</label>
                            <input
                                id="new-year-start"
                                type="date"
                                className="w-full min-h-[44px] h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearStart}
                                onChange={e => setNewYearStart(e.target.value)}
                                aria-label="Tanggal Mulai Tahun Ajaran"
                                disabled={isSavingYear}
                            />
                        </div>
                        <div>
                            <label htmlFor="new-year-end" className="block text-sm font-medium mb-1">Selesai</label>
                            <input
                                id="new-year-end"
                                type="date"
                                className="w-full min-h-[44px] h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearEnd}
                                onChange={e => setNewYearEnd(e.target.value)}
                                aria-label="Tanggal Selesai Tahun Ajaran"
                                disabled={isSavingYear}
                            />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button
                            variant="ghost"
                            onClick={() => setCreatingYear(false)}
                            disabled={isSavingYear}
                            className="min-h-[44px] px-6 rounded-xl cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            Batal
                        </Button>
                        <Button
                            onClick={handleCreateYear}
                            disabled={isSavingYear}
                            className="min-h-[44px] px-6 rounded-xl cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            {isSavingYear ? 'Menyimpan...' : 'Simpan'}
                        </Button>
                    </div>
                </div>
            )}

            <div className="space-y-4">
                {years.length === 0 ? (
                    <div className="text-center py-8 text-slate-600 dark:text-slate-300">
                        {loading ? 'Sedang sinkronisasi data...' : 'Belum ada data tahun ajaran.'}
                        {!loading && (
                            <div className="mt-2">
                                <Button variant="outline" size="sm" onClick={() => fetchData()} className="min-h-[44px] px-4">
                                    Muat Ulang
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    years.map(year => (
                        <div key={year.id} className={`border rounded-xl transition-all ${year.is_active ? 'border-brand-200 bg-brand-50/30 dark:border-brand-900/50 dark:bg-brand-900/10' : 'border-slate-200 dark:border-slate-700'}`}>
                            <div className="flex items-center justify-between gap-2 p-2 sm:p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-t-xl">
                                <button
                                    type="button"
                                    className="flex-1 min-w-0 flex items-center gap-3 p-2 min-h-[44px] text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
                                    onClick={() => toggleYearExpand(year.id)}
                                    aria-expanded={expandedYears.has(year.id)}
                                >
                                    {expandedYears.has(year.id)
                                        ? <ChevronDownIcon className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
                                        : <ChevronRightIcon className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
                                    }
                                    <div className="min-w-0">
                                        <h3 className="font-bold text-lg flex flex-wrap items-center gap-2 text-slate-900 dark:text-slate-100">
                                            {year.name}
                                            {year.is_active && (
                                                <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-xs dark:bg-brand-900 dark:text-brand-300">
                                                    Aktif
                                                </span>
                                            )}
                                        </h3>
                                        <p className="text-sm text-slate-600 dark:text-slate-300">
                                            {formatLocalDate(year.start_date)} - {formatLocalDate(year.end_date)}
                                        </p>
                                    </div>
                                </button>
                                {isAdmin && !year.is_active && (
                                    <div className="flex items-center shrink-0">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setYearToDelete(year)}
                                            aria-label={`Hapus tahun ajaran ${year.name}`}
                                            className="min-w-[44px] min-h-[44px] w-11 h-11 p-0 flex items-center justify-center rounded-xl text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                                        >
                                            <TrashIcon className="w-4 h-4" />
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {expandedYears.has(year.id) && (
                                <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 rounded-b-xl">
                                    {year.semesters && year.semesters.length > 0 ? (
                                        <div className="grid gap-3">
                                            {year.semesters.map(sem => (
                                                <div key={sem.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <CalendarIcon className={`w-5 h-5 shrink-0 ${sem.is_active ? 'text-green-600 dark:text-green-400' : 'text-slate-500 dark:text-slate-400'}`} />
                                                        <div className="min-w-0">
                                                            <p className="font-medium text-slate-900 dark:text-slate-100">Semester {sem.semester_number} ({sem.name})</p>
                                                            <p className="text-xs text-slate-600 dark:text-slate-300">
                                                                {formatLocalDate(sem.start_date)} - {formatLocalDate(sem.end_date)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        {sem.is_locked && (
                                                            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 text-xs font-semibold mr-1 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-lg border border-amber-200/60 dark:border-amber-800/40">
                                                                <LockIcon className="w-3.5 h-3.5" /> Terkunci
                                                            </div>
                                                        )}

                                                        {isAdmin && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() => setSemesterToToggleLock(sem)}
                                                                disabled={isTogglingLock}
                                                                title={sem.is_locked ? "Buka Kunci" : "Kunci Semester"}
                                                                aria-label={sem.is_locked ? `Buka kunci semester ${sem.name}` : `Kunci semester ${sem.name}`}
                                                                className="min-w-[44px] min-h-[44px] w-11 h-11 p-0 flex items-center justify-center rounded-xl cursor-pointer active:scale-90 transition-transform"
                                                            >
                                                                {sem.is_locked
                                                                    ? <LockIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                                                                    : <UnlockIcon className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                                                                }
                                                            </Button>
                                                        )}

                                                        {sem.is_active ? (
                                                            <span className="flex items-center gap-1 min-h-[44px] px-3 py-1.5 bg-green-100 text-green-800 rounded-lg text-xs font-semibold dark:bg-green-900/30 dark:text-green-300">
                                                                <CheckCircleIcon className="w-4 h-4" /> Aktif
                                                            </span>
                                                        ) : isAdmin ? (
                                                            <Button
                                                                variant="primary"
                                                                size="sm"
                                                                onClick={() => setSemesterToActivate({ semester: sem, year })}
                                                                disabled={isActivating}
                                                                className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                                            >
                                                                Aktifkan
                                                            </Button>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-4">
                                            <p className="text-slate-600 dark:text-slate-300 mb-3 text-sm">Belum ada daftar semester untuk tahun ajaran ini.</p>
                                            {isAdmin && (
                                                <Button
                                                    variant="primary"
                                                    size="sm"
                                                    disabled={creatingSemestersForYearId === year.id}
                                                    onClick={() => handleCreateDefaultSemestersForYear(year)}
                                                    className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                                >
                                                    {creatingSemestersForYearId === year.id ? 'Membuat...' : 'Buat Semester Ganjil & Genap'}
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl text-sm text-blue-900 dark:text-blue-200 flex gap-2 items-start">
                <AlertCircleIcon className="w-5 h-5 shrink-0 mt-0.5" />
                <p>
                    <strong>Tips:</strong> Mengaktifkan semester akan otomatis mengubah semester aktif di seluruh aplikasi.
                    Data yang ditampilkan secara default akan mengikuti semester aktif ini.
                    Mengunci semester akan mencegah perubahan data pada semester tersebut.
                </p>
            </div>

            {/* Delete Academic Year Modal */}
            <Modal
                isOpen={!!yearToDelete}
                onClose={() => { if (!isDeletingYear) setYearToDelete(null); }}
                title="Hapus Tahun Ajaran"
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                        Apakah Anda yakin ingin menghapus tahun ajaran <strong>{yearToDelete?.name}</strong> beserta semua semesternya?
                    </p>
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setYearToDelete(null)} disabled={isDeletingYear} className="min-h-[44px] px-5">
                            Batal
                        </Button>
                        <Button variant="destructive" onClick={handleConfirmDeleteYear} disabled={isDeletingYear} className="min-h-[44px] px-5">
                            {isDeletingYear ? 'Menghapus...' : 'Hapus'}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Activate Semester Modal */}
            <Modal
                isOpen={!!semesterToActivate}
                onClose={() => { if (!isActivating) setSemesterToActivate(null); }}
                title="Aktifkan Semester"
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                        Aktifkan <strong>Semester {semesterToActivate?.semester.semester_number} ({semesterToActivate?.semester.name})</strong> pada tahun ajaran <strong>{semesterToActivate?.year.name}</strong>? Halaman akan dimuat ulang untuk memperbarui konteks semester aktif di seluruh aplikasi.
                    </p>
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setSemesterToActivate(null)} disabled={isActivating} className="min-h-[44px] px-5">
                            Batal
                        </Button>
                        <Button variant="primary" onClick={handleConfirmActivateSemester} disabled={isActivating} className="min-h-[44px] px-5">
                            {isActivating ? 'Mengaktifkan...' : 'Ya, Aktifkan'}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Toggle Lock Modal */}
            <Modal
                isOpen={!!semesterToToggleLock}
                onClose={() => { if (!isTogglingLock) setSemesterToToggleLock(null); }}
                title={semesterToToggleLock?.is_locked ? 'Buka Kunci Semester' : 'Kunci Semester'}
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                        {semesterToToggleLock?.is_locked
                            ? <>Buka kunci <strong>Semester {semesterToToggleLock.semester_number} ({semesterToToggleLock.name})</strong> agar data dapat diubah kembali?</>
                            : <>Kunci <strong>Semester {semesterToToggleLock?.semester_number} ({semesterToToggleLock?.name})</strong> untuk mencegah perubahan data pada semester ini?</>
                        }
                    </p>
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setSemesterToToggleLock(null)} disabled={isTogglingLock} className="min-h-[44px] px-5">
                            Batal
                        </Button>
                        <Button variant="primary" onClick={handleConfirmToggleLock} disabled={isTogglingLock} className="min-h-[44px] px-5">
                            {isTogglingLock ? 'Memproses...' : semesterToToggleLock?.is_locked ? 'Ya, Buka Kunci' : 'Ya, Kunci'}
                        </Button>
                    </div>
                </div>
            </Modal>

            <GradePromotionModal
                isOpen={isPromotionModalOpen}
                onClose={() => setIsPromotionModalOpen(false)}
                academicYears={years}
                onRequestCreateAcademicYear={(suggested) => {
                    if (!isAdmin) return;
                    setIsPromotionModalOpen(false);
                    setCreatingYear(true);
                    if (suggested) {
                        setNewYearName(suggested.name);
                        setNewYearStart(suggested.start_date);
                        setNewYearEnd(suggested.end_date);
                    }
                }}
            />
        </SettingsCard>
    );
};
