export const SEVERITY_LEVELS = {
    ringan: { label: 'Ringan', color: 'yellow', points: '1-10', icon: '⚠️', bgClass: 'bg-yellow-50 dark:bg-yellow-900/20', textClass: 'text-yellow-700 dark:text-yellow-400', borderClass: 'border-yellow-200 dark:border-yellow-800' },
    sedang: { label: 'Sedang', color: 'orange', points: '11-25', icon: '🔶', bgClass: 'bg-orange-50 dark:bg-orange-900/20', textClass: 'text-orange-700 dark:text-orange-400', borderClass: 'border-orange-200 dark:border-orange-800' },
    berat: { label: 'Berat', color: 'red', points: '26+', icon: '🔴', bgClass: 'bg-red-50 dark:bg-red-900/20', textClass: 'text-red-700 dark:text-red-400', borderClass: 'border-red-200 dark:border-red-800' },
} as const;

export type SeverityLevel = keyof typeof SEVERITY_LEVELS;

const INDONESIAN_MONTH_NAMES = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
] as const;

export interface ViolationMonthOption {
    value: string;
    label: string;
    count: number;
    isCurrentMonth: boolean;
}

/**
 * Extracts a `YYYY-MM` month key from a date string (`YYYY-MM-DD` or ISO datetime).
 */
export function getViolationMonthKey(dateStr: string | null | undefined): string | null {
    if (!dateStr) return null;
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})/);
    if (!match) return null;
    const monthNum = Number(match[2]);
    if (monthNum < 1 || monthNum > 12) return null;
    return `${match[1]}-${match[2]}`;
}

/**
 * Formats a `YYYY-MM` key into Indonesian month + year label (e.g. "2026-12" -> "Desember 2026").
 */
export function formatViolationMonthLabel(monthKey: string): string {
    const match = monthKey.match(/^(\d{4})-(\d{2})$/);
    if (!match) return monthKey;
    const monthIdx = Number(match[2]) - 1;
    const monthName = INDONESIAN_MONTH_NAMES[monthIdx];
    return monthName ? `${monthName} ${match[1]}` : monthKey;
}

/**
 * Enumerates `YYYY-MM` keys between two ISO dates inclusive (capped at 24 months for safety).
 */
function enumerateSemesterMonths(startDate: string, endDate: string): string[] {
    const startKey = getViolationMonthKey(startDate);
    const endKey = getViolationMonthKey(endDate);
    if (!startKey || !endKey || startKey > endKey) return [];

    let [year, month] = startKey.split('-').map(Number);
    const [endYear, endMonth] = endKey.split('-').map(Number);
    const result: string[] = [];

    for (let i = 0; i < 24; i++) {
        result.push(`${year}-${String(month).padStart(2, '0')}`);
        if (year === endYear && month === endMonth) break;
        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }

    return result;
}

/**
 * Builds descending month filter options combining semester span, existing violation dates, and current WIB month.
 */
export function buildViolationMonthOptions(params: {
    violations: Array<{ date: string }>;
    semesterRange?: { start_date: string; end_date: string } | null;
    currentMonth: string;
}): ViolationMonthOption[] {
    const countsByMonth = new Map<string, number>();
    const monthKeys = new Set<string>();

    if (params.semesterRange) {
        for (const key of enumerateSemesterMonths(
            params.semesterRange.start_date,
            params.semesterRange.end_date
        )) {
            monthKeys.add(key);
        }
    } else if (getViolationMonthKey(params.currentMonth)) {
        monthKeys.add(params.currentMonth);
    }

    for (const v of params.violations) {
        const key = getViolationMonthKey(v.date);
        if (!key) continue;
        monthKeys.add(key);
        countsByMonth.set(key, (countsByMonth.get(key) || 0) + 1);
    }

    // Ensure current WIB month is present if it falls inside the selected semester or if list is empty
    if (
        getViolationMonthKey(params.currentMonth) &&
        (!params.semesterRange ||
            (params.currentMonth >= (getViolationMonthKey(params.semesterRange.start_date) || '') &&
                params.currentMonth <= (getViolationMonthKey(params.semesterRange.end_date) || '')) ||
            monthKeys.size === 0)
    ) {
        monthKeys.add(params.currentMonth);
    }

    return Array.from(monthKeys)
        .sort((a, b) => b.localeCompare(a))
        .map(key => {
            const count = countsByMonth.get(key) || 0;
            const isCurrentMonth = key === params.currentMonth;
            const baseLabel = formatViolationMonthLabel(key);
            const suffixParts: string[] = [];
            if (isCurrentMonth) suffixParts.push('Bulan Ini');
            if (count > 0) suffixParts.push(`${count}`);
            const label =
                suffixParts.length > 0 ? `${baseLabel} (${suffixParts.join(' • ')})` : baseLabel;

            return {
                value: key,
                label,
                count,
                isCurrentMonth,
            };
        });
}

/**
 * Filters violations by month (`'all'` or `'YYYY-MM'`) and severity (`'all'` or SeverityLevel), sorted newest first.
 */
export function filterViolationsByPeriodAndSeverity<
    T extends { date: string; severity?: string | null },
>(
    violations: T[],
    filters: {
        monthFilter: string;
        severityFilter: SeverityLevel | 'all';
    }
): {
    periodViolations: T[];
    filteredViolations: T[];
} {
    const sorted = [...violations].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    const periodViolations =
        filters.monthFilter === 'all'
            ? sorted
            : sorted.filter(v => getViolationMonthKey(v.date) === filters.monthFilter);

    const filteredViolations =
        filters.severityFilter === 'all'
            ? periodViolations
            : periodViolations.filter(v => v.severity === filters.severityFilter);

    return { periodViolations, filteredViolations };
}

