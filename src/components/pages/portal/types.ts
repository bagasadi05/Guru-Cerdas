/**
 * Parent Portal Types
 * 
 * Type definitions for the Parent Portal feature
 */

// Student Information
export interface PortalStudentInfo {
    id: string;
    name: string;
    gender: 'Laki-laki' | 'Perempuan';
    class_id: string;
    avatar_url: string | null;
    access_code: string | null;
    parent_name: string | null;
    parent_phone: string | null;
    classes: { name: string };
}

// Reports
export interface PortalReport {
    id: string;
    title: string;
    type: string;
    content: string;
    created_at: string;
    date?: string | null;
}

// Attendance
export interface PortalAttendance {
    id: string;
    date: string;
    status: 'Hadir' | 'Izin' | 'Sakit' | 'Alpha';
    notes: string | null;
    semester_id: string | null;
}

// Academic Records
export interface PortalAcademicRecord {
    id: string;
    subject: string;
    score: number;
    notes: string;
    assessment_name: string | null;
    created_at?: string | null;
    semester_id?: string | null;
}

// Violations
export interface PortalViolation {
    id: string;
    date: string;
    type: string;
    points: number;
    description: string | null;
    semester_id: string | null;
}

// Quiz Points
export interface PortalQuizPoint {
    id: string;
    points: number;
    type: string;
    reason: string;
    created_at: string;
    quiz_name?: string | null;
    quiz_date?: string | null;
    subject?: string | null;
    category?: string | null;
    max_points?: number | null;
    is_used?: boolean | null;
    used_at?: string | null;
    used_for_subject?: string | null;
    semester_id?: string | null;
}

// Communications
export interface PortalCommunication {
    id: string;
    message: string;
    is_read: boolean;
    created_at: string;
    sender: 'parent' | 'teacher';
    // Optional attachment fields
    attachment_url?: string;
    attachment_type?: 'image' | 'document';
    attachment_name?: string;
}

// Schedule
export interface PortalPhSchedule {
    id: string;
    subject: string;
    date: string;
    period_label: string;
    semester_id?: string | null;
}

export interface PortalSchedule {
    id: string;
    day: string;
    start_time: string;
    end_time: string;
    subject: string;
}

// Tasks
export interface PortalTask {
    id: string;
    title: string;
    description: string | null;
    status: 'todo' | 'in_progress' | 'done';
    due_date: string | null;
    created_at?: string | null;
}

// Announcements
export interface PortalAnnouncement {
    id: string;
    title: string;
    content: string;
    date: string | null;
    audience_type: string | null;
}

// School Info
export interface PortalSchoolInfo {
    school_name: string;
    school_address?: string;
    semester?: string;
    academic_year?: string;
}

// Teacher Info
export type TeacherInfo = {
    user_id: string;
    full_name: string;
    avatar_url: string;
} | null;

export interface PortalStudentAchievement {
    id: string;
    student_id: string;
    title: string;
    category: 'akademik' | 'non_akademik' | 'seni' | 'olahraga' | 'keagamaan' | 'lainnya';
    level: 'sekolah' | 'kecamatan' | 'kabupaten_kota' | 'provinsi' | 'nasional' | 'internasional';
    rank: 'juara_1' | 'juara_2' | 'juara_3' | 'harapan' | 'finalis' | 'partisipan' | null;
    organizer: string | null;
    date: string;
    description: string | null;
    certificate_url: string | null;
    certificate_name: string | null;
    points: number | null;
    created_at?: string | null;
}

export interface PortalBintangEvaluation {
    id: string;
    month: string;
    is_published: boolean;
    adab_score?: string | null;
    adab_notes?: string | null;
    kedisiplinan_score?: string | null;
    kedisiplinan_notes?: string | null;
    kerapian_score?: string | null;
    kerapian_notes?: string | null;
    catatan_wali?: string | null;
}

// Complete Portal Data
export interface PortalData {
    student: PortalStudentInfo;
    reports: PortalReport[];
    attendanceRecords: PortalAttendance[];
    academicRecords: PortalAcademicRecord[];
    violations: PortalViolation[];
    quizPoints: PortalQuizPoint[];
    communications: PortalCommunication[];
    schedules: PortalSchedule[];
    phSchedules?: PortalPhSchedule[];
    tasks: PortalTask[];
    announcements: PortalAnnouncement[];
    achievements: PortalStudentAchievement[];
    bintangEvaluations?: PortalBintangEvaluation[];
    bintangError?: string | null;
    teacher: TeacherInfo;
    schoolInfo: PortalSchoolInfo;
}

export type PortalPrimaryTab =
    | 'beranda'
    | 'perkembangan'
    | 'kehadiran'
    | 'bintang'
    | 'komunikasi'
    | 'lainnya';

export type PortalMoreSection =
    | 'tugas'
    | 'jadwal'
    | 'perilaku'
    | 'dokumen'
    | 'pengaturan';

export interface PortalAttentionItem {
    id: string;
    type: 'task' | 'message' | 'attendance' | 'behavior' | 'announcement';
    title: string;
    description: string;
    severity: 'info' | 'warning' | 'critical';
    href?: string;
    badge?: string;
}

export interface PortalQuickSummary {
    averageScore: number | null;
    presentCount: number;
    activeTasksCount: number;
    unreadMessagesCount: number;
    violationPoints: number;
}

export interface PortalGuardianSummaryAction {
    id: string;
    label: string;
    description: string;
    target: PortalPrimaryTab | `lainnya:${PortalMoreSection}` | 'download';
    tone: 'primary' | 'warning' | 'danger';
}

export interface PortalGuardianSummary {
    status: 'baik' | 'pantau' | 'perhatian';
    title: string;
    message: string;
    highlights: {
        label: string;
        value: string;
        description: string;
    }[];
    actions: PortalGuardianSummaryAction[];
}

export interface PortalWeeklySummary {
    title: string;
    narrative: string;
    stats: {
        label: string;
        value: string;
        description: string;
        tone: 'success' | 'warning' | 'danger' | 'info';
    }[];
    suggestions: string[];
}

export interface PortalActivityItem {
    id: string;
    type: 'message' | 'task' | 'announcement' | 'attendance' | 'behavior';
    title: string;
    description: string;
    createdAt: string;
    href?: string;
}

// Attendance Summary
export interface AttendanceSummary {
    present: number;
    sick: number;
    permission: number;
    absent: number;
}

// Communication Modal State
export interface CommunicationModalState {
    type: 'closed' | 'edit' | 'delete';
    data: PortalCommunication | null;
}
