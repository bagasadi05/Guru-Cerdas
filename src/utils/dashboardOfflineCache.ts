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
    try {
        const raw = localStorage.getItem(cacheKey(userId, userRole ?? ''));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<DashboardOfflineSnapshot>;
        if (!parsed || typeof parsed !== 'object' || !parsed.data || !parsed.savedAt) {
            return null;
        }
        const age = Date.now() - Date.parse(parsed.savedAt);
        if (!Number.isNaN(age) && age >= CACHE_MAX_AGE_MS) {
            localStorage.removeItem(cacheKey(userId, userRole ?? ''));
            return null;
        }
        return {
            data: parsed.data,
            savedAt: parsed.savedAt,
        };
    } catch {
        return null;
    }
}

export function writeDashboardOfflineCache(
    userId: string | null | undefined,
    userRole: string | null | undefined,
    data: DashboardQueryData,
): void {
    if (!userId) return;
    try {
        const snapshot: DashboardOfflineSnapshot = {
            data: compactDashboardData(data),
            savedAt: new Date().toISOString(),
        };
        localStorage.setItem(cacheKey(userId, userRole ?? ''), JSON.stringify(snapshot));
    } catch {
        // Ignore quota errors or private browsing restrictions; live queries remain unaffected.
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
