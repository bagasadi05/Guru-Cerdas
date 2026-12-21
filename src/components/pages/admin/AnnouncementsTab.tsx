/**
 * Announcements Tab Component
 * Manages announcement creation, templates, and listing
 */
import React, { useEffect, useState } from 'react';
import {
    Loader2,
    Megaphone,
    Plus,
    Trash2,
    Sparkles,
    AlertCircle,
    Calendar,
    ClipboardCheck,
    FileText,
    Users,
    HeartPulse,
    Bus,
    GraduationCap,
    Trophy,
    CreditCard,
    Flag,
    X,
} from 'lucide-react';
import { Announcement, AnnouncementTemplate, AnnouncementTemplateIcon } from './types';
import { announcementTemplates } from './constants';

export interface AnnouncementsTabProps {
    announcements: Announcement[];
    announcementsLoading: boolean;
    onCreateAnnouncement: (form: { title: string; content: string; audience_type: string }) => Promise<void>;
    onDeleteAnnouncement: (id: string) => void | Promise<void>;
}

const MAX_TITLE_LENGTH = 150;
const MAX_CONTENT_LENGTH = 2000;

const audienceLabelMap: Record<string, string> = {
    all: 'Semua',
    teachers: 'Guru',
    parents: 'Orang Tua',
    students: 'Siswa',
};

const getAudienceLabel = (value?: string | null) => {
    if (!value) return 'Semua';
    return audienceLabelMap[value] || value;
};

// Icon mapping for templates - moved here to avoid JSX in .ts file
const getTemplateIcon = (icon: AnnouncementTemplateIcon): React.ReactNode => {
    const iconProps = { size: 20, className: 'text-brand-500', 'aria-hidden': true as const };
    switch (icon) {
        case 'calendar': return <Calendar {...iconProps} />;
        case 'clipboard-check': return <ClipboardCheck {...iconProps} />;
        case 'file-text': return <FileText {...iconProps} />;
        case 'users': return <Users {...iconProps} />;
        case 'heart-pulse': return <HeartPulse {...iconProps} />;
        case 'bus': return <Bus {...iconProps} />;
        case 'graduation-cap': return <GraduationCap {...iconProps} />;
        case 'trophy': return <Trophy {...iconProps} />;
        case 'credit-card': return <CreditCard {...iconProps} />;
        case 'flag': return <Flag {...iconProps} />;
        default: return <Megaphone {...iconProps} />;
    }
};

