/**
 * @fileoverview Academic Analytics Service
 *
 * Business logic for the Academic Analysis tab: per-subject statistics,
 * trends, KKTP gaps, grade completeness and insights.
 *
 * Averages are defined once here so every card, chart and export agrees:
 * a student's average weights each subject equally, and a group average is
 * the mean of its students' averages.
 *
 * @module services/academicAnalyticsService
 */

import { generateGeminiJson } from './geminiService';
import { logger } from './logger';
import type {
    Student,
    AnalyticsAcademicRecord,
    AnalyticsPhSchedule,
    GradeDistribution,
} from '../components/pages/analytics/types';

export interface SubjectStats {
    subject: string;
    studentCount: number;
    assessmentCount: number;
    average: number;
    highest: number;
    lowest: number;
    distribution: GradeDistribution[];
    kktpStatus: 'safe' | 'warning' | 'critical';
    kktpGap: number;
    trend: 'up' | 'down' | 'stable';
    trendDelta: number;
    /** Assessments the trend compares; null when the subject has fewer than two. */
    trendFrom: string | null;
    trendTo: string | null;
}

export interface AcademicKPI {
    overallAverage: number;
    averageTrend: number;
    assessedStudents: number;
    totalStudents: number;
    studentCoverageRate: number;
    subjectsBelowKKTP: number;
    totalSubjects: number;
    studentsBelowKKTP: number;
    /** Filled grades / grades expected for assessments already given to each class. */
    gradeCompleteness: number;
    expectedGradeCount: number;
    missingGradeCount: number;
    /** Unique students missing at least one expected grade. */
    studentsWithMissingGrades?: number;
}

export interface OverallGradeStats {
    distribution: GradeDistribution[];
    overallAverage: number;
    totalStudentsWithGrades: number;
}

export interface TrendDataPoint {
    date: string;
    label: string;
    average: number;
    count: number;
}

export interface SubjectTrendData {
    subject: string;
    data: TrendDataPoint[];
    color: string;
}

export const INSIGHT_ACTIONS = ['scroll-subjects', 'scroll-below-kktp', 'scroll-completion', 'navigate-input'] as const;
export type InsightAction = typeof INSIGHT_ACTIONS[number];

export interface AcademicInsight {
    id: string;
    severity: 'high' | 'warning' | 'info' | 'good';
    title: string;
    detail: string;
    cta?: { label: string; action: InsightAction };
}

export interface AcademicInsightResult {
    insights: AcademicInsight[];
    source: 'ai' | 'offline';
}

export interface StudentBelowKKTP {
    studentId: string;
    studentName: string;
    className: string;
    subject: string;
    average: number;
    gap: number;
}

export interface MissingAssessmentItem {
    subject: string;
    assessmentName: string;
    /** 'partial_class' = sebagian siswa di kelas sudah dinilai oleh guru pada mapel & PH ini */
    source: 'partial_class';
    /** Jumlah teman sekelas yang sudah dinilai pada PH ini */
    gradedCount: number;
    /** Total siswa di kelas tersebut */
    classSize: number;
}

export interface StudentMissingGrades {
    studentId: string;
    studentName: string;
    classId: string | null;
    className: string;
    missingItems: MissingAssessmentItem[];
    subjectCount: number;
}

export interface UngradedPhSchedule {
    scheduleId: string;
    classId: string;
    className: string;
    subject: string;
    topic: string;
    suggestedAssessmentName: string;
    date: string;
    periodLabel: string;
    studentCount: number;
}

export interface GradeCompletionOptions {
    /** 'all' or a specific class_id */
    classId?: string;
    /** 'all' or '' for all subjects, or a specific subject name */
    subject?: string;
    /** '' or 'all' for all assessments, or a specific assessment name */
    assessmentName?: string;
    /** Default true: only ASH / PH / UH assessments */
    phOnly?: boolean;
    /** ISO date 'YYYY-MM-DD' for today */
    referenceToday?: string;
}

