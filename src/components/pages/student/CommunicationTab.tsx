import React, { useRef, useEffect, useState, useMemo } from 'react';
import { CardTitle } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { MessageSquareIcon, UsersIcon, CheckCircleIcon, PencilIcon, TrashIcon, SendIcon, SearchIcon, FileTextIcon, ChevronDownIcon, XCircleIcon } from '../../Icons';
import { CommunicationRow } from './types';
import { MESSAGE_TEMPLATES, TEMPLATE_CATEGORIES, MessageTemplate, applyTemplate } from '../../../data/messageTemplates';
import { StudentCommunicationSignal } from './studentDetailHelpers';
import { useToast } from '../../../hooks/useToast';
import { validateFile, SIZE_LIMITS } from '../../../utils/fileValidation';

const ALLOWED_COMMUNICATION_ATTACHMENT_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
] as const;

const MAX_COMMUNICATION_ATTACHMENT_SIZE = SIZE_LIMITS.document; // 10MB

// Paperclip Icon (not in Icons.tsx)
const PaperclipIcon = ({ className }: { className?: string }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
);

interface AttachmentData {
    file: File;
    preview: string;
    type: 'image' | 'document';
}

interface CommunicationTabProps {
    communications: CommunicationRow[];
    userAvatarUrl?: string;
    studentName?: string;
    currentUserId?: string;
    onSendMessage: (message: string, attachment?: { file: File; type: 'image' | 'document' }) => void;
    onEditMessage: (message: CommunicationRow) => void;
    onDeleteMessage: (id: string) => void;
    isOnline: boolean;
    isSending: boolean;
    quickTemplates?: StudentCommunicationSignal[];
}

type FilterType = 'all' | 'parent' | 'teacher';
const TEMPLATE_CATEGORY_DOT_CLASSES: Record<MessageTemplate['category'], string> = {
    academic: 'bg-blue-500',
    behavior: 'bg-purple-500',
    attendance: 'bg-amber-500',
    general: 'bg-slate-500',
    event: 'bg-green-500',
};

