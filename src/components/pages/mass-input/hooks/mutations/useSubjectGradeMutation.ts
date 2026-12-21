import { supabase } from '../../../../../services/supabase';
import type { AppUser } from '../../../../../hooks/useAuth';
import { Database } from '../../../../../services/database.types';
import { AcademicRecordRow } from '../../types';
import { dedupeAcademicRecords } from '../../../../../utils/academicRecordUtils';
import { recordAction } from '../../../../../services/UndoManager';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';

const STUDENT_ID_CHUNK_SIZE = 100;

/** Safe RFC 4122 v4 UUID generator with fallback for non-secure contexts */
const selfCryptoUUID = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
};

/** Classify whether an assessment name belongs to SAS / SAT / PAS / PAT. */
export const isSasAssessmentName = (name?: string | null): boolean => {
    if (!name) return false;
    const upper = name.toUpperCase();
    return (
        upper.includes('SAS') ||
        upper.includes('SAT') ||
        upper.includes('PAS') ||
        upper.includes('PAT') ||
        upper.includes('AKHIR') ||
        upper.includes('UAS')
    );
};

const UNIQUE_VIOLATION = '23505';

export interface GradeConflict {
    student_id: string;
    /** Score currently stored on the server, null when it was removed. */
    serverScore: number | null;
    /** Score this form is about to save. */
    localScore: number;
}

/**
 * Thrown when a score the teacher edited was also changed on the server after
 * the form loaded it, so saving would silently overwrite someone else's work.
 */
export class GradeConflictError extends Error {
    readonly conflicts: GradeConflict[];

    constructor(conflicts: GradeConflict[]) {
        super(`${conflicts.length} nilai sudah diubah dari perangkat lain.`);
        this.name = 'GradeConflictError';
        this.conflicts = conflicts;
    }
}

/** Parses a form score; empty input yields null. */
export const parseScore = (value: string | undefined | null): number | null => {
    if (value === undefined || value === null || value.trim() === '') return null;
    const num = Number(value.trim().replace(',', '.'));
    return Number.isNaN(num) ? null : num;
};

export interface ScoreChangeSummary {
    added: number;
    changed: number;
    unchanged: number;
}

/** Splits the filled scores into new, edited and untouched against the server baseline. */
export function summarizeScoreChanges(
    scores: Record<string, string>,
    baseline: Record<string, string> | null | undefined,
): ScoreChangeSummary {
    const summary: ScoreChangeSummary = { added: 0, changed: 0, unchanged: 0 };
    Object.entries(scores).forEach(([studentId, value]) => {
        const score = parseScore(value);
        if (score === null) return;
        const before = parseScore(baseline?.[studentId]);
        if (before === null) summary.added++;
        else if (before !== score) summary.changed++;
        else summary.unchanged++;
    });
    return summary;
}

interface ExecuteSubjectGradeMutationParams {
    user: AppUser;
    subjectGradeInfo: { subject: string; assessment_name: string; notes: string; semester: string };
    scores: Record<string, string>;
    validationErrors: Record<string, string>;
    gradedCount: number;
    existingGrades: AcademicRecordRow[] | undefined;
    /**
     * Server scores the form started from. Only scores that differ from it are
     * sent, and each is checked against the server's current value first.
     * Without a baseline every filled score is sent (legacy behaviour).
     */
    baselineScores?: Record<string, string> | null;
    /** Save even though the server changed since the baseline was loaded. */
    overwriteConflicts?: boolean;
    /** Reject writes when the target semester is locked. */
    isSemesterLocked?: boolean;
}

