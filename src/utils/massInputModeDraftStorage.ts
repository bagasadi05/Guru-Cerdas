/**
 * Device-local drafts for non-grade Mass Input modes (quiz, attitude, violation).
 *
 * Mirrors `subjectGradeDraftStorage.ts`: drafts are stored per user account with a
 * 7-day TTL so switching tabs or accidental reloads never lose selected students
 * or typed notes, and logout wipes every account's drafts on shared devices.
 */

export type DraftableMassInputMode = 'quiz' | 'attitude' | 'violation';

export interface QuizModeDraft {
    mode: 'quiz';
    selectedClass: string;
    quizInfo: {
        name: string;
        category?: string;
        subject: string;
        date: string;
        points: number;
        max_points: number;
    };
    selectedStudentIds: string[];
    savedAt?: string;
}

export interface AttitudeModeDraft {
    mode: 'attitude';
    selectedClass: string;
    attitudeDate: string;
    attitudeCategory: string;
    attitudeName: string;
    attitudePoints: number;
    attitudeNotes: string;
    selectedStudentIds: string[];
    savedAt?: string;
}

export interface ViolationModeDraft {
    mode: 'violation';
    selectedClass: string;
    selectedViolationCode: string;
    violationDate: string;
    violationNotes: string;
    selectedStudentIds: string[];
    savedAt?: string;
}

export type MassInputModeDraft = QuizModeDraft | AttitudeModeDraft | ViolationModeDraft;

interface ModeDraftStore {
    last?: DraftableMassInputMode;
    drafts: Partial<Record<DraftableMassInputMode, MassInputModeDraft>>;
}

const MODE_DRAFT_PREFIX = 'guru_cerdas_mass_input_mode_draft';
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const storeKey = (userId: string) => `${MODE_DRAFT_PREFIX}:${userId}`;

const hasNonEmptyText = (value: unknown): boolean =>
    typeof value === 'string' && value.trim().length > 0;

const isQuotaExceededError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false;
    const err = error as { name?: string; code?: number };
    return (
        err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014
    );
};

const parseSavedAtMs = (savedAt?: unknown): number => {
    if (typeof savedAt !== 'string') return 0;
    const ms = Date.parse(savedAt);
    return Number.isNaN(ms) ? 0 : ms;
};

export function isDraftableMassInputMode(mode: string | null | undefined): mode is DraftableMassInputMode {
    return mode === 'quiz' || mode === 'attitude' || mode === 'violation';
}

export function hasMeaningfulModeDraft(draft: MassInputModeDraft | null | undefined): boolean {
    if (!draft || typeof draft !== 'object') return false;
    if (Array.isArray(draft.selectedStudentIds) && draft.selectedStudentIds.length > 0) {
        return true;
    }
    if (draft.mode === 'attitude' && hasNonEmptyText(draft.selectedClass) && hasNonEmptyText(draft.attitudeNotes)) {
        return true;
    }
    if (
        draft.mode === 'violation' &&
        hasNonEmptyText(draft.selectedClass) &&
        (hasNonEmptyText(draft.violationNotes) || hasNonEmptyText(draft.selectedViolationCode))
    ) {
        return true;
    }
    return false;
}

const isFresh = (draft: MassInputModeDraft, now: number): boolean => {
    if (typeof draft.savedAt !== 'string' || draft.savedAt.trim().length === 0) return false;
    const savedAtMs = Date.parse(draft.savedAt);
    if (Number.isNaN(savedAtMs)) return false;
    const age = now - savedAtMs;
    return !Number.isNaN(age) && age < DRAFT_MAX_AGE_MS;
};

function readStore(userId: string): ModeDraftStore {
    const key = storeKey(userId);
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return { drafts: {} };
        const parsed = JSON.parse(raw) as ModeDraftStore | null;
        if (!parsed || typeof parsed !== 'object' || !parsed.drafts || typeof parsed.drafts !== 'object') {
            localStorage.removeItem(key);
            return { drafts: {} };
        }
        const store: ModeDraftStore = parsed;

        const now = Date.now();
        for (const modeKey of ['quiz', 'attitude', 'violation'] as const) {
            const draft = store.drafts[modeKey];
            if (draft && !isFresh(draft, now)) {
                delete store.drafts[modeKey];
            }
        }
        if (store.last && !store.drafts[store.last]) {
            delete store.last;
        }
        return store;
    } catch {
        try {
            localStorage.removeItem(key);
        } catch {
            // Storage unavailable
        }
        return { drafts: {} };
    }
}

