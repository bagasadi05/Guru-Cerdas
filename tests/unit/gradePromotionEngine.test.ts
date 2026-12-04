import { describe, it, expect } from 'vitest';
import {
    extractGradeInfo,
    buildAutoClassPromotionMap,
    computeGrade4LiveCounters,
    generateBalancedGrade4Draft,
    deriveGraduationYear,
    suggestNextAcademicYear,
    resolveDefaultPromotionPeriod,
    validatePromotionPeriodSelection,
    analyzePromotionPlanCoverage,
    RETAINED_TARGET,
    type PromotionClassItem,
    type DeliberationStudentItem,
    type PromotionAcademicYearOption,
} from '../../src/utils/gradePromotionEngine';

describe('gradePromotionEngine', () => {
    describe('extractGradeInfo', () => {
        it('parses standard SD class names with grade and section', () => {
            expect(extractGradeInfo('Kelas 1A')).toEqual({ grade: 1, section: 'A' });
            expect(extractGradeInfo('3B')).toEqual({ grade: 3, section: 'B' });
            expect(extractGradeInfo('Kelas 4 - C')).toEqual({ grade: 4, section: 'C' });
            expect(extractGradeInfo('6')).toEqual({ grade: 6, section: '' });
        });

        it('parses Roman numeral class names', () => {
            expect(extractGradeInfo('Kelas IV A')).toEqual({ grade: 4, section: 'A' });
            expect(extractGradeInfo('VI-B')).toEqual({ grade: 6, section: 'B' });
        });

        it('uses explicit grade_level when provided', () => {
            expect(extractGradeInfo('Rombel Melati', 2)).toEqual({ grade: 2, section: 'MELATI' });
        });
    });

    describe('buildAutoClassPromotionMap', () => {
        const classes: PromotionClassItem[] = [
            { id: 'c-1a', name: 'Kelas 1A', grade_level: 1 },
            { id: 'c-1b', name: 'Kelas 1B', grade_level: 1 },
            { id: 'c-2a', name: 'Kelas 2A', grade_level: 2 },
            { id: 'c-2b', name: 'Kelas 2B', grade_level: 2 },
            { id: 'c-3a', name: 'Kelas 3A', grade_level: 3 },
            { id: 'c-3b', name: 'Kelas 3B', grade_level: 3 },
            { id: 'c-4a', name: 'Kelas 4A', grade_level: 4 },
            { id: 'c-4b', name: 'Kelas 4B', grade_level: 4 },
            { id: 'c-5a', name: 'Kelas 5A', grade_level: 5 },
            { id: 'c-6a', name: 'Kelas 6A', grade_level: 6 },
        ];

        it('maps regular grades (1, 2, 4, 5) to matching section in next grade, marks grade 3 as rolling, and grade 6 as graduated', () => {
            const result = buildAutoClassPromotionMap(classes);

            expect(result.classMapping['c-1a']).toEqual({
                fromClassId: 'c-1a',
                toClassId: 'c-2a',
                mode: 'regular_promotion',
                grade: 1,
            });
            expect(result.classMapping['c-1b']?.toClassId).toBe('c-2b');
            expect(result.classMapping['c-2a']?.toClassId).toBe('c-3a');
            expect(result.classMapping['c-4a']?.toClassId).toBe('c-5a');
            expect(result.classMapping['c-5a']?.toClassId).toBe('c-6a');

            expect(result.classMapping['c-3a']?.mode).toBe('rolling_deliberation');
            expect(result.classMapping['c-3a']?.toClassId).toBeNull();

            expect(result.classMapping['c-6a']?.mode).toBe('graduation');
            expect(result.classMapping['c-6a']?.toClassId).toBeNull();

            expect(result.grade4TargetClasses.map(c => c.id)).toEqual(['c-4a', 'c-4b']);
        });
    });

    describe('generateBalancedGrade4Draft & computeGrade4LiveCounters', () => {
        const grade4Classes: PromotionClassItem[] = [
            { id: 'c-4a', name: 'Kelas 4A', grade_level: 4 },
            { id: 'c-4b', name: 'Kelas 4B', grade_level: 4 },
        ];

        const students: DeliberationStudentItem[] = [
            { id: 's1', name: 'Putra 1', gender: 'Laki-laki', fromClassId: 'c-3a', fromClassName: '3A', avgScore: 95, violationPoints: 0 },
            { id: 's2', name: 'Putra 2', gender: 'Laki-laki', fromClassId: 'c-3a', fromClassName: '3A', avgScore: 85, violationPoints: 10 },
            { id: 's3', name: 'Putra 3', gender: 'Laki-laki', fromClassId: 'c-3b', fromClassName: '3B', avgScore: 75, violationPoints: 0 },
            { id: 's4', name: 'Putra 4', gender: 'Laki-laki', fromClassId: 'c-3b', fromClassName: '3B', avgScore: 65, violationPoints: 5 },
            { id: 's5', name: 'Putri 1', gender: 'Perempuan', fromClassId: 'c-3a', fromClassName: '3A', avgScore: 92, violationPoints: 0 },
            { id: 's6', name: 'Putri 2', gender: 'Perempuan', fromClassId: 'c-3b', fromClassName: '3B', avgScore: 82, violationPoints: 0 },
        ];

        it('distributes male and female students evenly across Grade 4 classes with balanced scores', () => {
            const draft = generateBalancedGrade4Draft(students, grade4Classes);
            const counters = computeGrade4LiveCounters(students, draft, grade4Classes);

            expect(counters.unassignedCount).toBe(0);
            expect(counters.retainedCount).toBe(0);

            const stats4A = counters.byClassId['c-4a'];
            const stats4B = counters.byClassId['c-4b'];

            expect(stats4A.totalStudents).toBe(3);
            expect(stats4B.totalStudents).toBe(3);
            expect(stats4A.maleCount).toBe(2);
            expect(stats4B.maleCount).toBe(2);
            expect(stats4A.femaleCount).toBe(1);
            expect(stats4B.femaleCount).toBe(1);
        });

        it('counts unassigned and retained students accurately', () => {
            const partialAllocations: Record<string, string> = {
                s1: 'c-4a',
                s2: 'RETAINED',
            };
            const counters = computeGrade4LiveCounters(students, partialAllocations, grade4Classes);

            expect(counters.byClassId['c-4a'].totalStudents).toBe(1);
            expect(counters.byClassId['c-4a'].avgScore).toBe(95);
            expect(counters.retainedCount).toBe(1);
            expect(counters.unassignedCount).toBe(4);
        });
    });

    describe('period selection, graduation year, and validation guards', () => {
        const years2025To2026: PromotionAcademicYearOption[] = [
            {
                id: 'y-2526',
                name: '2025/2026',
                start_date: '2025-07-14',
                end_date: '2026-06-27',
                is_active: false,
                semesters: [
                    { id: 's-2526-1', academic_year_id: 'y-2526', name: 'Ganjil', semester_number: 1, start_date: '2025-07-14', end_date: '2025-12-31', is_active: false, is_locked: true },
                    { id: 's-2526-2', academic_year_id: 'y-2526', name: 'Genap', semester_number: 2, start_date: '2026-01-01', end_date: '2026-06-27', is_active: false, is_locked: true },
                ],
            },
            {
                id: 'y-2627',
                name: '2026/2027',
                start_date: '2026-07-01',
                end_date: '2027-06-30',
                is_active: true,
                semesters: [
                    { id: 's-2627-1', academic_year_id: 'y-2627', name: 'Ganjil', semester_number: 1, start_date: '2026-07-01', end_date: '2026-12-31', is_active: true, is_locked: false },
                    { id: 's-2627-2', academic_year_id: 'y-2627', name: 'Genap', semester_number: 2, start_date: '2027-01-01', end_date: '2027-06-30', is_active: false, is_locked: false },
                ],
            },
        ];

        const year2027: PromotionAcademicYearOption = {
            id: 'y-2728',
            name: '2027/2028',
            start_date: '2027-07-01',
            end_date: '2028-06-30',
            is_active: false,
            semesters: [
                { id: 's-2728-1', academic_year_id: 'y-2728', name: 'Ganjil', semester_number: 1, start_date: '2027-07-01', end_date: '2027-12-31', is_active: false, is_locked: false },
                { id: 's-2728-2', academic_year_id: 'y-2728', name: 'Genap', semester_number: 2, start_date: '2028-01-01', end_date: '2028-06-30', is_active: false, is_locked: false },
            ],
        };

        it('derives 4-digit graduation year from end_date or academic year label', () => {
            expect(deriveGraduationYear({ name: '2026/2027', end_date: '2027-06-30' })).toBe('2027');
            expect(deriveGraduationYear({ name: '2026/2027', end_date: '' })).toBe('2027');
            expect(deriveGraduationYear({ name: 'TA 2028', end_date: '' })).toBe('2028');
        });

        it('suggests the next Indonesian school year accurately', () => {
            expect(suggestNextAcademicYear(years2025To2026[1])).toEqual({
                name: '2027/2028',
                start_date: '2027-07-01',
                end_date: '2028-06-30',
            });
        });

        it('never falls back to source year when no newer target year exists', () => {
            const resolved = resolveDefaultPromotionPeriod(years2025To2026, 'y-2627', 's-2627-1');
            expect(resolved).toEqual({
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: '',
                toSemesterId: '',
            });
        });

        it('picks active source and earliest newer target Semester 1 when newer year exists', () => {
            const resolved = resolveDefaultPromotionPeriod(
                [...years2025To2026, year2027],
                'y-2627',
                's-2627-1'
            );
            expect(resolved).toEqual({
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: 'y-2728',
                toSemesterId: 's-2728-1',
            });
        });

        it('flags needsNewTargetYear and blocks execution when 2027/2028 has not been created', () => {
            const result = validatePromotionPeriodSelection({
                academicYears: years2025To2026,
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: '',
                toSemesterId: '',
                copyTeacherAssignments: true,
            });
            expect(result.isValid).toBe(false);
            expect(result.needsNewTargetYear).toBe(true);
            expect(result.suggestedNextYear?.name).toBe('2027/2028');
        });

        it('blocks when source and target academic years are identical or reversed', () => {
            const same = validatePromotionPeriodSelection({
                academicYears: years2025To2026,
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: 'y-2627',
                toSemesterId: 's-2627-2',
                copyTeacherAssignments: true,
            });
            expect(same.isValid).toBe(false);

            const older = validatePromotionPeriodSelection({
                academicYears: years2025To2026,
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: 'y-2526',
                toSemesterId: 's-2526-1',
                copyTeacherAssignments: true,
            });
            expect(older.isValid).toBe(false);
        });

        it('accepts a valid forward transition 2026/2027 -> 2027/2028 Sem 1', () => {
            const valid = validatePromotionPeriodSelection({
                academicYears: [...years2025To2026, year2027],
                fromAcademicYearId: 'y-2627',
                fromSemesterId: 's-2627-1',
                toAcademicYearId: 'y-2728',
                toSemesterId: 's-2728-1',
                copyTeacherAssignments: true,
            });
            expect(valid.isValid).toBe(true);
            expect(valid.errors).toEqual([]);
        });
    });

    describe('analyzePromotionPlanCoverage', () => {
        it('flags empty upper-grade targets like Kelas 5D as informational while blocking unmapped students', () => {
            const classes: PromotionClassItem[] = [
                { id: 'c-4a', name: 'Kelas 4A', grade_level: 4 },
                { id: 'c-5a', name: 'Kelas 5A', grade_level: 5 },
                { id: 'c-5d', name: 'Kelas 5D', grade_level: 5 },
                { id: 'c-6a', name: 'Kelas 6A', grade_level: 6 },
                { id: 'c-6d', name: 'Kelas 6D', grade_level: 6 },
            ];
            const autoMap = buildAutoClassPromotionMap(classes);
            const students = [
                { id: 's-4a', class_id: 'c-4a' },
                { id: 's-5a', class_id: 'c-5a' },
                { id: 's-5d', class_id: 'c-5d' },
                { id: 's-6a', class_id: 'c-6a' },
            ];

            const coverage = analyzePromotionPlanCoverage(classes, students, autoMap, {
                grade3Allocations: {},
                regularOverrides: {},
                excludedGraduationStudentIds: [],
                classTargetOverrides: {},
            });

            expect(coverage.hasBlockingIssues).toBe(false);
            expect(coverage.unmappedRegularStudentCount).toBe(0);
            expect(coverage.emptyTargetClasses.map(c => c.name)).toEqual(['Kelas 5D']);
        });

        it('blocks execution when a regular class has no target class and students are not retained', () => {
            const classes: PromotionClassItem[] = [
                { id: 'c-1a', name: 'Kelas 1A', grade_level: 1 },
                // No grade 2 classes exist
            ];
            const autoMap = buildAutoClassPromotionMap(classes);
            const students = [
                { id: 's-1', class_id: 'c-1a' },
                { id: 's-2', class_id: 'c-1a' },
            ];

            const blocked = analyzePromotionPlanCoverage(classes, students, autoMap, {
                grade3Allocations: {},
                regularOverrides: { 's-2': RETAINED_TARGET },
                excludedGraduationStudentIds: [],
                classTargetOverrides: {},
            });
            expect(blocked.hasBlockingIssues).toBe(true);
            expect(blocked.unmappedRegularStudentCount).toBe(1);
            expect(blocked.unmappedRegularClasses).toEqual([
                { classId: 'c-1a', className: 'Kelas 1A', studentCount: 1 },
            ]);
        });

        it('blocks execution when an active class has unrecognized grade_level', () => {
            const classes: PromotionClassItem[] = [
                { id: 'c-x', name: 'Rombel Khusus', grade_level: null },
            ];
            const autoMap = buildAutoClassPromotionMap(classes);
            const students = [{ id: 's-x', class_id: 'c-x' }];

            const coverage = analyzePromotionPlanCoverage(classes, students, autoMap, {
                grade3Allocations: {},
                regularOverrides: {},
                excludedGraduationStudentIds: [],
                classTargetOverrides: {},
            });
            expect(coverage.hasBlockingIssues).toBe(true);
            expect(coverage.unrecognizedStudentCount).toBe(1);
            expect(coverage.unrecognizedClasses[0]?.className).toBe('Rombel Khusus');
        });
    });
});

