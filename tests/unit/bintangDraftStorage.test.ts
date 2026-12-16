import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearBintangDraft,
  getBintangDraftKey,
  isDraftDifferentFromBase,
  loadBintangDraft,
  saveBintangDraft,
} from '../../src/components/pages/bintang/utils/bintangDraftStorage';
import type { EvaluationFormData } from '../../src/components/pages/bintang/hooks/useBintangEvaluation';

const sampleBase: EvaluationFormData = {
  adab_score: 'A',
  kedisiplinan_score: 'A',
  kerapian_score: 'A',
  adab_notes: 'Sangat baik',
  kedisiplinan_notes: 'Tertib',
  kerapian_notes: 'Rapi',
  catatan_wali: 'Pertahankan prestasinya.',
  manual_aspects: [],
};

describe('bintangDraftStorage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('saves, loads, and clears a draft keyed by month and studentId', () => {
    const edited: EvaluationFormData = {
      ...sampleBase,
      kedisiplinan_score: 'B',
      catatan_wali: 'Perlu datang lebih tepat waktu.',
      manual_aspects: ['KEDISIPLINAN', 'CUSTOM_CATATAN_WALI'],
    };

    const savedAt = saveBintangDraft('2026-12', 'stu-1', edited);
    expect(typeof savedAt).toBe('number');

    const loaded = loadBintangDraft('2026-12', 'stu-1');
    expect(loaded).not.toBeNull();
    expect(loaded?.data).toEqual(edited);
    expect(isDraftDifferentFromBase(loaded!.data, sampleBase)).toBe(true);

    clearBintangDraft('2026-12', 'stu-1');
    expect(loadBintangDraft('2026-12', 'stu-1')).toBeNull();
  });

  it('rejects malformed or invalid-grade payloads in localStorage', () => {
    window.localStorage.setItem(getBintangDraftKey('2026-12', 'stu-bad'), '{invalid-json');
    expect(loadBintangDraft('2026-12', 'stu-bad')).toBeNull();

    window.localStorage.setItem(
      getBintangDraftKey('2026-12', 'stu-bad-grade'),
      JSON.stringify({
        savedAt: Date.now(),
        data: { ...sampleBase, adab_score: 'Z' },
      })
    );
    expect(loadBintangDraft('2026-12', 'stu-bad-grade')).toBeNull();
  });

  it('detects when draft equals base data', () => {
    expect(isDraftDifferentFromBase({ ...sampleBase }, sampleBase)).toBe(false);
    expect(
      isDraftDifferentFromBase({ ...sampleBase, adab_notes: 'Diubah manual' }, sampleBase)
    ).toBe(true);
  });
});
