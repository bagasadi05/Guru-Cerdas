import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { DashboardQueryData } from '../../src/types';

const mockAddToQueue = vi.fn().mockResolvedValue(undefined);
const mockFrom = vi.fn();
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react-router-dom')>();
    return {
        ...actual,
        useNavigate: () => mockNavigate,
    };
});

vi.mock('../../src/services/offline/functionalQueue', () => ({
    addToQueue: (...args: unknown[]) => mockAddToQueue(...args),
}));

vi.mock('../../src/services/supabase', () => ({
    supabase: {
        from: (...args: unknown[]) => mockFrom(...args),
    },
    clearStaleAuthTokens: vi.fn(),
}));

import {
    clearAllDashboardOfflineCache,
    readDashboardOfflineCache,
    writeDashboardOfflineCache,
} from '../../src/utils/dashboardOfflineCache';
import { SetupProgressCard } from '../../src/components/dashboard/SetupProgressCard';
import { TodayActionPanel } from '../../src/components/dashboard/TodayActionPanel';
import { completeTaskWithOfflineFallback } from '../../src/services/taskService';
import { I18nProvider } from '../../src/utils/i18n';

const makeDashboardData = (overrides: Partial<DashboardQueryData> = {}): DashboardQueryData => ({
    students: [{ id: 's-1', name: 'Budi', class_id: 'c-1', avatar_url: '' }],
    classes: [{ id: 'c-1', name: '4A' }],
    tasks: [],
    schedule: [],
    recentTasks: [],
    dailyAttendanceSummary: { present: 0, total: 1 },
    weeklyAttendance: [],
    todayAttendanceRecords: [],
    academicRecords: [],
    violations: [],
    achievements: [],
    unreadParentMessages: [],
    hasAnySchedule: false,
    ...overrides,
});

describe('dashboardOfflineCache', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        localStorage.clear();
    });

    it('isolates snapshots per user/role, caps large arrays, and clears on logout', () => {
        const hugeRecords = Array.from({ length: 750 }, (_, idx) => ({
            student_id: 's-1',
            subject: 'IPAS',
            score: 80 + (idx % 20),
            assessment_name: `PH ${idx}`,
            created_at: '2026-12-05T08:00:00Z',
        }));

        writeDashboardOfflineCache('teacher-1', 'teacher', makeDashboardData({ academicRecords: hugeRecords }));
        writeDashboardOfflineCache('teacher-2', 'admin', makeDashboardData({ classes: [{ id: 'c-2', name: '5B' }] }));

        const snap1 = readDashboardOfflineCache('teacher-1', 'teacher');
        expect(snap1).not.toBeNull();
        expect(snap1?.data.academicRecords).toHaveLength(600);
        expect(readDashboardOfflineCache('teacher-1', 'admin')).toBeNull();
        expect(readDashboardOfflineCache('teacher-2', 'admin')?.data.classes[0].name).toBe('5B');

        clearAllDashboardOfflineCache();
        expect(readDashboardOfflineCache('teacher-1', 'teacher')).toBeNull();
        expect(readDashboardOfflineCache('teacher-2', 'admin')).toBeNull();
    });

    it('prunes expired snapshots older than 7 days', () => {
        const key = 'guru_cerdas_dashboard_snapshot:teacher-1:teacher';
        const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
        localStorage.setItem(key, JSON.stringify({ data: makeDashboardData(), savedAt: eightDaysAgo }));

        expect(readDashboardOfflineCache('teacher-1', 'teacher')).toBeNull();
        expect(localStorage.getItem(key)).toBeNull();
    });
});

