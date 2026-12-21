/**
 * @fileoverview Data persistence and offline resilience service for Perangkat Ajar
 * (Kalender Pendidikan, Program Tahunan, dan Program Semester).
 *
 * Implements Milestone M5 requirements:
 * - Supabase PostgreSQL cloud sync with user-scoped Row Level Security
 * - Offline-first caching via localStorage for zero-latency UI interactions
 * - Automatic fallback to Indonesian national presets (Permendikbudristek 12/2024)
 * - CRUD adapters for Kaldik, Prota (headers + items), and Promes (headers + allocations)
 *
 * @module services/perangkatAjarService
 */

import { supabase } from './supabase';
import { generateKaldikFromCalendar } from '../utils/kaldikCalendarGenerator';
import type {
  KaldikWeek,
  ProtaHeader,
  ProtaItem,
  PromesHeader,
  MatrixCell,
  WeekType,
  CurriculumType,
  PhaseType,
  DocumentIdentity,
} from '../types/perangkatAjar';
import type { TeachingScheduleEntry } from '../utils/protaSchedulePlanner';

const LOCAL_STORAGE_PREFIX = 'guru_cerdas_perangkat_ajar';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 500;
const IN_CHUNK_SIZE = 100;

function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';
  return /network|failed to fetch|fetch failed|load failed|networkerror|offline|timeout|econnrefused|enotfound/i.test(
    msg
  );
}

function getScopedKey(base: string, userId?: string | null): string {
  return userId
    ? `${LOCAL_STORAGE_PREFIX}_${userId}_${base}`
    : `${LOCAL_STORAGE_PREFIX}_${base}`;
}

