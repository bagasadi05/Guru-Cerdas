-- Migration: Exclude soft-deleted tasks from get_student_portal_data RPC
-- Preserves the full RPC definition from 20261208183000_add_ph_schedules_to_portal_rpc.sql
-- and adds AND t.deleted_at IS NULL on the public.tasks query.

DROP FUNCTION IF EXISTS public.get_student_portal_data(uuid, text);

CREATE OR REPLACE FUNCTION public.get_student_portal_data(student_id_param uuid, access_code_param text)
RETURNS TABLE(
    student json,
    reports json,
    "attendanceRecords" json,
    "academicRecords" json,
    violations json,
    "quizPoints" json,
    communications json,
    teacher json,
    schedules json,
    tasks json,
    announcements json,
    achievements json,
    "phSchedules" json
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_student_record RECORD;
    v_user_id UUID;
    v_class_id UUID;
    v_class_name TEXT;
BEGIN
    -- 1) Verify student access using student_id + access_code
    SELECT s.*, c.name AS class_name, s.user_id AS teacher_user_id
    INTO v_student_record
    FROM public.students s
    LEFT JOIN public.classes c ON s.class_id = c.id
    WHERE s.id = student_id_param
      AND s.access_code = access_code_param;

    IF v_student_record IS NULL THEN
        RETURN;
    END IF;

    v_user_id := v_student_record.teacher_user_id;
    v_class_id := v_student_record.class_id;
    v_class_name := v_student_record.class_name;

    -- 2) Return all validated portal data in a single round-trip
    RETURN QUERY
    SELECT
        json_build_object(
            'id', v_student_record.id,
            'name', v_student_record.name,
            'gender', v_student_record.gender,
            'class_id', v_student_record.class_id,
            'avatar_url', v_student_record.avatar_url,
            'access_code', v_student_record.access_code,
            'parent_name', v_student_record.parent_name,
            'parent_phone', v_student_record.parent_phone,
            'classes', json_build_object('name', v_student_record.class_name)
        )::json AS student,
        COALESCE((
            SELECT json_agg(row_to_json(r))
            FROM public.reports r
            WHERE r.student_id = student_id_param
        ), '[]'::json) AS reports,
        COALESCE((
            SELECT json_agg(row_to_json(a))
            FROM public.attendance a
            WHERE a.student_id = student_id_param
        ), '[]'::json) AS "attendanceRecords",
        COALESCE((
            SELECT json_agg(row_to_json(ar))
            FROM public.academic_records ar
            WHERE ar.student_id = student_id_param
        ), '[]'::json) AS "academicRecords",
        COALESCE((
            SELECT json_agg(row_to_json(v))
            FROM public.violations v
            WHERE v.student_id = student_id_param
        ), '[]'::json) AS violations,
        COALESCE((
            SELECT json_agg(row_to_json(q))
            FROM public.quiz_points q
            WHERE q.student_id = student_id_param
        ), '[]'::json) AS "quizPoints",
        COALESCE((
            SELECT json_agg(row_to_json(c) ORDER BY c.created_at)
            FROM public.communications c
            WHERE c.student_id = student_id_param
        ), '[]'::json) AS communications,
        json_build_object(
            'user_id', v_user_id,
            'full_name', 'Wali Kelas',
            'avatar_url', 'https://i.pravatar.cc/150?u=' || COALESCE(v_user_id::text, 'guru')
        )::json AS teacher,
        COALESCE((
            SELECT json_agg(row_to_json(sch) ORDER BY
                CASE
                    WHEN sch.day = 'Senin' THEN 1
                    WHEN sch.day = 'Selasa' THEN 2
                    WHEN sch.day = 'Rabu' THEN 3
                    WHEN sch.day = 'Kamis' THEN 4
                    WHEN sch.day = 'Jumat' THEN 5
                    WHEN sch.day = 'Sabtu' THEN 6
                    ELSE 7
                END, sch.start_time)
            FROM public.schedules sch
            WHERE sch.class_id = v_class_name
        ), '[]'::json) AS schedules,
        COALESCE((
            SELECT json_agg(row_to_json(t) ORDER BY t.due_date DESC)
            FROM public.tasks t
            WHERE t.class_id = v_class_id
              AND t.deleted_at IS NULL
        ), '[]'::json) AS tasks,
        COALESCE((
            SELECT json_agg(row_to_json(ann) ORDER BY ann.date DESC, ann.created_at DESC)
            FROM (
                SELECT * FROM public.announcements
                WHERE audience_type IN ('all', 'parent')
                ORDER BY date DESC
                LIMIT 5
            ) ann
        ), '[]'::json) AS announcements,
        COALESCE((
            SELECT json_agg(row_to_json(ach) ORDER BY ach.date DESC)
            FROM public.student_achievements ach
            WHERE ach.student_id = student_id_param
        ), '[]'::json) AS achievements,
        COALESCE((
            SELECT json_agg(
                json_build_object(
                    'id', ph.id,
                    'subject', ph.subject,
                    'date', ph.date,
                    'period_label', ph.period_label,
                    'semester_id', ph.semester_id
                )
                ORDER BY ph.date ASC
            )
            FROM public.ph_schedules ph
            WHERE ph.class_id = v_class_id
              AND ph.deleted_at IS NULL
        ), '[]'::json) AS "phSchedules";
END;
$function$;

REVOKE ALL ON FUNCTION public.get_student_portal_data(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_portal_data(uuid, text) TO anon, authenticated;
