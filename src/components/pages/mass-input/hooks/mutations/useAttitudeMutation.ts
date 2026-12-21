import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { Database } from '../../../../../services/database.types';
import { recordAction } from '../../../../../services/UndoManager';
import { schoolDate } from '../../../../../utils/reminderDates';
import * as functionalQueue from '../../../../../services/offline/functionalQueue';
import { isNetworkError } from '../../../../../services/queuedGradeSync';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';

const STUDENT_ID_CHUNK_SIZE = 100;

/** Mutation outcome that saved the main data but needs the teacher's attention. */
export interface MutationWarning {
    tone: 'warning';
    message: string;
}

interface ExecuteAttitudeMutationParams {
    user: AppUser;
    selectedStudentIds: Set<string>;
    attitudeName?: string;
    attitudeCategory?: string;
    attitudeDate?: string;
    attitudeNotes?: string;
    subjectGradeInfo: { semester: string };
    activeSemester: { id: string; is_locked?: boolean | null } | null | undefined;
    /** Semester resolved from the attitude date. Takes precedence when provided. */
    attitudeSemester?: { id: string; is_locked?: boolean | null } | null;
    shouldBypassGuard: boolean;
    getDuplicateGuardWindowIso: () => string;
    isSemesterLocked?: boolean;
}

const ATTITUDE_SUMMARY_SUBJECT = 'Sikap & Pembiasaan';
const UNIQUE_VIOLATION = '23505';

const inFlightAttitudeKeys = new Set<string>();

type AttitudeRecordInsert = Database['public']['Tables']['attitude_records']['Insert'];
type QuizPointInsert = Database['public']['Tables']['quiz_points']['Insert'];

const buildAttitudeQuizRecords = (
    studentIds: string[],
    userId: string,
    resolvedName: string,
    resolvedCategory: string,
    resolvedDate: string,
    semesterId: string | null,
): QuizPointInsert[] =>
    studentIds.map((student_id) => ({
        student_id,
        user_id: userId,
        subject: null, // Poin sikap BINTANG tidak terikat mapel spesifik
        quiz_name: resolvedName,
        quiz_date: resolvedDate,
        points: 1, // STRICT CONSTRAINT: Poin sikap selalu 1 sesuai kesepakatan kelas
        max_points: 1,
        category: resolvedCategory,
        is_used: false,
        semester_id: semesterId,
    }));

const buildAttitudeSummaryRows = (
    studentIds: string[],
    userId: string,
    resolvedName: string,
    resolvedCategory: string,
    resolvedDate: string,
    resolvedNotes: string,
    semesterId: string | null,
): AttitudeRecordInsert[] =>
    studentIds.map((student_id) => ({
        student_id,
        subject: ATTITUDE_SUMMARY_SUBJECT,
        assessment_name: resolvedName,
        date: resolvedDate,
        spiritual_predicate: (resolvedCategory.includes('Ibadah') || resolvedCategory.includes('Adab')) ? 'SB' : 'B',
        social_predicate: (resolvedCategory.includes('Kedisiplinan') || resolvedCategory.includes('Kerapian') || resolvedCategory.includes('Keaktifan')) ? 'SB' : 'B',
        notes: resolvedNotes || null,
        semester_id: semesterId,
        user_id: userId,
    }));

const getAlreadyQueuedAttitudeQuizStudentIds = async (
    userId: string,
    resolvedName: string,
    resolvedCategory: string,
    resolvedDate: string,
    semesterId: string | null,
): Promise<Set<string>> => {
    const queuedIds = new Set<string>();
    if (typeof functionalQueue.getQueue !== 'function') {
        return queuedIds;
    }

    try {
        const existingQueue = await functionalQueue.getQueue();
        for (const item of existingQueue) {
            if (
                item.table !== 'quiz_points' ||
                item.operation !== 'insert' ||
                item.status === 'success' ||
                (item.userId && item.userId !== userId)
            ) {
                continue;
            }
            const rows = Array.isArray(item.payload) ? item.payload : [item.payload];
            for (const row of rows) {
                if (!row || typeof row !== 'object') continue;
                const rec = row as Partial<QuizPointInsert>;
                const sameSemester = (rec.semester_id ?? null) === (semesterId ?? null);
                if (
                    typeof rec.student_id === 'string' &&
                    rec.quiz_name === resolvedName &&
                    rec.category === resolvedCategory &&
                    rec.quiz_date === resolvedDate &&
                    sameSemester
                ) {
                    queuedIds.add(rec.student_id);
                }
            }
        }
    } catch {
        // If queue inspection fails, proceed without blocking offline queueing.
    }

    return queuedIds;
};

