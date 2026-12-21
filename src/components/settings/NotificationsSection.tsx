import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useOfflineStatus } from '../../hooks/useOfflineStatus';
import { CardContent, CardHeader, CardTitle, CardDescription } from '../ui/Card';
import { Switch } from '../ui/Switch';
import { AlertCircleIcon, BellIcon, CheckCircleIcon, ClockIcon, CheckSquareIcon, CalendarIcon, RefreshCwIcon } from '../Icons';
import { PlayCircle, Upload, Volume, Volume2, SendIcon } from 'lucide-react';
import { getPreferences, getUnreadCount, savePreferences, NotificationPreferences } from '../../services/NotificationService';
import { saveAccountNotificationPreferences, syncNotificationPreferences } from '../../services/notificationPreferenceSync';
import { reminderSettings } from '../../locales/reminderSettings';
import { useI18n } from '../../utils/i18n';
import { pushNotificationService, type PushStatusResult } from '../../services/PushNotificationService';
import { logger } from '../../services/logger';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import {
    SOUND_OPTIONS,
    getScheduleSound,
    setScheduleSound,
    getCustomSoundUrl,
    setCustomSound,
    clearCustomSound,
    previewSound,
    getSoundVolume,
    setSoundVolume,
    SoundType
} from '../../services/notificationSoundSettings';
import { SettingsCard } from './SettingsCard';

const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

