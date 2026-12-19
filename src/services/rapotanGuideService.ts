import { supabase } from './supabase';
import { logger } from './logger';
import { fetchAllPages } from '../utils/fetchAllPages';
import {
  dedupeAcademicRecords,
  dedupeQuizPoints,
  dedupeViolations,
} from '../utils/academicRecordUtils';
import { DEFAULT_KKTP, normalizeAcademicRecords } from './academicAnalyticsService';
import type { AnalyticsAcademicRecord } from '../components/pages/analytics/types';
import type {
  RapotanAcademicRecordInput,
  RapotanAchievementInput,
  RapotanAttendanceInput,
  RapotanEvaluationInput,
  RapotanExtracurricularInput,
  RapotanObservationInput,
  RapotanQuizPointInput,
  RapotanStudentInput,
  RapotanViolationInput,
} from '../components/pages/bintang/utils/rapotanGuideBuilder';

const STUDENT_ID_BATCH = 100;

function batchIds(ids: string[]): string[][] {
  const result: string[][] = [];
  for (let i = 0; i < ids.length; i += STUDENT_ID_BATCH) {
    result.push(ids.slice(i, i + STUDENT_ID_BATCH));
  }
  return result;
}

interface RawExtraEnrollmentRow {
  student_id: string | null;
  extracurricular_id: string | null;
  status: string | null;
  extracurriculars: { name?: string | null } | Array<{ name?: string | null }> | null;
}

interface RawExtraGradeRow {
  student_id: string | null;
  extracurricular_id: string | null;
  grade: string | null;
  score: number | null;
  description: string | null;
  semester_id: string | null;
}

interface RawViolationRow extends RapotanViolationInput {
  created_at?: string | null;
  semester_id?: string | null;
  type?: string | null;
}

interface RawAcademicRow extends AnalyticsAcademicRecord {
  notes?: string | null;
}

interface RawQuizPointRow extends RapotanQuizPointInput {
  created_at?: string | null;
  semester_id?: string | null;
}

export interface ClassRapotanRawData {
  students: RapotanStudentInput[];
  evaluations: RapotanEvaluationInput[];
  observations: RapotanObservationInput[];
  attendance: RapotanAttendanceInput[];
  violations: RapotanViolationInput[];
  academicRecords: RapotanAcademicRecordInput[];
  quizPoints: RapotanQuizPointInput[];
  achievements: RapotanAchievementInput[];
  extracurriculars: RapotanExtracurricularInput[];
  kkm: number;
  partialLoadWarnings: string[];
}