function chunkArray<T>(items: T[], size: number = IN_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

type QueryResult<T> = { data: T[] | null; error: { message: string; code?: string } | null };
type PageableQuery<T> = PromiseLike<QueryResult<T>> & {
  range?: (from: number, to: number) => PromiseLike<QueryResult<T>>;
};

async function fetchAllPages<T>(
  buildQuery: () => PageableQuery<T>
): Promise<{ data: T[]; error: { message: string; code?: string } | null }> {
  const probe = buildQuery();
  if (typeof probe.range !== 'function') {
    const res = await probe;
    return { data: (res?.data ?? []) as T[], error: res?.error ?? null };
  }
  const all: T[] = [];
  let from = 0;
  while (true) {
    const q = buildQuery();
    const { data, error } = await q.range!(from, from + PAGE_SIZE - 1);
    if (error) return { data: all, error };
    const chunk = (data ?? []) as T[];
    all.push(...chunk);
    if (chunk.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return { data: all, error: null };
}

// Cloud writes for the same document run one after another. Each save diffs against
// the rows in the database, so two overlapping saves could otherwise delete rows the
// other one just wrote.
const cloudWriteQueues = new Map<string, Promise<unknown>>();

function enqueueCloudWrite<T>(key: string, write: () => Promise<T>): Promise<T> {
  const previous = cloudWriteQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(write);
  cloudWriteQueues.set(key, next);
  const cleanup = () => {
    if (cloudWriteQueues.get(key) === next) cloudWriteQueues.delete(key);
  };
  next.then(cleanup, cleanup);
  return next;
}

// =============================================================================
// 1. KALDIK PERSISTENCE
// =============================================================================

export async function saveKaldikWeeks(
  academicYear: string,
  weeks: KaldikWeek[]
): Promise<void> {
  let userId: string | undefined;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (authErr) {
    if (!isNetworkError(authErr)) {
      console.warn('[PerangkatAjarService] Auth lookup failed while saving Kaldik:', authErr);
    }
  }

  const localKey = getScopedKey(`kaldik_${academicYear}`, userId);
  try {
    localStorage.setItem(localKey, JSON.stringify(weeks));
  } catch (err) {
    console.warn('[PerangkatAjarService] Failed to cache Kaldik locally:', err);
  }

  if (!userId) return;

  try {
    const records = weeks.map((w) => ({
      user_id: userId!,
      academic_year: academicYear,
      month: w.month,
      week_number: w.weekNumber,
      week_type: w.type,
      notes: w.label || null,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase
      .from('kaldik_entries')
      .upsert(records, { onConflict: 'user_id,academic_year,month,week_number' });

    if (error) {
      if (isNetworkError(error)) {
        console.warn('[PerangkatAjarService] Cloud sync kaldik_entries offline:', error.message);
        return;
      }
      throw new Error(error.message);
    }
  } catch (cloudErr) {
    if (isNetworkError(cloudErr)) {
      console.warn('[PerangkatAjarService] Cloud kaldik save skipped (offline):', cloudErr);
      return;
    }
    throw cloudErr;
  }
}

export async function loadKaldikWeeks(academicYear: string = '2024/2025'): Promise<KaldikWeek[]> {
  let userId: string | undefined;

  // 1. Try cloud if authenticated
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;

    if (userId) {
      const { data, error } = await supabase
        .from('kaldik_entries')
        .select('*')
        .eq('user_id', userId)
        .eq('academic_year', academicYear);

      if (error && !isNetworkError(error)) {
        throw new Error(error.message);
      }

      if (!error && data && data.length > 0) {
        const weeks: KaldikWeek[] = (data as Array<Record<string, unknown>>).map((d) => ({
          id: String(d.id),
          month: Number(d.month),
          weekNumber: Number(d.week_number),
          type: d.week_type as WeekType,
          label: (d.notes as string) || undefined,
          academicYear: String(d.academic_year),
        }));
        try {
          localStorage.setItem(getScopedKey(`kaldik_${academicYear}`, userId), JSON.stringify(weeks));
        } catch (_err) {
          void _err;
        }
        return weeks;
      }
    }
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
    // genuine network error: fallback to local cache
  }

  const localKey = getScopedKey(`kaldik_${academicYear}`, userId);

  // 2. Try localStorage (user-scoped first, legacy fallback only when unauthenticated)
  try {
    const cached =
      localStorage.getItem(localKey) ??
      (!userId ? localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_kaldik_${academicYear}`) : null);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (_err) {
    void _err;
  }

  // 3. The school Kaldik an admin published, when there is one
  const school = await loadSchoolKaldik(academicYear);
  if (school) return school.weeks;

  // 4. Fallback: calendar built from this year's real dates and national holidays
  const defaultPreset = generateKaldikFromCalendar(academicYear).weeks;
  try {
    localStorage.setItem(localKey, JSON.stringify(defaultPreset));
  } catch (_err) {
    void _err;
  }
  return defaultPreset;
}

// =============================================================================
// 2. PROTA PERSISTENCE
// =============================================================================

export async function saveProta(
  header: ProtaHeader,
  items: ProtaItem[]
): Promise<string> {
  const protaId = header.id || crypto.randomUUID();
  let userId: string | undefined;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (authErr) {
    if (!isNetworkError(authErr)) {
      console.warn('[PerangkatAjarService] Auth lookup failed while saving Prota:', authErr);
    }
  }

  const protaHeader: ProtaHeader = {
    ...header,
    id: protaId,
    ...(userId ? { userId } : {}),
  };

  const localKey = getScopedKey(`prota_${protaId}`, userId);
  try {
    localStorage.setItem(
      localKey,
      JSON.stringify({ header: protaHeader, items, updatedAt: new Date().toISOString() })
    );
    localStorage.setItem(getScopedKey('active_prota_id', userId), protaId);
  } catch (err) {
    console.warn('[PerangkatAjarService] Failed to cache Prota locally:', err);
  }

  if (!userId || !UUID_REGEX.test(protaId)) return protaId;

  try {
    await enqueueCloudWrite(`prota:${protaId}`, () =>
      syncProtaToCloud(protaHeader, items, userId!)
    );
  } catch (err) {
    if (isNetworkError(err)) {
      console.warn('[PerangkatAjarService] Cloud prota save error (offline):', err);
      return protaId;
    }
    throw err;
  }

  return protaId;
}

/**
 * Writes a Prota header and its items to Supabase. Items are upserted and only rows
 * that are gone from `items` are deleted: promes_week_allocations cascade on
 * prota_items, so replacing every row would wipe both semesters' Promes.
 */
async function syncProtaToCloud(header: ProtaHeader, items: ProtaItem[], userId: string): Promise<void> {
  const protaId = header.id;
  const { error: headerErr } = await supabase.from('prota_headers').upsert({
    id: protaId,
    user_id: userId,
    academic_year: header.academicYear,
    subject: header.subject,
    grade_level: header.gradeLevel,
    phase: header.phase || null,
    curriculum: header.curriculum || 'MERDEKA',
    weekly_jp_quota: header.weeklyJpQuota || 4,
    reserve_jp_sem1: header.reserveJpSem1 || 0,
    reserve_jp_sem2: header.reserveJpSem2 || 0,
    updated_at: new Date().toISOString(),
  });

  if (headerErr) {
    if (isNetworkError(headerErr)) {
      console.warn('[PerangkatAjarService] Offline saving prota header:', headerErr.message);
      return;
    }
    throw new Error(headerErr.message);
  }

  const rows = items.map((it, idx) => ({
    id: it.id && UUID_REGEX.test(it.id) ? it.id : crypto.randomUUID(),
    prota_id: protaId,
    semester_number: it.semesterNumber,
    element_or_domain: it.elementOrDomain || '',
    learning_objective_code: it.learningObjectiveCode || '',
    learning_objective_text: it.learningObjectiveText || '',
    core_topic: it.coreTopic || '',
    target_jp: it.targetJp || 0,
    order_index: it.orderIndex ?? idx,
    updated_at: new Date().toISOString(),
  }));

  if (rows.length > 0) {
    const { error: itemErr } = await supabase.from('prota_items').upsert(rows, { onConflict: 'id' });
    if (itemErr) {
      // Keep the existing rows; deleting now could leave the Prota empty.
      if (isNetworkError(itemErr)) {
        console.warn('[PerangkatAjarService] Offline saving prota items:', itemErr.message);
        return;
      }
      throw new Error(itemErr.message);
    }
  }

  if (rows.length === 0) {
    const { error: staleErr } = await supabase.from('prota_items').delete().eq('prota_id', protaId);
    if (staleErr && !isNetworkError(staleErr)) {
      throw new Error(staleErr.message);
    }
  } else if (rows.length <= IN_CHUNK_SIZE) {
    const { error: staleErr } = await supabase
      .from('prota_items')
      .delete()
      .eq('prota_id', protaId)
      .not('id', 'in', `(${rows.map((r) => r.id).join(',')})`);
    if (staleErr && !isNetworkError(staleErr)) {
      throw new Error(staleErr.message);
    }
  } else {
    const keepIds = new Set(rows.map((r) => r.id));
    const { data: existingRows, error: listErr } = await fetchAllPages<Record<string, unknown>>(() =>
      supabase.from('prota_items').select('id').eq('prota_id', protaId)
    );
    if (listErr) {
      if (isNetworkError(listErr)) return;
      throw new Error(listErr.message);
    }
    const staleIds = existingRows.map((r) => String(r.id)).filter((id) => !keepIds.has(id));
    for (const chunk of chunkArray(staleIds)) {
      const { error: staleErr } = await supabase.from('prota_items').delete().in('id', chunk);
      if (staleErr && !isNetworkError(staleErr)) {
        throw new Error(staleErr.message);
      }
    }
  }
}

export async function loadProta(
  protaId?: string
): Promise<{ header: ProtaHeader | null; items: ProtaItem[] }> {
  let userId: string | undefined;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
  }

  let targetId = protaId;
  if (!targetId) {
    targetId =
      localStorage.getItem(getScopedKey('active_prota_id', userId)) ||
      (!userId ? localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_active_prota_id`) : null) ||
      undefined;
  }

  // 1. Try cloud
  if (userId) {
    try {
      let query = supabase.from('prota_headers').select('*');
      if (targetId && UUID_REGEX.test(targetId)) {
        query = query.eq('id', targetId);
      } else {
        query = query.eq('user_id', userId).order('updated_at', { ascending: false }).limit(1);
      }

      // Use maybeSingle() instead of single() to prevent 406 Not Acceptable when row does not exist
      const { data: headerData, error: headerErr } = await query.maybeSingle();

      if (headerErr && !isNetworkError(headerErr)) {
        throw new Error(headerErr.message);
      }

      if (!headerErr && headerData) {
        targetId = headerData.id;
        const { data: itemsData, error: itemsErr } = await fetchAllPages<Record<string, unknown>>(() =>
          supabase
            .from('prota_items')
            .select('*')
            .eq('prota_id', targetId!)
            .order('order_index', { ascending: true })
        );
        if (itemsErr && !isNetworkError(itemsErr)) {
          throw new Error(itemsErr.message);
        }

        const header: ProtaHeader = {
          id: headerData.id,
          userId: headerData.user_id,
          academicYear: headerData.academic_year,
          subject: headerData.subject,
          gradeLevel: headerData.grade_level,
          phase: (headerData.phase as PhaseType) || undefined,
          curriculum: (headerData.curriculum as CurriculumType) || 'MERDEKA',
          weeklyJpQuota: headerData.weekly_jp_quota,
          reserveJpSem1: headerData.reserve_jp_sem1,
          reserveJpSem2: headerData.reserve_jp_sem2,
        };

        const items: ProtaItem[] = (itemsData || []).map((it) => ({
          id: String(it.id),
          semesterNumber: (it.semester_number as 1 | 2) || 1,
          elementOrDomain: String(it.element_or_domain || ''),
          learningObjectiveCode: String(it.learning_objective_code || ''),
          learningObjectiveText: String(it.learning_objective_text || ''),
          coreTopic: String(it.core_topic || ''),
          targetJp: Number(it.target_jp || 0),
          orderIndex: Number(it.order_index || 0),
        }));

        try {
          localStorage.setItem(
            getScopedKey(`prota_${targetId}`, userId),
            JSON.stringify({ header, items })
          );
          localStorage.setItem(getScopedKey('active_prota_id', userId), targetId);
        } catch (_err) {
          void _err;
        }

        return { header, items };
      }
    } catch (err) {
      if (!isNetworkError(err)) {
        throw err;
      }
      // offline fallback
    }
  }

  // 2. Try localStorage (scoped to current user; verify owner before returning or self-healing)
  if (targetId) {
    try {
      const scopedKey = getScopedKey(`prota_${targetId}`, userId);
      const cached =
        localStorage.getItem(scopedKey) ??
        localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_prota_${targetId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        const header = parsed?.header as ProtaHeader | undefined;
        if (header && (!userId || header.userId === userId)) {
          // Self-heal only when the cached document belongs to the authenticated user
          if (userId && header.userId === userId) {
            void saveProta(header, parsed.items || []).catch((err) =>
              console.warn('[PerangkatAjarService] Self-heal saveProta failed:', err)
            );
          }
          return { header, items: parsed.items || [] };
        }
      }
    } catch (_err) {
      void _err;
    }
  }

  return { header: null, items: [] };
}

export interface ProtaSummary {
  id: string;
  subject: string;
  gradeLevel: string;
  academicYear: string;
  updatedAt?: string;
}

/**
 * Lists the teacher's Prota documents, newest first. Cloud rows win over local copies;
 * local-only documents (created offline) are still listed.
 */
export async function listProta(): Promise<ProtaSummary[]> {
  const byId = new Map<string, ProtaSummary>();
  let userId: string | undefined;

  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
  }

  try {
    const scopedPrefix = userId ? `${LOCAL_STORAGE_PREFIX}_${userId}_prota_` : null;
    const legacyPrefix = `${LOCAL_STORAGE_PREFIX}_prota_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const matchesScoped = scopedPrefix ? key.startsWith(scopedPrefix) : false;
      const matchesLegacy = key.startsWith(legacyPrefix);
      if (!matchesScoped && !matchesLegacy) continue;
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      const header = parsed?.header as ProtaHeader | undefined;
      if (!header?.id) continue;
      if (userId && header.userId !== userId) continue;
      byId.set(header.id, {
        id: header.id,
        subject: header.subject,
        gradeLevel: header.gradeLevel,
        academicYear: header.academicYear,
        updatedAt: parsed.updatedAt,
      });
    }
  } catch (_err) {
    void _err;
  }

  if (userId) {
    try {
      const { data, error } = await fetchAllPages<Record<string, unknown>>(() =>
        supabase
          .from('prota_headers')
          .select('id, subject, grade_level, academic_year, updated_at')
          .eq('user_id', userId!)
          .order('updated_at', { ascending: false })
      );
      if (error && !isNetworkError(error)) {
        throw new Error(error.message);
      }
      if (!error && data) {
        for (const row of data) {
          byId.set(String(row.id), {
            id: String(row.id),
            subject: String(row.subject || ''),
            gradeLevel: String(row.grade_level || ''),
            academicYear: String(row.academic_year || ''),
            updatedAt: (row.updated_at as string) || undefined,
          });
        }
      }
    } catch (err) {
      if (!isNetworkError(err)) {
        throw err;
      }
    }
  }

  return [...byId.values()].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

/**
 * The signed-in teacher's weekly timetable with class names and grades, for generating
 * Prota documents per subject and grade. Empty when offline or signed out.
 */
export async function loadTeachingSchedule(): Promise<TeachingScheduleEntry[]> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id;
  if (!userId) return [];

  const { data: schedules, error } = await supabase
    .from('schedules')
    .select('subject, class_id, start_time, end_time')
    .eq('user_id', userId)
    .is('deleted_at', null);
  if (error) throw error;
  if (!schedules?.length) return [];

  const classIds = [...new Set(schedules.map((s) => s.class_id))];
  const { data: classes, error: classErr } = await supabase
    .from('classes')
    .select('id, name, grade_level')
    .in('id', classIds);
  if (classErr) throw classErr;

  const classById = new Map((classes ?? []).map((c) => [c.id, c]));
  return schedules.map((s) => {
    const cls = classById.get(s.class_id);
    return {
      subject: s.subject,
      classId: s.class_id,
      className: cls?.name ?? '',
      gradeNumber: cls?.grade_level ?? null,
      startTime: s.start_time,
      endTime: s.end_time,
    };
  });
}

// =============================================================================
// 3. PROMES PERSISTENCE
// =============================================================================

export async function savePromes(
  header: PromesHeader,
  cells: MatrixCell[]
): Promise<void> {
  let userId: string | undefined;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (authErr) {
    if (!isNetworkError(authErr)) {
      console.warn('[PerangkatAjarService] Auth lookup failed while saving Promes:', authErr);
    }
  }

  const promesHeader: PromesHeader = {
    ...header,
    ...(userId ? { userId } : {}),
  };

  const localKey = getScopedKey(`promes_${header.protaId}_${header.semesterNumber}`, userId);
  try {
    localStorage.setItem(localKey, JSON.stringify({ header: promesHeader, cells }));
  } catch (err) {
    console.warn('[PerangkatAjarService] Failed to cache Promes locally:', err);
  }

  if (!userId) return;

  if (!header.protaId || !UUID_REGEX.test(header.protaId)) {
    console.warn('[PerangkatAjarService] Skipping cloud promes save: protaId is not a valid UUID:', header.protaId);
    return;
  }

  try {
    // Same queue as the parent Prota, so allocations are written after its items exist.
    await enqueueCloudWrite(`prota:${header.protaId}`, () =>
      syncPromesToCloud(promesHeader, cells, userId!)
    );
  } catch (err) {
    if (isNetworkError(err)) {
      console.warn('[PerangkatAjarService] Cloud promes save error (offline):', err);
      return;
    }
    throw err;
  }
}

async function syncPromesToCloud(
  header: PromesHeader,
  cells: MatrixCell[],
  userId: string
): Promise<void> {
  // 1. Ensure parent prota_header exists in Supabase to avoid 409 Foreign Key Violation
  const { data: parentProta, error: parentErr } = await supabase
    .from('prota_headers')
    .select('id')
    .eq('id', header.protaId)
    .maybeSingle();

  if (parentErr) {
    if (isNetworkError(parentErr)) {
      console.warn('[PerangkatAjarService] Offline checking parent prota_header:', parentErr.message);
      return;
    }
    throw new Error(parentErr.message);
  }

  if (!parentProta) {
    // Check if we have a cached prota belonging to this user in localStorage to persist it
    const cachedProtaRaw =
      localStorage.getItem(getScopedKey(`prota_${header.protaId}`, userId)) ??
      localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_prota_${header.protaId}`);
    let parentSaved = false;
    if (cachedProtaRaw) {
      try {
        const cached = JSON.parse(cachedProtaRaw);
        if (cached?.header && (!cached.header.userId || cached.header.userId === userId)) {
          await syncProtaToCloud(
            { ...cached.header, id: header.protaId, userId },
            cached.items || [],
            userId
          );
          parentSaved = true;
        }
      } catch (e) {
        if (isNetworkError(e)) {
          console.warn('[PerangkatAjarService] Offline auto-syncing cached prota:', e);
          return;
        }
        throw e;
      }
    }

    if (!parentSaved) {
      throw new Error(
        `Header Prota induk (${header.protaId}) tidak ditemukan di server. Simpan Prota terlebih dahulu sebelum menyimpan Promes.`
      );
    }
  }

  // 2. Fetch existing promes_header id to reuse existing PK and prevent FK conflicts
  const { data: existingPromes, error: existingPromesErr } = await supabase
    .from('promes_headers')
    .select('id')
    .eq('prota_id', header.protaId)
    .eq('semester_number', header.semesterNumber)
    .maybeSingle();

  if (existingPromesErr && !isNetworkError(existingPromesErr)) {
    throw new Error(existingPromesErr.message);
  }

  const promesId = existingPromes?.id || (header.id && UUID_REGEX.test(header.id) ? header.id : crypto.randomUUID());

  const { error: headerErr } = await supabase.from('promes_headers').upsert(
    {
      id: promesId,
      prota_id: header.protaId,
      user_id: userId,
      semester_number: header.semesterNumber,
      weekly_jp_limit: header.weeklyJpLimit || 4,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'prota_id,semester_number' }
  );

  if (headerErr) {
    if (isNetworkError(headerErr)) {
      console.warn('[PerangkatAjarService] Offline saving promes header:', headerErr.message);
      return;
    }
    throw new Error(headerErr.message);
  }

  // 3. Upsert the current cells, then remove only the rows that are gone. Deleting first
  // would leave the Promes empty in the cloud if the insert failed.
  // Manual cells are kept even at 0 JP: "no hours this week" is the teacher's choice.
  const keptCells = cells.filter((c) => c.allocatedJp > 0 || c.isManual);
  // is_manual is not in the generated types until the migration is applied.
  type AllocationRow = {
    promes_id: string;
    prota_item_id: string;
    month_index: number;
    week_number: number;
    allocated_jp: number;
    is_manual?: boolean;
  };
  let records: AllocationRow[] = [];
  if (keptCells.length > 0) {
    // Validate that prota_item_ids exist in prota_items to prevent FK constraint error
    const { data: existingItems, error: itemsErr } = await fetchAllPages<Record<string, unknown>>(() =>
      supabase.from('prota_items').select('id').eq('prota_id', header.protaId)
    );
    if (itemsErr && !isNetworkError(itemsErr)) {
      throw new Error(itemsErr.message);
    }

    const validItemIds = new Set((existingItems || []).map((i) => String(i.id)));

    records = keptCells
      .filter((c) => validItemIds.size === 0 || validItemIds.has(c.rowId))
      .map((c) => ({
        promes_id: promesId,
        prota_item_id: c.rowId,
        month_index: c.monthIndex,
        week_number: c.weekNumber,
        allocated_jp: c.allocatedJp,
        is_manual: Boolean(c.isManual),
      }));
  }

  if (records.length > 0) {
    const upsert = (rows: AllocationRow[]) =>
      supabase
        .from('promes_week_allocations')
        .upsert(rows as never, { onConflict: 'promes_id,prota_item_id,month_index,week_number' });
    let { error: allocErr } = await upsert(records);
    if (allocErr && isMissingColumnError(allocErr, 'is_manual')) {
      // Database not migrated yet: save the hours without the manual flag.
      ({ error: allocErr } = await upsert(records.map(({ is_manual: _manual, ...rest }) => rest)));
    }
    if (allocErr) {
      if (isNetworkError(allocErr)) {
        console.warn('[PerangkatAjarService] Offline saving promes allocations:', allocErr.message);
        return;
      }
      throw new Error(allocErr.message);
    }
  }

  const keep = new Set(records.map((r) => `${r.prota_item_id}|${r.month_index}|${r.week_number}`));
  const { data: savedRows, error: savedErr } = await fetchAllPages<Record<string, unknown>>(() =>
    supabase
      .from('promes_week_allocations')
      .select('id, prota_item_id, month_index, week_number')
      .eq('promes_id', promesId)
  );
  if (savedErr) {
    if (isNetworkError(savedErr)) return;
    throw new Error(savedErr.message);
  }
  const staleIds = (savedRows ?? [])
    .filter((row) => !keep.has(`${row.prota_item_id}|${row.month_index}|${row.week_number}`))
    .map((row) => String(row.id));
  for (const chunk of chunkArray(staleIds)) {
    const { error: staleErr } = await supabase.from('promes_week_allocations').delete().in('id', chunk);
    if (staleErr && !isNetworkError(staleErr)) {
      throw new Error(staleErr.message);
    }
  }
}

function isMissingColumnError(error: { code?: string; message?: string }, column: string): boolean {
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    Boolean(error.message?.includes(column))
  );
}

export async function loadPromes(
  protaId: string,
  semester: 1 | 2
): Promise<{ header: PromesHeader | null; cells: MatrixCell[] }> {
  let userId: string | undefined;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id;
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
  }

  const localKey = getScopedKey(`promes_${protaId}_${semester}`, userId);

  // 1. Cloud
  if (protaId && UUID_REGEX.test(protaId)) {
    try {
      // Use maybeSingle() instead of single() to avoid 406 Not Acceptable when row does not exist
      const { data: headerData, error: headerErr } = await supabase
        .from('promes_headers')
        .select('*')
        .eq('prota_id', protaId)
        .eq('semester_number', semester)
        .maybeSingle();

      if (headerErr && !isNetworkError(headerErr)) {
        throw new Error(headerErr.message);
      }

      if (!headerErr && headerData) {
        const { data: allocData, error: allocErr } = await fetchAllPages<Record<string, unknown>>(() =>
          supabase
            .from('promes_week_allocations')
            .select('*')
            .eq('promes_id', headerData.id)
        );
        if (allocErr && !isNetworkError(allocErr)) {
          throw new Error(allocErr.message);
        }

        const header: PromesHeader = {
          id: headerData.id,
          protaId: headerData.prota_id,
          userId: headerData.user_id,
          semesterNumber: (headerData.semester_number as 1 | 2) || 1,
          weeklyJpLimit: headerData.weekly_jp_limit,
        };

        const cells: MatrixCell[] = (allocData || []).map((a) => ({
          rowId: String(a.prota_item_id),
          monthIndex: Number(a.month_index),
          weekNumber: Number(a.week_number),
          allocatedJp: Number(a.allocated_jp),
          isLocked: false,
          ...(a.is_manual ? { isManual: true } : {}),
        }));

        try {
          localStorage.setItem(localKey, JSON.stringify({ header, cells }));
        } catch (_err) {
          void _err;
        }

        return { header, cells };
      }
    } catch (err) {
      if (!isNetworkError(err)) {
        throw err;
      }
    }
  }

  // 2. LocalStorage fallback (scoped to user; legacy fallback verified by userId)
  try {
    const cached =
      localStorage.getItem(localKey) ??
      localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_promes_${protaId}_${semester}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      const header = (parsed?.header as PromesHeader | null) || null;
      if (!userId || !header?.userId || header.userId === userId) {
        return { header, cells: parsed.cells || [] };
      }
    }
  } catch (_err) {
    void _err;
  }

  return { header: null, cells: [] };
}

