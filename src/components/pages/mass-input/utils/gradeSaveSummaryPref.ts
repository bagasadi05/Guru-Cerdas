export const SKIP_GRADE_SAVE_SUMMARY_KEY = 'guru_cerdas_skip_grade_save_summary';

export function shouldSkipGradeSaveSummary(): boolean {
    try {
        return localStorage.getItem(SKIP_GRADE_SAVE_SUMMARY_KEY) === '1';
    } catch {
        return false;
    }
}

export function setSkipGradeSaveSummary(skip: boolean): void {
    try {
        if (skip) {
            localStorage.setItem(SKIP_GRADE_SAVE_SUMMARY_KEY, '1');
        } else {
            localStorage.removeItem(SKIP_GRADE_SAVE_SUMMARY_KEY);
        }
    } catch {
        // Storage unavailable
    }
}