export interface GradeCompletionSummary {
    missingStudents: StudentMissingGrades[];
    ungradedSchedules: UngradedPhSchedule[];
    totalStudents: number;
    completeStudentsCount: number;
    expectedSlotCount: number;
    filledSlotCount: number;
    missingSlotCount: number;
    completionPercentage: number;
    availableSubjects: string[];
    availableAssessments: string[];
}

export const DEFAULT_KKTP = 75;

/**
 * Pattern recognizing daily assessments: ASH (Asesmen Sumatif Harian), PH (Penilaian Harian), UH (Ulangan Harian).
 */
export const ASH_PH_PATTERN = /(\bash\b|\bph\b|\buh\b|asesmen\s*sumatif\s*harian|ulangan\s*harian|penilaian\s*harian)/i;

export function isPHAssessment(name: string | null | undefined): boolean {
    if (!name) return false;
    return ASH_PH_PATTERN.test(name.trim());
}

/** A subject this far under the KKTP is critical rather than a warning. */
const CRITICAL_MARGIN = 7;
const TREND_THRESHOLD = 3;
const UNNAMED_ASSESSMENT = 'Penilaian';

const SUBJECT_COLORS = [
    '#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6',
    '#06b6d4', '#ec4899', '#14b8a6', '#f97316', '#3b82f6',
];

const collapseSpaces = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const mean = (values: number[]) => {
    const valid = values.filter((v) => Number.isFinite(v));
    return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
};
const assessmentLabel = (record: AnalyticsAcademicRecord) => record.assessment_name || UNNAMED_ASSESSMENT;

const localDateKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const parseLocalDateKey = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
};

// Normalisation

/**
 * Cleans records once at the data boundary: subjects that differ only by case
 * or spacing are merged under the first spelling seen, assessment names are
 * trimmed, and scores outside 0–100 are dropped instead of counting as 0.
 */
export function normalizeAcademicRecords<T extends AnalyticsAcademicRecord>(records: T[]): T[] {
    const subjectDisplay = new Map<string, string>();
    const normalized: T[] = [];

    for (const record of records) {
        const score = Number(record.score);
        if (!Number.isFinite(score) || score < 0 || score > 100) continue;

        const subject = collapseSpaces(record.subject) || 'Umum';
        const key = subject.toLowerCase();
        if (!subjectDisplay.has(key)) subjectDisplay.set(key, subject);

        normalized.push({
            ...record,
            score,
            subject: subjectDisplay.get(key)!,
            assessment_name: collapseSpaces(record.assessment_name) || null,
        });
    }
    return normalized;
}

// Averages and distribution

function groupScoresByStudentSubject(records: AnalyticsAcademicRecord[]) {
    const byStudent = new Map<string, Map<string, number[]>>();
    for (const r of records) {
        if (!Number.isFinite(r.score)) continue;
        let bySubject = byStudent.get(r.student_id);
        if (!bySubject) {
            bySubject = new Map();
            byStudent.set(r.student_id, bySubject);
        }
        const scores = bySubject.get(r.subject) ?? [];
        scores.push(r.score);
        bySubject.set(r.subject, scores);
    }
    return byStudent;
}

export function calculateStudentAverages(records: AnalyticsAcademicRecord[]): Map<string, number> {
    const averages = new Map<string, number>();
    groupScoresByStudentSubject(records).forEach((bySubject, studentId) => {
        averages.set(studentId, mean(Array.from(bySubject.values(), mean)));
    });
    return averages;
}

/**
 * Predicate bands follow the Kurikulum Merdeka interval method: everything
 * below the KKTP is D, and the span from KKTP to 100 is split into three.
 */
