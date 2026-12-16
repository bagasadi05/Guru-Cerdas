import { supabase } from './supabase';
import { r2StorageService } from './r2StorageService';
import { softDelete } from './SoftDeleteService';
import { resolveStorageFileUrl } from '../utils/storageSignedUrl';
import {
    StudentAchievement,
    StudentAchievementInsert,
    StudentAchievementUpdate,
} from '../types/studentAchievement';



/**
 * Fetch active (non-deleted) achievements for a specific student.
 */
export const getByStudent = async (studentId: string): Promise<StudentAchievement[]> => {
    const { data, error } = await supabase
        .from('student_achievements')
        .select('*')
        .eq('student_id', studentId)
        .is('deleted_at', null)
        .order('date', { ascending: false });

    if (error) {
        throw error;
    }

    const rows = (data || []) as StudentAchievement[];
    return Promise.all(
        rows.map(async (row) =>
            row.certificate_url
                ? { ...row, certificate_url: await resolveStorageFileUrl(row.certificate_url) }
                : row
        )
    );
};

/**
 * Upload a certificate file to student_assets bucket.
 */
export const uploadCertificate = async (
    _studentId: string,
    file: File
): Promise<{ publicUrl: string; storagePath: string }> => {
    const result = await r2StorageService.uploadFile(file, 'achievement_certificates');
    return {
        publicUrl: result.publicUrl,
        storagePath: result.key,
    };
};

/**
 * Remove a certificate file from Cloudflare R2 by its URL.
 */
export const removeCertificate = async (url: string): Promise<void> => {
    await r2StorageService.deleteFile({ publicUrl: url });
};

/**
 * Create a new student achievement.
 */
export const create = async (
    payload: Omit<StudentAchievementInsert, 'user_id'>
): Promise<StudentAchievement> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    const fullPayload: StudentAchievementInsert = {
        ...payload,
        user_id: userData.user.id,
    };

    const { data, error } = await supabase
        .from('student_achievements')
        .insert(fullPayload)
        .select('*')
        .single();

    if (error) {
        throw error;
    }

    return data as StudentAchievement;
};

/**
 * Update an existing student achievement.
 */
export const update = async (
    id: string,
    payload: StudentAchievementUpdate
): Promise<StudentAchievement> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    const { data, error } = await supabase
        .from('student_achievements')
        .update(payload)
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .select('*')
        .single();

    if (error) {
        throw error;
    }

    return data as StudentAchievement;
};

/**
 * Soft delete a student achievement.
 * Certificate files in R2 are preserved during soft-delete so the record can be
 * restored intact from Trash; callers can delete files explicitly on permanent delete.
 */
export const remove = async (id: string): Promise<void> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        throw new Error('User session not found.');
    }

    // 1. Verify ownership and active record before soft-deleting
    const { error: fetchError } = await supabase
        .from('student_achievements')
        .select('id, certificate_url')
        .eq('id', id)
        .eq('user_id', userData.user.id)
        .is('deleted_at', null)
        .single();

    if (fetchError) {
        throw fetchError;
    }

    // 2. Soft delete database record (retain R2 certificate file so restore remains intact)
    const result = await softDelete('student_achievements', id);
    if (!result.success) {
        throw new Error(result.error || 'Gagal menghapus pencapaian siswa');
    }
};

export default {
    getByStudent,
    uploadCertificate,
    removeCertificate,
    create,
    update,
    remove,
};
