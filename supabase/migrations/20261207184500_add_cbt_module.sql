-- =============================================================================
-- Migration: 20261207184500_add_cbt_module.sql
-- Date     : 2026-12-07
-- Project  : Guru-Cerdas (Native CBT Module for 100+ Concurrent Students)
-- Standard : Supabase Postgres Best Practices (InitPlan RLS, FK Indexes,
--            SECURITY DEFINER search_path lock, REVOKE PUBLIC/anon on helpers)
-- Notes    :
--   - All CBT tables use the `cbt_` prefix to avoid collisions with existing
--     `public.classes`, `public.students`, `public.user_roles`, etc.
--   - Students authenticate via `public.students` (nis + access_code) + exam token
--     exclusively through locked-down RPCs (zero direct anon table access).
--   - Supports batch answer upsert for offline-resilient auto-save and
--     FOR UPDATE locking to prevent race conditions during 100-student bursts.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABLES (10 CBT Tables)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cbt_question_banks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    grade_level TEXT DEFAULT '',
    topic TEXT DEFAULT '',
    learning_objective TEXT DEFAULT '',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cbt_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_id UUID NOT NULL REFERENCES public.cbt_question_banks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question_type TEXT NOT NULL CHECK (question_type IN ('PG', 'PGK', 'MENJODOHKAN', 'BENAR_SALAH', 'ESSAY')),
    question_text TEXT NOT NULL DEFAULT '',
    question_image_url TEXT DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'Sedang' CHECK (difficulty IN ('Mudah', 'Sedang', 'Sulit')),
    weight NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (weight > 0),
    answer_key_json JSONB,
    scoring_mode TEXT NOT NULL DEFAULT 'PARTIAL' CHECK (scoring_mode IN ('PARTIAL', 'ALL_OR_NOTHING')),
    discussion TEXT DEFAULT '',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cbt_question_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.cbt_questions(id) ON DELETE CASCADE,
    option_label TEXT NOT NULL,
    option_text TEXT NOT NULL DEFAULT '',
    option_image_url TEXT DEFAULT '',
    pair_text TEXT DEFAULT '',
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.cbt_exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    bank_id UUID NOT NULL REFERENCES public.cbt_question_banks(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
    target_class_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    exam_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    duration_minutes INT NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
    question_count INT NOT NULL DEFAULT 0 CHECK (question_count >= 0),
    selection_method TEXT NOT NULL DEFAULT 'RANDOM' CHECK (selection_method IN ('RANDOM', 'MANUAL')),
    randomize_questions BOOLEAN NOT NULL DEFAULT TRUE,
    randomize_options BOOLEAN NOT NULL DEFAULT TRUE,
    max_attempts INT NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
    max_cheat_violations INT NOT NULL DEFAULT 0 CHECK (max_cheat_violations >= 0),
    min_submit_minutes INT NOT NULL DEFAULT 0 CHECK (min_submit_minutes >= 0),
    token TEXT NOT NULL DEFAULT '',
    show_score BOOLEAN NOT NULL DEFAULT TRUE,
    show_discussion BOOLEAN NOT NULL DEFAULT FALSE,
    kkm NUMERIC(5,2) NOT NULL DEFAULT 75.00,
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Aktif', 'Selesai')),
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cbt_exam_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.cbt_questions(id) ON DELETE RESTRICT,
    order_number INT NOT NULL,
    question_snapshot JSONB NOT NULL,
    UNIQUE (exam_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.cbt_student_sessions (
    token TEXT PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    device_fingerprint TEXT DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cbt_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
    attempt_number INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'SUBMITTED', 'FORCE_SUBMITTED')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    server_deadline TIMESTAMPTZ NOT NULL,
    submitted_at TIMESTAMPTZ,
    question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
    option_order JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (exam_id, student_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.cbt_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id UUID NOT NULL REFERENCES public.cbt_participants(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.cbt_questions(id) ON DELETE RESTRICT,
    student_answer JSONB,
    is_doubt BOOLEAN NOT NULL DEFAULT FALSE,
    score_obtained NUMERIC(8,2) NOT NULL DEFAULT 0,
    max_score NUMERIC(8,2) NOT NULL DEFAULT 0,
    is_correct TEXT NOT NULL DEFAULT 'FALSE' CHECK (is_correct IN ('TRUE', 'FALSE', 'MANUAL')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (participant_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.cbt_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id UUID NOT NULL UNIQUE REFERENCES public.cbt_participants(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
    total_score_obtained NUMERIC(8,2) NOT NULL DEFAULT 0,
    total_max_score NUMERIC(8,2) NOT NULL DEFAULT 0,
    final_grade NUMERIC(5,2) NOT NULL DEFAULT 0,
    correct_count INT NOT NULL DEFAULT 0,
    wrong_count INT NOT NULL DEFAULT 0,
    unanswered_count INT NOT NULL DEFAULT 0,
    is_passed BOOLEAN NOT NULL DEFAULT FALSE,
    synced_to_academic_records BOOLEAN NOT NULL DEFAULT FALSE,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cbt_cheat_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id UUID NOT NULL REFERENCES public.cbt_exams(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES public.cbt_participants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    violation_type TEXT NOT NULL DEFAULT 'PINDAH_TAB',
    violation_count INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. COVERING INDEXES (FKs & High-Concurrency Query Paths for 100+ Students)
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_cbt_question_banks_user_id
    ON public.cbt_question_banks (user_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_questions_bank_id
    ON public.cbt_questions (bank_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cbt_questions_user_id
    ON public.cbt_questions (user_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_question_options_question_id
    ON public.cbt_question_options (question_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_cbt_exams_user_id
    ON public.cbt_exams (user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cbt_exams_bank_id
    ON public.cbt_exams (bank_id);
CREATE INDEX IF NOT EXISTS idx_cbt_exams_semester_id
    ON public.cbt_exams (semester_id) WHERE semester_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cbt_exams_status_date
    ON public.cbt_exams (status, exam_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cbt_exams_token
    ON public.cbt_exams (upper(token)) WHERE deleted_at IS NULL AND status = 'Aktif';

CREATE INDEX IF NOT EXISTS idx_cbt_exam_questions_exam_order
    ON public.cbt_exam_questions (exam_id, order_number);
CREATE INDEX IF NOT EXISTS idx_cbt_exam_questions_question_id
    ON public.cbt_exam_questions (question_id);

CREATE INDEX IF NOT EXISTS idx_cbt_student_sessions_student_exam
    ON public.cbt_student_sessions (student_id, exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_student_sessions_expires_at
    ON public.cbt_student_sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_cbt_participants_exam_status
    ON public.cbt_participants (exam_id, status);
CREATE INDEX IF NOT EXISTS idx_cbt_participants_student_id
    ON public.cbt_participants (student_id);
CREATE INDEX IF NOT EXISTS idx_cbt_participants_class_id
    ON public.cbt_participants (class_id) WHERE class_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_answers_exam_id
    ON public.cbt_answers (exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_answers_student_id
    ON public.cbt_answers (student_id);
CREATE INDEX IF NOT EXISTS idx_cbt_answers_question_id
    ON public.cbt_answers (question_id);

CREATE INDEX IF NOT EXISTS idx_cbt_results_exam_id
    ON public.cbt_results (exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_results_student_id
    ON public.cbt_results (student_id);
CREATE INDEX IF NOT EXISTS idx_cbt_results_class_id
    ON public.cbt_results (class_id) WHERE class_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_cheat_logs_participant_id
    ON public.cbt_cheat_logs (participant_id);
CREATE INDEX IF NOT EXISTS idx_cbt_cheat_logs_exam_id
    ON public.cbt_cheat_logs (exam_id);
CREATE INDEX IF NOT EXISTS idx_cbt_cheat_logs_student_id
    ON public.cbt_cheat_logs (student_id);

-- -----------------------------------------------------------------------------
-- 3. INTERNAL HELPER FUNCTIONS (LOCKED DOWN — NO PUBLIC/ANON EXECUTE)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cbt_internal_is_admin(p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = p_uid
          AND ur.is_approved = TRUE
          AND ur.deleted_at IS NULL
          AND lower(ur.role) IN ('admin', 'superadmin')
    );
$$;

CREATE OR REPLACE FUNCTION public.cbt_internal_grade_question(p_snap JSONB, p_stu_ans JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_w NUMERIC := coalesce((p_snap->>'weight')::numeric, 1);
    v_t TEXT := coalesce(p_snap->>'question_type', 'PG');
    v_mode TEXT := coalesce(p_snap->>'scoring_mode', 'PARTIAL');
    v_key JSONB := p_snap->'answer_key_json';
    v_k_arr TEXT[];
    v_s_arr TEXT[];
    v_corr INT := 0;
    v_wrong INT := 0;
    v_tot INT := 0;
    v_sc NUMERIC := 0;
    v_lbl TEXT;
    v_kv TEXT;
    v_sv TEXT;
BEGIN
    IF v_t = 'ESSAY' THEN
        RETURN jsonb_build_object(
            'score', 0,
            'max', v_w,
            'full', FALSE,
            'empty', (p_stu_ans IS NULL OR jsonb_typeof(p_stu_ans) = 'null' OR trim(coalesce(p_stu_ans #>> '{}', '')) = ''),
            'manual', TRUE
        );
    END IF;

    IF p_stu_ans IS NULL OR jsonb_typeof(p_stu_ans) = 'null' THEN
        RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
    END IF;

    IF v_t = 'PG' THEN
        v_sv := upper(trim(coalesce(p_stu_ans #>> '{}', '')));
        v_kv := upper(trim(coalesce(v_key #>> '{}', '')));
        IF v_sv = '' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        IF v_sv = v_kv THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        END IF;
        RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);

    ELSIF v_t = 'PGK' THEN
        IF jsonb_typeof(p_stu_ans) <> 'array' OR jsonb_array_length(p_stu_ans) = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        SELECT coalesce(array_agg(DISTINCT upper(trim(val))), ARRAY[]::text[]) INTO v_k_arr
        FROM jsonb_array_elements_text(coalesce(v_key, '[]'::jsonb)) val;
        SELECT coalesce(array_agg(DISTINCT upper(trim(val))), ARRAY[]::text[]) INTO v_s_arr
        FROM jsonb_array_elements_text(p_stu_ans) val;

        v_tot := coalesce(array_length(v_k_arr, 1), 0);
        IF v_tot = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;

        SELECT count(*) INTO v_corr FROM unnest(v_s_arr) x WHERE x = ANY(v_k_arr);
        SELECT count(*) INTO v_wrong FROM unnest(v_s_arr) x WHERE NOT (x = ANY(v_k_arr));

        IF v_corr = v_tot AND v_wrong = 0 THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        ELSIF v_mode = 'ALL_OR_NOTHING' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        ELSE
            v_sc := GREATEST(0, ((v_corr - v_wrong)::numeric / v_tot::numeric) * v_w);
            RETURN jsonb_build_object('score', round(v_sc, 2), 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;

    ELSIF v_t IN ('MENJODOHKAN', 'BENAR_SALAH') THEN
        IF jsonb_typeof(p_stu_ans) <> 'object' OR jsonb_typeof(v_key) <> 'object' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', TRUE, 'manual', FALSE);
        END IF;
        FOR v_lbl, v_kv IN SELECT key, value FROM jsonb_each_text(v_key) LOOP
            v_tot := v_tot + 1;
            v_sv := trim(coalesce(p_stu_ans->>v_lbl, ''));
            IF upper(v_sv) = upper(trim(v_kv)) THEN
                v_corr := v_corr + 1;
            END IF;
        END LOOP;
        IF v_tot = 0 THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;
        IF v_corr = v_tot THEN
            RETURN jsonb_build_object('score', v_w, 'max', v_w, 'full', TRUE, 'empty', FALSE, 'manual', FALSE);
        ELSIF v_mode = 'ALL_OR_NOTHING' THEN
            RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        ELSE
            v_sc := round((v_corr::numeric / v_tot::numeric) * v_w, 2);
            RETURN jsonb_build_object('score', v_sc, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
        END IF;
    END IF;

    RETURN jsonb_build_object('score', 0, 'max', v_w, 'full', FALSE, 'empty', FALSE, 'manual', FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.cbt_internal_finalize_submission(
    p_participant_id UUID,
    p_force_status TEXT DEFAULT 'SUBMITTED'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_eq RECORD;
    v_ans_val JSONB;
    v_grade JSONB;
    v_tot_obt NUMERIC := 0;
    v_tot_max NUMERIC := 0;
    v_corr INT := 0;
    v_wrong INT := 0;
    v_unans INT := 0;
    v_final NUMERIC := 0;
    v_passed BOOLEAN := FALSE;
    v_existing public.cbt_results%ROWTYPE;
    v_result public.cbt_results%ROWTYPE;
BEGIN
    -- Row-level lock prevents concurrent double-submit race conditions
    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta ujian tidak ditemukan.');
    END IF;

    IF v_part.status IN ('SUBMITTED', 'FORCE_SUBMITTED') THEN
        SELECT * INTO v_existing FROM public.cbt_results WHERE participant_id = p_participant_id LIMIT 1;
        RETURN jsonb_build_object(
            'success', TRUE,
            'already_submitted', TRUE,
            'result', to_jsonb(v_existing)
        );
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    FOR v_eq IN
        SELECT eq.question_id, eq.question_snapshot, a.student_answer
        FROM public.cbt_exam_questions eq
        LEFT JOIN public.cbt_answers a
               ON a.participant_id = p_participant_id AND a.question_id = eq.question_id
        WHERE eq.exam_id = v_part.exam_id
        ORDER BY eq.order_number ASC
    LOOP
        v_ans_val := v_eq.student_answer;
        v_grade := public.cbt_internal_grade_question(v_eq.question_snapshot, v_ans_val);

        IF (v_grade->>'manual')::boolean THEN
            IF (v_grade->>'empty')::boolean THEN
                v_unans := v_unans + 1;
            END IF;
            INSERT INTO public.cbt_answers (
                participant_id, exam_id, student_id, question_id,
                student_answer, is_doubt, score_obtained, max_score, is_correct, updated_at
            )
            VALUES (
                p_participant_id, v_part.exam_id, v_part.student_id, v_eq.question_id,
                v_ans_val, FALSE, 0, (v_grade->>'max')::numeric, 'MANUAL', NOW()
            )
            ON CONFLICT (participant_id, question_id) DO UPDATE
            SET score_obtained = EXCLUDED.score_obtained,
                max_score = EXCLUDED.max_score,
                is_correct = EXCLUDED.is_correct,
                updated_at = NOW();
        ELSE
            v_tot_obt := v_tot_obt + (v_grade->>'score')::numeric;
            v_tot_max := v_tot_max + (v_grade->>'max')::numeric;
            IF (v_grade->>'empty')::boolean THEN
                v_unans := v_unans + 1;
            ELSIF (v_grade->>'full')::boolean THEN
                v_corr := v_corr + 1;
            ELSE
                v_wrong := v_wrong + 1;
            END IF;

            INSERT INTO public.cbt_answers (
                participant_id, exam_id, student_id, question_id,
                student_answer, is_doubt, score_obtained, max_score, is_correct, updated_at
            )
            VALUES (
                p_participant_id, v_part.exam_id, v_part.student_id, v_eq.question_id,
                v_ans_val, FALSE, (v_grade->>'score')::numeric, (v_grade->>'max')::numeric,
                CASE WHEN (v_grade->>'full')::boolean THEN 'TRUE' ELSE 'FALSE' END, NOW()
            )
            ON CONFLICT (participant_id, question_id) DO UPDATE
            SET score_obtained = EXCLUDED.score_obtained,
                max_score = EXCLUDED.max_score,
                is_correct = EXCLUDED.is_correct,
                updated_at = NOW();
        END IF;
    END LOOP;

    IF v_tot_max > 0 THEN
        v_final := round((v_tot_obt / v_tot_max) * 100, 2);
    END IF;
    v_passed := (v_final >= coalesce(v_exam.kkm, 75));

    UPDATE public.cbt_participants
    SET status = CASE WHEN p_force_status = 'FORCE_SUBMITTED' THEN 'FORCE_SUBMITTED' ELSE 'SUBMITTED' END,
        submitted_at = NOW()
    WHERE id = p_participant_id;

    INSERT INTO public.cbt_results (
        participant_id, exam_id, student_id, class_id,
        total_score_obtained, total_max_score, final_grade,
        correct_count, wrong_count, unanswered_count, is_passed, submitted_at
    )
    VALUES (
        p_participant_id, v_part.exam_id, v_part.student_id, v_part.class_id,
        round(v_tot_obt, 2), round(v_tot_max, 2), v_final,
        v_corr, v_wrong, v_unans, v_passed, NOW()
    )
    ON CONFLICT (participant_id) DO NOTHING
    RETURNING * INTO v_result;

    IF v_result.id IS NULL THEN
        SELECT * INTO v_result FROM public.cbt_results WHERE participant_id = p_participant_id LIMIT 1;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'show_score', v_exam.show_score,
        'show_discussion', v_exam.show_discussion,
        'result', CASE
            WHEN v_exam.show_score THEN to_jsonb(v_result)
            ELSE jsonb_build_object('exam_title', v_exam.title, 'submitted_at', v_result.submitted_at, 'final_grade', NULL)
        END
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (InitPlan Optimized; Zero Direct Anon Access)
-- -----------------------------------------------------------------------------

ALTER TABLE public.cbt_question_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_student_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cbt_cheat_logs ENABLE ROW LEVEL SECURITY;

-- cbt_question_banks
DROP POLICY IF EXISTS "cbt_banks_teacher_all" ON public.cbt_question_banks;
CREATE POLICY "cbt_banks_teacher_all" ON public.cbt_question_banks
    FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    WITH CHECK (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())));

-- cbt_questions
DROP POLICY IF EXISTS "cbt_questions_teacher_all" ON public.cbt_questions;
CREATE POLICY "cbt_questions_teacher_all" ON public.cbt_questions
    FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    WITH CHECK (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())));

-- cbt_question_options (scoped through owning question)
DROP POLICY IF EXISTS "cbt_options_teacher_all" ON public.cbt_question_options;
CREATE POLICY "cbt_options_teacher_all" ON public.cbt_question_options
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_questions q
            WHERE q.id = cbt_question_options.question_id
              AND (q.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cbt_questions q
            WHERE q.id = cbt_question_options.question_id
              AND (q.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- cbt_exams
DROP POLICY IF EXISTS "cbt_exams_teacher_all" ON public.cbt_exams;
CREATE POLICY "cbt_exams_teacher_all" ON public.cbt_exams
    FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
    WITH CHECK (user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())));

-- cbt_exam_questions (scoped through owning exam)
DROP POLICY IF EXISTS "cbt_exam_questions_teacher_all" ON public.cbt_exam_questions;
CREATE POLICY "cbt_exam_questions_teacher_all" ON public.cbt_exam_questions
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_exam_questions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_exam_questions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- cbt_student_sessions (teachers can view/reset sessions for their own exams)
DROP POLICY IF EXISTS "cbt_sessions_teacher_manage" ON public.cbt_student_sessions;
CREATE POLICY "cbt_sessions_teacher_manage" ON public.cbt_student_sessions
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_student_sessions.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- cbt_participants, cbt_answers, cbt_results, cbt_cheat_logs (teacher read/manage for own exams)
DROP POLICY IF EXISTS "cbt_participants_teacher_all" ON public.cbt_participants;
CREATE POLICY "cbt_participants_teacher_all" ON public.cbt_participants
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_participants.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

DROP POLICY IF EXISTS "cbt_answers_teacher_all" ON public.cbt_answers;
CREATE POLICY "cbt_answers_teacher_all" ON public.cbt_answers
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_answers.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

DROP POLICY IF EXISTS "cbt_results_teacher_all" ON public.cbt_results;
CREATE POLICY "cbt_results_teacher_all" ON public.cbt_results
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_results.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

DROP POLICY IF EXISTS "cbt_cheat_logs_teacher_select" ON public.cbt_cheat_logs;
CREATE POLICY "cbt_cheat_logs_teacher_select" ON public.cbt_cheat_logs
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cbt_exams e
            WHERE e.id = cbt_cheat_logs.exam_id
              AND (e.user_id = (SELECT auth.uid()) OR public.cbt_internal_is_admin((SELECT auth.uid())))
        )
    );

-- -----------------------------------------------------------------------------
-- 5. STUDENT RPC ENDPOINTS (Publicly Callable by `anon`, Fully Validated)
-- -----------------------------------------------------------------------------

-- 5a. Start or Resume Exam (NIS + access_code + exam token)
CREATE OR REPLACE FUNCTION public.cbt_student_start_exam(
    p_nis TEXT,
    p_access_code TEXT,
    p_exam_token TEXT,
    p_device_fp TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp, extensions
AS $$
DECLARE
    v_student public.students%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_session_token TEXT;
    v_now_local TIMESTAMP;
    v_start_ts TIMESTAMP;
    v_end_ts TIMESTAMP;
    v_attempt_cnt INT;
    v_cheat_cnt INT := 0;
    v_questions JSONB;
    v_saved JSONB;
BEGIN
    DELETE FROM public.cbt_student_sessions WHERE expires_at <= NOW();

    -- Validate student credentials using existing Guru-Cerdas students table
    SELECT * INTO v_student
    FROM public.students
    WHERE lower(trim(coalesce(nis, ''))) = lower(trim(coalesce(p_nis, '')))
      AND trim(coalesce(access_code, '')) <> ''
      AND trim(access_code) = trim(coalesce(p_access_code, ''))
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'NIS atau Kode Akses siswa salah.');
    END IF;

    -- Validate active exam by token
    SELECT * INTO v_exam
    FROM public.cbt_exams
    WHERE upper(trim(token)) = upper(trim(coalesce(p_exam_token, '')))
      AND status = 'Aktif'
      AND deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Token ujian tidak valid atau ujian belum diaktifkan.');
    END IF;

    -- Check class eligibility
    IF array_length(v_exam.target_class_ids, 1) IS NOT NULL
       AND (v_student.class_id IS NULL OR NOT (v_student.class_id = ANY(v_exam.target_class_ids))) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Kelas Anda tidak terdaftar pada ujian ini.');
    END IF;

    -- Check schedule window in configured timezone
    v_now_local := NOW() AT TIME ZONE coalesce(NULLIF(v_exam.timezone, ''), 'Asia/Jakarta');
    v_start_ts := v_exam.exam_date + v_exam.start_time;
    v_end_ts := v_exam.exam_date + v_exam.end_time;
    IF v_now_local < v_start_ts THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Ujian belum dimulai sesuai jadwal.');
    END IF;
    IF v_now_local > v_end_ts THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Batas waktu jadwal ujian telah berakhir.');
    END IF;

    -- Single-device session lock per student per exam
    IF EXISTS (
        SELECT 1 FROM public.cbt_student_sessions
        WHERE student_id = v_student.id
          AND exam_id = v_exam.id
          AND expires_at > NOW()
          AND coalesce(device_fingerprint, '') <> ''
          AND coalesce(p_device_fp, '') <> ''
          AND device_fingerprint <> p_device_fp
    ) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akun ujian Anda masih aktif di perangkat lain. Minta Guru/Pengawas untuk Reset Login.');
    END IF;

    -- Resume active attempt or create new one
    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE exam_id = v_exam.id AND student_id = v_student.id AND status = 'IN_PROGRESS'
    ORDER BY attempt_number DESC
    LIMIT 1;

    IF NOT FOUND THEN
        SELECT count(*) INTO v_attempt_cnt
        FROM public.cbt_participants
        WHERE exam_id = v_exam.id AND student_id = v_student.id;

        IF v_attempt_cnt >= v_exam.max_attempts THEN
            RETURN jsonb_build_object('success', FALSE, 'message', 'Anda sudah menyelesaikan seluruh kesempatan ujian ini.');
        END IF;

        INSERT INTO public.cbt_participants (
            exam_id, student_id, class_id, attempt_number,
            status, started_at, server_deadline
        )
        VALUES (
            v_exam.id, v_student.id, v_student.class_id, v_attempt_cnt + 1,
            'IN_PROGRESS', NOW(),
            LEAST(
                NOW() + make_interval(mins => v_exam.duration_minutes),
                (v_end_ts AT TIME ZONE coalesce(NULLIF(v_exam.timezone, ''), 'Asia/Jakarta'))
            )
        )
        RETURNING * INTO v_part;
    END IF;

    -- Issue fresh session token (6 hours)
    DELETE FROM public.cbt_student_sessions WHERE student_id = v_student.id AND exam_id = v_exam.id;
    v_session_token := encode(gen_random_bytes(24), 'hex');
    INSERT INTO public.cbt_student_sessions (token, student_id, exam_id, device_fingerprint, expires_at)
    VALUES (v_session_token, v_student.id, v_exam.id, coalesce(p_device_fp, ''), NOW() + INTERVAL '6 hours');

    -- Build sanitized question payload (STRICTLY NO answer_key_json or is_correct)
    SELECT coalesce(jsonb_agg(
        jsonb_build_object(
            'question_id', eq.question_id,
            'order_number', eq.order_number,
            'question_type', eq.question_snapshot->>'question_type',
            'question_text', eq.question_snapshot->>'question_text',
            'question_image_url', coalesce(eq.question_snapshot->>'question_image_url', ''),
            'weight', coalesce((eq.question_snapshot->>'weight')::numeric, 1),
            'options', coalesce((
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'option_label', o->>'option_label',
                        'option_text', coalesce(o->>'option_text', ''),
                        'option_image_url', coalesce(o->>'option_image_url', ''),
                        'pair_text', coalesce(o->>'pair_text', '')
                    )
                )
                FROM jsonb_array_elements(coalesce(eq.question_snapshot->'options', '[]'::jsonb)) o
            ), '[]'::jsonb)
        ) ORDER BY CASE WHEN v_exam.randomize_questions THEN md5(v_part.id::text || eq.question_id::text) ELSE lpad(eq.order_number::text, 6, '0') END
    ), '[]'::jsonb)
    INTO v_questions
    FROM public.cbt_exam_questions eq
    WHERE eq.exam_id = v_exam.id;

    SELECT coalesce(jsonb_object_agg(
        a.question_id::text,
        jsonb_build_object('answer', a.student_answer, 'is_doubt', a.is_doubt)
    ), '{}'::jsonb)
    INTO v_saved
    FROM public.cbt_answers a
    WHERE a.participant_id = v_part.id;

    SELECT count(*) INTO v_cheat_cnt FROM public.cbt_cheat_logs WHERE participant_id = v_part.id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'session_token', v_session_token,
        'participant_id', v_part.id,
        'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'nis', v_student.nis),
        'exam', jsonb_build_object(
            'id', v_exam.id,
            'title', v_exam.title,
            'subject', v_exam.subject,
            'duration_minutes', v_exam.duration_minutes,
            'max_cheat_violations', v_exam.max_cheat_violations,
            'min_submit_minutes', v_exam.min_submit_minutes
        ),
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int),
        'cheat_count', v_cheat_cnt,
        'questions', v_questions,
        'saved_answers', v_saved
    );
END;
$$;

-- 5b. Batch Auto-Save Answers (Offline-Resilient Queue Sync for 100+ Students)
CREATE OR REPLACE FUNCTION public.cbt_student_save_answers_batch(
    p_session_token TEXT,
    p_participant_id UUID,
    p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sess public.cbt_student_sessions%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_item JSONB;
    v_saved_cnt INT := 0;
BEGIN
    SELECT * INTO v_sess
    FROM public.cbt_student_sessions
    WHERE token = p_session_token AND expires_at > NOW()
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'SESSION_EXPIRED', 'message', 'Sesi berakhir. Silakan login ulang.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data peserta tidak ditemukan.');
    END IF;

    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'EXAM_CLOSED', 'message', 'Ujian sudah dikumpulkan.');
    END IF;

    IF NOW() > v_part.server_deadline + INTERVAL '30 seconds' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'TIME_EXPIRED', 'message', 'Waktu pengerjaan telah habis.');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) LOOP
        INSERT INTO public.cbt_answers (
            participant_id, exam_id, student_id, question_id,
            student_answer, is_doubt, updated_at
        )
        VALUES (
            v_part.id, v_part.exam_id, v_part.student_id, (v_item->>'question_id')::uuid,
            v_item->'answer', coalesce((v_item->>'is_doubt')::boolean, FALSE), NOW()
        )
        ON CONFLICT (participant_id, question_id) DO UPDATE
        SET student_answer = EXCLUDED.student_answer,
            is_doubt = EXCLUDED.is_doubt,
            updated_at = NOW();
        v_saved_cnt := v_saved_cnt + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', TRUE,
        'saved_count', v_saved_cnt,
        'remaining_seconds', GREATEST(0, floor(extract(epoch FROM (v_part.server_deadline - NOW())))::int)
    );
END;
$$;

-- 5c. Server-Side Anti-Cheat Logger & Auto-Force-Submit
CREATE OR REPLACE FUNCTION public.cbt_student_record_cheat(
    p_session_token TEXT,
    p_participant_id UUID,
    p_violation_type TEXT DEFAULT 'PINDAH_TAB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sess public.cbt_student_sessions%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_cnt INT;
    v_res JSONB;
BEGIN
    SELECT * INTO v_sess FROM public.cbt_student_sessions WHERE token = p_session_token AND expires_at > NOW() LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Sesi tidak valid.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;

    IF v_part.status <> 'IN_PROGRESS' THEN
        RETURN jsonb_build_object('success', TRUE, 'force_submitted', TRUE);
    END IF;

    SELECT count(*) + 1 INTO v_cnt FROM public.cbt_cheat_logs WHERE participant_id = v_part.id;
    INSERT INTO public.cbt_cheat_logs (exam_id, participant_id, student_id, violation_type, violation_count)
    VALUES (v_part.exam_id, v_part.id, v_part.student_id, coalesce(NULLIF(trim(p_violation_type), ''), 'PINDAH_TAB'), v_cnt);

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF FOUND AND v_exam.max_cheat_violations > 0 AND v_cnt >= v_exam.max_cheat_violations THEN
        v_res := public.cbt_internal_finalize_submission(v_part.id, 'FORCE_SUBMITTED');
        RETURN jsonb_build_object(
            'success', TRUE,
            'cheat_count', v_cnt,
            'max_cheat_violations', v_exam.max_cheat_violations,
            'force_submitted', TRUE,
            'submit_result', v_res
        );
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'cheat_count', v_cnt,
        'max_cheat_violations', coalesce(v_exam.max_cheat_violations, 0),
        'force_submitted', FALSE
    );
END;
$$;

-- 5d. Student Exam Submit (Server-Side MinSubmitMinutes & Deadline Enforcement)
CREATE OR REPLACE FUNCTION public.cbt_student_submit_exam(
    p_session_token TEXT,
    p_participant_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sess public.cbt_student_sessions%ROWTYPE;
    v_part public.cbt_participants%ROWTYPE;
    v_exam public.cbt_exams%ROWTYPE;
    v_elapsed_sec INT;
BEGIN
    SELECT * INTO v_sess FROM public.cbt_student_sessions WHERE token = p_session_token AND expires_at > NOW() LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Sesi tidak valid.');
    END IF;

    SELECT * INTO v_part
    FROM public.cbt_participants
    WHERE id = p_participant_id AND student_id = v_sess.student_id AND exam_id = v_sess.exam_id
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Peserta tidak ditemukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = v_part.exam_id LIMIT 1;
    IF FOUND AND v_exam.min_submit_minutes > 0 AND NOW() < v_part.server_deadline THEN
        v_elapsed_sec := GREATEST(0, floor(extract(epoch FROM (NOW() - v_part.started_at)))::int);
        IF v_elapsed_sec < (v_exam.min_submit_minutes * 60) THEN
            RETURN jsonb_build_object(
                'success', FALSE,
                'message', 'Belum dapat mengumpulkan ujian. Minimal waktu pengerjaan adalah ' || v_exam.min_submit_minutes || ' menit.'
            );
        END IF;
    END IF;

    RETURN public.cbt_internal_finalize_submission(v_part.id, 'SUBMITTED');
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. TEACHER INTEGRATION RPC: SYNC CBT RESULTS -> GURU-CERDAS academic_records
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cbt_teacher_sync_results_to_academic_records(
    p_exam_id UUID,
    p_assessment_name TEXT DEFAULT NULL,
    p_semester_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_exam public.cbt_exams%ROWTYPE;
    v_rec RECORD;
    v_synced INT := 0;
    v_assess TEXT;
    v_sem UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Autentikasi guru diperlukan.');
    END IF;

    SELECT * INTO v_exam FROM public.cbt_exams WHERE id = p_exam_id AND deleted_at IS NULL LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Data ujian tidak ditemukan.');
    END IF;

    IF v_exam.user_id <> v_uid AND NOT public.cbt_internal_is_admin(v_uid) THEN
        RETURN jsonb_build_object('success', FALSE, 'message', 'Akses ditolak untuk ujian ini.');
    END IF;

    v_assess := coalesce(NULLIF(trim(p_assessment_name), ''), v_exam.title);
    v_sem := coalesce(p_semester_id, v_exam.semester_id);

    FOR v_rec IN
        SELECT r.* FROM public.cbt_results r
        WHERE r.exam_id = p_exam_id AND r.synced_to_academic_records = FALSE
    LOOP
        INSERT INTO public.academic_records (
            student_id, subject, assessment_name, score, semester_id, user_id, notes
        )
        VALUES (
            v_rec.student_id, v_exam.subject, v_assess,
            round(v_rec.final_grade)::int, v_sem, v_exam.user_id,
            'Disinkronkan otomatis dari CBT (' || v_exam.title || ')'
        );

        UPDATE public.cbt_results SET synced_to_academic_records = TRUE WHERE id = v_rec.id;
        v_synced := v_synced + 1;
    END LOOP;

    RETURN jsonb_build_object('success', TRUE, 'synced_count', v_synced);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. EXPLICIT PRIVILEGE LOCKDOWN (Least Privilege)
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.cbt_internal_is_admin(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_internal_is_admin(UUID) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.cbt_internal_grade_question(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cbt_internal_finalize_submission(UUID, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_start_exam(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_save_answers_batch(TEXT, UUID, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_record_cheat(TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_record_cheat(TEXT, UUID, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_student_submit_exam(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cbt_student_submit_exam(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cbt_teacher_sync_results_to_academic_records(UUID, TEXT, UUID) TO authenticated;
