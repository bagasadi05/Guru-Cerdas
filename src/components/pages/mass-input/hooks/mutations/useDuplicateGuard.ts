import { useState, useRef } from 'react';
import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { StudentRow, InputMode } from '../../types';
import { ViolationItem } from '../../../../../services/violations.data';
import { schoolDate } from '../../../../../utils/reminderDates';
import { buildQuizPointDailyKey } from '../../../../../utils/academicRecordUtils';

export const DUPLICATE_GUARD_WINDOW_MINUTES = 10;

export const getDuplicateGuardWindowIso = (): string => (
    new Date(Date.now() - DUPLICATE_GUARD_WINDOW_MINUTES * 60 * 1000).toISOString()
);

export interface DuplicateItem {
    student_id: string;
    student_name: string;
    recorded_by_name: string | null;
    description: string;
    date: string;
    points: number;
}

interface UseDuplicateGuardParams {
    mode: InputMode | null;
    user: AppUser | null;
    selectedStudentIds: Set<string>;
    selectedViolation: ViolationItem | null;
    violationDate: string;
    quizInfo: { name: string; category?: string; subject: string; date: string; points: number; max_points: number };
    attitudeName?: string;
    attitudeCategory?: string;
    attitudeDate?: string;
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    activeSemester: { id: string } | null | undefined;
    /** Semester resolved from the violation date; falls back to the active one. */
    violationSemester?: { id: string } | null;
    /** Semesters resolved from the quiz / attitude dates, same rule as violations. */
    quizSemester?: { id: string } | null;
    attitudeSemester?: { id: string } | null;
    studentsData: StudentRow[] | undefined;
}

