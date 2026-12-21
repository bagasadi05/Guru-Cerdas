import React from 'react';
import {
    PlusCircle,
    Edit3,
    Trash2,
    Users,
    BookOpen,
    ClipboardCheck,
    FileText,
    AlertTriangle,
    Award,
    GraduationCap,
    FileSpreadsheet,
    Calendar,
    MessageSquare,
    Home,
    Trophy,
    UserCheck,
    Star,
    TrendingUp,
    Heart,
    Building2,
    Megaphone,
    CalendarRange,
    CalendarDays,
    Settings,
    ClipboardList,
} from 'lucide-react';
import { ActionTypeUIConfig, EntityUIConfig, ActionType, SoftDeleteEntity } from './types';

// Action type configuration with accessible light/dark contrast
export const actionTypeConfig: Record<ActionType, ActionTypeUIConfig> = {
    create: {
        label: 'Buat',
        labelPast: 'Dibuat',
        icon: <PlusCircle className="w-4 h-4" />,
        color: 'text-emerald-700 dark:text-emerald-400',
        bgColor: 'bg-emerald-500/10',
        borderColor: 'border-emerald-500/20',
    },
    update: {
        label: 'Perbarui',
        labelPast: 'Diperbarui',
        icon: <Edit3 className="w-4 h-4" />,
        color: 'text-blue-700 dark:text-blue-400',
        bgColor: 'bg-blue-500/10',
        borderColor: 'border-blue-500/20',
    },
    delete: {
        label: 'Hapus',
        labelPast: 'Dihapus',
        icon: <Trash2 className="w-4 h-4" />,
        color: 'text-red-700 dark:text-red-400',
        bgColor: 'bg-red-500/10',
        borderColor: 'border-red-500/20',
    },
    bulk_delete: {
        label: 'Hapus Massal',
        labelPast: 'Dihapus Massal',
        icon: <Trash2 className="w-4 h-4" />,
        color: 'text-red-700 dark:text-red-400',
        bgColor: 'bg-red-500/10',
        borderColor: 'border-red-500/20',
    },
};

