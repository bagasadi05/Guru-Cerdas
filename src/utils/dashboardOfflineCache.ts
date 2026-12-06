/**
 * Device-local read-only snapshot cache for DashboardPage.
 *
 * Allows teachers to inspect their latest classes, schedule, tasks, and
 * attendance summaries when opening the app offline (or in Lie-Fi classrooms).
 * Snapshots are isolated per user + role, size-bounded to protect localStorage
 * quota, expire after 7 days, and are wiped on logout.
 */

import type { DashboardQueryData } from '../types';

export interface DashboardOfflineSnapshot {
    data: DashboardQueryData;
    savedAt: string;
}

const CACHE_PREFIX = 'guru_cerdas_dashboard_snapshot';
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHED_ACADEMIC_RECORDS = 600;
const MAX_CACHED_VIOLATIONS = 200;
const MAX_CACHED_ACHIEVEMENTS = 200;

const cacheKey = (userId: string, userRole: string) => `${CACHE_PREFIX}:${userId}:${userRole || 'default'}`;

const isQuotaExceededError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false;
    const err = error as { name?: string; code?: number };
    return (
        err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014
    );
};

const compactDashboardData = (data: DashboardQueryData): DashboardQueryData => ({
    ...data,
    academicRecords: data.academicRecords.slice(0, MAX_CACHED_ACADEMIC_RECORDS),
    violations: data.violations.slice(0, MAX_CACHED_VIOLATIONS),
    achievements: data.achievements.slice(0, MAX_CACHED_ACHIEVEMENTS),
});

export function readDashboardOfflineCache(
    userId: string | null | undefined,
    userRole: string | null | undefined,
): DashboardOfflineSnapshot | null {
    if (!userId) return null;
    const key = cacheKey(userId, userRole ?? '');
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<DashboardOfflineSnapshot>;
        if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.savedAt !== 'string') {
            localStorage.removeItem(key);
            return null;
        }
        const savedAtMs = Date.parse(parsed.savedAt);
        const age = Date.now() - savedAtMs;
        if (Number.isNaN(savedAtMs) || Number.isNaN(age) || age >= CACHE_MAX_AGE_MS) {
            localStorage.removeItem(key);
            return null;
        }
        return {
            data: parsed.data,
            savedAt: parsed.savedAt,
        };
    } catch {
        try {
            localStorage.removeItem(key);
        } catch {
            // Storage unavailable
        }
        return null;
    }
}

export function writeDashboardOfflineCache(
    userId: string | null | undefined,
    userRole: string | null | undefined,
    data: DashboardQueryData,
): void {
    if (!userId) return;
    const key = cacheKey(userId, userRole ?? '');
    let serialized: string;
    try {
        const snapshot: DashboardOfflineSnapshot = {
            data: compactDashboardData(data),
            savedAt: new Date().toISOString(),
        };
        serialized = JSON.stringify(snapshot);
    } catch {
        return;
    }

    try {
        localStorage.setItem(key, serialized);
    } catch (error) {
        if (isQuotaExceededError(error)) {
            clearAllDashboardOfflineCache();
            try {
                localStorage.setItem(key, serialized);
            } catch {
                // Still exceeds quota; fail safely without affecting live queries.
            }
        }
        // Ignore private browsing or storage restrictions; live queries remain unaffected.
    }
}

/**
 * Invalidates cached dashboard snapshots for a specific user (across all roles),
 * or all cached dashboard snapshots when `userId` is omitted.
 */
export function invalidateDashboardOfflineCache(userId?: string | null): void {
    if (!userId) {
        clearAllDashboardOfflineCache();
        return;
    }
    try {
        const prefix = `${CACHE_PREFIX}:${userId}:`;
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(prefix)) keys.push(key);
        }
        keys.forEach((key) => localStorage.removeItem(key));
    } catch {
        // Storage unavailable
    }
}

/** Removes all cached dashboard snapshots on this device. Called on logout. */
export function clearAllDashboardOfflineCache(): void {
    try {
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(`${CACHE_PREFIX}:`)) keys.push(key);
        }
        keys.forEach((key) => localStorage.removeItem(key));
    } catch {
        // Storage unavailable
    }
}