export function useDuplicateGuard({
    mode,
    user,
    selectedStudentIds,
    selectedViolation,
    violationDate,
    quizInfo,
    attitudeName,
    attitudeCategory,
    attitudeDate,
    subjectGradeInfo,
    activeSemester,
    violationSemester,
    quizSemester,
    attitudeSemester,
    studentsData,
}: UseDuplicateGuardParams) {
    const [duplicateList, setDuplicateList] = useState<DuplicateItem[]>([]);
    const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
    const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
    const [duplicateCheckError, setDuplicateCheckError] = useState<string | null>(null);
    const isCheckingRef = useRef(false);

    const checkDuplicates = async (onProceed: () => void) => {
        if (isCheckingRef.current) return;
        if (!user || selectedStudentIds.size === 0) {
            onProceed();
            return;
        }

        isCheckingRef.current = true;
        setIsCheckingDuplicates(true);
        setDuplicateCheckError(null);
        try {
            const studentIds = Array.from(selectedStudentIds);

            if (mode === 'violation') {
                if (!selectedViolation) {
                    onProceed();
                    return;
                }
                // Keep violationSemester referenced for callers; intentionally omit
                // semester_id filter here to match executeViolationMutation (back-dated
                // entries or legacy rows may hold a different/null semester_id).
                void violationSemester;
                // Chunked like the save path so a large "Semua Kelas" selection
                // doesn't overflow the request URL.
                const existingRows: { id: string; student_id: string; user_id: string }[] = [];
                for (let i = 0; i < studentIds.length; i += 100) {
                    const { data, error } = await supabase
                        .from('violations')
                        .select('id, student_id, user_id')
                        .in('student_id', studentIds.slice(i, i + 100))
                        .eq('date', violationDate)
                        .eq('description', selectedViolation.description)
                        .is('deleted_at', null);
                    if (error) throw error;
                    existingRows.push(...(data || []));
                }
                if (!existingRows || existingRows.length === 0) {
                    onProceed();
                    return;
                }

                const allUserIds = Array.from(new Set(existingRows.map((r) => r.user_id).filter(Boolean)));
                const nameMap: Record<string, string> = {};
                if (allUserIds.length > 0) {
                    const { data: roleRows, error: roleError } = await supabase
                        .from('user_roles')
                        .select('user_id, full_name')
                        .in('user_id', allUserIds);
                    if (roleError) {
                        console.error('Error fetching user_roles for violation duplicate guard:', roleError);
                    } else {
                        (roleRows || []).forEach((r) => { if (r.user_id) nameMap[r.user_id] = r.full_name || ''; });
                    }
                }

                setDuplicateList(existingRows.map((r) => ({
                    student_id: r.student_id,
                    student_name: studentsData?.find(s => s.id === r.student_id)?.name || 'Unknown',
                    recorded_by_name: r.user_id === user.id ? 'Anda' : (nameMap[r.user_id] || 'Guru lain'),
                    description: selectedViolation.description,
                    date: violationDate,
                    points: selectedViolation.points,
                })));
                setShowDuplicateDialog(true);
                return;
            }

            if (mode === 'quiz') {
                void quizSemester;
                const normalizedName = (quizInfo.name || '').trim();
                const normalizedSubject = (quizInfo.subject || '').trim();
                const activityDate = quizInfo.date;
                if (!normalizedName || !normalizedSubject) {
                    onProceed();
                    return;
                }

                // Match executeQuizPointsMutation: chunked per 100 students, full-day,
                // cross-teacher, case-insensitive via buildQuizPointDailyKey.
                const matchedByStudent = new Map<string, { id: string; student_id: string; user_id: string }>();
                for (let i = 0; i < studentIds.length; i += 100) {
                    const { data, error } = await supabase
                        .from('quiz_points')
                        .select('id, student_id, user_id, subject, quiz_name, quiz_date')
                        .in('student_id', studentIds.slice(i, i + 100))
                        .eq('quiz_date', activityDate)
                        .is('deleted_at', null);
                    if (error) throw error;

                    for (const row of data || []) {
                        const sameActivity = buildQuizPointDailyKey(row) === buildQuizPointDailyKey({
                            student_id: row.student_id,
                            subject: normalizedSubject,
                            quiz_name: normalizedName,
                            quiz_date: activityDate,
                        });
                        if (sameActivity && !matchedByStudent.has(row.student_id)) {
                            matchedByStudent.set(row.student_id, {
                                id: row.id,
                                student_id: row.student_id,
                                user_id: row.user_id,
                            });
                        }
                    }
                }

                const existingRows = Array.from(matchedByStudent.values());
                if (existingRows.length === 0) {
                    onProceed();
                    return;
                }

                const allUserIds = Array.from(new Set(existingRows.map((r) => r.user_id).filter(Boolean)));
                const nameMap: Record<string, string> = {};
                if (allUserIds.length > 0) {
                    const { data: roleRows, error: roleError } = await supabase
                        .from('user_roles')
                        .select('user_id, full_name')
                        .in('user_id', allUserIds);
                    if (roleError) {
                        console.error('Error fetching user_roles for quiz duplicate guard:', roleError);
                    } else {
                        (roleRows || []).forEach((r) => { if (r.user_id) nameMap[r.user_id] = r.full_name || ''; });
                    }
                }

                setDuplicateList(existingRows.map((r) => ({
                    student_id: r.student_id,
                    student_name: studentsData?.find(s => s.id === r.student_id)?.name || 'Unknown',
                    recorded_by_name: r.user_id === user.id ? 'Anda' : (nameMap[r.user_id] || 'Guru lain'),
                    description: normalizedName,
                    date: activityDate,
                    points: 1,
                })));
                setShowDuplicateDialog(true);
                return;
            }

            if (mode === 'attitude') {
                const activityName = (attitudeName || '').trim();
                const activityDate = attitudeDate || schoolDate();
                if (!activityName) {
                    onProceed();
                    return;
                }

                const resolvedCategory = (attitudeCategory || 'Adab & Akhlak').trim();
                const legacySemesterId = (subjectGradeInfo.semester && subjectGradeInfo.semester.trim() !== '')
                    ? subjectGradeInfo.semester
                    : (activeSemester?.id || null);
                const semesterId = attitudeSemester === undefined ? legacySemesterId : (attitudeSemester?.id || null);

                // Match executeAttitudeMutation: full-day per teacher & semester, chunked per 100.
                const matchedByStudent = new Map<string, { id: string; student_id: string; user_id: string }>();
                for (let i = 0; i < studentIds.length; i += 100) {
                    let query = supabase
                        .from('quiz_points')
                        .select('id, student_id, user_id')
                        .in('student_id', studentIds.slice(i, i + 100))
                        .eq('user_id', user.id)
                        .eq('quiz_name', activityName)
                        .eq('category', resolvedCategory)
                        .eq('quiz_date', activityDate)
                        .is('deleted_at', null);

                    query = semesterId ? query.eq('semester_id', semesterId) : query.is('semester_id', null);

                    const { data, error } = await query;
                    if (error) throw error;
                    for (const row of data || []) {
                        if (!matchedByStudent.has(row.student_id)) {
                            matchedByStudent.set(row.student_id, row);
                        }
                    }
                }

                const existingRows = Array.from(matchedByStudent.values());
                if (existingRows.length === 0) {
                    onProceed();
                    return;
                }

                setDuplicateList(existingRows.map((r) => ({
                    student_id: r.student_id,
                    student_name: studentsData?.find(s => s.id === r.student_id)?.name || 'Unknown',
                    recorded_by_name: 'Anda',
                    description: activityName,
                    date: activityDate,
                    points: 1,
                })));
                setShowDuplicateDialog(true);
                return;
            }

            onProceed();
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Gagal memeriksa duplikat data.';
            console.error('Duplicate guard query failed:', err);
            setDuplicateCheckError(message);
        } finally {
            isCheckingRef.current = false;
            setIsCheckingDuplicates(false);
        }
    };

    return {
        duplicateList,
        showDuplicateDialog,
        setShowDuplicateDialog,
        checkDuplicates,
        getDuplicateGuardWindowIso,
        isCheckingDuplicates,
        duplicateCheckError,
    };
}
