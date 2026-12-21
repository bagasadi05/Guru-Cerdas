import type { QueryClient } from '@tanstack/react-query';
import type {
    Extracurricular,
    EnrollmentView,
    ExtracurricularGrade,
} from '../../types';
import type {
    GradeDraft,
    AttendanceExportPeriodConfig,
} from '../../extracurricularUtils';

export interface AutoTableDoc {
    lastAutoTable?: { finalY: number };
}

export interface ExportAttendanceOptions extends AttendanceExportPeriodConfig {
    selectedExtracurricular: Extracurricular;
    selectedDate?: string;
    enrollments: EnrollmentView[];
    queryClient: QueryClient;
    schoolName?: string;
    city?: string;
}

export interface ExportGradesOptions {
    selectedExtracurricular: Extracurricular;
    activeSemester: { name: string; semester_number: number } | null;
    enrollments: EnrollmentView[];
    gradesMap: Record<string, ExtracurricularGrade>;
    gradeDrafts: Record<string, GradeDraft>;
    schoolName?: string;
    city?: string;
    academicYear?: string;
    semesterLabel?: string;
}

export const DEFAULT_SCHOOL_NAME = 'Sekolah';

/**
 * Neutralizes spreadsheet formula injection by prefixing cells starting with
 * =, +, -, @, tab, or CR with an apostrophe (preserving literal '-' placeholder).
 */
export function sanitizeExcelText(value: unknown): string {
    const str = value === null || value === undefined ? '' : String(value);
    if (!str || str === '-') return str;
    if (/^[=+\-@\t\r]/.test(str)) {
        return `'${str}`;
    }
    // Also neutralize strings with leading spaces followed by formula triggers (e.g. " =SUM(A1)")
    const trimmedStart = str.trimStart();
    if (trimmedStart !== str && trimmedStart !== '-' && /^[=+\-@\t\r]/.test(trimmedStart)) {
        return `'${str}`;
    }
    return str;
}

/**
 * Sanitizes filename segments globally to safe characters [a-zA-Z0-9_-].
 */
export function sanitizeFileNamePart(value: string | null | undefined, fallback = 'Ekskul'): string {
    const cleaned = (value || '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
}

/**
 * Sanitizes Excel worksheet names by stripping illegal chars (\ / ? * : [ ] ')
 * and enforcing the 31-character Excel limit.
 */
export function sanitizeWorksheetName(value: string | null | undefined, fallback = 'Sheet'): string {
    const cleaned = (value || '')
        .replace(/[\\/?*:[\]']/g, '')
        .trim()
        .slice(0, 31)
        .trim();
    return cleaned || fallback;
}

/**
 * Resolves default Indonesian academic year using the July-June boundary.
 * Months July-December (7-12) -> year / year+1; January-June (1-6) -> year-1 / year.
 */
export function resolveDefaultAcademicYear(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month1 = date.getMonth() + 1;
    return month1 >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

/**
 * Resolves default semester label from activeSemester, falling back to July-June boundary.
 */
export function resolveDefaultSemesterLabel(
    activeSemester: { name: string; semester_number: number } | null | undefined,
    date: Date = new Date()
): string {
    if (activeSemester) {
        return `${activeSemester.name} (Semester ${activeSemester.semester_number})`;
    }
    return date.getMonth() + 1 >= 7 ? 'Semester Ganjil' : 'Semester Genap';
}

/**
 * Safely parses numeric scores supporting Indonesian comma decimals and guarding against NaN.
 */
export function parseScoreValue(raw: string | number | null | undefined): number | '-' {
    if (raw === null || raw === undefined) return '-';
    if (typeof raw === 'number') {
        return Number.isFinite(raw) ? raw : '-';
    }
    const normalized = raw.trim().replace(',', '.');
    if (!normalized) return '-';
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : '-';
}

/**
 * Normalizes attendance status casing for consistent matching across exports.
 */
export function normalizeAttendanceStatus(
    raw: string | null | undefined
): 'hadir' | 'sakit' | 'izin' | 'alpha' | 'libur' | '' {
    const lower = (raw || '').trim().toLowerCase();
    if (lower === 'hadir') return 'hadir';
    if (lower === 'sakit') return 'sakit';
    if (lower === 'izin') return 'izin';
    if (lower === 'alpha' || lower === 'alpa') return 'alpha';
    if (lower === 'libur') return 'libur';
    return '';
}

/**
 * Formats the signature date line cleanly using an optional city name.
 */
export function formatSignatureDateLine(city: string | undefined, printDateStr: string): string {
    const cleanCity = (city || '').trim();
    return cleanCity ? `${cleanCity}, ${printDateStr}` : printDateStr;
}