export function buildGradeDistribution(averages: number[], kktp: number): GradeDistribution[] {
    const step = (100 - kktp) / 3;
    const bLower = Math.round(kktp + step);
    const aLower = Math.round(kktp + 2 * step);

    const distribution: GradeDistribution[] = [
        { label: 'A', range: `${aLower}–100`, count: 0, color: '#22c55e', percentage: 0 },
        { label: 'B', range: `${bLower}–${aLower - 1}`, count: 0, color: '#3b82f6', percentage: 0 },
        { label: 'C', range: `${kktp}–${bLower - 1}`, count: 0, color: '#eab308', percentage: 0 },
        { label: 'D', range: `< ${kktp}`, count: 0, color: '#ef4444', percentage: 0 },
    ];

    for (const avg of averages) {
        if (avg >= aLower) distribution[0].count++;
        else if (avg >= bLower) distribution[1].count++;
        else if (avg >= kktp) distribution[2].count++;
        else distribution[3].count++;
    }

    for (const d of distribution) {
        d.percentage = averages.length > 0 ? Math.round((d.count / averages.length) * 100) : 0;
    }
    return distribution;
}

export function calculateOverallGradeStats(records: AnalyticsAcademicRecord[], kktp: number): OverallGradeStats {
    const averages = Array.from(calculateStudentAverages(records).values());
    return {
        distribution: buildGradeDistribution(averages, kktp),
        overallAverage: averages.length > 0 ? Math.round(mean(averages)) : 0,
        totalStudentsWithGrades: averages.length,
    };
}

// Per-subject statistics

function kktpStatusFor(average: number, kktp: number): SubjectStats['kktpStatus'] {
    if (average < kktp - CRITICAL_MARGIN) return 'critical';
    if (average < kktp) return 'warning';
    return 'safe';
}

/** Assessments of one subject in the order they were first entered. */
function orderedAssessments(records: AnalyticsAcademicRecord[]) {
    const byName = new Map<string, { scores: number[]; earliest: number }>();
    for (const r of records) {
        if (!Number.isFinite(r.score)) continue;
        const time = new Date(r.created_at).getTime();
        if (Number.isNaN(time)) continue;
        const name = assessmentLabel(r);
        const entry = byName.get(name) ?? { scores: [], earliest: time };
        entry.scores.push(r.score);
        if (time < entry.earliest) entry.earliest = time;
        byName.set(name, entry);
    }
    return Array.from(byName.entries())
        .map(([name, entry]) => ({ name, ...entry }))
        .sort((a, b) => a.earliest - b.earliest);
}

export function calculateSubjectStats(
    academicRecords: AnalyticsAcademicRecord[],
    kktpThreshold: number = DEFAULT_KKTP,
): SubjectStats[] {
    const bySubject = new Map<string, AnalyticsAcademicRecord[]>();
    for (const r of academicRecords) {
        if (!Number.isFinite(r.score)) continue;
        const list = bySubject.get(r.subject) ?? [];
        list.push(r);
        bySubject.set(r.subject, list);
    }

    return Array.from(bySubject.entries()).map(([subject, records]) => {
        const scoresByStudent = new Map<string, number[]>();
        for (const r of records) {
            const list = scoresByStudent.get(r.student_id) ?? [];
            list.push(r.score);
            scoresByStudent.set(r.student_id, list);
        }
        const studentAverages = Array.from(scoresByStudent.values(), mean);
        const average = Math.round(mean(studentAverages));
        const scores = records.map((r) => r.score).filter((s) => Number.isFinite(s));

        const assessments = orderedAssessments(records);
        let trend: SubjectStats['trend'] = 'stable';
        let trendDelta = 0;
        let trendFrom: string | null = null;
        let trendTo: string | null = null;
        if (assessments.length >= 2) {
            const previous = assessments[assessments.length - 2];
            const latest = assessments[assessments.length - 1];
            trendDelta = Math.round(mean(latest.scores) - mean(previous.scores));
            trendFrom = previous.name;
            trendTo = latest.name;
            if (trendDelta >= TREND_THRESHOLD) trend = 'up';
            else if (trendDelta <= -TREND_THRESHOLD) trend = 'down';
        }

        return {
            subject,
            studentCount: scoresByStudent.size,
            assessmentCount: assessments.length,
            average,
            highest: Math.max(...scores),
            lowest: Math.min(...scores),
            distribution: buildGradeDistribution(studentAverages, kktpThreshold),
            kktpStatus: kktpStatusFor(average, kktpThreshold),
            kktpGap: average - kktpThreshold,
            trend,
            trendDelta,
            trendFrom,
            trendTo,
        };
    }).sort((a, b) => a.subject.localeCompare(b.subject, 'id'));
}

