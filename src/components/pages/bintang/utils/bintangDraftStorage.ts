import type { EvaluationFormData } from '../hooks/useBintangEvaluation';
import type { BintangGrade } from '../../../../services/bintangService';

const DRAFT_PREFIX = 'bintang_eval_draft_v1:';
const VALID_GRADES = new Set<BintangGrade>(['A', 'B', 'C', 'D']);
const MAX_DRAFT_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export interface StoredBintangDraft {
  data: EvaluationFormData;
  savedAt: number;
}

export interface BintangDraftScope {
  classId?: string | null;
  userId?: string | null;
}

export function getBintangDraftKey(
  month: string,
  studentId: string,
  scope?: BintangDraftScope
): string {
  const userPart = scope?.userId ? `:u:${scope.userId}` : '';
  const classPart = scope?.classId ? `:c:${scope.classId}` : '';
  return `${DRAFT_PREFIX}${month}:${studentId}${userPart}${classPart}`;
}

function isValidGrade(value: unknown): value is BintangGrade {
  return typeof value === 'string' && VALID_GRADES.has(value as BintangGrade);
}

export function loadBintangDraft(
  month: string,
  studentId: string,
  scope?: BintangDraftScope
): StoredBintangDraft | null {
  if (!month || !studentId || typeof window === 'undefined') return null;
  try {
    const key = getBintangDraftKey(month, studentId, scope);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredBintangDraft> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.data ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt)
    ) {
      return null;
    }

    if (Date.now() - parsed.savedAt > MAX_DRAFT_AGE_MS) {
      window.localStorage.removeItem(key);
      return null;
    }

    const d = parsed.data as Partial<EvaluationFormData>;
    if (!isValidGrade(d.adab_score) || !isValidGrade(d.kedisiplinan_score) || !isValidGrade(d.kerapian_score)) {
      return null;
    }

    return {
      savedAt: parsed.savedAt,
      data: {
        adab_score: d.adab_score,
        kedisiplinan_score: d.kedisiplinan_score,
        kerapian_score: d.kerapian_score,
        adab_notes: typeof d.adab_notes === 'string' ? d.adab_notes : '',
        kedisiplinan_notes: typeof d.kedisiplinan_notes === 'string' ? d.kedisiplinan_notes : '',
        kerapian_notes: typeof d.kerapian_notes === 'string' ? d.kerapian_notes : '',
        catatan_wali: typeof d.catatan_wali === 'string' ? d.catatan_wali : '',
        manual_aspects: Array.isArray(d.manual_aspects)
          ? d.manual_aspects.filter((x): x is string => typeof x === 'string')
          : [],
      },
    };
  } catch {
    return null;
  }
}

export function saveBintangDraft(
  month: string,
  studentId: string,
  data: EvaluationFormData,
  scope?: BintangDraftScope
): number | null {
  if (!month || !studentId || typeof window === 'undefined') return null;
  try {
    const savedAt = Date.now();
    const payload: StoredBintangDraft = { data, savedAt };
    window.localStorage.setItem(getBintangDraftKey(month, studentId, scope), JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

export function clearBintangDraft(
  month: string,
  studentId: string,
  scope?: BintangDraftScope
): void {
  if (!month || !studentId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getBintangDraftKey(month, studentId, scope));
  } catch {
    // Ignore storage cleanup failures
  }
}

function areStringArraysEqual(a?: string[], b?: string[]): boolean {
  const normA = Array.from(new Set(Array.isArray(a) ? a : [])).sort();
  const normB = Array.from(new Set(Array.isArray(b) ? b : [])).sort();
  if (normA.length !== normB.length) return false;
  return normA.every((val, idx) => val === normB[idx]);
}

export function isDraftDifferentFromBase(draft: EvaluationFormData, base: EvaluationFormData): boolean {
  return (
    draft.adab_score !== base.adab_score ||
    draft.kedisiplinan_score !== base.kedisiplinan_score ||
    draft.kerapian_score !== base.kerapian_score ||
    draft.adab_notes !== base.adab_notes ||
    draft.kedisiplinan_notes !== base.kedisiplinan_notes ||
    draft.kerapian_notes !== base.kerapian_notes ||
    draft.catatan_wali !== base.catatan_wali ||
    !areStringArraysEqual(draft.manual_aspects, base.manual_aspects)
  );
}
