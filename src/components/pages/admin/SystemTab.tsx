import React from 'react';
import {
    Database,
    Server,
    Shield,
    Cpu,
    RefreshCw,
    HardDrive,
    Users,
    Trash2,
    Activity,
    TrendingUp,
    Clock,
    BarChart3,
    Loader2,
} from 'lucide-react';
import { SystemStats, SystemHealth } from './types';

type HealthStatus = 'unknown' | 'checking' | 'healthy' | 'degraded' | 'down';

interface SystemTabProps {
    systemHealth: Omit<SystemHealth, 'database' | 'api'> & {
        database: HealthStatus;
        api: HealthStatus;
    };
    checkSystemHealth: () => Promise<void>;
    stats: SystemStats;
    deletedTotal: number;
    logTotal: number;
    isChecking?: boolean;
}

const APP_VERSION: string = (import.meta.env.VITE_APP_VERSION as string | undefined) || '1.0.0';

const getHealthMeta = (status: HealthStatus) => {
    switch (status) {
        case 'healthy':
            return {
                label: 'Sehat',
                boxBg: 'bg-emerald-100 dark:bg-emerald-900/30',
                iconColor: 'text-emerald-600 dark:text-emerald-400',
                badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
                dotColor: 'bg-emerald-500',
            };
        case 'degraded':
            return {
                label: 'Lambat',
                boxBg: 'bg-amber-100 dark:bg-amber-900/30',
                iconColor: 'text-amber-600 dark:text-amber-400',
                badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
                dotColor: 'bg-amber-500',
            };
        case 'down':
            return {
                label: 'Offline',
                boxBg: 'bg-red-100 dark:bg-red-900/30',
                iconColor: 'text-red-600 dark:text-red-400',
                badgeBg: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
                dotColor: 'bg-red-500',
            };
        case 'checking':
            return {
                label: 'Memeriksa...',
                boxBg: 'bg-sky-100 dark:bg-sky-900/30',
                iconColor: 'text-sky-600 dark:text-sky-400',
                badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
                dotColor: 'bg-sky-500 animate-pulse',
            };
        case 'unknown':
        default:
            return {
                label: 'Belum Dicek',
                boxBg: 'bg-gray-100 dark:bg-gray-700',
                iconColor: 'text-gray-600 dark:text-gray-300',
                badgeBg: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
                dotColor: 'bg-gray-400',
            };
    }
};

