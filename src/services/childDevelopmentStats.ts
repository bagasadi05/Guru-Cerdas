/**
 * Shared statistics engine for the child-development feature.
 *
 * Single source of truth for averages, attendance rate, engagement score,
 * badge tone thresholds, and score trends — used by
 * `childDevelopmentAnalysis.ts` (AI prompt + offline fallback),
 * `useSingleChildAnalysis` / `useComparativeChildAnalysis` hooks, and the
 * parent-portal `ChildDevelopmentAnalytics` component, so the numbers shown to
 * teachers, parents, and the AI can never drift apart (review findings CD2/CD3/CD4).
 *
 * @module services/childDevelopmentStats
 */

import { schoolDate } from '../utils/reminderDates';

export type DevTone = 'success' | 'info' | 'warning' | 'danger';

/** One canonical scale for academic/subject scores (0-100). */
export const ACADEMIC_TONE_THRESHOLDS = {
    sangatBaik: 85,
    baik: 75,
    cukup: 65,
} as const;

/** One canonical scale for attendance rate (percent). */
export const ATTENDANCE_TONE_THRESHOLDS = {
    sangatBaik: 95,
    baik: 85,
    cukup: 75,
} as const;

/** One canonical scale for cumulative violation points. */
export const BEHAVIOR_TONE_THRESHOLDS = {
    aman: 0,
    perhatian: 10,
    warning: 25,
} as const;

export interface ScoredRecordLike {
    score: number;
    /** ISO date (any precision); optional — trends need it. */
    date?: string | null;
    created_at?: string | null;
}

export interface AttendanceRecordLike {
    status: string;
}

export interface ViolationLike {
    points?: number | null;
}

export interface QuizPointLike {
    points?: number | null;
}

export interface SubjectAverageLike {
    subject: string;
    average: number;
}

export type ScoreTrend = 'up' | 'down' | 'stable';

export interface TrendResult {
    /** null = data tidak cukup untuk tren yang jujur (kurang dari 4 record bernama tanggal, atau hanya satu tanggal). */
    trend: ScoreTrend | null;
    /** lateAvg - earlyAvg (bisa pecahan); null ketika trend null. */
    delta: number | null;
}

const resolveDate = (record: ScoredRecordLike): string | null => record.date ?? record.created_at ?? null;

const normalizeStatus = (status: string): string => status.trim().toLowerCase();

/**
 * CD2 canonical average: mean of ALL records (bukan rata-rata dari rata-rata
 * per mapel). Semua UI dan prompt AI wajib memakai fungsi ini.
 */
export function averageScore(records: ScoredRecordLike[]): number {
    const valid = records.filter((record) => Number.isFinite(record.score));
    if (valid.length === 0) return 0;
    const total = valid.reduce((sum, record) => sum + record.score, 0);
    return Math.round(total / valid.length);
}

export function computeSubjectAverages(records: Array<ScoredRecordLike & { subject?: string | null }>): SubjectAverageLike[] {
    const subjectMap: Record<string, { total: number; count: number }> = {};
    records.forEach((record) => {
        if (!Number.isFinite(record.score)) return;
        const subject = record.subject || 'Lainnya';
        if (!subjectMap[subject]) subjectMap[subject] = { total: 0, count: 0 };
        subjectMap[subject].total += record.score;
        subjectMap[subject].count += 1;
    });
    return Object.entries(subjectMap).map(([subject, data]) => ({
        subject,
        average: Math.round(data.total / data.count),
    }));
}

export function attendanceRate(records: AttendanceRecordLike[]): number {
    if (records.length === 0) return 100;
    const present = records.filter((record) => normalizeStatus(record.status) === 'hadir').length;
    return Math.round((present / records.length) * 100);
}

/**
 * Combined character & discipline score (0-100) factoring both attendance rate
 * and cumulative violation points so violations visibly affect the score.
 */
export function characterScore(
    attendanceRecords: AttendanceRecordLike[],
    violations: ViolationLike[]
): number {
    const attRate = attendanceRate(attendanceRecords);
    const totalViolationPoints = violations.reduce(
        (sum, item) => sum + (Number.isFinite(item.points) ? Math.max(0, Number(item.points)) : 0),
        0
    );
    const penalty = Math.min(totalViolationPoints * 1.5, 50);
    return Math.max(0, Math.min(100, Math.round(attRate - penalty)));
}

/**
 * Canonical engagement score: poin keaktifan lebih diutamakan; jumlah kegiatan
 * dipakai sebagai fallback ketika tidak ada poin.
 */
export function engagementScore(quizPoints: QuizPointLike[]): number {
    const total = quizPoints.reduce(
        (sum, quiz) => sum + (Number.isFinite(quiz.points) ? Number(quiz.points) : 0),
        0
    );
    if (total > 0) return Math.min(total * 5, 100);
    return Math.min(quizPoints.length * 15, 100);
}

export function getAcademicTone(score: number): DevTone {
    if (score >= ACADEMIC_TONE_THRESHOLDS.sangatBaik) return 'success';
    if (score >= ACADEMIC_TONE_THRESHOLDS.baik) return 'info';
    if (score >= ACADEMIC_TONE_THRESHOLDS.cukup) return 'warning';
    return 'danger';
}

