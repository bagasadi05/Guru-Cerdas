import React, { useState, useEffect } from 'react';
import { supabase } from '../../services/supabase';
import { softDelete } from '../../services/SoftDeleteService';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { logger } from '../../services/logger';
import { Button } from '../ui/Button';
import { CardTitle, CardDescription } from '../ui/Card';
import { PlusIcon, TrashIcon, CheckCircleIcon, LockIcon, CalendarIcon, ChevronDownIcon, ChevronRightIcon, AlertCircleIcon } from 'lucide-react';
import { AcademicYearRow, SemesterRow } from '../../types';
import { SettingsCard } from './SettingsCard';
import { GradePromotionModal } from '../pages/admin/GradePromotionModal';
import { Shuffle } from 'lucide-react';

interface AcademicYearWithSemesters extends AcademicYearRow {
    semesters: SemesterRow[];
}

export const SemesterManagement: React.FC = () => {
    const { user, loading: authLoading } = useAuth();
    const [years, setYears] = useState<AcademicYearWithSemesters[]>([]);
    const [loading, setLoading] = useState(true);
    const [creatingYear, setCreatingYear] = useState(false);
    const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);
    const [newYearName, setNewYearName] = useState('');
    const [newYearStart, setNewYearStart] = useState('');
    const [newYearEnd, setNewYearEnd] = useState('');

    // Expanded state for accordion
    const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());

    const toast = useToast();

    const fetchData = React.useCallback(async () => {
        if (!user || !user.id) return;
        setLoading(true);
        // The user id used to be printed straight to the console here.
        logger.debug('Fetching academic data', 'SemesterManagement');

        // Safety timeout to prevent infinite loading
        const timeoutId = setTimeout(() => {
            setLoading(prev => {
                if (prev) {
                    toast.error('Request timeout. Silakan coba lagi.');
                    return false;
                }
                return prev;
            });
        }, 10000);

        try {
            // Remove explicit .eq('user_id') since RLS handles it.
            // This simplifies the query and avoids potential redundant filtering issues.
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

            // Safeguard against null data
            const validYears = yearsData || [];
            const validSemesters = semestersData || [];

            const combined: AcademicYearWithSemesters[] = validYears.map(year => ({
                ...year,
                semesters: validSemesters.filter(s => s.academic_year_id === year.id)
            }));

            setYears(combined);
            // Expand the first one by default if it exists
            if (combined.length > 0) {
                setExpandedYears(new Set([combined[0].id]));
            }
        } catch (error) {
            console.error('Error fetching academic data:', error);
            toast.error('Gagal memuat data akademik.');
        } finally {
            clearTimeout(timeoutId);
            setLoading(false);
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

    const handleCreateYear = async () => {
        if (!user) {
            toast.error('Sesi tidak valid.');
            return;
        }

        if (!newYearName || !newYearStart || !newYearEnd) {
            toast.error('Mohon lengkapi semua field.');
            return;
        }

        try {
            const { data, error } = await supabase
                .from('academic_years')
                .insert({
                    name: newYearName,
                    start_date: newYearStart,
                    end_date: newYearEnd,
                    is_active: false,
                    user_id: user.id
                })
                .select()
                .single();

            if (error) throw error;

            toast.success('Tahun ajaran berhasil dibuat.');
            setCreatingYear(false);
            setNewYearName('');
            setNewYearStart('');
            setNewYearEnd('');

            // Should also create semesters strictly? 1 and 2?
            // Let's create default semesters 1 and 2 for convenience
            if (data) {
                await createDefaultSemesters(data.id, newYearStart);
            }

            fetchData();
        } catch (error) {
            console.error('Error creating year:', error);
            toast.error('Gagal membuat tahun ajaran.');
        }
    };

    const createDefaultSemesters = async (yearId: string, yearStart: string) => {
        const startYear = new Date(yearStart).getFullYear();
        // Simple logic: Sem 1 starts July of startYear, Ends Dec
        // Sem 2 starts Jan of startYear+1, Ends June

        const sem1Start = `${startYear}-07-01`;
        const sem1End = `${startYear}-12-31`;
        const sem2Start = `${startYear + 1}-01-01`;
        const sem2End = `${startYear + 1}-06-30`;

        if (!user?.id) {
            toast.error('User required');
            return;
        }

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
        await supabase.from('semesters').insert(semestersToInsert as any);
    };

    const handleActivateSemester = async (semesterId: string, yearId: string) => {
        if (!user) return;
        try {
            // Try to use RPC for atomic update
            const { error } = await supabase.rpc('activate_semester', {
                p_semester_id: semesterId,
                p_year_id: yearId
            });

            if (error) {
                console.warn('RPC activate_semester failed or not found, falling back to client-side updates', error);
                // Fallback for when the RPC is not deployed yet
                
                // Deactivate all semesters for this user
                await supabase.from('semesters').update({ is_active: false }).eq('user_id', user.id);
                // Activate the target semester
                await supabase.from('semesters').update({ is_active: true }).eq('id', semesterId);
                
                // Deactivate all years for this user
                await supabase.from('academic_years').update({ is_active: false }).eq('user_id', user.id);
                // Activate the target year
                await supabase.from('academic_years').update({ is_active: true }).eq('id', yearId);
            }

            toast.success('Semester aktif diperbarui.');
            fetchData();
            // Force reload to update app context state widely
            window.location.reload();
        } catch (error) {
            console.error('Error activating semester:', error);
            toast.error('Gagal mengaktifkan semester.');
        }
    };

    const handleToggleLock = async (semester: SemesterRow) => {
        try {
            const { error } = await supabase
                .from('semesters')
                .update({ is_locked: !semester.is_locked })
                .eq('id', semester.id);

            if (error) throw error;
            toast.success(semester.is_locked ? 'Semester dibuka.' : 'Semester dikunci.');
            fetchData();
        } catch (error) {
            console.error(error);
            toast.error('Gagal mengubah status kunci.');
        }
    };

    const handleDeleteYear = async (yearId: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus tahun ajaran ini beserta semua semesternya?')) return;

        try {
            const result = await softDelete('academic_years', yearId);
            if (!result.success) throw new Error(result.error);
            toast.success('Tahun ajaran dihapus.');
            fetchData();
        } catch (error) {
            console.error('Error deleting year:', error);
            toast.error('Gagal menghapus tahun ajaran.');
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
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="primary"
                        onClick={() => setIsPromotionModalOpen(true)}
                        className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                    >
                        <Shuffle className="w-4 h-4 mr-2" />
                        Kenaikan Kelas & Musyawarah
                    </Button>
                    <Button onClick={() => setCreatingYear(!creatingYear)} className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150">
                        <PlusIcon className="w-4 h-4 mr-2" />
                        Buat Tahun Ajaran
                    </Button>
                </div>
            </div>

            {creatingYear && (
                <div className="mb-6 p-4 sm:p-5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 animate-fade-in">
                    <h4 className="font-semibold mb-3">Tahun Ajaran Baru</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                        <div>
                            <label htmlFor="new-year-name" className="block text-sm font-medium mb-1">Nama (contoh: 2024/2025)</label>
                            <input
                                id="new-year-name"
                                type="text"
                                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearName}
                                onChange={e => setNewYearName(e.target.value)}
                                placeholder="2024/2025"
                                aria-label="Nama Tahun Ajaran"
                            />
                        </div>
                        <div>
                            <label htmlFor="new-year-start" className="block text-sm font-medium mb-1">Mulai</label>
                            <input
                                id="new-year-start"
                                type="date"
                                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearStart}
                                onChange={e => setNewYearStart(e.target.value)}
                                aria-label="Tanggal Mulai Tahun Ajaran"
                            />
                        </div>
                        <div>
                            <label htmlFor="new-year-end" className="block text-sm font-medium mb-1">Selesai</label>
                            <input
                                id="new-year-end"
                                type="date"
                                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-sm"
                                value={newYearEnd}
                                onChange={e => setNewYearEnd(e.target.value)}
                                aria-label="Tanggal Selesai Tahun Ajaran"
                            />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setCreatingYear(false)} className="min-h-[44px] px-6 rounded-xl cursor-pointer active:scale-95 transition-all duration-150">Batal</Button>
                        <Button onClick={handleCreateYear} className="min-h-[44px] px-6 rounded-xl cursor-pointer active:scale-95 transition-all duration-150">Simpan</Button>
                    </div>
                </div>
            )}

            <div className="space-y-4">
                {years.length === 0 ? (
                    <div className="text-center py-8 text-gray-400">
                        {loading ? 'Sedang sinkronisasi data...' : 'Belum ada data tahun ajaran.'}
                        {!loading && (
                            <div className="mt-2">
                                <Button variant="outline" size="sm" onClick={() => fetchData()}>
                                    Muat Ulang
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    years.map(year => (
                        <div key={year.id} className={`border rounded-xl transition-all ${year.is_active ? 'border-brand-200 bg-brand-50/30 dark:border-brand-900/50 dark:bg-brand-900/10' : 'border-slate-200 dark:border-slate-700'}`}>
                            <div
                                className="flex items-center justify-between p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                                onClick={() => toggleYearExpand(year.id)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleYearExpand(year.id); } }}
                                aria-expanded={expandedYears.has(year.id)}
                            >
                                <div className="flex items-center gap-3">
                                    {expandedYears.has(year.id) ? <ChevronDownIcon className="w-5 h-5 text-gray-400" /> : <ChevronRightIcon className="w-5 h-5 text-gray-400" />}
                                    <div>
                                        <h3 className="font-bold text-lg flex items-center gap-2">
                                            {year.name}
                                            {year.is_active && <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-xs dark:bg-brand-900 dark:text-brand-300">Aktif</span>}
                                        </h3>
                                        <p className="text-sm text-gray-500">
                                            {new Date(year.start_date).toLocaleDateString('id-ID')} - {new Date(year.end_date).toLocaleDateString('id-ID')}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {!year.is_active && (
                                        <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); handleDeleteYear(year.id); }} aria-label={`Hapus tahun ajaran ${year.name}`} className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                                            <TrashIcon className="w-4 h-4" />
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {expandedYears.has(year.id) && (
                                <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 rounded-b-xl">
                                    {year.semesters && year.semesters.length > 0 ? (
                                        <div className="grid gap-3">
                                            {year.semesters.map(sem => (
                                                <div key={sem.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                                                    <div className="flex items-center gap-3">
                                                        <CalendarIcon className={`w-5 h-5 ${sem.is_active ? 'text-green-500' : 'text-gray-400'}`} />
                                                        <div>
                                                            <p className="font-medium">Semester {sem.semester_number} ({sem.name})</p>
                                                            <p className="text-xs text-gray-500">
                                                                {new Date(sem.start_date).toLocaleDateString('id-ID')} - {new Date(sem.end_date).toLocaleDateString('id-ID')}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                         {sem.is_locked ? (
                                                             <div className="flex items-center gap-1.5 text-amber-600 text-xs font-semibold mr-1 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-lg border border-amber-200/60 dark:border-amber-800/40">
                                                                 <LockIcon className="w-3.5 h-3.5" /> Terkunci
                                                             </div>
                                                         ) : null}

                                                         <Button
                                                             variant="ghost"
                                                             size="sm"
                                                             onClick={() => handleToggleLock(sem)}
                                                             title={sem.is_locked ? "Buka Kunci" : "Kunci Semester"}
                                                             aria-label={sem.is_locked ? "Buka Kunci Semester" : "Kunci Semester"}
                                                             className="w-11 h-11 p-0 flex items-center justify-center rounded-xl cursor-pointer active:scale-90 transition-transform"
                                                         >
                                                             {sem.is_locked ? <LockIcon className="w-4 h-4 text-amber-500" /> : <LockIcon className="w-4 h-4 text-gray-400" />}
                                                         </Button>

                                                         {sem.is_active ? (
                                                             <span className="flex items-center gap-1 px-3 py-1.5 bg-green-100 text-green-700 rounded-lg text-xs font-semibold dark:bg-green-900/30 dark:text-green-400">
                                                                 <CheckCircleIcon className="w-4 h-4" /> Aktif
                                                             </span>
                                                         ) : (
                                                             <Button
                                                                 variant="primary"
                                                                 size="sm"
                                                                 onClick={() => handleActivateSemester(sem.id, year.id)}
                                                                 className="min-h-[38px] px-3.5 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                                             >
                                                                 Aktifkan
                                                             </Button>
                                                         )}
                                                     </div>
                                                 </div>
                                             ))}
                                         </div>
                                     ) : (
                                         <div className="text-center py-4">
                                             <p className="text-gray-500 mb-3 text-sm">Belum ada daftar semester untuk tahun ajaran ini.</p>
                                             <Button 
                                                 variant="primary" 
                                                 size="sm" 
                                                 onClick={() => {
                                                     createDefaultSemesters(year.id, year.start_date).then(() => fetchData());
                                                 }}
                                                 className="min-h-[44px] px-4 rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                             >
                                                 Buat Semester Ganjil & Genap
                                             </Button>
                                         </div>
                                     )}
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl text-sm text-blue-800 dark:text-blue-300 flex gap-2 items-start">
                <AlertCircleIcon className="w-5 h-5 shrink-0 mt-0.5" />
                <p>
                    <strong>Tips:</strong> Mengaktifkan semester akan otomatis mengubah semester aktif di seluruh aplikasi.
                    Data yang ditampilkan secara default akan mengikuti semester aktif ini.
                    Mengunci semester akan mencegah perubahan data pada semester tersebut.
                </p>
            </div>

            <GradePromotionModal
                isOpen={isPromotionModalOpen}
                onClose={() => setIsPromotionModalOpen(false)}
                academicYears={years}
                onRequestCreateAcademicYear={(suggested) => {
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