function writeStore(userId: string, store: ModeDraftStore): void {
    const key = storeKey(userId);
    try {
        if (Object.keys(store.drafts).length === 0) {
            localStorage.removeItem(key);
            return;
        }
        const serialized = JSON.stringify(store);
        try {
            localStorage.setItem(key, serialized);
        } catch (error) {
            if (isQuotaExceededError(error)) {
                // Evict drafts belonging to other accounts first, then retry once
                try {
                    const otherKeys: string[] = [];
                    for (let i = 0; i < localStorage.length; i++) {
                        const existingKey = localStorage.key(i);
                        if (existingKey?.startsWith(`${MODE_DRAFT_PREFIX}:`) && existingKey !== key) {
                            otherKeys.push(existingKey);
                        }
                    }
                    otherKeys.forEach(k => localStorage.removeItem(k));
                    localStorage.setItem(key, serialized);
                } catch {
                    // Retry with only the most recently edited mode draft
                    if (store.last && store.drafts[store.last]) {
                        try {
                            const minimalStore: ModeDraftStore = {
                                last: store.last,
                                drafts: { [store.last]: store.drafts[store.last] },
                            };
                            localStorage.setItem(key, JSON.stringify(minimalStore));
                        } catch {
                            // Still exceeds quota; fail safely without crashing UI
                        }
                    }
                }
                return;
            }
            console.error('Failed to save mass input mode draft:', error);
        }
    } catch (error) {
        console.error('Failed to save mass input mode draft:', error);
    }
}

export function readMassInputModeDraft<M extends DraftableMassInputMode>(
    userId: string | null | undefined,
    mode: M,
): Extract<MassInputModeDraft, { mode: M }> | null {
    if (!userId) return null;
    const draft = readStore(userId).drafts[mode];
    if (!draft || draft.mode !== mode) return null;
    return draft as Extract<MassInputModeDraft, { mode: M }>;
}

export function readLatestMassInputModeDraft(userId: string | null | undefined): MassInputModeDraft | null {
    if (!userId) return null;
    const store = readStore(userId);
    if (store.last && store.drafts[store.last]) {
        const latest = store.drafts[store.last] ?? null;
        return hasMeaningfulModeDraft(latest) ? latest : null;
    }
    const candidates = Object.values(store.drafts).filter((d): d is MassInputModeDraft => hasMeaningfulModeDraft(d));
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => parseSavedAtMs(b.savedAt) - parseSavedAtMs(a.savedAt));
    return candidates[0];
}

export function writeMassInputModeDraft(
    userId: string | null | undefined,
    draft: MassInputModeDraft,
): void {
    if (!userId) return;
    if (!hasMeaningfulModeDraft(draft)) {
        removeMassInputModeDraft(userId, draft.mode);
        return;
    }
    const store = readStore(userId);
    store.drafts[draft.mode] = {
        ...draft,
        savedAt: draft.savedAt ?? new Date().toISOString(),
    };
    store.last = draft.mode;
    writeStore(userId, store);
}

export function removeMassInputModeDraft(
    userId: string | null | undefined,
    mode: DraftableMassInputMode,
): void {
    if (!userId) return;
    const store = readStore(userId);
    if (!store.drafts[mode]) return;
    delete store.drafts[mode];
    if (store.last === mode) {
        const remaining = Object.values(store.drafts).filter((d): d is MassInputModeDraft => Boolean(d));
        remaining.sort((a, b) => parseSavedAtMs(b.savedAt) - parseSavedAtMs(a.savedAt));
        store.last = remaining[0]?.mode;
    }
    writeStore(userId, store);
}

/** Removes every account's mode drafts from this device. Called on logout. */
export function clearAllMassInputModeDrafts(): void {
    try {
        const keys: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(`${MODE_DRAFT_PREFIX}:`)) keys.push(key);
        }
        keys.forEach(key => localStorage.removeItem(key));
    } catch {
        // Storage unavailable (private mode); nothing was persisted either.
    }
}
