import { useState } from 'react';
import {
    useStudentAchievements,
    useDeleteAchievement,
    useCreateAchievement,
    useUpdateAchievement,
} from '../../../../../hooks/useAchievements';
import achievementService from '../../../../../services/achievementService';
import { useSemester } from '../../../../../contexts/SemesterContext';
import type { AchievementFormValues } from '../../schemas';

const LOCKED_SEMESTER_ERROR = 'Semester ini sedang terkunci dan tidak dapat diubah.';

interface UseStudentAchievementActionsParams {
    studentId?: string;
    modalState: any;
    setModalState: React.Dispatch<React.SetStateAction<any>>;
    selectedSemesterId: string | null;
    toast: any;
    isLocked?: (idOrDate: string | Date) => boolean;
}

export function useStudentAchievementActions({
    studentId,
    modalState,
    setModalState,
    selectedSemesterId,
    toast,
    isLocked: isLockedProp,
}: UseStudentAchievementActionsParams) {
    const { isLocked: contextIsLocked } = useSemester();
    const isLocked = isLockedProp ?? contextIsLocked;
    const [fileActionStatus, setFileActionStatus] = useState<'idle' | 'uploading' | 'deleting'>('idle');

    const {
        data: achievements = [],
        isLoading: isAchievementsLoading,
        error: achievementsError,
    } = useStudentAchievements(studentId || '');

    const deleteAchievementMutation = useDeleteAchievement(studentId || '', () => {
        setModalState({ type: 'closed' });
    });

    const createAchievementMutation = useCreateAchievement(studentId || '', () => {
        setModalState({ type: 'closed' });
    });

    const updateAchievementMutation = useUpdateAchievement(studentId || '', () => {
        setModalState({ type: 'closed' });
    });

    const isSemesterLocked = (semesterId?: string | null, date?: string | null) => {
        if (semesterId && isLocked(semesterId)) return true;
        if (date && isLocked(date)) return true;
        return false;
    };

    const handleDeleteAchievement = (id: string) => {
        const existingAchievement = achievements.find((a: any) => a.id === id);
        if (isSemesterLocked(existingAchievement?.semester_id || selectedSemesterId, existingAchievement?.date)) {
            toast.error(LOCKED_SEMESTER_ERROR);
            return;
        }
        setModalState({
            type: 'confirmDelete',
            title: 'Konfirmasi Hapus',
            message: 'Apakah Anda yakin ingin menghapus data prestasi ini secara permanen beserta file sertifikatnya?',
            onConfirm: () => {
                setModalState((prev: any) => ({ ...prev, isPending: true }));
                deleteAchievementMutation.mutate(id);
            },
            isPending: false,
        });
    };

    const handleAchievementSubmit = async (
        data: AchievementFormValues & { evidence_file?: File | null; certificate_removed?: boolean }
    ) => {
        if (!studentId) return;

        const isEditMode = modalState.type === 'achievement' && modalState.mode === 'edit' && !!modalState.data?.id;
        const existingSemesterId = isEditMode ? modalState.data?.semester_id : null;
        const targetSemesterId = existingSemesterId || selectedSemesterId || null;

        if (isSemesterLocked(targetSemesterId, data.date) || (isEditMode && isSemesterLocked(existingSemesterId, modalState.data?.date))) {
            toast.error(LOCKED_SEMESTER_ERROR);
            return;
        }

        const oldCertificateUrl: string | null = isEditMode ? modalState.data?.certificate_url || null : null;
        let certificateUrl: string | null = oldCertificateUrl;
        let certificateName: string | null = isEditMode ? modalState.data?.certificate_name || null : null;
        let shouldDeleteOldFile = false;

        if (data.evidence_file) {
            setFileActionStatus('uploading');
            try {
                const uploadResult = await achievementService.uploadCertificate(studentId, data.evidence_file);
                certificateUrl = uploadResult.publicUrl;
                certificateName = data.evidence_file.name;
                shouldDeleteOldFile = !!oldCertificateUrl && oldCertificateUrl !== uploadResult.publicUrl;
            } catch (error: any) {
                toast.error(`Gagal mengunggah file: ${error.message}`);
                setFileActionStatus('idle');
                return;
            }
        } else if (data.certificate_removed === true) {
            shouldDeleteOldFile = !!oldCertificateUrl;
            certificateUrl = null;
            certificateName = null;
        }

        const rawPoints: unknown = data.points;
        const parsedPoints =
            rawPoints !== null &&
            rawPoints !== undefined &&
            String(rawPoints).trim() !== '' &&
            Number.isFinite(Number(rawPoints))
                ? Number(rawPoints)
                : null;

        const payload = {
            title: data.title,
            category: data.category,
            level: data.level,
            rank: data.rank || null,
            organizer: data.organizer || null,
            date: data.date,
            description: data.description || null,
            points: parsedPoints,
            certificate_url: certificateUrl,
            certificate_name: certificateName,
            semester_id: targetSemesterId,
        };

        try {
            if (isEditMode) {
                await updateAchievementMutation.mutateAsync({
                    id: modalState.data.id,
                    payload,
                });
            } else {
                await createAchievementMutation.mutateAsync(payload);
            }

            if (shouldDeleteOldFile && oldCertificateUrl) {
                setFileActionStatus('deleting');
                try {
                    await achievementService.removeCertificate(oldCertificateUrl);
                } catch (delErr: any) {
                    console.error('Failed to delete old achievement certificate:', delErr);
                }
            }
        } catch {
            // Mutation hook displays error toast; keep old file intact when DB update fails
        } finally {
            setFileActionStatus('idle');
        }
    };

    return {
        achievements,
        isAchievementsLoading,
        achievementsError,
        fileActionStatus,
        handleDeleteAchievement,
        handleAchievementSubmit,
        isSubmittingAchievement:
            createAchievementMutation.isPending || updateAchievementMutation.isPending,
        deleteAchievementMutation,
        createAchievementMutation,
        updateAchievementMutation,
    };
}
