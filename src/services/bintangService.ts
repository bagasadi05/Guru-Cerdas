import { supabase } from './supabase';
import { violationList, type BintangAspect } from './violations.data';
import type { Database } from './database.types';
import { dedupeViolations, dedupeQuizPoints, buildQuizPointDailyKey } from '../utils/academicRecordUtils';
import type {
  BintangMentoringInsert,
  BintangDailyObservationInsert,
  BintangEvaluationInsert
} from '../types/database';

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
  if (points <= 0) return 'A';
  if (points <= 10) return 'B';
  if (points <= 20) return 'C';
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
    summary[aspect].points += v.points;
    summary[aspect].count += 1;
  }

  // Deduct/offset violation points using poin keaktifan systematically (greedy)
  let remainingBonus = quizPointsTotal;
  
  const aspects: Array<{ name: string; points: number }> = [
    { name: 'ADAB', points: summary.ADAB.points },
    { name: 'KEDISIPLINAN', points: summary.KEDISIPLINAN.points },
    { name: 'KERAPIAN', points: summary.KERAPIAN.points }
  ];

  // Distribute bonus to the aspect with the highest points first
  while (remainingBonus > 0) {
    let highestAspect = null;
    let maxPts = 0;
    
    for (const aspect of aspects) {
      if (aspect.points > maxPts) {
        maxPts = aspect.points;
        highestAspect = aspect;
      }
    }
    
    // If all aspects are at 0 points, we can stop early
    if (!highestAspect) break;
    
    highestAspect.points -= 1;
    remainingBonus -= 1;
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
    try {
      let studentIds: string[] | null = null;
      if (studentId) {
        studentIds = [studentId];
      } else if (classId) {
        const { data: classStudents } = await supabase
          .from('students')
          .select('id')
          .eq('class_id', classId)
          .is('deleted_at', null);
        studentIds = classStudents?.map(s => s.id) || [];
        if (studentIds.length === 0) return [];
      }

      let query = supabase.from('bintang_mentoring_logs').select('*, students(name)');
      if (studentIds) {
        query = query.in('student_id', studentIds);
      }

      const { data, error } = await query.order('date', { ascending: false });
      if (error) {
        console.warn('bintangService.getMentoringLogs error:', error);
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn('bintangService.getMentoringLogs exception:', err);
      return [];
    }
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

    const { data, error } = await supabase
      .from('bintang_mentoring_logs')
      .insert(sanitized)
      .select();

    if (error) throw error;
    return data;
  },

  /** Update an existing mentoring log. Only the original mentor can edit. */
  async updateMentoringLog(id: string, payload: { date?: string; notes?: string; mentor_role?: string }) {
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
    try {
      let studentIds: string[] | null = null;
      if (classId) {
        const { data: classStudents } = await supabase
          .from('students')
          .select('id')
          .eq('class_id', classId)
          .is('deleted_at', null);
        studentIds = classStudents?.map(s => s.id) || [];
        if (studentIds.length === 0) return [];
      }

      let query = supabase.from('bintang_daily_observations').select('*');
      if (studentIds) {
        query = query.in('student_id', studentIds);
      }

      if (month) {
        const { startDate, endDate } = getMonthDateRange(month);

        query = query.gte('date', startDate).lt('date', endDate);
      }

      const { data, error } = await query.order('date', { ascending: false });
      if (error) {
        console.warn('bintangService.getDailyObservations error:', error);
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn('bintangService.getDailyObservations exception:', err);
      return [];
    }
  },

  async insertDailyObservation(observation: BintangDailyObservationInsert) {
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

    const { data, error } = await supabase
      .from('violations')
      .select('id, student_id, user_id, date, description, context_notes, points, type, severity, semester_id, evidence_url, parent_notified, parent_notified_at, created_at, follow_up_status, follow_up_notes, students(name)')
      .in('student_id', studentIds)
      .gte('date', startDate)
      .lt('date', endDate)
      .is('deleted_at', null)
      .order('date', { ascending: false });

    if (error) throw error;

    const rawViolations = data || [];
    const dedupedViolations = dedupeViolations(rawViolations as any);
    const recorderIds = Array.from(new Set(dedupedViolations.map((v: any) => v.user_id).filter(Boolean)));
    let recorderNames: Record<string, string> = {};
    if (recorderIds.length > 0) {
      try {
        const { data: roleRows } = await supabase
          .from('user_roles')
          .select('user_id, full_name, email')
          .in('user_id', recorderIds);
        recorderNames = (roleRows || []).reduce((acc: Record<string, string>, r: any) => {
          if (r.user_id) {
            const name = r.full_name?.trim() || (r.email ? r.email.split('@')[0] : '') || '';
            acc[r.user_id] = name;
          }
          return acc;
        }, {});
      } catch (roleErr) {
        console.warn('Failed to enrich recorder names:', roleErr);
      }
    }

    return dedupedViolations.map((v: any) => {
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

    try {
      const sortedMonths = [...months].sort();
      const firstMonth = sortedMonths[0];
      const lastMonth = sortedMonths[sortedMonths.length - 1];

      const { startDate } = getMonthDateRange(firstMonth);
      const { endDate } = getMonthDateRange(lastMonth);

      let targetStudentIds: string[] = [];
      if (studentId) {
        targetStudentIds = [studentId];
      } else {
        const { data: classStudents } = await supabase
          .from('students')
          .select('id')
          .eq('class_id', classId)
          .is('deleted_at', null);
        targetStudentIds = (classStudents || []).map(s => s.id);
      }

      if (targetStudentIds.length === 0) {
        return months.map(month => {
          const d = new Date(month + '-01');
          return {
            month,
            label: d.toLocaleDateString('id-ID', { month: 'short' }),
            ADAB: { points: 0, grade: 'A' as BintangGrade },
            KEDISIPLINAN: { points: 0, grade: 'A' as BintangGrade },
            KERAPIAN: { points: 0, grade: 'A' as BintangGrade },
          };
        });
      }

      const [viosRes, quizRes] = await Promise.all([
        supabase
          .from('violations')
          .select('date, description, points, student_id, created_at')
          .in('student_id', targetStudentIds)
          .gte('date', startDate)
          .lt('date', endDate)
          .is('deleted_at', null),
        supabase
          .from('quiz_points')
          .select('quiz_name, subject, quiz_date, points, student_id, created_at')
          .in('student_id', targetStudentIds)
          .gte('quiz_date', startDate)
          .lt('quiz_date', endDate)
          .is('deleted_at', null),
      ]);

      if (viosRes.error) throw viosRes.error;
      if (quizRes.error) throw quizRes.error;

      const allVios = dedupeViolations((viosRes.data || []) as any);
      const allQuiz = dedupeQuizPoints((quizRes.data || []) as any);

      return months.map(month => {
        const d = new Date(month + '-01');
        const label = d.toLocaleDateString('id-ID', { month: 'short' });

        const monthVios = allVios
          .filter(v => v.date && v.date.startsWith(month))
          .map(v => ({ description: v.description || '', points: Number(v.points) || 0 }));

        const monthQuizTotal = allQuiz
          .filter(q => q.quiz_date && q.quiz_date.startsWith(month))
          .reduce((sum, q) => sum + (Number(q.points) || 0), 0);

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
    } catch (err) {
      console.warn('bintangService.getTrendData exception:', err);
      return [];
    }
  },

  /**
   * Insert a new violation record (used by the BINTANG dashboard so walas
   * can record a violation without leaving the menu).
   */
  async insertViolation(payload: Database['public']['Tables']['violations']['Insert']) {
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

    let payloadsToInsert = sanitizedPayloads;

    // 2. Unless explicitly allowed, skip activities any teacher already recorded for
    //    the same student and day (case-insensitive, same rule as dedupeQuizPoints).
    if (!allowDuplicates) {
      const studentIds = Array.from(new Set(sanitizedPayloads.map(p => p.student_id)));
      const quizDates = Array.from(new Set(sanitizedPayloads.map(p => p.quiz_date)));

      const { data: existingRows, error: existingError } = await supabase
        .from('quiz_points')
        .select('student_id, quiz_date, quiz_name, subject')
        .in('student_id', studentIds)
        .in('quiz_date', quizDates)
        .is('deleted_at', null);
      if (existingError) throw existingError;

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
    try {
      const { startDate, endDate } = getMonthDateRange(month);

      const { data, error } = await supabase
        .from('violations')
        .select('id, student_id, user_id, description, points, date, severity, context_notes, follow_up_notes, follow_up_status, created_at')
        .eq('student_id', studentId)
        .gte('date', startDate)
        .lt('date', endDate)
        .is('deleted_at', null)
        .order('date', { ascending: false });

      if (error) {
        console.warn('bintangService.getViolationsForStudent error:', error);
        return [];
      }

      // Same dedupe as the class view, so per-student counts match the dashboard.
      const rawViolations = dedupeViolations((data || []) as any);
      const recorderIds = Array.from(new Set(rawViolations.map((v: any) => v.user_id).filter(Boolean)));
      let recorderNames: Record<string, string> = {};
      if (recorderIds.length > 0) {
        try {
          const { data: roleRows } = await supabase
            .from('user_roles')
            .select('user_id, full_name, email')
            .in('user_id', recorderIds);
          recorderNames = (roleRows || []).reduce((acc: Record<string, string>, r: any) => {
            if (r.user_id) {
              const name = r.full_name?.trim() || (r.email ? r.email.split('@')[0] : '') || '';
              acc[r.user_id] = name;
            }
            return acc;
          }, {});
        } catch (roleErr) {
          console.warn('Failed to enrich recorder names in getViolationsForStudent:', roleErr);
        }
      }

      return rawViolations.map((v: any) => {
        const recorderName = recorderNames[v.user_id] || null;
        return {
          ...v,
          recorded_by_name: recorderName,
          users: { name: recorderName || 'Guru' },
        };
      });
    } catch (err) {
      console.warn('bintangService.getViolationsForStudent exception:', err);
      return [];
    }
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

    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .select('*')
      .in('student_id', studentIds)
      .eq('month', month);

    if (error) throw error;
    return data || [];
  },

  async getStudentEvaluations(studentId: string, isPublishedOnly: boolean = true) {
    try {
      let query = supabase
        .from('bintang_monthly_evaluations')
        .select('*')
        .eq('student_id', studentId);

      if (isPublishedOnly) {
        query = query.eq('is_published', true);
      }

      const { data, error } = await query.order('month', { ascending: false });
      if (error) {
        console.warn('bintangService.getStudentEvaluations error:', error);
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn('bintangService.getStudentEvaluations exception:', err);
      return [];
    }
  },

  async upsertEvaluation(evaluation: BintangEvaluationInsert) {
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
    // First, fetch the evaluations for this class and month
    const evaluations = await this.getMonthlyEvaluations(classId, month);
    if (!evaluations || evaluations.length === 0) return [];

    const evaluationIds = evaluations.filter(e => !e.is_published).map(e => e.id);
    if (evaluationIds.length === 0) return [];

    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .update({ is_published: true })
      .in('id', evaluationIds)
      .select();

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Tidak ada data rapor yang berhasil dipublikasikan.');
    }
    return data;
  },

  /**
   * Unpublish evaluations for a class and month (revert is_published to false).
   */
  async unpublishEvaluations(classId: string, month: string) {
    const evaluations = await this.getMonthlyEvaluations(classId, month);
    if (!evaluations || evaluations.length === 0) return [];

    const evaluationIds = evaluations.filter(e => e.is_published).map(e => e.id);
    if (evaluationIds.length === 0) return [];

    const { data, error } = await supabase
      .from('bintang_monthly_evaluations')
      .update({ is_published: false })
      .in('id', evaluationIds)
      .select();

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Tidak ada data rapor yang berhasil dibatalkan publikasinya.');
    }
    return data;
  },

  /**
   * Unpublish a single evaluation by its ID (revert is_published to false).
   */
  async unpublishSingleEvaluation(evaluationId: string) {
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
    try {
      const { data: students } = await supabase
        .from('students')
        .select('id')
        .eq('class_id', classId)
        .is('deleted_at', null);

      if (!students || students.length === 0) return [];
      const studentIds = students.map(s => s.id);

      return this.getAttitudeRecordsForStudents(studentIds, semesterId);
    } catch (err) {
      console.warn('bintangService.getAttitudeRecordsForClass exception:', err);
      return [];
    }
  },

  /**
   * Fetch attitude records for a list of student IDs.
   */
  async getAttitudeRecordsForStudents(studentIds: string[], semesterId?: string) {
    if (!studentIds || studentIds.length === 0) return [];
    try {
      let query = supabase
        .from('attitude_records')
        .select('*')
        .in('student_id', studentIds)
        .is('deleted_at', null)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (semesterId) {
        query = query.eq('semester_id', semesterId);
      }

      const { data, error } = await query;
      if (error) {
        console.warn('bintangService.getAttitudeRecordsForStudents error:', error);
        return [];
      }
      return data || [];
    } catch (err) {
      console.warn('bintangService.getAttitudeRecordsForStudents exception:', err);
      return [];
    }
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
    try {
      const { data: students } = await supabase
        .from('students')
        .select('id')
        .eq('class_id', classId)
        .is('deleted_at', null);

      if (!students || students.length === 0) return {};
      const studentIds = students.map(s => s.id);
      return this.getAttitudeMapForStudents(studentIds, semesterId);
    } catch (err) {
      console.warn('bintangService.getAttitudeMapForClass exception:', err);
      return {};
    }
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
    if (error) {
      console.warn('bintangService.getSemesterIdForMonth error:', error);
      return undefined;
    }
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
