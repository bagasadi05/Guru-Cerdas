import React, { useEffect, useRef, useState } from 'react';
import {
    MessageSquare,
    Send,
    Loader2,
    Bell,
    ToggleLeft,
    ToggleRight,
    CheckCircle2,
    XCircle,
    Smartphone,
    Clock,
    Save,
    AlertCircle,
} from 'lucide-react';
import { useTelegramConfig, type TelegramConfig } from '../../../hooks/useTelegramConfig';

const CHAT_ID_REGEX = /^-?\d{1,20}$/;

const TIME_OPTIONS = [
    '15:00', '16:00', '17:00', '18:00', '19:00', '20:00',
];

/**
 * Telegram Notification Tab — Admin panel configuration for Telegram bot.
 * Admin dapat mengaktifkan laporan harian yang dikirim setiap sore via Telegram
 * berisi ringkasan seluruh input guru hari itu.
 */
export const TelegramNotificationTab: React.FC = () => {
    const {
        config,
        saveConfig,
        saving = false,
        error: configError = null,
        sendTest,
        triggerDailyReport,
    } = useTelegramConfig() as ReturnType<typeof useTelegramConfig> & {
        saveConfig?: (nextConfig: TelegramConfig) => Promise<{ success: boolean; error?: string }>;
        saving?: boolean;
        error?: string | null;
    };

    const [draft, setDraft] = useState<TelegramConfig>(config);
    const [testSending, setTestSending] = useState(false);
    const [reportSending, setReportSending] = useState(false);
    const [localSaving, setLocalSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const lastSyncedRef = useRef<TelegramConfig>(config);

    // Sync local draft with server config whenever server config updates and user hasn't edited locally
    useEffect(() => {
        const prev = lastSyncedRef.current;
        const draftMatchesPrev =
            draft.chatId === prev.chatId &&
            draft.enabled === prev.enabled &&
            draft.dailyReportTime === prev.dailyReportTime;
        const configChanged =
            config.chatId !== prev.chatId ||
            config.enabled !== prev.enabled ||
            config.dailyReportTime !== prev.dailyReportTime;

        if (configChanged && draftMatchesPrev) {
            setDraft(config);
            lastSyncedRef.current = config;
        }
    }, [config, draft]);

    const trimmedChatId = draft.chatId.trim();
    const chatIdError =
        trimmedChatId.length > 0 && !CHAT_ID_REGEX.test(trimmedChatId)
            ? 'Format Chat ID tidak valid. Gunakan angka 1–20 digit (opsional tanda minus di depan untuk grup).'
            : null;
    const isChatIdValid = trimmedChatId.length > 0 && CHAT_ID_REGEX.test(trimmedChatId);

    const isDirty =
        draft.enabled !== config.enabled ||
        draft.chatId !== config.chatId ||
        draft.dailyReportTime !== config.dailyReportTime;

    const isSaving = saving || localSaving;

    const handleSaveConfig = async () => {
        if (isSaving || chatIdError || !isDirty) return;
        if (draft.enabled && !isChatIdValid) {
            setFeedback({
                type: 'error',
                message: 'Telegram Chat ID wajib diisi dengan format valid sebelum mengaktifkan laporan harian.',
            });
            return;
        }

        const nextConfig: TelegramConfig = {
            enabled: draft.enabled,
            chatId: trimmedChatId,
            dailyReportTime: draft.dailyReportTime,
        };

        setLocalSaving(true);
        setFeedback(null);
        try {
            if (typeof saveConfig === 'function') {
                const res = await saveConfig(nextConfig);
                if (res?.success) {
                    setDraft(nextConfig);
                    lastSyncedRef.current = nextConfig;
                    setFeedback({ type: 'success', message: 'Konfigurasi Telegram berhasil disimpan.' });
                } else {
                    setFeedback({
                        type: 'error',
                        message: res?.error || 'Gagal menyimpan konfigurasi Telegram.',
                    });
                }
            } else {
                setFeedback({
                    type: 'error',
                    message: 'Fungsi penyimpanan konfigurasi belum tersedia.',
                });
            }
        } catch (err: unknown) {
            setFeedback({
                type: 'error',
                message: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Telegram.',
            });
        } finally {
            setLocalSaving(false);
        }
    };

    const handleSendTest = async () => {
        if (testSending || !isChatIdValid || isDirty) return;
        setTestSending(true);
        try {
            await sendTest();
        } finally {
            setTestSending(false);
        }
    };

    const handleTriggerReport = async () => {
        if (reportSending || !isChatIdValid || isDirty) return;
        setReportSending(true);
        try {
            await triggerDailyReport();
        } finally {
            setReportSending(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                        <MessageSquare size={22} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    </div>
                    <div>
                        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Notifikasi Telegram</h2>
                        <p className="text-sm text-gray-600 dark:text-gray-300">Admin menerima laporan harian via bot Telegram setiap sore.</p>
                    </div>
                </div>
                {isDirty && (
                    <span
                        role="status"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                    >
                        <AlertCircle size={14} aria-hidden="true" />
                        Perubahan belum disimpan
                    </span>
                )}
            </div>

            {/* Inline Save / Error Feedback */}
            {(feedback || configError) && (
                <div
                    role={feedback?.type === 'success' ? 'status' : 'alert'}
                    className={`flex items-start gap-2.5 p-4 rounded-xl border text-sm ${
                        feedback?.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-200'
                            : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200'
                    }`}
                >
                    {feedback?.type === 'success' ? (
                        <CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                        <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{feedback?.message || configError}</span>
                </div>
            )}

            {/* Main toggle */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6">
                <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <Bell size={20} className="text-gray-600 dark:text-gray-300 shrink-0" aria-hidden="true" />
                        <div>
                            <p id="telegram-enabled-label" className="font-medium text-gray-900 dark:text-white">
                                Aktifkan Laporan Harian
                            </p>
                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                Kirim ringkasan input guru hari ini via Telegram
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={draft.enabled}
                        aria-labelledby="telegram-enabled-label"
                        onClick={() => {
                            setDraft((prev) => ({ ...prev, enabled: !prev.enabled }));
                            if (feedback) setFeedback(null);
                        }}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                        {draft.enabled ? (
                            <ToggleRight size={44} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
                        ) : (
                            <ToggleLeft size={44} className="text-gray-400 dark:text-gray-500" aria-hidden="true" />
                        )}
                    </button>
                </div>
            </div>

            {/* Chat ID */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6">
                <div className="flex items-center gap-3 mb-4">
                    <Smartphone size={20} className="text-gray-600 dark:text-gray-300 shrink-0" aria-hidden="true" />
                    <div>
                        <label
                            htmlFor="telegram-chat-id"
                            className="block font-medium text-gray-900 dark:text-white"
                        >
                            Telegram Chat ID
                        </label>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            Angka positif untuk akun pribadi, negatif untuk grup
                        </p>
                    </div>
                </div>
                <input
                    id="telegram-chat-id"
                    type="text"
                    inputMode="numeric"
                    value={draft.chatId}
                    onChange={(e) => {
                        setDraft((prev) => ({ ...prev, chatId: e.target.value.replace(/[^\d-]/g, '') }));
                        if (feedback) setFeedback(null);
                    }}
                    placeholder="123456789"
                    maxLength={21}
                    aria-invalid={!!chatIdError}
                    aria-describedby={chatIdError ? 'telegram-chat-id-error' : 'telegram-chat-id-help'}
                    className={`w-full px-4 py-3 rounded-xl border bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:border-transparent outline-none transition-all ${
                        chatIdError
                            ? 'border-red-400 dark:border-red-500 focus:ring-red-500'
                            : 'border-gray-200 dark:border-gray-600 focus:ring-sky-500'
                    }`}
                />
                {chatIdError ? (
                    <p id="telegram-chat-id-error" role="alert" className="mt-2 text-xs font-medium text-red-700 dark:text-red-300">
                        {chatIdError}
                    </p>
                ) : (
                    <div id="telegram-chat-id-help" className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                            { step: '1', label: 'Cari @userinfobot', sub: 'di Telegram' },
                            { step: '2', label: 'Kirim pesan apa pun', sub: 'ketik /start' },
                            { step: '3', label: 'Salin angka "Id"', sub: 'tempel di kolom atas' },
                        ].map((item) => (
                            <div
                                key={item.step}
                                className="flex items-center gap-2.5 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-200/80 dark:border-gray-700 px-3 py-2"
                            >
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-900/50 text-xs font-bold text-sky-700 dark:text-sky-300">
                                    {item.step}
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate">{item.label}</p>
                                    <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{item.sub}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Jam Pengiriman */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6">
                <div className="flex items-center gap-3 mb-4">
                    <Clock size={20} className="text-gray-600 dark:text-gray-300 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="font-medium text-gray-900 dark:text-white">Jam Pengiriman Laporan</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Otomatis harian (WIB) • aktif setelah disimpan</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Pilihan jam pengiriman laporan">
                    {TIME_OPTIONS.map((time) => (
                        <button
                            type="button"
                            key={time}
                            aria-pressed={draft.dailyReportTime === time}
                            onClick={() => {
                                setDraft((prev) => ({ ...prev, dailyReportTime: time }));
                                if (feedback) setFeedback(null);
                            }}
                            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                                draft.dailyReportTime === time
                                    ? 'bg-sky-600 text-white'
                                    : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-sky-50 dark:hover:bg-sky-900/20'
                            }`}
                        >
                            {time} WIB
                        </button>
                    ))}
                </div>
            </div>

            {/* Save Configuration Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-5">
                <p className="text-sm text-gray-600 dark:text-gray-300">
                    {isDirty
                        ? 'Ada perubahan yang belum disimpan.'
                        : 'Konfigurasi tersimpan.'}
                </p>
                <button
                    type="button"
                    onClick={handleSaveConfig}
                    disabled={!isDirty || isSaving || !!chatIdError}
                    className="flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-600 dark:disabled:text-gray-400 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                    {isSaving ? (
                        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                    ) : (
                        <Save size={18} aria-hidden="true" />
                    )}
                    {isSaving ? 'Menyimpan...' : 'Simpan Konfigurasi'}
                </button>
            </div>

            {/* Test Button */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6">
                <p className="font-medium text-gray-900 dark:text-white mb-3">Uji Koneksi & Kirim Manual</p>
                {isDirty && (
                    <p className="mb-3 text-xs font-medium text-amber-800 dark:text-amber-300">
                        Simpan konfigurasi terlebih dahulu untuk mengaktifkan tombol uji.
                    </p>
                )}
                <div className="flex flex-wrap gap-3">
                    <button
                        type="button"
                        onClick={handleSendTest}
                        disabled={testSending || !isChatIdValid || isDirty}
                        className="flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-600 dark:disabled:text-gray-400 disabled:cursor-not-allowed text-white rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                        {testSending ? (
                            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                        ) : (
                            <Send size={18} aria-hidden="true" />
                        )}
                        {testSending ? 'Mengirim...' : 'Kirim Pesan Uji Coba'}
                    </button>
                    <button
                        type="button"
                        onClick={handleTriggerReport}
                        disabled={reportSending || !isChatIdValid || isDirty}
                        className="flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-600 dark:disabled:text-gray-400 disabled:cursor-not-allowed text-white rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                        {reportSending ? (
                            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                        ) : (
                            <Bell size={18} aria-hidden="true" />
                        )}
                        {reportSending ? 'Mengirim...' : 'Kirim Laporan Harian Sekarang'}
                    </button>
                </div>

                {/* Status indicators */}
                <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                        {isChatIdValid ? (
                            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : (
                            <XCircle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-gray-700 dark:text-gray-300">
                            {isChatIdValid
                                ? `Chat ID: ${trimmedChatId}`
                                : chatIdError
                                    ? 'Telegram Chat ID tidak valid'
                                    : 'Telegram Chat ID belum diisi'}
                        </span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                        {config.enabled ? (
                            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : (
                            <XCircle size={16} className="text-gray-500 dark:text-gray-400 shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-gray-700 dark:text-gray-300">
                            Laporan harian tersimpan: {config.enabled ? 'aktif' : 'nonaktif'}
                        </span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                        <Clock size={16} className="text-gray-600 dark:text-gray-300 shrink-0" aria-hidden="true" />
                        <span className="text-gray-700 dark:text-gray-300">
                            Dikirim setiap hari pukul {config.dailyReportTime} WIB
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
};