// KPI

/**
 * An assessment counts as given to a class once any student in that class has
 * a grade for it; every other student in the class is then expected to have one.
 */
function calculateCompleteness(records: AnalyticsAcademicRecord[], students: Student[]) {
    const classOf = new Map<string, string>();
    const classSize = new Map<string, number>();
    const studentsByClass = new Map<string, string[]>();
    for (const s of students) {
        const classId = s.class_id ?? '';
        classOf.set(s.id, classId);
        classSize.set(classId, (classSize.get(classId) ?? 0) + 1);
        const list = studentsByClass.get(classId) ?? [];
        list.push(s.id);
        studentsByClass.set(classId, list);
    }

    const filledByKey = new Map<string, { classId: string; students: Set<string> }>();
    for (const r of records) {
        const classId = classOf.get(r.student_id);
        if (classId === undefined) continue;
        const key = `${classId}::${r.subject}::${assessmentLabel(r)}`;
        const entry = filledByKey.get(key) ?? { classId, students: new Set<string>() };
        entry.students.add(r.student_id);
        filledByKey.set(key, entry);
    }

    let expected = 0;
    let filled = 0;
    const missingStudentIds = new Set<string>();
    filledByKey.forEach((entry) => {
        const classStudentIds = studentsByClass.get(entry.classId) ?? [];
        expected += classSize.get(entry.classId) ?? 0;
        filled += entry.students.size;
        for (const studentId of classStudentIds) {
            if (!entry.students.has(studentId)) {
                missingStudentIds.add(studentId);
            }
        }
    });
    return { expected, filled, missingStudentCount: missingStudentIds.size };
}

export function calculateAcademicKPI(
    academicRecords: AnalyticsAcademicRecord[],
    students: Student[],
    subjectStats: SubjectStats[],
    kktpThreshold: number = DEFAULT_KKTP,
): AcademicKPI {
    const { overallAverage, totalStudentsWithGrades } = calculateOverallGradeStats(academicRecords, kktpThreshold);
    const totalStudents = students.length;

    const trended = subjectStats.filter((s) => s.trendFrom !== null);
    const averageTrend = trended.length > 0 ? Math.round(mean(trended.map((s) => s.trendDelta))) : 0;

    let studentsBelowKKTP = 0;
    groupScoresByStudentSubject(academicRecords).forEach((bySubject) => {
        if (Array.from(bySubject.values()).some((scores) => Math.round(mean(scores)) < kktpThreshold)) {
            studentsBelowKKTP++;
        }
    });

    const { expected, filled, missingStudentCount } = calculateCompleteness(academicRecords, students);

    return {
        overallAverage,
        averageTrend,
        assessedStudents: totalStudentsWithGrades,
        totalStudents,
        studentCoverageRate: totalStudents > 0 ? Math.round((totalStudentsWithGrades / totalStudents) * 100) : 0,
        subjectsBelowKKTP: subjectStats.filter((s) => s.kktpStatus !== 'safe').length,
        totalSubjects: subjectStats.length,
        studentsBelowKKTP,
        gradeCompleteness: expected > 0 ? Math.round((filled / expected) * 100) : 0,
        expectedGradeCount: expected,
        missingGradeCount: expected - filled,
        studentsWithMissingGrades: missingStudentCount,
    };
}

/**
 * Analyzes grade & PH completion across subjects and classes based on assessments
 * that have ALREADY been partially or fully graded by the teacher in each class
 * (at least 1 student in that class has a recorded score for that subject & assessment).
 * Subjects or assessments with 0 grades entered are never flagged.
 */
