import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../../services/supabase';
import { useToast } from '../../../../hooks/useToast';
import { Database } from '../../../../services/database.types';
import { StudentMutationVars, ReportMutationVars, AcademicMutationVars, QuizMutationVars, ViolationMutationVars, CommunicationMutationVars } from '../types';
import { writeAuditLog } from '../../../../services/auditTrail';
import { queryKeys } from '../../../../lib/queryKeys';
import { dedupeAcademicRecords, buildQuizPointDailyKey } from '../../../../utils/academicRecordUtils';
import { normalizeStudentName } from '../../../../utils/textSanitizer';
import { validateFile, SIZE_LIMITS } from '../../../../utils/fileValidation';

const ALLOWED_COMMUNICATION_ATTACHMENT_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
] as const;

const MAX_COMMUNICATION_ATTACHMENT_SIZE = SIZE_LIMITS.document; // 10MB

const DUPLICATE_GUARD_WINDOW_MINUTES = 10;

const getDuplicateGuardWindowIso = () => (
    new Date(Date.now() - DUPLICATE_GUARD_WINDOW_MINUTES * 60 * 1000).toISOString()
);

const SOFT_DELETE_TABLES = new Set<keyof Database['public']['Tables']>([
    'students',
    'classes',
    'attendance',
    'academic_records',
    'quiz_points',
    'violations',
    'tasks',
]);

const LOCKED_SEMESTER_ERROR = 'Semester ini sedang terkunci dan tidak dapat diubah.';