/**
 * Deletes a Prota with both Promes, locally and in the cloud (rows cascade from
 * prota_headers). The caller keeps a copy for undo.
 */
export async function deleteProta(protaId: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id;

  try {
    // Remove both legacy unscoped keys and user-scoped keys
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}_prota_${protaId}`);
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}_promes_${protaId}_1`);
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}_promes_${protaId}_2`);
    if (localStorage.getItem(`${LOCAL_STORAGE_PREFIX}_active_prota_id`) === protaId) {
      localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}_active_prota_id`);
    }
    if (userId) {
      localStorage.removeItem(getScopedKey(`prota_${protaId}`, userId));
      localStorage.removeItem(getScopedKey(`promes_${protaId}_1`, userId));
      localStorage.removeItem(getScopedKey(`promes_${protaId}_2`, userId));
      if (localStorage.getItem(getScopedKey('active_prota_id', userId)) === protaId) {
        localStorage.removeItem(getScopedKey('active_prota_id', userId));
      }
    }
  } catch (_err) {
    void _err;
  }

  if (!userId || !UUID_REGEX.test(protaId)) return;
  await enqueueCloudWrite(`prota:${protaId}`, async () => {
    const { error } = await supabase.from('prota_headers').delete().eq('id', protaId);
    if (error) throw new Error(error.message);
  });
}

