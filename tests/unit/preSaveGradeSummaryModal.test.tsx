import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PreSaveGradeSummaryModal } from '../../src/components/pages/mass-input/components/PreSaveGradeSummaryModal';
import {
    SKIP_GRADE_SAVE_SUMMARY_KEY,
    shouldSkipGradeSaveSummary,
    setSkipGradeSaveSummary,
} from '../../src/components/pages/mass-input/utils/gradeSaveSummaryPref';

const mockStudents = [
    { id: 's1', name: 'Ahmad Fauzi' },
    { id: 's2', name: 'Budi Santoso' },
    { id: 's3', name: 'Citra Dewi' },
    { id: 's4', name: 'Dina Lestari' },
];

describe('PreSaveGradeSummaryModal (PRD §5.9)', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('displays accurate grade statistics and unfilled student names', () => {
        render(
            <PreSaveGradeSummaryModal
                isOpen={true}
                onClose={vi.fn()}
                onConfirmSave={vi.fn()}
                students={mockStudents}
                scores={{ s1: '90', s2: '80', s3: '65', s4: '' }}
                kkm={75}
                subject="Matematika"
                assessmentName="PH 1"
                className="Kelas 3A"
            />
        );

        expect(screen.getByText('Ringkasan Sebelum Simpan')).toBeInTheDocument();
        expect(screen.getByText('Kelas 3A')).toBeInTheDocument();
        expect(screen.getByText('Matematika')).toBeInTheDocument();
        expect(screen.getByText('PH 1')).toBeInTheDocument();
        expect(screen.getByText('KKM 75')).toBeInTheDocument();

        // 3 filled out of 4; average = Math.round((90+80+65)/3) = 78; above KKM = 2; below KKM = 1
        expect(screen.getByText('78')).toBeInTheDocument();
        expect(screen.getByText('1 siswa belum diisi nilainya')).toBeInTheDocument();
        expect(screen.getByText('Dina Lestari')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Simpan Sekarang \(3\)/i })).toBeInTheDocument();
    });

    it('persists opt-out preference when checkbox is checked before confirming save', () => {
        const onConfirmSave = vi.fn();
        render(
            <PreSaveGradeSummaryModal
                isOpen={true}
                onClose={vi.fn()}
                onConfirmSave={onConfirmSave}
                students={mockStudents}
                scores={{ s1: '85', s2: '90', s3: '78', s4: '82' }}
                kkm={75}
                subject="IPA"
                assessmentName="PH 2"
            />
        );

        expect(shouldSkipGradeSaveSummary()).toBe(false);
        const checkbox = screen.getByRole('checkbox');
        fireEvent.click(checkbox);
        fireEvent.click(screen.getByRole('button', { name: /Simpan Sekarang \(4\)/i }));

        expect(onConfirmSave).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(SKIP_GRADE_SAVE_SUMMARY_KEY)).toBe('1');
        expect(shouldSkipGradeSaveSummary()).toBe(true);

        setSkipGradeSaveSummary(false);
        expect(shouldSkipGradeSaveSummary()).toBe(false);
    });

    it('closes without saving when clicking Kembali Mengisi', () => {
        const onClose = vi.fn();
        const onConfirmSave = vi.fn();
        render(
            <PreSaveGradeSummaryModal
                isOpen={true}
                onClose={onClose}
                onConfirmSave={onConfirmSave}
                students={mockStudents}
                scores={{ s1: '85' }}
                kkm={75}
                subject="IPA"
                assessmentName="PH 2"
                isOnline={false}
            />
        );

        expect(screen.getByRole('button', { name: /Simpan ke Antrean Offline \(1\)/i })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Kembali Mengisi/i }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onConfirmSave).not.toHaveBeenCalled();
    });
});
