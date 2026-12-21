import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from './useAuth';
import { supabase } from '../services/supabase';
import { sendTelegram } from '../services/telegramService';
import { useToast } from './useToast';

export interface TelegramConfig {
  chatId: string;
  enabled: boolean;
  dailyReportTime: string;
}

const STORAGE_KEY = 'guru_cerdas_telegram_config';
const DEFAULT_CONFIG: TelegramConfig = {
  chatId: '',
  enabled: false,
  dailyReportTime: '17:00',
};

/**
 * Fetch Telegram config from Supabase — global app_config (bukan per-user).
 * RPC get_telegram_config() di-gate ke admin / service_role / postgres;
 * hook ini hanya dipakai di halaman admin (TelegramNotificationTab).
 */
export async function fetchTelegramConfig(): Promise<TelegramConfig | null> {
  try {
    const { data, error } = await (supabase as any)
      .rpc('get_telegram_config');

    if (error || !data) return null;

    const raw = data as unknown as Partial<TelegramConfig>;
    if (!raw || typeof raw !== 'object') return null;

    return {
      chatId: raw.chatId || '',
      enabled: raw.enabled === true,
      dailyReportTime: raw.dailyReportTime || '17:00',
    };
  } catch {
    return null;
  }
}

export function useTelegramConfig() {
  const { user } = useAuth();
  const toast = useToast();

  const [config, setConfig] = useState<TelegramConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : DEFAULT_CONFIG;
    } catch {
      return DEFAULT_CONFIG;
    }
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ref untuk config terbaru agar callback stabil (tanpa dependency state)
  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  // Muat config dari server saat user tersedia; pertahankan cache bila gagal
  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchTelegramConfig().then(serverConfig => {
      if (!active) return;
      if (serverConfig === null) {
        setError('Gagal memuat konfigurasi Telegram dari server.');
        return;
      }
      setError(null);
      setConfig(prev => {
        const merged = { ...DEFAULT_CONFIG, ...prev, ...serverConfig };
        configRef.current = merged;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
        return merged;
      });
    });
    return () => {
      active = false;
    };
  }, [user]);

  const saveConfig = useCallback(async (nextConfig: TelegramConfig): Promise<{ success: boolean; error?: string }> => {
    setSaving(true);
    setError(null);
    const prevConfig = configRef.current;

    try {
      const { error: rpcError } = await supabase.rpc('set_app_config', {
        p_key: 'telegram_config',
        p_value: JSON.stringify(nextConfig),
      });
      if (rpcError) {
        const msg = rpcError.message || 'Gagal menyimpan konfigurasi Telegram ke server.';
        setError(msg);
        return { success: false, error: msg };
      }

      if (nextConfig.dailyReportTime && nextConfig.dailyReportTime !== prevConfig.dailyReportTime) {
        const { error: scheduleError } = await supabase.rpc('set_daily_report_schedule', {
          p_time: nextConfig.dailyReportTime,
        });
        if (scheduleError) {
          const msg = scheduleError.message || 'Konfigurasi tersimpan, tetapi gagal memperbarui jadwal laporan harian.';
          setError(msg);
          configRef.current = nextConfig;
          setConfig(nextConfig);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig));
          } catch {
            // ignore
          }
          return { success: false, error: msg };
        }
      }

      configRef.current = nextConfig;
      setConfig(nextConfig);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig));
      } catch {
        // ignore
      }
      return { success: true };
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Gagal menyimpan konfigurasi Telegram.';
      setError(msg);
      return { success: false, error: msg };
    } finally {
      setSaving(false);
    }
  }, []);

  const updateConfig = useCallback((partial: Partial<TelegramConfig>) => {
    const next = { ...configRef.current, ...partial };
    configRef.current = next;
    setConfig(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }

    setSaving(true);
    setError(null);
    void (async () => {
      try {
        const { error: rpcError } = await supabase.rpc('set_app_config', {
          p_key: 'telegram_config',
          p_value: JSON.stringify(next),
        });
        if (rpcError) {
          const msg = rpcError.message || 'Gagal menyinkronkan konfigurasi Telegram.';
          setError(msg);
          console.warn('Failed to sync telegram config to Supabase', rpcError);
        }

        if (partial.dailyReportTime) {
          const { error: scheduleError } = await supabase.rpc('set_daily_report_schedule', {
            p_time: partial.dailyReportTime,
          });
          if (scheduleError) {
            const msg = scheduleError.message || 'Gagal memperbarui jadwal laporan harian.';
            setError(msg);
            console.warn('Failed to update daily report schedule', scheduleError);
          }
        }
      } catch (err: unknown) {
        const msg = (err as Error)?.message || 'Gagal menyinkronkan konfigurasi Telegram.';
        setError(msg);
      } finally {
        setSaving(false);
      }
    })();
  }, []);

  const sendTest = useCallback(async (testMessage?: string): Promise<boolean> => {
    if (!config.chatId) {
      toast.warning('Telegram chat ID belum diisi.');
      return false;
    }

    const result = await sendTelegram({
      chatId: config.chatId,
      message: testMessage || '✅ *Guru Cerdas* - Uji coba notifikasi Telegram berhasil! Sistem terhubung.',
    });

    if (result.ok) {
      toast.success('Pesan uji coba terkirim! Cek Telegram Anda.');
    } else {
      toast.error(`Gagal mengirim: ${result.error || 'Tidak diketahui'}`);
    }

    return result.ok;
  }, [config.chatId, toast]);

  const triggerDailyReport = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('daily-report', {
        body: { force: true },
      });

      if (!invokeError && data?.success !== false) {
        toast.success(data?.message || 'Laporan harian berhasil dikirim ke Telegram!');
        return { ok: true, message: data?.message || 'Success' };
      } else {
        const errMsg = invokeError?.message || data?.error || data?.message || 'Gagal mengirim laporan harian';
        toast.error(`Gagal mengirim laporan: ${errMsg}`);
        return { ok: false, message: errMsg };
      }
    } catch (err: any) {
      const msg = err?.message || 'Gagal menghubungi server';
      toast.error(`Error: ${msg}`);
      return { ok: false, message: msg };
    }
  }, [toast]);

  return {
    config,
    saving,
    error,
    saveConfig,
    updateConfig,
    sendTest,
    triggerDailyReport,
    chatId: config.chatId,
    enabled: config.enabled && !!config.chatId,
  };
}
