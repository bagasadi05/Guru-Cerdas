import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { Database } from '../../../../../services/database.types';
import { recordAction } from '../../../../../services/UndoManager';
import { buildQuizPointDailyKey } from '../../../../../utils/academicRecordUtils';
import { addToQueue } from '../../../../../services/offline/functionalQueue';
import { isNetworkError } from '../../../../../services/queuedGradeSync';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';

/** Keeps each duplicate-check request URL short for large "Semua Kelas" selections. */
const GUARD_CHUNK_SIZE = 100;

interface ExecuteQuizPointsMutationParams {
    user: AppUser;
    quizInfo: { name: string; category?: string; subject: string; date: string; points: number; max_points: number };
    selectedStudentIds: Set<string>;
    activeSemester: { id: string; is_locked?: boolean | null } | null | undefined;
    shouldBypassGuard: boolean;
    getDuplicateGuardWindowIso: () => string;
    isSemesterLocked?: boolean;
}

const inFlightQuizKeys = new Set<string>();

const buildQuizPointRecords = (
    studentIds: string[],
    quizName: string,
    category: string,
    subject: string,
    quizDate: string,
    userId: string,
    semesterId: string | null,
): Database['public']['Tables']['quiz_points']['Insert'][] =>
    studentIds.map((student_id) => ({
        quiz_name: quizName,
        category,
        subject,
        quiz_date: quizDate,
        student_id,
        user_id: userId,
        points: 1, // STRICT CONSTRAINT: Poin keaktifan selalu 1 sesuai kesepakatan kelas
        max_points: 1,
        semester_id: semesterId,
    }));

const queueQuizPointsOffline = async (
    records: Database['public']['Tables']['quiz_points']['Insert'][],
    quizName: string,
    userId: string,
): Promise<string> => {
    await addToQueue({
        table: 'quiz_points',
        operation: 'insert',
        payload: records as unknown as Record<string, unknown>[],
        userId,
    });
    return `Offline: Poin keaktifan (+1 ${quizName}) untuk ${records.length} siswa disimpan ke antrean perangkat dan akan otomatis terkirim saat online.`;
};

export async function executeQuizPointsMutation({
    user,
    quizInfo,
    selectedStudentIds,
    activeSemester,
    shouldBypassGuard,
    getDuplicateGuardWindowIso: _getDuplicateGuardWindowIso,
    isSemesterLocked = false,
}: ExecuteQuizPointsMutationParams): Promise<string> {
    if (isSemesterLocked || activeSemester?.is_locked) {
        throw new Error('Semester ini sedang terkunci dan tidak dapat diubah.');
    }
    const normalizedQuizName = (quizInfo.name || '').trim();
    const normalizedSubject = (quizInfo.subject || '').trim();

    if (!normalizedQuizName || !normalizedSubject || selectedStudentIds.size === 0) {
        throw new Error('Informasi aktivitas dan siswa harus diisi.');
    }
    const studentIds = Array.from(new Set(selectedStudentIds));
    const category = quizInfo.category || 'lainnya';
    const semesterId = activeSemester?.id || null;

    const inFlightKey = `${user.id}::${normalizedSubject}::${normalizedQuizName}::${quizInfo.date}::${semesterId || 'no-sem'}`;
    if (inFlightQuizKeys.has(inFlightKey)) {
        return 'Poin keaktifan sedang diproses. Mohon tunggu sejenak.';
    }
    inFlightQuizKeys.add(inFlightKey);

    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const offlineRecords = buildQuizPointRecords(
                studentIds,
                normalizedQuizName,
                category,
                normalizedSubject,
                quizInfo.date,
                user.id,
                semesterId,
            );
            return await queueQuizPointsOffline(offlineRecords, normalizedQuizName, user.id);
        }

        const duplicateStudentIds = new Set<string>();
        try {
            if (!shouldBypassGuard) {
                // Same rule as the Bintang read side: any teacher's point for this
                // activity, subject and day counts, compared case-insensitively.
                for (let i = 0; i < studentIds.length; i += GUARD_CHUNK_SIZE) {
                    const chunk = studentIds.slice(i, i + GUARD_CHUNK_SIZE);
                    const buildQuery = () => supabase
                        .from('quiz_points')
                        .select('id, student_id, subject, quiz_name, quiz_date')
                        .in('student_id', chunk)
                        .eq('quiz_date', quizInfo.date)
                        .is('deleted_at', null);

                    const baseQuery = buildQuery();
                    let existingQuizRows: { student_id: string; subject: string | null; quiz_name: string | null; quiz_date: string }[] = [];
                    if (typeof baseQuery.order === 'function' && typeof baseQuery.range === 'function') {
                        existingQuizRows = await fetchAllPages((from, to) => buildQuery().order('id').range(from, to));
                    } else {
                        const { data, error: existingQuizError } = await baseQuery;
                        if (existingQuizError) throw existingQuizError;
                        existingQuizRows = data || [];
                    }

                    for (const row of existingQuizRows) {
                        const sameActivity = buildQuizPointDailyKey(row) === buildQuizPointDailyKey({
                            student_id: row.student_id,
                            subject: normalizedSubject,
                            quiz_name: normalizedQuizName,
                            quiz_date: quizInfo.date,
                        });
                        if (sameActivity) duplicateStudentIds.add(row.student_id);
                    }
                }
            }

            const records = buildQuizPointRecords(
                studentIds.filter((student_id) => !duplicateStudentIds.has(student_id)),
                normalizedQuizName,
                category,
                normalizedSubject,
                quizInfo.date,
                user.id,
                semesterId,
            );

            if (records.length === 0) {
                return 'Tidak ada poin baru yang disimpan. Poin keaktifan untuk siswa yang dipilih sudah pernah disimpan pada tanggal ini.';
            }

            const { data, error } = await supabase.from('quiz_points').insert(records).select();
            if (error) throw error;
            await recordAction(user.id, 'create', 'quiz_points', (data || []).map(d => d.id));
            return duplicateStudentIds.size > 0
                ? `Poin keaktifan (+1 ${normalizedQuizName}) untuk ${records.length} siswa berhasil disimpan! ${duplicateStudentIds.size} data duplikat dilewati.`
                : `Poin keaktifan (+1 ${normalizedQuizName}) untuk ${records.length} siswa berhasil disimpan! 🌟`;
        } catch (error) {
            if (isNetworkError(error)) {
                const offlineRecords = buildQuizPointRecords(
                    studentIds.filter((student_id) => !duplicateStudentIds.has(student_id)),
                    normalizedQuizName,
                    category,
                    normalizedSubject,
                    quizInfo.date,
                    user.id,
                    semesterId,
                );
                return await queueQuizPointsOffline(offlineRecords, normalizedQuizName, user.id);
            }
            throw error;
        }
    } finally {
        inFlightQuizKeys.delete(inFlightKey);
    }
}
