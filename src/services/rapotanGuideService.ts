import { supabase } from './supabase';
import type {
  RapotanAttendanceInput,
  RapotanEvaluationInput,
  RapotanStudentInput,
  RapotanViolationInput,
} from '../components/pages/bintang/utils/rapotanGuideBuilder';

export interface ClassRapotanRawData {
  students: RapotanStudentInput[];
  evaluations: RapotanEvaluationInput[];
  attendance: RapotanAttendanceInput[];
  violations: RapotanViolationInput[];
}

export async function fetchClassRapotanData(params: {
  classId: string;
  semesterId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}): Promise<ClassRapotanRawData> {
  const { classId, semesterId, startDate, endDate } = params;

  const { data: studentRows, error: stuErr } = await supabase
    .from('students')
    .select('id, name, gender, nisn')
    .eq('class_id', classId)
    .is('deleted_at', null)
    .order('name', { ascending: true });

  if (stuErr) throw stuErr;
  const students = (studentRows || []) as RapotanStudentInput[];
  if (students.length === 0) {
    return { students: [], evaluations: [], attendance: [], violations: [] };
  }

  const studentIds = students.map((s) => s.id);
  const startMonth = startDate ? startDate.slice(0, 7) : undefined;
  const endMonth = endDate ? endDate.slice(0, 7) : undefined;

  let evalQuery = supabase
    .from('bintang_monthly_evaluations')
    .select('student_id, month, adab_score, kedisiplinan_score, kerapian_score, is_published')
    .in('student_id', studentIds)
    .order('month', { ascending: true });

  if (startMonth) evalQuery = evalQuery.gte('month', startMonth);
  if (endMonth) evalQuery = evalQuery.lte('month', endMonth);

  let attQuery = supabase
    .from('attendance')
    .select('student_id, status')
    .in('student_id', studentIds)
    .is('deleted_at', null);

  if (semesterId) {
    attQuery = attQuery.eq('semester_id', semesterId);
  } else if (startDate && endDate) {
    attQuery = attQuery.gte('date', startDate).lte('date', endDate);
  }

  let vioQuery = supabase
    .from('violations')
    .select('student_id, date, description, severity, points, context_notes, follow_up_notes')
    .in('student_id', studentIds)
    .is('deleted_at', null)
    .order('date', { ascending: false });

  if (semesterId) {
    vioQuery = vioQuery.eq('semester_id', semesterId);
  } else if (startDate && endDate) {
    vioQuery = vioQuery.gte('date', startDate).lte('date', endDate);
  }

  const [evalRes, attRes, vioRes] = await Promise.all([evalQuery, attQuery, vioQuery]);
  if (evalRes.error) throw evalRes.error;
  if (attRes.error) throw attRes.error;
  if (vioRes.error) throw vioRes.error;

  return {
    students,
    evaluations: (evalRes.data || []) as RapotanEvaluationInput[],
    attendance: (attRes.data || []) as RapotanAttendanceInput[],
    violations: (vioRes.data || []) as RapotanViolationInput[],
  };
}
