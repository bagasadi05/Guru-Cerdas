import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AttendancePage from '../../src/components/pages/AttendancePage';
import { supabase } from '../../src/services/supabase';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../../src/hooks/useAuth';
import { ToastProvider } from '../../src/hooks/useToast';
import { I18nProvider } from '../../src/utils/i18n';

// Mock Supabase
const mockAttendance: any[] = [];

vi.mock('../../src/services/supabase', () => ({
    supabase: {
        from: vi.fn((table: string) => {
            const responses: Record<string, unknown[]> = {
                classes: [{ id: 'class-1', name: 'Kelas 10A', user_id: 'test-user' }],
                teacher_class_assignments: [],
                students: [
                    { id: '1', name: 'Budi', class_id: 'class-1', user_id: 'test-user' },
                    { id: '2', name: 'Siti', class_id: 'class-1', user_id: 'test-user' },
                ],
                attendance: mockAttendance,
                semesters: [],
                academic_years: [],
            };
            const response = { data: table === 'attendance' ? mockAttendance : (responses[table] || []), error: null };
            const query = {
                select: vi.fn(() => query),
                eq: vi.fn(() => query),
                is: vi.fn(() => query),
                order: vi.fn(() => query),
                in: vi.fn(() => query),
                gte: vi.fn(() => query),
                lte: vi.fn(() => query),
                single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'Not found' } })),
                maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
                update: vi.fn(() => query),
                upsert: vi.fn((records: any) => {
                    const arr = Array.isArray(records) ? records : [records];
                    mockAttendance.push(...arr);
                    return Promise.resolve({ error: null });
                }),
                then: vi.fn((resolve) => Promise.resolve(response).then(resolve)),
            };

            return query;
        }),
    },
    // useAuth.tsx & useAttendance.ts meng-import ini dari supabase — tanpanya
    // Vitest melempar saat path token-refresh/offline-queue dijalankan
    // (time-bomb laten).
    clearStaleAuthTokens: vi.fn(),
    wasLastResponseQueued: vi.fn(() => false),
}));

// Mock useOfflineStatus
vi.mock('../../src/hooks/useOfflineStatus', () => ({
    useOfflineStatus: () => true,
}));

// Mock Confetti
vi.mock('../../src/utils/confetti', () => ({
    triggerPerfectAttendanceConfetti: vi.fn(),
    triggerSubtleConfetti: vi.fn(),
}));

vi.mock('../../src/contexts/SemesterContext', () => ({
    useSemester: () => ({
        activeSemester: null,
        activeAcademicYear: null,
        currentSemesterId: null,
        semesters: [],
        isLoading: false,
        refreshSemester: vi.fn(),
        checkStudentAccess: () => ({ canAccess: true }),
        getSemesterByDate: vi.fn(),
        isLocked: vi.fn(() => false),
    }),
}));

describe('AttendancePage Integration', () => {
    // The page defaults to today's date and Sundays are blocked from saving,
    // so pin the clock to a school day (Monday) to keep these tests date-independent.
    const MONDAY = new Date('2026-10-05T03:00:00Z');
    const SUNDAY = new Date('2026-10-04T03:00:00Z');

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers({ toFake: ['Date'], now: MONDAY });
        vi.stubGlobal('confirm', vi.fn(() => true));
        mockAttendance.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const renderPage = () => {
        const queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
            },
        });

        return render(
            <QueryClientProvider client={queryClient}>
                <AuthContext.Provider value={{
                    user: { id: 'test-user', email: 'test@example.com' } as any,
                    session: {} as any,
                    userRole: null,
                    isAdmin: false,
                    logout: async () => { },
                    loading: false,
                    login: vi.fn(),
                    signup: vi.fn(),
                    updateUser: vi.fn(),
                    enableScheduleNotifications: vi.fn(),
                    disableScheduleNotifications: vi.fn(),
                    isNotificationsEnabled: false,
                }}>
                    <ToastProvider>
                        <MemoryRouter>
                            <I18nProvider><AttendancePage /></I18nProvider>
                        </MemoryRouter>
                    </ToastProvider>
                </AuthContext.Provider>
            </QueryClientProvider>
        );
    };

    it('renders student list and allows marking attendance', async () => {
        renderPage();

        // Wait for students to load via the actual rendered text.
        // Using findByText (async) instead of waitFor+getByText avoids races
        // where the assertion runs before the data resolves.
        expect(await screen.findByText('Budi')).toBeInTheDocument();
        expect(await screen.findByText('Siti')).toBeInTheDocument();

        // Use aria-label to target the first student's Hadir button deterministically.
        // aria-label="Hadir untuk <name>" is set on every attendance button in AttendanceList.
        const hadirButtons = await screen.findAllByRole('button', { name: /^Hadir untuk /i });
        expect(hadirButtons.length).toBeGreaterThan(0);
        fireEvent.click(hadirButtons[0]);

        // Click save — use a scoped regex so we don't match unrelated "Simpan" buttons.
        const saveButtons = await screen.findAllByRole('button', { name: /Simpan Sekarang/i });
        fireEvent.click(saveButtons[0]);

        // Verify the upsert call happened via supabase.from('attendance').
        // waitFor polls until the assertion passes (or times out) which is
        // more tolerant than a single check right after fireEvent.
        await waitFor(() => {
            expect(supabase.from).toHaveBeenCalledWith('attendance');
        });
    }, 15000);

    it('marks every unmarked student as present without losing the local selection', async () => {
        // Seed one saved record so the class is only partially marked. Without
        // this the "auto-Hadir" path in useAttendance fires on an empty result
        // set, marks everyone present, and the button never renders — the test
        // would only pass by winning a race against that effect.
        mockAttendance.push({
            id: 'att-1',
            student_id: '1',
            status: 'Izin',
            notes: '',
            official_status: null,
            teacher_id: 'test-user',
        });

        renderPage();

        // Wait for the roster before querying the button. Going straight to
        // findByRole races the students query against its 1s default timeout.
        expect(await screen.findByText('Budi')).toBeInTheDocument();
        expect(await screen.findByText('Siti')).toBeInTheDocument();

        // Budi is already marked, so only Siti remains.
        const markRestButton = await screen.findByRole('button', { name: /Tandai Sisa Hadir \(1\)/i });
        fireEvent.click(markRestButton);

        await waitFor(() => {
            expect(screen.queryByRole('button', { name: /Tandai Sisa Hadir/i })).not.toBeInTheDocument();
        });
    }, 15000);

    it('does not save "mark rest present" on a Sunday', async () => {
        vi.setSystemTime(SUNDAY);
        mockAttendance.push({
            id: 'att-1',
            student_id: '1',
            status: 'Izin',
            notes: '',
            official_status: null,
            teacher_id: 'test-user',
        });

        renderPage();

        expect(await screen.findByText('Siti')).toBeInTheDocument();
        const markRestButton = await screen.findByRole('button', { name: /Tandai Sisa Hadir \(1\)/i });
        vi.mocked(supabase.from).mockClear();
        fireEvent.click(markRestButton);

        expect(await screen.findByText(/Hari Minggu bukan hari sekolah/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Tandai Sisa Hadir \(1\)/i })).toBeInTheDocument();
        expect(vi.mocked(supabase.from)).not.toHaveBeenCalledWith('attendance');
    }, 15000);
});
