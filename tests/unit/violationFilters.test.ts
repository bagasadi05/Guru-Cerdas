import { describe, it, expect } from 'vitest';
import {
    buildViolationMonthOptions,
    filterViolationsByPeriodAndSeverity,
    formatViolationMonthLabel,
    getViolationMonthKey,
} from '../../src/components/pages/student/violationMeta';

describe('violationMeta period & severity filters', () => {
    it('extracts YYYY-MM keys safely from date-only and ISO strings', () => {
        expect(getViolationMonthKey('2026-11-25')).toBe('2026-11');
        expect(getViolationMonthKey('2026-12-04T14:00:00Z')).toBe('2026-12');
        expect(getViolationMonthKey('invalid')).toBeNull();
        expect(getViolationMonthKey(null)).toBeNull();
    });

    it('formats YYYY-MM keys into Indonesian month labels', () => {
        expect(formatViolationMonthLabel('2026-12')).toBe('Desember 2026');
        expect(formatViolationMonthLabel('2026-07')).toBe('Juli 2026');
        expect(formatViolationMonthLabel('2026-10')).toBe('Oktober 2026');
    });

    it('builds descending month options covering semester span, current month badge, and violation counts', () => {
        const options = buildViolationMonthOptions({
            violations: [
                { date: '2026-11-25' },
                { date: '2026-10-26' },
                { date: '2026-10-12' },
            ],
            semesterRange: {
                start_date: '2026-07-01',
                end_date: '2026-12-31',
            },
            currentMonth: '2026-12',
        });

        expect(options.map(o => o.value)).toEqual([
            '2026-12',
            '2026-11',
            '2026-10',
            '2026-09',
            '2026-08',
            '2026-07',
        ]);
        expect(options[0]).toMatchObject({
            value: '2026-12',
            label: 'Desember 2026 (Bulan Ini)',
            count: 0,
            isCurrentMonth: true,
        });
        expect(options[1]).toMatchObject({
            value: '2026-11',
            label: 'November 2026 (1)',
            count: 1,
            isCurrentMonth: false,
        });
        expect(options[2]).toMatchObject({
            value: '2026-10',
            label: 'Oktober 2026 (2)',
            count: 2,
            isCurrentMonth: false,
        });
    });

    it('filters violations by month and severity independently while sorting newest first', () => {
        const rows = [
            { id: '1', date: '2026-10-26', severity: 'ringan', points: 3 },
            { id: '2', date: '2026-11-25', severity: 'sedang', points: 7 },
            { id: '3', date: '2026-11-10', severity: 'ringan', points: 3 },
            { id: '4', date: '2026-12-03', severity: 'berat', points: 25 },
        ];

        const novAll = filterViolationsByPeriodAndSeverity(rows, {
            monthFilter: '2026-11',
            severityFilter: 'all',
        });
        expect(novAll.periodViolations.map(r => r.id)).toEqual(['2', '3']);
        expect(novAll.filteredViolations.map(r => r.id)).toEqual(['2', '3']);

        const novSedang = filterViolationsByPeriodAndSeverity(rows, {
            monthFilter: '2026-11',
            severityFilter: 'sedang',
        });
        expect(novSedang.periodViolations.map(r => r.id)).toEqual(['2', '3']);
        expect(novSedang.filteredViolations.map(r => r.id)).toEqual(['2']);

        const decAll = filterViolationsByPeriodAndSeverity(rows, {
            monthFilter: '2026-12',
            severityFilter: 'all',
        });
        expect(decAll.filteredViolations.map(r => r.id)).toEqual(['4']);
    });
});
