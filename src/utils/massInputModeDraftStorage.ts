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

export function isDraftableMassInputMode(mode: string | null | undefined): mode is DraftableMassInputMode {
    return mode === 'quiz' || mode === 'attitude' || mode === 'violation';
}

export function hasMeaningfulModeDraft(draft: MassInputModeDraft | null | undefined): boolean {
    if (!draft) return false;
    if (Array.isArray(draft.selectedStudentIds) && draft.selectedStudentIds.length > 0) {
        return true;
    }
    if (draft.mode === 'attitude' && draft.selectedClass && draft.attitudeNotes.trim().length > 0) {
        return true;
    }
    if (draft.mode === 'violation' && draft.selectedClass && (draft.violationNotes.trim().length > 0 || draft.selectedViolationCode.trim().length > 0)) {
        return true;
    }
    return false;
}

const isFresh = (draft: MassInputModeDraft, now: number): boolean => {
    if (!draft.savedAt) return true;
    const age = now - Date.parse(draft.savedAt);
    return Number.isNaN(age) || age < DRAFT_MAX_AGE_MS;
};

function readStore(userId: string): ModeDraftStore {
    try {
        const raw = localStorage.getItem(storeKey(userId));
        const parsed = raw ? (JSON.parse(raw) as ModeDraftStore) : null;
        const store: ModeDraftStore = parsed && typeof parsed === 'object' && parsed.drafts
            ? parsed
            : { drafts: {} };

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
        return { drafts: {} };
    }
}

function writeStore(userId: string, store: ModeDraftStore): void {
    try {
        if (Object.keys(store.drafts).length === 0) {
            localStorage.removeItem(storeKey(userId));
        } else {
            localStorage.setItem(storeKey(userId), JSON.stringify(store));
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
    candidates.sort((a, b) => Date.parse(b.savedAt || '0') - Date.parse(a.savedAt || '0'));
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
        remaining.sort((a, b) => Date.parse(b.savedAt || '0') - Date.parse(a.savedAt || '0'));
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
