import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
    clearAllMassInputModeDrafts,
    readLatestMassInputModeDraft,
    readMassInputModeDraft,
    removeMassInputModeDraft,
    writeMassInputModeDraft,
} from '../../src/utils/massInputModeDraftStorage';
import { MassInputDraftBanner } from '../../src/components/pages/mass-input/components/MassInputDraftBanner';
import { MassInputFloatingBars } from '../../src/components/pages/mass-input/components/MassInputFloatingBars';
import { violationList } from '../../src/services/violations.data';

describe('massInputModeDraftStorage', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        localStorage.clear();
    });

    it('isolates drafts per user account and clears all accounts on logout', () => {
        writeMassInputModeDraft('teacher-a', {
            mode: 'quiz',
            selectedClass: 'class-1',
            quizInfo: {
                name: 'Tanya Jawab',
                category: 'bertanya',
                subject: 'IPAS',
                date: '2026-12-05',
                points: 1,
                max_points: 1,
            },
            selectedStudentIds: ['s-1', 's-2'],
        });

        writeMassInputModeDraft('teacher-b', {
            mode: 'attitude',
            selectedClass: 'class-2',
            attitudeDate: '2026-12-05',
            attitudeCategory: 'Ibadah & Doa',
            attitudeName: 'Shalat Dhuha',
            attitudePoints: 1,
            attitudeNotes: 'Tertib',
            selectedStudentIds: ['s-9'],
        });

        expect(readMassInputModeDraft('teacher-a', 'quiz')?.selectedStudentIds).toEqual(['s-1', 's-2']);
        expect(readMassInputModeDraft('teacher-a', 'attitude')).toBeNull();
        expect(readMassInputModeDraft('teacher-b', 'attitude')?.attitudeName).toBe('Shalat Dhuha');

        clearAllMassInputModeDrafts();
        expect(readMassInputModeDraft('teacher-a', 'quiz')).toBeNull();
        expect(readMassInputModeDraft('teacher-b', 'attitude')).toBeNull();
    });

    it('tracks latest mode draft and falls back to remaining mode on remove', () => {
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

        writeMassInputModeDraft('teacher-a', {
            mode: 'quiz',
            selectedClass: 'class-1',
            quizInfo: {
                name: 'Kuis 1',
                subject: 'Matematika',
                date: '2026-12-05',
                points: 1,
                max_points: 1,
            },
            selectedStudentIds: ['s-1'],
            savedAt: twoHoursAgo,
        });

        writeMassInputModeDraft('teacher-a', {
            mode: 'violation',
            selectedClass: 'class-1',
            selectedViolationCode: violationList[0].code,
            violationDate: '2026-12-05',
            violationNotes: 'Di lapangan',
            selectedStudentIds: ['s-3'],
            savedAt: oneHourAgo,
        });

        expect(readLatestMassInputModeDraft('teacher-a')?.mode).toBe('violation');

        removeMassInputModeDraft('teacher-a', 'violation');
        expect(readLatestMassInputModeDraft('teacher-a')?.mode).toBe('quiz');
    });

    it('prunes expired drafts older than 7 days', () => {
        const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
        writeMassInputModeDraft('teacher-a', {
            mode: 'attitude',
            selectedClass: 'class-1',
            attitudeDate: '2026-11-25',
            attitudeCategory: 'Adab & Akhlak',
            attitudeName: 'Sopan Santun',
            attitudePoints: 1,
            attitudeNotes: '',
            selectedStudentIds: ['s-1'],
            savedAt: eightDaysAgo,
        });

        expect(readMassInputModeDraft('teacher-a', 'attitude')).toBeNull();
    });
});

describe('MassInputDraftBanner for non-grade modes', () => {
    it('renders restored draft banner for attitude mode and triggers discard callback', () => {
        const onDiscard = vi.fn();
        render(
            <MassInputDraftBanner
                mode="attitude"
                isDirty={false}
                restoredDraft={{
                    savedAt: '2026-12-05T08:30:00.000Z',
                    count: 3,
                    mode: 'attitude',
                    label: 'Shalat Dhuha Tertib',
                }}
                onDiscardRestoredDraft={onDiscard}
            />,
        );

        expect(screen.getByRole('status')).toHaveTextContent(/3 siswa pada mode Poin Sikap untuk "Shalat Dhuha Tertib"/);
        fireEvent.click(screen.getByRole('button', { name: 'Buang draf' }));
        expect(onDiscard).toHaveBeenCalledTimes(1);
    });

    it('resolves violation description in restored violation draft banner', () => {
        render(
            <MassInputDraftBanner
                mode="violation"
                isDirty={false}
                restoredDraft={{
                    savedAt: '2026-12-05T08:30:00.000Z',
                    count: 2,
                    mode: 'violation',
                    label: violationList[0].code,
                }}
            />,
        );

        expect(screen.getByRole('status')).toHaveTextContent(violationList[0].description);
    });

    it('does not render when restored draft belongs to a different mode', () => {
        const { container } = render(
            <MassInputDraftBanner
                mode="quiz"
                isDirty={false}
                restoredDraft={{
                    savedAt: '2026-12-05T08:30:00.000Z',
                    count: 2,
                    mode: 'attitude',
                    label: 'Shalat Dhuha',
                }}
            />,
        );
        expect(container.firstChild).toBeNull();
    });
});

describe('MassInputFloatingBars offline queue CTA labels', () => {
    const baseProps = {
        step: 2 as const,
        gradedCount: 0,
        selectedStudentCount: 2,
        undoSnapshot: null,
        onUndoClear: vi.fn(),
        onRequestClear: vi.fn(),
        isDirty: false,
        isSubmitDisabled: false,
        submitButtonTooltip: '',
        onSubmit: vi.fn(),
        isSubmitting: false,
        isCheckingDuplicates: false,
        isOnline: false,
    };

    it('shows offline queueing labels for attitude, quiz, and violation modes when offline', () => {
        const { rerender } = render(<MassInputFloatingBars {...baseProps} mode="attitude" />);
        expect(screen.getByRole('button', { name: /Antrekan Poin Sikap \(2\)/ })).toBeInTheDocument();

        rerender(<MassInputFloatingBars {...baseProps} mode="quiz" />);
        expect(screen.getByRole('button', { name: /Antrekan Kuis \(2\)/ })).toBeInTheDocument();

        rerender(<MassInputFloatingBars {...baseProps} mode="violation" />);
        expect(screen.getByRole('button', { name: /Antrekan Pelanggaran \(2\)/ })).toBeInTheDocument();
    });
});