export function analyzeGradeCompletion(
    students: Array<{ id: string; name: string; class_id: string | null }>,
    classes: Array<{ id: string; name: string }>,
    academicRecords: Array<{ student_id: string; subject?: string | null; assessment_name?: string | null }>,
    _phSchedules: AnalyticsPhSchedule[] = [],
    options: GradeCompletionOptions = {},
): GradeCompletionSummary {
    const phOnly = options.phOnly ?? true;
    const classIdFilter = options.classId && options.classId !== 'all' ? options.classId : 'all';
    const subjectFilter = options.subject && options.subject !== 'all' ? options.subject.trim() : 'all';
    const assessmentFilter = options.assessmentName && options.assessmentName !== 'all' ? options.assessmentName.trim() : '';

    const classNameMap = new Map<string, string>();
    for (const c of classes) {
        classNameMap.set(c.id, c.name);
    }

    const targetStudents = classIdFilter === 'all'
        ? students
        : students.filter((s) => s.class_id === classIdFilter);

    const studentById = new Map(targetStudents.map((s) => [s.id, s]));
    const studentsByClass = new Map<string, Array<{ id: string; name: string; class_id: string | null }>>();
    for (const s of targetStudents) {
        const cId = s.class_id ?? '';
        const list = studentsByClass.get(cId) ?? [];
        list.push(s);
        studentsByClass.set(cId, list);
    }

    // Build canonical subject names so case variants ("matematika" vs "Matematika") merge cleanly
    const canonicalSubjects = new Map<string, string>();
    const getCanonicalSubject = (raw: string): string => {
        const cleaned = collapseSpaces(raw);
        if (!cleaned) return '';
        const key = cleaned.toLowerCase();
        if (!canonicalSubjects.has(key)) {
            canonicalSubjects.set(key, cleaned);
        }
        return canonicalSubjects.get(key)!;
    };

    interface AssessmentSlot {
        classId: string;
        subject: string;
        assessmentName: string;
        filledStudentIds: Set<string>;
    }

    const allSubjectsSet = new Set<string>();
    const slotsMap = new Map<string, AssessmentSlot>();

    for (const r of academicRecords) {
        const student = studentById.get(r.student_id);
        if (!student) continue;

        const subj = getCanonicalSubject(r.subject ?? '');
        if (!subj) continue;

        const assName = collapseSpaces(r.assessment_name);
        if (!assName) continue;

        if (phOnly && !isPHAssessment(assName)) continue;

        // Only subjects that actually have at least 1 matching assessment filled by the teacher are included
        allSubjectsSet.add(subj);

        const cId = student.class_id ?? '';
        const slotKey = `${cId}::${subj}::${assName}`;
        let slot = slotsMap.get(slotKey);
        if (!slot) {
            slot = {
                classId: cId,
                subject: subj,
                assessmentName: assName,
                filledStudentIds: new Set<string>(),
            };
            slotsMap.set(slotKey, slot);
        }
        slot.filledStudentIds.add(student.id);
    }

    const availableSubjects = Array.from(allSubjectsSet).sort((a, b) => a.localeCompare(b, 'id'));

    const allSlots = Array.from(slotsMap.values());
    const slotsMatchingSubject = subjectFilter === 'all'
        ? allSlots
        : allSlots.filter((s) => s.subject === subjectFilter);

    const availableAssessmentsSet = new Set<string>();
    for (const slot of slotsMatchingSubject) {
        availableAssessmentsSet.add(slot.assessmentName);
    }
    const availableAssessments = Array.from(availableAssessmentsSet).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
    );

    const activeSlots = assessmentFilter
        ? slotsMatchingSubject.filter((s) => s.assessmentName === assessmentFilter)
        : slotsMatchingSubject;

    const missingByStudent = new Map<string, MissingAssessmentItem[]>();
    let expectedSlotCount = 0;
    let filledSlotCount = 0;

    for (const slot of activeSlots) {
        // Only consider assessments where at least 1 student in that class has been graded
        if (slot.filledStudentIds.size === 0) continue;

        const classStudents = studentsByClass.get(slot.classId) ?? [];
        if (classStudents.length === 0) continue;

        expectedSlotCount += classStudents.length;
        filledSlotCount += slot.filledStudentIds.size;

        for (const s of classStudents) {
            if (!slot.filledStudentIds.has(s.id)) {
                const list = missingByStudent.get(s.id) ?? [];
                list.push({
                    subject: slot.subject,
                    assessmentName: slot.assessmentName,
                    source: 'partial_class',
                    gradedCount: slot.filledStudentIds.size,
                    classSize: classStudents.length,
                });
                missingByStudent.set(s.id, list);
            }
        }
    }

    const missingStudents: StudentMissingGrades[] = [];
    for (const s of targetStudents) {
        const items = missingByStudent.get(s.id);
        if (!items || items.length === 0) continue;

        const sortedItems = [...items].sort((a, b) =>
            a.subject.localeCompare(b.subject, 'id') ||
            a.assessmentName.localeCompare(b.assessmentName, undefined, { numeric: true, sensitivity: 'base' }),
        );
        const subjectCount = new Set(sortedItems.map((i) => i.subject)).size;

        missingStudents.push({
            studentId: s.id,
            studentName: s.name,
            classId: s.class_id,
            className: classNameMap.get(s.class_id ?? '') || '-',
            missingItems: sortedItems,
            subjectCount,
        });
    }

    missingStudents.sort((a, b) => {
        const cls = a.className.localeCompare(b.className, 'id', { numeric: true });
        if (cls !== 0) return cls;
        return a.studentName.localeCompare(b.studentName, 'id');
    });

    const missingSlotCount = Math.max(0, expectedSlotCount - filledSlotCount);
    const completionPercentage = expectedSlotCount > 0
        ? Math.round((filledSlotCount / expectedSlotCount) * 100)
        : 0;

    return {
        missingStudents,
        ungradedSchedules: [],
        totalStudents: targetStudents.length,
        completeStudentsCount: Math.max(0, targetStudents.length - missingStudents.length),
        expectedSlotCount,
        filledSlotCount,
        missingSlotCount,
        completionPercentage,
        availableSubjects,
        availableAssessments,
    };
}

