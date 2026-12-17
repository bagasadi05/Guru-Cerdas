import { describe, it, expect, beforeEach } from 'vitest';
import type { CbtSanitizedQuestion } from '@/types/cbt';
import {
  formatClock,
  isAnswerFilled,
  isAnswerPartial,
  safeParseJson,
} from '../../src/components/pages/cbt/utils/cbtStudentExamHelpers';

const makeQuestion = (overrides: Partial<CbtSanitizedQuestion> = {}): CbtSanitizedQuestion => ({
  question_id: 'q-1',
  order_number: 1,
  question_type: 'PG',
  question_text: 'Sample question',
  question_image_url: '',
  weight: 10,
  options: [
    { option_label: 'A', option_text: 'Opt A', option_image_url: '', pair_text: '' },
    { option_label: 'B', option_text: 'Opt B', option_image_url: '', pair_text: '' },
  ],
  ...overrides,
});

describe('cbtStudentExamHelpers', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('formats remaining seconds as HH:MM:SS and clamps negative values to 00:00:00', () => {
    expect(formatClock(3661)).toBe('01:01:01');
    expect(formatClock(59)).toBe('00:00:59');
    expect(formatClock(-15)).toBe('00:00:00');
  });

  it('safely parses JSON strings and falls back cleanly on malformed input', () => {
    expect(safeParseJson('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(safeParseJson('{bad json', { a: 0 })).toEqual({ a: 0 });
    expect(safeParseJson(null, ['fallback'])).toEqual(['fallback']);
  });

  it('accurately detects filled vs partial answers across PG, ESSAY, and BENAR_SALAH', () => {
    const pgQ = makeQuestion({ question_type: 'PG' });
    expect(isAnswerFilled('A', pgQ)).toBe(true);
    expect(isAnswerFilled('   ', pgQ)).toBe(false);

    const essayQ = makeQuestion({ question_type: 'ESSAY', options: [] });
    expect(isAnswerFilled('Jawaban esai lengkap', essayQ)).toBe(true);
    expect(isAnswerFilled('', essayQ)).toBe(false);

    const bsQ = makeQuestion({ question_type: 'BENAR_SALAH' });
    expect(isAnswerFilled({ A: 'BENAR', B: 'SALAH' }, bsQ)).toBe(true);
    expect(isAnswerPartial({ A: 'BENAR', B: 'SALAH' }, bsQ)).toBe(false);
    expect(isAnswerFilled({ A: 'BENAR' }, bsQ)).toBe(false);
    expect(isAnswerPartial({ A: 'BENAR' }, bsQ)).toBe(true);
  });
});
