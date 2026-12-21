import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../services/supabase';
import { CardContent, CardHeader, CardTitle, CardDescription } from '../ui/Card';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { ShieldIcon } from '../Icons';
import { SettingsCard } from './SettingsCard';

interface AccountSectionProps {
    onLogout: () => Promise<void> | void;
}

const AccountSection: React.FC<AccountSectionProps> = ({ onLogout }) => {
    const { updateUser } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const isOnline = useOfflineStatus();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isDeleteModalOpen, setDeleteModalOpen] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleCloseDeleteModal = () => {
        if (isDeleting) return;
        setDeleteModalOpen(false);
        setDeleteConfirmText('');
    };

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;

        const trimmedPassword = password.trim();
        const trimmedConfirm = confirmPassword.trim();

        if (trimmedPassword !== trimmedConfirm) {
            toast.error("Password tidak cocok.");
            return;
        }
        if (trimmedPassword.length < 8) {
            toast.error("Password minimal harus 8 karakter.");
            return;
        }

        setIsSubmitting(true);
        try {
            const { error } = await updateUser({ password: trimmedPassword });
            if (error) {
                toast.error(`Gagal mengubah password: ${error.message}`);
            } else {
                toast.success("Password berhasil diubah!");
                setPassword('');
                setConfirmPassword('');
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Terjadi kesalahan.';
            toast.error(`Gagal mengubah password: ${message}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleLogout = async () => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            await onLogout();
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Terjadi kesalahan.';
            toast.error(`Gagal keluar dari akun: ${message}`);
            setIsLoggingOut(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (isDeleting || deleteConfirmText !== 'HAPUS' || !isOnline) return;

        setIsDeleting(true);
        try {
            const { error } = await supabase.rpc('delete_user_account');
            if (error) {
                toast.error(`Gagal menghapus akun: ${error.message}`);
                return;
            }
            toast.success("Akun berhasil dihapus. Anda akan logout.");
            await queryClient.clear();
            setDeleteModalOpen(false);
            setDeleteConfirmText('');
            await onLogout();
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Terjadi kesalahan.';
            toast.error(`Gagal menghapus akun: ${message}`);
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <>
            <div className="space-y-8">
                <SettingsCard className="overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-500/70 via-brand-600/60 to-brand-500/70 dark:from-brand-400/60 dark:via-brand-500/50 dark:to-brand-400/60" />
                    <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                        <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-brand-700 dark:from-brand-400 dark:to-brand-500">Keamanan Akun</CardTitle>
                        <CardDescription className="text-base">Perbarui kata sandi dan amankan akun Anda.</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-8">
                        <form onSubmit={handlePasswordChange} className="space-y-6 max-w-xl">
                            <div className="space-y-2">
                                <label htmlFor="account-new-password" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Password Baru</label>
                                <Input
                                    id="account-new-password"
                                    aria-label="Password Baru"
                                    type="password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    required
                                    minLength={8}
                                    disabled={isSubmitting}
                                    className="h-12 rounded-xl border-slate-200 dark:border-slate-700"
                                    placeholder="Minimal 8 karakter"
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="account-confirm-password" className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Konfirmasi Password Baru</label>
                                <Input
                                    id="account-confirm-password"
                                    aria-label="Konfirmasi Password Baru"
                                    type="password"
                                    value={confirmPassword}
                                    onChange={e => setConfirmPassword(e.target.value)}
                                    required
                                    minLength={8}
                                    disabled={isSubmitting}
                                    className="h-12 rounded-xl border-slate-200 dark:border-slate-700"
                                    placeholder="Ulangi password baru"
                                />
                            </div>
                            <div className="flex justify-end pt-4">
                                <Button
                                    type="submit"
                                    disabled={!isOnline || isSubmitting}
                                    className="px-6 sm:px-8 min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 font-medium cursor-pointer active:scale-95 transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {isSubmitting ? 'Memperbarui...' : 'Perbarui Password'}
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </SettingsCard>

                <SettingsCard id="account-logout-section" className="overflow-hidden relative">
                    <CardContent className="p-5 sm:p-6">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            <div>
                                <p className="font-bold text-base sm:text-lg text-slate-800 dark:text-slate-100">Keluar dari Sesi</p>
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">Keluar dari akun Portal Guru di perangkat ini secara aman.</p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleLogout}
                                disabled={isLoggingOut}
                                className="w-full sm:w-auto px-6 min-h-[44px] rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150 flex-shrink-0"
                            >
                                <LogOut className="w-4 h-4 mr-2" />
                                {isLoggingOut ? 'Keluar...' : 'Keluar Akun'}
                            </Button>
                        </div>
                    </CardContent>
                </SettingsCard>

                <SettingsCard className="overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-red-500/70 via-rose-500/60 to-red-500/70 dark:from-red-400/60 dark:via-rose-400/50 dark:to-red-400/60" />
                    <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                        <CardTitle className="text-2xl font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
                            <ShieldIcon className="w-6 h-6" />
                            Zona Berbahaya
                        </CardTitle>
                        <CardDescription className="text-red-700/80 dark:text-red-300/80 text-base">Tindakan di area ini berisiko tinggi dan tidak dapat dibatalkan.</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-8">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 sm:p-6 bg-white/50 dark:bg-red-950/20 rounded-2xl border border-red-100 dark:border-red-900/30">
                            <div>
                                <p className="font-bold text-base sm:text-lg text-red-700 dark:text-red-300">Hapus Akun Permanen</p>
                                <p className="text-xs sm:text-sm text-red-700/80 dark:text-red-300/80 mt-1">Menghapus seluruh data siswa, nilai, dan laporan Anda dari sistem.</p>
                            </div>
                            <Button variant="destructive" onClick={() => setDeleteModalOpen(true)} disabled={!isOnline} className="w-full sm:w-auto px-6 sm:px-8 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 shadow-lg shadow-red-500/20 font-medium cursor-pointer active:scale-95 transition-all duration-150 flex-shrink-0">
                                Hapus Akun Saya
                            </Button>
                        </div>
                    </CardContent>
                </SettingsCard>
            </div>
            <Modal isOpen={isDeleteModalOpen} onClose={handleCloseDeleteModal} title="Konfirmasi Penghapusan Akun">
                <div className="space-y-4">
                    <p>Ini adalah tindakan permanen. Semua data siswa, laporan, dan jadwal Anda akan hilang. Untuk melanjutkan, ketik <strong className="text-red-500">HAPUS</strong> di bawah ini.</p>
                    <Input
                        aria-label="Ketik HAPUS untuk konfirmasi"
                        value={deleteConfirmText}
                        onChange={e => setDeleteConfirmText(e.target.value)}
                        placeholder="HAPUS"
                        disabled={isDeleting}
                    />
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={handleCloseDeleteModal} disabled={isDeleting} className="min-h-[44px] px-6">Batal</Button>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteAccount}
                            disabled={deleteConfirmText !== 'HAPUS' || !isOnline || isDeleting}
                            className="min-h-[44px]"
                        >
                            {isDeleting ? 'Menghapus...' : 'Saya Mengerti, Hapus Akun Saya'}
                        </Button>
                    </div>
                </div>
            </Modal>
        </>
    );
};

export default AccountSection;