export const CommunicationTab: React.FC<CommunicationTabProps> = ({
    communications,
    userAvatarUrl,
    studentName = 'Siswa',
    currentUserId,
    onSendMessage,
    onEditMessage,
    onDeleteMessage,
    isOnline,
    isSending,
    quickTemplates = []
}) => {
    const [newMessage, setNewMessage] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [filter, setFilter] = useState<FilterType>('all');
    const [showTemplates, setShowTemplates] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<MessageTemplate['category'] | 'all'>('all');
    const toast = useToast();
    const [showSearch, setShowSearch] = useState(false);
    const [attachment, setAttachment] = useState<AttachmentData | null>(null);
    const [attachmentError, setAttachmentError] = useState<string | null>(null);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const prevLengthRef = useRef(communications.length);
    const templateMenuRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Filter and search messages
    const filteredCommunications = useMemo(() => {
        return communications.filter(msg => {
            // Apply sender filter
            if (filter !== 'all' && msg.sender !== filter) return false;

            // Apply search query
            if (searchQuery.trim()) {
                const query = searchQuery.toLowerCase();
                return (msg.message || '').toLowerCase().includes(query);
            }

            return true;
        });
    }, [communications, filter, searchQuery]);

    // Get filtered templates
    const filteredTemplates = useMemo(() => {
        if (selectedCategory === 'all') return MESSAGE_TEMPLATES;
        return MESSAGE_TEMPLATES.filter(t => t.category === selectedCategory);
    }, [selectedCategory]);

    // Only auto-scroll when NEW messages are added (not on initial load/tab switch)
    useEffect(() => {
        if (communications.length > prevLengthRef.current && messagesEndRef.current) {
            // Scroll only within the container, not the entire page
            const container = messagesEndRef.current.parentElement;
            if (container) {
                container.scrollTop = container.scrollHeight;
            }
        }
        prevLengthRef.current = communications.length;
    }, [communications.length]);

    // Close template menu on outside click
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (templateMenuRef.current && !templateMenuRef.current.contains(e.target as Node)) {
                setShowTemplates(false);
            }
        };

        if (showTemplates) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [showTemplates]);

    useEffect(() => {
        return () => {
            if (attachment?.preview) {
                URL.revokeObjectURL(attachment.preview);
            }
        };
    }, [attachment?.preview]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newMessage.trim() && !attachment) return;

        if (attachment) {
            const validation = await validateFile(attachment.file, {
                allowedTypes: ALLOWED_COMMUNICATION_ATTACHMENT_TYPES,
                maxSize: MAX_COMMUNICATION_ATTACHMENT_SIZE,
                checkSignature: true,
            });
            if (!validation.valid) {
                const message = validation.errors[0] || 'Lampiran tidak valid. Gunakan gambar (JPG, PNG, WebP) atau PDF maksimal 10MB.';
                handleRemoveAttachment();
                setAttachmentError(message);
                toast.error(message);
                return;
            }
        }

        onSendMessage(newMessage, attachment ? { file: attachment.file, type: attachment.type } : undefined);
        setNewMessage('');
        setAttachment(null);
        setAttachmentError(null);
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        // Reset input so re-selecting the same file triggers onChange
        e.target.value = '';
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
        if (!file) return;

        const validation = await validateFile(file, {
            allowedTypes: ALLOWED_COMMUNICATION_ATTACHMENT_TYPES,
            maxSize: MAX_COMMUNICATION_ATTACHMENT_SIZE,
            checkSignature: true,
        });

        if (!validation.valid) {
            const message = validation.errors[0] || 'File tidak valid. Gunakan gambar (JPG, PNG, WebP) atau PDF maksimal 10MB.';
            setAttachmentError(message);
            toast.error(message);
            return;
        }

        setAttachmentError(null);
        const isImage = file.type.startsWith('image/');
        const preview = isImage ? URL.createObjectURL(file) : '';

        setAttachment({
            file,
            preview,
            type: isImage ? 'image' : 'document'
        });
    };

    const handleRemoveAttachment = () => {
        if (attachment?.preview) {
            URL.revokeObjectURL(attachment.preview);
        }
        setAttachment(null);
        setAttachmentError(null);
    };

    const handleSelectTemplate = (template: MessageTemplate) => {
        // Apply template with student name
        const message = applyTemplate(template, { nama_siswa: studentName });
        setNewMessage(message);
        setShowTemplates(false);
    };

    const handleSelectQuickTemplate = (template: StudentCommunicationSignal) => {
        setNewMessage(template.message);
    };

    const formatMessageDate = (dateString: string) => {
        const date = new Date(dateString);
        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();
        const yesterday = new Date(now);
        yesterday.setDate(yesterday.getDate() - 1);
        const isYesterday = date.toDateString() === yesterday.toDateString();

        if (isToday) {
            return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        } else if (isYesterday) {
            return `Kemarin, ${date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
        } else {
            return date.toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
            });
        }
    };

    const getTeacherLabel = (message: CommunicationRow) => {
        if (message.teacher_id === currentUserId) return 'Anda';
        return message.teacher_name?.trim() || 'Guru lain';
    };

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="p-4 sm:p-6 pb-4 border-b border-slate-100 dark:border-slate-800/60 flex-shrink-0">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <CardTitle className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                            <MessageSquareIcon className="w-5 h-5 text-blue-500 shrink-0" />
                            Komunikasi dengan Orang Tua
                        </CardTitle>
                        <p className="mt-1 text-slate-500 dark:text-slate-400 text-sm">
                            Pesan langsung & komunikasi dua arah dengan orang tua siswa.
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button type="button"
                            onClick={() => setShowSearch(!showSearch)}
                            className={`p-2.5 rounded-xl border transition-all ${showSearch ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400' : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                            title="Cari pesan"
                        >
                            <SearchIcon className="w-4 h-4 shrink-0" />
                        </button>
                    </div>
                </div>

                {/* Search & Filter Bar */}
                {showSearch && (
                    <div className="flex items-center gap-2 mt-3 animate-fade-in">
                        <div className="relative flex-1">
                            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <Input
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Cari pesan..."
                                className="pl-9 h-9 text-sm"
                            />
                            {searchQuery && (
                                <button type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
                                >
                                    <XCircleIcon className="w-4 h-4 text-gray-400" />
                                </button>
                            )}
                        </div>
                        <select
                            value={filter}
                            onChange={e => setFilter(e.target.value as FilterType)}
                            className="h-9 px-3 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                        >
                            <option value="all">Semua</option>
                            <option value="parent">Dari Orang Tua</option>
                            <option value="teacher">Dari Guru</option>
                        </select>
                    </div>
                )}

                {/* Stats */}
                <div className="flex items-center gap-4 mt-3 text-xs text-gray-500 dark:text-gray-400">
                    <span>{communications.length} pesan total</span>
                    {searchQuery && (
                        <span className="text-blue-600 dark:text-blue-400">
                            {filteredCommunications.length} hasil ditemukan
                        </span>
                    )}
                </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 min-h-[200px] max-h-[450px] overflow-y-auto space-y-4 p-4 bg-gray-50 dark:bg-black/20">
                {filteredCommunications.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center text-slate-500 dark:text-slate-400">
                        {searchQuery || filter !== 'all' ? (
                            <>
                                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800/50 flex items-center justify-center mb-3">
                                    <SearchIcon className="w-8 h-8 text-slate-400 dark:text-slate-600" />
                                </div>
                                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Tidak ada pesan yang cocok</p>
                                <button type="button"
                                    onClick={() => { setSearchQuery(''); setFilter('all'); }}
                                    className="text-xs text-blue-600 dark:text-blue-400 mt-2 hover:underline"
                                >
                                    Reset filter
                                </button>
                            </>
                        ) : (
                            <>
                                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800/50 flex items-center justify-center mb-3">
                                    <MessageSquareIcon className="w-8 h-8 text-slate-400 dark:text-slate-600" />
                                </div>
                                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Belum ada pesan</p>
                                <p className="text-xs">Mulai percakapan dengan mengirim pesan</p>
                            </>
                        )}
                    </div>
                ) : (
                    filteredCommunications.map(msg => (
                        <div key={msg.id} className={`group flex items-start gap-3 ${msg.sender === 'teacher' ? 'justify-end' : 'justify-start'}`}>
                            {msg.sender === 'parent' && (
                                <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-600 flex items-center justify-center flex-shrink-0">
                                    <UsersIcon className="w-5 h-5 text-gray-600 dark:text-gray-300" />
                                </div>
                            )}
                            <div className={`relative max-w-md p-3 rounded-2xl text-sm ${msg.sender === 'teacher' ? 'bg-blue-600 dark:bg-blue-500 text-white rounded-br-none' : 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white rounded-bl-none shadow-sm'}`}>
                                {/* Attachment Display */}
                                {msg.attachment_url && (
                                    <div className="mb-2">
                                        {msg.attachment_type === 'image' ? (
                                            <a href={msg.attachment_url} target="_blank" rel="noopener noreferrer" className="block">
                                                <img
                                                    src={msg.attachment_url}
                                                    alt="Attachment"
                                                    className="max-w-full rounded-lg max-h-48 object-cover hover:opacity-90 transition-opacity"
                                                />
                                            </a>
                                        ) : (
                                            <a
                                                href={msg.attachment_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={`flex items-center gap-2 p-2 rounded-lg ${msg.sender === 'teacher' ? 'bg-blue-700/50 hover:bg-blue-700/70' : 'bg-gray-100 dark:bg-gray-600 hover:bg-gray-200 dark:hover:bg-gray-500'} transition-colors`}
                                            >
                                                <FileTextIcon className="w-5 h-5 flex-shrink-0" />
                                                <span className="text-xs truncate">{msg.attachment_name || 'Dokumen'}</span>
                                            </a>
                                        )}
                                    </div>
                                )}
                                {msg.sender === 'teacher' && (
                                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-blue-100/90 dark:text-blue-200/90">
                                        {getTeacherLabel(msg)}
                                    </p>
                                )}
                                {msg.sender === 'parent' && (
                                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                        Orang tua / wali
                                    </p>
                                )}
                                <p className="whitespace-pre-wrap">{msg.message}</p>
                                <div className={`flex items-center gap-1 text-xs mt-1 ${msg.sender === 'teacher' ? 'text-blue-100 dark:text-blue-200 justify-end' : 'text-gray-500 dark:text-gray-400 justify-end'}`}>
                                    <span>{formatMessageDate(msg.created_at)}</span>
                                    {msg.sender === 'teacher' && msg.is_read && <CheckCircleIcon className="w-3.5 h-3.5" />}
                                </div>
                                {msg.sender === 'teacher' && msg.user_id === currentUserId && isOnline && (
                                    <div className="flex justify-end gap-1 mt-1 -mr-2 -mb-1 lg:absolute lg:top-0 lg:-left-20 lg:m-0 sm:reveal-on-hover sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                                        <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8 min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] text-white hover:bg-white/15 lg:text-slate-700 lg:bg-slate-200 lg:dark:text-slate-200 lg:dark:bg-slate-800 rounded-lg focus-visible:ring-2 focus-visible:ring-emerald-500" onClick={() => onEditMessage(msg)} aria-label="Edit pesan"><PencilIcon className="w-3.5 h-3.5" /></Button>
                                        <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8 min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] text-white hover:bg-white/15 lg:text-rose-600 lg:bg-slate-200 lg:dark:text-rose-400 lg:dark:bg-slate-800 rounded-lg focus-visible:ring-2 focus-visible:ring-rose-500" onClick={() => onDeleteMessage(msg.id)} aria-label="Hapus pesan"><TrashIcon className="w-3.5 h-3.5" /></Button>
                                    </div>
                                )}
                            </div>
                            {msg.sender === 'teacher' && <img src={userAvatarUrl} className="w-8 h-8 rounded-full object-cover flex-shrink-0" alt="Guru" />}
                        </div>
                    ))
                )}
                <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <div className="p-4 border-t border-gray-200 dark:border-white/10 flex-shrink-0 bg-white dark:bg-gray-900">
                {quickTemplates.length > 0 && (
                    <div className="mb-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Template cepat sesuai kondisi siswa</p>
                        <div className="flex flex-wrap gap-2">
                            {quickTemplates.map(template => (
                                <button
                                    key={template.id}
                                    type="button"
                                    onClick={() => handleSelectQuickTemplate(template)}
                                    disabled={!isOnline}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${template.tone === 'success'
                                            ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/30'
                                            : template.tone === 'warning'
                                                ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/30'
                                                : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/30'
                                        } disabled:opacity-50`}
                                >
                                    {template.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Template Selector */}
                <div className="relative mb-3" ref={templateMenuRef}>
                    <button type="button"
                        onClick={() => setShowTemplates(!showTemplates)}
                        className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        disabled={!isOnline}
                    >
                        <FileTextIcon className="w-4 h-4" />
                        <span>Gunakan Template</span>
                        <ChevronDownIcon className={`w-4 h-4 transition-transform ${showTemplates ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Template Dropdown */}
                    {showTemplates && (
                        <div className="absolute bottom-full left-0 mb-2 w-80 md:w-96 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700 z-50 animate-fade-in-up max-h-80 overflow-hidden">
                            {/* Category Tabs */}
                            <div className="flex items-center gap-1 p-2 border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
                                <button type="button"
                                    onClick={() => setSelectedCategory('all')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${selectedCategory === 'all' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                >
                                    Semua
                                </button>
                                {Object.entries(TEMPLATE_CATEGORIES).map(([key, { label }]) => (
                                    <button type="button"
                                        key={key}
                                        onClick={() => setSelectedCategory(key as MessageTemplate['category'])}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${selectedCategory === key ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>

                            {/* Template List */}
                            <div className="max-h-52 overflow-y-auto">
                                {filteredTemplates.map(template => (
                                    <button type="button"
                                        key={template.id}
                                        onClick={() => handleSelectTemplate(template)}
                                        className="w-full text-left p-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 border-b border-gray-100 dark:border-gray-700/50 last:border-0 transition-colors"
                                    >
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`w-2 h-2 rounded-full ${TEMPLATE_CATEGORY_DOT_CLASSES[template.category]}`} />
                                            <span className="font-medium text-sm text-gray-900 dark:text-white">{template.title}</span>
                                        </div>
                                        <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">{template.message.substring(0, 80)}...</p>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Message Input Form */}
                <form onSubmit={handleSubmit} className="space-y-3">
                    {/* Attachment Preview */}
                    {attachment && (
                        <div className="relative inline-block">
                            {attachment.type === 'image' ? (
                                <div className="relative">
                                    <img
                                        src={attachment.preview}
                                        alt="Preview"
                                        className="h-20 w-auto rounded-lg object-cover border border-gray-200 dark:border-gray-700"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleRemoveAttachment}
                                        className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full shadow-lg hover:bg-red-600 transition-colors"
                                    >
                                        <XCircleIcon className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
                                    <FileTextIcon className="w-5 h-5 text-gray-500" />
                                    <span className="text-sm text-gray-700 dark:text-gray-300 max-w-[150px] truncate">
                                        {attachment.file.name}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleRemoveAttachment}
                                        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                                    >
                                        <XCircleIcon className="w-4 h-4" />
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {attachmentError && (
                        <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                            {attachmentError}
                        </p>
                    )}

                    {/* Hidden File Input */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                        onChange={handleFileSelect}
                        className="hidden"
                    />

                    {/* Input Row */}
                    <div className="flex items-end gap-2">
                        {/* Attach Button */}
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={!isOnline || isSending}
                            className="p-3 rounded-full text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                            title="Lampirkan file"
                        >
                            <PaperclipIcon className="w-5 h-5" />
                        </button>

                        {/* Message Input */}
                        <div className="flex-1">
                            <textarea
                                value={newMessage}
                                onChange={e => setNewMessage(e.target.value)}
                                placeholder="Ketik pesan..."
                                className="w-full min-h-[48px] max-h-32 px-4 py-3 text-sm rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                disabled={!isOnline || isSending}
                                rows={newMessage.split('\n').length > 3 ? 4 : Math.max(1, newMessage.split('\n').length)}
                            />
                        </div>

                        {/* Send Button */}
                        <Button
                            type="submit"
                            size="icon"
                            disabled={!isOnline || (!newMessage.trim() && !attachment) || isSending}
                            className="h-11 w-11 rounded-full"
                        >
                            {isSending ? (
                                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                                <SendIcon className="w-5 h-5" />
                            )}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
};

