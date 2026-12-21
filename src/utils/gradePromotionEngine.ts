export interface PromotionClassItem {
    id: string;
    name: string;
    grade_level?: number | null;
    wali_kelas_id?: string | null;
    user_id?: string | null;
}

export interface GradeInfo {
    grade: number | null;
    section: string;
}

export type PromotionMode = 'regular_promotion' | 'rolling_deliberation' | 'graduation' | 'unmapped';

export interface ClassPromotionRule {
    fromClassId: string;
    toClassId: string | null;
    mode: PromotionMode;
    grade: number | null;
}

export interface AutoClassPromotionMapResult {
    classMapping: Record<string, ClassPromotionRule>;
    classesByGrade: Record<number, PromotionClassItem[]>;
    grade3SourceClasses: PromotionClassItem[];
    grade4TargetClasses: PromotionClassItem[];
    grade6GraduationClasses: PromotionClassItem[];
}

export interface DeliberationStudentItem {
    id: string;
    name: string;
    nis?: string | null;
    gender: 'Laki-laki' | 'Perempuan' | string;
    fromClassId: string;
    fromClassName: string;
    avgScore: number | null;
    violationPoints: number;
}

export interface Grade4ClassCounter {
    classId: string;
    className: string;
    totalStudents: number;
    maleCount: number;
    femaleCount: number;
    avgScore: number | null;
    studentsWithViolationsCount: number;
}

export interface Grade4LiveCounterSummary {
    byClassId: Record<string, Grade4ClassCounter>;
    unassignedCount: number;
    retainedCount: number;
    totalGrade3Students: number;
}

export const RETAINED_TARGET = 'RETAINED';

const ROMAN_TO_GRADE: Record<string, number> = {
    VI: 6,
    V: 5,
    IV: 4,
    III: 3,
    II: 2,
    I: 1,
};

/**
 * Extracts numeric grade level (1..6) and class section identifier from class name or explicit grade_level.
 */
export function extractGradeInfo(className: string, explicitGradeLevel?: number | null): GradeInfo {
    const cleaned = className.trim();

    if (explicitGradeLevel && explicitGradeLevel >= 1 && explicitGradeLevel <= 6) {
        const withoutPrefix = cleaned
            .replace(/^(kelas|rombel|tingkat)\s*/i, '')
            .replace(new RegExp(`^${explicitGradeLevel}\\s*[-.]?\\s*`, 'i'), '')
            .trim()
            .toUpperCase();
        return {
            grade: explicitGradeLevel,
            section: withoutPrefix,
        };
    }

    const withoutKelas = cleaned.replace(/^(kelas|rombel|tingkat)\s*/i, '').trim();

    const digitMatch = withoutKelas.match(/^([1-6])(?:\s*[-.]?\s*([a-zA-Z0-9]+))?$/);
    if (digitMatch) {
        return {
            grade: Number(digitMatch[1]),
            section: (digitMatch[2] || '').trim().toUpperCase(),
        };
    }

    const romanMatch = withoutKelas.match(/^(VI|IV|V|III|II|I)(?:[\s\-.]+([a-zA-Z0-9]+))?$/i);
    if (romanMatch) {
        const romanKey = romanMatch[1].toUpperCase();
        return {
            grade: ROMAN_TO_GRADE[romanKey] ?? null,
            section: (romanMatch[2] || '').trim().toUpperCase(),
        };
    }

    const fallbackDigit = cleaned.match(/\b([1-6])\s*([A-Za-z])?\b/);
    if (fallbackDigit) {
        return {
            grade: Number(fallbackDigit[1]),
            section: (fallbackDigit[2] || '').trim().toUpperCase(),
        };
    }

    return { grade: null, section: cleaned.toUpperCase() };
}

/**
 * Builds automatic promotion mapping across all school classes:
 * - Grades 1, 2, 4, 5 -> matched to corresponding section in Grade + 1
 * - Grade 3 -> marked as 'rolling_deliberation' for Grade 4 placement
 * - Grade 6 -> marked as 'graduation' (Alumni)
 */