const queueAttitudeOffline = async (
    quizRecords: QuizPointInsert[],
    summaryRows: AttitudeRecordInsert[],
    resolvedName: string,
    resolvedCategory: string,
    resolvedDate: string,
    semesterId: string | null,
    userId: string,
    includeQuizPoints: boolean,
    shouldBypassGuard: boolean,
): Promise<string> => {
    let recordsToQueue = quizRecords;
    let skippedDuplicateCount = 0;

    if (includeQuizPoints && quizRecords.length > 0 && !shouldBypassGuard) {
        const alreadyQueued = await getAlreadyQueuedAttitudeQuizStudentIds(
            userId,
            resolvedName,
            resolvedCategory,
            resolvedDate,
            semesterId,
        );
        if (alreadyQueued.size > 0) {
            recordsToQueue = quizRecords.filter((rec) => !alreadyQueued.has(rec.student_id));
            skippedDuplicateCount = quizRecords.length - recordsToQueue.length;
        }
    }

    if (includeQuizPoints && recordsToQueue.length > 0) {
        await functionalQueue.addToQueue(
            {
                table: 'quiz_points',
                operation: 'insert',
                payload: recordsToQueue as unknown as Record<string, unknown>[],
                userId,
            },
            { requirePersistence: true },
        );
    }

    if (summaryRows.length > 0) {
        await functionalQueue.addToQueue(
            {
                table: 'attitude_records',
                operation: 'insert',
                payload: summaryRows as unknown as Record<string, unknown>[],
                userId,
            },
            { requirePersistence: true },
        );
    }

    if (includeQuizPoints && recordsToQueue.length === 0 && skippedDuplicateCount > 0) {
        return `Offline: Poin sikap (+1 ${resolvedName}) untuk ${skippedDuplicateCount} siswa sudah ada di antrean perangkat; rekap sikap diperbarui dan akan otomatis terkirim saat online.`;
    }

    const count = includeQuizPoints ? recordsToQueue.length : summaryRows.length;
    if (includeQuizPoints && skippedDuplicateCount > 0) {
        return `Offline: Poin sikap (+1 ${resolvedName}) untuk ${count} siswa disimpan ke antrean perangkat (${skippedDuplicateCount} siswa sudah ada di antrean) dan akan otomatis terkirim saat online.`;
    }

    return includeQuizPoints
        ? `Offline: Poin sikap (+1 ${resolvedName}) untuk ${count} siswa disimpan ke antrean perangkat dan akan otomatis terkirim saat online.`
        : `Poin sikap (+1 ${resolvedName}) tercatat; rekap sikap untuk ${count} siswa disimpan ke antrean perangkat untuk sinkronisasi otomatis saat online.`;
};

/**
 * Keeps the per-semester attitude summary (attitude_records) in step with the
 * points just recorded. The table holds one live row per student, activity and
 * semester (uq_attitude_records), so a repeat of the same activity updates the
 * row instead of inserting a second one. Returns how many students could not be
 * synced. Throws network errors so callers can queue the summary offline.
 */