export function getAttendanceTone(rate: number): DevTone {
    if (rate >= ATTENDANCE_TONE_THRESHOLDS.sangatBaik) return 'success';
    if (rate >= ATTENDANCE_TONE_THRESHOLDS.baik) return 'info';
    if (rate >= ATTENDANCE_TONE_THRESHOLDS.cukup) return 'warning';
    return 'danger';
}

export function getBehaviorTone(violationPoints: number): DevTone {
    if (violationPoints <= BEHAVIOR_TONE_THRESHOLDS.aman) return 'success';
    if (violationPoints <= BEHAVIOR_TONE_THRESHOLDS.perhatian) return 'info';
    if (violationPoints <= BEHAVIOR_TONE_THRESHOLDS.warning) return 'warning';
    return 'danger';
}

/**
 * CD3 honest trend: compares records dated BEFORE the median date against
 * records ON/AFTER it (time-based, bukan split berdasarkan urutan indeks).
 * Returns trend null ketika data tidak cukup — pemanggil harus menyembunyikan
 * atau melaporkan "stabil", bukan mengarang delta.
 */
export function computeTrendFromRecords(records: ScoredRecordLike[]): TrendResult {
    const dated = records
        .map((record) => ({ score: record.score, date: resolveDate(record) }))
        .filter((record): record is { score: number; date: string } => Boolean(record.date) && Number.isFinite(record.score));

    const distinctDays = new Set(dated.map((record) => record.date.slice(0, 10)));
    if (dated.length < 4 || distinctDays.size < 2) {
        return { trend: null, delta: null };
    }

    const sorted = [...dated].sort((left, right) => left.date.localeCompare(right.date));
    const midDate = sorted[Math.floor(sorted.length / 2)].date.slice(0, 10);
    const early = sorted.filter((record) => record.date.slice(0, 10) < midDate);
    const late = sorted.filter((record) => record.date.slice(0, 10) >= midDate);

    if (early.length === 0 || late.length === 0) {
        return { trend: null, delta: null };
    }

    const earlyAvg = early.reduce((sum, record) => sum + record.score, 0) / early.length;
    const lateAvg = late.reduce((sum, record) => sum + record.score, 0) / late.length;
    const delta = lateAvg - earlyAvg;

    if (delta > 5) return { trend: 'up', delta };
    if (delta < -5) return { trend: 'down', delta };
    return { trend: 'stable', delta };
}

/**
 * Compute student's exact age in whole years using the school's WIB date.
 * Returns null if birthDate is missing, malformed, or outside valid school range.
 */
export function calculateStudentAge(birthDate?: string | null, todayIso = schoolDate()): number | null {
    if (!birthDate) return null;
    const birthMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
    const todayMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(todayIso.trim());
    if (!birthMatch || !todayMatch) return null;

    const birthYear = Number(birthMatch[1]);
    const birthMonth = Number(birthMatch[2]);
    const birthDay = Number(birthMatch[3]);
    const todayYear = Number(todayMatch[1]);
    const todayMonth = Number(todayMatch[2]);
    const todayDay = Number(todayMatch[3]);

    if (birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) return null;

    let age = todayYear - birthYear;
    if (todayMonth < birthMonth || (todayMonth === birthMonth && todayDay < birthDay)) {
        age -= 1;
    }

    if (age < 3 || age > 25) return null;
    return age;
}

/**
 * Converts ALL-CAPS or all-lowercase student names into readable Title Case
 * while preserving intentionally mixed-case names (e.g., "Al-Faruq", "M. Rizki").
 */
export function formatStudentDisplayName(name: string): string {
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) return '';

    const lettersOnly = trimmed.replace(/[^A-Za-zÀ-ÿ]/g, '');
    const isAllUpper = lettersOnly.length > 0 && lettersOnly === lettersOnly.toUpperCase();
    const isAllLower = lettersOnly.length > 0 && lettersOnly === lettersOnly.toLowerCase();

    if (!isAllUpper && !isAllLower) return trimmed;

    return trimmed
        .toLowerCase()
        .split(' ')
        .map((word) =>
            word
                .split('-')
                .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
                .join('-')
        )
        .join(' ');
}

export interface AnalysisFingerprintInput {
    academicRecords: ScoredRecordLike[];
    attendanceRecords: AttendanceRecordLike[];
    violations: ViolationLike[];
    quizPoints: QuizPointLike[];
}

/**
 * Compact deterministic fingerprint of live student data used to detect when
 * a cached AI narrative has drifted from the current semester records.
 */
export function buildAnalysisDataFingerprint(input: AnalysisFingerprintInput): string {
    const avg = averageScore(input.academicRecords);
    const attRate = attendanceRate(input.attendanceRecords);
    const violationPoints = input.violations.reduce(
        (sum, v) => sum + (Number.isFinite(v.points) ? Math.max(0, Number(v.points)) : 0),
        0
    );
    const quizPointsTotal = input.quizPoints.reduce(
        (sum, q) => sum + (Number.isFinite(q.points) ? Number(q.points) : 0),
        0
    );
    return [
        `a:${input.academicRecords.length}:${avg}`,
        `h:${input.attendanceRecords.length}:${attRate}`,
        `v:${input.violations.length}:${violationPoints}`,
        `q:${input.quizPoints.length}:${quizPointsTotal}`,
    ].join('|');
}

