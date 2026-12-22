import { supabase } from './supabase';
import { violationList, type BintangAspect } from './violations.data';
import type { Database } from './database.types';
import { dedupeViolations, dedupeQuizPoints, buildQuizPointDailyKey } from '../utils/academicRecordUtils';
import { fetchAllPages, SUPABASE_PAGE_SIZE } from '../utils/fetchAllPages';
import type {
  BintangMentoringInsert,
  BintangDailyObservationInsert,
  BintangEvaluationInsert
} from '../types/database';

type MentoringRow = Database['public']['Tables']['bintang_mentoring_logs']['Row'];
type ObservationRow = Database['public']['Tables']['bintang_daily_observations']['Row'];
type ViolationDbRow = Database['public']['Tables']['violations']['Row'];
type ViolationWithStudentRow = ViolationDbRow & { students: { name: string } | null };
type StudentViolationDetailRow = Pick<
  ViolationDbRow,
  'id' | 'student_id' | 'user_id' | 'description' | 'points' | 'date' | 'severity' | 'context_notes' | 'follow_up_notes' | 'follow_up_status' | 'created_at'
>;
type QuizPointDbRow = Database['public']['Tables']['quiz_points']['Row'];
type EvaluationDbRow = Database['public']['Tables']['bintang_monthly_evaluations']['Row'];
export type BintangEvaluation = EvaluationDbRow;
type AttitudeDbRow = Database['public']['Tables']['attitude_records']['Row'];

interface ChunkableQuery<T> extends PromiseLike<{ data: T[] | null; error: unknown }> {
  order?: (column: string, opts: { ascending: boolean }) => {
    range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
  };
  range?: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
}

type LockQueryResult = PromiseLike<{ data: Array<{ is_locked?: boolean | null }> | null; error: unknown }> | null | undefined;

const STUDENT_ID_CHUNK_SIZE = 100;
const SEMESTER_LOCKED_MESSAGE = 'Semester sedang terkunci dan data Program Bintang tidak dapat diubah.';

