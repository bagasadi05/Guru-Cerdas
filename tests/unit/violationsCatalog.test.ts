import { describe, it, expect } from 'vitest';
import { violationList } from '../../src/services/violations.data';
import { getAspectForViolation } from '../../src/services/bintangService';
import { SEVERITY_LEVELS } from '../../src/components/pages/student/violationMeta';

describe('violationList catalog integrity', () => {
    it('contains 106 unique sequential codes and unique non-empty descriptions', () => {
        expect(violationList).toHaveLength(106);

        const codes = violationList.map((v) => v.code);
        const descriptions = violationList.map((v) => v.description.trim());

        expect(new Set(codes).size).toBe(violationList.length);
        expect(new Set(descriptions).size).toBe(violationList.length);
        expect(descriptions.every((d) => d.length >= 5)).toBe(true);

        // Verify sequential numbering from 01 through 106
        violationList.forEach((item, index) => {
            const expectedCode = String(index + 1).padStart(2, '0');
            expect(item.code).toBe(expectedCode);
        });
    });

    it('keeps points strictly aligned with category conventions and SEVERITY_LEVELS labels', () => {
        for (const item of violationList) {
            if (item.category === 'Ringan') {
                expect(item.points).toBe(3);
            } else if (item.category === 'Sedang') {
                expect(item.points).toBe(7);
            } else {
                expect([15, 20]).toContain(item.points);
            }
        }

        expect(SEVERITY_LEVELS.ringan.points).toBe('3');
        expect(SEVERITY_LEVELS.sedang.points).toBe('7');
        expect(SEVERITY_LEVELS.berat.points).toBe('15-20');
    });

    it('maps every catalog item cleanly to its BINTANG aspect via getAspectForViolation', () => {
        for (const item of violationList) {
            expect(getAspectForViolation(item.description)).toBe(item.bintangAspect);
        }
    });
});