export async function executeSubjectGradeMutation({
    user,
    subjectGradeInfo,
    scores,
    validationErrors,
    gradedCount,
    existingGrades,
    baselineScores,
    overwriteConflicts = false,
    isSemesterLocked = false,
}: ExecuteSubjectGradeMutationParams): Promise<string> {
    if (isSemesterLocked) {
        throw new Error('Semester ini sedang terkunci dan tidak dapat diubah.');
    }
    if (!subjectGradeInfo.subject || !subjectGradeInfo.assessment_name || gradedCount === 0) {
        throw new Error('Mata pelajaran, nama penilaian, dan setidaknya satu nilai harus diisi.');
    }
    if (Object.keys(validationErrors).length > 0) {
        throw new Error('Perbaiki nilai yang tidak valid sebelum menyimpan.');
    }

    const filledScores = Object.entries(scores)
        .filter(([, score]: [string, string]) => score && score.trim() !== '')
        .map(([student_id, score]: [string, string]) => {
            const numScore = parseScore(score);
            if (numScore === null || numScore < 0 || numScore > 100) {
                throw new Error(`Nilai untuk siswa tidak valid: ${score}. Harus antara 0-100.`);
            }
            return { student_id, numScore };
        });

    let pendingScores = baselineScores
        ? filledScores.filter(({ student_id, numScore }) => parseScore(baselineScores[student_id]) !== numScore)
        : filledScores;
    let unchangedCount = filledScores.length - pendingScores.length;

    if (pendingScores.length === 0) {
        return 'Tidak ada perubahan nilai. Semua nilai sama dengan yang sudah tersimpan.';
    }

    const recordIdByStudent = new Map<string, string>();
    const existingNotesByStudent = new Map<string, string>();
    const existingRecordMap = new Map<string, { id: string; score: number; notes: string | null; version: number }>();
    dedupeAcademicRecords(existingGrades || []).forEach(record => {
        recordIdByStudent.set(record.student_id, record.id);
        if (record.notes) existingNotesByStudent.set(record.student_id, record.notes);
        existingRecordMap.set(record.student_id, {
            id: record.id,
            score: record.score,
            notes: record.notes,
            version: typeof record.version === 'number' ? record.version : 1,
        });
    });

    // Read the current server rows for every student about to be written. The
    // form's copy may be minutes old; this is what the save is compared to.
    // Match subject and assessment_name normalized (trim + lower-case) so
    // casing/whitespace variants reuse the existing row instead of crashing with 23505.
    const pendingStudentIds = pendingScores.map(item => item.student_id);
    const normalizedSubject = subjectGradeInfo.subject.trim().toLowerCase();
    const normalizedAssessment = subjectGradeInfo.assessment_name.trim().toLowerCase();

    type KeyRow = {
        id: string;
        student_id: string;
        subject?: string | null;
        assessment_name?: string | null;
        deleted_at: string | null;
        notes: string | null;
        score: number;
        version?: number | null;
    };

    const keyRows: KeyRow[] = [];
    for (let i = 0; i < pendingStudentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
        const chunk = pendingStudentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
        const buildKeyQuery = () => {
            const q = supabase
                .from('academic_records')
                .select('id, student_id, subject, assessment_name, deleted_at, notes, score, version')
                .in('student_id', chunk);

            return subjectGradeInfo.semester
                ? q.eq('semester_id', subjectGradeInfo.semester)
                : q.is('semester_id', null);
        };

        const baseQuery = buildKeyQuery();
        let chunkRows: KeyRow[];
        if (typeof baseQuery.order === 'function' && typeof baseQuery.range === 'function') {
            chunkRows = await fetchAllPages<KeyRow>((from, to) => buildKeyQuery().order('id').range(from, to));
        } else {
            const { data, error: keyError } = await baseQuery;
            if (keyError) throw keyError;
            chunkRows = (data || []) as KeyRow[];
        }
        keyRows.push(...chunkRows);
    }

    const matchingKeyRows = keyRows.filter(row => {
        if (typeof row.subject === 'string' && row.subject.trim().toLowerCase() !== normalizedSubject) {
            return false;
        }
        if (typeof row.assessment_name === 'string' && row.assessment_name.trim().toLowerCase() !== normalizedAssessment) {
            return false;
        }
        return true;
    });

    const liveScoreByStudent = new Map<string, number>();
    matchingKeyRows.forEach(row => {
        if (row.deleted_at === null) {
            recordIdByStudent.set(row.student_id, row.id);
            liveScoreByStudent.set(row.student_id, Number(row.score));
            existingRecordMap.set(row.student_id, {
                id: row.id,
                score: Number(row.score),
                notes: row.notes,
                version: typeof row.version === 'number' ? row.version : 1,
            });
            if (row.notes) existingNotesByStudent.set(row.student_id, row.notes);
        } else if (!liveScoreByStudent.has(row.student_id)) {
            // Reuse a soft-deleted row's id so restoring keeps one record per key.
            recordIdByStudent.set(row.student_id, row.id);
            existingRecordMap.delete(row.student_id);
            if (row.notes && !existingNotesByStudent.has(row.student_id)) {
                existingNotesByStudent.set(row.student_id, row.notes);
            }
        }
    });

    // The server may already hold the value: a retried offline save whose
    // first attempt landed before the connection dropped, or the same score
    // typed on two devices. Writing it again is pointless and is no conflict.
    const alreadySaved = new Set(pendingScores
        .filter(({ student_id, numScore }) => liveScoreByStudent.get(student_id) === numScore)
        .map(({ student_id }) => student_id));
    if (alreadySaved.size > 0) {
        pendingScores = pendingScores.filter(({ student_id }) => !alreadySaved.has(student_id));
        unchangedCount += alreadySaved.size;
        if (pendingScores.length === 0) {
            return 'Semua nilai sudah tersimpan.';
        }
    }

    if (baselineScores && !overwriteConflicts) {
        const conflicts: GradeConflict[] = pendingScores
            .filter(({ student_id }) => {
                const before = parseScore(baselineScores[student_id]);
                const now = liveScoreByStudent.get(student_id) ?? null;
                return before !== now;
            })
            .map(({ student_id, numScore }) => ({
                student_id,
                serverScore: liveScoreByStudent.get(student_id) ?? null,
                localScore: numScore,
            }));
        if (conflicts.length > 0) throw new GradeConflictError(conflicts);
    }

    const records: Database['public']['Tables']['academic_records']['Insert'][] = pendingScores.map(({ student_id, numScore }) => {
        let id = recordIdByStudent.get(student_id);
        if (!id) {
            id = selfCryptoUUID();
            recordIdByStudent.set(student_id, id);
        }
        const existing = existingRecordMap.get(student_id);
        return {
            id,
            subject: subjectGradeInfo.subject,
            assessment_name: subjectGradeInfo.assessment_name,
            notes: subjectGradeInfo.notes || existingNotesByStudent.get(student_id) || '',
            score: numScore,
            student_id,
            user_id: user.id,
            semester_id: subjectGradeInfo.semester || null,
            // Every row carries the column: a bulk upsert fills missing keys with null.
            version: existing ? existing.version + 1 : 1,
            deleted_at: null,
        };
    });

    const { error } = await supabase
        .from('academic_records')
        .upsert(records)
        .select();
    if (error) {
        if (error.code === UNIQUE_VIOLATION) {
            throw new Error('Sebagian nilai baru saja disimpan dari perangkat lain. Tekan Simpan sekali lagi untuk melihat perbedaannya sebelum menimpa.');
        }
        throw error;
    }

    const createdIds: string[] = [];
    const updatedIds: string[] = [];
    const previousStates: Record<string, unknown>[] = [];

    pendingScores.forEach(({ student_id }) => {
        const recId = recordIdByStudent.get(student_id);
        const existing = existingRecordMap.get(student_id);
        if (existing && recId) {
            updatedIds.push(recId);
            previousStates.push({ score: existing.score, notes: existing.notes });
        } else if (recId) {
            createdIds.push(recId);
        }
    });

    if (createdIds.length > 0) {
        await recordAction(user.id, 'create', 'academic_records', createdIds);
    }
    if (updatedIds.length > 0) {
        await recordAction(user.id, 'update', 'academic_records', updatedIds, previousStates);
    }
    return unchangedCount > 0
        ? `Nilai untuk ${records.length} siswa berhasil disimpan. ${unchangedCount} nilai lain tidak berubah.`
        : `Nilai untuk ${records.length} siswa berhasil disimpan.`;
}