export async function fetchClassRapotanData(params: {
  classId: string;
  semesterId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  kkm?: number;
}): Promise<ClassRapotanRawData> {
  const { classId, semesterId, startDate, endDate, kkm = DEFAULT_KKTP } = params;

  const { data: studentRows, error: stuErr } = await supabase
    .from('students')
    .select('id, name, gender, nisn, parent_name, parent_phone')
    .eq('class_id', classId)
    .is('deleted_at', null)
    .order('name', { ascending: true });

  if (stuErr) throw stuErr;
  const students = (studentRows || []) as RapotanStudentInput[];
  if (students.length === 0) {
    return {
      students: [],
      evaluations: [],
      observations: [],
      attendance: [],
      violations: [],
      academicRecords: [],
      quizPoints: [],
      achievements: [],
      extracurriculars: [],
      kkm,
      partialLoadWarnings: [],
    };
  }

  const studentIds = students.map((s) => s.id);
  const startMonth = startDate ? startDate.slice(0, 7) : undefined;
  const endMonth = endDate ? endDate.slice(0, 7) : undefined;
  const partialLoadWarnings: string[] = [];

  const evaluations: RapotanEvaluationInput[] = [];
  const observations: RapotanObservationInput[] = [];
  const attendance: RapotanAttendanceInput[] = [];
  const rawViolations: RawViolationRow[] = [];
  const rawAcademic: RawAcademicRow[] = [];
  const rawQuizPoints: RawQuizPointRow[] = [];
  const achievements: RapotanAchievementInput[] = [];
  const enrollments: RawExtraEnrollmentRow[] = [];
  const extraGrades: RawExtraGradeRow[] = [];

  const warnOnce = (label: string, err: unknown) => {
    if (!partialLoadWarnings.includes(label)) {
      partialLoadWarnings.push(label);
    }
    logger.warn(`Failed to load ${label}`, 'rapotanGuideService', err);
  };

  for (const ids of batchIds(studentIds)) {
    const [evalBatch, attBatch, vioBatch, acaBatch] = await Promise.all([
      fetchAllPages<RapotanEvaluationInput>((from, to) => {
        let q = supabase
          .from('bintang_monthly_evaluations')
          .select(
            'student_id, month, adab_score, kedisiplinan_score, kerapian_score, adab_notes, kedisiplinan_notes, kerapian_notes, catatan_wali, is_published'
          )
          .in('student_id', ids);
        if (startMonth) q = q.gte('month', startMonth);
        if (endMonth) q = q.lte('month', endMonth);
        return q.order('month', { ascending: true }).order('id', { ascending: true }).range(from, to);
      }),
      fetchAllPages<RapotanAttendanceInput>((from, to) => {
        let q = supabase
          .from('attendance')
          .select('student_id, status')
          .in('student_id', ids)
          .is('deleted_at', null);
        if (semesterId) {
          q = q.eq('semester_id', semesterId);
        } else if (startDate && endDate) {
          q = q.gte('date', startDate).lte('date', endDate);
        }
        return q.order('id', { ascending: true }).range(from, to);
      }),
      fetchAllPages<RawViolationRow>((from, to) => {
        let q = supabase
          .from('violations')
          .select(
            'student_id, date, description, severity, points, context_notes, follow_up_notes, created_at, semester_id, type'
          )
          .in('student_id', ids)
          .is('deleted_at', null);
        if (semesterId) {
          q = q.eq('semester_id', semesterId);
        } else if (startDate && endDate) {
          q = q.gte('date', startDate).lte('date', endDate);
        }
        return q.order('date', { ascending: false }).order('id', { ascending: true }).range(from, to);
      }),
      fetchAllPages<RawAcademicRow>((from, to) => {
        let q = supabase
          .from('academic_records')
          .select('student_id, subject, score, assessment_name, notes, created_at, semester_id, version')
          .in('student_id', ids)
          .is('deleted_at', null);
        if (semesterId) {
          q = q.eq('semester_id', semesterId);
        } else if (startDate && endDate) {
          q = q
            .gte('created_at', `${startDate}T00:00:00+07:00`)
            .lte('created_at', `${endDate}T23:59:59.999+07:00`);
        }
        return q.order('id', { ascending: true }).range(from, to);
      }),
    ]);

    evaluations.push(...evalBatch);
    attendance.push(...attBatch);
    rawViolations.push(...vioBatch);
    rawAcademic.push(...acaBatch);

    // Optional enrichment tables fail softly so core parent-meeting data still opens cleanly.
    const [obsResult, quizResult, achResult, extraEnrollResult, extraGradeResult] =
      await Promise.allSettled([
        fetchAllPages<RapotanObservationInput>((from, to) => {
          let q = supabase
            .from('bintang_daily_observations')
            .select('student_id, date, aspect, observation, is_positive')
            .in('student_id', ids);
          if (startDate) q = q.gte('date', startDate);
          if (endDate) q = q.lte('date', endDate);
          return q.order('date', { ascending: false }).order('id', { ascending: true }).range(from, to);
        }),
        fetchAllPages<RawQuizPointRow>((from, to) => {
          let q = supabase
            .from('quiz_points')
            .select('student_id, quiz_name, points, category, subject, quiz_date, created_at, semester_id')
            .in('student_id', ids)
            .is('deleted_at', null);
          if (semesterId) {
            q = q.eq('semester_id', semesterId);
          } else if (startDate && endDate) {
            q = q.gte('quiz_date', startDate).lte('quiz_date', endDate);
          }
          return q.order('id', { ascending: true }).range(from, to);
        }),
        fetchAllPages<RapotanAchievementInput>((from, to) => {
          let q = supabase
            .from('student_achievements')
            .select('student_id, title, category, level, rank, date')
            .in('student_id', ids)
            .is('deleted_at', null);
          if (semesterId) {
            q = q.eq('semester_id', semesterId);
          } else if (startDate && endDate) {
            q = q.gte('date', startDate).lte('date', endDate);
          }
          return q.order('date', { ascending: false }).order('id', { ascending: true }).range(from, to);
        }),
        fetchAllPages<RawExtraEnrollmentRow>((from, to) => {
          let q = supabase
            .from('student_extracurriculars')
            .select('student_id, extracurricular_id, status, extracurriculars(name)')
            .in('student_id', ids)
            .is('deleted_at', null);
          if (semesterId) q = q.eq('semester_id', semesterId);
          return q.order('id', { ascending: true }).range(from, to);
        }),
        fetchAllPages<RawExtraGradeRow>((from, to) => {
          let q = supabase
            .from('extracurricular_grades')
            .select('student_id, extracurricular_id, grade, score, description, semester_id')
            .in('student_id', ids)
            .is('deleted_at', null);
          if (semesterId) q = q.eq('semester_id', semesterId);
          return q.order('id', { ascending: true }).range(from, to);
        }),
      ]);

    if (obsResult.status === 'fulfilled') observations.push(...obsResult.value);
    else warnOnce('observasi harian BINTANG', obsResult.reason);

    if (quizResult.status === 'fulfilled') rawQuizPoints.push(...quizResult.value);
    else warnOnce('poin keaktifan', quizResult.reason);

    if (achResult.status === 'fulfilled') achievements.push(...achResult.value);
    else warnOnce('prestasi siswa', achResult.reason);

    if (extraEnrollResult.status === 'fulfilled') enrollments.push(...extraEnrollResult.value);
    else warnOnce('daftar ekstrakurikuler', extraEnrollResult.reason);

    if (extraGradeResult.status === 'fulfilled') extraGrades.push(...extraGradeResult.value);
    else warnOnce('nilai ekstrakurikuler', extraGradeResult.reason);
  }

  const dedupedAcademic = normalizeAcademicRecords(
    dedupeAcademicRecords(
      rawAcademic.map((r) => ({
        ...r,
        created_at: r.created_at || '',
        semester_id: r.semester_id ?? null,
      }))
    )
  ).map((r) => ({
    student_id: r.student_id,
    subject: r.subject,
    score: r.score,
    assessment_name: r.assessment_name ?? null,
    notes: r.notes ?? null,
    created_at: r.created_at || null,
  }));

  const normalizedRawViolations = rawViolations.map((v) => ({
    ...v,
    points: v.points ?? undefined,
  }));

  const violations: RapotanViolationInput[] = dedupeViolations(normalizedRawViolations).map((v) => ({
    student_id: v.student_id,
    date: v.date,
    description: v.description,
    severity: v.severity,
    points: v.points,
    context_notes: v.context_notes,
    follow_up_notes: v.follow_up_notes,
  }));

  const quizPoints: RapotanQuizPointInput[] = dedupeQuizPoints(rawQuizPoints).map((q) => ({
    student_id: q.student_id,
    quiz_name: q.quiz_name,
    points: q.points,
    category: q.category,
    subject: q.subject,
    quiz_date: q.quiz_date,
  }));

  // Merge extracurricular enrollments and grades per (student_id, extracurricular_id)
  const gradeByStudentExtra = new Map<string, RawExtraGradeRow>();
  for (const g of extraGrades) {
    if (!g.student_id || !g.extracurricular_id) continue;
    gradeByStudentExtra.set(`${g.student_id}::${g.extracurricular_id}`, g);
  }

  const extracurriculars: RapotanExtracurricularInput[] = [];
  const seenExtra = new Set<string>();
  for (const en of enrollments) {
    if (!en.student_id || !en.extracurricular_id) continue;
    const key = `${en.student_id}::${en.extracurricular_id}`;
    if (seenExtra.has(key)) continue;
    seenExtra.add(key);
    const rel = Array.isArray(en.extracurriculars) ? en.extracurriculars[0] : en.extracurriculars;
    const name = rel?.name?.trim();
    if (!name) continue;
    const grade = gradeByStudentExtra.get(key);
    extracurriculars.push({
      student_id: en.student_id,
      name,
      grade: grade?.grade ?? null,
      score: grade?.score ?? null,
      description: grade?.description ?? null,
    });
  }

  return {
    students,
    evaluations,
    observations,
    attendance,
    violations,
    academicRecords: dedupedAcademic,
    quizPoints,
    achievements,
    extracurriculars,
    kkm,
    partialLoadWarnings,
  };
}
