/**
 * Pusat Pemulihan Data (Data Recovery Center)
 * 
 * Central page for data recovery operations:
 * - Quick stats from deletion audit
 * - Links to Sampah and Riwayat
 * - Backup download/upload
 * - Recent deletion history
 */

import React, { useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../hooks/useToast';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { isLeadershipRole } from '../navigation/menuRegistry';
import TrashPage from './TrashPage';
import ActionHistoryPage from './ActionHistoryPage';
import {
    Database,
    Trash2,
    History,
    Download,
    Upload,
    Loader2,
    AlertTriangle,
    Clock,
    CheckCircle2,
    ArrowRight,
    Shield,
    HardDrive,
    FileText,
    Users,
    BookOpen,
    ClipboardCheck,
    Award,
    GraduationCap,
    Calendar,
    MessageSquare,
    School,
    Megaphone,
    Settings,
    FolderKanban,
    BookMarked,
    RefreshCw,
} from 'lucide-react';
import { getDeletionAuditStats } from '../../services/DeletionAuditService';
import { ALL_SOFT_DELETE_ENTITIES } from '../../services/SoftDeleteService';
import { exportBackup, importBackup, downloadBackup, validateBackup } from '../../services/backupService';
import { supabase } from '../../services/supabase';

const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

type PemulihanTab = 'trash' | 'history' | 'backup';

const PEMULIHAN_TABS: { id: PemulihanTab; label: string }[] = [
    { id: 'trash', label: 'Tempat Sampah' },
    { id: 'history', label: 'Riwayat Aksi' },
    { id: 'backup', label: 'Cadangan & Pemulihan' },
];

// Backup history component
const BackupHistorySection: React.FC<{ userId?: string }> = ({ userId }) => {
    const {
        data: backupRuns,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: ['backup-runs', userId],
        queryFn: async () => {
            const { data, error: queryError } = await (supabase as any)
                .from('backup_runs')
                .select('*')
                .order('started_at', { ascending: false })
                .limit(10);
            if (queryError) throw new Error(queryError.message || 'Gagal memuat riwayat backup');
            return (data as any[]) ?? [];
        },
        enabled: !!userId,
        staleTime: 60000,
    });

    if (isLoading) {
        return (
            <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                    <HardDrive className="w-5 h-5 text-brand-500" aria-hidden="true" />
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Riwayat Backup Otomatis</h2>
                </div>
                <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-16 bg-slate-100 dark:bg-slate-700 rounded-xl animate-pulse" />
                    ))}
                </div>
            </div>
        );
    }

    if (isError) {
        return (
            <div
                role="alert"
                className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-red-200 dark:border-red-500/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
                <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                        <h2 className="text-base font-semibold text-red-800 dark:text-red-300">Gagal memuat riwayat backup</h2>
                        <p className="text-sm text-red-700 dark:text-red-400">
                            {error instanceof Error ? error.message : 'Terjadi kesalahan saat mengambil data backup.'}
                        </p>
                    </div>
                </div>
                <Button
                    variant="outline"
                    onClick={() => refetch()}
                    className="min-h-[44px] border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Coba Lagi
                </Button>
            </div>
        );
    }

    if (!backupRuns || backupRuns.length === 0) {
        return null;
    }

    return (
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
                <HardDrive className="w-5 h-5 text-brand-500" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Riwayat Backup Otomatis</h2>
            </div>
            <div className="space-y-3">
                {backupRuns.map((run: Record<string, unknown>) => {
                    const status = run.status as string;
                    const isSuccess = status === 'success';
                    const isRunning = status === 'running';
                    return (
                        <div
                            key={run.id as string}
                            className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-700/30 border border-slate-100 dark:border-slate-700"
                        >
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isSuccess ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : isRunning ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-red-500/10 text-red-700 dark:text-red-400'}`} aria-hidden="true">
                                {isSuccess ? <CheckCircle2 className="w-4 h-4" /> : isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                    {run.backup_key ? String(run.backup_key).split('/').pop() : 'Backup'}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                    {formatRelativeTime(run.started_at as string)}
                                    {(run.total_rows as number) > 0 && ` • ${(run.total_rows as number).toLocaleString('id-ID')} rows`}
                                    {(run.size_bytes as number) > 0 && ` • ${((run.size_bytes as number) / 1024).toFixed(1)} KB`}
                                </p>
                            </div>
                            <span className={`px-2 py-1 text-xs font-medium rounded-full ${isSuccess ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : isRunning ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-red-500/10 text-red-700 dark:text-red-400'}`}>
                                {isSuccess ? 'Berhasil' : isRunning ? 'Berjalan' : 'Gagal'}
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// Entity config for table labels
const tableLabels: Record<string, { label: string; icon: React.ReactNode }> = {
    students: { label: 'Siswa', icon: <Users className="w-4 h-4" /> },
    classes: { label: 'Kelas', icon: <BookOpen className="w-4 h-4" /> },
    attendance: { label: 'Absensi', icon: <ClipboardCheck className="w-4 h-4" /> },
    tasks: { label: 'Tugas', icon: <FileText className="w-4 h-4" /> },
    violations: { label: 'Pelanggaran', icon: <AlertTriangle className="w-4 h-4" /> },
    quiz_points: { label: 'Poin Kuis', icon: <Award className="w-4 h-4" /> },
    academic_records: { label: 'Nilai Akademik', icon: <GraduationCap className="w-4 h-4" /> },
    reports: { label: 'Laporan', icon: <FileText className="w-4 h-4" /> },
    schedules: { label: 'Jadwal', icon: <Calendar className="w-4 h-4" /> },
    communications: { label: 'Komunikasi', icon: <MessageSquare className="w-4 h-4" /> },
    homework: { label: 'PR', icon: <BookMarked className="w-4 h-4" /> },
    extracurriculars: { label: 'Ekstrakurikuler', icon: <FolderKanban className="w-4 h-4" /> },
    student_extracurriculars: { label: 'Siswa Ekskul', icon: <Users className="w-4 h-4" /> },
    student_achievements: { label: 'Prestasi', icon: <Award className="w-4 h-4" /> },
    student_development_analyses: { label: 'Analisis Perkembangan', icon: <GraduationCap className="w-4 h-4" /> },
    attitude_records: { label: 'Catatan Sikap', icon: <Shield className="w-4 h-4" /> },
    ph_schedules: { label: 'Jadwal PH', icon: <Calendar className="w-4 h-4" /> },
    school_info: { label: 'Info Sekolah', icon: <School className="w-4 h-4" /> },
    announcements: { label: 'Pengumuman', icon: <Megaphone className="w-4 h-4" /> },
    academic_years: { label: 'Tahun Ajaran', icon: <Calendar className="w-4 h-4" /> },
    semesters: { label: 'Semester', icon: <Calendar className="w-4 h-4" /> },
    user_settings: { label: 'Pengaturan User', icon: <Settings className="w-4 h-4" /> },
    teacher_class_assignments: { label: 'Guru-Kelas', icon: <Users className="w-4 h-4" /> },
    user_roles: { label: 'Role User', icon: <Shield className="w-4 h-4" /> },
    extracurricular_attendance: { label: 'Absensi Ekskul', icon: <ClipboardCheck className="w-4 h-4" /> },
    extracurricular_grades: { label: 'Nilai Ekskul', icon: <Award className="w-4 h-4" /> },
    extracurricular_students: { label: 'Siswa Ekskul', icon: <Users className="w-4 h-4" /> },
};

function formatRelativeTime(dateStr: string): string {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Baru saja';
    if (diffMins < 60) return `${diffMins} menit lalu`;
    if (diffHours < 24) return `${diffHours} jam lalu`;
    if (diffDays < 7) return `${diffDays} hari lalu`;
    return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

const PemulihanPage: React.FC = () => {
    const { session, userRole } = useAuth();
    const toast = useToast();
    const [searchParams, setSearchParams] = useSearchParams();
    const queryClient = useQueryClient();

    const userId = session?.user?.id;
    const isReadOnly = isLeadershipRole(userRole) || userRole === 'viewer';

    const rawTab = searchParams.get('tab');
    const activeTab: PemulihanTab =
        rawTab === 'history' || rawTab === 'backup' || rawTab === 'trash' ? rawTab : 'trash';

    const tabRefs = useRef<Partial<Record<PemulihanTab, HTMLButtonElement | null>>>({});

    const [showImportModal, setShowImportModal] = useState(false);
    const [importFile, setImportFile] = useState<File | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const resetImportState = () => {
        setImportFile(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const closeImportModal = () => {
        if (importBackupMutation.isPending) return;
        setShowImportModal(false);
        resetImportState();
    };

    // Fetch deletion audit stats
    const {
        data: auditStats,
        isLoading: statsLoading,
        isError: statsError,
        error: statsErrorObj,
        refetch: refetchStats,
    } = useQuery({
        queryKey: ['deletion-audit-stats', userId],
        queryFn: () => getDeletionAuditStats(userId),
        enabled: !!userId,
        staleTime: 60000,
    });

    // Fetch recent deletions scoped by current user
    const {
        data: recentDeletions,
        isError: recentError,
        error: recentErrorObj,
        refetch: refetchRecent,
    } = useQuery({
        queryKey: ['deletion-audit-recent', userId],
        queryFn: async () => {
            if (!userId) return [];
            const { data, error } = await supabase
                .from('deletion_audit')
                .select('*')
                .eq('deleted_by', userId)
                .order('deleted_at', { ascending: false })
                .limit(10);
            if (error) throw new Error(error.message || 'Gagal memuat penghapusan terbaru');
            return data ?? [];
        },
        enabled: !!userId,
        staleTime: 60000,
    });

    // Download backup mutation
    const downloadBackupMutation = useMutation({
        mutationFn: async () => {
            if (!userId) throw new Error('Pengguna belum terautentikasi');
            return exportBackup(userId);
        },
        onSuccess: (blob) => {
            downloadBackup(blob);
            toast.success('Backup berhasil diunduh');
        },
        onError: (err) => {
            toast.error(err instanceof Error ? err.message : 'Gagal mengunduh backup');
        },
    });

    // Import backup mutation with size cap & validateBackup check
    const importBackupMutation = useMutation({
        mutationFn: async (file: File) => {
            if (!userId) throw new Error('Pengguna belum terautentikasi');
            if (isReadOnly) throw new Error('Akun Anda berada dalam mode hanya-baca');
            if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
                throw new Error('Ukuran file backup melebihi batas maksimal 25 MB');
            }

            let parsed: unknown;
            try {
                const rawText = await file.text();
                parsed = JSON.parse(rawText);
            } catch {
                throw new Error('Format file backup tidak valid (gagal membaca JSON)');
            }

            const validation = validateBackup(parsed);
            if (!validation.isValid) {
                throw new Error(
                    validation.errors.length > 0
                        ? `File backup tidak valid: ${validation.errors.join('; ')}`
                        : 'File backup tidak valid'
                );
            }

            return importBackup(file, userId);
        },
        onSuccess: () => {
            toast.success('Backup berhasil diimpor');
            setShowImportModal(false);
            resetImportState();
            queryClient.invalidateQueries({ queryKey: ['deletion-audit-stats'] });
            queryClient.invalidateQueries({ queryKey: ['deletion-audit-recent'] });
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            for (const entity of ALL_SOFT_DELETE_ENTITIES) {
                queryClient.invalidateQueries({ queryKey: [entity] });
            }
        },
        onError: (err) => {
            toast.error(err instanceof Error ? err.message : 'Gagal mengimpor backup');
        },
    });

    const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        let nextIndex: number | null = null;
        if (e.key === 'ArrowRight') {
            nextIndex = (currentIndex + 1) % PEMULIHAN_TABS.length;
        } else if (e.key === 'ArrowLeft') {
            nextIndex = (currentIndex - 1 + PEMULIHAN_TABS.length) % PEMULIHAN_TABS.length;
        } else if (e.key === 'Home') {
            nextIndex = 0;
        } else if (e.key === 'End') {
            nextIndex = PEMULIHAN_TABS.length - 1;
        }

        if (nextIndex !== null) {
            e.preventDefault();
            const nextTab = PEMULIHAN_TABS[nextIndex].id;
            setSearchParams({ tab: nextTab });
            tabRefs.current[nextTab]?.focus();
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        // Reset input value so the same file can be re-selected later
        e.target.value = '';
        if (!file) return;

        if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
            toast.error('Ukuran file backup melebihi batas maksimal 25 MB');
            setImportFile(null);
            return;
        }

        setImportFile(file);
    };

    // Calculate stats
    const totalDeleted = auditStats?.totalDeleted ?? 0;
    const totalRestored = auditStats?.totalRestored ?? 0;
    const pendingRestore = Math.max(0, totalDeleted - totalRestored);
    const perTableEntries = Object.entries(auditStats?.perTable ?? {});

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
            <div className="p-4 md:p-6 lg:p-8 space-y-6 w-full pb-24 lg:pb-6 max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-600 flex items-center justify-center shadow-lg shadow-blue-500/20" aria-hidden="true">
                                <Database className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
                                    Pusat Pemulihan & Audit Log
                                </h1>
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    Kelola tempat sampah, riwayat aksi user, serta cadangan & pemulihan data
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* WAI-ARIA Tab Navigation Pill */}
                <div
                    role="tablist"
                    aria-label="Navigasi pusat pemulihan dan audit"
                    className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-200/70 dark:bg-slate-800/70 backdrop-blur-md rounded-2xl w-fit border border-slate-300/40 dark:border-slate-700/40"
                >
                    {PEMULIHAN_TABS.map((tab, index) => {
                        const isSelected = activeTab === tab.id;
                        const icon =
                            tab.id === 'trash' ? <Trash2 className="w-4 h-4" aria-hidden="true" /> :
                            tab.id === 'history' ? <History className="w-4 h-4" aria-hidden="true" /> :
                            <HardDrive className="w-4 h-4" aria-hidden="true" />;
                        const activeColor =
                            tab.id === 'trash'
                                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-md'
                                : tab.id === 'history'
                                    ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-md'
                                    : 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-md';
                        return (
                            <button
                                key={tab.id}
                                ref={(el) => { tabRefs.current[tab.id] = el; }}
                                type="button"
                                role="tab"
                                id={`tab-${tab.id}`}
                                aria-selected={isSelected}
                                aria-controls={`panel-${tab.id}`}
                                tabIndex={isSelected ? 0 : -1}
                                onClick={() => setSearchParams({ tab: tab.id })}
                                onKeyDown={(e) => handleTabKeyDown(e, index)}
                                className={`px-3.5 sm:px-4 py-2 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-all duration-150 flex items-center gap-2 cursor-pointer active:scale-95 focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                                    isSelected
                                        ? activeColor
                                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                }`}
                            >
                                {icon}
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Tab Panel */}
                <div
                    role="tabpanel"
                    id={`panel-${activeTab}`}
                    aria-labelledby={`tab-${activeTab}`}
                    tabIndex={0}
                    className="space-y-6 focus:outline-none"
                >
                    {activeTab === 'trash' ? (
                        <TrashPage embedded />
                    ) : activeTab === 'history' ? (
                        <ActionHistoryPage embedded />
                    ) : (
                        <>
                            {/* Read-only notice */}
                            {isReadOnly && (
                                <div className="flex items-center gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                                    <Shield className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0" aria-hidden="true" />
                                    <p className="text-sm text-amber-800 dark:text-amber-300">
                                        Mode hanya-baca: Import backup dan aksi destruktif dinonaktifkan untuk peran Anda.
                                    </p>
                                </div>
                            )}

                            {/* Stats Error Banner */}
                            {statsError && (
                                <div
                                    role="alert"
                                    className="p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                >
                                    <div className="flex items-start gap-3">
                                        <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                                        <div>
                                            <p className="font-semibold text-red-800 dark:text-red-300">Gagal memuat statistik penghapusan</p>
                                            <p className="text-sm text-red-700 dark:text-red-400">
                                                {statsErrorObj instanceof Error ? statsErrorObj.message : 'Terjadi kesalahan saat mengambil statistik.'}
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        variant="outline"
                                        onClick={() => refetchStats()}
                                        className="min-h-[44px] border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/20"
                                    >
                                        <RefreshCw className="w-4 h-4 mr-2" />
                                        Coba Lagi
                                    </Button>
                                </div>
                            )}

                            {/* Stats Cards */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center" aria-hidden="true">
                                            <Trash2 className="w-5 h-5 text-red-700 dark:text-red-400" />
                                        </div>
                                        <div>
                                            {statsLoading ? (
                                                <div className="h-8 w-12 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
                                            ) : (
                                                <p className="text-2xl font-bold text-slate-900 dark:text-white">{totalDeleted}</p>
                                            )}
                                            <p className="text-xs text-slate-600 dark:text-slate-300">Total Dihapus</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center" aria-hidden="true">
                                            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                                        </div>
                                        <div>
                                            {statsLoading ? (
                                                <div className="h-8 w-12 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
                                            ) : (
                                                <p className="text-2xl font-bold text-slate-900 dark:text-white">{totalRestored}</p>
                                            )}
                                            <p className="text-xs text-slate-600 dark:text-slate-300">Dipulihkan</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center" aria-hidden="true">
                                            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                                        </div>
                                        <div>
                                            {statsLoading ? (
                                                <div className="h-8 w-12 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
                                            ) : (
                                                <p className="text-2xl font-bold text-slate-900 dark:text-white">{pendingRestore}</p>
                                            )}
                                            <p className="text-xs text-slate-600 dark:text-slate-300">Di Tempat Sampah</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center" aria-hidden="true">
                                            <HardDrive className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                                        </div>
                                        <div>
                                            <p className="text-2xl font-bold text-slate-900 dark:text-white">
                                                {perTableEntries.length}
                                            </p>
                                            <p className="text-xs text-slate-600 dark:text-slate-300">Tabel Terdampak</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Quick Navigation Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <button
                                    type="button"
                                    onClick={() => setSearchParams({ tab: 'trash' })}
                                    className="min-h-[44px] flex items-center gap-4 p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-md transition-all group text-left cursor-pointer active:scale-[0.98]"
                                >
                                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 flex items-center justify-center group-hover:scale-110 transition-transform" aria-hidden="true">
                                        <Trash2 className="w-6 h-6 text-white" />
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="font-semibold text-slate-900 dark:text-white">Sampah</h3>
                                        <p className="text-sm text-slate-600 dark:text-slate-400">
                                            Lihat, pulihkan, atau hapus permanen data yang dihapus
                                        </p>
                                    </div>
                                    <ArrowRight className="w-5 h-5 text-slate-500 dark:text-slate-400 group-hover:text-brand-500 transition-colors" aria-hidden="true" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setSearchParams({ tab: 'history' })}
                                    className="min-h-[44px] flex items-center gap-4 p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-md transition-all group text-left cursor-pointer active:scale-[0.98]"
                                >
                                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-brand-600 to-brand-700 flex items-center justify-center group-hover:scale-110 transition-transform" aria-hidden="true">
                                        <History className="w-6 h-6 text-white" />
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="font-semibold text-slate-900 dark:text-white">Riwayat Aksi</h3>
                                        <p className="text-sm text-slate-600 dark:text-slate-400">
                                            Lihat semua aksi yang dilakukan dan lakukan undo jika diperlukan
                                        </p>
                                    </div>
                                    <ArrowRight className="w-5 h-5 text-slate-500 dark:text-slate-400 group-hover:text-brand-500 transition-colors" aria-hidden="true" />
                                </button>
                            </div>

                            {/* Backup Actions */}
                            <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-sm">
                                <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                    <HardDrive className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                                    Backup & Restore
                                </h2>
                                <div className="flex flex-col sm:flex-row gap-3">
                                    <Button
                                        onClick={() => downloadBackupMutation.mutate()}
                                        disabled={downloadBackupMutation.isPending || importBackupMutation.isPending || !userId}
                                        className="min-h-[44px] px-6 rounded-xl flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                    >
                                        {downloadBackupMutation.isPending ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <Download className="w-4 h-4" />
                                        )}
                                        Unduh Backup
                                    </Button>
                                    {!isReadOnly && (
                                        <Button
                                            onClick={() => setShowImportModal(true)}
                                            disabled={downloadBackupMutation.isPending || importBackupMutation.isPending || !userId}
                                            variant="outline"
                                            className="min-h-[44px] px-6 rounded-xl flex items-center justify-center gap-2 font-medium cursor-pointer active:scale-95 transition-all duration-150"
                                        >
                                            <Upload className="w-4 h-4" />
                                            Import Backup
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {/* Per-Table Breakdown */}
                            {perTableEntries.length > 0 && (
                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                        <Database className="w-5 h-5 text-brand-500" aria-hidden="true" />
                                        Breakdown per Tabel
                                    </h2>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm" aria-label="Tabel rincian pemulihan data per tabel">
                                            <thead>
                                                <tr className="border-b border-slate-200 dark:border-slate-700">
                                                    <th className="text-left py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">Tabel</th>
                                                    <th className="text-right py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">Dihapus</th>
                                                    <th className="text-right py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">Dipulihkan</th>
                                                    <th className="text-right py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">Sisa</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {perTableEntries.map(([table, stats]) => {
                                                    const cfg = tableLabels[table] ?? { label: table, icon: <Database className="w-4 h-4" /> };
                                                    const remaining = Math.max(0, stats.deleted - stats.restored);
                                                    return (
                                                        <tr key={table} className="border-b border-slate-100 dark:border-slate-700/50 hover:bg-slate-50 dark:hover:bg-slate-700/30">
                                                            <td className="py-3 px-4 flex items-center gap-2 text-slate-900 dark:text-white">
                                                                <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">{cfg.icon}</span>
                                                                {cfg.label}
                                                            </td>
                                                            <td className="py-3 px-4 text-right text-red-700 dark:text-red-400 font-medium">{stats.deleted}</td>
                                                            <td className="py-3 px-4 text-right text-emerald-700 dark:text-emerald-400 font-medium">{stats.restored}</td>
                                                            <td className="py-3 px-4 text-right text-amber-700 dark:text-amber-400 font-medium">{remaining}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Recent Deletions Error */}
                            {recentError && (
                                <div
                                    role="alert"
                                    className="p-4 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                >
                                    <div className="flex items-start gap-3">
                                        <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                                        <div>
                                            <p className="font-semibold text-red-800 dark:text-red-300">Gagal memuat penghapusan terbaru</p>
                                            <p className="text-sm text-red-700 dark:text-red-400">
                                                {recentErrorObj instanceof Error ? recentErrorObj.message : 'Terjadi kesalahan saat mengambil log penghapusan.'}
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        variant="outline"
                                        onClick={() => refetchRecent()}
                                        className="min-h-[44px] border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/20"
                                    >
                                        <RefreshCw className="w-4 h-4 mr-2" />
                                        Coba Lagi
                                    </Button>
                                </div>
                            )}

                            {/* Recent Deletions */}
                            {!recentError && recentDeletions && recentDeletions.length > 0 && (
                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 shadow-sm">
                                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                        <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                        Penghapusan Terbaru
                                    </h2>
                                    <div className="space-y-3">
                                        {recentDeletions.map((record) => {
                                            const cfg = tableLabels[record.table_name] ?? { label: record.table_name, icon: <Database className="w-4 h-4" /> };
                                            const isRestored = !!record.restored_at;
                                            return (
                                                <div
                                                    key={record.id}
                                                    className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-700/30 border border-slate-100 dark:border-slate-700"
                                                >
                                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isRestored ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'bg-red-500/10 text-red-700 dark:text-red-400'}`} aria-hidden="true">
                                                        {isRestored ? <CheckCircle2 className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                                            {cfg.label} — <span className="text-slate-600 dark:text-slate-300 font-mono text-xs">{String(record.record_id).slice(0, 8)}</span>
                                                        </p>
                                                        <p className="text-xs text-slate-600 dark:text-slate-300">
                                                            {formatRelativeTime(record.deleted_at)}
                                                            {isRestored && ' • Dipulihkan'}
                                                        </p>
                                                    </div>
                                                    {isRestored ? (
                                                        <span className="px-2 py-1 text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 rounded-full">Dipulihkan</span>
                                                    ) : (
                                                        <span className="px-2 py-1 text-xs font-medium bg-red-500/10 text-red-700 dark:text-red-400 rounded-full">Dihapus</span>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Backup History */}
                            <BackupHistorySection userId={userId} />

                            {/* Info Card */}
                            <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/20">
                                <div className="flex items-start gap-3">
                                    <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" aria-hidden="true" />
                                    <div className="text-sm text-slate-700 dark:text-slate-300">
                                        <p className="font-medium text-slate-900 dark:text-white mb-1">Tentang Pemulihan Data</p>
                                        <p>
                                            Data yang dihapus akan masuk ke Sampah dan disimpan selama 30 hari sebelum dihapus permanen.
                                            Anda dapat memulihkan data kapan saja selama masih dalam periode tersebut.
                                            Backup otomatis berjalan setiap hari jam 02:00 WIB ke Cloudflare R2 dengan retensi 30 hari.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Import Modal */}
            <Modal
                isOpen={showImportModal && !isReadOnly}
                onClose={closeImportModal}
                title="Import Backup"
                icon={<Upload className="w-5 h-5 text-blue-600 dark:text-blue-400" />}
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Pilih file backup JSON yang ingin diimport (maksimal 25 MB). Data akan divalidasi sebelum ditambahkan ke database.
                    </p>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json"
                        className="hidden"
                        onChange={handleFileChange}
                        aria-label="Pilih file backup JSON"
                    />
                    <button
                        type="button"
                        disabled={importBackupMutation.isPending}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[120px] border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl p-6 text-center hover:border-blue-500 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {importFile ? (
                            <div className="flex flex-col items-center justify-center gap-1 text-slate-900 dark:text-white">
                                <div className="flex items-center gap-2">
                                    <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                                    <span className="font-medium break-all">{importFile.name}</span>
                                </div>
                                <span className="text-xs text-slate-600 dark:text-slate-300">
                                    {(importFile.size / 1024).toFixed(1)} KB • Klik untuk mengganti file
                                </span>
                            </div>
                        ) : (
                            <div className="text-slate-600 dark:text-slate-300">
                                <Upload className="w-8 h-8 mx-auto mb-2 opacity-70" aria-hidden="true" />
                                <p className="text-sm font-medium">Klik atau tekan Enter untuk memilih file backup</p>
                                <p className="text-xs mt-1">Format: .json (maks. 25 MB)</p>
                            </div>
                        )}
                    </button>

                    <div className="flex justify-end gap-3 pt-2">
                        <Button
                            variant="ghost"
                            disabled={importBackupMutation.isPending}
                            onClick={closeImportModal}
                            className="min-h-[44px]"
                        >
                            Batal
                        </Button>
                        <Button
                            onClick={() => {
                                if (importFile) importBackupMutation.mutate(importFile);
                            }}
                            disabled={!importFile || importBackupMutation.isPending}
                            className="min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            {importBackupMutation.isPending && (
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            )}
                            Import Sekarang
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};

export default PemulihanPage;