async function syncAttitudeSummary(
    rows: AttitudeRecordInsert[],
    semesterId: string | null,
    activityName: string,
): Promise<number> {
    if (rows.length === 0) return 0;

    const rowStudentIds = rows.map(r => r.student_id);
    const existingRows: { id: string; student_id: string; notes: string | null }[] = [];
    for (let i = 0; i < rowStudentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
        const chunk = rowStudentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
        const buildExistingQuery = () => {
            const q = supabase
                .from('attitude_records')
                .select('id, student_id, notes')
                .in('student_id', chunk)
                .eq('subject', ATTITUDE_SUMMARY_SUBJECT)
                .eq('assessment_name', activityName)
                .is('deleted_at', null);
            return semesterId ? q.eq('semester_id', semesterId) : q.is('semester_id', null);
        };

        try {
            const baseQuery = buildExistingQuery();
            if (typeof baseQuery.order === 'function' && typeof baseQuery.range === 'function') {
                const chunkRows = await fetchAllPages<{ id: string; student_id: string; notes: string | null }>(
                    (from, to) => buildExistingQuery().order('id').range(from, to),
                );
                existingRows.push(...chunkRows);
            } else {
                const { data, error: existingError } = await baseQuery;
                if (existingError) throw existingError;
                existingRows.push(...((data || []) as { id: string; student_id: string; notes: string | null }[]));
            }
        } catch (existingError) {
            if (isNetworkError(existingError)) throw existingError;
            return rows.length;
        }
    }

    const existingByStudent = new Map(existingRows.map(r => [r.student_id, r]));
    let failed = 0;

    for (const row of rows) {
        const existing = existingByStudent.get(row.student_id);
        if (!existing) continue;
        const { error } = await supabase
            .from('attitude_records')
            .update({
                date: row.date,
                spiritual_predicate: row.spiritual_predicate,
                social_predicate: row.social_predicate,
                notes: row.notes || existing.notes,
                updated_at: new Date().toISOString(),
            })
            .eq('id', existing.id);
        if (error) {
            if (isNetworkError(error)) throw error;
            failed++;
        }
    }

    const toInsert = rows.filter(r => !existingByStudent.has(r.student_id));
    if (toInsert.length === 0) return failed;

    const { error: insertError } = await supabase.from('attitude_records').insert(toInsert);
    if (!insertError) return failed;
    if (isNetworkError(insertError)) throw insertError;
    if (insertError.code !== UNIQUE_VIOLATION) return failed + toInsert.length;

    // A row another teacher owns is invisible to this teacher (RLS), so the
    // batch can collide with it. Retry one by one: a collision means the
    // summary already exists and needs nothing from us.
    for (const row of toInsert) {
        const { error } = await supabase.from('attitude_records').insert(row);
        if (error && error.code !== UNIQUE_VIOLATION) {
            if (isNetworkError(error)) throw error;
            failed++;
        }
    }
    return failed;
}

