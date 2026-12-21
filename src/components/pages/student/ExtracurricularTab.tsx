import React from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Calendar, Star, Info, AlertCircle, ArrowRight, Plus } from 'lucide-react';
import { CardTitle, CardDescription } from '../../ui/Card';
import { Database } from '../../../services/database.types';

type Extracurricular = Database['public']['Tables']['extracurriculars']['Row'];
type StudentExtracurricular = Database['public']['Tables']['student_extracurriculars']['Row'];
type ExtracurricularAttendance = Database['public']['Tables']['extracurricular_attendance']['Row'];
type ExtracurricularGrade = Database['public']['Tables']['extracurricular_grades']['Row'];

interface ExtracurricularTabProps {
    studentExtracurriculars: (StudentExtracurricular & { extracurriculars: Extracurricular | null })[];
    attendanceRecords: ExtracurricularAttendance[];
    grades: ExtracurricularGrade[];
    isLoading?: boolean;
}

// Konsistenkan warna grade A/B/C/D
const gradeColorMap: Record<string, string> = {
    A: 'text-green-500',
    B: 'text-blue-500',
    C: 'text-yellow-500',
    D: 'text-red-500',
};

// Loading Skeleton Component
const ExtracurricularSkeleton: React.FC = () => (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-pulse">
        <div className="p-4 bg-slate-50 dark:bg-slate-900/30 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-start">
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700" />
                <div className="space-y-2">
                    <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-3 w-20 bg-slate-200 dark:bg-slate-700 rounded-full" />
                </div>
            </div>
            <div className="h-5 w-12 bg-slate-200 dark:bg-slate-700 rounded-full" />
        </div>
        <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg space-y-2">
                    <div className="h-3 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg space-y-2">
                    <div className="h-3 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                </div>
            </div>
            <div className="space-y-2">
                <div className="h-4 w-full bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
        </div>
    </div>
);