export const AnnouncementsTab: React.FC<AnnouncementsTabProps> = ({
    announcements,
    announcementsLoading,
    onCreateAnnouncement,
    onDeleteAnnouncement,
}) => {
    const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
    const [showTemplates, setShowTemplates] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [announcementForm, setAnnouncementForm] = useState({
        title: '',
        content: '',
        audience_type: 'all',
    });

    // Escape key closes delete confirmation modal when idle
    useEffect(() => {
        if (!deleteTarget) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && deletingId === null) {
                setDeleteTarget(null);
                setDeleteError(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [deleteTarget, deletingId]);

    const applyTemplate = (template: AnnouncementTemplate) => {
        setAnnouncementForm({
            title: template.title,
            content: template.content,
            audience_type: template.audience_type,
        });
        setFormError(null);
        setShowTemplates(false);
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (submitting) return;

        const trimmedTitle = announcementForm.title.trim();
        const trimmedContent = announcementForm.content.trim();

        if (!trimmedTitle) {
            setFormError('Judul pengumuman wajib diisi.');
            return;
        }
        if (trimmedTitle.length > MAX_TITLE_LENGTH) {
            setFormError(`Judul pengumuman maksimal ${MAX_TITLE_LENGTH} karakter.`);
            return;
        }
        if (!trimmedContent) {
            setFormError('Isi pengumuman wajib diisi.');
            return;
        }
        if (trimmedContent.length > MAX_CONTENT_LENGTH) {
            setFormError(`Isi pengumuman maksimal ${MAX_CONTENT_LENGTH} karakter.`);
            return;
        }

        setSubmitting(true);
        setFormError(null);
        try {
            await onCreateAnnouncement({
                title: trimmedTitle,
                content: trimmedContent,
                audience_type: announcementForm.audience_type,
            });
            setAnnouncementForm({ title: '', content: '', audience_type: 'all' });
            setShowTemplates(false);
            setShowAnnouncementForm(false);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Gagal menyimpan pengumuman. Silakan coba lagi.';
            setFormError(message);
        } finally {
            setSubmitting(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget || deletingId !== null) return;
        const targetId = deleteTarget.id;
        setDeletingId(targetId);
        setDeleteError(null);
        try {
            await onDeleteAnnouncement(targetId);
            setDeleteTarget(null);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Gagal menghapus pengumuman. Silakan coba lagi.';
            setDeleteError(message);
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-6">
            {/* Create Button */}
            <div className="flex justify-end">
                <button
                    type="button"
                    onClick={() => {
                        setShowAnnouncementForm((prev) => !prev);
                        setFormError(null);
                    }}
                    aria-expanded={showAnnouncementForm}
                    aria-controls="announcement-create-form"
                    className="flex items-center gap-2 min-h-[44px] px-4 py-2.5 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-all shadow-lg shadow-brand-600/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                >
                    <Plus size={18} aria-hidden="true" />
                    Buat Pengumuman
                </button>
            </div>

            {/* Create Form */}
            {showAnnouncementForm && (
                <form
                    id="announcement-create-form"
                    onSubmit={handleSubmit}
                    noValidate
                    className="bg-white dark:bg-gray-800 rounded-2xl p-6 border border-gray-100 dark:border-gray-700 shadow-sm"
                >
                    <div className="flex items-center justify-between gap-3 mb-4">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white">Pengumuman Baru</h3>
                        <button
                            type="button"
                            onClick={() => setShowTemplates((prev) => !prev)}
                            aria-expanded={showTemplates}
                            aria-controls="announcement-templates-panel"
                            className="flex items-center gap-2 min-h-[44px] px-3 py-2 text-sm bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded-lg hover:bg-purple-200 dark:hover:bg-purple-900/50 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                        >
                            <Sparkles size={14} aria-hidden="true" />
                            Template
                        </button>
                    </div>

                    {/* Error Banner */}
                    {formError && (
                        <div
                            role="alert"
                            className="mb-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300"
                        >
                            <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{formError}</span>
                        </div>
                    )}

                    {/* Templates Panel */}
                    {showTemplates && (
                        <div
                            id="announcement-templates-panel"
                            className="mb-4 p-4 bg-gradient-to-r from-brand-100 to-brand-200 dark:from-brand-900/20 dark:to-brand-900/20 rounded-xl border border-purple-200 dark:border-purple-700/50"
                        >
                            <h4 className="text-sm font-semibold text-purple-900 dark:text-brand-300 mb-3">Pilih Template</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-96 overflow-y-auto">
                                {announcementTemplates.map((template) => (
                                    <button
                                        type="button"
                                        key={template.id}
                                        onClick={() => applyTemplate(template)}
                                        className="group text-left min-h-[44px] p-3 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-purple-500 dark:hover:border-purple-500 hover:shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                                    >
                                        <div className="flex items-start gap-3">
                                            <div className="w-9 h-9 rounded-lg bg-brand-50 dark:bg-brand-900/30 flex items-center justify-center shrink-0">
                                                {getTemplateIcon(template.icon)}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-semibold text-sm text-gray-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400 truncate">
                                                    {template.title}
                                                </p>
                                                <p className="text-xs text-gray-600 dark:text-gray-300 line-clamp-2 mt-1">
                                                    {template.content}
                                                </p>
                                                <div className="flex items-center gap-2 mt-2">
                                                    <span className="text-xs px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                                                        {template.category}
                                                    </span>
                                                    <span className="text-xs text-gray-600 dark:text-gray-300">
                                                        {getAudienceLabel(template.audience_type)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="space-y-4">
                        <div>
                            <label
                                htmlFor="announcement-title"
                                className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1.5"
                            >
                                Judul Pengumuman <span className="text-red-500" aria-hidden="true">*</span>
                            </label>
                            <input
                                id="announcement-title"
                                type="text"
                                required
                                maxLength={MAX_TITLE_LENGTH}
                                placeholder="Judul pengumuman"
                                value={announcementForm.title}
                                onChange={(e) => {
                                    setAnnouncementForm((prev) => ({ ...prev, title: e.target.value }));
                                    if (formError) setFormError(null);
                                }}
                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="announcement-content"
                                className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1.5"
                            >
                                Isi Pengumuman <span className="text-red-500" aria-hidden="true">*</span>
                            </label>
                            <textarea
                                id="announcement-content"
                                required
                                maxLength={MAX_CONTENT_LENGTH}
                                placeholder="Isi pengumuman..."
                                rows={4}
                                value={announcementForm.content}
                                onChange={(e) => {
                                    setAnnouncementForm((prev) => ({ ...prev, content: e.target.value }));
                                    if (formError) setFormError(null);
                                }}
                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="announcement-audience"
                                className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1.5"
                            >
                                Target Audiens
                            </label>
                            <select
                                id="announcement-audience"
                                value={announcementForm.audience_type}
                                onChange={(e) => setAnnouncementForm((prev) => ({ ...prev, audience_type: e.target.value }))}
                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                            >
                                <option value="all">Semua</option>
                                <option value="teachers">Guru</option>
                                <option value="parents">Orang Tua</option>
                                <option value="students">Siswa</option>
                            </select>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="submit"
                                disabled={submitting}
                                className="flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 bg-brand-600 text-white rounded-xl hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                                {submitting && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                                {submitting ? 'Menyimpan...' : 'Simpan'}
                            </button>
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                    setShowAnnouncementForm(false);
                                    setFormError(null);
                                }}
                                className="min-h-[44px] px-6 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-60 disabled:cursor-not-allowed transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
                            >
                                Batal
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* Announcements List */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
                {announcementsLoading ? (
                    <div className="p-12 text-center">
                        <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" aria-label="Memuat pengumuman" />
                    </div>
                ) : announcements.length === 0 ? (
                    <div className="p-12 text-center text-gray-600 dark:text-gray-300">
                        <Megaphone size={48} className="mx-auto mb-4 opacity-30" aria-hidden="true" />
                        <p>Belum ada pengumuman</p>
                    </div>
                ) : (
                    <div className="divide-y divide-gray-100 dark:divide-gray-700">
                        {announcements.map((a) => (
                            <div key={a.id} className="p-6 hover:bg-gray-50 dark:hover:bg-gray-700/30">
                                <div className="flex justify-between items-start gap-4">
                                    <div className="flex-1 min-w-0">
                                        <h4 className="font-bold text-gray-900 dark:text-white">{a.title}</h4>
                                        <p className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-line">{a.content}</p>
                                        <div className="flex items-center gap-4 mt-3 text-xs text-gray-600 dark:text-gray-300">
                                            <span className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded text-gray-700 dark:text-gray-200">
                                                {getAudienceLabel(a.audience_type)}
                                            </span>
                                            <span>{a.created_at ? new Date(a.created_at).toLocaleDateString('id-ID') : '-'}</span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setDeleteError(null);
                                            setDeleteTarget(a);
                                        }}
                                        disabled={deletingId === a.id}
                                        aria-label={`Hapus pengumuman ${a.title}`}
                                        className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                                    >
                                        {deletingId === a.id ? (
                                            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                                        ) : (
                                            <Trash2 size={16} aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Delete Confirmation Modal */}
            {deleteTarget && (
                <div
                    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => {
                        if (deletingId === null) {
                            setDeleteTarget(null);
                            setDeleteError(null);
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="delete-announcement-title"
                        className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3 mb-3">
                            <h3
                                id="delete-announcement-title"
                                className="text-lg font-bold text-gray-900 dark:text-white"
                            >
                                Hapus Pengumuman?
                            </h3>
                            <button
                                type="button"
                                aria-label="Tutup dialog"
                                disabled={deletingId !== null}
                                onClick={() => {
                                    setDeleteTarget(null);
                                    setDeleteError(null);
                                }}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center -m-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full disabled:opacity-50"
                            >
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                            Pengumuman <span className="font-semibold text-gray-900 dark:text-white">&ldquo;{deleteTarget.title}&rdquo;</span> akan dihapus secara permanen. Tindakan ini tidak dapat dibatalkan.
                        </p>
                        {deleteError && (
                            <div
                                role="alert"
                                className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300"
                            >
                                {deleteError}
                            </div>
                        )}
                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                disabled={deletingId !== null}
                                onClick={() => {
                                    setDeleteTarget(null);
                                    setDeleteError(null);
                                }}
                                className="min-h-[44px] px-5 py-2.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={deletingId !== null}
                                onClick={handleConfirmDelete}
                                className="flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {deletingId !== null && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                                {deletingId !== null ? 'Menghapus...' : 'Hapus'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AnnouncementsTab;
