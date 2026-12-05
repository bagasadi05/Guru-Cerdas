import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getPageTitleForPath, getDashboardMoreMenuItems } from '../../src/components/navigation/dashboardMenuConfig';
import MoreMenuBottomSheet from '../../src/components/mobile/MoreMenuBottomSheet';
import { StudentDetailTabsNav } from '../../src/components/pages/student/components/StudentDetailTabsNav';
import { Tabs } from '../../src/components/ui/Tabs';
import PullToRefresh from '../../src/components/ui/PullToRefresh';

const mockLogout = vi.fn();
const mockToggleTheme = vi.fn();
const mockToggleEasyMode = vi.fn();

vi.mock('../../src/hooks/useAuth', () => ({
    useAuth: () => ({
        logout: mockLogout,
    }),
}));

vi.mock('../../src/hooks/useTheme', () => ({
    useTheme: () => ({
        theme: 'light',
        themePreference: 'light',
        isSystemTheme: false,
        toggleTheme: mockToggleTheme,
    }),
}));

vi.mock('../../src/components/ui/AccessibilityFeatures', () => ({
    useAccessibility: () => ({
        isEasyMode: false,
        toggleEasyMode: mockToggleEasyMode,
    }),
}));

vi.mock('../../src/hooks/useSound', () => ({
    useSound: () => ({ playClick: vi.fn() }),
}));

vi.mock('../../src/hooks/useHaptic', () => ({
    useHaptic: () => ({ triggerHaptic: vi.fn() }),
}));

vi.mock('../../src/hooks/useEnhancedHaptics', () => ({
    useEnhancedHaptics: () => ({
        success: vi.fn(),
        error: vi.fn(),
    }),
}));

vi.mock('../../src/services/haptics', () => ({
    hapticMedium: vi.fn(),
}));

describe('Mobile Audit Fixes', () => {
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
        vi.clearAllMocks();
        document.body.style.overflow = '';
    });

    afterEach(() => {
        window.matchMedia = originalMatchMedia;
    });

    describe('getPageTitleForPath', () => {
        it('resolves exact routes, detail routes, and fallback titles', () => {
            expect(getPageTitleForPath('/dashboard')).toBe('Beranda');
            expect(getPageTitleForPath('/absensi')).toBe('Absensi');
            expect(getPageTitleForPath('/siswa/abc-123')).toBe('Detail Siswa');
            expect(getPageTitleForPath('/cetak-rapot/abc-123')).toBe('Cetak Rapor');
            expect(getPageTitleForPath('/unknown-route')).toBe('Portal Guru');
        });
    });

    describe('MoreMenuBottomSheet', () => {
        it('groups destinations by section and requires 2-step confirmation before logout', async () => {
            const onClose = vi.fn();
            const items = getDashboardMoreMenuItems({ isAdmin: false, role: null });
            document.body.style.overflow = 'auto';

            const { unmount } = render(
                <MemoryRouter initialEntries={['/dashboard']}>
                    <MoreMenuBottomSheet isOpen={true} onClose={onClose} items={items} />
                </MemoryRouter>
            );

            // Section headings rendered
            expect(screen.getByText('Menu Utama')).toBeInTheDocument();
            expect(screen.getByText('Akademik')).toBeInTheDocument();
            expect(screen.getByText('Sistem & Maintenance')).toBeInTheDocument();

            // Quick settings strip present
            expect(screen.getByText('Pengaturan Cepat')).toBeInTheDocument();

            // Single tap on "Keluar Akun" must NOT call logout immediately
            fireEvent.click(screen.getByRole('button', { name: /Keluar Akun/i }));
            expect(mockLogout).not.toHaveBeenCalled();
            expect(screen.getByText(/Yakin ingin keluar dari Portal Guru\?/i)).toBeInTheDocument();

            // Confirming calls logout
            fireEvent.click(screen.getByRole('button', { name: /Ya, Keluar/i }));
            expect(mockLogout).toHaveBeenCalledTimes(1);

            // Unmounting restores previous body overflow instead of clearing unconditionally
            unmount();
            expect(document.body.style.overflow).toBe('auto');
        });
    });

    describe('StudentDetailTabsNav (mobile < 768px)', () => {
        it('renders 3 core tabs + Lainnya switcher and switches secondary tabs via BottomSheet', () => {
            window.matchMedia = vi.fn().mockImplementation((query: string) => ({
                matches: query === '(max-width: 767px)',
                media: query,
                onchange: null,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                addListener: vi.fn(),
                removeListener: vi.fn(),
                dispatchEvent: vi.fn(),
            }));

            const onValueChange = vi.fn();
            const tabsScrollRef = { current: document.createElement('div') };

            render(
                <Tabs value="grades" onValueChange={onValueChange}>
                    <StudentDetailTabsNav
                        tabsScrollRef={tabsScrollRef}
                        tabScrollState={{ left: false, right: false }}
                        activeTab="grades"
                        totalViolationPoints={10}
                        unreadMessagesCount={2}
                    />
                </Tabs>
            );

            expect(screen.getByText('Nilai')).toBeInTheDocument();
            expect(screen.getByText('Pelanggaran')).toBeInTheDocument();
            expect(screen.getByText('Perkembangan')).toBeInTheDocument();
            expect(screen.getByText('Lainnya (6)')).toBeInTheDocument();

            // Open bottom sheet and choose Komunikasi
            fireEvent.click(screen.getByRole('button', { name: /Pilih bagian detail siswa lainnya/i }));
            expect(screen.getByText('Bagian Detail Siswa')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: /Komunikasi/i }));
            expect(onValueChange).toHaveBeenCalledWith('communication');
        });
    });

    describe('PullToRefresh horizontal gesture guard', () => {
        it('ignores horizontal swipes at scrollTop 0', () => {
            const onRefresh = vi.fn().mockResolvedValue(undefined);
            const { container } = render(
                <PullToRefresh onRefresh={onRefresh}>
                    <div>Konten</div>
                </PullToRefresh>
            );

            const scroller = container.firstElementChild as HTMLElement;
            fireEvent.touchStart(scroller, { touches: [{ clientX: 200, clientY: 100 }] });
            fireEvent.touchMove(scroller, { touches: [{ clientX: 80, clientY: 140 }] });
            fireEvent.touchEnd(scroller);

            expect(onRefresh).not.toHaveBeenCalled();
        });
    });
});
