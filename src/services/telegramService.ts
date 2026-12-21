/**
 * Telegram Bot Service
 *
 * Sends Telegram messages via the serverless proxy at /api/telegram (Vercel)
 * or via Supabase Edge Function as fallback (local dev).
 * Bot token stays server-side — never exposed to client direct calls.
 */

import { logger } from './logger';
import { supabase } from './supabase';

const TELEGRAM_PROXY_URL = '/api/telegram';
const TELEGRAM_PROXY_TIMEOUT_MS = 10_000;

export interface TelegramSendParams {
  chatId: string;
  message: string;
}

export async function sendTelegram(params: TelegramSendParams): Promise<{ ok: boolean; error?: string }> {
  // 1. Coba lewat proxy /api/telegram (mode produksi Vercel).
  //    Semua respons non-2xx (403/404/429/500) atau error jaringan → fallback
  //    ke Edge Function supaya fitur tetap jalan di mana pun aplikasi di-hosting.
  let lastError = '';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TELEGRAM_PROXY_TIMEOUT_MS);
  try {
    const session = (await supabase.auth.getSession()).data.session;
    const token = session?.access_token;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const response = await fetch(TELEGRAM_PROXY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ chatId: params.chatId, message: params.message }),
      signal: controller.signal,
    });

    const body = await response.text().catch(() => '');
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(body) as Record<string, unknown>;
    } catch {
      // plain text error
    }
    const detail = String(parsed?.error || parsed?.description || parsed?.reason || parsed?.message || body || '');

    if (response.ok) {
      // Telegram mengembalikan ok:false saat pesan ditolak bot → anggap gagal
      if (parsed && parsed.ok === false) {
        lastError = detail || 'Pesan ditolak oleh Telegram';
        logger.warn('Telegram send rejected by bot', 'TelegramService', {
          status: response.status,
          detail: lastError,
        });
        return { ok: false, error: lastError };
      }
      return { ok: true };
    } else {
      lastError = detail || `HTTP ${response.status}`;
      // Never bypass auth or rate-limit responses via fallback endpoint
      if (response.status === 401 || response.status === 403 || response.status === 429) {
        logger.warn('Telegram proxy rejected request without fallback', 'TelegramService', {
          status: response.status,
          detail: lastError,
        });
        return { ok: false, error: lastError };
      }
      // Only fall back on 404 (endpoint missing, e.g., local dev) or 5xx upstream errors
      if (response.status !== 404 && response.status < 500) {
        logger.warn('Telegram proxy client error without fallback', 'TelegramService', {
          status: response.status,
          detail: lastError,
        });
        return { ok: false, error: lastError };
      }
      logger.warn('Telegram proxy failed, falling back to Edge Function', 'TelegramService', {
        status: response.status,
        detail: lastError,
      });
    }
  } catch (err: any) {
    lastError = err?.name === 'AbortError' ? 'Timeout menghubungi proxy Telegram' : (err?.message || 'Network error');
    // Network / dev / timeout error, lanjut ke Edge Function fallback
  } finally {
    clearTimeout(timeoutId);
  }

  // 2. Fallback via Supabase Edge Function (aman, tidak kena CSP)
  try {
    const { data, error } = await supabase.functions.invoke('telegram-proxy', {
      body: { action: 'send', chatId: params.chatId, message: params.message },
    });

    const validData = data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;

    if (!error && validData && validData.ok !== false) {
      return { ok: true };
    }

    const errMsg =
      error?.message ||
      (validData?.description as string) ||
      (validData?.error as string) ||
      (validData?.reason as string) ||
      lastError ||
      'Gagal mengirim via edge function';
    logger.warn('Telegram edge function fallback failed', 'TelegramService', { error: errMsg });
    return { ok: false, error: errMsg };
  } catch (err: any) {
    const msg = err?.message || 'Gagal menghubungi server';
    logger.warn('Telegram edge function fallback failed', 'TelegramService', { error: msg });
    return { ok: false, error: msg };
  }
}
