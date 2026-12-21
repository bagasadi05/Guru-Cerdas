import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users,
    UserCog,
    BookOpen,
    GraduationCap,
    Calendar,
    BarChart3,
    Clock,
    Megaphone,
    Settings,
    Database,
    Activity,
    UserCheck,
    AlertCircle,
} from 'lucide-react';
import { SystemStats, TabType, StatCard } from './index';

interface OverviewTabProps {
    stats: SystemStats;
    statsLoading: boolean;
    loading?: boolean;
    error?: string | null;
    onTabChange: (tab: TabType) => void;
}

/**
 * Overview Tab Component for Admin Dashboard
 * Displays system statistics, role distribution, and quick actions
 */
export const OverviewTab: React.FC<OverviewTabProps> = ({
    stats,
    statsLoading,
    loading,
    error,
    onTabChange,
}) => {
    const navigate = useNavigate();
    const isLoading = loading ?? statsLoading;
    const formatCount = (value: number) => value.toLocaleString('id-ID');

    return (
        <div className="space-y-6">
            {error && (
                <div
                    role="alert"
                    className="flex items-center gap-3 p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-800 dark:text-red-300 text-sm"
                >
                    <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
                    <span>Gagal memuat ringkasan statistik: {error}</span>
                </div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <StatCard
                    icon={<Users size={20} />}
                    label="Total Pengguna"
                    value={stats.totalUsers}
                    color="indigo"
                    loading={isLoading}
                />
                <StatCard
                    icon={<BookOpen size={20} />}
                    label="Kelas"
                    value={stats.totalClasses}
                    color="blue"
                    loading={isLoading}
                />
                <StatCard
                    icon={<GraduationCap size={20} />}
                    label="Siswa"
                    value={stats.totalStudents}
                    color="green"
                    loading={isLoading}
                />
                <StatCard
                    icon={<Calendar size={20} />}
                    label="Absensi"
                    value={stats.totalAttendance}
                    color="orange"
                    loading={isLoading}
                />
                <StatCard
                    icon={<BarChart3 size={20} />}
                    label="Nilai"
                    value={stats.totalGrades}
                    color="purple"
                    loading={isLoading}
                />
                <StatCard
                    icon={<Clock size={20} />}
                    label="Tugas"
                    value={stats.totalTasks}
                    color="pink"
                    loading={isLoading}
                />
            </div>

            {/* Role Distribution */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <Activity size={20} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Distribusi Peran Pengguna
                </h3>
                <div className="grid grid-cols-3 gap-4">
                    <div className="text-center p-4 bg-purple-50 dark:bg-purple-900/20 rounded-xl">
                        {isLoading ? (
                            <div className="h-9 w-16 mx-auto rounded-lg bg-purple-200/70 dark:bg-purple-800/40 animate-pulse mb-1" />
                        ) : (
                            <p className="text-3xl font-bold text-purple-700 dark:text-purple-300">
                                {formatCount(stats.admins)}
                            </p>
                        )}
                        <p className="text-sm font-medium text-purple-800 dark:text-purple-200">Admin</p>
                    </div>
                    <div className="text-center p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                        {isLoading ? (
                            <div className="h-9 w-16 mx-auto rounded-lg bg-blue-200/70 dark:bg-blue-800/40 animate-pulse mb-1" />
                        ) : (
                            <p className="text-3xl font-bold text-blue-700 dark:text-blue-300">
                                {formatCount(stats.teachers)}
                            </p>
                        )}
                        <p className="text-sm font-medium text-blue-800 dark:text-blue-200">Guru</p>
                    </div>
                    <div className="text-center p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl">
                        {isLoading ? (
                            <div className="h-9 w-16 mx-auto rounded-lg bg-emerald-200/70 dark:bg-emerald-800/40 animate-pulse mb-1" />
                        ) : (
                            <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                                {formatCount(stats.students)}
                            </p>
                        )}
                        <p className="text-sm font-medium text-emerald-800 dark:text-emerald-200">Siswa</p>
                    </div>
                </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <Database size={20} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Aksi Cepat
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <button type="button"
                        onClick={() => onTabChange('users')}
                        className="p-4 min-h-[44px] bg-gray-50 dark:bg-gray-700/50 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        <UserCog size={24} className="text-gray-500 dark:text-gray-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 mb-2" aria-hidden="true" />
                        <p className="font-medium text-sm text-gray-900 dark:text-white">Kelola Pengguna</p>
                    </button>
                    <button type="button"
                        onClick={() => onTabChange('announcements')}
                        className="p-4 min-h-[44px] bg-gray-50 dark:bg-gray-700/50 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        <Megaphone size={24} className="text-gray-500 dark:text-gray-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 mb-2" aria-hidden="true" />
                        <p className="font-medium text-sm text-gray-900 dark:text-white">Pengumuman</p>
                    </button>
                    <button type="button"
                        onClick={() => onTabChange('assignments')}
                        className="p-4 min-h-[44px] bg-gray-50 dark:bg-gray-700/50 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        <UserCheck size={24} className="text-gray-500 dark:text-gray-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 mb-2" aria-hidden="true" />
                        <p className="font-medium text-sm text-gray-900 dark:text-white">Penugasan Guru</p>
                    </button>
                    <button type="button"
                        onClick={() => navigate('/analytics')}
                        className="p-4 min-h-[44px] bg-gray-50 dark:bg-gray-700/50 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        <BarChart3 size={24} className="text-gray-500 dark:text-gray-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 mb-2" aria-hidden="true" />
                        <p className="font-medium text-sm text-gray-900 dark:text-white">Analitik</p>
                    </button>
                    <button type="button"
                        onClick={() => navigate('/pengaturan')}
                        className="p-4 min-h-[44px] bg-gray-50 dark:bg-gray-700/50 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-all text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                        <Settings size={24} className="text-gray-500 dark:text-gray-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 mb-2" aria-hidden="true" />
                        <p className="font-medium text-sm text-gray-900 dark:text-white">Pengaturan</p>
                    </button>
                </div>
            </div>
        </div>
    );
};
