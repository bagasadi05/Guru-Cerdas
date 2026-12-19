/**
 * TypeScript domain contracts for Guru-Cerdas Native CBT Module (Fase 1)
 * Place at: src/types/cbt.ts
 */

export type CbtQuestionType = 'PG' | 'PGK' | 'MENJODOHKAN' | 'BENAR_SALAH' | 'ESSAY';
export type CbtDifficulty = 'Mudah' | 'Sedang' | 'Sulit';
export type CbtScoringMode = 'PARTIAL' | 'ALL_OR_NOTHING';
export type CbtExamStatus = 'Draft' | 'Aktif' | 'Selesai';
export type CbtParticipantStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'FORCE_SUBMITTED';
export type CbtCorrectFlag = 'TRUE' | 'FALSE' | 'MANUAL';

export interface CbtQuestionBank {
  id: string;
  user_id: string;
  title: string;
  subject: string;
  grade_level: string;
  topic: string;
  learning_objective: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CbtQuestionOption {
  id: string;
  question_id: string;
  option_label: string;
  option_text: string;
  option_image_url: string;
  pair_text: string;
  is_correct: boolean;
  sort_order: number;
}

export interface CbtQuestion {
  id: string;
  bank_id: string;
  user_id: string;
  question_type: CbtQuestionType;
  question_text: string;
  question_image_url: string;
  audio_url?: string | null;
  audio_max_plays?: number | null;
  difficulty: CbtDifficulty;
  weight: number;
  answer_key_json: unknown;
  scoring_mode: CbtScoringMode;
  discussion: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  options?: CbtQuestionOption[];
}

export interface CbtExam {
  id: string;
  user_id: string;
  bank_id: string;
  title: string;
  subject: string;
  semester_id: string | null;
  target_class_ids: string[];
  exam_date: string;
  start_time: string;
  end_time: string;
  timezone: string;
  duration_minutes: number;
  question_count: number;
  selection_method: 'RANDOM' | 'MANUAL';
  randomize_questions: boolean;
  randomize_options: boolean;
  max_attempts: number;
  max_cheat_violations: number;
  min_submit_minutes: number;
  token: string;
  show_score: boolean;
  show_discussion: boolean;
  kkm: number;
  status: CbtExamStatus;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CbtSanitizedOption {
  option_label: string;
  option_text: string;
  option_image_url: string;
  pair_text: string;
}

export interface CbtSanitizedQuestion {
  question_id: string;
  order_number: number;
  question_type: CbtQuestionType;
  question_text: string;
  question_image_url: string;
  audio_url?: string | null;
  audio_max_plays?: number | null;
  weight: number;
  options: CbtSanitizedOption[];
  pair_choices?: string[];
}

export interface CbtBatchAnswerItem {
  question_id: string;
  answer: unknown;
  is_doubt: boolean;
}

export interface CbtStartExamResponse {
  success: boolean;
  message?: string;
  session_token?: string;
  participant_id?: string;
  student?: { id: string; name: string; nis: string | null };
  exam?: {
    id: string;
    title: string;
    subject: string;
    duration_minutes: number;
    max_cheat_violations: number;
    min_submit_minutes: number;
    randomize_options?: boolean;
  };
  remaining_seconds?: number;
  cheat_count?: number;
  questions?: CbtSanitizedQuestion[];
  saved_answers?: Record<string, { answer: unknown; is_doubt: boolean }>;
}

export interface CbtBatchSaveResponse {
  success: boolean;
  code?: 'SESSION_EXPIRED' | 'EXAM_CLOSED' | 'TIME_EXPIRED';
  message?: string;
  saved_count?: number;
  remaining_seconds?: number;
}

export interface CbtCheatRecordResponse {
  success: boolean;
  message?: string;
  cheat_count?: number;
  max_cheat_violations?: number;
  force_submitted?: boolean;
  submit_result?: CbtSubmitExamResponse;
}

export interface CbtResult {
  id: string;
  participant_id: string;
  exam_id: string;
  student_id: string;
  class_id: string | null;
  total_score_obtained: number;
  total_max_score: number;
  final_grade: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  is_passed: boolean;
  synced_to_academic_records: boolean;
  submitted_at: string;
}

export interface CbtSubmitExamResponse {
  success: boolean;
  already_submitted?: boolean;
  message?: string;
  show_score?: boolean;
  show_discussion?: boolean;
  result?: Partial<CbtResult> & { exam_title?: string };
}