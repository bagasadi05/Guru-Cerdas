-- =============================================================================
-- Rollback: 20261207184500_add_cbt_module_rollback.sql
-- Reverts : supabase/migrations/20261207184500_add_cbt_module.sql
-- =============================================================================

DROP FUNCTION IF EXISTS public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID);
DROP FUNCTION IF EXISTS public.cbt_student_submit_exam(TEXT, UUID);
DROP FUNCTION IF EXISTS public.cbt_student_record_cheat(TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS public.cbt_student_save_answers_batch(TEXT, UUID, JSONB);
DROP FUNCTION IF EXISTS public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.cbt_internal_finalize_submission(UUID, TEXT);
DROP FUNCTION IF EXISTS public.cbt_internal_grade_question(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.cbt_internal_is_admin(UUID);

DROP TABLE IF EXISTS public.cbt_cheat_logs;
DROP TABLE IF EXISTS public.cbt_results;
DROP TABLE IF EXISTS public.cbt_answers;
DROP TABLE IF EXISTS public.cbt_participants;
DROP TABLE IF EXISTS public.cbt_student_sessions;
DROP TABLE IF EXISTS public.cbt_exam_questions;
DROP TABLE IF EXISTS public.cbt_exams;
DROP TABLE IF EXISTS public.cbt_question_options;
DROP TABLE IF EXISTS public.cbt_questions;
DROP TABLE IF EXISTS public.cbt_question_banks;
