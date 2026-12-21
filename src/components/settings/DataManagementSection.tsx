import React, { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CardHeader, CardTitle, CardContent, CardDescription } from '../ui/Card';
import { Button } from '../ui/Button';
import { DownloadCloudIcon, UploadCloudIcon, AlertTriangleIcon, CheckCircleIcon, RefreshCwIcon, DatabaseIcon, SaveIcon } from '../Icons';
import { useAuth } from '../../hooks/useAuth';
import { exportBackup, importBackup, validateBackup, downloadBackup, ValidationResult } from '../../services/backupService';
import { useToast } from '../../hooks/useToast';
import { Modal } from '../ui/Modal';
import { useUserSettings } from '../../hooks/useUserSettings';
import { Input } from '../ui/Input';
import { SettingsCard } from './SettingsCard';

const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB (matches backupService)

const DataManagementSection: React.FC = () => {
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [isExporting, setIsExporting] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const [restoreConfirmed, setRestoreConfirmed] = useState(false);

    const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const { schoolName, kkm, updateSettings, isUpdating } = useUserSettings();
    const [localSchoolName, setLocalSchoolName] = useState(schoolName);
    const [localKkm, setLocalKkm] = useState<string>(String(kkm));
    const [hasChanges, setHasChanges] = useState(false);

    // Sync local state when hook data loads
    React.useEffect(() => {
        setLocalSchoolName(schoolName);
        setLocalKkm(String(kkm));
    }, [schoolName, kkm]);

    const handleSchoolSettingSave = () => {
        const trimmedSchoolName = localSchoolName.trim();
        if (!trimmedSchoolName) {
            toast.error('Nama sekolah tidak boleh kosong.');
            return;
        }
        const trimmedKkm = localKkm.trim();
        if (trimmedKkm === '') {
            toast.error('Nilai KKM harus berupa angka antara 0 dan 100.');
            return;
        }
        const parsedKkm = Number(trimmedKkm);
        if (!Number.isFinite(parsedKkm) || parsedKkm < 0 || parsedKkm > 100) {
            toast.error('Nilai KKM harus berupa angka antara 0 dan 100.');
            return;
        }
        updateSettings({ school_name: trimmedSchoolName, kkm: parsedKkm }, {
            onSuccess: () => {
                setLocalSchoolName(trimmedSchoolName);
                setLocalKkm(String(parsedKkm));
                setHasChanges(false);
            }
        });
    };

    const handleExport = async () => {
        if (!user) return;
        setIsExporting(true);
        try {
            const blob = await exportBackup(user.id);
            const date = new Date().toISOString().split('T')[0];
            downloadBackup(blob, `portal_guru_backup_${date}.json`);
            toast.success("Backup data berhasil diunduh.");
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (error: any) {
            console.error(error);
            toast.error(`Gagal mencadangkan data: ${error.message}`);
        } finally {
            setIsExporting(false);
        }
    };

    const handleImportClick = () => {
        fileInputRef.current?.click();
    };

    const closePreviewModal = () => {
        setIsPreviewModalOpen(false);
        setPendingFile(null);
        setValidationResult(null);
        setRestoreConfirmed(false);
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !user) return;

        if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
            toast.error(`Ukuran file backup terlalu besar (maks. ${Math.round(MAX_BACKUP_FILE_SIZE_BYTES / (1024 * 1024))} MB).`);
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
        }

        try {
            const json = await file.text();
            const data = JSON.parse(json);
            const result = validateBackup(data);

            setValidationResult(result);
            setPendingFile(file);
            setRestoreConfirmed(false);
            setIsPreviewModalOpen(true);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (error: any) {
            toast.error(`File tidak valid: ${error.message}`);
        }

        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleConfirmImport = async () => {
        if (!pendingFile || !user || !restoreConfirmed) return;

        setIsImporting(true);
        setIsPreviewModalOpen(false);

        try {
            await importBackup(pendingFile, user.id);
            await queryClient.invalidateQueries();
            toast.success("Data berhasil dipulihkan dan tampilan telah diperbarui.");
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (error: any) {
            console.error(error);
            toast.error(`Gagal memulihkan data: ${error.message}`);
        } finally {
            setIsImporting(false);
            setPendingFile(null);
            setValidationResult(null);
            setRestoreConfirmed(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center gap-3 mb-6">
                <DatabaseIcon className="w-8 h-8 text-brand-600 dark:text-brand-400" />
                <div>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Manajemen Data</h2>
                    <p className="text-slate-600 dark:text-slate-400">Cadangkan dan pulihkan database aplikasi Anda.</p>
                </div>
            </div>

            <SettingsCard className="overflow-hidden">
                <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                    <div className="flex items-center gap-3">
                        <DatabaseIcon className="w-5 h-5 text-slate-500" />
                        <div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-white">Konfigurasi Sekolah</h3>
                            <p className="text-sm text-slate-600 dark:text-slate-400">Pengaturan umum sekolah dan KKM.</p>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label htmlFor="school-name-input" className="text-sm font-medium text-slate-700 dark:text-slate-300">Nama Sekolah</label>
                                <Input
                                    id="school-name-input"
                                    value={localSchoolName}
                                    onChange={(e) => {
                                        setLocalSchoolName(e.target.value);
                                        setHasChanges(true);
                                    }}
                                    placeholder="Masukkan nama sekolah"
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="default-kkm-input" className="text-sm font-medium text-slate-700 dark:text-slate-300">Nilai KKM Default</label>
                                <Input
                                    id="default-kkm-input"
                                    type="number"
                                    value={localKkm}
                                    onChange={(e) => {
                                        setLocalKkm(e.target.value);
                                        setHasChanges(true);
                                    }}
                                    placeholder="75"
                                    min={0}
                                    max={100}
                                />
                            </div>
                        </div>

                        <div className="flex justify-end">
                            <Button
                                onClick={handleSchoolSettingSave}
                                disabled={!hasChanges || isUpdating}
                                className="px-6 sm:px-8 min-h-[44px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-medium cursor-pointer active:scale-95 transition-all duration-150"
                            >
                                {isUpdating ? <RefreshCwIcon className="w-4 h-4 animate-spin mr-2" /> : <SaveIcon className="w-4 h-4 mr-2" />}
                                Simpan Perubahan
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </SettingsCard>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Backup Card */}
                <SettingsCard className="overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-500/70 via-brand-400/60 to-brand-500/70 dark:from-brand-400/60 dark:via-brand-300/50 dark:to-brand-400/60" />
                    <div className="absolute top-0 right-0 p-3 opacity-10">
                        <DownloadCloudIcon className="w-24 h-24 text-brand-600" />
                    </div>
                    <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50">
                        <CardTitle className="text-brand-700 dark:text-brand-400 flex items-center gap-2">
                            <DownloadCloudIcon className="w-5 h-5" />
                            Cadangkan Data (Backup)
                        </CardTitle>
                        <CardDescription>
                            Unduh seluruh data siswa, kelas, nilai, dan laporan ke dalam file JSON.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="bg-brand-50 dark:bg-brand-900/20 p-5 rounded-xl mb-4 border border-brand-100/70 dark:border-brand-800/70">
                            <ul className="text-sm text-brand-800 dark:text-brand-300 space-y-2">
                                <li className="flex items-center gap-2"><CheckCircleIcon className="w-4 h-4" /> Data Siswa & Kelas</li>
                                <li className="flex items-center gap-2"><CheckCircleIcon className="w-4 h-4" /> Rekap Nilai & Absensi</li>
                                <li className="flex items-center gap-2"><CheckCircleIcon className="w-4 h-4" /> Catatan & Laporan</li>
                            </ul>
                        </div>
                        <Button
                            onClick={handleExport}
                            disabled={isExporting}
                            className="w-full bg-brand-600 hover:bg-brand-700 text-white shadow-lg shadow-brand-600/20 min-h-[44px] rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            {isExporting ? <RefreshCwIcon className="w-4 h-4 animate-spin mr-2" /> : <DownloadCloudIcon className="w-4 h-4 mr-2" />}
                            {isExporting ? 'Memproses...' : 'Unduh Backup (.json)'}
                        </Button>
                    </CardContent>
                </SettingsCard>

                {/* Restore Card */}
                <SettingsCard className="overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-amber-500/70 via-amber-400/60 to-amber-500/70 dark:from-amber-400/60 dark:via-amber-300/50 dark:to-amber-400/60" />
                    <div className="absolute top-0 right-0 p-3 opacity-10">
                        <UploadCloudIcon className="w-24 h-24 text-amber-600" />
                    </div>
                    <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50">
                        <CardTitle className="text-amber-700 dark:text-amber-400 flex items-center gap-2">
                            <UploadCloudIcon className="w-5 h-5" />
                            Pulihkan Data (Restore)
                        </CardTitle>
                        <CardDescription>
                            Pulihkan data dari file backup yang sebelumnya diunduh.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="bg-amber-50 dark:bg-amber-900/20 p-5 rounded-xl mb-4 border border-amber-100/70 dark:border-amber-800/70">
                            <div className="flex gap-2 items-start text-sm text-amber-800 dark:text-amber-300">
                                <AlertTriangleIcon className="w-5 h-5 flex-shrink-0 mt-0.5" />
                                <p>Tindakan ini akan menggabungkan data dari file backup. Pastikan versi backup sesuai (maks. 25 MB).</p>
                            </div>
                        </div>
                        <input
                            type="file"
                            accept=".json"
                            ref={fileInputRef}
                            onChange={handleFileChange}
                            aria-label="Pilih file backup JSON"
                            className="hidden"
                        />
                        <Button
                            onClick={handleImportClick}
                            disabled={isImporting}
                            variant="outline"
                            className="w-full px-6 border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 dark:hover:bg-amber-900/30 min-h-[44px] rounded-xl font-medium cursor-pointer active:scale-95 transition-all duration-150"
                        >
                            {isImporting ? <RefreshCwIcon className="w-4 h-4 animate-spin mr-2" /> : <UploadCloudIcon className="w-4 h-4 mr-2" />}
                            {isImporting ? 'Memulihkan...' : 'Pilih File Backup'}
                        </Button>
                    </CardContent>
                </SettingsCard>
            </div>

            <div className="text-center text-xs text-slate-600 dark:text-slate-400 mt-8">
                <p>Data backup disimpan dalam format JSON. Jangan ubah isi file secara manual untuk menghindari kerusakan data.</p>
            </div>

            {/* Validation Preview Modal */}
            <Modal
                isOpen={isPreviewModalOpen}
                onClose={closePreviewModal}
                title="Preview Restore Data"
            >
                {validationResult && (
                    <div className="space-y-4">
                        {/* Validation Status */}
                        <div className={`p-4 rounded-xl ${validationResult.isValid ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800'}`}>
                            <div className="flex items-center gap-2">
                                {validationResult.isValid ? (
                                    <CheckCircleIcon className="w-5 h-5 text-green-600 dark:text-green-400" />
                                ) : (
                                    <AlertTriangleIcon className="w-5 h-5 text-red-600 dark:text-red-400" />
                                )}
                                <span className={`font-medium ${validationResult.isValid ? 'text-green-800 dark:text-green-300' : 'text-red-800 dark:text-red-300'}`}>
                                    {validationResult.isValid ? 'File backup valid' : 'File backup tidak valid'}
                                </span>
                            </div>
                        </div>

                        {/* Errors */}
                        {validationResult.errors.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium text-red-600 dark:text-red-400">Errors:</p>
                                <ul className="text-sm text-red-700 dark:text-red-300 space-y-1 list-disc list-inside">
                                    {validationResult.errors.map((error, i) => (
                                        <li key={i}>{error}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Warnings */}
                        {validationResult.warnings.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium text-amber-600 dark:text-amber-400">Peringatan:</p>
                                <ul className="text-sm text-amber-700 dark:text-amber-300 space-y-1 list-disc list-inside">
                                    {validationResult.warnings.map((warning, i) => (
                                        <li key={i}>{warning}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Preview */}
                        {validationResult.preview && validationResult.preview.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Data yang akan dipulihkan:</p>
                                <div className="grid grid-cols-2 gap-2">
                                    {validationResult.preview.map((item) => (
                                        <div key={item.table} className="flex items-center justify-between p-2 bg-slate-100 dark:bg-slate-800 rounded-lg">
                                            <span className="text-sm text-slate-600 dark:text-slate-400 capitalize">{item.table.replace('_', ' ')}</span>
                                            <span className="text-sm font-bold text-slate-900 dark:text-white">{item.count}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Explicit Confirmation Checkbox */}
                        {validationResult.isValid && (
                            <label htmlFor="confirm-restore-checkbox" className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 cursor-pointer">
                                <input
                                    id="confirm-restore-checkbox"
                                    type="checkbox"
                                    checked={restoreConfirmed}
                                    onChange={(e) => setRestoreConfirmed(e.target.checked)}
                                    className="mt-0.5 h-5 w-5 rounded border-amber-400 text-brand-600 focus:ring-brand-500"
                                />
                                <span className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-snug">
                                    Saya memahami bahwa data dari file backup ini akan digabungkan/menimpa data dengan ID yang sama pada akun saya.
                                </span>
                            </label>
                        )}

                        {/* Actions */}
                        <div className="flex gap-3 pt-4">
                            <Button
                                variant="ghost"
                                onClick={closePreviewModal}
                                className="flex-1 px-6 min-h-[44px]"
                            >
                                Batal
                            </Button>
                            <Button
                                onClick={handleConfirmImport}
                                disabled={!validationResult.isValid || !restoreConfirmed || isImporting}
                                className="flex-1 bg-brand-600 hover:bg-brand-700 text-white min-h-[44px]"
                            >
                                {isImporting ? 'Memulihkan...' : 'Pulihkan Data'}
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default DataManagementSection;
