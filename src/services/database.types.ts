export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      _backup_violation_type_20261003: {
        Row: {
          id: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          type?: string | null
        }
        Update: {
          id?: string | null
          type?: string | null
        }
        Relationships: []
      }
      academic_records: {
        Row: {
          assessment_name: string | null
          created_at: string
          deleted_at: string | null
          id: string
          notes: string
          score: number
          semester_id: string | null
          student_id: string
          subject: string
          user_id: string
          version: number | null
        }
        ComputedFields: never
        Insert: {
          assessment_name?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          notes: string
          score: number
          semester_id?: string | null
          student_id: string
          subject: string
          user_id: string
          version?: number | null
        }
        Update: {
          assessment_name?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          notes?: string
          score?: number
          semester_id?: string | null
          student_id?: string
          subject?: string
          user_id?: string
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "academic_records_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academic_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      academic_years: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          end_date: string
          id: string
          is_active: boolean | null
          name: string
          start_date: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          end_date: string
          id?: string
          is_active?: boolean | null
          name: string
          start_date: string
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          end_date?: string
          id?: string
          is_active?: boolean | null
          name?: string
          start_date?: string
          user_id?: string | null
        }
        Relationships: []
      }
      action_history: {
        Row: {
          action_type: string
          affected_ids: string[]
          can_undo: boolean | null
          created_at: string | null
          description: string | null
          entity_type: string
          expires_at: string
          id: string
          previous_state: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          affected_ids: string[]
          can_undo?: boolean | null
          created_at?: string | null
          description?: string | null
          entity_type: string
          expires_at: string
          id?: string
          previous_state?: Json | null
          user_id: string
        }
        Update: {
          action_type?: string
          affected_ids?: string[]
          can_undo?: boolean | null
          created_at?: string | null
          description?: string | null
          entity_type?: string
          expires_at?: string
          id?: string
          previous_state?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      ai_content_job_requests: {
        Row: {
          created_at: string
          id: string
          job_id: string
          request_fingerprint: string
          requested_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          job_id: string
          request_fingerprint: string
          requested_by: string
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string
          request_fingerprint?: string
          requested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_content_job_requests_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "ai_content_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_content_jobs: {
        Row: {
          attempt_count: number
          completed_at: string | null
          created_at: string
          error_code: string | null
          error_detail: string | null
          id: string
          input_json: NonNullable<Json>
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          model: string | null
          next_retry_at: string | null
          provider: string | null
          request_fingerprint: string
          requested_by: string
          result_json: Json | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          completed_at?: string | null
          created_at?: string
          error_code?: string | null
          error_detail?: string | null
          id?: string
          input_json: NonNullable<Json>
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          model?: string | null
          next_retry_at?: string | null
          provider?: string | null
          request_fingerprint: string
          requested_by: string
          result_json?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          completed_at?: string | null
          created_at?: string
          error_code?: string | null
          error_detail?: string | null
          id?: string
          input_json?: NonNullable<Json>
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          model?: string | null
          next_retry_at?: string | null
          provider?: string | null
          request_fingerprint?: string
          requested_by?: string
          result_json?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_generation_attempts: {
        Row: {
          attempt_number: number
          cached_tokens: number | null
          created_at: string
          error_category: string | null
          error_detail: string | null
          finished_at: string | null
          http_status: number | null
          id: string
          input_tokens: number | null
          job_id: string
          latency_ms: number | null
          model: string | null
          output_tokens: number | null
          provider: string
          provider_request_id: string | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_number: number
          cached_tokens?: number | null
          created_at?: string
          error_category?: string | null
          error_detail?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          input_tokens?: number | null
          job_id: string
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          provider: string
          provider_request_id?: string | null
          started_at?: string
        }
        Update: {
          attempt_number?: number
          cached_tokens?: number | null
          created_at?: string
          error_category?: string | null
          error_detail?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          input_tokens?: number | null
          job_id?: string
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          provider?: string
          provider_request_id?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_generation_attempts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "ai_content_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_generation_queue: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          job_type: string
          result_content: string | null
          status: string
          updated_at: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          job_type: string
          result_content?: string | null
          status?: string
          updated_at?: string
          user_id: string
          user_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          job_type?: string
          result_content?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      ai_insights: {
        Row: {
          created_at: string
          date: string
          id: string
          insight_data: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date?: string
          id?: string
          insight_data: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          insight_data?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          audience_type: string | null
          content: string
          created_at: string | null
          date: string | null
          deleted_at: string | null
          id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          audience_type?: string | null
          content: string
          created_at?: string | null
          date?: string | null
          deleted_at?: string | null
          id?: string
          title: string
          updated_at?: string | null
        }
        Update: {
          audience_type?: string | null
          content?: string
          created_at?: string | null
          date?: string | null
          deleted_at?: string | null
          id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      attendance: {
        Row: {
          created_at: string
          date: string
          deleted_at: string | null
          id: string
          notes: string | null
          official_at: string | null
          official_by: string | null
          official_status:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          semester_id: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          teacher_id: string | null
          teacher_status:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          official_at?: string | null
          official_by?: string | null
          official_status?:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          semester_id?: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          teacher_id?: string | null
          teacher_status?:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          user_id: string
        }
        Update: {
          created_at?: string
          date?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          official_at?: string | null
          official_by?: string | null
          official_status?:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          semester_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id?: string
          teacher_id?: string | null
          teacher_status?:
            | Database["public"]["Enums"]["attendance_status"]
            | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_archive: {
        Row: {
          archived_at: string | null
          created_at: string
          date: string
          deleted_at: string | null
          id: string
          notes: string | null
          original_semester_id: string | null
          semester_id: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          date: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          original_semester_id?: string | null
          semester_id?: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          date?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          original_semester_id?: string | null
          semester_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id?: string
          user_id?: string
        }
        Relationships: []
      }
      attitude_records: {
        Row: {
          assessment_name: string
          created_at: string
          date: string | null
          deleted_at: string | null
          id: string
          notes: string | null
          semester_id: string | null
          social_description: string | null
          social_predicate: string | null
          spiritual_description: string | null
          spiritual_predicate: string | null
          student_id: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_name?: string
          created_at?: string
          date?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          semester_id?: string | null
          social_description?: string | null
          social_predicate?: string | null
          spiritual_description?: string | null
          spiritual_predicate?: string | null
          student_id: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          assessment_name?: string
          created_at?: string
          date?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          semester_id?: string | null
          social_description?: string | null
          social_predicate?: string | null
          spiritual_description?: string | null
          spiritual_predicate?: string | null
          student_id?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attitude_records_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attitude_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          record_id: string
          session_id: string | null
          table_name: string
          user_agent: string | null
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          record_id: string
          session_id?: string | null
          table_name: string
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string
          session_id?: string | null
          table_name?: string
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      backup_runs: {
        Row: {
          backup_key: string | null
          completed_at: string | null
          error_message: string | null
          id: string
          metadata: Json | null
          size_bytes: number | null
          started_at: string | null
          status: string | null
          tables_count: number | null
          total_rows: number | null
        }
        ComputedFields: never
        Insert: {
          backup_key?: string | null
          completed_at?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json | null
          size_bytes?: number | null
          started_at?: string | null
          status?: string | null
          tables_count?: number | null
          total_rows?: number | null
        }
        Update: {
          backup_key?: string | null
          completed_at?: string | null
          error_message?: string | null
          id?: string
          metadata?: Json | null
          size_bytes?: number | null
          started_at?: string | null
          status?: string | null
          tables_count?: number | null
          total_rows?: number | null
        }
        Relationships: []
      }
      bintang_daily_observations: {
        Row: {
          aspect: string
          created_at: string
          date: string
          id: string
          is_positive: boolean
          observation: string
          student_id: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aspect: string
          created_at?: string
          date: string
          id?: string
          is_positive?: boolean
          observation: string
          student_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          aspect?: string
          created_at?: string
          date?: string
          id?: string
          is_positive?: boolean
          observation?: string
          student_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bintang_daily_observations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      bintang_mentoring_logs: {
        Row: {
          created_at: string
          date: string
          id: string
          mentor_id: string
          mentor_role: string
          notes: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          mentor_id: string
          mentor_role: string
          notes: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          mentor_id?: string
          mentor_role?: string
          notes?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bintang_mentoring_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      bintang_monthly_evaluations: {
        Row: {
          adab_notes: string | null
          adab_score: string | null
          catatan_wali: string | null
          created_at: string
          evaluator_id: string
          id: string
          is_published: boolean
          kedisiplinan_notes: string | null
          kedisiplinan_score: string | null
          kerapian_notes: string | null
          kerapian_score: string | null
          manual_aspects: string[] | null
          month: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adab_notes?: string | null
          adab_score?: string | null
          catatan_wali?: string | null
          created_at?: string
          evaluator_id: string
          id?: string
          is_published?: boolean
          kedisiplinan_notes?: string | null
          kedisiplinan_score?: string | null
          kerapian_notes?: string | null
          kerapian_score?: string | null
          manual_aspects?: string[] | null
          month: string
          student_id: string
          updated_at?: string
        }
        Update: {
          adab_notes?: string | null
          adab_score?: string | null
          catatan_wali?: string | null
          created_at?: string
          evaluator_id?: string
          id?: string
          is_published?: boolean
          kedisiplinan_notes?: string | null
          kedisiplinan_score?: string | null
          kerapian_notes?: string | null
          kerapian_score?: string | null
          manual_aspects?: string[] | null
          month?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bintang_monthly_evaluations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_answers: {
        Row: {
          exam_id: string
          id: string
          is_correct: string
          is_doubt: boolean
          max_score: number
          participant_id: string
          question_id: string
          score_obtained: number
          student_answer: Json | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          exam_id: string
          id?: string
          is_correct?: string
          is_doubt?: boolean
          max_score?: number
          participant_id: string
          question_id: string
          score_obtained?: number
          student_answer?: Json | null
          student_id: string
          updated_at?: string
        }
        Update: {
          exam_id?: string
          id?: string
          is_correct?: string
          is_doubt?: boolean
          max_score?: number
          participant_id?: string
          question_id?: string
          score_obtained?: number
          student_answer?: Json | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cbt_answers_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_answers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "cbt_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "cbt_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_answers_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_cheat_logs: {
        Row: {
          created_at: string
          exam_id: string
          id: string
          participant_id: string
          student_id: string
          violation_count: number
          violation_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_id: string
          id?: string
          participant_id: string
          student_id: string
          violation_count?: number
          violation_type?: string
        }
        Update: {
          created_at?: string
          exam_id?: string
          id?: string
          participant_id?: string
          student_id?: string
          violation_count?: number
          violation_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cbt_cheat_logs_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_cheat_logs_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "cbt_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_cheat_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_exam_questions: {
        Row: {
          audio_max_plays: number
          audio_url: string | null
          exam_id: string
          id: string
          order_number: number
          question_id: string
          question_snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          audio_max_plays?: number
          audio_url?: string | null
          exam_id: string
          id?: string
          order_number: number
          question_id: string
          question_snapshot: NonNullable<Json>
        }
        Update: {
          audio_max_plays?: number
          audio_url?: string | null
          exam_id?: string
          id?: string
          order_number?: number
          question_id?: string
          question_snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "cbt_exam_questions_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_exam_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "cbt_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_exams: {
        Row: {
          bank_id: string
          created_at: string
          deleted_at: string | null
          duration_minutes: number
          end_time: string
          exam_date: string
          id: string
          kkm: number
          max_attempts: number
          max_cheat_violations: number
          min_submit_minutes: number
          question_count: number
          randomize_options: boolean
          randomize_questions: boolean
          selection_method: string
          semester_id: string | null
          show_discussion: boolean
          show_score: boolean
          start_time: string
          status: string
          subject: string
          target_class_ids: string[]
          timezone: string
          title: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bank_id: string
          created_at?: string
          deleted_at?: string | null
          duration_minutes?: number
          end_time: string
          exam_date: string
          id?: string
          kkm?: number
          max_attempts?: number
          max_cheat_violations?: number
          min_submit_minutes?: number
          question_count?: number
          randomize_options?: boolean
          randomize_questions?: boolean
          selection_method?: string
          semester_id?: string | null
          show_discussion?: boolean
          show_score?: boolean
          start_time: string
          status?: string
          subject: string
          target_class_ids?: string[]
          timezone?: string
          title: string
          token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bank_id?: string
          created_at?: string
          deleted_at?: string | null
          duration_minutes?: number
          end_time?: string
          exam_date?: string
          id?: string
          kkm?: number
          max_attempts?: number
          max_cheat_violations?: number
          min_submit_minutes?: number
          question_count?: number
          randomize_options?: boolean
          randomize_questions?: boolean
          selection_method?: string
          semester_id?: string | null
          show_discussion?: boolean
          show_score?: boolean
          start_time?: string
          status?: string
          subject?: string
          target_class_ids?: string[]
          timezone?: string
          title?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cbt_exams_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "cbt_question_banks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_exams_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_participants: {
        Row: {
          attempt_number: number
          class_id: string | null
          exam_id: string
          id: string
          option_order: NonNullable<Json>
          question_order: NonNullable<Json>
          server_deadline: string
          started_at: string
          status: string
          student_id: string
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number
          class_id?: string | null
          exam_id: string
          id?: string
          option_order?: NonNullable<Json>
          question_order?: NonNullable<Json>
          server_deadline: string
          started_at?: string
          status?: string
          student_id: string
          submitted_at?: string | null
        }
        Update: {
          attempt_number?: number
          class_id?: string | null
          exam_id?: string
          id?: string
          option_order?: NonNullable<Json>
          question_order?: NonNullable<Json>
          server_deadline?: string
          started_at?: string
          status?: string
          student_id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cbt_participants_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_participants_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_participants_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_question_banks: {
        Row: {
          created_at: string
          deleted_at: string | null
          grade_level: string | null
          id: string
          learning_objective: string | null
          subject: string
          title: string
          topic: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          grade_level?: string | null
          id?: string
          learning_objective?: string | null
          subject: string
          title: string
          topic?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          grade_level?: string | null
          id?: string
          learning_objective?: string | null
          subject?: string
          title?: string
          topic?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cbt_question_options: {
        Row: {
          id: string
          is_correct: boolean
          option_image_url: string | null
          option_label: string
          option_text: string
          pair_text: string | null
          question_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_correct?: boolean
          option_image_url?: string | null
          option_label: string
          option_text?: string
          pair_text?: string | null
          question_id: string
          sort_order?: number
        }
        Update: {
          id?: string
          is_correct?: boolean
          option_image_url?: string | null
          option_label?: string
          option_text?: string
          pair_text?: string | null
          question_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "cbt_question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "cbt_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_questions: {
        Row: {
          answer_key_json: Json | null
          audio_max_plays: number
          audio_url: string | null
          bank_id: string
          created_at: string
          deleted_at: string | null
          difficulty: string
          discussion: string | null
          id: string
          question_image_url: string | null
          question_text: string
          question_type: string
          scoring_mode: string
          updated_at: string
          user_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          answer_key_json?: Json | null
          audio_max_plays?: number
          audio_url?: string | null
          bank_id: string
          created_at?: string
          deleted_at?: string | null
          difficulty?: string
          discussion?: string | null
          id?: string
          question_image_url?: string | null
          question_text?: string
          question_type: string
          scoring_mode?: string
          updated_at?: string
          user_id: string
          weight?: number
        }
        Update: {
          answer_key_json?: Json | null
          audio_max_plays?: number
          audio_url?: string | null
          bank_id?: string
          created_at?: string
          deleted_at?: string | null
          difficulty?: string
          discussion?: string | null
          id?: string
          question_image_url?: string | null
          question_text?: string
          question_type?: string
          scoring_mode?: string
          updated_at?: string
          user_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "cbt_questions_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "cbt_question_banks"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_results: {
        Row: {
          class_id: string | null
          correct_count: number
          exam_id: string
          final_grade: number
          id: string
          is_passed: boolean
          participant_id: string
          student_id: string
          submitted_at: string
          synced_to_academic_records: boolean
          total_max_score: number
          total_score_obtained: number
          unanswered_count: number
          wrong_count: number
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          correct_count?: number
          exam_id: string
          final_grade?: number
          id?: string
          is_passed?: boolean
          participant_id: string
          student_id: string
          submitted_at?: string
          synced_to_academic_records?: boolean
          total_max_score?: number
          total_score_obtained?: number
          unanswered_count?: number
          wrong_count?: number
        }
        Update: {
          class_id?: string | null
          correct_count?: number
          exam_id?: string
          final_grade?: number
          id?: string
          is_passed?: boolean
          participant_id?: string
          student_id?: string
          submitted_at?: string
          synced_to_academic_records?: boolean
          total_max_score?: number
          total_score_obtained?: number
          unanswered_count?: number
          wrong_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "cbt_results_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_results_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_results_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: true
            referencedRelation: "cbt_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_results_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      cbt_student_sessions: {
        Row: {
          created_at: string
          device_fingerprint: string | null
          exam_id: string
          expires_at: string
          student_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_fingerprint?: string | null
          exam_id: string
          expires_at: string
          student_id: string
          token: string
        }
        Update: {
          created_at?: string
          device_fingerprint?: string | null
          exam_id?: string
          expires_at?: string
          student_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cbt_student_sessions_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "cbt_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cbt_student_sessions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          academic_year: string | null
          created_at: string
          deleted_at: string | null
          grade_level: number | null
          id: string
          is_archived: boolean
          name: string
          updated_at: string | null
          user_id: string
          wali_kelas_id: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year?: string | null
          created_at?: string
          deleted_at?: string | null
          grade_level?: number | null
          id?: string
          is_archived?: boolean
          name: string
          updated_at?: string | null
          user_id: string
          wali_kelas_id?: string | null
        }
        Update: {
          academic_year?: string | null
          created_at?: string
          deleted_at?: string | null
          grade_level?: number | null
          id?: string
          is_archived?: boolean
          name?: string
          updated_at?: string | null
          user_id?: string
          wali_kelas_id?: string | null
        }
        Relationships: []
      }
      communications: {
        Row: {
          attachment_name: string | null
          attachment_type: string | null
          attachment_url: string | null
          created_at: string
          deleted_at: string | null
          id: string
          is_read: boolean
          message: string
          parent_id: string | null
          sender: string
          student_id: string
          teacher_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_read?: boolean
          message: string
          parent_id?: string | null
          sender: string
          student_id: string
          teacher_id?: string | null
          user_id: string
        }
        Update: {
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_read?: boolean
          message?: string
          parent_id?: string | null
          sender?: string
          student_id?: string
          teacher_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "communications_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_input_log: {
        Row: {
          class_name: string
          created_at: string
          details: NonNullable<Json>
          id: string
          mode: string
          sent: boolean
          student_count: number
          teacher_id: string
          teacher_name: string
        }
        ComputedFields: never
        Insert: {
          class_name?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          mode: string
          sent?: boolean
          student_count?: number
          teacher_id: string
          teacher_name: string
        }
        Update: {
          class_name?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          mode?: string
          sent?: boolean
          student_count?: number
          teacher_id?: string
          teacher_name?: string
        }
        Relationships: []
      }
      deletion_audit: {
        Row: {
          created_at: string
          deleted_at: string
          deleted_by: string | null
          deletion_type: string
          id: string
          record_id: string
          restored_at: string | null
          row_snapshot: Json | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string
          deleted_by?: string | null
          deletion_type?: string
          id?: string
          record_id: string
          restored_at?: string | null
          row_snapshot?: Json | null
          table_name: string
        }
        Update: {
          created_at?: string
          deleted_at?: string
          deleted_by?: string | null
          deletion_type?: string
          id?: string
          record_id?: string
          restored_at?: string | null
          row_snapshot?: Json | null
          table_name?: string
        }
        Relationships: []
      }
      export_templates: {
        Row: {
          config: NonNullable<Json>
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string | null
          id?: string
          name: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      extracurricular_attendance: {
        Row: {
          created_at: string | null
          date: string
          deleted_at: string | null
          extracurricular_id: string | null
          extracurricular_student_id: string | null
          id: string
          notes: string | null
          semester_id: string | null
          status: string
          student_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          date: string
          deleted_at?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          id?: string
          notes?: string | null
          semester_id?: string | null
          status: string
          student_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          date?: string
          deleted_at?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          id?: string
          notes?: string | null
          semester_id?: string | null
          status?: string
          student_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "extracurricular_attendance_extracurricular_id_fkey"
            columns: ["extracurricular_id"]
            isOneToOne: false
            referencedRelation: "extracurriculars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_attendance_extracurricular_student_id_fkey"
            columns: ["extracurricular_student_id"]
            isOneToOne: false
            referencedRelation: "extracurricular_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_attendance_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      extracurricular_grades: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          description: string | null
          extracurricular_id: string | null
          extracurricular_student_id: string | null
          grade: string | null
          id: string
          notes: string | null
          score: number | null
          semester_id: string | null
          student_id: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          grade?: string | null
          id?: string
          notes?: string | null
          score?: number | null
          semester_id?: string | null
          student_id?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          grade?: string | null
          id?: string
          notes?: string | null
          score?: number | null
          semester_id?: string | null
          student_id?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "extracurricular_grades_extracurricular_id_fkey"
            columns: ["extracurricular_id"]
            isOneToOne: false
            referencedRelation: "extracurriculars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_grades_extracurricular_student_id_fkey"
            columns: ["extracurricular_student_id"]
            isOneToOne: false
            referencedRelation: "extracurricular_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_grades_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extracurricular_grades_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      extracurricular_students: {
        Row: {
          class_name: string | null
          created_at: string | null
          deleted_at: string | null
          gender: Database["public"]["Enums"]["gender_enum"] | null
          id: string
          name: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          class_name?: string | null
          created_at?: string | null
          deleted_at?: string | null
          gender?: Database["public"]["Enums"]["gender_enum"] | null
          id?: string
          name: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          class_name?: string | null
          created_at?: string | null
          deleted_at?: string | null
          gender?: Database["public"]["Enums"]["gender_enum"] | null
          id?: string
          name?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      extracurriculars: {
        Row: {
          category: string | null
          coach_name: string | null
          created_at: string | null
          deleted_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          max_participants: number | null
          name: string
          schedule_day: string | null
          schedule_time: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          coach_name?: string | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          max_participants?: number | null
          name: string
          schedule_day?: string | null
          schedule_time?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          category?: string | null
          coach_name?: string | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          max_participants?: number | null
          name?: string
          schedule_day?: string | null
          schedule_time?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      grade_promotion_batches: {
        Row: {
          copy_teacher_assignments: boolean
          created_at: string
          draft_allocations: NonNullable<Json>
          executed_at: string | null
          executed_by: string | null
          execution_summary: NonNullable<Json>
          from_academic_year_id: string | null
          from_semester_id: string | null
          id: string
          status: string
          to_academic_year_id: string | null
          to_semester_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          copy_teacher_assignments?: boolean
          created_at?: string
          draft_allocations?: NonNullable<Json>
          executed_at?: string | null
          executed_by?: string | null
          execution_summary?: NonNullable<Json>
          from_academic_year_id?: string | null
          from_semester_id?: string | null
          id?: string
          status?: string
          to_academic_year_id?: string | null
          to_semester_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          copy_teacher_assignments?: boolean
          created_at?: string
          draft_allocations?: NonNullable<Json>
          executed_at?: string | null
          executed_by?: string | null
          execution_summary?: NonNullable<Json>
          from_academic_year_id?: string | null
          from_semester_id?: string | null
          id?: string
          status?: string
          to_academic_year_id?: string | null
          to_semester_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grade_promotion_batches_from_academic_year_id_fkey"
            columns: ["from_academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grade_promotion_batches_from_semester_id_fkey"
            columns: ["from_semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grade_promotion_batches_to_academic_year_id_fkey"
            columns: ["to_academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grade_promotion_batches_to_semester_id_fkey"
            columns: ["to_semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      homework: {
        Row: {
          class_id: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          due_date: string | null
          id: string
          subject: string
          teacher_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          subject: string
          teacher_id?: string | null
          title: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          subject?: string
          teacher_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      humanizer_wallets: {
        Row: {
          balance_words: number
          created_at: string
          updated_at: string
          user_id: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          balance_words: number
          created_at?: string
          updated_at?: string
          user_id?: string | null
          wallet_id: string
        }
        Update: {
          balance_words?: number
          created_at?: string
          updated_at?: string
          user_id?: string | null
          wallet_id?: string
        }
        Relationships: []
      }
      internal_notifications: {
        Row: {
          action_url: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_url?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          title: string
          type: string
          user_id: string
        }
        Update: {
          action_url?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      kaldik_entries: {
        Row: {
          academic_year: string
          created_at: string
          id: string
          month: number
          notes: string | null
          updated_at: string
          user_id: string
          week_number: number
          week_type: string
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          created_at?: string
          id?: string
          month: number
          notes?: string | null
          updated_at?: string
          user_id: string
          week_number: number
          week_type: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          id?: string
          month?: number
          notes?: string | null
          updated_at?: string
          user_id?: string
          week_number?: number
          week_type?: string
        }
        Relationships: []
      }
      lesson_plans: {
        Row: {
          components: NonNullable<Json>
          created_at: string | null
          curriculum_approach: string
          deleted_at: string | null
          document_type: string
          generated_content: string | null
          generation_method: string | null
          id: string
          identity: NonNullable<Json>
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          components: NonNullable<Json>
          created_at?: string | null
          curriculum_approach: string
          deleted_at?: string | null
          document_type: string
          generated_content?: string | null
          generation_method?: string | null
          id?: string
          identity: NonNullable<Json>
          updated_at?: string | null
          user_id: string
        }
        Update: {
          components?: NonNullable<Json>
          created_at?: string | null
          curriculum_approach?: string
          deleted_at?: string | null
          document_type?: string
          generated_content?: string | null
          generation_method?: string | null
          id?: string
          identity?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      modul_ajar_ai_cache: {
        Row: {
          content: NonNullable<Json>
          contract_version: number
          created_at: string
          expires_at: string
          operation: string
          prompt_version: number
          request_fingerprint: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          contract_version: number
          created_at?: string
          expires_at?: string
          operation: string
          prompt_version: number
          request_fingerprint: string
          user_id: string
        }
        Update: {
          content?: NonNullable<Json>
          contract_version?: number
          created_at?: string
          expires_at?: string
          operation?: string
          prompt_version?: number
          request_fingerprint?: string
          user_id?: string
        }
        Relationships: []
      }
      modul_ajar_ai_usage: {
        Row: {
          attempts: NonNullable<Json>
          cache_hit: boolean
          created_at: string
          id: string
          input_tokens: number | null
          latency_ms: number
          operation: string
          output_tokens: number | null
          reasoning_tokens: number | null
          request_fingerprint: string
          status: string
          total_tokens: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: NonNullable<Json>
          cache_hit: boolean
          created_at?: string
          id?: string
          input_tokens?: number | null
          latency_ms: number
          operation: string
          output_tokens?: number | null
          reasoning_tokens?: number | null
          request_fingerprint: string
          status: string
          total_tokens?: number | null
          user_id: string
        }
        Update: {
          attempts?: NonNullable<Json>
          cache_hit?: boolean
          created_at?: string
          id?: string
          input_tokens?: number | null
          latency_ms?: number
          operation?: string
          output_tokens?: number | null
          reasoning_tokens?: number | null
          request_fingerprint?: string
          status?: string
          total_tokens?: number | null
          user_id?: string
        }
        Relationships: []
      }
      parent_push_rate_limits: {
        Row: {
          action_type: string
          request_count: number
          student_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          request_count?: number
          student_id: string
          window_start: string
        }
        Update: {
          action_type?: string
          request_count?: number
          student_id?: string
          window_start?: string
        }
        Relationships: []
      }
      ph_schedules: {
        Row: {
          class_id: string
          created_at: string
          created_by: string
          date: string
          deleted_at: string | null
          id: string
          period_label: string
          semester_id: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          created_by: string
          date: string
          deleted_at?: string | null
          id?: string
          period_label: string
          semester_id: string
          subject: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          created_by?: string
          date?: string
          deleted_at?: string | null
          id?: string
          period_label?: string
          semester_id?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ph_schedules_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ph_schedules_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_rpc_rate_limits: {
        Row: {
          action: string
          request_count: number
          subject: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action: string
          request_count?: number
          subject: string
          window_start: string
        }
        Update: {
          action?: string
          request_count?: number
          subject?: string
          window_start?: string
        }
        Relationships: []
      }
      promes_headers: {
        Row: {
          created_at: string
          id: string
          prota_id: string
          semester_number: number
          updated_at: string
          user_id: string
          weekly_jp_limit: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          prota_id: string
          semester_number: number
          updated_at?: string
          user_id: string
          weekly_jp_limit?: number
        }
        Update: {
          created_at?: string
          id?: string
          prota_id?: string
          semester_number?: number
          updated_at?: string
          user_id?: string
          weekly_jp_limit?: number
        }
        Relationships: [
          {
            foreignKeyName: "promes_headers_prota_id_fkey"
            columns: ["prota_id"]
            isOneToOne: false
            referencedRelation: "prota_headers"
            referencedColumns: ["id"]
          },
        ]
      }
      promes_week_allocations: {
        Row: {
          allocated_jp: number
          created_at: string
          id: string
          is_manual: boolean
          month_index: number
          promes_id: string
          prota_item_id: string
          updated_at: string
          week_number: number
        }
        ComputedFields: never
        Insert: {
          allocated_jp?: number
          created_at?: string
          id?: string
          is_manual?: boolean
          month_index: number
          promes_id: string
          prota_item_id: string
          updated_at?: string
          week_number: number
        }
        Update: {
          allocated_jp?: number
          created_at?: string
          id?: string
          is_manual?: boolean
          month_index?: number
          promes_id?: string
          prota_item_id?: string
          updated_at?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "promes_week_allocations_promes_id_fkey"
            columns: ["promes_id"]
            isOneToOne: false
            referencedRelation: "promes_headers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promes_week_allocations_prota_item_id_fkey"
            columns: ["prota_item_id"]
            isOneToOne: false
            referencedRelation: "prota_items"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_claims: {
        Row: {
          client_ip: string
          created_at: string
          id: string
          promo_code: string
          wallet_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_ip: string
          created_at?: string
          id?: string
          promo_code: string
          wallet_id?: string | null
        }
        Update: {
          client_ip?: string
          created_at?: string
          id?: string
          promo_code?: string
          wallet_id?: string | null
        }
        Relationships: []
      }
      prota_headers: {
        Row: {
          academic_year: string
          created_at: string
          curriculum: string
          grade_level: string
          id: string
          phase: string | null
          reserve_jp_sem1: number
          reserve_jp_sem2: number
          subject: string
          updated_at: string
          user_id: string
          weekly_jp_quota: number
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          created_at?: string
          curriculum?: string
          grade_level: string
          id?: string
          phase?: string | null
          reserve_jp_sem1?: number
          reserve_jp_sem2?: number
          subject: string
          updated_at?: string
          user_id: string
          weekly_jp_quota?: number
        }
        Update: {
          academic_year?: string
          created_at?: string
          curriculum?: string
          grade_level?: string
          id?: string
          phase?: string | null
          reserve_jp_sem1?: number
          reserve_jp_sem2?: number
          subject?: string
          updated_at?: string
          user_id?: string
          weekly_jp_quota?: number
        }
        Relationships: []
      }
      prota_items: {
        Row: {
          core_topic: string
          created_at: string
          element_or_domain: string
          id: string
          learning_objective_code: string
          learning_objective_text: string
          order_index: number
          prota_id: string
          semester_number: number
          target_jp: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          core_topic?: string
          created_at?: string
          element_or_domain?: string
          id?: string
          learning_objective_code?: string
          learning_objective_text?: string
          order_index?: number
          prota_id: string
          semester_number: number
          target_jp?: number
          updated_at?: string
        }
        Update: {
          core_topic?: string
          created_at?: string
          element_or_domain?: string
          id?: string
          learning_objective_code?: string
          learning_objective_text?: string
          order_index?: number
          prota_id?: string
          semester_number?: number
          target_jp?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prota_items_prota_id_fkey"
            columns: ["prota_id"]
            isOneToOne: false
            referencedRelation: "prota_headers"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          is_active: boolean
          last_seen_at: string
          p256dh: string
          student_id: string | null
          updated_at: string
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          p256dh: string
          student_id?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string
          p256dh?: string
          student_id?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_points: {
        Row: {
          category: string | null
          created_at: string
          deleted_at: string | null
          id: string
          is_used: boolean | null
          max_points: number
          points: number
          quiz_date: string
          quiz_name: string
          semester_id: string | null
          student_id: string
          subject: string | null
          used_at: string | null
          used_for_subject: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_used?: boolean | null
          max_points: number
          points: number
          quiz_date: string
          quiz_name: string
          semester_id?: string | null
          student_id: string
          subject?: string | null
          used_at?: string | null
          used_for_subject?: string | null
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_used?: boolean | null
          max_points?: number
          points?: number
          quiz_date?: string
          quiz_name?: string
          semester_id?: string | null
          student_id?: string
          subject?: string | null
          used_at?: string | null
          used_for_subject?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_points_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_points_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          action_type: string
          id: string
          request_count: number | null
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          id?: string
          request_count?: number | null
          user_id: string
          window_start?: string
        }
        Update: {
          action_type?: string
          id?: string
          request_count?: number | null
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      ref_bank_tp_iktp: {
        Row: {
          cp_id: string | null
          created_at: string | null
          id: string
          iktp: NonNullable<Json>
          is_verified: boolean | null
          tujuan_pembelajaran: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cp_id?: string | null
          created_at?: string | null
          id?: string
          iktp?: NonNullable<Json>
          is_verified?: boolean | null
          tujuan_pembelajaran: string
          updated_at?: string | null
        }
        Update: {
          cp_id?: string | null
          created_at?: string | null
          id?: string
          iktp?: NonNullable<Json>
          is_verified?: boolean | null
          tujuan_pembelajaran?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ref_bank_tp_iktp_cp_id_fkey"
            columns: ["cp_id"]
            isOneToOne: false
            referencedRelation: "ref_capaian_pembelajaran"
            referencedColumns: ["id"]
          },
        ]
      }
      ref_boilerplate_topik: {
        Row: {
          ai_dynamic_content: Json | null
          content_status: string | null
          content_version: number
          created_at: string | null
          daftar_pustaka: NonNullable<Json>
          fase: string | null
          generated_by_model: string | null
          generated_by_provider: string | null
          generation_metadata: NonNullable<Json>
          id: string
          is_verified: boolean | null
          konten_json: Json | null
          lkpd_tugas: string
          mata_pelajaran: string
          owner_id: string | null
          pemahaman_bermakna: NonNullable<Json>
          pengayaan: NonNullable<Json>
          pertanyaan_pemantik: NonNullable<Json>
          prompt_version: string | null
          quality_score: number | null
          remedial: NonNullable<Json>
          request_fingerprint: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          soal_evaluasi: string
          sumber_regulasi: string | null
          topik: string
          tujuan_pembelajaran: NonNullable<Json>
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          ai_dynamic_content?: Json | null
          content_status?: string | null
          content_version?: number
          created_at?: string | null
          daftar_pustaka?: NonNullable<Json>
          fase?: string | null
          generated_by_model?: string | null
          generated_by_provider?: string | null
          generation_metadata?: NonNullable<Json>
          id?: string
          is_verified?: boolean | null
          konten_json?: Json | null
          lkpd_tugas: string
          mata_pelajaran: string
          owner_id?: string | null
          pemahaman_bermakna?: NonNullable<Json>
          pengayaan?: NonNullable<Json>
          pertanyaan_pemantik?: NonNullable<Json>
          prompt_version?: string | null
          quality_score?: number | null
          remedial?: NonNullable<Json>
          request_fingerprint?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          soal_evaluasi: string
          sumber_regulasi?: string | null
          topik: string
          tujuan_pembelajaran?: NonNullable<Json>
          updated_at?: string | null
        }
        Update: {
          ai_dynamic_content?: Json | null
          content_status?: string | null
          content_version?: number
          created_at?: string | null
          daftar_pustaka?: NonNullable<Json>
          fase?: string | null
          generated_by_model?: string | null
          generated_by_provider?: string | null
          generation_metadata?: NonNullable<Json>
          id?: string
          is_verified?: boolean | null
          konten_json?: Json | null
          lkpd_tugas?: string
          mata_pelajaran?: string
          owner_id?: string | null
          pemahaman_bermakna?: NonNullable<Json>
          pengayaan?: NonNullable<Json>
          pertanyaan_pemantik?: NonNullable<Json>
          prompt_version?: string | null
          quality_score?: number | null
          remedial?: NonNullable<Json>
          request_fingerprint?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          soal_evaluasi?: string
          sumber_regulasi?: string | null
          topik?: string
          tujuan_pembelajaran?: NonNullable<Json>
          updated_at?: string | null
        }
        Relationships: []
      }
      ref_capaian_pembelajaran: {
        Row: {
          created_at: string | null
          deskripsi_cp: string
          elemen: string | null
          fase: string
          id: string
          is_verified: boolean | null
          mata_pelajaran: string
          sumber_regulasi: string | null
          tahun: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deskripsi_cp: string
          elemen?: string | null
          fase: string
          id?: string
          is_verified?: boolean | null
          mata_pelajaran: string
          sumber_regulasi?: string | null
          tahun?: number | null
        }
        Update: {
          created_at?: string | null
          deskripsi_cp?: string
          elemen?: string | null
          fase?: string
          id?: string
          is_verified?: boolean | null
          mata_pelajaran?: string
          sumber_regulasi?: string | null
          tahun?: number | null
        }
        Relationships: []
      }
      ref_materi_insersi: {
        Row: {
          created_at: string | null
          frasa_tp: string
          id: string
          konteks_penggunaan: string
          konten: string
          tema_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          frasa_tp: string
          id?: string
          konteks_penggunaan: string
          konten: string
          tema_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          frasa_tp?: string
          id?: string
          konteks_penggunaan?: string
          konten?: string
          tema_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ref_materi_insersi_tema_id_fkey"
            columns: ["tema_id"]
            isOneToOne: false
            referencedRelation: "ref_tema_kbc"
            referencedColumns: ["id"]
          },
        ]
      }
      ref_model_pembelajaran: {
        Row: {
          cocok_untuk: Json | null
          created_at: string | null
          id: string
          kategori: string | null
          kekurangan: Json | null
          kelebihan: Json | null
          nama_model: string
          sintaks_inti: NonNullable<Json>
          sintaks_pendahuluan: NonNullable<Json>
          sintaks_penutup: NonNullable<Json>
          sumber: string | null
        }
        ComputedFields: never
        Insert: {
          cocok_untuk?: Json | null
          created_at?: string | null
          id?: string
          kategori?: string | null
          kekurangan?: Json | null
          kelebihan?: Json | null
          nama_model: string
          sintaks_inti?: NonNullable<Json>
          sintaks_pendahuluan?: NonNullable<Json>
          sintaks_penutup?: NonNullable<Json>
          sumber?: string | null
        }
        Update: {
          cocok_untuk?: Json | null
          created_at?: string | null
          id?: string
          kategori?: string | null
          kekurangan?: Json | null
          kelebihan?: Json | null
          nama_model?: string
          sintaks_inti?: NonNullable<Json>
          sintaks_pendahuluan?: NonNullable<Json>
          sintaks_penutup?: NonNullable<Json>
          sumber?: string | null
        }
        Relationships: []
      }
      ref_rubrik_template: {
        Row: {
          baik: string
          created_at: string | null
          cukup: string
          id: string
          kategori: string
          kriteria: string
          perlu_bimbingan: string
          sangat_baik: string
          updated_at: string | null
          urutan: number
        }
        ComputedFields: never
        Insert: {
          baik: string
          created_at?: string | null
          cukup: string
          id?: string
          kategori: string
          kriteria: string
          perlu_bimbingan: string
          sangat_baik: string
          updated_at?: string | null
          urutan: number
        }
        Update: {
          baik?: string
          created_at?: string | null
          cukup?: string
          id?: string
          kategori?: string
          kriteria?: string
          perlu_bimbingan?: string
          sangat_baik?: string
          updated_at?: string | null
          urutan?: number
        }
        Relationships: []
      }
      ref_sintaks_kegiatan: {
        Row: {
          created_at: string | null
          estimasi_menit_persen: number
          id: string
          kegiatan_guru: string
          kegiatan_siswa: string
          model_id: string | null
          nama_langkah: string
          updated_at: string | null
          urutan: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          estimasi_menit_persen?: number
          id?: string
          kegiatan_guru: string
          kegiatan_siswa: string
          model_id?: string | null
          nama_langkah: string
          updated_at?: string | null
          urutan: number
        }
        Update: {
          created_at?: string | null
          estimasi_menit_persen?: number
          id?: string
          kegiatan_guru?: string
          kegiatan_siswa?: string
          model_id?: string | null
          nama_langkah?: string
          updated_at?: string | null
          urutan?: number
        }
        Relationships: [
          {
            foreignKeyName: "ref_sintaks_kegiatan_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "ref_model_pembelajaran"
            referencedColumns: ["id"]
          },
        ]
      }
      ref_subject_alias: {
        Row: {
          alias: string
          canonical: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          canonical: string
          created_at?: string
        }
        Update: {
          alias?: string
          canonical?: string
          created_at?: string
        }
        Relationships: []
      }
      ref_tema_kbc: {
        Row: {
          created_at: string | null
          deskripsi: string | null
          id: string
          nama_tema: string
          tujuan: string
          updated_at: string | null
          urutan: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deskripsi?: string | null
          id: string
          nama_tema: string
          tujuan: string
          updated_at?: string | null
          urutan?: number
        }
        Update: {
          created_at?: string | null
          deskripsi?: string | null
          id?: string
          nama_tema?: string
          tujuan?: string
          updated_at?: string | null
          urutan?: number
        }
        Relationships: []
      }
      reports: {
        Row: {
          attachment_url: string | null
          category: string | null
          created_at: string
          date: string
          deleted_at: string | null
          id: string
          notes: string
          student_id: string
          tags: string[] | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          date: string
          deleted_at?: string | null
          id?: string
          notes: string
          student_id: string
          tags?: string[] | null
          title: string
          user_id: string
        }
        Update: {
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          date?: string
          deleted_at?: string | null
          id?: string
          notes?: string
          student_id?: string
          tags?: string[] | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          class_id: string
          created_at: string
          day: Database["public"]["Enums"]["day_of_week"]
          deleted_at: string | null
          end_time: string
          id: string
          reminded: boolean | null
          room: string | null
          start_time: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          day: Database["public"]["Enums"]["day_of_week"]
          deleted_at?: string | null
          end_time: string
          id?: string
          reminded?: boolean | null
          room?: string | null
          start_time: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          day?: Database["public"]["Enums"]["day_of_week"]
          deleted_at?: string | null
          end_time?: string
          id?: string
          reminded?: boolean | null
          room?: string | null
          start_time?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      school_info: {
        Row: {
          academic_year: string
          created_at: string | null
          deleted_at: string | null
          id: string
          logo_url: string | null
          principal_name: string | null
          principal_nip: string | null
          school_address: string | null
          school_email: string | null
          school_name: string
          school_phone: string | null
          semester: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          logo_url?: string | null
          principal_name?: string | null
          principal_nip?: string | null
          school_address?: string | null
          school_email?: string | null
          school_name: string
          school_phone?: string | null
          semester?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          academic_year?: string
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          logo_url?: string | null
          principal_name?: string | null
          principal_nip?: string | null
          school_address?: string | null
          school_email?: string | null
          school_name?: string
          school_phone?: string | null
          semester?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      school_kaldik_entries: {
        Row: {
          academic_year: string
          created_at: string
          id: string
          month: number
          notes: string | null
          updated_at: string
          updated_by: string | null
          week_number: number
          week_type: string
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          created_at?: string
          id?: string
          month: number
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          week_number: number
          week_type: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          id?: string
          month?: number
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          week_number?: number
          week_type?: string
        }
        Relationships: []
      }
      semesters: {
        Row: {
          academic_year_id: string | null
          created_at: string | null
          deleted_at: string | null
          end_date: string
          id: string
          is_active: boolean | null
          is_locked: boolean | null
          name: string
          semester_number: number
          start_date: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          end_date: string
          id?: string
          is_active?: boolean | null
          is_locked?: boolean | null
          name: string
          semester_number: number
          start_date: string
          user_id?: string | null
        }
        Update: {
          academic_year_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          end_date?: string
          id?: string
          is_active?: boolean | null
          is_locked?: boolean | null
          name?: string
          semester_number?: number
          start_date?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "semesters_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_usage_snapshots: {
        Row: {
          created_at: string | null
          folder: string
          id: string
          object_count: number | null
          snapshot_date: string | null
          total_size_bytes: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          folder: string
          id?: string
          object_count?: number | null
          snapshot_date?: string | null
          total_size_bytes?: number | null
        }
        Update: {
          created_at?: string | null
          folder?: string
          id?: string
          object_count?: number | null
          snapshot_date?: string | null
          total_size_bytes?: number | null
        }
        Relationships: []
      }
      student_achievements: {
        Row: {
          category: string
          certificate_name: string | null
          certificate_url: string | null
          created_at: string
          date: string
          deleted_at: string | null
          description: string | null
          id: string
          level: string
          organizer: string | null
          points: number | null
          rank: string | null
          semester_id: string | null
          student_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          certificate_name?: string | null
          certificate_url?: string | null
          created_at?: string
          date: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          level?: string
          organizer?: string | null
          points?: number | null
          rank?: string | null
          semester_id?: string | null
          student_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          certificate_name?: string | null
          certificate_url?: string | null
          created_at?: string
          date?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          level?: string
          organizer?: string | null
          points?: number | null
          rank?: string | null
          semester_id?: string | null
          student_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_achievements_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_achievements_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_class_histories: {
        Row: {
          academic_year_id: string | null
          action_type: string
          batch_id: string
          created_at: string
          from_class_id: string | null
          from_class_name: string
          from_graduation_year: string | null
          from_last_class_name: string | null
          from_status: string
          from_user_id: string | null
          id: string
          student_id: string
          to_class_id: string | null
          to_class_name: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          action_type: string
          batch_id: string
          created_at?: string
          from_class_id?: string | null
          from_class_name: string
          from_graduation_year?: string | null
          from_last_class_name?: string | null
          from_status?: string
          from_user_id?: string | null
          id?: string
          student_id: string
          to_class_id?: string | null
          to_class_name?: string | null
        }
        Update: {
          academic_year_id?: string | null
          action_type?: string
          batch_id?: string
          created_at?: string
          from_class_id?: string | null
          from_class_name?: string
          from_graduation_year?: string | null
          from_last_class_name?: string | null
          from_status?: string
          from_user_id?: string | null
          id?: string
          student_id?: string
          to_class_id?: string | null
          to_class_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_class_histories_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_class_histories_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "grade_promotion_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_class_histories_from_class_id_fkey"
            columns: ["from_class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_class_histories_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_class_histories_to_class_id_fkey"
            columns: ["to_class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      student_development_analyses: {
        Row: {
          academic_year_id: string | null
          analysis_data: NonNullable<Json>
          created_at: string
          deleted_at: string | null
          generated_by: string
          id: string
          semester_id: string | null
          student_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          analysis_data: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          generated_by: string
          id?: string
          semester_id?: string | null
          student_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          academic_year_id?: string | null
          analysis_data?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          generated_by?: string
          id?: string
          semester_id?: string | null
          student_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_development_analyses_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_development_analyses_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_development_analyses_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_extracurriculars: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          extracurricular_id: string | null
          extracurricular_student_id: string | null
          id: string
          joined_at: string | null
          semester_id: string | null
          status: string | null
          student_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          id?: string
          joined_at?: string | null
          semester_id?: string | null
          status?: string | null
          student_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          extracurricular_id?: string | null
          extracurricular_student_id?: string | null
          id?: string
          joined_at?: string | null
          semester_id?: string | null
          status?: string | null
          student_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_extracurriculars_extracurricular_id_fkey"
            columns: ["extracurricular_id"]
            isOneToOne: false
            referencedRelation: "extracurriculars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_extracurriculars_extracurricular_student_id_fkey"
            columns: ["extracurricular_student_id"]
            isOneToOne: false
            referencedRelation: "extracurricular_students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_extracurriculars_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_extracurriculars_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          access_code: string | null
          avatar_url: string | null
          birth_date: string | null
          class_id: string | null
          created_at: string
          deleted_at: string | null
          gender: Database["public"]["Enums"]["gender_enum"]
          graduation_year: string | null
          id: string
          last_class_name: string | null
          name: string
          nis: string | null
          nisn: string | null
          parent_name: string | null
          parent_phone: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_code?: string | null
          avatar_url?: string | null
          birth_date?: string | null
          class_id?: string | null
          created_at?: string
          deleted_at?: string | null
          gender?: Database["public"]["Enums"]["gender_enum"]
          graduation_year?: string | null
          id?: string
          last_class_name?: string | null
          name: string
          nis?: string | null
          nisn?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          status?: string
          user_id: string
        }
        Update: {
          access_code?: string | null
          avatar_url?: string | null
          birth_date?: string | null
          class_id?: string | null
          created_at?: string
          deleted_at?: string | null
          gender?: Database["public"]["Enums"]["gender_enum"]
          graduation_year?: string | null
          id?: string
          last_class_name?: string | null
          name?: string
          nis?: string | null
          nisn?: string | null
          parent_name?: string | null
          parent_phone?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          class_id: string | null
          completed: boolean
          created_at: string
          deleted_at: string | null
          description: string | null
          due_date: string | null
          id: string
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          completed?: boolean
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          class_id?: string | null
          completed?: boolean
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_class_assignments: {
        Row: {
          assignment_role: string
          class_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          notes: string | null
          promotion_batch_id: string | null
          semester_id: string
          subject_name: string | null
          teacher_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_role: string
          class_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          promotion_batch_id?: string | null
          semester_id: string
          subject_name?: string | null
          teacher_user_id: string
          updated_at?: string
        }
        Update: {
          assignment_role?: string
          class_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          promotion_batch_id?: string | null
          semester_id?: string
          subject_name?: string | null
          teacher_user_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_class_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_class_assignments_promotion_batch_id_fkey"
            columns: ["promotion_batch_id"]
            isOneToOne: false
            referencedRelation: "grade_promotion_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_class_assignments_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_reminder_deliveries: {
        Row: {
          attempts: number
          delivered_at: string | null
          entity_id: string
          kind: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          occurrence_date: string
          subscription_id: string
          terminal: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          delivered_at?: string | null
          entity_id: string
          kind: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          occurrence_date: string
          subscription_id: string
          terminal?: boolean
        }
        Update: {
          attempts?: number
          delivered_at?: string | null
          entity_id?: string
          kind?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          occurrence_date?: string
          subscription_id?: string
          terminal?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "teacher_reminder_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      teaching_journals: {
        Row: {
          activities: string | null
          attachment_url: string | null
          class_id: string | null
          created_at: string
          date: string
          id: string
          meeting_number: number | null
          notes: string | null
          objectives: string | null
          schedule_id: string | null
          subject: string
          topic: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activities?: string | null
          attachment_url?: string | null
          class_id?: string | null
          created_at?: string
          date: string
          id?: string
          meeting_number?: number | null
          notes?: string | null
          objectives?: string | null
          schedule_id?: string | null
          subject: string
          topic: string
          updated_at?: string
          user_id: string
        }
        Update: {
          activities?: string | null
          attachment_url?: string | null
          class_id?: string | null
          created_at?: string
          date?: string
          id?: string
          meeting_number?: number | null
          notes?: string | null
          objectives?: string | null
          schedule_id?: string | null
          subject?: string
          topic?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teaching_journals_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teaching_journals_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      token_licenses: {
        Row: {
          created_at: string
          customer_note: string | null
          id: string
          is_active: boolean
          is_redeemed: boolean
          key_code: string
          last_used_at: string | null
          package_name: string
          redeemed_at: string | null
          remaining_words: number
          total_words: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_note?: string | null
          id?: string
          is_active?: boolean
          is_redeemed?: boolean
          key_code: string
          last_used_at?: string | null
          package_name: string
          redeemed_at?: string | null
          remaining_words: number
          total_words: number
        }
        Update: {
          created_at?: string
          customer_note?: string | null
          id?: string
          is_active?: boolean
          is_redeemed?: boolean
          key_code?: string
          last_used_at?: string | null
          package_name?: string
          redeemed_at?: string | null
          remaining_words?: number
          total_words?: number
        }
        Relationships: []
      }
      user_notification_preferences: {
        Row: {
          task_reminder_days: number
          task_reminders: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          task_reminder_days?: number
          task_reminders?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          task_reminder_days?: number
          task_reminders?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          email: string | null
          full_name: string | null
          id: string
          is_approved: boolean
          role: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          is_approved?: boolean
          role: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          is_approved?: boolean
          role?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          created_at: string | null
          deleted_at: string | null
          fonnte_config: Json | null
          school_name: string | null
          semester_1_locked: boolean | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          deleted_at?: string | null
          fonnte_config?: Json | null
          school_name?: string | null
          semester_1_locked?: boolean | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          deleted_at?: string | null
          fonnte_config?: Json | null
          school_name?: string | null
          semester_1_locked?: boolean | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      violations: {
        Row: {
          context_notes: string | null
          created_at: string
          date: string
          deleted_at: string | null
          description: string
          evidence_url: string | null
          follow_up_notes: string | null
          follow_up_status: string | null
          id: string
          parent_notified: boolean | null
          parent_notified_at: string | null
          points: number
          semester_id: string | null
          severity: string | null
          student_id: string
          type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          context_notes?: string | null
          created_at?: string
          date: string
          deleted_at?: string | null
          description: string
          evidence_url?: string | null
          follow_up_notes?: string | null
          follow_up_status?: string | null
          id?: string
          parent_notified?: boolean | null
          parent_notified_at?: string | null
          points: number
          semester_id?: string | null
          severity?: string | null
          student_id: string
          type?: string | null
          user_id: string
        }
        Update: {
          context_notes?: string | null
          created_at?: string
          date?: string
          deleted_at?: string | null
          description?: string
          evidence_url?: string | null
          follow_up_notes?: string | null
          follow_up_status?: string | null
          id?: string
          parent_notified?: boolean | null
          parent_notified_at?: string | null
          points?: number
          semester_id?: string | null
          severity?: string | null
          student_id?: string
          type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "violations_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "violations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_delivery_reconciliation_audit: {
        Row: {
          before_state: NonNullable<Json>
          created_at: string
          delivery_id: string
          evidence: string
          id: number
          outcome: string
        }
        ComputedFields: never
        Insert: {
          before_state: NonNullable<Json>
          created_at?: string
          delivery_id: string
          evidence: string
          id?: never
          outcome: string
        }
        Update: {
          before_state?: NonNullable<Json>
          created_at?: string
          delivery_id?: string
          evidence?: string
          id?: never
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_delivery_reconciliation_audit_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "wa_outbox"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_outbox: {
        Row: {
          attempts: number
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          error: string | null
          id: string
          lease_until: string | null
          message: string
          phone: string
          sent_at: string | null
          status: string
          wa_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          id: string
          lease_until?: string | null
          message: string
          phone: string
          sent_at?: string | null
          status?: string
          wa_id?: string | null
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          lease_until?: string | null
          message?: string
          phone?: string
          sent_at?: string | null
          status?: string
          wa_id?: string | null
        }
        Relationships: []
      }
      wa_report_recipients: {
        Row: {
          class_id: string
          created_at: string
          enabled: boolean
          minimum_score: number
          phone: string
          salutation: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          enabled?: boolean
          minimum_score?: number
          phone: string
          salutation?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          enabled?: boolean
          minimum_score?: number
          phone?: string
          salutation?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_report_recipients_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: true
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_semester: {
        Args: { p_semester_id: string; p_year_id: string }
        Returns: undefined
      }
      apply_quiz_points_to_grade: {
        Args: {
          student_id_param: string
          subject_param: string
          user_id_param: string
        }
        Returns: undefined
      }
      auto_fill_weekly_missing_attendance: {
        Args: { p_class_id?: string; p_notes?: string; p_target_date?: string }
        Returns: Json
      }
      build_wa_class_report: {
        Args: { p_class_id: string; p_date: string }
        Returns: string
      }
      build_wa_ph_section: {
        Args: { p_class_id: string; p_date: string }
        Returns: string
      }
      bulk_insert_grades: {
        Args: { p_grades: Json; p_teacher_id: string }
        Returns: Json
      }
      can_access_student_behavior_record: {
        Args: { p_semester_id: string; p_student_id: string; p_user_id: string }
        Returns: boolean
      }
      can_access_student_grade_record: {
        Args: {
          p_semester_id: string
          p_student_id: string
          p_subject?: string
          p_user_id: string
        }
        Returns: boolean
      }
      can_access_student_roster: {
        Args: { p_class_id: string; p_user_id: string }
        Returns: boolean
      }
      can_add_ph_schedule: {
        Args: { p_class_id: string; p_semester_id: string }
        Returns: boolean
      }
      can_collaborate_grade_promotion: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      can_manage_ph_schedule: {
        Args: { p_class_id: string; p_semester_id: string }
        Returns: boolean
      }
      cbt_internal_finalize_submission: {
        Args: { p_force_status?: string; p_participant_id: string }
        Returns: Json
      }
      cbt_internal_grade_question: {
        Args: { p_snap: Json; p_stu_ans: Json }
        Returns: Json
      }
      cbt_internal_is_admin: { Args: { p_uid: string }; Returns: boolean }
      cbt_student_record_cheat: {
        Args: {
          p_participant_id: string
          p_session_token: string
          p_violation_type?: string
        }
        Returns: Json
      }
      cbt_student_save_answers_batch: {
        Args: {
          p_answers: Json
          p_participant_id: string
          p_session_token: string
        }
        Returns: Json
      }
      cbt_student_start_exam: {
        Args: {
          p_access_code: string
          p_device_fp?: string
          p_exam_token: string
          p_nis: string
        }
        Returns: Json
      }
      cbt_student_submit_exam: {
        Args: {
          p_final_answers?: Json
          p_participant_id: string
          p_session_token: string
        }
        Returns: Json
      }
      cbt_teacher_extend_participant_deadline: {
        Args: { p_extra_minutes?: number; p_participant_id: string }
        Returns: Json
      }
      cbt_teacher_finalize_expired_participants: {
        Args: { p_exam_id: string }
        Returns: Json
      }
      cbt_teacher_force_submit_participant: {
        Args: { p_participant_id: string }
        Returns: Json
      }
      cbt_teacher_get_item_analysis: {
        Args: { p_exam_id: string }
        Returns: Json
      }
      cbt_teacher_grade_essay: {
        Args: { p_answer_id: string; p_score: number }
        Returns: Json
      }
      cbt_teacher_reopen_participant: {
        Args: { p_extra_minutes?: number; p_participant_id: string }
        Returns: Json
      }
      cbt_teacher_rotate_exam_token: {
        Args: { p_exam_id: string; p_new_token?: string | null }
        Returns: Json
      }
      cbt_teacher_sync_results_to_academic_records: {
        Args: {
          p_assessment_name?: string
          p_exam_id: string
          p_semester_id?: string
        }
        Returns: Json
      }
      check_rate_limit: {
        Args: {
          p_action_type: string
          p_max_requests?: number
          p_user_id: string
          p_window_minutes?: number
        }
        Returns: boolean
      }
      claim_promo: {
        Args: {
          p_client_ip: string
          p_promo_code: string
          p_wallet_id: string
          p_words: number
        }
        Returns: {
          ok: boolean
          reason: string
          remaining_words: number
          tokens: number
        }[]
      }
      claim_teacher_reminder: {
        Args: {
          p_entity_id: string
          p_kind: string
          p_occurrence_date: string
          p_subscription_id: string
        }
        Returns: string
      }
      cleanup_daily_input_logs: {
        Args: { p_retention_days?: number }
        Returns: number
      }
      cleanup_modul_ajar_ai_data: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      debug_student_verification: {
        Args: { access_code_param: string; student_id_param: string }
        Returns: {
          input_access_code: string
          input_student_id: string
          matched: boolean
          stored_access_code: string
          stored_id: string
        }[]
      }
      delete_parent_message: {
        Args: {
          access_code_param: string
          message_id_param: string
          student_id_param: string
        }
        Returns: undefined
      }
      delete_user_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_modul_ajar_ai_job: {
        Args: { p_input_json: Json; p_request_fingerprint: string }
        Returns: {
          attempt_count: number
          completed_at: string | null
          created_at: string
          error_code: string | null
          error_detail: string | null
          id: string
          input_json: NonNullable<Json>
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          model: string | null
          next_retry_at: string | null
          provider: string | null
          request_fingerprint: string
          requested_by: string
          result_json: Json | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "ai_content_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enqueue_wa_daily_reports: {
        Args: { p_dry_run?: boolean; p_report_date?: string }
        Returns: {
          delivery_id: string
          queued: boolean
          recipient_class_id: string
          report_message: string
        }[]
      }
      execute_grade_promotion: {
        Args: {
          p_copy_teacher_assignments?: boolean
          p_from_academic_year_id: string
          p_from_semester_id: string
          p_graduation_year: string
          p_moves: Json
          p_to_academic_year_id: string
          p_to_semester_id: string
        }
        Returns: Json
      }
      finish_teacher_reminder: {
        Args: {
          p_entity_id: string
          p_error?: string
          p_kind: string
          p_lease_token: string
          p_occurrence_date: string
          p_subscription_id: string
          p_success: boolean
          p_terminal?: boolean
        }
        Returns: boolean
      }
      format_ph_slot: {
        Args: { p_date: string; p_period: string }
        Returns: string
      }
      get_active_classes: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          user_id: string
        }[]
      }
      get_app_config: { Args: { p_key: string }; Returns: string }
      get_attendance_status: {
        Args: { p_date: string; p_student_id: string }
        Returns: Database["public"]["Enums"]["attendance_status"]
      }
      get_backup_runs: {
        Args: { p_limit?: number }
        Returns: {
          backup_key: string
          completed_at: string
          error_message: string
          id: string
          size_bytes: number
          started_at: string
          status: string
          tables_count: number
          total_rows: number
        }[]
      }
      get_class_analytics_attendance: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_daily_attendance_summary: {
        Args: { for_date: string }
        Returns: {
          absent_percentage: number
          permission_percentage: number
          present_percentage: number
          sick_percentage: number
        }[]
      }
      get_parent_subscription_status: {
        Args: {
          p_access_code: string
          p_endpoint: string
          p_student_id: string
        }
        Returns: Json
      }
      get_semester_id_for_date: {
        Args: { check_date: string }
        Returns: string
      }
      get_student_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          class_id: string
          class_name: string
          id: string
          name: string
        }[]
      }
      get_student_portal_bintang: {
        Args: { access_code_param: string; student_id_param: string }
        Returns: {
          adab_notes: string
          adab_score: string
          catatan_wali: string
          created_at: string
          id: string
          is_published: boolean
          kedisiplinan_notes: string
          kedisiplinan_score: string
          kerapian_notes: string
          kerapian_score: string
          month: string
          student_id: string
          updated_at: string
        }[]
      }
      get_student_portal_data: {
        Args: { access_code_param: string; student_id_param: string }
        Returns: {
          academicRecords: Json
          achievements: Json
          announcements: Json
          attendanceRecords: Json
          communications: Json
          phSchedules: Json
          quizPoints: Json
          reports: Json
          schedules: Json
          student: Json
          tasks: Json
          teacher: Json
          violations: Json
        }[]
      }
      get_student_portal_data_v1: {
        Args: { access_code_param: string; student_id_param: string }
        Returns: {
          academicRecords: Json[]
          attendanceRecords: Json[]
          communications: Json[]
          quizPoints: Json[]
          reports: Json[]
          student: Json
          teacher: Json
          violations: Json[]
        }[]
      }
      get_student_portal_data_v2:
        | {
            Args: { access_code_param: string; student_id_param: string }
            Returns: {
              academic_records: Json
              attendance_records: Json
              class_name: string
              class_rank: number
              class_total_students: number
              communications: Json
              quiz_points: Json
              reports: Json
              schedules: Json
              student_access_code: string
              student_avatar_url: string
              student_class_id: string
              student_created_at: string
              student_gender: string
              student_id: string
              student_name: string
              student_nis: string
              violations: Json
            }[]
          }
        | {
            Args: { access_code_param: string; student_id_param: string }
            Returns: {
              academicRecords: Json[]
              attendanceRecords: Json[]
              communications: Json[]
              quizPoints: Json[]
              reports: Json[]
              student: Json
              teacher: Json
              violations: Json[]
            }[]
          }
      get_student_portal_data_v3: {
        Args: { access_code_param: string; student_id_param: string }
        Returns: {
          academicRecords: Json[]
          attendanceRecords: Json[]
          communications: Json[]
          quizPoints: Json[]
          reports: Json[]
          student: Json
          teacher: Json
          violations: Json[]
        }[]
      }
      get_telegram_config: { Args: Record<PropertyKey, never>; Returns: Json }
      get_user_role: { Args: { p_user_id: string }; Returns: string }
      get_weekly_attendance_summary:
        | {
            Args: Record<PropertyKey, never>
            Returns: {
              day: string
              present_percentage: number
            }[]
          }
        | {
            Args: {
              p_end_date: string
              p_start_date: string
              p_user_id: string
            }
            Returns: {
              student_id: string
              student_name: string
              total_absent: number
              total_classes: number
              total_late: number
              total_present: number
            }[]
          }
      global_search: {
        Args: { search_term: string }
        Returns: {
          description: string
          id: string
          path: string
          title: string
          type: string
        }[]
      }
      has_global_access: { Args: { p_user_id: string }; Returns: boolean }
      has_teacher_class_assignment: {
        Args: {
          p_class_id: string
          p_roles?: string[]
          p_semester_id?: string
          p_subject?: string
          p_user_id: string
        }
        Returns: boolean
      }
      hit_rate_limit: {
        Args: { p_batas: number; p_jendela: number; p_key: string }
        Returns: {
          allowed: boolean
          retry_after: number
        }[]
      }
      invoke_dispatch_push_instant: {
        Args: { p_event_type: string; p_payload: Json; p_student_id: string }
        Returns: undefined
      }
      invoke_scheduled_backup: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      invoke_teacher_reminder_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      is_admin_user: { Args: { p_user_id: string }; Returns: boolean }
      is_leadership: { Args: { p_user_id: string }; Returns: boolean }
      list_ph_schedule_classes: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          wali_kelas_id: string
        }[]
      }
      mark_accessible_communications_read: {
        Args: { p_message_ids: string[] }
        Returns: number
      }
      mutate_wallet_balance: {
        Args: { p_delta: number; p_wallet_id: string }
        Returns: {
          balance_words: number
          ok: boolean
          reason: string
        }[]
      }
      ph_actor_name: { Args: { p_user_id: string }; Returns: string }
      ph_homeroom_recipients: {
        Args: { p_actor: string; p_class_id: string; p_semester_id: string }
        Returns: string[]
      }
      ph_period_range: { Args: { p_label: string }; Returns: unknown }
      portal_validate_access_code: {
        Args: { p_code: string }
        Returns: {
          access_code: string
          id: string
        }[]
      }
      preview_wa_ph_schedule: {
        Args: { p_class_id: string; p_report_date?: string }
        Returns: string
      }
      redeem_license: {
        Args: { p_key_code: string; p_wallet_id: string }
        Returns: {
          granted: number
          package_name: string
          remaining_words: number
        }[]
      }
      reschedule_daily_report: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      rollback_grade_promotion: { Args: { p_batch_id: string }; Returns: Json }
      save_grade_promotion_draft: {
        Args: {
          p_copy_teacher_assignments?: boolean
          p_draft_allocations: Json
          p_from_academic_year_id: string
          p_from_semester_id: string
          p_to_academic_year_id: string
          p_to_semester_id: string
        }
        Returns: string
      }
      send_parent_message: {
        Args: {
          access_code_param: string
          message_param: string
          student_id_param: string
          teacher_user_id_param: string
        }
        Returns: undefined
      }
      set_app_config: {
        Args: { p_key: string; p_value: string }
        Returns: undefined
      }
      set_daily_report_schedule: {
        Args: { p_time: string }
        Returns: undefined
      }
      set_modul_ajar_worker_config: {
        Args: { p_service_key: string; p_url: string }
        Returns: undefined
      }
      subscribe_parent: {
        Args: {
          p_access_code: string
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_student_id: string
          p_user_agent: string
        }
        Returns: Json
      }
      sync_users_to_roles: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      unsubscribe_parent: {
        Args: {
          p_access_code: string
          p_endpoint: string
          p_student_id: string
        }
        Returns: Json
      }
      update_accessible_violation_follow_up: {
        Args: {
          p_notes?: string
          p_parent_notified?: boolean
          p_parent_notified_at?: string
          p_status?: string
          p_violation_id: string
        }
        Returns: boolean
      }
      update_grade_with_version: {
        Args: {
          p_expected_version: number
          p_notes: string
          p_record_id: string
          p_score: number
        }
        Returns: Json
      }
      update_parent_info: {
        Args: {
          access_code_param: string
          new_parent_name: string
          new_parent_phone: string
          student_id_param: string
        }
        Returns: boolean
      }
      update_parent_message: {
        Args: {
          access_code_param: string
          message_id_param: string
          new_message_param: string
          student_id_param: string
        }
        Returns: undefined
      }
      upsert_extracurricular_attendance: {
        Args: { p_items: Json; p_user_id: string }
        Returns: undefined
      }
      validate_grade_input: {
        Args: {
          p_assessment_name: string
          p_score: number
          p_student_id: string
          p_subject: string
        }
        Returns: Json
      }
      verify_access_code: {
        Args: { access_code_param: string }
        Returns: {
          access_code: string
          id: string
        }[]
      }
      verify_parent_portal_setup: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      wa_report_text: {
        Args: { p_limit?: number; p_text: string }
        Returns: string
      }
      worker_claim: {
        Args: {
          p_batch: number
          p_lease_minutes?: number
          p_max_attempts?: number
        }
        Returns: {
          attempts: number
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          error: string | null
          id: string
          lease_until: string | null
          message: string
          phone: string
          sent_at: string | null
          status: string
          wa_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "wa_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      worker_complete: {
        Args: {
          p_error?: string
          p_id: string
          p_status: string
          p_token: string
          p_wa_id?: string
        }
        Returns: boolean
      }
      worker_delivery_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      worker_recover: {
        Args: { p_lease_minutes?: number; p_max_attempts?: number }
        Returns: number
      }
      worker_requeue: {
        Args: { p_error?: string; p_id: string; p_token: string }
        Returns: boolean
      }
    }
    Enums: {
      attendance_status: "Hadir" | "Izin" | "Sakit" | "Alpha" | "Libur"
      day_of_week:
        | "Senin"
        | "Selasa"
        | "Rabu"
        | "Kamis"
        | "Jumat"
        | "Sabtu"
        | "Minggu"
      gender_enum: "Laki-laki" | "Perempuan"
      task_status: "todo" | "in_progress" | "done"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      attendance_status: ["Hadir", "Izin", "Sakit", "Alpha", "Libur"],
      day_of_week: [
        "Senin",
        "Selasa",
        "Rabu",
        "Kamis",
        "Jumat",
        "Sabtu",
        "Minggu",
      ],
      gender_enum: ["Laki-laki", "Perempuan"],
      task_status: ["todo", "in_progress", "done"],
    },
  },
} as const