// =============================================================================
// 3b. SCHOOL KALDIK (published once by an admin, used by every teacher)
// =============================================================================

export interface SchoolKaldik {
  weeks: KaldikWeek[];
  updatedAt: string | null;
}

/** The school-wide Kaldik for a year, or null when none is published or the table is missing. */
export async function loadSchoolKaldik(academicYear: string): Promise<SchoolKaldik | null> {
  try {
    const { data, error } = await supabase
      .from('school_kaldik_entries' as never)
      .select('month, week_number, week_type, notes, updated_at')
      .eq('academic_year', academicYear);
    if (error || !data || (data as unknown[]).length === 0) return null;
    const rows = data as Array<Record<string, unknown>>;
    return {
      weeks: rows.map((row) => ({
        month: Number(row.month),
        weekNumber: Number(row.week_number),
        type: row.week_type as WeekType,
        label: (row.notes as string) || undefined,
        academicYear,
      })),
      updatedAt: rows.reduce<string | null>(
        (latest, row) => (String(row.updated_at) > (latest ?? '') ? String(row.updated_at) : latest),
        null
      ),
    };
  } catch {
    return null;
  }
}

/** Publishes a Kaldik for the whole school. Only admins pass the database policy. */
export async function publishSchoolKaldik(academicYear: string, weeks: KaldikWeek[]): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id;
  if (!userId) throw new Error('Masuk terlebih dahulu untuk menerbitkan Kaldik sekolah.');

  const now = new Date().toISOString();
  const { error } = await supabase.from('school_kaldik_entries' as never).upsert(
    weeks.map((w) => ({
      academic_year: academicYear,
      month: w.month,
      week_number: w.weekNumber,
      week_type: w.type,
      notes: w.label || null,
      updated_by: userId,
      updated_at: now,
    })) as never,
    { onConflict: 'academic_year,month,week_number' }
  );
  if (error) {
    throw new Error(
      error.code === '42P01' || error.message?.includes('school_kaldik_entries')
        ? 'Fitur Kaldik sekolah belum aktif di database.'
        : 'Gagal menerbitkan Kaldik sekolah. Pastikan Anda admin lalu coba lagi.'
    );
  }
}

// =============================================================================
// 4. DOCUMENT IDENTITY PERSISTENCE
// =============================================================================

export function saveDocumentIdentity(identity: DocumentIdentity): void {
  const localKey = `${LOCAL_STORAGE_PREFIX}_identity`;
  try {
    localStorage.setItem(localKey, JSON.stringify(identity));
  } catch (err) {
    console.warn('[PerangkatAjarService] Failed to cache DocumentIdentity locally:', err);
  }
}

export function loadDocumentIdentity(): Partial<DocumentIdentity> | null {
  const localKey = `${LOCAL_STORAGE_PREFIX}_identity`;
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (err) {
    console.warn('[PerangkatAjarService] Failed to read cached DocumentIdentity:', err);
  }
  return null;
}
