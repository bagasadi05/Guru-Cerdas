import type { CbtSanitizedQuestion, CbtStartExamResponse } from '@/types/cbt';

export const DEVICE_FP_KEY = 'guru_cerdas_cbt_device_fp';
export const QUEUE_KEY_PREFIX = 'guru_cerdas_cbt_queue_';
export const CHEAT_QUEUE_PREFIX = 'guru_cerdas_cbt_cheats_';
export const ACTIVE_SESSION_KEY = 'guru_cerdas_cbt_active_session';
export const ESSAY_MAX_LENGTH = 15000;

let inMemoryDeviceFp: string | null = null;

export interface PersistedCbtSession {
  session: CbtStartExamResponse;
  deadlineMs: number;
  currentIdx: number;
  answers: Record<string, { answer: unknown; is_doubt: boolean }>;
  cheatCount: number;
}

export function safeReadStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeWriteStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

export function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function safeReadSessionStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeWriteSessionStorage(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

export function safeRemoveSessionStorage(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function getOrCreateDeviceFingerprint(): string {
  const fromLocal = safeReadStorage(DEVICE_FP_KEY);
  if (fromLocal) {
    inMemoryDeviceFp = fromLocal;
    safeWriteSessionStorage(DEVICE_FP_KEY, fromLocal);
    return fromLocal;
  }
  const fromSession = safeReadSessionStorage(DEVICE_FP_KEY);
  if (fromSession) {
    inMemoryDeviceFp = fromSession;
    safeWriteStorage(DEVICE_FP_KEY, fromSession);
    return fromSession;
  }
  if (inMemoryDeviceFp) return inMemoryDeviceFp;

  const created = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  inMemoryDeviceFp = created;
  safeWriteStorage(DEVICE_FP_KEY, created);
  safeWriteSessionStorage(DEVICE_FP_KEY, created);
  return created;
}

export function getOrientationAngle(): number | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.screen?.orientation &&
      typeof window.screen.orientation.angle === 'number'
    ) {
      return window.screen.orientation.angle;
    }
  } catch {
    // Ignore unsupported orientation API
  }
  return null;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

export function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isAnswerFilled(ans: unknown, question?: CbtSanitizedQuestion): boolean {
  if (ans === undefined || ans === null) return false;
  if (question?.question_type === 'ESSAY') {
    return typeof ans === 'string' && ans.trim().length > 0;
  }
  if (typeof ans === 'string') {
    return ans.trim().length > 0;
  }
  if (Array.isArray(ans)) return ans.length > 0;
  if (typeof ans === 'object') {
    const ansMap = ans as Record<string, unknown>;
    if (
      (question?.question_type === 'BENAR_SALAH' || question?.question_type === 'MENJODOHKAN') &&
      question.options.length > 0
    ) {
      return question.options.every((opt) => {
        const val = ansMap[opt.option_label];
        return val !== undefined && val !== null && String(val).trim() !== '';
      });
    }
    const vals = Object.values(ansMap);
    return vals.length > 0 && vals.every((v) => v !== undefined && v !== null && String(v).trim() !== '');
  }
  return true;
}

export function isAnswerPartial(ans: unknown, question?: CbtSanitizedQuestion): boolean {
  if (!question || (question.question_type !== 'BENAR_SALAH' && question.question_type !== 'MENJODOHKAN')) {
    return false;
  }
  if (isAnswerFilled(ans, question)) return false;
  if (!ans || typeof ans !== 'object' || Array.isArray(ans)) return false;
  return Object.values(ans as Record<string, unknown>).some(
    (v) => v !== undefined && v !== null && String(v).trim() !== ''
  );
}