export const SystemTab: React.FC<SystemTabProps> = ({
    systemHealth,
    checkSystemHealth,
    stats,
    deletedTotal,
    logTotal,
    isChecking = false,
}) => {
    const dbMeta = getHealthMeta(systemHealth.database);
    const apiMeta = getHealthMeta(systemHealth.api);
    const checkingNow =
        isChecking || systemHealth.database === 'checking' || systemHealth.api === 'checking';

    const totalRecords =
        stats.totalUsers +
        stats.totalClasses +
        stats.totalStudents +
        stats.totalAttendance +
        stats.totalGrades +
        stats.totalTasks;
    const distributionMax = Math.max(
        stats.totalClasses,
        stats.totalStudents,
        stats.totalAttendance,
        stats.totalGrades,
        stats.totalTasks
    );

    return (
        <div className="space-y-6">
            {/* Health Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                    <div className="flex items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${dbMeta.boxBg}`}>
                                <Database size={24} className={dbMeta.iconColor} aria-hidden="true" />
                            </div>
                            <div>
                                <p className="font-semibold text-gray-900 dark:text-white">Database</p>
                                <p className="text-xs text-gray-600 dark:text-gray-300">Supabase PostgreSQL</p>
                                <p className="text-xs text-gray-600 dark:text-gray-300">
                                    Latensi {systemHealth.databaseLatencyMs !== null ? `${systemHealth.databaseLatencyMs.toLocaleString('id-ID')} ms` : '-'}
                                </p>
                            </div>
                        </div>
                        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 ${dbMeta.badgeBg}`}>
                            <span className={`w-2 h-2 rounded-full ${dbMeta.dotColor}`} aria-hidden="true" />
                            {dbMeta.label}
                        </div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                    <div className="flex items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${apiMeta.boxBg}`}>
                                <Server size={24} className={apiMeta.iconColor} aria-hidden="true" />
                            </div>
                            <div>
                                <p className="font-semibold text-gray-900 dark:text-white">API Supabase</p>
                                <p className="text-xs text-gray-600 dark:text-gray-300">Auth dan REST</p>
                                <p className="text-xs text-gray-600 dark:text-gray-300">
                                    Latensi {systemHealth.apiLatencyMs !== null ? `${systemHealth.apiLatencyMs.toLocaleString('id-ID')} ms` : '-'}
                                </p>
                            </div>
                        </div>
                        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 ${apiMeta.badgeBg}`}>
                            <span className={`w-2 h-2 rounded-full ${apiMeta.dotColor}`} aria-hidden="true" />
                            {apiMeta.label}
                        </div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                    <div className="flex items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center shrink-0">
                                <Shield size={24} className="text-purple-600 dark:text-purple-400" aria-hidden="true" />
                            </div>
                            <div>
                                <p className="font-semibold text-gray-900 dark:text-white">Keamanan</p>
                                <p className="text-xs text-gray-600 dark:text-gray-300">Kebijakan RLS Dikonfigurasi di Database</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300">
                            Konfigurasi DB
                        </div>
                    </div>
                </div>
            </div>

            {/* System Info */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <Cpu size={20} className="text-brand-500" aria-hidden="true" />
                        Informasi Sistem
                    </h3>
                    <button
                        type="button"
                        onClick={() => void checkSystemHealth()}
                        disabled={checkingNow}
                        className="flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
                    >
                        {checkingNow ? (
                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                        ) : (
                            <RefreshCw size={16} aria-hidden="true" />
                        )}
                        {checkingNow ? 'Memeriksa...' : 'Cek Kesehatan'}
                    </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <HardDrive size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Total Rekaman
                            </span>
                            <span className="font-mono font-bold text-gray-900 dark:text-white">
                                {totalRecords.toLocaleString('id-ID')}
                            </span>
                        </div>
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <Users size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Pengguna Aktif
                            </span>
                            <span className="font-mono font-bold text-gray-900 dark:text-white">
                                {stats.totalUsers.toLocaleString('id-ID')}
                            </span>
                        </div>
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <Trash2 size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Pengguna Terhapus
                            </span>
                            <span className="font-mono font-bold text-gray-900 dark:text-white">
                                {deletedTotal.toLocaleString('id-ID')}
                            </span>
                        </div>
                    </div>
                    <div className="space-y-4">
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <Activity size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Log Aktivitas
                            </span>
                            <span className="font-mono font-bold text-gray-900 dark:text-white">
                                {logTotal.toLocaleString('id-ID')}
                            </span>
                        </div>
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <TrendingUp size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Versi Aplikasi
                            </span>
                            <span className="font-mono font-bold text-brand-600 dark:text-brand-400">
                                v{APP_VERSION}
                            </span>
                        </div>
                        <div className="flex justify-between py-3 border-b border-gray-100 dark:border-gray-700">
                            <span className="text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <Clock size={16} className="text-gray-500 dark:text-gray-400" aria-hidden="true" />
                                Cek Kesehatan Terakhir
                            </span>
                            <span className="font-mono text-sm text-gray-900 dark:text-white">
                                {systemHealth.lastChecked ? systemHealth.lastChecked.toLocaleTimeString('id-ID') : 'Belum Pernah'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Data Usage */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
                    <BarChart3 size={20} className="text-brand-500" aria-hidden="true" />
                    Distribusi Data
                </h3>
                <div className="space-y-4">
                    {[
                        { label: 'Kelas', value: stats.totalClasses, max: distributionMax, color: 'bg-sky-500' },
                        { label: 'Siswa', value: stats.totalStudents, max: distributionMax, color: 'bg-blue-500' },
                        { label: 'Absensi', value: stats.totalAttendance, max: distributionMax, color: 'bg-emerald-500' },
                        { label: 'Nilai', value: stats.totalGrades, max: distributionMax, color: 'bg-purple-500' },
                        { label: 'Tugas', value: stats.totalTasks, max: distributionMax, color: 'bg-orange-500' },
                    ].map((item) => (
                        <div key={item.label} className="space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600 dark:text-gray-300">{item.label}</span>
                                <span className="font-mono font-bold text-gray-900 dark:text-white">
                                    {item.value.toLocaleString('id-ID')}
                                </span>
                            </div>
                            <div className="h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                                <div
                                    className={`h-full ${item.color} rounded-full transition-all duration-500`}
                                    style={{ width: item.max > 0 ? `${(item.value / item.max) * 100}%` : '0%' }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};
export default SystemTab;