const NotificationsSection: React.FC = () => {
    const { user } = useAuth();
    const toast = useToast();
    const { language } = useI18n();
    const copy = reminderSettings[language];
    const isOnline = useOfflineStatus();
    const [isLoading, setIsLoading] = useState(false);
    const [taskPrefs, setTaskPrefs] = useState<NotificationPreferences>(() => getPreferences(user?.id));
    const [pushStatus, setPushStatus] = useState<PushStatusResult | null>(null);
    const [isTesting, setIsTesting] = useState(false);
    const [isSavingPreferences, setIsSavingPreferences] = useState(false);
    const [preferencesReady, setPreferencesReady] = useState(false);
    const [preferencesError, setPreferencesError] = useState<string | null>(null);
    const preferenceUserRef = useRef(user?.id);
    preferenceUserRef.current = user?.id;
    const isMountedRef = useRef(true);
    const previewTimeoutRef = useRef<number | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (previewTimeoutRef.current !== null) {
                window.clearTimeout(previewTimeoutRef.current);
                previewTimeoutRef.current = null;
            }
        };
    }, []);

    const loadAccountPreferences = useCallback(async () => {
        const currentUserId = preferenceUserRef.current;
        if (!currentUserId) return;
        setPreferencesError(null);
        try {
            const prefs = await syncNotificationPreferences(currentUserId);
            if (isMountedRef.current && preferenceUserRef.current === currentUserId) {
                setTaskPrefs(prefs);
                setPreferencesReady(true);
                setPreferencesError(null);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Gagal memuat preferensi notifikasi.';
            logger.warn('Failed to load account notification preferences', 'NotificationsSection', error);
            if (isMountedRef.current && preferenceUserRef.current === currentUserId) {
                setPreferencesError(message);
            }
        }
    }, []);

    useEffect(() => {
        setPreferencesReady(false);
        setPreferencesError(null);
        setIsSavingPreferences(false);
        if (!user?.id) return;
        const updateCache = () => {
            if (isMountedRef.current) setTaskPrefs(getPreferences(user.id));
        };
        void loadAccountPreferences();
        const handleWindowSync = () => { void loadAccountPreferences(); };
        window.addEventListener('focus', handleWindowSync);
        window.addEventListener('online', handleWindowSync);
        window.addEventListener('portal-guru-preferences-updated', updateCache);
        return () => {
            window.removeEventListener('focus', handleWindowSync);
            window.removeEventListener('online', handleWindowSync);
            window.removeEventListener('portal-guru-preferences-updated', updateCache);
        };
    }, [user?.id, loadAccountPreferences]);

    // Sound picker state
    const [selectedSound, setSelectedSound] = useState<SoundType>('default');
    const [volume, setVolume] = useState(0.7);
    const [hasCustomSound, setHasCustomSound] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const refreshNotificationStatus = useCallback(async () => {
        try {
            const status = await pushNotificationService.getStatus(user?.id ?? null);
            if (isMountedRef.current) setPushStatus(status);
        } catch (err) {
            logger.warn('Failed to refresh push status', 'NotificationsSection', err);
        }
    }, [user?.id]);

    useEffect(() => {
        let isMounted = true;

        const loadSoundPreferences = async () => {
            try {
                const [sound, savedVolume, customSoundUrl] = await Promise.all([
                    getScheduleSound(),
                    getSoundVolume(),
                    getCustomSoundUrl(),
                ]);

                if (!isMounted) return;
                setSelectedSound(sound);
                setVolume(savedVolume);
                setHasCustomSound(Boolean(customSoundUrl));
            } catch (error) {
                console.error('Failed to load notification sound preferences:', error);
            }
        };

        void loadSoundPreferences();
        void refreshNotificationStatus();

        return () => {
            isMounted = false;
        };
    }, [refreshNotificationStatus]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void refreshNotificationStatus();
        }, 0);
        window.addEventListener('portal-guru-notifications-updated', refreshNotificationStatus);
        window.addEventListener('focus', refreshNotificationStatus);
        window.addEventListener('push-status-changed', refreshNotificationStatus);

        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('portal-guru-notifications-updated', refreshNotificationStatus);
            window.removeEventListener('focus', refreshNotificationStatus);
            window.removeEventListener('push-status-changed', refreshNotificationStatus);
        };
    }, [refreshNotificationStatus]);

    const handleToggle = async (checked: boolean) => {
        if (!user) {
            toast.error('Silakan login terlebih dahulu.');
            return;
        }
        if (!isOnline) {
            toast.error('Tidak ada koneksi internet. Sambungkan jaringan untuk mengubah notifikasi push.');
            return;
        }
        setIsLoading(true);
        try {
            if (checked) {
                const status = await pushNotificationService.enable(user.id);
                setPushStatus(status);
                if (status.permission === 'granted' && status.subscribed) {
                    toast.success('Notifikasi push diaktifkan!');
                } else if (status.permission === 'denied') {
                    toast.error('Izin notifikasi diblokir. Buka Settings browser untuk mengizinkan.');
                } else {
                    toast.warning('Notifikasi belum sepenuhnya aktif. Coba lagi.');
                }
            } else {
                const status = await pushNotificationService.disable(user.id);
                setPushStatus(status);
                toast.info('Notifikasi push dinonaktifkan.');
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Terjadi kesalahan.';
            toast.error(message);
            logger.error('Push toggle failed', err as Error, undefined, 'NotificationsSection');
        } finally {
            setIsLoading(false);
        }
    };

    const handleTestPush = async () => {
        if (!user) {
            toast.error('Login dulu untuk tes push.');
            return;
        }
        if (!pushStatus?.subscribed) {
            toast.warning('Aktifkan notifikasi dulu.');
            return;
        }
        setIsTesting(true);
        try {
            // Show a local notification via the SW to confirm the chain works.
            const reg = await navigator.serviceWorker.ready;
            await reg.showNotification('Tes Notifikasi - MI Al Irsyad', {
                body: 'Kalau kamu melihat ini, notifikasi push berfungsi di device ini. Pesan sebenarnya akan dikirim dari server.',
                icon: '/icons/icon-192x192.png',
                badge: '/icons/badge-72x72.png',
                tag: 'test-push',
                requireInteraction: false,
            });
            toast.success('Notifikasi tes ditampilkan.');
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Gagal menampilkan tes.';
            toast.error(message);
        } finally {
            setIsTesting(false);
        }
    };

    const handleTaskPrefChange = async (key: keyof NotificationPreferences, value: NotificationPreferences[keyof NotificationPreferences]) => {
        if (!user) return;
        if (key !== 'taskReminders' && key !== 'taskReminderDays') {
            const newPrefs = { ...taskPrefs, [key]: value };
            savePreferences(newPrefs, user.id);
            setTaskPrefs(newPrefs);
            toast.success(copy.saved);
            return;
        }
        if (!isOnline || isSavingPreferences || !preferencesReady) return;
        setIsSavingPreferences(true);
        try {
            const prefs = await saveAccountNotificationPreferences(user.id, { [key]: value });
            if (preferenceUserRef.current === user.id) {
                setTaskPrefs(prefs);
                toast.success(copy.saved);
            }
        } catch (error) {
            if (preferenceUserRef.current === user.id) toast.error(copy.failed);
            logger.warn('Failed to save account notification preferences', 'NotificationsSection', error);
        } finally {
            if (preferenceUserRef.current === user.id) setIsSavingPreferences(false);
        }
    };

    const handleSoundSelect = async (soundId: SoundType) => {
        const previousSound = selectedSound;
        setSelectedSound(soundId);
        try {
            await setScheduleSound(soundId);
            toast.success(`Nada notifikasi diubah ke "${SOUND_OPTIONS.find(s => s.id === soundId)?.name}"`);
        } catch (error) {
            setSelectedSound(previousSound);
            toast.error(error instanceof Error ? error.message : 'Gagal menyimpan pilihan nada notifikasi.');
        }
    };

    const handlePreviewSound = (soundId: SoundType) => {
        previewSound(soundId);
    };

    const handleVolumeChange = async (newVolume: number) => {
        const previousVolume = volume;
        setVolume(newVolume);
        try {
            await setSoundVolume(newVolume);
        } catch (error) {
            setVolume(previousVolume);
            toast.error(error instanceof Error ? error.message : 'Gagal menyimpan volume notifikasi.');
        }
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        try {
            await setCustomSound(file);
            await setScheduleSound('custom');
            setHasCustomSound(true);
            setSelectedSound('custom');
            toast.success("Nada custom berhasil diupload!");
            if (previewTimeoutRef.current !== null) {
                window.clearTimeout(previewTimeoutRef.current);
            }
            previewTimeoutRef.current = window.setTimeout(() => {
                previewTimeoutRef.current = null;
                previewSound('custom');
            }, 500);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Gagal upload file");
        }

        // Reset input
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleClearCustomSound = async () => {
        try {
            await clearCustomSound();
            setHasCustomSound(false);
            if (selectedSound === 'custom') {
                await setScheduleSound('default');
                setSelectedSound('default');
            }
            toast.info("Nada custom dihapus");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Gagal menghapus nada custom.');
        }
    };

    const permission = pushStatus?.permission ?? 'default';
    const subscribed = !!pushStatus?.subscribed;
    const serverRegistered = !!pushStatus?.serverRegistered;
    const enabled = !!pushStatus?.enabled;
    const unsupported = pushStatus !== null && !pushStatus.supported;
    const unreadCount = getUnreadCount(user?.id);

    const statusCards = [
        {
            label: 'Izin Browser',
            value: permission === 'granted'
                ? 'Diizinkan'
                : permission === 'default'
                    ? 'Belum diminta'
                    : permission === 'denied'
                        ? 'Diblokir'
                        : 'Tidak didukung',
            healthy: permission === 'granted',
        },
        {
            label: 'Push Subscription',
            value: unsupported
                ? 'Tidak didukung'
                : pushStatus?.error
                    ? 'Gagal memeriksa server'
                    : subscribed
                        ? serverRegistered
                            ? 'Aktif & terdaftar'
                            : 'Aktif (belum disinkronkan)'
                        : 'Belum subscribe',
            healthy: !pushStatus?.error && subscribed && serverRegistered,
        },
        {
            label: 'Status User',
            value: enabled ? 'Aktif' : 'Nonaktif',
            healthy: enabled,
        },
        {
            label: 'Belum Dibaca',
            value: `${unreadCount}`,
            healthy: unreadCount === 0,
        },
    ];

    return (
        <div className="space-y-6">
            <SettingsCard className="overflow-hidden">
                <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-cyan-700 dark:from-sky-400 dark:to-emerald-400">
                                Status Sistem Notifikasi
                            </CardTitle>
                            <CardDescription className="text-base">
                                Pantau izin browser, subscription push, dan jumlah notifikasi yang belum dibaca.
                            </CardDescription>
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="min-h-[44px]"
                                onClick={() => void handleTestPush()}
                                disabled={isTesting || !subscribed}
                            >
                                <SendIcon className="w-4 h-4 mr-2" />
                                Tes Push
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                className="min-h-[44px]"
                                onClick={() => void refreshNotificationStatus()}
                            >
                                <RefreshCwIcon className="w-4 h-4 mr-2" />
                                Periksa
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="pt-6 sm:pt-8 space-y-4">
                    <div className="grid gap-3 md:grid-cols-4">
                        {statusCards.map((item) => (
                            <div
                                key={item.label}
                                className={`rounded-2xl border p-4 ${item.healthy
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100'
                                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100'
                                    }`}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-xs font-bold uppercase tracking-[0.16em] opacity-75">{item.label}</p>
                                    {item.healthy ? <CheckCircleIcon className="h-4 w-4" /> : <AlertCircleIcon className="h-4 w-4" />}
                                </div>
                                <p className="mt-3 text-lg font-bold">{item.value}</p>
                            </div>
                        ))}
                    </div>
                    {pushStatus?.error && (
                        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-100">
                            Gagal memverifikasi status subscription di server: {pushStatus.error}
                        </div>
                    )}
                    {unsupported && (
                        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-100">
                            Browser ini tidak mendukung Web Push API. Notifikasi in-app tetap berfungsi.
                        </div>
                    )}
                    {isIOS && !pushStatus?.iOSPWA && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
                            <strong>Pengguna iPhone/iPad:</strong> untuk menerima notifikasi push, install aplikasi ini ke Home Screen (Share → Add to Home Screen), kemudian buka dari ikon Home Screen.
                        </div>
                    )}
                    {!isOnline && (
                        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-800 dark:border-sky-900/40 dark:bg-sky-950/30 dark:text-sky-100">
                            Anda sedang offline. Perubahan notifikasi push dan pengingat tugas memerlukan koneksi internet dan tidak dikirim otomatis saat kembali online.
                        </div>
                    )}
                </CardContent>
            </SettingsCard>

            {/* Schedule Notifications */}
            <SettingsCard className="overflow-hidden">
                <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                    <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-emerald-800 dark:from-green-400 dark:to-emerald-400">Preferensi Notifikasi</CardTitle>
                    <CardDescription className="text-base">Kelola bagaimana Anda menerima pemberitahuan penting.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6 sm:pt-8 space-y-3 sm:space-y-4">
                    {preferencesError && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-100">
                            <div>
                                <p className="font-semibold">Gagal menyinkronkan preferensi notifikasi.</p>
                                <p className="text-xs opacity-90">{preferencesError}</p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                className="min-h-[44px] border-rose-300 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:text-rose-100 dark:hover:bg-rose-900/40"
                                onClick={() => void loadAccountPreferences()}
                            >
                                <RefreshCwIcon className="w-4 h-4 mr-2" />
                                Coba Lagi
                            </Button>
                        </div>
                    )}

                    {/* Push Master Switch */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-slate-50 dark:bg-slate-800/50 rounded-xl sm:rounded-2xl border border-slate-100 dark:border-slate-700 hover:border-green-200 dark:hover:border-green-800 transition-colors">
                        <div className="flex items-center gap-3 sm:gap-4">
                            <div className="p-2 sm:p-3 rounded-xl bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 flex-shrink-0">
                                <CalendarIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                            </div>
                            <div className="min-w-0">
                                <label htmlFor="push-master-switch" className="font-bold text-sm sm:text-lg text-slate-900 dark:text-white cursor-pointer">Notifikasi Push</label>
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                                    Terima pengingat jadwal &amp; tugas langsung di HP, bahkan saat aplikasi ditutup.
                                </p>
                            </div>
                        </div>
                        <Switch
                            id="push-master-switch"
                            aria-label="Notifikasi Push"
                            checked={enabled}
                            onChange={(e) => void handleToggle(e.target.checked)}
                            disabled={isLoading || !isOnline || unsupported}
                            className="data-[state=checked]:bg-green-600 flex-shrink-0 min-h-[44px] [&>div]:after:top-1/2 [&>div]:after:-translate-y-1/2"
                        />
                    </div>

                    {/* Task Reminders */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-slate-50 dark:bg-slate-800/50 rounded-xl sm:rounded-2xl border border-slate-100 dark:border-slate-700 hover:border-amber-200 dark:hover:border-amber-800 transition-colors">
                        <div className="flex items-center gap-3 sm:gap-4">
                            <div className="p-2 sm:p-3 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 flex-shrink-0">
                                <CheckSquareIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                            </div>
                            <div className="min-w-0">
                                <label htmlFor="task-reminders-switch" className="font-bold text-sm sm:text-lg text-slate-900 dark:text-white cursor-pointer">{copy.taskLabel}</label>
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">{copy.description}</p>
                                {!isOnline && <p className="text-xs text-slate-600 dark:text-slate-400">{copy.unavailable}</p>}
                            </div>
                        </div>
                        <Switch
                            id="task-reminders-switch"
                            checked={taskPrefs.taskReminders}
                            aria-label={copy.taskLabel}
                            onChange={(e) => void handleTaskPrefChange('taskReminders', e.target.checked)}
                            disabled={!isOnline || isSavingPreferences || !preferencesReady}
                            className="data-[state=checked]:bg-amber-600 flex-shrink-0 min-h-[44px] [&>div]:after:top-1/2 [&>div]:after:-translate-y-1/2"
                        />
                    </div>

                    {/* Task Reminder Timing */}
                    {taskPrefs.taskReminders && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-slate-50 dark:bg-slate-800/50 rounded-xl sm:rounded-2xl border border-slate-100 dark:border-slate-700 sm:ml-8 ml-4">
                            <div className="flex items-center gap-3 sm:gap-4">
                                <div className="p-2 sm:p-3 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 flex-shrink-0">
                                    <ClockIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                                </div>
                                <div className="min-w-0">
                                    <label htmlFor="task-reminder-days-select" className="font-medium text-sm sm:text-base text-slate-900 dark:text-white cursor-pointer">{copy.leadLabel}</label>
                                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">{copy.leadDescription}</p>
                                </div>
                            </div>
                            <Select
                                id="task-reminder-days-select"
                                value={taskPrefs.taskReminderDays.toString()}
                                aria-label={copy.leadLabel}
                                onChange={(e) => void handleTaskPrefChange('taskReminderDays', parseInt(e.target.value, 10))}
                                disabled={!isOnline || isSavingPreferences || !preferencesReady}
                                className="w-full sm:w-32 flex-shrink-0 min-h-[44px]"
                            >
                                <option value="0">{copy.today}</option>
                                <option value="1">{copy.oneDay}</option>
                                <option value="2">{copy.twoDays}</option>
                                <option value="3">{copy.threeDays}</option>
                            </Select>
                        </div>
                    )}

                    {/* Attendance Reminders */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-slate-50 dark:bg-slate-800/50 rounded-xl sm:rounded-2xl border border-slate-100 dark:border-slate-700 hover:border-green-200 dark:hover:border-green-800 transition-colors">
                        <div className="flex items-center gap-3 sm:gap-4">
                            <div className="p-2 sm:p-3 rounded-xl bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 flex-shrink-0">
                                <BellIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                            </div>
                            <div className="min-w-0">
                                <label htmlFor="attendance-reminders-switch" className="font-bold text-sm sm:text-lg text-slate-900 dark:text-white cursor-pointer">Pengingat Absensi</label>
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">Ingatkan mengisi absensi harian.</p>
                            </div>
                        </div>
                        <Switch
                            id="attendance-reminders-switch"
                            aria-label="Pengingat Absensi"
                            checked={taskPrefs.attendanceReminders}
                            onChange={(e) => void handleTaskPrefChange('attendanceReminders', e.target.checked)}
                            className="data-[state=checked]:bg-green-600 flex-shrink-0 min-h-[44px] [&>div]:after:top-1/2 [&>div]:after:-translate-y-1/2"
                        />
                    </div>
                </CardContent>
            </SettingsCard>

            {/* Notification Sound Picker */}
            <SettingsCard className="overflow-hidden">
                <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-6">
                    <CardTitle className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-emerald-800 dark:from-green-400 dark:to-emerald-400">
                        Nada Notifikasi
                    </CardTitle>
                    <CardDescription className="text-base">
                        Pilih nada yang akan diputar saat menerima notifikasi jadwal.
                    </CardDescription>
                </CardHeader>
                <CardContent className="pt-6 sm:pt-8 space-y-6">
                    {/* Volume Control */}
                    <div className="flex items-center gap-4 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700">
                        <div className="p-2 rounded-xl bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400">
                            {volume > 0.5 ? <Volume2 className="w-5 h-5" /> : <Volume className="w-5 h-5" />}
                        </div>
                        <div className="flex-1">
                            <label htmlFor="notification-volume-slider" className="font-medium text-sm text-slate-900 dark:text-white mb-2 block">Volume Notifikasi</label>
                            <input
                                id="notification-volume-slider"
                                type="range"
                                min="0"
                                max="1"
                                step="0.1"
                                value={volume}
                                aria-label="Volume Notifikasi"
                                onChange={(e) => void handleVolumeChange(parseFloat(e.target.value))}
                                className="w-full h-3 min-h-[44px] bg-transparent cursor-pointer accent-green-600"
                            />
                        </div>
                        <span className="text-sm font-bold text-slate-600 dark:text-slate-400 w-12 text-right">
                            {Math.round(volume * 100)}%
                        </span>
                    </div>

                    {/* Sound Options Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {SOUND_OPTIONS.map((sound) => {
                            const isSelected = selectedSound === sound.id;
                            const isCustomDisabled = sound.id === 'custom' && !hasCustomSound;

                            return (
                                <div
                                    key={sound.id}
                                    className={`
                                        relative rounded-xl border-2 transition-all duration-200
                                        ${isSelected
                                            ? 'border-green-500 bg-green-50 dark:bg-green-900/20 shadow-lg shadow-green-500/20'
                                            : 'border-slate-200 dark:border-slate-700 hover:border-green-300 dark:hover:border-green-700 bg-white dark:bg-slate-800'
                                        }
                                        ${isCustomDisabled ? 'opacity-60' : ''}
                                    `}
                                >
                                    <button
                                        type="button"
                                        aria-pressed={isSelected}
                                        disabled={isCustomDisabled}
                                        onClick={() => void handleSoundSelect(sound.id)}
                                        className="w-full h-full min-h-[120px] p-4 pb-12 text-center rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/60 disabled:cursor-not-allowed"
                                    >
                                        {/* Selection indicator */}
                                        {isSelected && (
                                            <div className="absolute top-2 right-2 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center" aria-hidden="true">
                                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                </svg>
                                            </div>
                                        )}

                                        <span className="text-2xl block mb-2" aria-hidden="true">{sound.icon}</span>
                                        <span className="block font-bold text-sm text-slate-900 dark:text-white">{sound.name}</span>
                                        <span className="block text-xs text-slate-600 dark:text-slate-400 mt-1">{sound.description}</span>
                                    </button>

                                    {/* Preview button for built-in sounds */}
                                    {sound.id !== 'none' && sound.id !== 'custom' && (
                                        <button
                                            type="button"
                                            onClick={() => handlePreviewSound(sound.id)}
                                            className="absolute bottom-1.5 right-1.5 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-green-100 dark:hover:bg-green-900/30 hover:text-green-600 dark:hover:text-green-400 transition-colors"
                                            title="Preview suara"
                                            aria-label={`Preview suara ${sound.name}`}
                                        >
                                            <PlayCircle className="w-4 h-4" />
                                        </button>
                                    )}

                                    {/* Custom sound upload button */}
                                    {sound.id === 'custom' && (
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="absolute bottom-1.5 right-1.5 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-green-100 dark:hover:bg-green-900/30 hover:text-green-600 dark:hover:text-green-400 transition-colors"
                                            title="Upload audio"
                                            aria-label="Upload file audio nada custom"
                                        >
                                            <Upload className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Custom sound management */}
                    {hasCustomSound && (
                        <div className="flex items-center justify-between p-4 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-800">
                            <div className="flex items-center gap-3">
                                <span className="text-2xl" aria-hidden="true">🎵</span>
                                <div>
                                    <p className="font-medium text-sm text-slate-900 dark:text-white">Custom Sound Aktif</p>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">File audio tersimpan di browser</p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handlePreviewSound('custom')}
                                    className="text-green-700 dark:text-green-400 min-h-[44px]"
                                >
                                    <PlayCircle className="w-4 h-4 mr-1" />
                                    Test
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void handleClearCustomSound()}
                                    className="text-red-600 dark:text-red-400 min-h-[44px]"
                                >
                                    Hapus
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Hidden file input */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/*"
                        aria-label="Upload file audio nada notifikasi custom"
                        onChange={(e) => void handleFileUpload(e)}
                        className="hidden"
                    />

                    {/* Info note */}
                    <p className="text-xs text-slate-600 dark:text-slate-400 text-center">
                        Tip: Upload file audio MP3, WAV, atau OGG (maks. 1MB) untuk nada custom
                    </p>
                </CardContent>
            </SettingsCard>
        </div>
    );
};

export default NotificationsSection;
