import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../../services/supabase';
import { ClassRow, StudentRow, AcademicRecordRow, ViolationRow, AttitudeRecordRow, QuizPointRow } from '../types';
import { useAuth } from '../../../../hooks/useAuth';
import { getAssignedSubjects, TeacherClassAssignmentRow } from '../../../../services/teacherAssignments';
import { dedupeAcademicRecords, dedupeQuizPoints } from '../../../../utils/academicRecordUtils';
import { SUBJECTS, mergeSubjectLists } from '../../../../constants/subjects';
import { fetchAllPages } from '../../../../utils/fetchAllPages';
import { useSemester } from '../../../../contexts/SemesterContext';

// Dulu daftar ini disalin manual di sini. Salinannya sempat melenceng dari
// src/constants/subjects.ts dan jadi salah satu sumber beda nama mapel.
const DEFAULT_SUBJECT_OPTIONS = SUBJECTS;

const VIOLATION_COLUMNS = 'id, student_id, date, description, points, type, severity, semester_id, follow_up_status, follow_up_notes, evidence_url, parent_notified, parent_notified_at, created_at, user_id';
const QUIZ_POINT_COLUMNS = 'id, student_id, user_id, quiz_date, quiz_name, subject, points, max_points, category, is_used, semester_id, created_at';
const STUDENT_ID_CHUNK_SIZE = 100;

