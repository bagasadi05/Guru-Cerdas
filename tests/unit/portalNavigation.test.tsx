import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PortalNavigation } from '../../src/components/pages/portal/PortalNavigation';
import type { PortalPrimaryTab } from '../../src/components/pages/portal/types';

const PortalNavigationHarness: React.FC<{
    initialTab?: PortalPrimaryTab;
    unreadMessagesCount?: number;
    attentionCount?: number;
}> = ({ initialTab = 'beranda', unreadMessagesCount = 0, attentionCount = 0 }) => {
    const [activeTab, setActiveTab] = React.useState<PortalPrimaryTab>(initialTab);
    const [isMoreMenuOpen, setIsMoreMenuOpen] = React.useState(false);

    return (
        <div>
            <PortalNavigation
                activeTab={activeTab}
                isMoreMenuOpen={isMoreMenuOpen}
                unreadMessagesCount={unreadMessagesCount}
                attentionCount={attentionCount}
                onSelectTab={(tab) => {
                    setActiveTab(tab);
                    setIsMoreMenuOpen(false);
                }}
                onToggleMoreMenu={() => setIsMoreMenuOpen((prev) => !prev)}
            />
            {activeTab === 'beranda' && <div>Konten Beranda</div>}
            {activeTab === 'perkembangan' && <div>Konten Perkembangan</div>}
            {activeTab === 'kehadiran' && <div>Konten Kehadiran</div>}
            {activeTab === 'komunikasi' && <div>Konten Komunikasi</div>}
            {activeTab === 'lainnya' && <div>Konten Lainnya</div>}
        </div>
    );
};

describe('PortalNavigation', () => {
    it('shows badges for attention and unread messages', () => {
        render(<PortalNavigationHarness unreadMessagesCount={3} attentionCount={2} />);

        const berandaButton = screen.getByRole('button', { name: /Beranda/i });
        const komunikasiButton = screen.getByRole('button', { name: /Komunikasi/i });

        expect(berandaButton).toHaveTextContent('2');
        expect(komunikasiButton).toHaveTextContent('3');
    });

    it('switches tab content when a portal navigation button is clicked', () => {
        render(<PortalNavigationHarness />);

        expect(screen.getByText('Konten Beranda')).toBeInTheDocument();

        const komunikasiButton = screen.getByRole('button', { name: /Komunikasi/i });
        fireEvent.click(komunikasiButton);

        expect(screen.getByText('Konten Komunikasi')).toBeInTheDocument();
        expect(screen.queryByText('Konten Beranda')).not.toBeInTheDocument();
    });

    it('toggles more menu state when Lainnya button is clicked', () => {
        render(<PortalNavigationHarness />);

        const moreButton = screen.getByRole('button', { name: /Menu lainnya/i });
        expect(moreButton).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(moreButton);
        expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    });
});