export const ExtracurricularTab: React.FC<ExtracurricularTabProps> = ({
    studentExtracurriculars,
    attendanceRecords,
    grades,
    isLoading = false,
}) => {
    // Loading State
    if (isLoading) {
        return (
            <div className="space-y-6 p-4 sm:p-6">
                <div className="grid gap-6 md:grid-cols-2">
                    <ExtracurricularSkeleton />
                    <ExtracurricularSkeleton />
                </div>
            </div>
        );
    }

    const activeEnrollments = studentExtracurriculars.filter(
        (enrollment) => enrollment.extracurriculars && enrollment.extracurriculars.deleted_at == null
    );

    // Empty State - Actionable dengan CTA ke halaman ekstrakurikuler
    if (activeEnrollments.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 flex items-center justify-center mb-5 shadow-sm">
                    <Trophy className="w-10 h-10 text-amber-500 dark:text-amber-400" />
                </div>
                <h4 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    Belum Ada Ekstrakurikuler
                </h4>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mb-6 leading-relaxed">
                    Siswa ini belum terdaftar pada ekstrakurikuler manapun. Daftarkan siswa ke kegiatan ekstrakurikuler untuk mengembangkan potensi non-akademiknya.
                </p>
                <Link
                    to="/ekstrakurikuler"
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-amber-700 to-orange-800 hover:from-amber-800 hover:to-orange-800 text-white text-sm font-medium rounded-lg shadow-md shadow-amber-500/20 hover:shadow-lg hover:shadow-amber-500/30 transition-all"
                >
                    <Plus className="w-4 h-4" />
                    Kelola Ekstrakurikuler
                    <ArrowRight className="w-4 h-4" />
                </Link>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-4">
                    Anda akan diarahkan ke halaman manajemen ekstrakurikuler
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6 p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/60">
                <div>
                    <CardTitle className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                        <Trophy className="w-5 h-5 text-amber-500 shrink-0" /> Kegiatan Ekstrakurikuler
                    </CardTitle>
                    <CardDescription className="mt-1 text-slate-500 dark:text-slate-400 text-sm">
                        Daftar kegiatan pengembangan minat dan bakat non-akademik siswa.
                    </CardDescription>
                </div>
                <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
                    <Link
                        to="/ekstrakurikuler"
                        className="h-10 px-4 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white font-medium rounded-xl shadow-sm transition-all flex items-center gap-2 text-sm justify-center"
                    >
                        <Plus className="w-4 h-4 shrink-0" />
                        Kelola Ekskul
                    </Link>
                </div>
            </div>
            <div className="grid gap-6 md:grid-cols-2">
                {activeEnrollments.map((enrollment) => {
                    const ekskul = enrollment.extracurriculars;
                    if (!ekskul) return null;

                    // Statistics for this ekskul (scoped by enrollment semester when available)
                    const ekskulAttendance = attendanceRecords.filter(
                        (a) =>
                            a.extracurricular_id === ekskul.id &&
                            (!enrollment.semester_id || a.semester_id === enrollment.semester_id)
                    );
                    const countedMeetings = ekskulAttendance.filter(
                        (a) => (a.status || '').toLowerCase() !== 'libur'
                    );
                    const totalMeetings = countedMeetings.length;
                    const presentCount = countedMeetings.filter(
                        (a) => (a.status || '').toLowerCase() === 'hadir'
                    ).length;
                    const attendanceRate = totalMeetings > 0 ? Math.round((presentCount / totalMeetings) * 100) : 0;

                    const grade = grades.find(
                        (g) =>
                            g.extracurricular_id === ekskul.id &&
                            (!enrollment.semester_id || g.semester_id === enrollment.semester_id)
                    );
                    const gradeColor = grade?.grade ? (gradeColorMap[grade.grade] ?? 'text-slate-800 dark:text-white') : 'text-slate-800 dark:text-white';

                    return (
                        <div
                            key={enrollment.id}
                            className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-lg transition-all"
                        >
                            {/* Header */}
                            <div className="p-4 bg-gradient-to-r from-amber-500/10 to-orange-500/10 border-b border-amber-100 dark:border-amber-900/20 flex justify-between items-start">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-700 to-orange-800 flex items-center justify-center text-white shadow-lg shadow-amber-500/20">
                                        <Trophy className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-slate-800 dark:text-white text-lg">
                                            {ekskul.name}
                                        </h3>
                                        <p className="text-xs text-amber-600 dark:text-amber-400 font-medium bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full w-fit">
                                            {ekskul.category || 'Umum'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                    {enrollment.status === 'active' ? (
                                        <span className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 text-xs px-2 py-1 rounded-full font-medium">
                                            Aktif
                                        </span>
                                    ) : (
                                        <span className="bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-400 text-xs px-2 py-1 rounded-full font-medium">
                                            {enrollment.status}
                                        </span>
                                    )}
                                    {!ekskul.is_active && (
                                        <span className="flex items-center gap-1 bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 text-xs px-2 py-0.5 rounded-full font-medium">
                                            <AlertCircle className="w-3 h-3" />
                                            Ekskul Nonaktif
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Content */}
                            <div className="p-4 space-y-4">
                                {/* Stats Grid */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg">
                                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                                            <Calendar className="w-4 h-4" />
                                            <span className="text-xs font-medium">Kehadiran</span>
                                        </div>
                                        <div className="flex items-end gap-2">
                                            <span className="text-xl font-bold text-slate-800 dark:text-white">
                                                {attendanceRate}%
                                            </span>
                                            <span className="text-xs text-slate-500 mb-1">
                                                ({presentCount}/{totalMeetings} pertemuan)
                                            </span>
                                        </div>
                                    </div>

                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg">
                                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                                            <Star className="w-4 h-4" />
                                            <span className="text-xs font-medium">Nilai</span>
                                        </div>
                                        <div className="flex items-end gap-2">
                                            <span className={`text-xl font-bold ${gradeColor}`}>
                                                {grade?.grade || '-'}
                                            </span>
                                            {grade?.score != null && (
                                                <span className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                                                    {grade.score}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Info Details */}
                                <div className="space-y-2 text-sm">
                                    {ekskul.schedule_day && (
                                        <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                                            <span className="text-slate-500 dark:text-slate-400">Jadwal</span>
                                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                                {ekskul.schedule_day} {ekskul.schedule_time && `• ${ekskul.schedule_time}`}
                                            </span>
                                        </div>
                                    )}
                                    {ekskul.coach_name && (
                                        <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                                            <span className="text-slate-500 dark:text-slate-400">Pembina</span>
                                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                                {ekskul.coach_name}
                                            </span>
                                        </div>
                                    )}
                                    {grade?.description && (
                                        <div className="pt-2">
                                            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                                                <Info className="w-3 h-3" />
                                                <span className="text-xs font-medium">Catatan Penilaian</span>
                                            </div>
                                            <p className="text-slate-600 dark:text-slate-300 italic bg-amber-50 dark:bg-amber-900/10 p-2 rounded-lg text-xs leading-relaxed">
                                                "{grade.description}"
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