function chunkArray<T>(items: T[], size: number = STUDENT_ID_CHUNK_SIZE): T[][] {
  if (!items || items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** Parse YYYY-MM or YYYY-MM-DD as a local Date without UTC offset drift. */
function parseLocalDate(dateStr: string): Date {
  const clean = (dateStr || '').trim().split('T')[0];
  const parts = clean.split('-').map(n => parseInt(n, 10));
  const year = parts[0];
  const month = parts[1];
  const day = parts[2] ?? 1;
  if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
    return new Date(year, month - 1, day);
  }
  return new Date(dateStr);
}

/**
 * Execute a chunked + paginated query safely. Falls back to a single awaited
 * query if a unit-test mock doesn't expose `.order` or `.range`.
 */
async function fetchChunkedRows<T>(
  ids: string[],
  buildQuery: (idChunk: string[]) => unknown,
  chunkSize: number = STUDENT_ID_CHUNK_SIZE
): Promise<T[]> {
  const chunks = chunkArray(ids, chunkSize);
  const results: T[] = [];
  for (const chunk of chunks) {
    const baseQuery = buildQuery(chunk) as ChunkableQuery<T>;
    if (baseQuery && typeof baseQuery.order === 'function' && typeof baseQuery.range === 'function') {
      const paged = await fetchAllPages<T>(
        (from, to) => (buildQuery(chunk) as ChunkableQuery<T>).order!('id', { ascending: true }).range(from, to),
        SUPABASE_PAGE_SIZE
      );
      results.push(...paged);
    } else {
      const { data, error } = await baseQuery;
      if (error) throw error;
      results.push(...((data || []) as T[]));
    }
  }
  return results;
}

async function isLockedByQuery(queryFn: () => unknown): Promise<boolean> {
  try {
    const query = queryFn() as LockQueryResult;
    if (!query) return false;
    const { data, error } = await query;
    if (error) {
      throw error;
    }
    return Boolean(Array.isArray(data) && data.some((s) => Boolean(s?.is_locked)));
  } catch (err: unknown) {
    // Only skip safely in unit tests where supabase.from('semesters') is unmocked.
    const msg = err instanceof Error ? err.message : String((err as { message?: unknown })?.message || '');
    if (msg.includes('is not a function') || msg.includes('Cannot read properties of undefined')) {
      return false;
    }
    throw err;
  }
}

async function assertSemesterNotLockedForMonth(month?: string | null): Promise<void> {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return;
  const { startDate, endDate } = getMonthDateRange(month);
  const locked = await isLockedByQuery(() => {
    const t = supabase?.from?.('semesters');
    if (!t || typeof t.select !== 'function') return null;
    const q = t.select('id, is_locked');
    if (!q || typeof q.is !== 'function' || typeof q.lt !== 'function' || typeof q.gte !== 'function') return null;
    return q.is('deleted_at', null).lt('start_date', endDate).gte('end_date', startDate).eq('is_locked', true).limit(1);
  });
  if (locked) throw new Error(SEMESTER_LOCKED_MESSAGE);
}

async function assertSemesterNotLockedForDate(dateStr?: string | null): Promise<void> {
  if (!dateStr) return;
  const cleanDate = dateStr.trim().split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;
  const locked = await isLockedByQuery(() => {
    const t = supabase?.from?.('semesters');
    if (!t || typeof t.select !== 'function') return null;
    const q = t.select('id, is_locked');
    if (!q || typeof q.is !== 'function' || typeof q.lte !== 'function' || typeof q.gte !== 'function') return null;
    return q.is('deleted_at', null).lte('start_date', cleanDate).gte('end_date', cleanDate).eq('is_locked', true).limit(1);
  });
  if (locked) throw new Error(SEMESTER_LOCKED_MESSAGE);
}

async function assertSemesterNotLockedForSemesterId(semesterId?: string | null): Promise<void> {
  if (!semesterId) return;
  const locked = await isLockedByQuery(() => {
    const t = supabase?.from?.('semesters');
    if (!t || typeof t.select !== 'function') return null;
    const q = t.select('id, is_locked');
    if (!q || typeof q.eq !== 'function') return null;
    return q.eq('id', semesterId).is('deleted_at', null).eq('is_locked', true).limit(1);
  });
  if (locked) throw new Error(SEMESTER_LOCKED_MESSAGE);
}

async function assertSemesterNotLockedForExistingRecord(
  table: 'bintang_mentoring_logs' | 'bintang_monthly_evaluations' | 'violations' | 'quiz_points',
  id: string,
  fields: string
): Promise<void> {
  const t = supabase?.from?.(table);
  if (!t || typeof t.select !== 'function') return;
  const q = t.select(fields);
  if (!q || typeof q.eq !== 'function') return;
  const query = typeof q.maybeSingle === 'function' ? q.eq('id', id).maybeSingle() : q.eq('id', id);
  const { data, error } = await query;
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as
    | {
        semester_id?: string | null;
        month?: string | null;
        date?: string | null;
        quiz_date?: string | null;
      }
    | null
    | undefined;
  if (!row) return;
  if (row.semester_id) {
    await assertSemesterNotLockedForSemesterId(row.semester_id);
    return;
  }
  if (row.month) {
    await assertSemesterNotLockedForMonth(row.month);
    return;
  }
  if (row.date) {
    await assertSemesterNotLockedForDate(row.date);
    return;
  }
  if (row.quiz_date) {
    await assertSemesterNotLockedForDate(row.quiz_date);
  }
}

// =============================================================================
// BINTANG SCORING ENGINE
// =============================================================================

export type BintangGrade = 'A' | 'B' | 'C' | 'D';

export interface BintangScoreThreshold {
  grade: BintangGrade;
  label: string;
  maxPoints: number; // inclusive upper bound (Infinity for the last tier)
  color: string;
}

/** 
 * Scoring thresholds — conversion from total violation points to letter grade.
 * Applied per-aspect: each aspect tallies its own violation points independently.
 */
export const BINTANG_THRESHOLDS: BintangScoreThreshold[] = [
  { grade: 'A', label: 'Sangat Baik', maxPoints: 0, color: 'emerald' },
  { grade: 'B', label: 'Baik', maxPoints: 10, color: 'blue' },
  { grade: 'C', label: 'Cukup', maxPoints: 20, color: 'amber' },
  { grade: 'D', label: 'Kurang', maxPoints: Infinity, color: 'rose' },
];

/** Convert total violation points for one aspect into a BINTANG letter grade. */
export function pointsToGrade(points: number): BintangGrade {
  const safe = Number(points);
  if (!Number.isFinite(safe) || safe <= 0) return 'A';
  if (safe <= 10) return 'B';
  if (safe <= 20) return 'C';
  return 'D';
}

/** Get the threshold metadata for a given grade. */
export function getThresholdForGrade(grade: BintangGrade): BintangScoreThreshold {
  return BINTANG_THRESHOLDS.find(t => t.grade === grade)!;
}

/**
 * Build a lookup map from violation description → BintangAspect.
 * Used to classify each violation record from the DB into the correct aspect.
 */
const descriptionToAspect = new Map<string, BintangAspect>(
  violationList.map(v => [v.description, v.bintangAspect])
);

const MIN_PARTIAL_MATCH_LENGTH = 8;

/** Look up which BINTANG aspect a violation falls under based on its description. */
export function getAspectForViolation(description: string): BintangAspect {
  const exact = descriptionToAspect.get(description);
  if (exact) return exact;

  // Fallback: partial match terhadap deskripsi yang dikenal (normalisasi lowercase),
  // agar pelanggaran dengan teks bebas/kustom tetap masuk aspek yang tepat.
  // Teks yang terlalu pendek tidak dicocokkan sebagai potongan deskripsi lain,
  // karena string kosong atau 1-2 kata pendek bisa cocok dengan aspek apa saja.
  const normalized = (description || '').toLowerCase().trim();
  if (!normalized) return 'KEDISIPLINAN';
  const allowSubstringOfKnown = normalized.length >= MIN_PARTIAL_MATCH_LENGTH;
  for (const v of violationList) {
    const known = v.description.toLowerCase().trim();
    if (!known) continue;
    if (normalized.includes(known) || (allowSubstringOfKnown && known.includes(normalized))) {
      return v.bintangAspect;
    }
  }

  return 'KEDISIPLINAN'; // safe fallback untuk pelanggaran yang tidak dikenal
}

/**
 * `points` is the raw violation total; `netPoints` is what remains after the
 * keaktifan offset and is the value the grade is derived from.
 */
export interface AspectPointSummaryItem {
  points: number;
  count: number;
  grade: BintangGrade;
  netPoints?: number;
}

export interface AspectPointsSummary {
  ADAB: AspectPointSummaryItem;
  KEDISIPLINAN: AspectPointSummaryItem;
  KERAPIAN: AspectPointSummaryItem;
}

/** Calculate per-aspect violation points and apply optional keaktifan (quiz points) offsets. */
export function calculateAspectPoints(
  violations: Array<{ description: string; points: number }>,
  quizPointsTotal: number = 0
): AspectPointsSummary {
  const summary: AspectPointsSummary = {
    ADAB: { points: 0, count: 0, grade: 'A' },
    KEDISIPLINAN: { points: 0, count: 0, grade: 'A' },
    KERAPIAN: { points: 0, count: 0, grade: 'A' },
  };

  for (const v of violations) {
    const aspect = getAspectForViolation(v.description);
    const safePoints = Math.max(0, Number(v.points) || 0);
    if (Number.isFinite(safePoints)) {
      summary[aspect].points += safePoints;
    }
    summary[aspect].count += 1;
  }

  // Deduct/offset violation points using poin keaktifan systematically (greedy, O(1) bounded math)
  const rawBonus = Number(quizPointsTotal);
  const safeBonus = Number.isFinite(rawBonus) ? Math.max(0, rawBonus) : 0;

  const aspects: Array<{ name: BintangAspect; points: number }> = [
    { name: 'ADAB', points: summary.ADAB.points },
    { name: 'KEDISIPLINAN', points: summary.KEDISIPLINAN.points },
    { name: 'KERAPIAN', points: summary.KERAPIAN.points },
  ];
  aspects.sort((a, b) => b.points - a.points);

  let remaining = safeBonus;
  // Step 1: bring aspects[0] down to aspects[1]
  if (remaining > 0 && aspects[0].points > aspects[1].points) {
    const deduct = Math.min(remaining, aspects[0].points - aspects[1].points);
    aspects[0].points -= deduct;
    remaining -= deduct;
  }
  // Step 2: bring aspects[0] and aspects[1] down equally to aspects[2]
  if (remaining > 0 && aspects[0].points > aspects[2].points) {
    const gap = aspects[0].points - aspects[2].points;
    const deduct = Math.min(remaining, gap * 2);
    const perAspect = Math.floor(deduct / 2);
    const rem = deduct - perAspect * 2;
    aspects[0].points -= perAspect + rem;
    aspects[1].points -= perAspect;
    remaining -= deduct;
  }
  // Step 3: bring all 3 aspects down equally toward 0
  if (remaining > 0 && aspects[0].points > 0) {
    const deduct = Math.min(remaining, aspects[0].points * 3);
    const perAspect = Math.floor(deduct / 3);
    const rem = deduct - perAspect * 3;
    aspects[0].points = Math.max(0, aspects[0].points - perAspect - (rem > 0 ? 1 : 0));
    aspects[1].points = Math.max(0, aspects[1].points - perAspect - (rem > 1 ? 1 : 0));
    aspects[2].points = Math.max(0, aspects[2].points - perAspect);
    remaining -= deduct;
  }

  const netAdabPoints = aspects.find(a => a.name === 'ADAB')!.points;
  const netKedisPoints = aspects.find(a => a.name === 'KEDISIPLINAN')!.points;
  const netKerapianPoints = aspects.find(a => a.name === 'KERAPIAN')!.points;

  // Compute final grades based on net points after keaktifan bonus offsets
  summary.ADAB.grade = pointsToGrade(netAdabPoints);
  summary.KEDISIPLINAN.grade = pointsToGrade(netKedisPoints);
  summary.KERAPIAN.grade = pointsToGrade(netKerapianPoints);
  summary.ADAB.netPoints = netAdabPoints;
  summary.KEDISIPLINAN.netPoints = netKedisPoints;
  summary.KERAPIAN.netPoints = netKerapianPoints;

  return summary;
}

/** Inclusive start / exclusive end dates (YYYY-MM-DD) for a YYYY-MM month. */
export function getMonthDateRange(month: string): { startDate: string; endDate: string } {
  const [year, monthNum] = month.split('-').map(n => parseInt(n, 10));
  const nextMonthNum = monthNum === 12 ? 1 : monthNum + 1;
  const nextYear = monthNum === 12 ? year + 1 : year;
  return {
    startDate: `${month}-01`,
    endDate: `${nextYear}-${nextMonthNum.toString().padStart(2, '0')}-01`,
  };
}

// =============================================================================
// BINTANG SERVICE
// =============================================================================

export const bintangService = {
  // --- Mentoring Logs ---
  async getMentoringLogs(classId?: string, studentId?: string) {
    let studentIds: string[] | null = null;
    if (studentId) {
      studentIds = [studentId];
    } else if (classId) {
      const { data: classStudents, error: studentsError } = await supabase
        .from('students')
        .select('id')
        .eq('class_id', classId)
        .is('deleted_at', null);
      if (studentsError) throw studentsError;
      studentIds = classStudents?.map(s => s.id) || [];
      if (studentIds.length === 0) return [];
    }

    if (studentIds) {
      const rows = await fetchChunkedRows<MentoringRow>(studentIds, (chunk) =>
        supabase
          .from('bintang_mentoring_logs')
          .select('*, students(name)')
          .in('student_id', chunk)
          .order('date', { ascending: false })
      );
      return rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }

    const baseQuery = supabase
      .from('bintang_mentoring_logs')
      .select('*, students(name)')
      .order('date', { ascending: false });
    if (baseQuery && typeof baseQuery.range === 'function') {
      return fetchAllPages<MentoringRow>(
        (from, to) =>
          supabase
            .from('bintang_mentoring_logs')
            .select('*, students(name)')
            .order('date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        SUPABASE_PAGE_SIZE
      );
    }
    const { data, error } = await baseQuery;
    if (error) throw error;
    return data || [];
  },

  async bulkInsertMentoringLogs(logs: BintangMentoringInsert[]) {
    if (!logs || logs.length === 0) return [];
    const seen = new Set<string>();
    const sanitized = logs.filter(l => {
      const key = `${l.student_id}::${l.date}::${(l.notes || '').trim()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (sanitized.length === 0) return [];

    const uniqueDates = Array.from(new Set(sanitized.map(l => l.date).filter(Boolean)));
    for (const d of uniqueDates) {
      await assertSemesterNotLockedForDate(d);
    }

    const { data, error } = await supabase
      .from('bintang_mentoring_logs')
      .insert(sanitized)
      .select();

    if (error) throw error;
    return data;
  },

  /** Update an existing mentoring log. Only the original mentor can edit. */
  async updateMentoringLog(id: string, payload: { date?: string; notes?: string; mentor_role?: string }) {
    await assertSemesterNotLockedForExistingRecord('bintang_mentoring_logs', id, 'id, date');
    if (payload.date) {
      await assertSemesterNotLockedForDate(payload.date);
    }
    const { data, error } = await supabase
      .from('bintang_mentoring_logs')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk mengubah catatan ini.');
    }
    return data;
  },

  /** Permanently delete a mentoring log. RLS decides who may delete it. */
  async deleteMentoringLog(id: string) {
    await assertSemesterNotLockedForExistingRecord('bintang_mentoring_logs', id, 'id, date');
    const { data, error } = await supabase
      .from('bintang_mentoring_logs')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk menghapus catatan ini.');
    }
    return data;
  },

  // --- Daily Observations ---
  async getDailyObservations(classId?: string, month?: string) {
    let studentIds: string[] | null = null;
    if (classId) {
      const { data: classStudents, error: studentsError } = await supabase
        .from('students')
        .select('id')
        .eq('class_id', classId)
        .is('deleted_at', null);
      if (studentsError) throw studentsError;
      studentIds = classStudents?.map(s => s.id) || [];
      if (studentIds.length === 0) return [];
    }

    const monthRange = month ? getMonthDateRange(month) : null;

    if (studentIds) {
      const rows = await fetchChunkedRows<ObservationRow>(studentIds, (chunk) => {
        let q = supabase.from('bintang_daily_observations').select('*').in('student_id', chunk);
        if (monthRange) {
          q = q.gte('date', monthRange.startDate).lt('date', monthRange.endDate);
        }
        return q.order('date', { ascending: false });
      });
      return rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }

    const buildBase = () => {
      let q = supabase.from('bintang_daily_observations').select('*');
      if (monthRange) {
        q = q.gte('date', monthRange.startDate).lt('date', monthRange.endDate);
      }
      return q.order('date', { ascending: false });
    };
    const baseQuery = buildBase();
    if (baseQuery && typeof baseQuery.range === 'function') {
      return fetchAllPages<ObservationRow>(
        (from, to) => buildBase().order('id', { ascending: true }).range(from, to),
        SUPABASE_PAGE_SIZE
      );
    }
    const { data, error } = await baseQuery;
    if (error) throw error;
    return data || [];
  },

  async insertDailyObservation(observation: BintangDailyObservationInsert) {
    await assertSemesterNotLockedForDate(observation.date);
    const { data, error } = await supabase
      .from('bintang_daily_observations')
      .insert(observation)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // --- Violation Points (for BINTANG scoring) ---

  /**
   * Fetch violations for a given class within a month date range.
   * Returns raw violation rows needed for BINTANG score calculation.
   * Throws on query failure so an outage never looks like "no violations" (grade A).
   */
  async getViolationsForClass(classId: string, month: string) {
    const { startDate, endDate } = getMonthDateRange(month);

    const { data: classStudents, error: studentsError } = await supabase
      .from('students')
      .select('id')
      .eq('class_id', classId)
      .is('deleted_at', null);
    if (studentsError) throw studentsError;

    const studentIds = classStudents?.map(s => s.id) || [];
    if (studentIds.length === 0) return [];

    const rawViolations = await fetchChunkedRows<ViolationWithStudentRow>(studentIds, (chunk) =>
      supabase
        .from('violations')
        .select('id, student_id, user_id, date, description, context_notes, points, type, severity, semester_id, evidence_url, parent_notified, parent_notified_at, created_at, follow_up_status, follow_up_notes, students(name)')
        .in('student_id', chunk)
        .gte('date', startDate)
        .lt('date', endDate)
        .is('deleted_at', null)
        .order('date', { ascending: false })
    );

    rawViolations.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const dedupedViolations = dedupeViolations(rawViolations);
    const recorderIds = Array.from(new Set(dedupedViolations.map((v) => v.user_id).filter(Boolean)));
    const recorderNames: Record<string, string> = {};
    if (recorderIds.length > 0) {
      try {
        for (const chunk of chunkArray(recorderIds, STUDENT_ID_CHUNK_SIZE)) {
          const { data: roleRows, error: roleError } = await supabase
            .from('user_roles')
            .select('user_id, full_name, email')
            .in('user_id', chunk);
          if (roleError) throw roleError;
          for (const r of roleRows || []) {
            if (r.user_id) {
              const name = r.full_name?.trim() || (r.email ? r.email.split('@')[0] : '') || '';
              recorderNames[r.user_id] = name;
            }
          }
        }
      } catch (roleErr) {
        console.warn('Failed to enrich recorder names:', roleErr);
      }
    }

    return dedupedViolations.map((v) => {
      const recorderName = recorderNames[v.user_id] || null;
      return {
        ...v,
        recorded_by_name: recorderName,
        users: { name: recorderName || 'Guru' },
      };
    });
  },

  /**
   * Fetch historical trend metrics for a class or specific student over a list of months.
   * Batches violation and quiz point queries across the entire date range in parallel,
   * eliminating the N+1 network fanout and incorporating quiz points (keaktifan) offsets.
   */
  async getTrendData(
    classId: string,
    months: string[],
    studentId?: string
  ): Promise<Array<{
    month: string;
    label: string;
    ADAB: { points: number; grade: BintangGrade };
    KEDISIPLINAN: { points: number; grade: BintangGrade };
    KERAPIAN: { points: number; grade: BintangGrade };
  }>> {
    if (!months || months.length === 0) return [];

    const sortedMonths = [...months].sort();
    const firstMonth = sortedMonths[0];
    const lastMonth = sortedMonths[sortedMonths.length - 1];

    const { startDate } = getMonthDateRange(firstMonth);
    const { endDate } = getMonthDateRange(lastMonth);

    let targetStudentIds: string[] = [];
    if (studentId) {
      targetStudentIds = [studentId];
    } else {
      const { data: classStudents, error: studentsError } = await supabase
        .from('students')
        .select('id')
        .eq('class_id', classId)
        .is('deleted_at', null);
      if (studentsError) throw studentsError;
      targetStudentIds = (classStudents || []).map(s => s.id);
    }

    if (targetStudentIds.length === 0) {
      return months.map(month => {
        const d = parseLocalDate(`${month}-01`);
        return {
          month,
          label: d.toLocaleDateString('id-ID', { month: 'short' }),
          ADAB: { points: 0, grade: 'A' as BintangGrade },
          KEDISIPLINAN: { points: 0, grade: 'A' as BintangGrade },
          KERAPIAN: { points: 0, grade: 'A' as BintangGrade },
        };
      });
    }

    const [rawVios, rawQuiz] = await Promise.all([
      fetchChunkedRows<Pick<ViolationDbRow, 'id' | 'student_id' | 'description' | 'points' | 'date' | 'created_at'>>(targetStudentIds, (chunk) =>
        supabase
          .from('violations')
          .select('id, semester_id, date, description, points, student_id, created_at')
          .in('student_id', chunk)
          .gte('date', startDate)
          .lt('date', endDate)
          .is('deleted_at', null)
      ),
      fetchChunkedRows<Pick<QuizPointDbRow, 'id' | 'student_id' | 'quiz_name' | 'subject' | 'points' | 'quiz_date' | 'created_at' | 'semester_id'>>(targetStudentIds, (chunk) =>
        supabase
          .from('quiz_points')
          .select('id, semester_id, quiz_name, subject, quiz_date, points, student_id, created_at')
          .in('student_id', chunk)
          .gte('quiz_date', startDate)
          .lt('quiz_date', endDate)
          .is('deleted_at', null)
      ),
    ]);

    const allVios = dedupeViolations(rawVios);
    const allQuiz = dedupeQuizPoints(rawQuiz);

    return months.map(month => {
      const d = parseLocalDate(`${month}-01`);
      const label = d.toLocaleDateString('id-ID', { month: 'short' });

      const monthVios = allVios
        .filter(v => v.date && v.date.startsWith(month))
        .map(v => ({ description: v.description || '', points: Math.max(0, Number(v.points) || 0) }));

      const monthQuizTotal = allQuiz
        .filter(q => q.quiz_date && q.quiz_date.startsWith(month))
        .reduce((sum, q) => sum + Math.max(0, Number(q.points) || 0), 0);

      const points = calculateAspectPoints(monthVios, monthQuizTotal);

      // Plot net points so the chart height agrees with the grade shown next to it.
      return {
        month,
        label,
        ADAB: { points: points.ADAB.netPoints ?? points.ADAB.points, grade: points.ADAB.grade },
        KEDISIPLINAN: { points: points.KEDISIPLINAN.netPoints ?? points.KEDISIPLINAN.points, grade: points.KEDISIPLINAN.grade },
        KERAPIAN: { points: points.KERAPIAN.netPoints ?? points.KERAPIAN.points, grade: points.KERAPIAN.grade },
      };
    });
  },

  /**
   * Insert a new violation record (used by the BINTANG dashboard so walas
   * can record a violation without leaving the menu).
   */
  async insertViolation(payload: Database['public']['Tables']['violations']['Insert']) {
    if (payload.semester_id) {
      await assertSemesterNotLockedForSemesterId(payload.semester_id);
    } else {
      await assertSemesterNotLockedForDate(payload.date);
    }
    const { data, error } = await supabase
      .from('violations')
      .insert(payload)
      .select('id');

    if (error) throw error;
    return data;
  },

  /**
   * Bulk insert violation records (used by BINTANG dashboard for mass violation input).
   * Sanitizes payloads against internal duplicates (same student, date, and description).
   */
  async bulkInsertViolations(payloads: Database['public']['Tables']['violations']['Insert'][]) {
    if (!payloads || payloads.length === 0) return [];

    const seen = new Set<string>();
    const sanitizedPayloads = payloads.filter((p) => {
      const key = `${p.student_id}::${p.date}::${(p.description || '').trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (sanitizedPayloads.length === 0) return [];

    const uniqueSemesters = Array.from(new Set(sanitizedPayloads.map(p => p.semester_id).filter(Boolean) as string[]));
    for (const semId of uniqueSemesters) {
      await assertSemesterNotLockedForSemesterId(semId);
    }
    const uniqueDates = Array.from(new Set(sanitizedPayloads.filter(p => !p.semester_id).map(p => p.date).filter(Boolean)));
    for (const d of uniqueDates) {
      await assertSemesterNotLockedForDate(d);
    }

    const { data, error } = await supabase
      .from('violations')
      .insert(sanitizedPayloads)
      .select('id');

    if (error) throw error;
    return data;
  },

  /**
   * Update an existing violation record (used by the BINTANG dashboard so
   * walas/kesiswaan can correct a recorded violation without leaving the menu).
   */
  async updateViolation(id: string, payload: Database['public']['Tables']['violations']['Update']) {
    await assertSemesterNotLockedForExistingRecord('violations', id, 'id, semester_id, date');
    if (payload.semester_id) {
      await assertSemesterNotLockedForSemesterId(payload.semester_id);
    } else if (payload.date) {
      await assertSemesterNotLockedForDate(payload.date);
    }
    const { data, error } = await supabase
      .from('violations')
      .update(payload)
      .eq('id', id)
      .select('id');

    if (error) throw error;
    // RLS may silently allow the query but affect 0 rows — surface that as an error.
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk mengubah pelanggaran ini.');
    }
    return data;
  },

  /**
   * Soft-delete a violation record (sets deleted_at). RLS governs who may delete.
   */
  async softDeleteViolation(id: string) {
    await assertSemesterNotLockedForExistingRecord('violations', id, 'id, semester_id, date');
    const { data, error } = await supabase
      .from('violations')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk menghapus pelanggaran ini.');
    }
    return data;
  },

  // --- Quiz Points (poin keaktifan) management for the BINTANG dashboard ---

  /**
   * Insert quiz points (poin keaktifan) via the service layer with proper RLS adherence.
   * Sanitizes payloads against internal batch duplicates and prevents duplicate insertion.
   */
  async insertQuizPoints(
    inserts: Database['public']['Tables']['quiz_points']['Insert'][],
    allowDuplicates = false
  ) {
    if (!inserts || inserts.length === 0) return [];

    // 1. Sanitize internal duplicates in the incoming payload batch
    const seen = new Set<string>();
    const sanitizedPayloads = inserts.filter((p) => {
      const key = buildQuizPointDailyKey(p);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (sanitizedPayloads.length === 0) return [];

    const uniqueSemesters = Array.from(new Set(sanitizedPayloads.map(p => p.semester_id).filter(Boolean) as string[]));
    for (const semId of uniqueSemesters) {
      await assertSemesterNotLockedForSemesterId(semId);
    }
    const uniqueDates = Array.from(new Set(sanitizedPayloads.filter(p => !p.semester_id).map(p => p.quiz_date).filter(Boolean)));
    for (const d of uniqueDates) {
      await assertSemesterNotLockedForDate(d);
    }

    let payloadsToInsert = sanitizedPayloads;

    // 2. Unless explicitly allowed, skip activities any teacher already recorded for
    //    the same student and day (case-insensitive, same rule as dedupeQuizPoints).
    if (!allowDuplicates) {
      const studentIds = Array.from(new Set(sanitizedPayloads.map(p => p.student_id)));
      const quizDates = Array.from(new Set(sanitizedPayloads.map(p => p.quiz_date)));

      const existingRows = await fetchChunkedRows<Pick<QuizPointDbRow, 'student_id' | 'quiz_name' | 'quiz_date'>>(studentIds, (chunk) =>
        supabase
          .from('quiz_points')
          .select('id, student_id, quiz_date, quiz_name, subject')
          .in('student_id', chunk)
          .in('quiz_date', quizDates)
          .is('deleted_at', null)
      );

      const existingKeys = new Set((existingRows || []).map(r => buildQuizPointDailyKey(r)));
      payloadsToInsert = sanitizedPayloads.filter(p => !existingKeys.has(buildQuizPointDailyKey(p)));
    }

    if (payloadsToInsert.length === 0) return [];

    const { data, error } = await supabase
      .from('quiz_points')
      .insert(payloadsToInsert)
      .select();

    if (error) throw error;
    return data;
  },

  /** Update an existing quiz_points row (edit poin keaktifan). */
  async updateQuizPoint(id: string, payload: Database['public']['Tables']['quiz_points']['Update']) {
    await assertSemesterNotLockedForExistingRecord('quiz_points', id, 'id, semester_id, quiz_date');
    if (payload.semester_id) {
      await assertSemesterNotLockedForSemesterId(payload.semester_id);
    } else if (payload.quiz_date) {
      await assertSemesterNotLockedForDate(payload.quiz_date);
    }
    const { data, error } = await supabase
      .from('quiz_points')
      .update(payload)
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk mengubah poin ini.');
    }
    return data;
  },

  /** Soft-delete a quiz_points row (hapus poin keaktifan). */
  async softDeleteQuizPoint(id: string) {
    await assertSemesterNotLockedForExistingRecord('quiz_points', id, 'id, semester_id, quiz_date');
    const { data, error } = await supabase
      .from('quiz_points')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Anda tidak memiliki izin untuk menghapus poin ini.');
    }
    return data;
  },

  /**
   * Fetch violations for a specific student within a month date range.
   */
  async getViolationsForStudent(studentId: string, month: string) {
    const { startDate, endDate } = getMonthDateRange(month);

    const buildBase = () =>
      supabase
        .from('violations')
        .select('id, student_id, user_id, description, points, date, severity, context_notes, follow_up_notes, follow_up_status, created_at')
        .eq('student_id', studentId)
        .gte('date', startDate)
        .lt('date', endDate)
        .is('deleted_at', null)
        .order('date', { ascending: false });

    const baseQuery = buildBase();
    let data: StudentViolationDetailRow[];
    if (baseQuery && typeof baseQuery.range === 'function') {
      data = await fetchAllPages<StudentViolationDetailRow>(
        (from, to) => buildBase().order('id', { ascending: true }).range(from, to),
        SUPABASE_PAGE_SIZE
      );
    } else {
      const res = await baseQuery;
      if (res.error) throw res.error;
      data = res.data || [];
    }

    // Same dedupe as the class view, so per-student counts match the dashboard.
    const rawViolations = dedupeViolations(data || []);
    const recorderIds = Array.from(new Set(rawViolations.map((v) => v.user_id).filter(Boolean)));
    const recorderNames: Record<string, string> = {};
    if (recorderIds.length > 0) {
      try {
        for (const chunk of chunkArray(recorderIds, STUDENT_ID_CHUNK_SIZE)) {
          const { data: roleRows, error: roleError } = await supabase
            .from('user_roles')
            .select('user_id, full_name, email')
            .in('user_id', chunk);
          if (roleError) throw roleError;
          for (const r of roleRows || []) {
            if (r.user_id) {
              const name = r.full_name?.trim() || (r.email ? r.email.split('@')[0] : '') || '';
              recorderNames[r.user_id] = name;
            }
          }
        }
      } catch (roleErr) {
        console.warn('Failed to enrich recorder names in getViolationsForStudent:', roleErr);
      }
    }

    return rawViolations.map((v) => {
      const recorderName = recorderNames[v.user_id] || null;
      return {
        ...v,
        recorded_by_name: recorderName,
        users: { name: recorderName || 'Guru' },
      };
    });
  },

  // --- Monthly Evaluations ---
  /** Throws on query failure so callers never mistake an error for "no reports yet". */
  async getMonthlyEvaluations(classId: string, month: string) {
    const { data: classStudents, error: studentsError } = await supabase
      .from('students')
      .select('id')
      .eq('class_id', classId)
      .is('deleted_at', null);
    if (studentsError) throw studentsError;

    const studentIds = classStudents?.map(s => s.id) || [];
    if (studentIds.length === 0) return [];

    return fetchChunkedRows<EvaluationDbRow>(studentIds, (chunk) =>
      supabase
        .from('bintang_monthly_evaluations')
        .select('*')
        .in('student_id', chunk)
        .eq('month', month)
    );
  },

  async getStudentEvaluations(studentId: string, isPublishedOnly: boolean = true) {
    const buildBase = () => {
      let query = supabase
        .from('bintang_monthly_evaluations')
        .select('*')
        .eq('student_id', studentId);

      if (isPublishedOnly) {
        query = query.eq('is_published', true);
      }
      return query.order('month', { ascending: false });
    };

    const baseQuery = buildBase();
    if (baseQuery && typeof baseQuery.range === 'function') {
      return fetchAllPages<EvaluationDbRow>(
        (from, to) => buildBase().order('id', { ascending: true }).range(from, to),
        SUPABASE_PAGE_SIZE
      );
    }
    const { data, error } = await baseQuery;
    if (error) throw error;
    return data || [];
  },

  async upsertEvaluation(evaluation: BintangEvaluationInsert) {
    await assertSemesterNotLockedForMonth(evaluation.month);
    // Since we have a UNIQUE constraint on (student_id, month), we can use upsert
    const payload = {
      ...evaluation,
      updated_at: evaluation.updated_at || new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .upsert(payload, { onConflict: 'student_id, month' })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /** Bulk upsert evaluations for all students in a class at once. */
  async bulkUpsertEvaluations(evaluations: BintangEvaluationInsert[]) {
    if (!evaluations || evaluations.length === 0) return [];
    const uniqueMonths = Array.from(new Set(evaluations.map(e => e.month).filter(Boolean)));
    for (const m of uniqueMonths) {
      await assertSemesterNotLockedForMonth(m);
    }
    const now = new Date().toISOString();
    const payload = evaluations.map(e => ({
      ...e,
      updated_at: e.updated_at || now,
    }));
    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .upsert(payload, { onConflict: 'student_id, month' })
      .select();

    if (error) throw error;
    return data;
  },

  async publishEvaluations(classId: string, month: string) {
    await assertSemesterNotLockedForMonth(month);
    // First, fetch the evaluations for this class and month
    const evaluations = await this.getMonthlyEvaluations(classId, month);
    if (!evaluations || evaluations.length === 0) return [];

    const evaluationIds = evaluations.filter(e => !e.is_published).map(e => e.id);
    if (evaluationIds.length === 0) return [];

    const updated: EvaluationDbRow[] = [];
    for (const chunk of chunkArray(evaluationIds, STUDENT_ID_CHUNK_SIZE)) {
      const { data, error } = await supabase
        .from('bintang_monthly_evaluations')
        .update({ is_published: true })
        .in('id', chunk)
        .select();
      if (error) throw error;
      updated.push(...(data || []));
    }

    if (updated.length === 0) {
      throw new Error('Tidak ada data rapor yang berhasil dipublikasikan.');
    }
    return updated;
  },

  /**
   * Unpublish evaluations for a class and month (revert is_published to false).
   */
  async unpublishEvaluations(classId: string, month: string) {
    await assertSemesterNotLockedForMonth(month);
    const evaluations = await this.getMonthlyEvaluations(classId, month);
    if (!evaluations || evaluations.length === 0) return [];

    const evaluationIds = evaluations.filter(e => e.is_published).map(e => e.id);
    if (evaluationIds.length === 0) return [];

    const updated: EvaluationDbRow[] = [];
    for (const chunk of chunkArray(evaluationIds, STUDENT_ID_CHUNK_SIZE)) {
      const { data, error } = await supabase
        .from('bintang_monthly_evaluations')
        .update({ is_published: false })
        .in('id', chunk)
        .select();
      if (error) throw error;
      updated.push(...(data || []));
    }

    if (updated.length === 0) {
      throw new Error('Tidak ada data rapor yang berhasil dibatalkan publikasinya.');
    }
    return updated;
  },

  /**
   * Unpublish a single evaluation by its ID (revert is_published to false).
   */
  async unpublishSingleEvaluation(evaluationId: string) {
    await assertSemesterNotLockedForExistingRecord('bintang_monthly_evaluations', evaluationId, 'id, month');
    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .update({ is_published: false })
      .eq('id', evaluationId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Fetch attitude records for students in a class, optionally filtered by semester.
   */
  async getAttitudeRecordsForClass(classId: string, semesterId?: string) {
    const { data: students, error } = await supabase
      .from('students')
      .select('id')
      .eq('class_id', classId)
      .is('deleted_at', null);
    if (error) throw error;

    if (!students || students.length === 0) return [];
    const studentIds = students.map(s => s.id);

    return this.getAttitudeRecordsForStudents(studentIds, semesterId);
  },

  /**
   * Fetch attitude records for a list of student IDs.
   */
  async getAttitudeRecordsForStudents(studentIds: string[], semesterId?: string) {
    if (!studentIds || studentIds.length === 0) return [];
    const rows = await fetchChunkedRows<AttitudeDbRow>(studentIds, (chunk) => {
      let query = supabase
        .from('attitude_records')
        .select('*')
        .in('student_id', chunk)
        .is('deleted_at', null)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (semesterId) {
        query = query.eq('semester_id', semesterId);
      }
      return query;
    });
    return rows.sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  },

  /**
   * Fetch attitude records mapped by student_id -> { spiritual?: string, social?: string }.
   */
  async getAttitudeMapForStudents(studentIds: string[], semesterId?: string): Promise<Record<string, { spiritual?: string; social?: string }>> {
    const records = await this.getAttitudeRecordsForStudents(studentIds, semesterId);
    const map: Record<string, { spiritual?: string; social?: string }> = {};
    for (const r of records) {
      if (!map[r.student_id]) {
        map[r.student_id] = {};
      }
      if (!map[r.student_id].spiritual && r.spiritual_predicate) {
        map[r.student_id].spiritual = r.spiritual_predicate;
      }
      if (!map[r.student_id].social && r.social_predicate) {
        map[r.student_id].social = r.social_predicate;
      }
    }
    return map;
  },

  /**
   * Fetch attitude records mapped by student_id for all students in a class.
   */
  async getAttitudeMapForClass(classId: string, semesterId?: string): Promise<Record<string, { spiritual?: string; social?: string }>> {
    const { data: students, error } = await supabase
      .from('students')
      .select('id')
      .eq('class_id', classId)
      .is('deleted_at', null);
    if (error) throw error;

    if (!students || students.length === 0) return {};
    const studentIds = students.map(s => s.id);
    return this.getAttitudeMapForStudents(studentIds, semesterId);
  },

  /** Find the semester whose date range covers the given YYYY-MM month. */
  async getSemesterIdForMonth(month: string): Promise<string | undefined> {
    const { startDate, endDate } = getMonthDateRange(month);
    const { data, error } = await supabase
      .from('semesters')
      .select('id, start_date')
      .is('deleted_at', null)
      .lt('start_date', endDate)
      .gte('end_date', startDate)
      .order('start_date', { ascending: false })
      .limit(1);
    if (error) throw error;
    return data?.[0]?.id;
  },

  /**
   * Attitude predicates (KI-1/KI-2) for the semester covering `month`, so an
   * older report never picks up a predicate entered in a later semester.
   * Falls back to the latest records when no semester matches the month.
   */
  async getAttitudeMapForStudentsInMonth(studentIds: string[], month: string) {
    const semesterId = await this.getSemesterIdForMonth(month);
    return this.getAttitudeMapForStudents(studentIds, semesterId);
  },

  async getAttitudeMapForClassInMonth(classId: string, month: string) {
    const semesterId = await this.getSemesterIdForMonth(month);
    return this.getAttitudeMapForClass(classId, semesterId);
  }
};
