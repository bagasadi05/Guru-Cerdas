
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../hooks/useAuth';
import SmartInsightsPanel from './SmartInsightsPanel';

import { Card, CardContent, CardHeader, CardTitle } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { UsersIcon, CalendarIcon, BarChart3Icon, TrendingUpIcon, AlertCircleIcon, Sparkles } from 'lucide-react';
import { AttendanceStats, AtRiskItem, Student } from './types';

interface OverviewTabProps {
    students: Student[];
    classes: Array<{ id: string; name: string }>;
    attendanceStats: AttendanceStats;
    taskStats: { total: number; done: number; overdue: number };
    genderStats: { male: number; female: number };
    atRiskStudents: AtRiskItem[];
    topPerformingStudents: { student: Student; avg: number }[];
    selectedClassId?: string;
    selectedClassLabel?: string;
    dateRange?: string;
}

interface StatCardProps {
    title: string;
    value: string | number;
    subtitle?: string;
    icon: React.ComponentType<{ className?: string }>;
    color: 'indigo' | 'green' | 'amber' | 'blue';
    trend?: 'up' | 'down';
}

const StatCard: React.FC<StatCardProps> = ({ title, value, subtitle, icon: Icon, color, trend }) => {
    const colors: Record<StatCardProps['color'], string> = {
        indigo: 'from-indigo-500 to-purple-600',
        green: 'from-green-500 to-emerald-600',
        amber: 'from-amber-500 to-orange-600',
        blue: 'from-blue-500 to-cyan-600',
    };

    return (
        <Card className="relative overflow-hidden bg-white dark:bg-slate-900 border-0 shadow-lg">
            <div className={`absolute top-0 right-0 w-32 h-32 bg-gradient-to-br ${colors[color]} opacity-10 rounded-full -translate-y-8 translate-x-8`} />
            <CardContent className="p-5">
                <div className="flex items-start justify-between mb-2">
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{title}</p>
                    <div className={`p-2.5 rounded-xl bg-gradient-to-br ${colors[color]}`}>
                        <Icon className="w-5 h-5 text-white" />
                    </div>
                </div>
                <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1">{value}</p>
                {subtitle && (
                    <p className={`text-xs mt-2 font-medium ${trend === 'up' ? 'text-green-700 dark:text-green-400' : trend === 'down' ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}>
                        {subtitle}
                    </p>
                )}
            </CardContent>
        </Card>
    );
};

export const OverviewTab: React.FC<OverviewTabProps> = ({
    students,
    classes,
    attendanceStats,
    taskStats,
    genderStats,
    atRiskStudents,
    topPerformingStudents,
    selectedClassId = 'all',
    selectedClassLabel = 'Semua Kelas',
    dateRange = 'all',
}) => {
    const navigate = useNavigate();
    const { userRole } = useAuth();
    const isLeadership = userRole === 'kepala_madrasah' || userRole === 'waka_kesiswaan' || userRole === 'waka_kurikulum' || userRole === 'admin';
    const isClassFiltered = selectedClassId !== 'all';

    const mood: 'good' | 'warning' | 'neutral' = students.length === 0
        ? 'neutral'
        : attendanceStats.hadirRate < 75 || atRiskStudents.length > 0
            ? 'warning'
            : attendanceStats.hadirRate >= 90
                ? 'good'
                : 'neutral';

    const moodHeadline = students.length === 0
        ? (isClassFiltered ? `Belum ada data siswa di ${selectedClassLabel}.` : 'Belum ada data siswa.')
        : mood === 'good'
            ? 'Kondisi kelas sangat baik'
            : mood === 'warning'
                ? 'Perlu pendampingan ringan'
                : 'Perkembangan berjalan stabil';

    const topScore = topPerformingStudents[0]?.avg;

    return (
        <div className="space-y-6 animate-fade-in">
            {isLeadership && (
                <SmartInsightsPanel
                    selectedClassId={selectedClassId}
                    dateRange={dateRange}
                />
            )}
            {/* Visual Health Summary Strip */}
            <div className={`p-4 sm:p-5 rounded-2xl border-l-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4
                ${mood === 'good' ? 'bg-green-50 dark:bg-green-900/20 border-green-500' :
                  mood === 'warning' ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-500' :
                  'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-500'}`}>
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`p-2.5 rounded-xl shrink-0 ${mood === 'good' ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : mood === 'warning' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300'}`}>
                        <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base">
                                {moodHeadline}
                            </h3>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wide border border-slate-200/70 dark:border-slate-700">
                                {isClassFiltered ? selectedClassLabel : `${classes.length} Kelas`}
                            </span>
                        </div>
                        {students.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/90 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700/70 tabular-nums">
                                    <UsersIcon className="w-3.5 h-3.5 text-indigo-500" />
                                    {students.length} Siswa
                                </span>
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border tabular-nums ${attendanceStats.hadirRate >= 90 ? 'bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60' : attendanceStats.hadirRate < 75 ? 'bg-rose-100/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60' : 'bg-white/90 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700/70'}`}>
                                    <CalendarIcon className="w-3.5 h-3.5" />
                                    Hadir {attendanceStats.hadirRate}%
                                </span>
                                {atRiskStudents.length > 0 && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-100/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 tabular-nums">
                                        <AlertCircleIcon className="w-3.5 h-3.5" />
                                        {atRiskStudents.length} Perlu Perhatian
                                    </span>
                                )}
                                {topScore !== undefined && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-100/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 tabular-nums">
                                        <TrendingUpIcon className="w-3.5 h-3.5" />
                                        Top {topScore.toFixed(1)}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
                {students.length > 0 && (
                    <div className="sm:w-44 shrink-0">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            <span>Kehadiran</span>
                            <span className="tabular-nums">{attendanceStats.hadirRate}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all duration-500 ${attendanceStats.hadirRate >= 90 ? 'bg-emerald-500' : attendanceStats.hadirRate >= 75 ? 'bg-indigo-500' : 'bg-rose-500'}`}
                                style={{ width: `${Math.min(100, Math.max(0, attendanceStats.hadirRate))}%` }}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Top 4 Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    title="Total Siswa"
                    value={students.length}
                    subtitle={`${genderStats.male} L, ${genderStats.female} P`}
                    icon={UsersIcon} color="indigo"
                />
                <StatCard
                    title="Tingkat Kehadiran"
                    value={`${attendanceStats.hadirRate}%`}
                    subtitle={`${attendanceStats.hadir} hadir dari ${attendanceStats.total}`}
                    icon={CalendarIcon} color="green"
                    trend={attendanceStats.hadirRate >= 90 ? 'up' : 'down'}
                />
                <StatCard
                    title={isClassFiltered ? "Kelas Dipilih" : "Kelas Aktif"}
                    value={isClassFiltered ? 1 : classes.length}
                    subtitle={isClassFiltered ? selectedClassLabel : (isLeadership ? "Seluruh madrasah" : "Dikelola oleh Anda")}
                    icon={BarChart3Icon} color="blue"
                />
                <StatCard 
                    title="Tugas Diselesaikan" 
                    value={`${taskStats.done}/${taskStats.total}`} 
                    subtitle={taskStats.overdue > 0 ? `${taskStats.overdue} terlambat` : 'Semua aman'}
                    icon={TrendingUpIcon} color={taskStats.overdue > 0 ? "amber" : "green"} 
                    trend={taskStats.overdue > 0 ? 'down' : 'up'}
                />
            </div>

            {/* Spotlight Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Needs Attention */}
                <Card className="bg-white dark:bg-slate-900 border-0 shadow-lg border-t-4 border-t-rose-500 overflow-hidden">
                    <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
                        <CardTitle className="flex items-center justify-between gap-2 text-rose-600 dark:text-rose-400">
                            <span className="flex items-center gap-2">
                                <AlertCircleIcon className="w-5 h-5" />
                                Perlu Perhatian Cepat
                            </span>
                            {atRiskStudents.length > 0 && (
                                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 tabular-nums">
                                    {atRiskStudents.length}
                                </span>
                            )}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        {atRiskStudents.length > 0 ? (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {atRiskStudents.map((item, index) => (
                                    <div key={index} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center font-bold text-sm shrink-0">
                                                {item.student.name.substring(0, 2).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm truncate">{item.student.name}</h4>
                                                <p className="text-xs text-slate-500 dark:text-slate-400">{item.details}</p>
                                            </div>
                                        </div>
                                        <Button size="sm" variant="outline" className="text-xs min-h-[44px] sm:min-h-0 rounded-xl cursor-pointer active:scale-95 duration-150 shrink-0" onClick={() => navigate(`/siswa/${item.student.id}`)}>Detail</Button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                                Semua siswa dalam kondisi baik.
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Top Performers */}
                <Card className="bg-white dark:bg-slate-900 border-0 shadow-lg border-t-4 border-t-green-500 overflow-hidden">
                    <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
                        <CardTitle className="flex items-center justify-between gap-2 text-green-600 dark:text-green-400">
                            <span className="flex items-center gap-2">
                                <TrendingUpIcon className="w-5 h-5" />
                                Bintang Kelas (Top 3)
                            </span>
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        {topPerformingStudents.length > 0 ? (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {topPerformingStudents.map((item, index) => (
                                    <div key={index} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300 flex items-center justify-center font-bold text-sm shrink-0">
                                                #{index + 1}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm truncate">{item.student.name}</h4>
                                                    <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                                                        {item.avg.toFixed(1)}
                                                    </span>
                                                </div>
                                                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400"
                                                        style={{ width: `${Math.min(100, Math.max(10, item.avg))}%` }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                                Belum ada nilai akademik.
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
};