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
import type { ModalState } from '../../types';

const LOCKED_SEMESTER_ERROR = 'Semester ini sedang terkunci dan tidak dapat diubah.';

interface UseStudentAchievementActionsParams {
    studentId?: string;
    modalState: ModalState;
    setModalState: React.Dispatch<React.SetStateAction<ModalState>>;
    selectedSemesterId: string | null;
    toast: { error: (msg: string) => void; success?: (msg: string) => void };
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
        const existingAchievement = achievements.find((a) => a.id === id);
        if (isSemesterLocked(existingAchievement?.semester_id || selectedSemesterId, existingAchievement?.date)) {
            toast.error(LOCKED_SEMESTER_ERROR);
            return;
        }
        setModalState({
            type: 'confirmDelete',
            title: 'Konfirmasi Hapus',
            message: 'Apakah Anda yakin ingin menghapus data prestasi ini secara permanen beserta file sertifikatnya?',
            onConfirm: () => {
                setModalState((prev) =>
                    prev.type === 'confirmDelete' ? { ...prev, isPending: true } : prev
                );
                deleteAchievementMutation.mutate(id);
            },
            isPending: false,
        });
    };

    const handleAchievementSubmit = async (
        data: AchievementFormValues & { evidence_file?: File | null; certificate_removed?: boolean }
    ) => {
        if (!studentId) return;

        const editData = modalState.type === 'achievement' && modalState.mode === 'edit' ? modalState.data : undefined;
        const isEditMode = Boolean(editData?.id);
        const existingSemesterId = editData?.semester_id ?? null;
        const targetSemesterId = existingSemesterId || selectedSemesterId || null;

        if (isSemesterLocked(targetSemesterId, data.date) || (isEditMode && isSemesterLocked(existingSemesterId, editData?.date))) {
            toast.error(LOCKED_SEMESTER_ERROR);
            return;
        }

        const oldCertificateUrl: string | null = editData?.certificate_url || null;
        let certificateUrl: string | null = oldCertificateUrl;
        let certificateName: string | null = editData?.certificate_name || null;
        let shouldDeleteOldFile = false;

        if (data.evidence_file) {
            setFileActionStatus('uploading');
            try {
                const uploadResult = await achievementService.uploadCertificate(studentId, data.evidence_file);
                certificateUrl = uploadResult.publicUrl;
                certificateName = data.evidence_file.name;
                shouldDeleteOldFile = !!oldCertificateUrl && oldCertificateUrl !== uploadResult.publicUrl;
            } catch (error: unknown) {
                const msg = error instanceof Error ? error.message : 'Terjadi kesalahan';
                toast.error(`Gagal mengunggah file: ${msg}`);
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
            if (isEditMode && editData?.id) {
                await updateAchievementMutation.mutateAsync({
                    id: editData.id,
                    payload,
                });
            } else {
                await createAchievementMutation.mutateAsync(payload);
            }

            if (shouldDeleteOldFile && oldCertificateUrl) {
                setFileActionStatus('deleting');
                try {
                    await achievementService.removeCertificate(oldCertificateUrl);
                } catch (delErr: unknown) {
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
