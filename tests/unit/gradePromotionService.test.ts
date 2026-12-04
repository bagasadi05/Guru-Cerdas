import { describe, it, expect, beforeEach } from 'vitest';
import {
    buildAutoClassPromotionMap,
    RETAINED_TARGET,
    type PromotionClassItem,
} from '../../src/utils/gradePromotionEngine';
import {
    buildPlannedStudentMoves,
    clearLocalDraft,
    DEFAULT_PROMOTION_DRAFT,
    getLocalDraftStorageKey,
    saveLocalDraft,
    type PromotionDraftState,
    type PromotionStudentRow,
} from '../../src/services/gradePromotionService';

describe('gradePromotionService', () => {
    describe('buildPlannedStudentMoves', () => {
        const classes: PromotionClassItem[] = [
            { id: 'c-1a', name: 'Kelas 1A', grade_level: 1 },
            { id: 'c-2a', name: 'Kelas 2A', grade_level: 2 },
            { id: 'c-3a', name: 'Kelas 3A', grade_level: 3 },
            { id: 'c-3c', name: 'Kelas 3C', grade_level: null },
            { id: 'c-4a', name: 'Kelas 4A', grade_level: 4 },
            { id: 'c-4b', name: 'Kelas 4B', grade_level: 4 },
            { id: 'c-5a', name: 'Kelas 5A', grade_level: 5 },
            { id: 'c-5d', name: 'Kelas 5D', grade_level: 5 },
            { id: 'c-6a', name: 'Kelas 6A', grade_level: 6 },
            { id: 'c-6d', name: 'Kelas 6D', grade_level: 6 },
        ];

        const students: PromotionStudentRow[] = [
            { id: 's-1', name: 'Siswa 1A', gender: 'Laki-laki', class_id: 'c-1a', user_id: 'u-1', status: 'active' },
            { id: 's-2', name: 'Siswa 2A', gender: 'Perempuan', class_id: 'c-2a', user_id: 'u-2', status: 'active' },
            { id: 's-3a', name: 'Siswa 3A', gender: 'Laki-laki', class_id: 'c-3a', user_id: 'u-3', status: 'active' },
            { id: 's-3c', name: 'Siswa 3C', gender: 'Perempuan', class_id: 'c-3c', user_id: 'u-3', status: 'active' },
            { id: 's-4a', name: 'Siswa 4A', gender: 'Laki-laki', class_id: 'c-4a', user_id: 'u-4', status: 'active' },
            { id: 's-4b-ret', name: 'Siswa 4B Tinggal', gender: 'Perempuan', class_id: 'c-4b', user_id: 'u-4', status: 'active' },
            { id: 's-5d', name: 'Siswa 5D', gender: 'Laki-laki', class_id: 'c-5d', user_id: 'u-5', status: 'active' },
            { id: 's-6a', name: 'Siswa 6A Lulus', gender: 'Perempuan', class_id: 'c-6a', user_id: 'u-6', status: 'active' },
            { id: 's-6d-ret', name: 'Siswa 6D Tinggal', gender: 'Laki-laki', class_id: 'c-6d', user_id: 'u-6', status: 'active' },
        ];

        it('compiles top-down moves across graduation, regular promotion, overrides, rolling, and retention', () => {
            const autoMap = buildAutoClassPromotionMap(classes);
            const draft: PromotionDraftState = {
                ...DEFAULT_PROMOTION_DRAFT,
                excludedGraduationStudentIds: ['s-6d-ret'],
                regularOverrides: {
                    's-4b-ret': RETAINED_TARGET,
                },
                classTargetOverrides: {
                    'c-4a': 'c-5d', // manual override from 4A -> 5D
                },
                grade3Allocations: {
                    's-3a': 'c-4a',
                    's-3c': RETAINED_TARGET,
                },
            };

            const moves = buildPlannedStudentMoves(classes, students, autoMap, draft);

            // Strictly top-down ordering (grade 6 down to grade 1)
            const grades = moves.map(m => m.from_grade ?? 0);
            for (let i = 1; i < grades.length; i++) {
                expect(grades[i]).toBeLessThanOrEqual(grades[i - 1]);
            }

            const byStudent = new Map(moves.map(m => [m.student_id, m]));
            expect(byStudent.get('s-6a')).toMatchObject({
                action_type: 'graduated',
                to_class_id: null,
            });
            expect(byStudent.get('s-6d-ret')).toMatchObject({
                action_type: 'retained',
                to_class_id: 'c-6d',
            });
            expect(byStudent.get('s-5d')).toMatchObject({
                action_type: 'promoted',
                to_class_id: 'c-6d',
            });
            expect(byStudent.get('s-4a')).toMatchObject({
                action_type: 'promoted',
                to_class_id: 'c-5d',
            });
            expect(byStudent.get('s-4b-ret')).toMatchObject({
                action_type: 'retained',
                to_class_id: 'c-4b',
            });
            expect(byStudent.get('s-3a')).toMatchObject({
                action_type: 'rolled',
                to_class_id: 'c-4a',
            });
            expect(byStudent.get('s-3c')).toMatchObject({
                action_type: 'retained',
                to_class_id: 'c-3c',
            });
            expect(byStudent.get('s-2')).toMatchObject({
                action_type: 'promoted',
                to_class_id: 'c-3a',
            });
            expect(byStudent.get('s-1')).toMatchObject({
                action_type: 'promoted',
                to_class_id: 'c-2a',
            });
        });
    });

    describe('year-scoped localStorage draft helpers', () => {
        beforeEach(() => {
            localStorage.clear();
        });

        it('stores drafts under separate keys per target academic year and removes legacy key', () => {
            localStorage.setItem('portal_guru_grade_promotion_draft_v1', '{"stale":true}');

            saveLocalDraft(
                { ...DEFAULT_PROMOTION_DRAFT, excludedGraduationStudentIds: ['s-1'] },
                'year-2027'
            );
            saveLocalDraft(
                { ...DEFAULT_PROMOTION_DRAFT, excludedGraduationStudentIds: ['s-2'] },
                'year-2028'
            );

            expect(localStorage.getItem('portal_guru_grade_promotion_draft_v1')).toBeNull();

            const raw2027 = localStorage.getItem(getLocalDraftStorageKey('year-2027'));
            const raw2028 = localStorage.getItem(getLocalDraftStorageKey('year-2028'));
            expect(JSON.parse(raw2027 || '{}').excludedGraduationStudentIds).toEqual(['s-1']);
            expect(JSON.parse(raw2028 || '{}').excludedGraduationStudentIds).toEqual(['s-2']);

            clearLocalDraft('year-2027');
            expect(localStorage.getItem(getLocalDraftStorageKey('year-2027'))).toBeNull();
            expect(localStorage.getItem(getLocalDraftStorageKey('year-2028'))).not.toBeNull();
        });
    });
});