// Complete entity configuration covering all SoftDeleteEntity / ALLOWED_ENTITIES values
export const entityConfig: Record<SoftDeleteEntity, EntityUIConfig> = {
    students: {
        label: 'Siswa',
        icon: <Users className="w-4 h-4" />,
        color: 'text-blue-700 dark:text-blue-400',
        bgColor: 'bg-blue-500/10',
    },
    classes: {
        label: 'Kelas',
        icon: <BookOpen className="w-4 h-4" />,
        color: 'text-purple-700 dark:text-purple-400',
        bgColor: 'bg-purple-500/10',
    },
    attendance: {
        label: 'Absensi',
        icon: <ClipboardCheck className="w-4 h-4" />,
        color: 'text-emerald-700 dark:text-emerald-400',
        bgColor: 'bg-emerald-500/10',
    },
    tasks: {
        label: 'Tugas',
        icon: <FileText className="w-4 h-4" />,
        color: 'text-amber-700 dark:text-amber-400',
        bgColor: 'bg-amber-500/10',
    },
    violations: {
        label: 'Pelanggaran',
        icon: <AlertTriangle className="w-4 h-4" />,
        color: 'text-red-700 dark:text-red-400',
        bgColor: 'bg-red-500/10',
    },
    quiz_points: {
        label: 'Poin Kuis',
        icon: <Award className="w-4 h-4" />,
        color: 'text-amber-700 dark:text-amber-400',
        bgColor: 'bg-amber-500/10',
    },
    academic_records: {
        label: 'Nilai Akademik',
        icon: <GraduationCap className="w-4 h-4" />,
        color: 'text-indigo-700 dark:text-indigo-400',
        bgColor: 'bg-indigo-500/10',
    },
    reports: {
        label: 'Laporan',
        icon: <FileSpreadsheet className="w-4 h-4" />,
        color: 'text-cyan-700 dark:text-cyan-400',
        bgColor: 'bg-cyan-500/10',
    },
    schedules: {
        label: 'Jadwal',
        icon: <Calendar className="w-4 h-4" />,
        color: 'text-sky-700 dark:text-sky-400',
        bgColor: 'bg-sky-500/10',
    },
    communications: {
        label: 'Komunikasi',
        icon: <MessageSquare className="w-4 h-4" />,
        color: 'text-teal-700 dark:text-teal-400',
        bgColor: 'bg-teal-500/10',
    },
    homework: {
        label: 'Pekerjaan Rumah',
        icon: <Home className="w-4 h-4" />,
        color: 'text-orange-700 dark:text-orange-400',
        bgColor: 'bg-orange-500/10',
    },
    extracurriculars: {
        label: 'Ekstrakurikuler',
        icon: <Trophy className="w-4 h-4" />,
        color: 'text-violet-700 dark:text-violet-400',
        bgColor: 'bg-violet-500/10',
    },
    student_extracurriculars: {
        label: 'Ekskul Siswa',
        icon: <UserCheck className="w-4 h-4" />,
        color: 'text-fuchsia-700 dark:text-fuchsia-400',
        bgColor: 'bg-fuchsia-500/10',
    },
    extracurricular_attendance: {
        label: 'Absensi Ekskul',
        icon: <ClipboardCheck className="w-4 h-4" />,
        color: 'text-emerald-700 dark:text-emerald-400',
        bgColor: 'bg-emerald-500/10',
    },
    extracurricular_grades: {
        label: 'Nilai Ekskul',
        icon: <Star className="w-4 h-4" />,
        color: 'text-amber-700 dark:text-amber-400',
        bgColor: 'bg-amber-500/10',
    },
    extracurricular_students: {
        label: 'Anggota Ekskul',
        icon: <Users className="w-4 h-4" />,
        color: 'text-purple-700 dark:text-purple-400',
        bgColor: 'bg-purple-500/10',
    },
    student_achievements: {
        label: 'Prestasi Siswa',
        icon: <Trophy className="w-4 h-4" />,
        color: 'text-yellow-700 dark:text-yellow-400',
        bgColor: 'bg-yellow-500/10',
    },
    student_development_analyses: {
        label: 'Analisis Perkembangan',
        icon: <TrendingUp className="w-4 h-4" />,
        color: 'text-indigo-700 dark:text-indigo-400',
        bgColor: 'bg-indigo-500/10',
    },
    attitude_records: {
        label: 'Catatan Sikap',
        icon: <Heart className="w-4 h-4" />,
        color: 'text-rose-700 dark:text-rose-400',
        bgColor: 'bg-rose-500/10',
    },
    school_info: {
        label: 'Info Sekolah',
        icon: <Building2 className="w-4 h-4" />,
        color: 'text-slate-700 dark:text-slate-300',
        bgColor: 'bg-slate-500/10',
    },
    announcements: {
        label: 'Pengumuman',
        icon: <Megaphone className="w-4 h-4" />,
        color: 'text-pink-700 dark:text-pink-400',
        bgColor: 'bg-pink-500/10',
    },
    academic_years: {
        label: 'Tahun Ajaran',
        icon: <CalendarRange className="w-4 h-4" />,
        color: 'text-blue-700 dark:text-blue-400',
        bgColor: 'bg-blue-500/10',
    },
    semesters: {
        label: 'Semester',
        icon: <CalendarDays className="w-4 h-4" />,
        color: 'text-teal-700 dark:text-teal-400',
        bgColor: 'bg-teal-500/10',
    },
    user_settings: {
        label: 'Pengaturan Pengguna',
        icon: <Settings className="w-4 h-4" />,
        color: 'text-slate-700 dark:text-slate-300',
        bgColor: 'bg-slate-500/10',
    },
    ph_schedules: {
        label: 'Jadwal PH',
        icon: <ClipboardList className="w-4 h-4" />,
        color: 'text-indigo-700 dark:text-indigo-400',
        bgColor: 'bg-indigo-500/10',
    },
};

// Entity labels derived directly from entityConfig to prevent drift
export const entityLabels: Record<SoftDeleteEntity, string> = Object.fromEntries(
    Object.entries(entityConfig).map(([key, cfg]) => [key, cfg.label])
) as Record<SoftDeleteEntity, string>;
