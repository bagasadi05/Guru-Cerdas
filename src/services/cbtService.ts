/**
 * Supabase Service Layer for Guru-Cerdas Native CBT Module
 * Place at: src/services/cbtService.ts
 *
 * Uses an untyped Supabase client bridge for the newly added `cbt_*` tables
 * and RPCs so TypeScript compiles cleanly before regenerating `database.types.ts`.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/services/supabase';
import { fetchAllPages } from '@/utils/fetchAllPages';
import type {
  CbtBatchAnswerItem,
  CbtBatchSaveResponse,
  CbtCheatRecordResponse,
  CbtExam,
  CbtExamStatus,
  CbtQuestion,
  CbtQuestionBank,
  CbtQuestionOption,
  CbtResult,
  CbtStartExamResponse,
  CbtSubmitExamResponse,
} from '@/types/cbt';

// Bridge until `supabase gen types typescript` includes the new cbt_* tables
const db = supabase as unknown as SupabaseClient;

export interface CbtClassSummary {
  id: string;
  name: string;
  grade_level: number | null;
}

export interface CbtMonitoringRow {
  id: string;
  exam_id: string;
  student_id: string;
  student_name: string;
  student_nis: string;
  class_name: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'FORCE_SUBMITTED';
  started_at: string;
  server_deadline: string;
  submitted_at: string | null;
  cheat_count: number;
  cheat_details: Array<{ violation_type: string; created_at: string }>;
  has_active_session: boolean;
}

export interface CbtStudentCardRow {
  id: string;
  name: string;
  nis: string | null;
  access_code: string | null;
  class_name: string;
}

export interface CbtResultRow extends CbtResult {
  student_name: string;
  student_nis: string;
  class_name: string;
}

export interface CbtEssayAnswerRow {
  id: string;
  participant_id: string;
  student_name: string;
  student_nis: string;
  question_id: string;
  question_text: string;
  student_answer: string;
  score_obtained: number;
  max_score: number;
}

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Sesi guru tidak ditemukan. Silakan login kembali.');
  }
  return data.user.id;
}

const STUDENT_RPC_TIMEOUT_MS = 15_000;
const OPTION_QUERY_CHUNK_SIZE = 200;

interface RpcStatusPayload {
  success?: boolean;
  error?: string;
  message?: string;
}

function assertTeacherRpcSuccess<T extends RpcStatusPayload>(
  data: unknown,
  fallbackMessage: string
): T {
  const res = data as T | null | undefined;
  if (!res || res.success === false) {
    throw new Error(res?.error || res?.message || fallbackMessage);
  }
  return res;
}

async function callRpcWithTimeout<T>(
  rpcBuilder: PromiseLike<T> & { abortSignal?: (signal: AbortSignal) => PromiseLike<T> },
  timeoutMs: number = STUDENT_RPC_TIMEOUT_MS,
  label = 'Permintaan ke server'
): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const targetPromise =
    controller && typeof rpcBuilder?.abortSignal === 'function'
      ? rpcBuilder.abortSignal(controller.signal)
      : rpcBuilder;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      controller?.abort();
      reject(
        new Error(
          `${label} melebihi batas waktu (${Math.round(timeoutMs / 1000)} detik). Periksa koneksi jaringan Anda.`
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([Promise.resolve(targetPromise), timeoutPromise]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

// -----------------------------------------------------------------------------
// 1. MASTER CLASSES (Reuses Guru-Cerdas public.classes)
// -----------------------------------------------------------------------------

export async function listActiveClasses(): Promise<CbtClassSummary[]> {
  const { data, error } = await db
    .from('classes')
    .select('id, name, grade_level')
    .is('deleted_at', null)
    .eq('is_archived', false)
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []) as CbtClassSummary[];
}

// -----------------------------------------------------------------------------
// 2. QUESTION BANKS & QUESTIONS
// -----------------------------------------------------------------------------

export async function listQuestionBanks(): Promise<CbtQuestionBank[]> {
  const { data, error } = await db
    .from('cbt_question_banks')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CbtQuestionBank[];
}

export async function upsertQuestionBank(
  payload: Partial<CbtQuestionBank> & { title: string; subject: string }
): Promise<CbtQuestionBank> {
  const userId = await requireUserId();
  const row = {
    ...(payload.id ? { id: payload.id } : {}),
    user_id: payload.user_id ?? userId,
    title: payload.title.trim(),
    subject: payload.subject.trim(),
    grade_level: payload.grade_level?.trim() ?? '',
    topic: payload.topic?.trim() ?? '',
    learning_objective: payload.learning_objective?.trim() ?? '',
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from('cbt_question_banks')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single();
  if (error) throw error;
  return data as CbtQuestionBank;
}

export async function softDeleteQuestionBank(bankId: string): Promise<void> {
  let mediaPaths: string[] = [];
  try {
    const questions = await listQuestionsByBank(bankId);
    mediaPaths = collectQuestionMediaPaths(questions);
  } catch (err) {
    console.warn('[CBT] Gagal mengumpulkan media bank soal sebelum hapus:', err);
  }

  const { error } = await db
    .from('cbt_question_banks')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', bankId);
  if (error) throw error;

  if (mediaPaths.length > 0) {
    await removeCbtMediaPaths(mediaPaths);
  }
}

export async function listQuestionsByBank(bankId: string): Promise<CbtQuestion[]> {
  const list = await fetchAllPages<CbtQuestion>((from, to) =>
    db
      .from('cbt_questions')
      .select('*')
      .eq('bank_id', bankId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (list.length === 0) return [];

  const qIds = list.map((q) => q.id);
  const allOptions: CbtQuestionOption[] = [];
  for (let i = 0; i < qIds.length; i += OPTION_QUERY_CHUNK_SIZE) {
    const chunk = qIds.slice(i, i + OPTION_QUERY_CHUNK_SIZE);
    const chunkOptions = await fetchAllPages<CbtQuestionOption>((from, to) =>
      db
        .from('cbt_question_options')
        .select('*')
        .in('question_id', chunk)
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    );
    allOptions.push(...chunkOptions);
  }

  const optMap = new Map<string, CbtQuestionOption[]>();
  for (const opt of allOptions) {
    const arr = optMap.get(opt.question_id) ?? [];
    arr.push(opt);
    optMap.set(opt.question_id, arr);
  }

  return list.map((q) => ({ ...q, options: optMap.get(q.id) ?? [] }));
}

export interface UpsertQuestionInput {
  id?: string;
  bank_id: string;
  question_type: CbtQuestion['question_type'];
  question_text: string;
  question_image_url?: string;
  audio_url?: string | null;
  audio_max_plays?: number | null;
  difficulty?: CbtQuestion['difficulty'];
  weight?: number;
  answer_key_json?: unknown;
  scoring_mode?: CbtQuestion['scoring_mode'];
  discussion?: string;
  options?: Array<{
    option_label: string;
    option_text: string;
    option_image_url?: string;
    pair_text?: string;
    is_correct?: boolean;
  }>;
}

export async function upsertQuestionWithOptions(input: UpsertQuestionInput): Promise<CbtQuestion> {
  const userId = await requireUserId();
  const sanitizedQuestionImageUrl = sanitizeCbtImageUrl(input.question_image_url);
  const sanitizedAudioUrl = sanitizeCbtAudioUrl(input.audio_url);
  const normalizedAudioMaxPlays = normalizeCbtAudioMaxPlays(input.audio_max_plays, 2);
  const opts = input.options ?? [];

  // Prepare and validate option rows before mutating existing DB rows
  const preparedOpts = opts.map((o, idx) => ({
    option_label: o.option_label.trim(),
    option_text: o.option_text.trim(),
    option_image_url: sanitizeCbtImageUrl(o.option_image_url),
    pair_text: o.pair_text?.trim() ?? '',
    is_correct: Boolean(o.is_correct),
    sort_order: idx + 1,
  }));

  let previousQuestionImageUrl: string | null = null;
  let previousQuestionAudioUrl: string | null = null;
  let previousOptions: Array<Record<string, unknown>> = [];

  if (input.id) {
    const [prevQRes, prevOptsRes] = await Promise.all([
      db.from('cbt_questions').select('question_image_url, audio_url').eq('id', input.id).maybeSingle(),
      db
        .from('cbt_question_options')
        .select('question_id, option_label, option_text, option_image_url, pair_text, is_correct, sort_order')
        .eq('question_id', input.id)
        .order('sort_order', { ascending: true }),
    ]);
    if (!prevQRes.error && prevQRes.data) {
      const prevQ = prevQRes.data as { question_image_url?: string; audio_url?: string | null };
      previousQuestionImageUrl = prevQ.question_image_url ?? null;
      previousQuestionAudioUrl = prevQ.audio_url ?? null;
    }
    if (!prevOptsRes.error && Array.isArray(prevOptsRes.data)) {
      previousOptions = prevOptsRes.data as Array<Record<string, unknown>>;
    }
  }

  const qRow = {
    ...(input.id ? { id: input.id } : {}),
    bank_id: input.bank_id,
    user_id: userId,
    question_type: input.question_type,
    question_text: input.question_text.trim(),
    question_image_url: sanitizedQuestionImageUrl,
    audio_url: sanitizedAudioUrl,
    audio_max_plays: normalizedAudioMaxPlays,
    difficulty: input.difficulty ?? 'Sedang',
    weight: Number(input.weight ?? 1),
    answer_key_json: input.answer_key_json ?? null,
    scoring_mode: input.scoring_mode ?? 'PARTIAL',
    discussion: input.discussion?.trim() ?? '',
    updated_at: new Date().toISOString(),
  };

  const { data: savedQ, error: qErr } = await db
    .from('cbt_questions')
    .upsert(qRow, { onConflict: 'id' })
    .select('*')
    .single();
  if (qErr) throw qErr;

  const questionId = (savedQ as CbtQuestion).id;

  const { error: delErr } = await db
    .from('cbt_question_options')
    .delete()
    .eq('question_id', questionId);
  if (delErr) throw delErr;

  if (preparedOpts.length > 0) {
    const optRows = preparedOpts.map((o) => ({
      question_id: questionId,
      ...o,
    }));
    const { error: insErr } = await db.from('cbt_question_options').insert(optRows);
    if (insErr) {
      if (previousOptions.length > 0) {
        const { error: restoreErr } = await db.from('cbt_question_options').insert(previousOptions);
        if (restoreErr) {
          console.warn('[CBT] Gagal memulihkan opsi sebelumnya setelah insert gagal:', restoreErr.message);
        }
      }
      throw insErr;
    }
  }

  // Clean up replaced cbt_media images/audio without failing the main operation
  const newPaths = new Set<string>();
  const qNewPath = extractCbtMediaPathFromUrl(sanitizedQuestionImageUrl);
  if (qNewPath) newPaths.add(qNewPath);
  const aNewPath = extractCbtMediaPathFromUrl(sanitizedAudioUrl);
  if (aNewPath) newPaths.add(aNewPath);
  for (const o of preparedOpts) {
    const oPath = extractCbtMediaPathFromUrl(o.option_image_url);
    if (oPath) newPaths.add(oPath);
  }

  const obsoletePaths: string[] = [];
  const qOldPath = extractCbtMediaPathFromUrl(previousQuestionImageUrl);
  if (qOldPath && !newPaths.has(qOldPath)) obsoletePaths.push(qOldPath);
  const aOldPath = extractCbtMediaPathFromUrl(previousQuestionAudioUrl);
  if (aOldPath && !newPaths.has(aOldPath)) obsoletePaths.push(aOldPath);
  for (const prevOpt of previousOptions) {
    const oOldPath = extractCbtMediaPathFromUrl(
      typeof prevOpt.option_image_url === 'string' ? prevOpt.option_image_url : null
    );
    if (oOldPath && !newPaths.has(oOldPath)) obsoletePaths.push(oOldPath);
  }
  if (obsoletePaths.length > 0) {
    await removeCbtMediaPaths(obsoletePaths);
  }

  return savedQ as CbtQuestion;
}

export async function softDeleteQuestion(questionId: string): Promise<void> {
  const mediaPaths: string[] = [];
  try {
    const [qRes, oRes] = await Promise.all([
      db.from('cbt_questions').select('question_image_url, audio_url').eq('id', questionId).maybeSingle(),
      db.from('cbt_question_options').select('option_image_url').eq('question_id', questionId),
    ]);
    if (!qRes.error && qRes.data) {
      const qData = qRes.data as { question_image_url?: string; audio_url?: string | null };
      const p = extractCbtMediaPathFromUrl(qData.question_image_url);
      if (p) mediaPaths.push(p);
      const aPath = extractCbtMediaPathFromUrl(qData.audio_url);
      if (aPath) mediaPaths.push(aPath);
    }
    if (!oRes.error && Array.isArray(oRes.data)) {
      for (const row of oRes.data as Array<{ option_image_url?: string }>) {
        const p = extractCbtMediaPathFromUrl(row.option_image_url);
        if (p) mediaPaths.push(p);
      }
    }
  } catch (err) {
    console.warn('[CBT] Gagal mengumpulkan media soal sebelum hapus:', err);
  }

  const { error } = await db
    .from('cbt_questions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', questionId);
  if (error) throw error;

  if (mediaPaths.length > 0) {
    await removeCbtMediaPaths(mediaPaths);
  }
}

// -----------------------------------------------------------------------------
// 3. EXAMS & FROZEN SNAPSHOTS
// -----------------------------------------------------------------------------

export function generateExamToken(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function listExams(): Promise<CbtExam[]> {
  const { data, error } = await db
    .from('cbt_exams')
    .select('*')
    .is('deleted_at', null)
    .order('exam_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CbtExam[];
}

export async function upsertExamWithSnapshot(
  payload: Partial<CbtExam> & {
    bank_id: string;
    title: string;
    subject: string;
    exam_date: string;
    start_time: string;
    end_time: string;
  }
): Promise<CbtExam> {
  const userId = await requireUserId();
  const bankQuestions = await listQuestionsByBank(payload.bank_id);
  if (bankQuestions.length === 0) {
    throw new Error('Bank soal masih kosong. Tambahkan minimal 1 soal sebelum membuat ujian.');
  }

  const desiredCount =
    payload.question_count && payload.question_count > 0
      ? Math.min(payload.question_count, bankQuestions.length)
      : bankQuestions.length;

  const examRow = {
    ...(payload.id ? { id: payload.id } : {}),
    user_id: payload.user_id ?? userId,
    bank_id: payload.bank_id,
    title: payload.title.trim(),
    subject: payload.subject.trim(),
    semester_id: payload.semester_id ?? null,
    target_class_ids: payload.target_class_ids ?? [],
    exam_date: payload.exam_date,
    start_time: payload.start_time,
    end_time: payload.end_time,
    timezone: payload.timezone ?? 'Asia/Jakarta',
    duration_minutes: Number(payload.duration_minutes ?? 60),
    question_count: desiredCount,
    selection_method: payload.selection_method ?? 'RANDOM',
    randomize_questions: payload.randomize_questions ?? true,
    randomize_options: payload.randomize_options ?? true,
    max_attempts: Number(payload.max_attempts ?? 1),
    max_cheat_violations: Number(payload.max_cheat_violations ?? 3),
    min_submit_minutes: Number(payload.min_submit_minutes ?? 0),
    token: (payload.token?.trim() || generateExamToken()).toUpperCase(),
    show_score: payload.show_score ?? true,
    show_discussion: payload.show_discussion ?? false,
    kkm: Number(payload.kkm ?? 75),
    status: payload.status ?? 'Draft',
    updated_at: new Date().toISOString(),
  };

  const { data: savedExam, error: exErr } = await db
    .from('cbt_exams')
    .upsert(examRow, { onConflict: 'id' })
    .select('*')
    .single();
  if (exErr) throw exErr;

  const examId = (savedExam as CbtExam).id;

  // Guard: never rebuild frozen question snapshots if students have already started this exam
  const { count: existingParticipants, error: partCntErr } = await db
    .from('cbt_participants')
    .select('id', { count: 'exact', head: true })
    .eq('exam_id', examId);
  if (partCntErr) throw partCntErr;
  if ((existingParticipants ?? 0) > 0) {
    return savedExam as CbtExam;
  }

  // Build frozen question snapshots before deleting existing rows
  const pool = [...bankQuestions];
  if (examRow.selection_method === 'RANDOM' && desiredCount < pool.length) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }
  const selected = pool.slice(0, desiredCount);
  const snapshotRows = selected.map((q, idx) => {
    const sanitizedAudioUrl = sanitizeCbtAudioUrl(q.audio_url);
    const normalizedAudioMaxPlays = normalizeCbtAudioMaxPlays(q.audio_max_plays, 2);
    return {
      exam_id: examId,
      question_id: q.id,
      order_number: idx + 1,
      audio_url: sanitizedAudioUrl,
      audio_max_plays: normalizedAudioMaxPlays,
      question_snapshot: {
        question_id: q.id,
        question_type: q.question_type,
        question_text: q.question_text,
        question_image_url: q.question_image_url,
        audio_url: sanitizedAudioUrl,
        audio_max_plays: normalizedAudioMaxPlays,
        weight: q.weight,
        answer_key_json: q.answer_key_json,
        scoring_mode: q.scoring_mode,
        discussion: q.discussion,
        options: (q.options ?? []).map((o) => ({
          option_label: o.option_label,
          option_text: o.option_text,
          option_image_url: o.option_image_url,
          pair_text: o.pair_text,
          is_correct: o.is_correct,
        })),
      },
    };
  });

  let previousSnapshots: Array<Record<string, unknown>> = [];
  if (payload.id) {
    const { data: prevSnapData, error: prevSnapErr } = await db
      .from('cbt_exam_questions')
      .select('exam_id, question_id, order_number, audio_url, audio_max_plays, question_snapshot')
      .eq('exam_id', examId)
      .order('order_number', { ascending: true });
    if (!prevSnapErr && Array.isArray(prevSnapData)) {
      previousSnapshots = prevSnapData as Array<Record<string, unknown>>;
    }
  }

  // Rebuild frozen question snapshots so editing the bank later never breaks active exams
  const { error: clearErr } = await db.from('cbt_exam_questions').delete().eq('exam_id', examId);
  if (clearErr) throw clearErr;

  const { error: snapErr } = await db.from('cbt_exam_questions').insert(snapshotRows);
  if (snapErr) {
    if (previousSnapshots.length > 0) {
      const { error: restoreErr } = await db.from('cbt_exam_questions').insert(previousSnapshots);
      if (restoreErr) {
        console.warn('[CBT] Gagal memulihkan snapshot soal sebelumnya setelah insert gagal:', restoreErr.message);
      }
    }
    throw snapErr;
  }

  return savedExam as CbtExam;
}

export async function updateExamStatus(examId: string, status: CbtExamStatus): Promise<void> {
  const { error } = await db
    .from('cbt_exams')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', examId);
  if (error) throw error;
}

export async function softDeleteExam(examId: string): Promise<void> {
  const orphanMediaPaths: string[] = [];
  try {
    const { data: snapRows, error: snapErr } = await db
      .from('cbt_exam_questions')
      .select('question_id, audio_url, question_snapshot')
      .eq('exam_id', examId);
    if (!snapErr && Array.isArray(snapRows) && snapRows.length > 0) {
      const qIds = Array.from(
        new Set(
          (snapRows as Array<{ question_id?: string }>)
            .map((r) => r.question_id)
            .filter((id): id is string => Boolean(id))
        )
      );
      const activeQIds = new Set<string>();
      if (qIds.length > 0) {
        const { data: activeQs } = await db
          .from('cbt_questions')
          .select('id')
          .in('id', qIds)
          .is('deleted_at', null);
        if (Array.isArray(activeQs)) {
          for (const q of activeQs as Array<{ id: string }>) {
            activeQIds.add(q.id);
          }
        }
      }

      for (const row of snapRows as Array<{
        question_id?: string;
        audio_url?: string | null;
        question_snapshot?: {
          question_image_url?: string;
          audio_url?: string | null;
          options?: Array<{ option_image_url?: string }>;
        };
      }>) {
        // Only remove media if the underlying question is no longer active
        if (row.question_id && activeQIds.has(row.question_id)) continue;
        const rowAudioPath = extractCbtMediaPathFromUrl(row.audio_url);
        if (rowAudioPath) orphanMediaPaths.push(rowAudioPath);
        const snap = row.question_snapshot;
        if (!snap) continue;
        const qPath = extractCbtMediaPathFromUrl(snap.question_image_url);
        if (qPath) orphanMediaPaths.push(qPath);
        const snapAudioPath = extractCbtMediaPathFromUrl(snap.audio_url);
        if (snapAudioPath) orphanMediaPaths.push(snapAudioPath);
        for (const opt of snap.options ?? []) {
          const oPath = extractCbtMediaPathFromUrl(opt.option_image_url);
          if (oPath) orphanMediaPaths.push(oPath);
        }
      }
    }
  } catch (err) {
    console.warn('[CBT] Gagal memeriksa media snapshot ujian sebelum hapus:', err);
  }

  const { error } = await db
    .from('cbt_exams')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', examId);
  if (error) throw error;

  if (orphanMediaPaths.length > 0) {
    await removeCbtMediaPaths(orphanMediaPaths);
  }
}

// -----------------------------------------------------------------------------
// 4. MONITORING, RESULTS, ESSAY GRADING & SYNC TO ACADEMIC RECORDS
// -----------------------------------------------------------------------------

export async function getExamMonitoring(examId: string): Promise<CbtMonitoringRow[]> {
  const nowIso = new Date().toISOString();
  const [partRows, cheatRows, sessRows] = await Promise.all([
    fetchAllPages<Record<string, unknown>>((from, to) =>
      db
        .from('cbt_participants')
        .select('id, exam_id, student_id, status, started_at, server_deadline, submitted_at, students(name, nis), classes(name)')
        .eq('exam_id', examId)
        .order('started_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{ participant_id: string; violation_type: string; created_at: string }>((from, to) =>
      db
        .from('cbt_cheat_logs')
        .select('participant_id, violation_type, created_at')
        .eq('exam_id', examId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{ student_id: string; expires_at: string }>((from, to) =>
      db
        .from('cbt_student_sessions')
        .select('student_id, expires_at')
        .eq('exam_id', examId)
        .gt('expires_at', nowIso)
        .order('token', { ascending: true })
        .range(from, to)
    ),
  ]);

  const cheatCounts = new Map<string, number>();
  const cheatDetailsMap = new Map<string, Array<{ violation_type: string; created_at: string }>>();
  for (const row of cheatRows) {
    cheatCounts.set(row.participant_id, (cheatCounts.get(row.participant_id) ?? 0) + 1);
    const list = cheatDetailsMap.get(row.participant_id) ?? [];
    list.push({ violation_type: row.violation_type, created_at: row.created_at });
    cheatDetailsMap.set(row.participant_id, list);
  }

  const activeStudents = new Set<string>(sessRows.map((s) => s.student_id));

  return partRows.map((p) => {
    const stu = (p.students as { name?: string; nis?: string } | null) ?? {};
    const cls = (p.classes as { name?: string } | null) ?? {};
    const pid = String(p.id);
    const sid = String(p.student_id);
    return {
      id: pid,
      exam_id: String(p.exam_id),
      student_id: sid,
      student_name: stu.name ?? '-',
      student_nis: stu.nis ?? '-',
      class_name: cls.name ?? '-',
      status: p.status as CbtMonitoringRow['status'],
      started_at: String(p.started_at),
      server_deadline: String(p.server_deadline),
      submitted_at: p.submitted_at ? String(p.submitted_at) : null,
      cheat_count: cheatCounts.get(pid) ?? 0,
      cheat_details: cheatDetailsMap.get(pid) ?? [],
      has_active_session: activeStudents.has(sid),
    };
  });
}

export async function resetStudentSession(examId: string, studentId: string): Promise<void> {
  const { error } = await db
    .from('cbt_student_sessions')
    .delete()
    .eq('exam_id', examId)
    .eq('student_id', studentId);
  if (error) throw error;
}

export async function forceSubmitParticipant(participantId: string): Promise<CbtSubmitExamResponse> {
  const { data, error } = await db.rpc('cbt_teacher_force_submit_participant', {
    p_participant_id: participantId,
  });
  if (error) throw error;
  return assertTeacherRpcSuccess<CbtSubmitExamResponse>(
    data,
    'Gagal memaksa kumpulkan ujian peserta.'
  );
}

export async function listStudentsForExamCards(targetClassIds: string[]): Promise<CbtStudentCardRow[]> {
  const rows = await fetchAllPages<Record<string, unknown>>((from, to) => {
    let query = db
      .from('students')
      .select('id, name, nis, access_code, classes(name)')
      .is('deleted_at', null)
      .in('status', ['Aktif', 'aktif', 'active', 'ACTIVE'])
      .order('name', { ascending: true })
      .order('id', { ascending: true });
    if (targetClassIds.length > 0) {
      query = query.in('class_id', targetClassIds);
    }
    return query.range(from, to);
  });
  return rows.map((row) => {
    const cls = (row.classes as { name?: string } | null) ?? {};
    return {
      id: String(row.id),
      name: String(row.name ?? '-'),
      nis: row.nis ? String(row.nis) : null,
      access_code: row.access_code ? String(row.access_code) : null,
      class_name: cls.name ?? '-',
    };
  });
}

export async function getExamResults(examId: string): Promise<CbtResultRow[]> {
  const rows = await fetchAllPages<Record<string, unknown>>((from, to) =>
    db
      .from('cbt_results')
      .select('*, students(name, nis), classes(name)')
      .eq('exam_id', examId)
      .order('final_grade', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
  );

  return rows.map((r) => {
    const stu = (r.students as { name?: string; nis?: string } | null) ?? {};
    const cls = (r.classes as { name?: string } | null) ?? {};
    return {
      ...(r as unknown as CbtResult),
      student_name: stu.name ?? '-',
      student_nis: stu.nis ?? '-',
      class_name: cls.name ?? '-',
    };
  });
}

export async function listEssayAnswers(examId: string): Promise<CbtEssayAnswerRow[]> {
  const rows = await fetchAllPages<Record<string, unknown>>((from, to) =>
    db
      .from('cbt_answers')
      .select('id, participant_id, question_id, student_answer, score_obtained, max_score, students(name, nis), cbt_questions(question_text)')
      .eq('exam_id', examId)
      .eq('is_correct', 'MANUAL')
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );

  return rows.map((row) => {
    const stu = (row.students as { name?: string; nis?: string } | null) ?? {};
    const q = (row.cbt_questions as { question_text?: string } | null) ?? {};
    return {
      id: String(row.id),
      participant_id: String(row.participant_id),
      student_name: stu.name ?? '-',
      student_nis: stu.nis ?? '-',
      question_id: String(row.question_id),
      question_text: q.question_text ?? '-',
      student_answer:
        row.student_answer == null
          ? ''
          : typeof row.student_answer === 'string'
            ? row.student_answer
            : JSON.stringify(row.student_answer),
      score_obtained: Number(row.score_obtained ?? 0),
      max_score: Number(row.max_score ?? 1),
    };
  });
}

export async function gradeEssayAnswer(
  answerId: string,
  scoreObtained: number
): Promise<{ success: boolean; score_obtained?: number; final_grade?: number; is_passed?: boolean; message?: string }> {
  const { data, error } = await db.rpc('cbt_teacher_grade_essay', {
    p_answer_id: answerId,
    p_score: scoreObtained,
  });
  if (error) throw error;
  return assertTeacherRpcSuccess<{
    success: boolean;
    score_obtained?: number;
    final_grade?: number;
    is_passed?: boolean;
    message?: string;
  }>(data, 'Gagal menyimpan skor essay.');
}

export async function syncResultsToAcademicRecords(
  examId: string,
  assessmentName?: string,
  semesterId?: string | null
): Promise<{ success: boolean; synced_count?: number; message?: string }> {
  const normalizedAssessmentName = assessmentName?.trim() ? assessmentName.trim() : null;
  const normalizedSemesterId = semesterId?.trim() ? semesterId.trim() : null;
  const { data, error } = await db.rpc('cbt_teacher_sync_results_to_academic_records', {
    p_exam_id: examId,
    p_assessment_name: normalizedAssessmentName,
    p_semester_id: normalizedSemesterId,
  });
  if (error) throw error;
  return assertTeacherRpcSuccess<{ success: boolean; synced_count?: number; message?: string }>(
    data,
    'Gagal sinkronisasi nilai ke Nilai Akademik.'
  );
}

// -----------------------------------------------------------------------------
// 5. STUDENT RPC WRAPPERS (Used by Lightweight /cbt/ujian Page)
// -----------------------------------------------------------------------------

export async function studentStartExam(params: {
  nis: string;
  accessCode: string;
  examToken: string;
  deviceFingerprint: string;
}): Promise<CbtStartExamResponse> {
  const { data, error } = await callRpcWithTimeout(
    db.rpc('cbt_student_start_exam', {
      p_nis: params.nis,
      p_access_code: params.accessCode,
      p_exam_token: params.examToken,
      p_device_fp: params.deviceFingerprint,
    }),
    STUDENT_RPC_TIMEOUT_MS,
    'Memulai sesi ujian'
  );
  if (error) throw error;
  return data as CbtStartExamResponse;
}

export async function studentSaveAnswersBatch(
  sessionToken: string,
  participantId: string,
  answers: CbtBatchAnswerItem[]
): Promise<CbtBatchSaveResponse> {
  const { data, error } = await callRpcWithTimeout(
    db.rpc('cbt_student_save_answers_batch', {
      p_session_token: sessionToken,
      p_participant_id: participantId,
      p_answers: answers,
    }),
    STUDENT_RPC_TIMEOUT_MS,
    'Menyimpan jawaban ujian'
  );
  if (error) throw error;
  return data as CbtBatchSaveResponse;
}

export async function studentRecordCheat(
  sessionToken: string,
  participantId: string,
  violationType: string
): Promise<CbtCheatRecordResponse> {
  const { data, error } = await callRpcWithTimeout(
    db.rpc('cbt_student_record_cheat', {
      p_session_token: sessionToken,
      p_participant_id: participantId,
      p_violation_type: violationType,
    }),
    STUDENT_RPC_TIMEOUT_MS,
    'Mencatat log pengawasan ujian'
  );
  if (error) throw error;
  return data as CbtCheatRecordResponse;
}

export async function studentSubmitExam(
  sessionToken: string,
  participantId: string,
  finalAnswers: CbtBatchAnswerItem[] = []
): Promise<CbtSubmitExamResponse> {
  const { data, error } = await callRpcWithTimeout(
    db.rpc('cbt_student_submit_exam', {
      p_session_token: sessionToken,
      p_participant_id: participantId,
      p_final_answers: finalAnswers,
    }),
    STUDENT_RPC_TIMEOUT_MS,
    'Mengumpulkan jawaban ujian'
  );
  if (error) throw error;
  return data as CbtSubmitExamResponse;
}


export interface CbtItemAnalysisRow {
  order_number: number;
  question_id: string;
  question_type: string;
  question_text: string;
  total_participants: number;
  correct_count: number;
  difficulty_p: number;
  difficulty_label: 'Mudah' | 'Sedang' | 'Sukar';
  discrimination_d: number;
  discrimination_label: 'Sangat Baik' | 'Baik' | 'Cukup' | 'Revisi' | 'Buang';
}

export async function getExamItemAnalysis(examId: string): Promise<CbtItemAnalysisRow[]> {
  const { data, error } = await db.rpc('cbt_teacher_get_item_analysis', {
    p_exam_id: examId,
  });
  if (error) throw error;
  const res = assertTeacherRpcSuccess<{ success: boolean; rows?: CbtItemAnalysisRow[]; message?: string }>(
    data,
    'Gagal menghitung analisis butir soal.'
  );
  return res.rows ?? [];
}

export async function finalizeExpiredParticipants(
  examId: string
): Promise<{ success: boolean; finalized_count?: number; message?: string }> {
  const { data, error } = await db.rpc('cbt_teacher_finalize_expired_participants', {
    p_exam_id: examId,
  });
  if (error) throw error;
  return assertTeacherRpcSuccess<{ success: boolean; finalized_count?: number; message?: string }>(
    data,
    'Gagal memfinalisasi peserta yang habis waktu.'
  );
}

export async function extendParticipantDeadline(
  participantId: string,
  extraMinutes = 15
): Promise<{ success: boolean; server_deadline?: string; extra_minutes?: number; message?: string }> {
  const { data, error } = await db.rpc('cbt_teacher_extend_participant_deadline', {
    p_participant_id: participantId,
    p_extra_minutes: extraMinutes,
  });
  if (error) throw error;
  return assertTeacherRpcSuccess<{
    success: boolean;
    server_deadline?: string;
    extra_minutes?: number;
    message?: string;
  }>(data, 'Gagal memperpanjang waktu peserta.');
}

export async function reopenParticipant(
  participantId: string,
  extraMinutes?: number
): Promise<{ success: boolean; status?: string; server_deadline?: string; message?: string }> {
  const params: Record<string, unknown> = {
    p_participant_id: participantId,
  };
  if (typeof extraMinutes === 'number' && Number.isFinite(extraMinutes) && extraMinutes > 0) {
    params.p_extra_minutes = extraMinutes;
  }
  const { data, error } = await db.rpc('cbt_teacher_reopen_participant', params);
  if (error) throw error;
  return assertTeacherRpcSuccess<{
    success: boolean;
    status?: string;
    server_deadline?: string;
    message?: string;
  }>(data, 'Gagal membuka kembali sesi ujian peserta.');
}

export async function rotateExamToken(
  examId: string,
  newToken?: string
): Promise<{ exam_id: string; exam_token: string }> {
  const normalizedToken = newToken?.trim() ? newToken.trim().toUpperCase() : null;
  const { data, error } = await db.rpc('cbt_teacher_rotate_exam_token', {
    p_exam_id: examId,
    p_new_token: normalizedToken,
  });
  if (error) throw error;
  const res = assertTeacherRpcSuccess<{
    success: boolean;
    exam_id?: string;
    exam_token?: string;
    token?: string;
    message?: string;
  }>(data, 'Gagal memutar token ujian.');
  const token = res.exam_token ?? res.token ?? '';
  if (!token) {
    throw new Error(res.message || 'Token ujian baru tidak dikembalikan oleh server.');
  }
  return {
    exam_id: res.exam_id ?? examId,
    exam_token: token,
  };
}

const CBT_MEDIA_BUCKET = 'cbt_media';
const ALLOWED_CBT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_CBT_RAW_BYTES = 10 * 1024 * 1024; // 10 MB before compression
const MAX_CBT_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB bucket limit (egress-friendly for 100+ students)
const MAX_CBT_GIF_BYTES = 512 * 1024; // 512 KB cap for animated GIFs
const MAX_CBT_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB max audio clip size
const ALLOWED_CBT_AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/webm': 'webm',
  'audio/aac': 'aac',
  'audio/x-m4a': 'm4a',
};

export function extractCbtMediaPathFromUrl(url?: string | null): string | null {
  const raw = (url ?? '').trim();
  if (!raw) return null;
  const marker = `/storage/v1/object/public/${CBT_MEDIA_BUCKET}/`;
  const idx = raw.indexOf(marker);
  if (idx === -1) return null;
  const afterMarker = raw.slice(idx + marker.length).split('?')[0].split('#')[0];
  try {
    return decodeURIComponent(afterMarker) || null;
  } catch {
    return afterMarker || null;
  }
}

function collectQuestionMediaPaths(questions: CbtQuestion[]): string[] {
  const paths: string[] = [];
  for (const q of questions) {
    const qPath = extractCbtMediaPathFromUrl(q.question_image_url);
    if (qPath) paths.push(qPath);
    const aPath = extractCbtMediaPathFromUrl(q.audio_url);
    if (aPath) paths.push(aPath);
    for (const opt of q.options ?? []) {
      const oPath = extractCbtMediaPathFromUrl(opt.option_image_url);
      if (oPath) paths.push(oPath);
    }
  }
  return paths;
}

export async function removeCbtMediaPaths(paths: string[]): Promise<void> {
  const uniquePaths = Array.from(new Set(paths.map((p) => p.trim()).filter(Boolean)));
  if (uniquePaths.length === 0) return;
  try {
    const { error } = await supabase.storage.from(CBT_MEDIA_BUCKET).remove(uniquePaths);
    if (error) {
      console.warn('[CBT] Gagal membersihkan media cbt_media:', error.message);
    }
  } catch (err) {
    console.warn('[CBT] Pengecualian saat membersihkan media cbt_media:', err);
  }
}

export function sanitizeCbtImageUrl(raw?: string | null): string {
  const val = (raw ?? '').trim();
  if (!val || val.startsWith('//') || val.startsWith('/\\')) return '';
  if (val.startsWith('/assets-r2/') || val.startsWith('/')) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}

function normalizeCbtAudioMaxPlays(value: unknown, fallback = 2): number {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(20, Math.max(0, Math.round(num)));
}

export function sanitizeCbtAudioUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const val = url.replace(/^[ ]+|[ ]+$/g, '');
  if (!val) return null;
  // Reject ASCII control characters, protocol-relative URLs, and backslash prefixes
  for (let i = 0; i < val.length; i++) {
    const code = val.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  if (val.startsWith('//') || val.startsWith('/\\') || val.startsWith('\\')) return null;
  if (val.startsWith('/assets-r2/')) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:') return parsed.toString();
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function compressCbtImageBlob(
  blob: Blob,
  maxWidth: number
): Promise<{ blob: Blob; contentType: string; ext: string }> {
  const rawType = (blob.type || 'image/jpeg').toLowerCase();
  // Preserve GIF animation or skip compression when DOM Canvas is unavailable
  if (rawType === 'image/gif' || typeof document === 'undefined' || typeof Image === 'undefined') {
    const ext = rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : rawType === 'image/gif' ? 'gif' : 'jpg';
    return { blob, contentType: rawType, ext };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / Math.max(1, img.width), maxWidth / Math.max(1, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const ext = rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : 'jpg';
      return { blob, contentType: rawType, ext };
    }

    // Preserve transparency for PNG/WebP via WebP; fill white background before JPEG encode
    const preferType = rawType === 'image/png' || rawType === 'image/webp' ? 'image/webp' : 'image/jpeg';
    if (preferType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), preferType, 0.75)
    );

    // Prefer canvas-reencoded output to strip EXIF metadata & shrink egress for 100+ students
    if (!compressed) {
      const ext = rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : 'jpg';
      return { blob, contentType: rawType, ext };
    }
    const outType = compressed.type || preferType;
    const ext = outType === 'image/webp' ? 'webp' : outType === 'image/png' ? 'png' : 'jpg';
    return { blob: compressed, contentType: outType, ext };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadCbtImage(
  fileOrBlob: File | Blob,
  scope: 'question' | 'option' = 'question'
): Promise<string> {
  const mime = (fileOrBlob.type || '').toLowerCase();
  if (!ALLOWED_CBT_IMAGE_TYPES.has(mime)) {
    throw new Error('Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.');
  }
  if (fileOrBlob.size > MAX_CBT_RAW_BYTES) {
    throw new Error('Ukuran gambar terlalu besar (maksimal 10 MB sebelum kompresi).');
  }

  const { data: authData } = await supabase.auth.getUser();
  const uid = authData.user?.id;
  if (!uid) {
    throw new Error('Sesi guru tidak ditemukan. Silakan login ulang.');
  }

  if (mime === 'image/gif' && fileOrBlob.size > MAX_CBT_GIF_BYTES) {
    throw new Error('Ukuran GIF maksimal 512 KB agar hemat bandwidth ujian serentak.');
  }

  const maxWidth = scope === 'question' ? 960 : 480;
  const prepared = await compressCbtImageBlob(fileOrBlob, maxWidth);
  if (prepared.blob.size > MAX_CBT_UPLOAD_BYTES) {
    throw new Error('Ukuran gambar setelah kompresi masih melebihi 2 MB. Pilih gambar yang lebih kecil.');
  }

  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const path = `${uid}/${scope}/${uniqueId}.${prepared.ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(CBT_MEDIA_BUCKET)
    .upload(path, prepared.blob, {
      contentType: prepared.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah gambar CBT: ${uploadErr.message}`);
  }

  const { data: pub } = supabase.storage.from(CBT_MEDIA_BUCKET).getPublicUrl(path);
  if (!pub?.publicUrl) {
    throw new Error('Gagal mendapatkan URL publik gambar CBT.');
  }
  return pub.publicUrl;
}

export async function uploadCbtAudio(
  file: File | Blob
): Promise<{ url: string; storagePath: string }> {
  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_CBT_AUDIO_MIME_TO_EXT[mime];
  if (!ext) {
    throw new Error(
      'Format audio tidak didukung. Gunakan MP3, WAV, OGG, M4A/MP4, WebM, atau AAC.'
    );
  }
  if (file.size <= 0) {
    throw new Error('File audio kosong.');
  }
  if (file.size > MAX_CBT_AUDIO_BYTES) {
    throw new Error('Ukuran file audio terlalu besar (maksimal 10 MB).');
  }

  const uid = await requireUserId();
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  // Uses <uid>/audio/... to match cbt_media RLS (storage.foldername(name)[1] = auth.uid())
  const storagePath = `${uid}/audio/${Date.now()}_${randomSuffix}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(CBT_MEDIA_BUCKET)
    .upload(storagePath, file, {
      contentType: mime,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah audio CBT: ${uploadErr.message}`);
  }

  const { data: pub } = supabase.storage.from(CBT_MEDIA_BUCKET).getPublicUrl(storagePath);
  if (!pub?.publicUrl) {
    throw new Error('Gagal mendapatkan URL publik audio CBT.');
  }

  return {
    url: pub.publicUrl,
    storagePath,
  };
}