// Trend series

export type AcademicTrendMode = 'weekly' | 'assessment' | 'monthly';

export function calculateAcademicTrends(
    academicRecords: AnalyticsAcademicRecord[],
    subjects: string[],
    mode: AcademicTrendMode = 'weekly',
): SubjectTrendData[] {
    return subjects.map((subject, idx) => {
        const color = SUBJECT_COLORS[idx % SUBJECT_COLORS.length];
        const records = academicRecords.filter((r) => r.subject === subject);

        if (mode === 'assessment') {
            const data = orderedAssessments(records).map(({ name, scores, earliest }) => ({
                date: localDateKey(new Date(earliest)),
                label: name,
                average: Math.round(mean(scores)),
                count: scores.length,
            }));
            return { subject, data, color };
        }

        const buckets = new Map<string, number[]>();
        for (const r of records) {
            if (!Number.isFinite(r.score)) continue;
            const d = new Date(r.created_at);
            if (Number.isNaN(d.getTime())) continue;
            const key = mode === 'monthly'
                ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
                : localDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()));
            const list = buckets.get(key) ?? [];
            list.push(r.score);
            buckets.set(key, list);
        }

        const labelFormat: Intl.DateTimeFormatOptions = mode === 'monthly'
            ? { month: 'short', year: 'numeric' }
            : { day: 'numeric', month: 'short' };

        const data = Array.from(buckets.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, scores]) => ({
                date,
                label: parseLocalDateKey(date).toLocaleDateString('id-ID', labelFormat),
                average: Math.round(mean(scores)),
                count: scores.length,
            }));
        return { subject, data, color };
    });
}

// Students below KKTP