// PostgREST caps a single response at the project's max_rows (1000 by
// default). The school already has more violations than that, so an
// unpaginated "Semua Kelas" query silently dropped the oldest rows.
export function fetchAllViolationPages(
    fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<ViolationRow[]> {
    return fetchAllPages<ViolationRow>(fetchPage);
}

export const useMassInputData = (selectedClass: string, subject?: string, assessmentName?: string, mode?: string, semesterId?: string) => {
    const { user } = useAuth();
    const { activeSemester, isLoading: isLoadingSemesters } = useSemester();
    const effectiveQuizSemesterId = semesterId || activeSemester?.id;

    const { data: teacherAssignments = [] } = useQuery({
        queryKey: ['teacherClassAssignments', user?.id],
        queryFn: async (): Promise<TeacherClassAssignmentRow[]> => {
            if (!user) return [];
            const { data, error } = await supabase
                .from('teacher_class_assignments')
                .select('id, teacher_user_id, class_id, semester_id, assignment_role, subject_name, notes, created_by, created_at, updated_at, deleted_at')
                .eq('teacher_user_id', user.id)
                .is('deleted_at', null);
            if (error) throw error;
            return (data || []) as TeacherClassAssignmentRow[];
        },
        enabled: !!user,
    });

    const { data: classes, isLoading: isLoadingClasses } = useQuery({
        queryKey: ['classes', user?.id, mode],
        queryFn: async (): Promise<ClassRow[]> => {
            if (!user) return [];
            
            // Kolaboratif: Mode pelanggaran dan keaktifan bisa diakses semua guru,
            // jadi kita pakai RPC khusus yang membypass RLS assignments.
            if (mode === 'violation' || mode === 'quiz') {
                const { data, error } = await supabase.rpc('get_active_classes');
                if (error) throw error; 
                const classesData = ((data || []) as unknown as ClassRow[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
                return [{ id: 'all', name: 'Semua Kelas (Lintas Kelas)', user_id: 'system' } as ClassRow, ...classesData];
            }
            
            const { data, error } = await supabase.from('classes').select('id, name, user_id').is('deleted_at', null).eq('is_archived', false).order('name');
            if (error) throw error; 
            return ((data || []) as unknown as ClassRow[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        },
        enabled: !!user,
    });

    const { data: studentsData, isLoading: isLoadingStudents, error: studentsError } = useQuery({
        queryKey: ['studentsForMassInput', selectedClass, mode],
        queryFn: async (): Promise<StudentRow[]> => {
            if (!selectedClass) return [];
            
            // Kolaboratif: Mode pelanggaran dan keaktifan bisa diakses semua guru
            if (mode === 'violation' || mode === 'quiz') {
                const { data, error } = await supabase.rpc('get_student_directory');
                if (error) throw error;
                
                let activeClassIds: Set<string> | null = null;
                if (selectedClass === 'all') {
                     const { data: activeClasses, error: acError } = await supabase.rpc('get_active_classes');
                     if (!acError && activeClasses) {
                         activeClassIds = new Set((activeClasses as { id: string }[]).map(c => c.id));
                     }
                }

                // get_student_directory returns all students
                const filteredData = selectedClass === 'all' 
                    ? (data || []).filter((s: { class_id: string | null }) => activeClassIds && s.class_id ? activeClassIds.has(s.class_id) : true) 
                    : (data || []).filter((s: { class_id: string | null }) => s.class_id === selectedClass);
                return filteredData as unknown as StudentRow[];
            }
            
            // Only the columns this screen renders. Access codes and parent
            // contact details are not needed here, so they never leave the server.
            const { data, error } = await supabase.from('students').select('id, name, class_id, user_id, gender, avatar_url, nis, nisn').eq('class_id', selectedClass).is('deleted_at', null).order('name');
            if (error) throw error; return (data || []) as unknown as StudentRow[];
        },
        enabled: !!selectedClass
    });

    const { data: uniqueSubjects, error: uniqueSubjectsError } = useQuery({
        queryKey: ['distinctSubjects', 'v3', user?.id, selectedClass, semesterId, teacherAssignments.length],
        queryFn: async (): Promise<string[]> => {
            if (!user) return [];
            const assignedSubjects = getAssignedSubjects(teacherAssignments, selectedClass || null, semesterId || null);

            let recordSubjects: string[] = [];
            try {
                if (selectedClass && studentsData && studentsData.length > 0) {
                    const studentIds = studentsData.map((student) => student.id);
                    for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                        const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                        const rows = await fetchAllPages<{ subject: string }>((from, to) => {
                            let query = supabase
                                .from('academic_records')
                                .select('subject')
                                .in('student_id', chunk)
                                .is('deleted_at', null);

                            if (semesterId) {
                                query = query.eq('semester_id', semesterId);
                            }

                            return query.order('id').range(from, to);
                        });
                        recordSubjects.push(...rows.map((item) => item.subject));
                    }
                } else {
                    const rows = await fetchAllPages<{ subject: string }>((from, to) => {
                        let query = supabase
                            .from('academic_records')
                            .select('subject')
                            .is('deleted_at', null);

                        if (semesterId) {
                            query = query.eq('semester_id', semesterId);
                        }

                        return query.order('id').range(from, to);
                    });
                    recordSubjects = rows.map((item) => item.subject);
                }
            } catch (err) {
                console.error("Error fetching distinct subjects from academic_records:", err);
                throw err;
            }

            // Mapel dari penugasan guru, catatan nilai tersimpan (termasuk mapel kustom), dan bawaan
            // digabung dan dikanonikkan tanpa duplikat.
            return mergeSubjectLists(assignedSubjects, recordSubjects, DEFAULT_SUBJECT_OPTIONS);
        },
        enabled: Boolean(user && (!selectedClass || (studentsData && studentsData.length > 0))),
        staleTime: 1000 * 60 * 15,
    });

    const { data: assessmentNames } = useQuery({
        queryKey: ['assessmentNames', selectedClass, subject, semesterId],
        queryFn: async (): Promise<string[]> => {
            if (!selectedClass || !subject || !studentsData || studentsData.length === 0) return [];
            const studentIds = studentsData.map(s => s.id);
            const names: string[] = [];
            for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const rows = await fetchAllPages<{ assessment_name: string | null }>((from, to) => {
                    let query = supabase
                        .from('academic_records')
                        .select('assessment_name')
                        .eq('subject', subject)
                        .in('student_id', chunk)
                        .is('deleted_at', null);

                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }

                    return query.order('id').range(from, to);
                });
                rows.forEach((item) => {
                    if (item.assessment_name !== null && item.assessment_name.trim() !== '') {
                        names.push(item.assessment_name);
                    }
                });
            }
            return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
        },
        enabled: Boolean(selectedClass && subject && studentsData && studentsData.length > 0),
    });

    const { data: existingGrades, isLoading: isLoadingGrades } = useQuery({
        queryKey: ['existingGrades', selectedClass, subject, assessmentName, semesterId],
        queryFn: async (): Promise<AcademicRecordRow[]> => {
            if (!selectedClass || !subject || !assessmentName || !studentsData || studentsData.length === 0) return [];
            const studentIds = studentsData.map(s => s.id);
            const rows: AcademicRecordRow[] = [];
            for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const chunkRows = await fetchAllPages<AcademicRecordRow>((from, to) => {
                    let query = supabase
                        .from('academic_records')
                        .select('id, student_id, user_id, subject, assessment_name, score, notes, semester_id, created_at, version')
                        .eq('subject', subject)
                        .eq('assessment_name', assessmentName)
                        .in('student_id', chunk)
                        .is('deleted_at', null);

                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }

                    return query.order('id').range(from, to);
                });
                rows.push(...chunkRows);
            }
            return dedupeAcademicRecords(rows);
        },
        enabled: !!selectedClass && !!subject && !!assessmentName && !!studentsData && (mode === 'subject_grade' || mode === 'academic_print'),
    });

    const { data: subjectAllGrades, isLoading: isLoadingSubjectAllGrades } = useQuery({
        queryKey: ['subjectAllGrades', selectedClass, subject, semesterId],
        queryFn: async (): Promise<AcademicRecordRow[]> => {
            if (!selectedClass || !subject || !studentsData || studentsData.length === 0) return [];
            const studentIds = studentsData.map(s => s.id);
            const rows: AcademicRecordRow[] = [];
            for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const chunkRows = await fetchAllPages<AcademicRecordRow>((from, to) => {
                    let query = supabase
                        .from('academic_records')
                        .select('id, student_id, user_id, subject, assessment_name, score, notes, semester_id, created_at, version')
                        .eq('subject', subject)
                        .in('student_id', chunk)
                        .is('deleted_at', null);

                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }

                    return query.order('id').range(from, to);
                });
                rows.push(...chunkRows);
            }
            return dedupeAcademicRecords(rows);
        },
        enabled: Boolean(mode === 'academic_print' && selectedClass && subject && studentsData && studentsData.length > 0),
    });

    const { data: existingViolations, isLoading: isLoadingViolations } = useQuery({
        queryKey: ['existingViolations', selectedClass, user?.id, semesterId],
        queryFn: async (): Promise<ViolationRow[]> => {
            if (!selectedClass || !studentsData || studentsData.length === 0) return [];
            
            // `id` breaks ties between same-date rows so pages never overlap or skip.
            if (selectedClass === 'all') {
                // Filtered client-side rather than with .in(student_id): 600+ ids
                // would overflow the request URL, and RLS already scopes the rows.
                const all = await fetchAllViolationPages((from, to) => {
                    let query = supabase
                        .from('violations')
                        .select(VIOLATION_COLUMNS)
                        .is('deleted_at', null);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query
                        .order('date', { ascending: false })
                        .order('id')
                        .range(from, to);
                });
                const studentIds = new Set(studentsData.map(s => s.id));
                return all.filter(v => studentIds.has(v.student_id));
            }

            const classStudentIds = studentsData.map(s => s.id);
            const rows: ViolationRow[] = [];
            for (let i = 0; i < classStudentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = classStudentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const chunkRows = await fetchAllViolationPages((from, to) => {
                    let query = supabase
                        .from('violations')
                        .select(VIOLATION_COLUMNS)
                        .in('student_id', chunk)
                        .is('deleted_at', null);
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }
                    return query
                        .order('date', { ascending: false })
                        .order('id')
                        .range(from, to);
                });
                rows.push(...chunkRows);
            }
            return rows.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id));
        },
        enabled: (mode === 'violation' || mode === 'violation_export') && !!selectedClass && !!studentsData,
    });

    const { data: existingAttitudeRecords, isLoading: isLoadingAttitude } = useQuery({
        queryKey: ['existingAttitudeRecords', selectedClass, subject, assessmentName, semesterId],
        queryFn: async (): Promise<AttitudeRecordRow[]> => {
            if (!selectedClass || !studentsData || studentsData.length === 0) return [];
            const studentIds = studentsData.map(s => s.id);
            const rows: AttitudeRecordRow[] = [];
            for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const chunkRows = await fetchAllPages<AttitudeRecordRow>((from, to) => {
                    let query = supabase
                        .from('attitude_records')
                        .select('id, student_id, user_id, subject, assessment_name, spiritual_predicate, spiritual_description, social_predicate, social_description, notes, date, semester_id, created_at, updated_at, deleted_at')
                        .in('student_id', chunk)
                        .is('deleted_at', null);

                    if (subject) {
                        query = query.eq('subject', subject);
                    }
                    if (assessmentName) {
                        query = query.eq('assessment_name', assessmentName);
                    }
                    if (semesterId) {
                        query = query.eq('semester_id', semesterId);
                    }

                    return query.order('id').range(from, to);
                });
                rows.push(...chunkRows);
            }
            return rows;
        },
        enabled: mode === 'attitude' && !!selectedClass && !!studentsData && studentsData.length > 0,
    });

    const { data: existingQuizPoints, isLoading: isLoadingQuizPoints } = useQuery({
        queryKey: ['existingQuizPointsForMassInput', selectedClass, effectiveQuizSemesterId],
        queryFn: async (): Promise<QuizPointRow[]> => {
            if (!selectedClass || !studentsData || studentsData.length === 0) return [];

            // Follow existingViolations pattern: paginate all rows (PostgREST caps at 1000)
            // and avoid .in(student_id, 600+ ids) URL overflow on "Semua Kelas (Lintas Kelas)".
            if (selectedClass === 'all') {
                const all = await fetchAllPages<QuizPointRow>((from, to) => {
                    let query = supabase
                        .from('quiz_points')
                        .select(QUIZ_POINT_COLUMNS)
                        .is('deleted_at', null);

                    if (effectiveQuizSemesterId) {
                        query = query.eq('semester_id', effectiveQuizSemesterId);
                    }

                    return query
                        .order('quiz_date', { ascending: false })
                        .order('id')
                        .range(from, to);
                });
                const studentIds = new Set(studentsData.map(s => s.id));
                return dedupeQuizPoints(all.filter(qp => studentIds.has(qp.student_id)));
            }

            const classStudentIds = studentsData.map(s => s.id);
            const rows: QuizPointRow[] = [];
            for (let i = 0; i < classStudentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
                const chunk = classStudentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
                const chunkRows = await fetchAllPages<QuizPointRow>((from, to) => {
                    let query = supabase
                        .from('quiz_points')
                        .select(QUIZ_POINT_COLUMNS)
                        .in('student_id', chunk)
                        .is('deleted_at', null);

                    if (effectiveQuizSemesterId) {
                        query = query.eq('semester_id', effectiveQuizSemesterId);
                    }

                    return query
                        .order('quiz_date', { ascending: false })
                        .order('id')
                        .range(from, to);
                });
                rows.push(...chunkRows);
            }
            return dedupeQuizPoints(rows);
        },
        enabled: (mode === 'quiz' || mode === 'attitude') && !!selectedClass && !!studentsData && studentsData.length > 0 && (Boolean(semesterId) || !isLoadingSemesters),
    });

    return {
        classes,
        isLoadingClasses,
        studentsData,
        isLoadingStudents,
        studentsError,
        uniqueSubjects,
        uniqueSubjectsError,
        assessmentNames,
        existingGrades,
        isLoadingGrades,
        subjectAllGrades,
        isLoadingSubjectAllGrades,
        existingViolations,
        isLoadingViolations,
        existingAttitudeRecords,
        isLoadingAttitude,
        existingQuizPoints,
        isLoadingQuizPoints,
    };
};
