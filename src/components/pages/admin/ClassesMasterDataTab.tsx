import React, { useState, useEffect } from 'react';
import { supabase } from '../../../services/supabase';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { useQueryClient } from '@tanstack/react-query';
import { ClassRecord } from './types';

import { Plus, Edit2, Trash2, Search, Loader2, AlertTriangle } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';

interface ClassesMasterDataTabProps {
    onLogAction?: (tableName: string, action: string, recordId: string, oldData: unknown, newData: unknown) => Promise<void>;
}

export const ClassesMasterDataTab: React.FC<ClassesMasterDataTabProps> = ({ onLogAction }) => {
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();

    const [classes, setClasses] = useState<ClassRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [formData, setFormData] = useState<{ id?: string; name: string }>({ name: '' });

    const [deleteTarget, setDeleteTarget] = useState<ClassRecord | null>(null);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());

    const fetchClasses = async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('classes')
                .select('*')
                .is('deleted_at', null)
                .eq('is_archived', false)
                .order('name');

            if (error) throw error;
            setClasses(data || []);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Terjadi kesalahan';
            toast.error(`Gagal memuat data kelas: ${message}`);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchClasses();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleOpenModal = (classRecord?: ClassRecord) => {
        if (classRecord) {
            setFormData({ id: classRecord.id, name: classRecord.name });
        } else {
            setFormData({ name: '' });
        }
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        if (isSubmitting) return;
        setIsModalOpen(false);
        setFormData({ name: '' });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = formData.name.trim();
        if (!trimmedName) {
            toast.warning('Nama kelas tidak boleh kosong');
            return;
        }

        const isDuplicate = classes.some(
            (c) =>
                c.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
                c.id !== formData.id
        );
        if (isDuplicate) {
            toast.warning(`Kelas "${trimmedName}" sudah ada. Gunakan nama kelas lain.`);
            return;
        }

        if (!formData.id && !user?.id) {
            toast.error('Sesi pengguna tidak valid. Silakan muat ulang halaman dan coba lagi.');
            return;
        }

        setIsSubmitting(true);
        try {
            if (formData.id) {
                const oldRecord = classes.find((c) => c.id === formData.id);
                const { data, error } = await supabase
                    .from('classes')
                    .update({ name: trimmedName })
                    .eq('id', formData.id)
                    .select()
                    .single();

                if (error) throw error;

                if (onLogAction && user) {
                    await onLogAction('classes', 'UPDATE', formData.id, oldRecord, data);
                }
                toast.success('Kelas berhasil diperbarui');
            } else {
                const { data, error } = await supabase
                    .from('classes')
                    .insert({
                        name: trimmedName,
                        user_id: user!.id,
                    })
                    .select()
                    .single();

                if (error) throw error;

                if (onLogAction && user) {
                    await onLogAction('classes', 'INSERT', data.id, null, data);
                }
                toast.success('Kelas baru berhasil ditambahkan');
            }

            setIsModalOpen(false);
            setFormData({ name: '' });
            await fetchClasses();
            queryClient.invalidateQueries({ queryKey: ['classes'] });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Terjadi kesalahan';
            toast.error(`Gagal menyimpan kelas: ${message}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        const classRecord = deleteTarget;
        if (deletingIds.has(classRecord.id)) return;

        setDeletingIds((prev) => {
            const next = new Set(prev);
            next.add(classRecord.id);
            return next;
        });

        try {
            const { error } = await supabase
                .from('classes')
                .update({
                    is_archived: true,
                    deleted_at: new Date().toISOString(),
                })
                .eq('id', classRecord.id);

            if (error) throw error;

            if (onLogAction && user) {
                await onLogAction('classes', 'DELETE', classRecord.id, classRecord, null);
            }
            toast.success('Kelas berhasil dihapus');
            setDeleteTarget(null);
            await fetchClasses();
            queryClient.invalidateQueries({ queryKey: ['classes'] });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Terjadi kesalahan';
            toast.error(`Gagal menghapus kelas: ${message}`);
        } finally {
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.delete(classRecord.id);
                return next;
            });
        }
    };

    const filteredClasses = classes.filter((c) =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const isDeletingTarget = deleteTarget ? deletingIds.has(deleteTarget.id) : false;

    return (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div>
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">Manajemen Kelas</h2>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                        Total {classes.length.toLocaleString('id-ID')} kelas aktif
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                    <div className="relative w-full sm:w-64">
                        <label htmlFor="classes-search-input" className="sr-only">
                            Cari kelas
                        </label>
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" aria-hidden="true" />
                        <input
                            id="classes-search-input"
                            type="text"
                            placeholder="Cari kelas..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 min-h-[44px] sm:min-h-[38px] bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:ring-2 focus:ring-brand-500 dark:text-white transition-all"
                        />
                    </div>

                    <Button
                        onClick={() => handleOpenModal()}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] bg-brand-600 hover:bg-brand-700 text-white shadow-sm flex-shrink-0"
                    >
                        <Plus size={16} className="mr-2" aria-hidden="true" />
                        Tambah Kelas
                    </Button>
                </div>
            </div>

            {loading ? (
                <div role="status" aria-live="polite" className="py-12 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-brand-500 mb-4" aria-hidden="true" />
                    <p className="text-gray-600 dark:text-gray-400">Memuat data kelas...</p>
                </div>
            ) : filteredClasses.length === 0 ? (
                <div className="py-12 text-center bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
                    <p className="text-gray-600 dark:text-gray-400">
                        {searchTerm ? 'Tidak ada kelas yang sesuai dengan pencarian.' : 'Belum ada data kelas.'}
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
                    <table className="w-full text-sm text-left" aria-label="Tabel Data Master Kelas">
                        <thead className="text-xs text-gray-600 bg-gray-50 dark:bg-gray-900/80 dark:text-gray-400 uppercase">
                            <tr>
                                <th className="px-6 py-4 font-semibold">Nama Kelas</th>
                                <th className="px-6 py-4 font-semibold w-36 text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                            {filteredClasses.map((cls) => {
                                const isRowDeleting = deletingIds.has(cls.id);
                                return (
                                    <tr key={cls.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="font-medium text-gray-900 dark:text-white">
                                                {cls.name}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenModal(cls)}
                                                    disabled={isRowDeleting}
                                                    aria-label={`Edit kelas ${cls.name}`}
                                                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-2 text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-900/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                                                    title="Edit"
                                                >
                                                    <Edit2 size={16} aria-hidden="true" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteTarget(cls)}
                                                    disabled={isRowDeleting}
                                                    aria-label={`Hapus kelas ${cls.name}`}
                                                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                                                    title="Hapus"
                                                >
                                                    {isRowDeleting ? (
                                                        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                                    ) : (
                                                        <Trash2 size={16} aria-hidden="true" />
                                                    )}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Modal Tambah/Edit */}
            <Modal
                isOpen={isModalOpen}
                onClose={handleCloseModal}
                title={formData.id ? 'Edit Kelas' : 'Tambah Kelas Baru'}
                maxWidth="max-w-sm"
            >
                <form onSubmit={handleSubmit} className="p-6">
                    <div className="space-y-4">
                        <div>
                            <label
                                htmlFor="class-name-input"
                                className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
                            >
                                Nama Kelas <span className="text-red-500">*</span>
                            </label>
                            <input
                                id="class-name-input"
                                type="text"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder="Contoh: X IPA 1"
                                className="w-full px-4 py-2 min-h-[44px] sm:min-h-[38px] border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-500 outline-none transition-all"
                                required
                                disabled={isSubmitting}
                            />
                        </div>
                    </div>

                    <div className="mt-6 flex justify-end gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleCloseModal}
                            disabled={isSubmitting}
                            className="min-h-[44px] sm:min-h-[38px]"
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            disabled={isSubmitting || !formData.name.trim()}
                            className="min-h-[44px] sm:min-h-[38px] bg-brand-600 hover:bg-brand-700 text-white"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                                    Menyimpan...
                                </>
                            ) : 'Simpan'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Modal Konfirmasi Hapus Kelas */}
            <Modal
                isOpen={Boolean(deleteTarget)}
                onClose={() => {
                    if (!isDeletingTarget) setDeleteTarget(null);
                }}
                title="Hapus Kelas?"
                maxWidth="max-w-sm"
            >
                <div className="p-6 space-y-4">
                    <div className="flex items-start gap-3">
                        <div className="p-2.5 bg-red-100 dark:bg-red-900/30 rounded-full shrink-0">
                            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" aria-hidden="true" />
                        </div>
                        <p className="text-sm text-gray-700 dark:text-gray-300">
                            Apakah Anda yakin ingin menghapus kelas{' '}
                            <span className="font-semibold text-gray-900 dark:text-white">{deleteTarget?.name}</span>?
                            Kelas akan disembunyikan (soft-delete) dan tidak tampil di daftar aktif.
                        </p>
                    </div>
                    <div className="flex justify-end gap-3 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDeleteTarget(null)}
                            disabled={isDeletingTarget}
                            className="min-h-[44px] sm:min-h-[38px]"
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            onClick={handleConfirmDelete}
                            disabled={isDeletingTarget}
                            className="min-h-[44px] sm:min-h-[38px] bg-red-600 hover:bg-red-700 text-white"
                        >
                            {isDeletingTarget ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                                    Menghapus...
                                </>
                            ) : (
                                <>
                                    <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
                                    Hapus Kelas
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};