describe('SetupProgressCard', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
    });

    it('shows partial setup progress and respects hasAnySchedule on non-teaching days', () => {
        render(
            <MemoryRouter>
                <SetupProgressCard
                    userId="teacher-1"
                    data={makeDashboardData({
                        schedule: [],
                        hasAnySchedule: true,
                    })}
                />
            </MemoryRouter>,
        );

        expect(screen.getByText(/Lengkapi Persiapan Awal \(3\/5\)/)).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60');

        fireEvent.click(screen.getByRole('button', { name: /Input nilai pertama/ }));
        expect(mockNavigate).toHaveBeenCalledWith('/input-massal');
    });

    it('auto-hides once all 5 onboarding steps are complete', () => {
        const { container } = render(
            <MemoryRouter>
                <SetupProgressCard
                    userId="teacher-1"
                    data={makeDashboardData({
                        hasAnySchedule: true,
                        dailyAttendanceSummary: { present: 1, total: 1 },
                        academicRecords: [
                            { student_id: 's-1', subject: 'IPAS', score: 90, assessment_name: 'PH 1', created_at: '2026-12-05T08:00:00Z' },
                        ],
                    })}
                />
            </MemoryRouter>,
        );

        expect(container.firstChild).toBeNull();
    });

    it('hides and persists dismissal per user when close button is clicked', () => {
        render(
            <MemoryRouter>
                <SetupProgressCard userId="teacher-1" data={makeDashboardData()} />
            </MemoryRouter>,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan panduan persiapan awal' }));
        expect(screen.queryByText(/Lengkapi Persiapan Awal/)).not.toBeInTheDocument();
        expect(localStorage.getItem('guru_cerdas_setup_progress_dismissed:teacher-1')).toBe('1');
    });
});

describe('completeTaskWithOfflineFallback & TodayActionPanel check-off', () => {
    const originalOnLine = navigator.onLine;
    const setNavigatorOnline = (online: boolean) => {
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            get: () => online,
        });
    };

    beforeEach(() => {
        vi.clearAllMocks();
        setNavigatorOnline(true);
    });

    afterEach(() => {
        setNavigatorOnline(originalOnLine);
    });

    it('queues task completion via functionalQueue when offline', async () => {
        setNavigatorOnline(false);

        const result = await completeTaskWithOfflineFallback('task-1', 'teacher-1');

        expect(result.queuedOffline).toBe(true);
        expect(mockFrom).not.toHaveBeenCalled();
        expect(mockAddToQueue).toHaveBeenCalledWith(
            expect.objectContaining({
                table: 'tasks',
                operation: 'update',
                userId: 'teacher-1',
                payload: expect.objectContaining({
                    id: 'task-1',
                    status: 'done',
                    completed: true,
                }),
            }),
        );
    });

    it('queues task completion on mid-flight network error', async () => {
        mockFrom.mockReturnValue({
            update: () => ({
                eq: () => ({
                    eq: () => Promise.reject(new TypeError('Failed to fetch')),
                }),
            }),
        });

        const result = await completeTaskWithOfflineFallback('task-2', 'teacher-1');

        expect(result.queuedOffline).toBe(true);
        expect(mockAddToQueue).toHaveBeenCalledTimes(1);
    });

    it('calls onCompleteTask without navigating away when clicking the check button in TodayActionPanel', () => {
        const onCompleteTask = vi.fn();
        render(
            <I18nProvider>
                <MemoryRouter>
                    <TodayActionPanel
                        data={makeDashboardData({
                            tasks: [
                                {
                                    id: 'task-42',
                                    title: 'Koreksi PH Matematika',
                                    status: 'todo',
                                    due_date: '2026-12-06',
                                    completed: false,
                                    created_at: '2026-12-05T07:00:00Z',
                                    updated_at: '2026-12-05T07:00:00Z',
                                    description: null,
                                    user_id: 'teacher-1',
                                    class_id: null,
                                    deleted_at: null,
                                },
                            ],
                        })}
                        onCompleteTask={onCompleteTask}
                    />
                </MemoryRouter>
            </I18nProvider>,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Tandai selesai: Koreksi PH Matematika' }));
        expect(onCompleteTask).toHaveBeenCalledWith('task-42');
        expect(mockNavigate).not.toHaveBeenCalled();
    });
});
