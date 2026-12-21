import React, { useState, useRef } from 'react';
import { r2StorageService } from '../../../../../services/r2StorageService';
import { optimizeImage } from '../../../../utils/image';
import { generateSimpleAccessCode } from '../../../../../utils/accessCode';
import { logger } from '../../../../../services/logger';
import { useToast } from '../../../../../hooks/useToast';
import { validateFile, ALLOWED_IMAGE_TYPES, SIZE_LIMITS } from '../../../../../utils/fileValidation';
import { StudentWithClass } from '../../types';

interface UseStudentProfileActionsParams {
    studentId: string | undefined;
    studentDetails: { student: StudentWithClass } | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    studentMutation: any;
    toast: ReturnType<typeof useToast>;
}

export function useStudentProfileActions({
    studentId,
    studentDetails,
    studentMutation,
    toast,
}: UseStudentProfileActionsParams) {
    const [copied, setCopied] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
    const photoInputRef = useRef<HTMLInputElement>(null);

    const handleCopyAccessCode = async () => {
        if (!studentDetails?.student.access_code) return;
        try {
            await navigator.clipboard.writeText(studentDetails.student.access_code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy access code:', err);
            toast.error('Gagal menyalin kode akses ke clipboard.');
        }
    };

    const handleGenerateAccessCode = async () => {
        if (!studentId || studentMutation.isPending) return;
        const newCode = generateSimpleAccessCode();
        studentMutation.mutate({ access_code: newCode });
    };

    const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const inputEl = e.target;
        if (!inputEl.files || inputEl.files.length === 0 || !studentId) return;
        setIsUploadingPhoto(true);
        const file = inputEl.files[0];
        const oldAvatarUrl = studentDetails?.student?.avatar_url;
        try {
            const validation = await validateFile(file, {
                allowedTypes: ALLOWED_IMAGE_TYPES,
                maxSize: SIZE_LIMITS.avatar,
                checkSignature: true,
            });
            if (!validation.valid) {
                throw new Error(validation.errors[0] || 'File foto tidak valid. Gunakan JPG/PNG/WebP maksimal 2MB.');
            }

            const optimizedBlob = await optimizeImage(file, { maxWidth: 300, quality: 0.8 });
            const fileToUpload = new File([optimizedBlob], file.name || 'avatar.jpg', { type: 'image/jpeg' });
            const result = await r2StorageService.uploadFile(fileToUpload, 'student_avatars');

            // Persist new URL in DB BEFORE deleting old file so a failed DB update never leaves a broken avatar
            if (typeof studentMutation.mutateAsync === 'function') {
                await studentMutation.mutateAsync({ avatar_url: result.publicUrl });
            } else {
                studentMutation.mutate({ avatar_url: result.publicUrl });
            }

            // Delete old avatar only after DB persistence succeeds
            if (oldAvatarUrl && oldAvatarUrl !== result.publicUrl) {
                try {
                    await r2StorageService.deleteFile({ publicUrl: oldAvatarUrl });
                } catch (delErr) {
                    console.error('Failed to delete old student avatar:', delErr);
                }
            }
        } catch (error: unknown) {
            toast.error(`Gagal unggah foto: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            setIsUploadingPhoto(false);
            inputEl.value = '';
        }
    };

    const handleShare = () => {
        if (navigator.share && studentDetails?.student.access_code) {
            navigator.share({
                title: `Akses Portal Siswa - ${studentDetails.student.name}`,
                text: `Gunakan kode akses ${studentDetails.student.access_code} untuk melihat perkembangan ${studentDetails.student.name} di portal siswa.`,
                url: window.location.origin,
            })
                .then(() => logger.debug('Access code shared', 'StudentDetail'))
                .catch((error) => logger.warn('Share sheet dismissed or failed', 'StudentDetail', error));
        } else {
            toast.info('Fitur berbagi tidak didukung di browser ini. Silakan salin kodenya secara manual.');
        }
    };

    const handlePrint = () => {
        window.print();
    };

    return {
        copied,
        setCopied,
        photoInputRef,
        isUploadingPhoto,
        handleCopyAccessCode,
        handleGenerateAccessCode,
        handlePhotoChange,
        handleShare,
        handlePrint,
    };
}
