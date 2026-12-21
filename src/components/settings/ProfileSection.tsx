import React, { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { supabase } from '../../services/supabase';
import { CardContent, CardHeader, CardTitle, CardDescription } from '../ui/Card';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { ImageUploader } from '../ui/ImageUploader';
import { r2StorageService } from '../../services/r2StorageService';
import { SettingsCard } from './SettingsCard';

const ROLE_LABELS: Record<string, string> = {
    admin: 'Administrator',
    owner: 'Pemilik / Kepala Sekolah',
    kepala_sekolah: 'Kepala Sekolah',
    teacher: 'Guru / Pengajar',
    guru: 'Guru / Pengajar',
    staff: 'Staf',
    parent: 'Orang Tua / Wali',
};

const getRoleLabel = (role: string | null): string => {
    if (!role) return 'Guru / Pengajar';
    const normalized = role.toLowerCase().trim();
    return ROLE_LABELS[normalized] || role;
};

const ProfileSection: React.FC = () => {
    const { user, userRole, updateUser } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const isOnline = useOfflineStatus();
    const [name, setName] = useState(user?.name || '');
    const [schoolName, setSchoolName] = useState(user?.school_name || '');
    const [title, setTitle] = useState(user?.title || '');
    const [gender, setGender] = useState(user?.gender || '');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (user) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setName(user.name || '');
            setSchoolName(user.school_name || '');
            setTitle(user.title || '');
            setGender(user.gender || '');
        }
    }, [user]);

    const currentAvatarUrl =
        user?.avatarUrl && !user.avatarUrl.includes('pravatar.cc')
            ? user.avatarUrl
            : undefined;

    const handleAvatarUpload = async (file: File) => {
        if (!user) return;

        const result = await r2StorageService.uploadFile(file, 'teacher_avatars');
        const oldAvatarUrl = currentAvatarUrl;

        const { error: updateUserError } = await updateUser({ avatar_url: result.publicUrl });
        if (updateUserError) {
            try {
                await r2StorageService.deleteFile({ publicUrl: result.publicUrl });
            } catch (delErr) {
                console.error('Failed to delete failed avatar upload:', delErr);
            }
            throw updateUserError;
        }

        // Delete old file if exists
        if (oldAvatarUrl) {
            try {
                await r2StorageService.deleteFile({ publicUrl: oldAvatarUrl });
            } catch (delErr) {
                console.error('Failed to delete old avatar:', delErr);
            }
        }

        toast.success("Foto profil berhasil diperbarui!");
    };

    const handleAvatarDelete = async () => {
        if (!user) return;

        const oldAvatarUrl = currentAvatarUrl;

        // Reset to default avatar
        const { error } = await updateUser({ avatar_url: '' });
        if (error) {
            throw error;
        }

        // Delete file from storage
        if (oldAvatarUrl) {
            try {
                await r2StorageService.deleteFile({ publicUrl: oldAvatarUrl });
            } catch (storageError) {
                console.error('Failed to remove file from storage:', storageError);
            }
        }

        toast.success("Foto profil berhasil dihapus!");
    };

    const handleProfileSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaving) return;

        const trimmedName = name.trim();
        const trimmedSchoolName = schoolName.trim();

        if (!trimmedName) {
            toast.error('Nama lengkap tidak boleh kosong.');
            return;
        }

        setIsSaving(true);
        try {
            const { error } = await updateUser({
                name: trimmedName,
                school_name: trimmedSchoolName,
                title,
                gender,
            });
            if (error) {
                toast.error(`Gagal memperbarui profil: ${error.message}`);
                return;
            }

            // Sync school_name with user_settings when user is authenticated
            if (user?.id && trimmedSchoolName) {
                const { error: settingsError } = await supabase
                    .from('user_settings')
                    .upsert({
                        user_id: user.id,
                        school_name: trimmedSchoolName,
                        updated_at: new Date().toISOString(),
                    });

                if (settingsError) {
                    toast.error(`Profil diperbarui, tetapi gagal menyinkronkan nama sekolah: ${settingsError.message}`);
                    return;
                }

                await queryClient.invalidateQueries({ queryKey: ['userSettings', user.id] });
            }

            toast.success("Profil berhasil diperbarui!");
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Terjadi kesalahan.';
            toast.error(`Gagal memperbarui profil: ${message}`);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <SettingsCard className="overflow-hidden">
            <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-emerald-800 dark:from-green-400 dark:to-emerald-400">Profil Pengguna</CardTitle>
                <CardDescription className="text-base">Perbarui informasi profil dan foto identitas Anda.</CardDescription>
            </CardHeader>
            <CardContent className="pt-8">
                <form onSubmit={handleProfileSubmit} className="space-y-8">
                    <div className="flex flex-col sm:flex-row items-center gap-8">
                        <div className="relative group">
                            <div className="absolute -inset-1 bg-gradient-to-tr from-emerald-500 to-emerald-600 rounded-full opacity-70 blur group-hover:opacity-100 transition duration-500"></div>
                            <div className="relative">
                                <ImageUploader
                                    currentImageUrl={currentAvatarUrl}
                                    fallbackText={user?.name || name || 'G'}
                                    onUpload={handleAvatarUpload}
                                    onDelete={handleAvatarDelete}
                                    disabled={!isOnline}
                                    size="lg"
                                    showDeleteButton={!!currentAvatarUrl}
                                    config={{
                                        maxFileSize: 2,
                                        maxWidth: 300,
                                        maxHeight: 300,
                                        quality: 0.85,
                                        aspectRatio: 1,
                                        circularCrop: true
                                    }}
                                />
                            </div>
                        </div>
                        <div className="flex-1 text-center sm:text-left space-y-2">
                            <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{user?.name}</h3>
                            <p className="text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center sm:justify-start gap-2">
                                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                                {user?.email}
                            </p>
                            <div className="pt-2">
                                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border border-green-100 dark:border-green-800">
                                    {getRoleLabel(userRole)}
                                </span>
                            </div>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <label htmlFor="name" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Nama Lengkap</label>
                            <Input
                                id="name"
                                type="text"
                                required
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="h-12 rounded-xl border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-green-500/20 focus:border-green-500 transition-all"
                                placeholder="Masukkan nama lengkap Anda"
                            />
                        </div>
                        <div className="space-y-2">
                            <label htmlFor="schoolName" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Nama Sekolah</label>
                            <Input
                                id="schoolName"
                                type="text"
                                value={schoolName}
                                onChange={(e) => setSchoolName(e.target.value)}
                                className="h-12 rounded-xl border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-green-500/20 focus:border-green-500 transition-all"
                                placeholder="Masukkan nama sekolah"
                            />
                        </div>
                        <div className="space-y-2">
                            <label htmlFor="title" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Gelar Sapaan / Panggilan</label>
                            <select
                                id="title"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="w-full h-12 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500/20 focus:border-green-500 transition-all text-sm"
                            >
                                <option value="">Otomatis (Berdasarkan Nama/Gender)</option>
                                <option value="Ustadzah">Ustadzah</option>
                                <option value="Ustadz">Ustadz</option>
                                <option value="Ibu">Ibu</option>
                                <option value="Bapak">Bapak</option>
                            </select>
                        </div>
                        <div className="space-y-2">
                            <label htmlFor="gender" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Jenis Kelamin</label>
                            <select
                                id="gender"
                                value={gender}
                                onChange={(e) => setGender(e.target.value)}
                                className="w-full h-12 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500/20 focus:border-green-500 transition-all text-sm"
                            >
                                <option value="">Belum Ditentukan</option>
                                <option value="Perempuan">Perempuan</option>
                                <option value="Laki-laki">Laki-laki</option>
                            </select>
                        </div>
                    </div>
                    <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800">
                        <Button
                            type="submit"
                            disabled={!isOnline || isSaving}
                            className="px-8 min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-800 hover:from-green-800 hover:to-emerald-900 text-white shadow-lg shadow-green-500/20 transition-all hover:scale-[1.02] disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                        </Button>
                    </div>
                </form>
            </CardContent>
        </SettingsCard>
    );
};

export default ProfileSection;