export async function executeAttitudeMutation({
    user,
    selectedStudentIds,
    attitudeName,
    attitudeCategory,
    attitudeDate,
    attitudeNotes,
    subjectGradeInfo,
    activeSemester,
    attitudeSemester,
    shouldBypassGuard,
    getDuplicateGuardWindowIso: _getDuplicateGuardWindowIso,
    isSemesterLocked = false,
}: ExecuteAttitudeMutationParams): Promise<string | MutationWarning> {
    const effectiveSemester = attitudeSemester === undefined ? activeSemester : attitudeSemester;
    if (isSemesterLocked || effectiveSemester?.is_locked) {
        throw new Error('Semester ini sedang terkunci dan tidak dapat diubah.');
    }
    const targetStudentIds = Array.from(new Set(selectedStudentIds));
    if (targetStudentIds.length === 0) {
        throw new Error('Pilih minimal satu siswa untuk diberi poin sikap.');
    }
    const resolvedName = (attitudeName || '').trim();
    if (!resolvedName) {
        throw new Error('Nama aktivitas sikap harus diisi.');
    }
    const resolvedCategory = (attitudeCategory || 'Adab & Akhlak').trim();
    const resolvedDate = attitudeDate || schoolDate();
    const resolvedNotes = (attitudeNotes || '').trim();
    const legacySemesterId = (subjectGradeInfo.semester && subjectGradeInfo.semester.trim() !== '')
        ? subjectGradeInfo.semester
        : (activeSemester?.id || null);
    const semesterId = attitudeSemester === undefined ? legacySemesterId : (attitudeSemester?.id || null);

    const inFlightKey = `${user.id}::attitude::${resolvedCategory}::${resolvedName}::${resolvedDate}::${semesterId || 'no-sem'}`;
    if (inFlightAttitudeKeys.has(inFlightKey)) {
        return 'Poin sikap sedang diproses. Mohon tunggu sejenak.';
    }
    inFlightAttitudeKeys.add(inFlightKey);

    try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const offlineQuizRecords = buildAttitudeQuizRecords(
                targetStudentIds,
                user.id,
                resolvedName,
                resolvedCategory,
                resolvedDate,
                semesterId,
            );
            const offlineSummaryRows = buildAttitudeSummaryRows(
                targetStudentIds,
                user.id,
                resolvedName,
                resolvedCategory,
                resolvedDate,
                resolvedNotes,
                semesterId,
            );
            return await queueAttitudeOffline(
                offlineQuizRecords,
                offlineSummaryRows,
                resolvedName,
                resolvedCategory,
                resolvedDate,
                semesterId,
                user.id,
                true,
                shouldBypassGuard,
            );
        }

        const duplicateStudentIds = new Set<string>();
        let quizPointsSaved = false;

        try {
            if (!shouldBypassGuard) {
                for (let i = 0; i < targetStudentIds.length; i += 100) {
                    let existingAttitudeQuery = supabase
                        .from('quiz_points')
                        .select('id, student_id')
                        .in('student_id', targetStudentIds.slice(i, i + 100))
                        .eq('user_id', user.id)
                        .eq('quiz_name', resolvedName)
                        .eq('category', resolvedCategory)
                        .eq('quiz_date', resolvedDate)
                        .is('deleted_at', null);

                    existingAttitudeQuery = semesterId
                        ? existingAttitudeQuery.eq('semester_id', semesterId)
                        : existingAttitudeQuery.is('semester_id', null);

                    const { data: existingRows, error: existingError } = await existingAttitudeQuery;
                    if (existingError) throw existingError;
                    for (const row of existingRows || []) duplicateStudentIds.add(row.student_id);
                }
            }

            const finalStudentIds = targetStudentIds.filter((student_id) => !duplicateStudentIds.has(student_id));

            if (finalStudentIds.length > 0) {
                // 1. Simpan ke quiz_points (Poin Keaktifan/Sikap Rapot BINTANG - Tabel C & Offset Aspek)
                const quizRecords = buildAttitudeQuizRecords(
                    finalStudentIds,
                    user.id,
                    resolvedName,
                    resolvedCategory,
                    resolvedDate,
                    semesterId,
                );

                const { data: qpData, error: qpError } = await supabase
                    .from('quiz_points')
                    .insert(quizRecords)
                    .select();

                if (qpError) throw qpError;
                quizPointsSaved = true;
                if (qpData && qpData.length > 0) {
                    await recordAction(user.id, 'create', 'quiz_points', qpData.map(d => d.id));
                }
            }

            // 2. Sinkronkan rekap sikap (attitude_records). Semua siswa terpilih ikut,
            // termasuk yang poinnya sudah ada, supaya menyimpan ulang memperbaiki
            // rekap yang sebelumnya gagal.
            const summaryRows = buildAttitudeSummaryRows(
                targetStudentIds,
                user.id,
                resolvedName,
                resolvedCategory,
                resolvedDate,
                resolvedNotes,
                semesterId,
            );
            const failedSync = await syncAttitudeSummary(summaryRows, semesterId, resolvedName);

            const pointsMessage = finalStudentIds.length === 0
                ? 'Tidak ada poin sikap baru. Poin untuk siswa yang dipilih sudah tercatat pada tanggal ini.'
                : duplicateStudentIds.size > 0
                    ? `Poin sikap (+1 ${resolvedName}) untuk ${finalStudentIds.length} siswa berhasil dicatat. ${duplicateStudentIds.size} data duplikat dilewati.`
                    : `Poin sikap (+1 ${resolvedName}) untuk ${finalStudentIds.length} siswa berhasil dicatat. Terhubung ke Rapot BINTANG 🌟`;

            if (failedSync > 0) {
                return {
                    tone: 'warning',
                    message: `${pointsMessage} Rekap sikap untuk ${failedSync} siswa belum diperbarui. Simpan ulang dengan pilihan siswa yang sama untuk mencoba lagi.`,
                };
            }
            return pointsMessage;
        } catch (error) {
            if (isNetworkError(error)) {
                const pendingStudentIds = targetStudentIds.filter((student_id) => !duplicateStudentIds.has(student_id));
                const offlineQuizRecords = buildAttitudeQuizRecords(
                    pendingStudentIds,
                    user.id,
                    resolvedName,
                    resolvedCategory,
                    resolvedDate,
                    semesterId,
                );
                const offlineSummaryRows = buildAttitudeSummaryRows(
                    targetStudentIds,
                    user.id,
                    resolvedName,
                    resolvedCategory,
                    resolvedDate,
                    resolvedNotes,
                    semesterId,
                );
                return await queueAttitudeOffline(
                    offlineQuizRecords,
                    offlineSummaryRows,
                    resolvedName,
                    resolvedCategory,
                    resolvedDate,
                    semesterId,
                    user.id,
                    !quizPointsSaved,
                    shouldBypassGuard,
                );
            }
            throw error;
        }
    } finally {
        inFlightAttitudeKeys.delete(inFlightKey);
    }
}