export const useStudentMutations = (
    studentId: string | undefined,
    onSuccessCloseModal: () => void,
    isSemesterLocked?: (idOrDate: string | Date) => boolean,
) => {
    const toast = useToast();
    const queryClient = useQueryClient();

    const assertSemesterUnlocked = (idOrDate?: string | null) => {
        if (isSemesterLocked && idOrDate && isSemesterLocked(idOrDate)) {
            throw new Error(LOCKED_SEMESTER_ERROR);
        }
    };

    const getAuthUser = async () => {
        const { data: { user }, error } = await supabase.auth.getUser();
        if (error) throw error;
        if (!user) throw new Error("User not authenticated");
        return user;
    };

    const getAuditRecord = async (table: keyof Database['public']['Tables'], id: string | number, _userId: string) => {
        try {
            const { data } = await (supabase.from as any)(table)
                .select('*')
                .eq('id', String(id))
                .maybeSingle();
            return data as Record<string, unknown> | null;
        } catch {
            return null;
        }
    };

    const mutationOptions = {
        onSuccess: () => {
            // Invalidate all student-specific query keys used by StudentDetailPage
            queryClient.invalidateQueries({ queryKey: ['studentProfile', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentStats', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentGrades', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentQuizzes', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentReports', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentComms', studentId] });
            queryClient.invalidateQueries({ queryKey: ['students'] });
            // Invalidate student lists cached by other menus (Attendance, Grade Input, etc.)
            // so avatar_url updates are immediately reflected everywhere.
            queryClient.invalidateQueries({ queryKey: ['studentsForAttendance'] });
            queryClient.invalidateQueries({ queryKey: ['studentsForMassInput'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
            onSuccessCloseModal();
            toast.success("Data berhasil disimpan!");
        },
        onError: (error: Error) => { toast.error(error.message); },
    };

    const studentMutation = useMutation({
        mutationFn: async (data: StudentMutationVars) => {
            if (!studentId) throw new Error("Student ID is missing");
            await getAuthUser();
            const updatePayload = {
                ...data,
                ...(data.name ? { name: normalizeStudentName(data.name) } : {}),
            };
            const { error } = await supabase.from('students').update(updatePayload).eq('id', studentId);
            if (error) throw error;
        },
        ...mutationOptions
    });

    const inFlightReportMutationsRef = useRef(new Set<string>());

    const reportMutation = useMutation({
        mutationFn: async (vars: ReportMutationVars) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            if (vars.operation === 'add') {
                const inFlightKey = `${userId}::${vars.data.student_id}::${vars.data.date}::${(vars.data.title || '').trim()}`;
                if (inFlightReportMutationsRef.current.has(inFlightKey)) {
                    return;
                }
                inFlightReportMutationsRef.current.add(inFlightKey);
                try {
                    const { error } = await supabase.from('reports').insert(vars.data);
                    if (error) throw error;
                } finally {
                    inFlightReportMutationsRef.current.delete(inFlightKey);
                }
            } else {
                const oldData = await getAuditRecord('reports', vars.id, userId);
                const { error } = await supabase.from('reports').update(vars.data).eq('id', vars.id).eq('user_id', userId);
                if (error) throw error;
                await writeAuditLog({
                    userId,
                    userEmail: authUser.email,
                    tableName: 'reports',
                    recordId: vars.id,
                    action: 'UPDATE',
                    oldData,
                    newData: vars.data as Record<string, unknown>,
                });
            }
        },
        ...mutationOptions
    });

    const inFlightAcademicMutationsRef = useRef(new Set<string>());

    const academicMutation = useMutation({
        mutationFn: async (vars: AcademicMutationVars) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            const normalizedSubject = (vars.data.subject || '').trim();
            const normalizedAssessmentName = (vars.data.assessment_name ?? '').trim();

            if (vars.operation === 'add') {
                const insertData = {
                    ...vars.data,
                    subject: normalizedSubject,
                    assessment_name: normalizedAssessmentName,
                };
                assertSemesterUnlocked(insertData.semester_id);
                const inFlightKey = `${userId}::${insertData.student_id}::${normalizedSubject.toLowerCase()}::${normalizedAssessmentName.toLowerCase()}::${insertData.semester_id || 'no-sem'}`;
                if (inFlightAcademicMutationsRef.current.has(inFlightKey)) {
                    return;
                }
                inFlightAcademicMutationsRef.current.add(inFlightKey);
                try {
                    let existingRecordQuery = supabase
                        .from('academic_records')
                        .select('id, student_id, user_id, subject, assessment_name, notes, score, semester_id, created_at, version')
                        .eq('student_id', insertData.student_id)
                        .eq('user_id', userId)
                        .is('deleted_at', null);

                    existingRecordQuery = insertData.semester_id
                        ? existingRecordQuery.eq('semester_id', insertData.semester_id)
                        : existingRecordQuery.is('semester_id', null);

                    const { data: existingRecords, error: existingRecordsError } = await existingRecordQuery;
                    if (existingRecordsError) throw existingRecordsError;

                    const matchingRecords = (existingRecords || []).filter(
                        (r) =>
                            (r.subject || '').trim().toLowerCase() === normalizedSubject.toLowerCase() &&
                            (r.assessment_name ?? '').trim().toLowerCase() === normalizedAssessmentName.toLowerCase()
                    );

                    const latestExistingRecord = dedupeAcademicRecords(
                        matchingRecords as Database['public']['Tables']['academic_records']['Row'][]
                    ).sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())[0];

                    if (latestExistingRecord) {
                        assertSemesterUnlocked(latestExistingRecord.semester_id);
                        const { error } = await supabase
                            .from('academic_records')
                            .update(insertData)
                            .eq('id', latestExistingRecord.id);
                        if (error) throw error;
                        await writeAuditLog({
                            userId,
                            userEmail: authUser.email,
                            tableName: 'academic_records',
                            recordId: latestExistingRecord.id,
                            action: 'UPDATE',
                            oldData: latestExistingRecord as unknown as Record<string, unknown>,
                            newData: insertData as Record<string, unknown>,
                        });
                        return;
                    }

                    const { error } = await supabase.from('academic_records').insert(insertData);
                    if (error) throw error;
                } finally {
                    inFlightAcademicMutationsRef.current.delete(inFlightKey);
                }
            } else {
                const updateData = {
                    ...vars.data,
                    subject: normalizedSubject,
                    assessment_name: normalizedAssessmentName,
                };
                const oldData = await getAuditRecord('academic_records', vars.id, userId);
                assertSemesterUnlocked((oldData?.semester_id as string | null) ?? null);
                assertSemesterUnlocked(updateData.semester_id);
                const { error } = await supabase.from('academic_records').update(updateData).eq('id', vars.id);
                if (error) throw error;
                await writeAuditLog({
                    userId,
                    userEmail: authUser.email,
                    tableName: 'academic_records',
                    recordId: vars.id,
                    action: 'UPDATE',
                    oldData,
                    newData: updateData as Record<string, unknown>,
                });
            }
        },
        ...mutationOptions
    });

    const inFlightQuizMutationsRef = useRef(new Set<string>());

    const quizMutation = useMutation({
        mutationFn: async (vars: QuizMutationVars) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            const normalizedSubject = (vars.data.subject && vars.data.subject.trim()) || null;
            const normalizedQuizName = (vars.data.quiz_name && vars.data.quiz_name.trim()) || '';

            if (vars.operation === 'add') {
                assertSemesterUnlocked(vars.data.semester_id || vars.data.quiz_date);
                const insertPayload: Database['public']['Tables']['quiz_points']['Insert'] = {
                    ...vars.data,
                    user_id: userId,
                    subject: normalizedSubject,
                    quiz_name: normalizedQuizName,
                    max_points: vars.data.max_points ?? 100,
                    points: vars.data.points ?? 0,
                    quiz_date: vars.data.quiz_date,
                    student_id: vars.data.student_id,
                };

                const inFlightKey = `${userId}::${vars.data.student_id}::${vars.data.quiz_date}::${normalizedQuizName}::${normalizedSubject || 'null'}`;
                if (inFlightQuizMutationsRef.current.has(inFlightKey)) {
                    return;
                }
                inFlightQuizMutationsRef.current.add(inFlightKey);

                try {
                    const { data: sameDayRows, error: existingError } = await supabase
                        .from('quiz_points')
                        .select('id, student_id, user_id, quiz_date, quiz_name, subject, points, max_points, category, is_used, used_at, used_for_subject, semester_id, created_at')
                        .eq('student_id', vars.data.student_id)
                        .eq('quiz_date', vars.data.quiz_date)
                        .is('deleted_at', null)
                        .order('created_at', { ascending: false });
                    if (existingError) throw existingError;

                    // One point per student, activity, subject and day across all teachers;
                    // the Bintang score would silently drop a second one anyway.
                    const targetKey = buildQuizPointDailyKey({
                        student_id: vars.data.student_id,
                        subject: normalizedSubject,
                        quiz_name: normalizedQuizName,
                        quiz_date: vars.data.quiz_date,
                    });
                    const existingRow = (sameDayRows || []).find(row => buildQuizPointDailyKey(row) === targetKey);
                    if (existingRow && existingRow.user_id !== userId) {
                        throw new Error('Poin keaktifan untuk aktivitas ini sudah dicatat guru lain pada tanggal yang sama.');
                    }
                    if (existingRow) {
                        const { error } = await supabase
                            .from('quiz_points')
                            .update(insertPayload)
                            .eq('id', existingRow.id);
                        if (error) throw error;
                        await writeAuditLog({
                            userId,
                            userEmail: authUser.email,
                            tableName: 'quiz_points',
                            recordId: existingRow.id,
                            action: 'UPDATE',
                            oldData: existingRow as unknown as Record<string, unknown>,
                            newData: insertPayload as Record<string, unknown>,
                        });
                        return;
                    }

                    const { error } = await supabase.from('quiz_points').insert(insertPayload);
                    if (error) throw error;
                } finally {
                    inFlightQuizMutationsRef.current.delete(inFlightKey);
                }
            } else {
                const updatePayload: Database['public']['Tables']['quiz_points']['Update'] = {
                    ...vars.data,
                    subject: normalizedSubject,
                    quiz_name: normalizedQuizName,
                };
                const oldData = await getAuditRecord('quiz_points', vars.id, userId);
                assertSemesterUnlocked((oldData?.semester_id as string | null) ?? (oldData?.quiz_date as string | null) ?? null);
                assertSemesterUnlocked(updatePayload.semester_id || updatePayload.quiz_date);
                const { error } = await supabase.from('quiz_points').update(updatePayload).eq('id', vars.id);
                if (error) throw error;
                await writeAuditLog({
                    userId,
                    userEmail: authUser.email,
                    tableName: 'quiz_points',
                    recordId: vars.id,
                    action: 'UPDATE',
                    oldData,
                    newData: updatePayload as Record<string, unknown>,
                });
            }
        },
        ...mutationOptions
    });

    const inFlightViolationMutationsRef = useRef(new Set<string>());

    const violationMutation = useMutation({
        mutationFn: async (vars: ViolationMutationVars) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            if (vars.operation === 'add') {
                assertSemesterUnlocked(vars.data.semester_id || vars.data.date);
                const inFlightKey = `${vars.data.student_id}::${vars.data.date}::${(vars.data.description || '').trim()}::${vars.data.points}`;
                if (inFlightViolationMutationsRef.current.has(inFlightKey)) {
                    return;
                }
                inFlightViolationMutationsRef.current.add(inFlightKey);
                try {
                    if (!vars.allowDuplicate) {
                        let existingQuery = supabase
                            .from('violations')
                            .select('id, student_id, user_id, date, description, points, type, severity, semester_id, follow_up_status, follow_up_notes, evidence_url, parent_notified, parent_notified_at, created_at, deleted_at')
                            .eq('student_id', vars.data.student_id)
                            .eq('date', vars.data.date)
                            .eq('description', vars.data.description)
                            .eq('points', vars.data.points)
                            .gte('created_at', getDuplicateGuardWindowIso())
                            .is('deleted_at', null)
                            .order('created_at', { ascending: false })
                            .limit(1);

                        existingQuery = vars.data.semester_id
                            ? existingQuery.eq('semester_id', vars.data.semester_id)
                            : existingQuery.is('semester_id', null);
                        existingQuery = vars.data.type
                            ? existingQuery.eq('type', vars.data.type)
                            : existingQuery.is('type', null);

                        const { data: existingRows, error: existingError } = await existingQuery;
                        if (existingError) throw existingError;

                        const existingRow = existingRows?.[0];
                        if (existingRow) {
                            assertSemesterUnlocked(existingRow.semester_id || existingRow.date);
                            const { error } = await supabase
                                .from('violations')
                                .update(vars.data)
                                .eq('id', existingRow.id);
                            if (error) throw error;
                            await writeAuditLog({
                                userId,
                                userEmail: authUser.email,
                                tableName: 'violations',
                                recordId: existingRow.id,
                                action: 'UPDATE',
                                oldData: existingRow as unknown as Record<string, unknown>,
                                newData: vars.data as Record<string, unknown>,
                            });
                            return;
                        }
                    }

                    const { error } = await supabase.from('violations').insert(vars.data);
                    if (error) throw error;
                } finally {
                    inFlightViolationMutationsRef.current.delete(inFlightKey);
                }
            } else {
                const oldData = await getAuditRecord('violations', vars.id, userId);
                assertSemesterUnlocked((oldData?.semester_id as string | null) ?? (oldData?.date as string | null) ?? null);
                assertSemesterUnlocked(vars.data.semester_id || vars.data.date);
                const { error } = await supabase.from('violations').update(vars.data).eq('id', vars.id);
                if (error) throw error;
                await writeAuditLog({
                    userId,
                    userEmail: authUser.email,
                    tableName: 'violations',
                    recordId: vars.id,
                    action: 'UPDATE',
                    oldData,
                    newData: vars.data as Record<string, unknown>,
                });
            }
        },
        ...mutationOptions
    });

    const communicationMutation = useMutation({
        mutationFn: async (vars: CommunicationMutationVars) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            const oldData = await getAuditRecord('communications', vars.id, userId);
            const { error } = await supabase.from('communications').update({
                message: vars.data.message
            }).eq('id', vars.id).eq('user_id', userId);
            if (error) throw error;
            await writeAuditLog({
                userId,
                userEmail: authUser.email,
                tableName: 'communications',
                recordId: vars.id,
                action: 'UPDATE',
                oldData,
                newData: vars.data,
            });
        },
        ...mutationOptions
    });

    const deleteMutation = useMutation({
        mutationFn: async ({ table, id }: { table: keyof Database['public']['Tables'], id: string | number }) => {
            const authUser = await getAuthUser();
            const userId = authUser.id;
            const oldData = await getAuditRecord(table, id, userId);
            assertSemesterUnlocked(
                (oldData?.semester_id as string | null) ??
                (oldData?.date as string | null) ??
                (oldData?.quiz_date as string | null) ??
                null
            );
            // If deleting a communication, also delete the attachment from storage
            if (table === 'communications') {
                // First, get the communication to check for attachment
                const { data: comm } = await supabase
                    .from('communications')
                    .select('attachment_url')
                    .eq('id', String(id))
                    .eq('user_id', userId)
                    .single();

                // If there's an attachment, delete it from storage
                if (comm?.attachment_url) {
                    try {
                        // Extract file path from URL
                        // URL format: https://xxx.supabase.co/storage/v1/object/public/communication_attachments/studentId/filename.ext
                        const url = new URL(comm.attachment_url);
                        const pathParts = url.pathname.split('/communication_attachments/');
                        if (pathParts.length > 1) {
                            const filePath = pathParts[1];
                            await supabase.storage
                                .from('communication_attachments')
                                .remove([filePath]);
                        }
                    } catch (e) {
                        console.error('Failed to delete attachment from storage:', e);
                        // Continue with deleting the record even if storage delete fails
                    }
                }
            }

            const fromTable = (supabase.from as any)(table);
            // Collaborative tables are governed by RLS, not owner-scoping. Forcing
            // .eq('user_id', userId) made leadership/admin deletes of OTHER teachers'
            // records silently affect 0 rows (UI showed success but data persisted).
            // For these tables we omit the owner filter and rely on RLS to decide who
            // may modify/delete; .select('id') lets the caller detect a 0-row no-op.
            const COLLAB_TABLES = new Set<keyof Database['public']['Tables']>(['violations', 'academic_records', 'quiz_points']);
            const ownerScoped = !COLLAB_TABLES.has(table);
            const base = SOFT_DELETE_TABLES.has(table)
                ? fromTable.update({ deleted_at: new Date().toISOString() }).eq('id', id)
                : fromTable.delete().eq('id', id);
            const scoped = ownerScoped ? base.eq('user_id', userId) : base;
            const query = scoped.select('id');
            const { data, error } = await query;
            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Data tidak ditemukan atau Anda tidak memiliki izin untuk menghapusnya.');
            }
            await writeAuditLog({
                userId,
                userEmail: authUser.email,
                tableName: table,
                recordId: String(id),
                action: 'DELETE',
                oldData,
                newData: null,
            });
        },
        onSuccess: (_d, v) => {
            queryClient.invalidateQueries({ queryKey: ['studentProfile', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentStats', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentGrades', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentQuizzes', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentReports', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentComms', studentId] });
            queryClient.invalidateQueries({ queryKey: ['students'] });
            queryClient.invalidateQueries({ queryKey: ['studentsForAttendance'] });
            queryClient.invalidateQueries({ queryKey: ['studentsForMassInput'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
            queryClient.invalidateQueries({ queryKey: ['deleted-items'] });
            queryClient.invalidateQueries({ queryKey: ['deleted-items-all'] });
            onSuccessCloseModal();
            toast.success(`Data dari tabel ${v.table} berhasil dihapus.`);
        },
        onError: (error: Error) => { toast.error(error.message); }
    });

    const sendMessageMutation = useMutation({
        mutationFn: async (params: {
            message: string;
            attachment?: { file: File; type: 'image' | 'document' }
        }) => {
            if (!studentId) throw new Error("Data tidak lengkap");
            const user = await getAuthUser();

            let attachmentUrl: string | null = null;
            let attachmentName: string | null = null;
            let attachmentType: 'image' | 'document' | null = null;

            // Upload attachment if provided
            if (params.attachment) {
                const file = params.attachment.file;
                const validation = await validateFile(file, {
                    allowedTypes: ALLOWED_COMMUNICATION_ATTACHMENT_TYPES,
                    maxSize: MAX_COMMUNICATION_ATTACHMENT_SIZE,
                    checkSignature: true,
                });
                if (!validation.valid) {
                    throw new Error(
                        validation.errors[0] ||
                        'File lampiran tidak valid. Hanya gambar (JPG, PNG, WebP) atau PDF maksimal 10MB yang diizinkan.'
                    );
                }

                const rawExt = validation.metadata?.extension || file.name.split('.').pop()?.toLowerCase() || '';
                const fileExt = rawExt.replace(/[^a-z0-9]/g, '');
                if (!fileExt) {
                    throw new Error('Ekstensi file lampiran tidak valid.');
                }
                const fileName = `${studentId}/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;

                const { error: uploadError } = await supabase.storage
                    .from('communication_attachments')
                    .upload(fileName, file, {
                        cacheControl: '3600',
                        upsert: false,
                        contentType: file.type,
                    });

                if (uploadError) {
                    console.error('Upload error:', uploadError);
                    throw new Error(`Gagal upload file: ${uploadError.message}`);
                }

                const { data: publicUrlData } = supabase.storage
                    .from('communication_attachments')
                    .getPublicUrl(fileName);

                attachmentUrl = publicUrlData.publicUrl;
                attachmentName = file.name;
                attachmentType = params.attachment.type;
            }

            const { error } = await supabase.from('communications').insert({
                student_id: studentId,
                user_id: user.id,
                teacher_id: user.id, // Add required teacher_id
                message: params.message,
                sender: 'teacher',
                is_read: false,
                attachment_url: attachmentUrl,
                attachment_type: attachmentType,
                attachment_name: attachmentName
            });
            if (error) throw error;
            await writeAuditLog({
                userId: user.id,
                userEmail: user.email,
                tableName: 'communications',
                recordId: studentId,
                action: 'INSERT',
                oldData: null,
                newData: {
                    student_id: studentId,
                    sender: 'teacher',
                    has_attachment: !!attachmentUrl,
                },
            });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['studentComms', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentCommsUnreadCount', studentId] });
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
            onSuccessCloseModal();
            toast.success("Pesan berhasil dikirim!");
        },
        onError: (error: Error) => toast.error(error.message)
    });

    const applyPointsMutation = useMutation({
        mutationFn: async ({ subject, semesterId }: { subject: string; semesterId?: string | null }) => {
            if (!studentId) throw new Error("Data tidak lengkap");
            assertSemesterUnlocked(semesterId ?? null);
            const authUser = await getAuthUser();
            const userId = authUser.id;

            let pointsQuery = supabase
                .from('quiz_points')
                .select('id, points')
                .eq('student_id', studentId)
                .eq('is_used', false)
                .is('deleted_at', null);

            let gradeQuery = supabase
                .from('academic_records')
                .select('id, score')
                .eq('student_id', studentId)
                .eq('subject', subject)
                .is('deleted_at', null)
                .order('created_at', { ascending: false })
                .limit(1);

            if (semesterId) {
                pointsQuery = pointsQuery.eq('semester_id', semesterId);
                gradeQuery = gradeQuery.eq('semester_id', semesterId);
            } else {
                pointsQuery = pointsQuery.is('semester_id', null);
                gradeQuery = gradeQuery.is('semester_id', null);
            }

            const [{ data: points, error: pointsError }, { data: grades, error: gradeError }] = await Promise.all([
                pointsQuery,
                gradeQuery
            ]);

            if (pointsError) throw pointsError;
            if (gradeError) throw gradeError;
            if (!points || points.length === 0) throw new Error("Tidak ada poin keaktifan yang tersedia.");
            if (!grades || grades.length === 0) throw new Error("Nilai untuk mata pelajaran ini belum tersedia.");

            const currentGrade = grades[0];
            const totalPoints = points.reduce((sum, point) => sum + (point.points || 0), 0);
            const newScore = Math.min(100, currentGrade.score + totalPoints);
            const usedAt = new Date().toISOString();

            const { error: updateGradeError } = await supabase
                .from('academic_records')
                .update({ score: newScore })
                .eq('id', currentGrade.id);

            if (updateGradeError) throw updateGradeError;

            const { error: updatePointsError } = await supabase
                .from('quiz_points')
                .update({
                    is_used: true,
                    used_at: usedAt,
                    used_for_subject: subject
                })
                .in('id', points.map(point => point.id));

            if (updatePointsError) throw updatePointsError;
            await writeAuditLog({
                userId,
                userEmail: authUser.email,
                tableName: 'academic_records',
                recordId: currentGrade.id,
                action: 'UPDATE',
                oldData: { score: currentGrade.score },
                newData: { score: newScore, applied_points: totalPoints, subject, semester_id: semesterId || null },
            });
            await writeAuditLog({
                userId,
                userEmail: authUser.email,
                tableName: 'quiz_points',
                recordId: points.map(point => point.id).join(','),
                action: 'UPDATE',
                oldData: { is_used: false, count: points.length },
                newData: { is_used: true, used_at: usedAt, used_for_subject: subject, count: points.length },
            });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['studentGrades', studentId] });
            queryClient.invalidateQueries({ queryKey: ['studentQuizzes', studentId] });
            queryClient.invalidateQueries({ queryKey: ['students'] });
            queryClient.invalidateQueries({ queryKey: ['studentsForAttendance'] });
            queryClient.invalidateQueries({ queryKey: ['studentsForMassInput'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
            onSuccessCloseModal();
            toast.success("Poin berhasil diterapkan dan nilai diperbarui!");
        },
        onError: (err: Error) => toast.error(`Gagal menerapkan poin: ${err.message}`)
    });

    return {
        studentMutation,
        reportMutation,
        academicMutation,
        quizMutation,
        violationMutation,
        communicationMutation,
        deleteMutation,
        sendMessageMutation,
        applyPointsMutation
    };
};