export function findStudentsBelowKKTP(
    academicRecords: AnalyticsAcademicRecord[],
    students: Student[],
    classes: Array<{ id: string; name: string }>,
    kktpThreshold: number = DEFAULT_KKTP,
): StudentBelowKKTP[] {
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const classMap = new Map(classes.map((c) => [c.id, c.name]));

    const results: StudentBelowKKTP[] = [];
    groupScoresByStudentSubject(academicRecords).forEach((bySubject, studentId) => {
        const student = studentMap.get(studentId);
        if (!student) return;
        bySubject.forEach((scores, subject) => {
            const avg = Math.round(mean(scores));
            if (avg < kktpThreshold) {
                results.push({
                    studentId,
                    studentName: student.name,
                    className: classMap.get(student.class_id || '') || '-',
                    subject,
                    average: avg,
                    gap: avg - kktpThreshold,
                });
            }
        });
    });

    return results.sort((a, b) => a.gap - b.gap);
}

// Insights

export function generateOfflineAcademicInsights(
    subjectStats: SubjectStats[],
    kpi: AcademicKPI,
    studentsBelowKKTP: StudentBelowKKTP[],
    kktpThreshold: number = DEFAULT_KKTP,
): AcademicInsight[] {
    const insights: AcademicInsight[] = [];

    const belowSubjects = subjectStats.filter((s) => s.kktpStatus !== 'safe');
    if (belowSubjects.length > 0) {
        insights.push({
            id: 'subjects-below-kktp',
            severity: belowSubjects.some((s) => s.kktpStatus === 'critical') ? 'high' : 'warning',
            title: `${belowSubjects.length} mapel di bawah KKTP`,
            detail: `${belowSubjects.map((s) => `${s.subject} (${s.average})`).join(', ')}. Target KKTP ${kktpThreshold}.`,
            cta: { label: 'Lihat mapel', action: 'scroll-subjects' },
        });
    }

    const declining = subjectStats.filter((s) => s.trend === 'down');
    if (declining.length > 0) {
        insights.push({
            id: 'declining-trends',
            severity: 'warning',
            title: `Nilai turun di ${declining.length} mapel`,
            detail: declining
                .map((s) => `${s.subject} turun ${Math.abs(s.trendDelta)} poin dari ${s.trendFrom} ke ${s.trendTo}`)
                .join('; ') + '.',
        });
    }

    const uniqueBelow = new Set(studentsBelowKKTP.map((s) => s.studentId)).size;
    if (uniqueBelow > 0) {
        insights.push({
            id: 'students-below-kktp',
            severity: uniqueBelow >= 5 ? 'high' : 'warning',
            title: `${uniqueBelow} siswa di bawah KKTP`,
            detail: `${studentsBelowKKTP.length} nilai mapel belum mencapai ${kktpThreshold}. Mereka kandidat remedial.`,
            cta: { label: 'Lihat daftar siswa', action: 'scroll-below-kktp' },
        });
    }

    if (kpi.expectedGradeCount > 0 && kpi.gradeCompleteness < 80) {
        insights.push({
            id: 'low-completion',
            severity: 'warning',
            title: `Kelengkapan nilai ${kpi.gradeCompleteness}%`,
            detail: `${kpi.missingGradeCount} nilai belum terisi pada penilaian yang sudah berjalan.`,
            cta: { label: 'Cek yang belum dinilai', action: 'scroll-completion' },
        });
    }

    const unassessed = kpi.totalStudents - kpi.assessedStudents;
    if (unassessed > 0 && kpi.assessedStudents > 0) {
        insights.push({
            id: 'unassessed-students',
            severity: 'info',
            title: `${unassessed} siswa belum punya nilai`,
            detail: 'Belum ada satu pun nilai mapel untuk mereka di semester ini.',
            cta: { label: 'Input nilai', action: 'navigate-input' },
        });
    }

    if (insights.length === 0 && subjectStats.length > 0) {
        insights.push({
            id: 'all-good',
            severity: 'good',
            title: 'Semua mapel mencapai KKTP',
            detail: `Rata-rata keseluruhan ${kpi.overallAverage}, target KKTP ${kktpThreshold}.`,
        });
    }

    return insights;
}

const SEVERITIES: ReadonlyArray<AcademicInsight['severity']> = ['high', 'warning', 'info', 'good'];

