import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Input } from '../../../ui/Input';
import { Select } from '../../../ui/Select';
import { Textarea } from '../../../ui/Textarea';
import { Checkbox } from '../../../ui/Checkbox';
import { Extracurricular, CATEGORIES, DAYS } from '../types';

export interface ExtracurricularFormData {
    name: string;
    category: string;
    description: string;
    schedule_day: string;
    schedule_time: string;
    coach_name: string;
    max_participants: number;
    is_active: boolean;
}

interface ExtracurricularFormModalProps {
    isOpen: boolean;
    editingExtracurricular: Extracurricular | null;
    formData: ExtracurricularFormData;
    onChangeFormData: (data: ExtracurricularFormData) => void;
    onSubmit: (e: React.FormEvent) => void;
    onClose: () => void;
    isSubmitting?: boolean;
}

export const ExtracurricularFormModal: React.FC<ExtracurricularFormModalProps> = ({
    isOpen,
    editingExtracurricular,
    formData,
    onChangeFormData,
    onSubmit,
    onClose,
    isSubmitting = false,
}) => {
    const [maxParticipantsInput, setMaxParticipantsInput] = useState<string>(
        String(formData.max_participants ?? 30)
    );

    useEffect(() => {
        if (isOpen) {
            setMaxParticipantsInput(String(formData.max_participants ?? 30));
        }
        // Only resync when modal opens or switches edited item
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, editingExtracurricular?.id]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isSubmitting, onClose]);

    if (!isOpen) return null;

    const handleBackdropClick = () => {
        if (!isSubmitting) {
            onClose();
        }
    };

    const normalizeMaxParticipants = (raw: string): number => {
        const parsed = parseInt(raw, 10);
        if (Number.isNaN(parsed) || parsed < 1) {
            return 30;
        }
        return parsed;
    };

    const handleMaxParticipantsBlur = () => {
        const normalized = normalizeMaxParticipants(maxParticipantsInput);
        setMaxParticipantsInput(String(normalized));
        if (formData.max_participants !== normalized) {
            onChangeFormData({ ...formData, max_participants: normalized });
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        const normalized = normalizeMaxParticipants(maxParticipantsInput);
        setMaxParticipantsInput(String(normalized));
        if (formData.max_participants !== normalized) {
            onChangeFormData({ ...formData, max_participants: normalized });
        }
        onSubmit(e);
    };

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
                role="presentation"
                aria-hidden="true"
                className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onClick={handleBackdropClick}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="extra-form-modal-title"
                className="relative w-full max-w-lg max-h-[90svh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-200"
            >
                <div className="sticky top-0 bg-white/95 dark:bg-slate-800/95 backdrop-blur-sm px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-700 z-10 rounded-t-2xl">
                    <h2
                        id="extra-form-modal-title"
                        className="text-lg sm:text-xl font-bold text-slate-800 dark:text-white"
                    >
                        {editingExtracurricular
                            ? 'Edit Ekstrakurikuler'
                            : 'Tambah Ekstrakurikuler Baru'}
                    </h2>
                </div>
                <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
                    <div>
                        <label
                            htmlFor="extra-name"
                            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                            Nama Ekstrakurikuler *
                        </label>
                        <Input
                            id="extra-name"
                            required
                            type="text"
                            placeholder="Contoh: Pramuka, Futsal, Tahfidz..."
                            aria-label="Nama Ekstrakurikuler"
                            value={formData.name}
                            onChange={(e) =>
                                onChangeFormData({ ...formData, name: e.target.value })
                            }
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label
                                htmlFor="extra-category"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                            >
                                Kategori
                            </label>
                            <Select
                                id="extra-category"
                                aria-label="Kategori"
                                value={formData.category}
                                onChange={(e) =>
                                    onChangeFormData({
                                        ...formData,
                                        category: e.target.value,
                                    })
                                }
                            >
                                <option value="">Pilih Kategori</option>
                                {CATEGORIES.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {cat}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <label
                                htmlFor="extra-max-participants"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                            >
                                Maks Peserta
                            </label>
                            <Input
                                id="extra-max-participants"
                                type="number"
                                min="1"
                                aria-label="Maksimal Peserta"
                                value={maxParticipantsInput}
                                onChange={(e) => {
                                    const raw = e.target.value;
                                    setMaxParticipantsInput(raw);
                                    const parsed = parseInt(raw, 10);
                                    if (!Number.isNaN(parsed) && parsed >= 1) {
                                        onChangeFormData({
                                            ...formData,
                                            max_participants: parsed,
                                        });
                                    }
                                }}
                                onBlur={handleMaxParticipantsBlur}
                            />
                        </div>
                    </div>
                    <div className="space-y-3">
                        <div>
                            <span
                                id="extra-schedule-days-label"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                            >
                                Hari Jadwal Ekstrakurikuler *{' '}
                                <span className="text-xs text-slate-400 font-normal">
                                    (Pilih satu atau beberapa hari)
                                </span>
                            </span>
                            <div
                                role="group"
                                aria-labelledby="extra-schedule-days-label"
                                className="flex flex-wrap gap-2"
                            >
                                {DAYS.map((d) => {
                                    const currentDays = (formData.schedule_day || '')
                                        .toLowerCase()
                                        .split(/[,/&+\s]+/)
                                        .map((s) => s.trim())
                                        .filter(Boolean);
                                    const isSelected = currentDays.includes(
                                        d.toLowerCase()
                                    );
                                    return (
                                        <button
                                            key={d}
                                            type="button"
                                            aria-pressed={isSelected}
                                            onClick={() => {
                                                let newDays: string[];
                                                if (isSelected) {
                                                    newDays = currentDays.filter(
                                                        (day) => day !== d.toLowerCase()
                                                    );
                                                } else {
                                                    newDays = [
                                                        ...currentDays,
                                                        d.toLowerCase(),
                                                    ];
                                                }
                                                const formatted = DAYS.map((day) =>
                                                    day.toLowerCase()
                                                )
                                                    .filter((day) =>
                                                        newDays.includes(day)
                                                    )
                                                    .map(
                                                        (day) =>
                                                            day
                                                                .charAt(0)
                                                                .toUpperCase() +
                                                            day.slice(1)
                                                    )
                                                    .join(', ');
                                                onChangeFormData({
                                                    ...formData,
                                                    schedule_day: formatted,
                                                });
                                            }}
                                            className={`px-3 py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-semibold border transition-all ${
                                                isSelected
                                                    ? 'bg-amber-500 text-white border-amber-600 shadow-sm shadow-amber-500/30'
                                                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {d}
                                        </button>
                                    );
                                })}
                            </div>
                            {formData.schedule_day && (
                                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mt-1">
                                    Jadwal terpilih:{' '}
                                    <span className="font-bold">
                                        {formData.schedule_day}
                                    </span>
                                </p>
                            )}
                        </div>
                        <div>
                            <label
                                htmlFor="extra-schedule-time"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                            >
                                Jam Jadwal
                            </label>
                            <Input
                                id="extra-schedule-time"
                                type="text"
                                placeholder="Contoh: 14:00 - 15:30 atau 09.30-10.40"
                                value={formData.schedule_time}
                                onChange={(e) =>
                                    onChangeFormData({
                                        ...formData,
                                        schedule_time: e.target.value,
                                    })
                                }
                            />
                        </div>
                    </div>
                    <div>
                        <label
                            htmlFor="extra-coach-name"
                            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                            Nama Pembina
                        </label>
                        <Input
                            id="extra-coach-name"
                            aria-label="Nama Pembina"
                            type="text"
                            placeholder="Nama guru atau pelatih pembina"
                            value={formData.coach_name}
                            onChange={(e) =>
                                onChangeFormData({
                                    ...formData,
                                    coach_name: e.target.value,
                                })
                            }
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="extra-description"
                            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                            Deskripsi
                        </label>
                        <Textarea
                            id="extra-description"
                            aria-label="Deskripsi"
                            rows={3}
                            placeholder="Keterangan singkat tujuan atau kegiatan ekstrakurikuler..."
                            value={formData.description}
                            onChange={(e) =>
                                onChangeFormData({
                                    ...formData,
                                    description: e.target.value,
                                })
                            }
                        />
                    </div>
                    <div className="flex items-center gap-3 p-4 bg-slate-50 dark:bg-slate-700/50 rounded-xl border border-slate-200 dark:border-slate-600">
                        <Checkbox
                            id="is_active"
                            checked={formData.is_active}
                            onChange={(e) =>
                                onChangeFormData({
                                    ...formData,
                                    is_active: e.target.checked,
                                })
                            }
                        />
                        <label
                            htmlFor="is_active"
                            className="text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                            Ekstrakurikuler Aktif
                        </label>
                    </div>
                    <div className="pt-2 flex gap-3">
                        <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={onClose}
                            className="flex-1 px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="flex-1 px-4 py-2.5 min-h-[44px] sm:min-h-0 bg-gradient-to-r from-amber-700 to-orange-800 text-white rounded-xl font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                            {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};