export function buildAutoClassPromotionMap(classes: PromotionClassItem[]): AutoClassPromotionMapResult {
    const classesByGrade: Record<number, PromotionClassItem[]> = {
        1: [],
        2: [],
        3: [],
        4: [],
        5: [],
        6: [],
    };

    const parsedMap = new Map<string, GradeInfo>();

    for (const cls of classes) {
        const info = extractGradeInfo(cls.name, cls.grade_level);
        parsedMap.set(cls.id, info);
        if (info.grade && info.grade >= 1 && info.grade <= 6) {
            classesByGrade[info.grade].push(cls);
        }
    }

    for (const grade of [1, 2, 3, 4, 5, 6]) {
        classesByGrade[grade].sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    const classMapping: Record<string, ClassPromotionRule> = {};

    for (const cls of classes) {
        const info = parsedMap.get(cls.id) || { grade: null, section: '' };
        const grade = info.grade;

        if (grade === 6) {
            classMapping[cls.id] = {
                fromClassId: cls.id,
                toClassId: null,
                mode: 'graduation',
                grade: 6,
            };
            continue;
        }

        if (grade === 3) {
            classMapping[cls.id] = {
                fromClassId: cls.id,
                toClassId: null,
                mode: 'rolling_deliberation',
                grade: 3,
            };
            continue;
        }

        if (grade === 1 || grade === 2 || grade === 4 || grade === 5) {
            const nextGradeClasses = classesByGrade[grade + 1] || [];
            let matchedTarget: PromotionClassItem | undefined;

            if (info.section) {
                matchedTarget = nextGradeClasses.find(target => {
                    const targetInfo = parsedMap.get(target.id);
                    return targetInfo?.section === info.section;
                });
            }

            if (!matchedTarget && nextGradeClasses.length === 1 && classesByGrade[grade].length === 1) {
                matchedTarget = nextGradeClasses[0];
            }

            if (!matchedTarget) {
                const sourceIdx = classesByGrade[grade].findIndex(c => c.id === cls.id);
                if (sourceIdx >= 0 && sourceIdx < nextGradeClasses.length) {
                    matchedTarget = nextGradeClasses[sourceIdx];
                }
            }

            classMapping[cls.id] = {
                fromClassId: cls.id,
                toClassId: matchedTarget ? matchedTarget.id : null,
                mode: 'regular_promotion',
                grade,
            };
            continue;
        }

        classMapping[cls.id] = {
            fromClassId: cls.id,
            toClassId: null,
            mode: 'unmapped',
            grade: null,
        };
    }

    return {
        classMapping,
        classesByGrade,
        grade3SourceClasses: classesByGrade[3],
        grade4TargetClasses: classesByGrade[4],
        grade6GraduationClasses: classesByGrade[6],
    };
}

/**
 * Generates an initial balanced draft for Grade 3 -> Grade 4 deliberation
 * using serpentine (snake) distribution per gender sorted by academic average.
 */
export function generateBalancedGrade4Draft(
    students: DeliberationStudentItem[],
    grade4Classes: PromotionClassItem[]
): Record<string, string> {
    if (grade4Classes.length === 0) return {};

    const allocations: Record<string, string> = {};
    const classCount = grade4Classes.length;

    const sortByScoreDesc = (a: DeliberationStudentItem, b: DeliberationStudentItem) => {
        const scoreA = a.avgScore ?? -1;
        const scoreB = b.avgScore ?? -1;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return a.name.localeCompare(b.name, 'id');
    };

    const males = students.filter(s => s.gender === 'Laki-laki').sort(sortByScoreDesc);
    const females = students.filter(s => s.gender !== 'Laki-laki').sort(sortByScoreDesc);

    const distributeSerpentine = (group: DeliberationStudentItem[], startReverse = false) => {
        group.forEach((student, index) => {
            const row = Math.floor(index / classCount);
            const col = index % classCount;
            const isReverseRow = startReverse ? row % 2 === 0 : row % 2 === 1;
            const targetIdx = isReverseRow ? classCount - 1 - col : col;
            allocations[student.id] = grade4Classes[targetIdx].id;
        });
    };

    distributeSerpentine(males, false);
    distributeSerpentine(females, true);

    return allocations;
}

/**
 * Computes real-time deliberation counters (total, L/P ratio, average academic score, and violation count)
 * for each Grade 4 target class.
 */
export function computeGrade4LiveCounters(
    grade3Students: DeliberationStudentItem[],
    allocations: Record<string, string>,
    grade4Classes: PromotionClassItem[]
): Grade4LiveCounterSummary {
    const byClassId: Record<string, Grade4ClassCounter> = {};
    const scoreAccumulators: Record<string, { sum: number; count: number }> = {};

    for (const cls of grade4Classes) {
        byClassId[cls.id] = {
            classId: cls.id,
            className: cls.name,
            totalStudents: 0,
            maleCount: 0,
            femaleCount: 0,
            avgScore: null,
            studentsWithViolationsCount: 0,
        };
        scoreAccumulators[cls.id] = { sum: 0, count: 0 };
    }

    let unassignedCount = 0;
    let retainedCount = 0;

    for (const student of grade3Students) {
        const targetId = allocations[student.id];

        if (!targetId) {
            unassignedCount++;
            continue;
        }

        if (targetId === RETAINED_TARGET) {
            retainedCount++;
            continue;
        }

        const bucket = byClassId[targetId];
        if (!bucket) {
            unassignedCount++;
            continue;
        }

        bucket.totalStudents++;
        if (student.gender === 'Laki-laki') {
            bucket.maleCount++;
        } else {
            bucket.femaleCount++;
        }

        if (student.violationPoints > 0) {
            bucket.studentsWithViolationsCount++;
        }

        if (typeof student.avgScore === 'number' && !Number.isNaN(student.avgScore)) {
            scoreAccumulators[targetId].sum += student.avgScore;
            scoreAccumulators[targetId].count += 1;
        }
    }

    for (const cls of grade4Classes) {
        const acc = scoreAccumulators[cls.id];
        if (acc && acc.count > 0) {
            byClassId[cls.id].avgScore = Math.round((acc.sum / acc.count) * 10) / 10;
        }
    }

    return {
        byClassId,
        unassignedCount,
        retainedCount,
        totalGrade3Students: grade3Students.length,
    };
}

export interface PromotionSemesterOption {
    id: string;
    academic_year_id: string | null;
    name: string;
    semester_number: number;
    start_date: string;
    end_date: string;
    is_active: boolean | null;
    is_locked: boolean | null;
}

export interface PromotionAcademicYearOption {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    is_active: boolean | null;
    semesters: PromotionSemesterOption[];
}

export interface SuggestedAcademicYear {
    name: string;
    start_date: string;
    end_date: string;
}

export interface PromotionPeriodSelection {
    fromAcademicYearId: string;
    fromSemesterId: string;
    toAcademicYearId: string;
    toSemesterId: string;
}

export interface PromotionPeriodValidationResult {
    isValid: boolean;
    errors: string[];
    needsNewTargetYear: boolean;
    suggestedNextYear: SuggestedAcademicYear | null;
    isSourceSemesterLocked: boolean;
    isTargetSemesterLocked: boolean;
}

/**
 * Derives a 4-digit calendar graduation year from an academic year record (e.g. 2026/2027 -> "2027").
 */
export function deriveGraduationYear(
    academicYear: Pick<PromotionAcademicYearOption, 'name' | 'end_date'> | null | undefined
): string {
    if (academicYear?.end_date) {
        const endYearMatch = academicYear.end_date.match(/^(\d{4})/);
        if (endYearMatch) return endYearMatch[1];
    }

    if (academicYear?.name) {
        const pairMatch = academicYear.name.match(/(\d{4})\s*[/-]\s*(\d{4})/);
        if (pairMatch) return pairMatch[2];
        const singleMatch = academicYear.name.match(/\b(\d{4})\b/);
        if (singleMatch) return singleMatch[1];
    }

    return String(new Date().getFullYear());
}

/**
 * Suggests the next Indonesian school academic year based on the source academic year.
 */
export function suggestNextAcademicYear(
    sourceYear: Pick<PromotionAcademicYearOption, 'name' | 'start_date' | 'end_date'> | null | undefined
): SuggestedAcademicYear | null {
    if (!sourceYear) return null;

    const gradYear = Number(deriveGraduationYear(sourceYear));
    if (!Number.isFinite(gradYear) || gradYear < 2000) return null;

    const nextStart = gradYear;
    const nextEnd = gradYear + 1;
    return {
        name: `${nextStart}/${nextEnd}`,
        start_date: `${nextStart}-07-01`,
        end_date: `${nextEnd}-06-30`,
    };
}

/**
 * Picks smart defaults for source (active year/semester) and target (earliest newer year, Semester 1).
 * Never silently falls back to setting target = source.
 */
export function resolveDefaultPromotionPeriod(
    academicYears: PromotionAcademicYearOption[],
    activeAcademicYearId?: string | null,
    activeSemesterId?: string | null
): PromotionPeriodSelection {
    if (academicYears.length === 0) {
        return {
            fromAcademicYearId: '',
            fromSemesterId: '',
            toAcademicYearId: '',
            toSemesterId: '',
        };
    }

    const sortedAsc = [...academicYears].sort((a, b) => a.start_date.localeCompare(b.start_date));
    const fromYear =
        sortedAsc.find(y => y.id === activeAcademicYearId) ||
        sortedAsc.find(y => y.is_active) ||
        sortedAsc[sortedAsc.length - 1];

    const fromSemesters = [...(fromYear.semesters || [])].sort(
        (a, b) => a.semester_number - b.semester_number
    );
    const fromSemester =
        fromSemesters.find(s => s.id === activeSemesterId) ||
        fromSemesters.find(s => s.is_active) ||
        fromSemesters[fromSemesters.length - 1] ||
        null;

    const newerYears = sortedAsc.filter(
        y => y.id !== fromYear.id && y.start_date > fromYear.start_date
    );
    const toYear = newerYears[0] || null;
    const toSemesters = toYear
        ? [...(toYear.semesters || [])].sort((a, b) => a.semester_number - b.semester_number)
        : [];
    const toSemester =
        toSemesters.find(s => s.semester_number === 1) || toSemesters[0] || null;

    return {
        fromAcademicYearId: fromYear.id,
        fromSemesterId: fromSemester?.id || '',
        toAcademicYearId: toYear?.id || '',
        toSemesterId: toSemester?.id || '',
    };
}

/**
 * Validates that source and target academic years/semesters are explicit, distinct, and chronologically valid.
 */
export function validatePromotionPeriodSelection(params: {
    academicYears: PromotionAcademicYearOption[];
    fromAcademicYearId: string;
    fromSemesterId: string;
    toAcademicYearId: string;
    toSemesterId: string;
    copyTeacherAssignments: boolean;
}): PromotionPeriodValidationResult {
    const errors: string[] = [];
    const fromYear = params.academicYears.find(y => y.id === params.fromAcademicYearId) || null;
    const toYear = params.academicYears.find(y => y.id === params.toAcademicYearId) || null;

    const newerYearsAvailable = fromYear
        ? params.academicYears.filter(y => y.id !== fromYear.id && y.start_date > fromYear.start_date)
        : [];
    const needsNewTargetYear = Boolean(fromYear) && newerYearsAvailable.length === 0;
    const suggestedNextYear = suggestNextAcademicYear(fromYear);

    if (!fromYear) {
        errors.push('Tahun ajaran sumber wajib dipilih.');
    }

    if (!toYear) {
        if (needsNewTargetYear && suggestedNextYear) {
            errors.push(
                `Tahun ajaran tujuan (${suggestedNextYear.name}) belum dibuat. Buat tahun ajaran baru terlebih dahulu sebelum menyimpan kenaikan kelas.`
            );
        } else {
            errors.push('Tahun ajaran tujuan wajib dipilih.');
        }
    } else if (fromYear) {
        if (fromYear.id === toYear.id) {
            errors.push('Tahun ajaran tujuan harus berbeda dari tahun ajaran sumber.');
        } else if (toYear.start_date <= fromYear.start_date) {
            errors.push(
                `Tahun ajaran tujuan (${toYear.name}) harus lebih baru daripada tahun ajaran sumber (${fromYear.name}).`
            );
        }
    }

    const fromSemester = fromYear?.semesters.find(s => s.id === params.fromSemesterId) || null;
    const toSemester = toYear?.semesters.find(s => s.id === params.toSemesterId) || null;

    if (fromYear && !fromSemester) {
        errors.push('Semester sumber wajib dipilih.');
    }

    if (toYear && !toSemester) {
        errors.push(
            `Semester tujuan untuk ${toYear.name} belum tersedia atau belum dipilih. Pastikan Semester Ganjil sudah dibuat.`
        );
    }

    if (fromSemester && toSemester && fromSemester.id === toSemester.id) {
        errors.push('Semester tujuan harus berbeda dari semester sumber.');
    }

    const isSourceSemesterLocked = Boolean(fromSemester?.is_locked);
    const isTargetSemesterLocked = Boolean(toSemester?.is_locked);

    if (isSourceSemesterLocked && fromSemester) {
        errors.push(
            `Semester sumber (${fromSemester.name}) sedang dikunci. Buka kunci semester terlebih dahulu sebelum mengeksekusi atau membatalkan kenaikan kelas.`
        );
    }

    if (isTargetSemesterLocked && toSemester) {
        errors.push(
            `Semester tujuan (${toSemester.name}) sedang dikunci. Buka kunci semester terlebih dahulu sebelum mengeksekusi atau membatalkan kenaikan kelas.`
        );
    }

    if (params.copyTeacherAssignments && (!fromSemester || !toSemester)) {
        errors.push('Semester sumber dan semester tujuan wajib dipilih untuk menyalin penugasan guru.');
    }

    return {
        isValid: errors.length === 0,
        errors,
        needsNewTargetYear,
        suggestedNextYear,
        isSourceSemesterLocked,
        isTargetSemesterLocked,
    };
}

export interface PromotionCoverageStudentInput {
    id: string;
    class_id: string;
}

export interface PromotionCoverageDraftInput {
    grade3Allocations: Record<string, string>;
    regularOverrides: Record<string, string>;
    excludedGraduationStudentIds: string[];
    classTargetOverrides: Record<string, string>;
}

export interface UnmappedClassIssue {
    classId: string;
    className: string;
    studentCount: number;
}

export interface InvalidGradeTargetIssue {
    classId: string;
    className: string;
    sourceGrade: number;
    targetClassId: string;
    targetClassName: string;
    targetGrade: number | null;
    expectedGrade: number;
}

export interface PromotionPlanCoverageResult {
    unmappedRegularClasses: UnmappedClassIssue[];
    unmappedRegularStudentCount: number;
    unrecognizedClasses: UnmappedClassIssue[];
    unrecognizedStudentCount: number;
    unassignedGrade3Count: number;
    emptyTargetClasses: PromotionClassItem[];
    invalidGradeTargets: InvalidGradeTargetIssue[];
    hasBlockingIssues: boolean;
}

/**
 * Analyzes whether every active student is mapped to a valid destination or explicitly retained,
 * and identifies upper-grade target classes that will receive zero incoming students (e.g. Kelas 5D).
 */
export function analyzePromotionPlanCoverage(
    classes: PromotionClassItem[],
    students: PromotionCoverageStudentInput[],
    autoMap: AutoClassPromotionMapResult,
    draft: PromotionCoverageDraftInput
): PromotionPlanCoverageResult {
    const classById = new Map(classes.map(c => [c.id, c]));
    const excludedGradSet = new Set(draft.excludedGraduationStudentIds || []);

    const unmappedRegularByClass = new Map<string, number>();
    const unrecognizedByClass = new Map<string, number>();
    const incomingCountByClass = new Map<string, number>();
    const invalidGradeTargetByClass = new Map<string, InvalidGradeTargetIssue>();
    let unassignedGrade3Count = 0;

    for (const student of students) {
        const fromClass = classById.get(student.class_id);
        if (!fromClass) continue;

        const rule = autoMap.classMapping[student.class_id];
        const grade = rule?.grade ?? extractGradeInfo(fromClass.name, fromClass.grade_level).grade;

        if (grade === 6) {
            if (excludedGradSet.has(student.id)) {
                incomingCountByClass.set(fromClass.id, (incomingCountByClass.get(fromClass.id) || 0) + 1);
            }
            continue;
        }

        if (grade === 3) {
            const targetId = draft.grade3Allocations[student.id];
            if (!targetId) {
                unassignedGrade3Count++;
                continue;
            }
            if (targetId === RETAINED_TARGET) {
                incomingCountByClass.set(fromClass.id, (incomingCountByClass.get(fromClass.id) || 0) + 1);
                continue;
            }
            if (!classById.has(targetId)) {
                unassignedGrade3Count++;
                continue;
            }
            incomingCountByClass.set(targetId, (incomingCountByClass.get(targetId) || 0) + 1);
            continue;
        }

        if (grade === 1 || grade === 2 || grade === 4 || grade === 5) {
            const studentOverride = draft.regularOverrides[student.id];
            if (studentOverride === RETAINED_TARGET) {
                incomingCountByClass.set(fromClass.id, (incomingCountByClass.get(fromClass.id) || 0) + 1);
                continue;
            }

            const effectiveTargetId =
                studentOverride ??
                draft.classTargetOverrides[fromClass.id] ??
                rule?.toClassId ??
                null;

            if (!effectiveTargetId || !classById.has(effectiveTargetId)) {
                unmappedRegularByClass.set(
                    fromClass.id,
                    (unmappedRegularByClass.get(fromClass.id) || 0) + 1
                );
                continue;
            }

            const targetClass = classById.get(effectiveTargetId)!;
            const targetGrade =
                autoMap.classMapping[targetClass.id]?.grade ??
                extractGradeInfo(targetClass.name, targetClass.grade_level).grade;
            const expectedGrade = grade + 1;
            if (targetGrade !== expectedGrade && !invalidGradeTargetByClass.has(fromClass.id)) {
                invalidGradeTargetByClass.set(fromClass.id, {
                    classId: fromClass.id,
                    className: fromClass.name,
                    sourceGrade: grade,
                    targetClassId: targetClass.id,
                    targetClassName: targetClass.name,
                    targetGrade,
                    expectedGrade,
                });
            }

            incomingCountByClass.set(
                effectiveTargetId,
                (incomingCountByClass.get(effectiveTargetId) || 0) + 1
            );
            continue;
        }

        unrecognizedByClass.set(fromClass.id, (unrecognizedByClass.get(fromClass.id) || 0) + 1);
    }

    const unmappedRegularClasses: UnmappedClassIssue[] = [];
    let unmappedRegularStudentCount = 0;
    for (const [classId, studentCount] of unmappedRegularByClass.entries()) {
        unmappedRegularClasses.push({
            classId,
            className: classById.get(classId)?.name || classId,
            studentCount,
        });
        unmappedRegularStudentCount += studentCount;
    }

    const unrecognizedClasses: UnmappedClassIssue[] = [];
    let unrecognizedStudentCount = 0;
    for (const [classId, studentCount] of unrecognizedByClass.entries()) {
        unrecognizedClasses.push({
            classId,
            className: classById.get(classId)?.name || classId,
            studentCount,
        });
        unrecognizedStudentCount += studentCount;
    }

    // Classes in grades 2, 3, 5, 6 that receive zero incoming students after promotion
    // (Grade 1 is always filled by new PPDB students; Grade 4 is handled in Step 3 deliberation)
    const emptyTargetClasses = classes.filter(cls => {
        const grade = autoMap.classMapping[cls.id]?.grade ?? extractGradeInfo(cls.name, cls.grade_level).grade;
        if (grade !== 2 && grade !== 3 && grade !== 5 && grade !== 6) return false;
        return (incomingCountByClass.get(cls.id) || 0) === 0;
    });

    const invalidGradeTargets = Array.from(invalidGradeTargetByClass.values());

    return {
        unmappedRegularClasses,
        unmappedRegularStudentCount,
        unrecognizedClasses,
        unrecognizedStudentCount,
        unassignedGrade3Count,
        emptyTargetClasses,
        invalidGradeTargets,
        hasBlockingIssues:
            unmappedRegularStudentCount > 0 ||
            unrecognizedStudentCount > 0 ||
            unassignedGrade3Count > 0,
    };
}