function sanitizeAiInsight(raw: unknown, index: number, restoreNames: (text: string) => string): AcademicInsight | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const title = typeof r.title === 'string' ? restoreNames(r.title.trim()) : '';
    if (!title) return null;

    const severity = SEVERITIES.includes(r.severity as AcademicInsight['severity'])
        ? (r.severity as AcademicInsight['severity'])
        : 'info';
    const cta = r.cta as { label?: unknown; action?: unknown } | undefined;
    const validCta = cta && typeof cta.label === 'string' && INSIGHT_ACTIONS.includes(cta.action as InsightAction)
        ? { label: cta.label, action: cta.action as InsightAction }
        : undefined;

    return {
        id: typeof r.id === 'string' && r.id ? r.id : `ai-${index}`,
        severity,
        title,
        detail: typeof r.detail === 'string' ? restoreNames(r.detail) : '',
        cta: validCta,
    };
}

export async function generateAIAcademicInsights(
    subjectStats: SubjectStats[],
    kpi: AcademicKPI,
    studentsBelowKKTP: StudentBelowKKTP[],
    className: string,
    kktpThreshold: number = DEFAULT_KKTP,
): Promise<AcademicInsightResult> {
    const offline: AcademicInsightResult = {
        insights: generateOfflineAcademicInsights(subjectStats, kpi, studentsBelowKKTP, kktpThreshold),
        source: 'offline',
    };

    // Student names stay on the device: the AI sees "Siswa N" and we swap names back in.
    const sample = studentsBelowKKTP.slice(0, 5);
    const aliasIndex = new Map<string, number>();
    const aliasNames: string[] = [];
    for (const s of sample) {
        if (!aliasIndex.has(s.studentId)) {
            aliasIndex.set(s.studentId, aliasNames.length + 1);
            aliasNames.push(s.studentName);
        }
    }
    const restoreNames = (text: string) =>
        text.replace(/\bSiswa (\d+)\b/g, (match, n) => aliasNames[Number(n) - 1] ?? match);

    const systemInstruction = `Anda adalah asisten analisis akademik guru madrasah Indonesia.
Analisis data nilai siswa dan hasilkan insight dalam format JSON array.
Setiap insight memiliki: id (string), severity ("high"|"warning"|"info"|"good"), title (singkat), detail (1-2 kalimat).
Sebut siswa persis dengan label yang diberikan (mis. "Siswa 1").
Maksimal 4 insight, prioritaskan yang paling kritis.
Gunakan Bahasa Indonesia.`;

    const prompt = `Data Akademik ${className} (target KKTP ${kktpThreshold}):
- Rata-rata keseluruhan: ${kpi.overallAverage}
- Perubahan dari penilaian sebelumnya: ${kpi.averageTrend > 0 ? '+' : ''}${kpi.averageTrend} poin
- Siswa sudah dinilai: ${kpi.assessedStudents}/${kpi.totalStudents}
- Kelengkapan nilai: ${kpi.gradeCompleteness}%
- Mapel di bawah KKTP: ${kpi.subjectsBelowKKTP}/${kpi.totalSubjects}

Detail per mapel:
${subjectStats.map((s) => `- ${s.subject}: rata-rata ${s.average}, tren ${s.trend} (${s.trendDelta > 0 ? '+' : ''}${s.trendDelta}), KKTP: ${s.kktpStatus}`).join('\n')}

Siswa di bawah KKTP: ${kpi.studentsBelowKKTP} siswa, ${studentsBelowKKTP.length} nilai mapel
${sample.map((s) => `- Siswa ${aliasIndex.get(s.studentId)}: ${s.subject} = ${s.average}`).join('\n')}`;

    try {
        const response = await generateGeminiJson<unknown>(prompt, systemInstruction, 'insight');
        if (!Array.isArray(response)) return offline;
        const insights = response
            .map((raw, i) => sanitizeAiInsight(raw, i, restoreNames))
            .filter((i): i is AcademicInsight => i !== null);
        return insights.length > 0 ? { insights, source: 'ai' } : offline;
    } catch (error) {
        logger.warn('AI academic insights failed, using offline fallback', 'AcademicAnalytics', error);
        return offline;
    }
}
