import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { executeViolationMutation } from '../../src/components/pages/mass-input/hooks/mutations/useViolationMutation';
import { executeQuizPointsMutation } from '../../src/components/pages/mass-input/hooks/mutations/useQuizPointsMutation';
import { violationList } from '../../src/services/violations.data';
import type { AppUser } from '../../src/hooks/useAuth';

const mockAddToQueue = vi.fn().mockResolvedValue(undefined);
const mockFrom = vi.fn();

vi.mock('../../src/services/offline/functionalQueue', () => ({
    addToQueue: (...args: unknown[]) => mockAddToQueue(...args),
}));

vi.mock('../../src/services/supabase', () => ({
    supabase: {
        from: (...args: unknown[]) => mockFrom(...args),
    },
    clearStaleAuthTokens: vi.fn(),
}));

vi.mock('../../src/services/UndoManager', () => ({
    recordAction: vi.fn().mockResolvedValue(undefined),
}));

describe('Offline queue support for violations & quiz points', () => {
    const originalOnLine = navigator.onLine;
    const mockUser: AppUser = {
        id: 'teacher-1',
        email: 'guru@example.com',
        name: 'Ustadz Ahmad',
        avatarUrl: '',
    };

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

    it('queues violation records into functionalQueue when navigator is offline', async () => {
        setNavigatorOnline(false);

        const message = await executeViolationMutation({
            user: mockUser,
            selectedViolation: violationList[0],
            selectedStudentIds: new Set(['stu-1', 'stu-2']),
            violationDate: '2026-12-05',
            violationNotes: 'Saat upacara',
            activeSemester: { id: 'sem-1' },
            shouldBypassGuard: false,
        });

        expect(mockFrom).not.toHaveBeenCalled();
        expect(mockAddToQueue).toHaveBeenCalledTimes(1);
        expect(mockAddToQueue).toHaveBeenCalledWith(
            expect.objectContaining({
                table: 'violations',
                operation: 'insert',
                userId: 'teacher-1',
                payload: expect.arrayContaining([
                    expect.objectContaining({
                        student_id: 'stu-1',
                        type: violationList[0].code,
                        points: violationList[0].points,
                        context_notes: 'Saat upacara',
                        semester_id: 'sem-1',
                    }),
                    expect.objectContaining({
                        student_id: 'stu-2',
                    }),
                ]),
            }),
        );
        expect(message).toMatch(/Offline: Pelanggaran untuk 2 siswa/);
    });

    it('queues quiz/activity points into functionalQueue on network fetch error', async () => {
        mockFrom.mockReturnValue({
            select: () => ({
                in: () => ({
                    eq: () => ({
                        is: () => Promise.reject(new TypeError('Failed to fetch')),
                    }),
                }),
            }),
        });

        const message = await executeQuizPointsMutation({
            user: mockUser,
            quizInfo: {
                name: 'Aktif bertanya',
                category: 'bertanya',
                subject: 'Matematika',
                date: '2026-12-05',
                points: 1,
                max_points: 1,
            },
            selectedStudentIds: new Set(['stu-1']),
            activeSemester: { id: 'sem-1' },
            shouldBypassGuard: false,
            getDuplicateGuardWindowIso: () => '2026-12-05T00:00:00Z',
        });

        expect(mockAddToQueue).toHaveBeenCalledTimes(1);
        expect(mockAddToQueue).toHaveBeenCalledWith(
            expect.objectContaining({
                table: 'quiz_points',
                operation: 'insert',
                userId: 'teacher-1',
                payload: [
                    expect.objectContaining({
                        student_id: 'stu-1',
                        quiz_name: 'Aktif bertanya',
                        subject: 'Matematika',
                        points: 1,
                        max_points: 1,
                        semester_id: 'sem-1',
                    }),
                ],
            }),
        );
        expect(message).toMatch(/Offline: Poin keaktifan/);
    });
});
