/**
 * Load Test 100 Concurrent Students — Guru-Cerdas Native CBT Module (Fase 4)
 * Place at: scripts/load-test-cbt-100.mjs
 *
 * Usage:
 *   SUPABASE_URL="https://xxxx.supabase.co" \
 *   SUPABASE_ANON_KEY="eyJ..." \
 *   CBT_EXAM_TOKEN="ABC123" \
 *   CBT_STUDENTS_JSON='[{"nis":"1001","access_code":"ABCD"}, ...]' \
 *   node scripts/load-test-cbt-100.mjs
 *
 * Zero external dependencies (requires Node.js 18+ with native fetch).
 */

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const CBT_EXAM_TOKEN = process.env.CBT_EXAM_TOKEN;
const STUDENTS_RAW = process.env.CBT_STUDENTS_JSON;
const CONCURRENCY = Number(process.env.CBT_CONCURRENCY || 100);

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !CBT_EXAM_TOKEN || !STUDENTS_RAW) {
  console.error(
    'Missing required env vars: SUPABASE_URL, SUPABASE_ANON_KEY, CBT_EXAM_TOKEN, CBT_STUDENTS_JSON'
  );
  process.exit(1);
}

const students = JSON.parse(STUDENTS_RAW).slice(0, CONCURRENCY);
console.log(`Starting CBT load test for ${students.length} concurrent students...`);

async function callRpc(fnName, payload) {
  const started = performance.now();
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  const ms = performance.now() - started;
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, ms, body };
}

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx]);
}

const metrics = {
  start: [],
  save: [],
  submit: [],
  errors: [],
};

async function simulateStudent(stu, idx) {
  try {
    // 1. Start / Resume Exam
    const startRes = await callRpc('cbt_student_start_exam', {
      p_nis: stu.nis,
      p_access_code: stu.access_code,
      p_exam_token: CBT_EXAM_TOKEN,
      p_device_fp: `loadtest-device-${idx}`,
    });
    metrics.start.push(startRes.ms);
    if (!startRes.ok || !startRes.body?.success) {
      metrics.errors.push(`Student ${stu.nis} start failed: ${JSON.stringify(startRes.body)}`);
      return;
    }

    const { session_token, participant_id, questions = [] } = startRes.body;

    // 2. Simulate 3 batched auto-saves (mimics 15s offline-resilient batching)
    for (let wave = 0; wave < 3; wave++) {
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 700));
      const batch = questions.slice(wave * 5, wave * 5 + 5).map((q) => ({
        question_id: q.question_id,
        answer: q.question_type === 'PG' ? 'A' : q.question_type === 'PGK' ? ['A'] : 'Jawaban simulasi',
        is_doubt: false,
      }));
      if (batch.length === 0) continue;

      const saveRes = await callRpc('cbt_student_save_answers_batch', {
        p_session_token: session_token,
        p_participant_id: participant_id,
        p_answers: batch,
      });
      metrics.save.push(saveRes.ms);
      if (!saveRes.ok || !saveRes.body?.success) {
        metrics.errors.push(`Student ${stu.nis} save#${wave + 1} failed: ${JSON.stringify(saveRes.body)}`);
      }
    }

    // 3. Submit with random 1-3s jitter (anti thundering-herd)
    await new Promise((r) => setTimeout(r, 1000 + Math.random() * 2000));
    const submitRes = await callRpc('cbt_student_submit_exam', {
      p_session_token: session_token,
      p_participant_id: participant_id,
    });
    metrics.submit.push(submitRes.ms);
    if (!submitRes.ok || !submitRes.body?.success) {
      metrics.errors.push(`Student ${stu.nis} submit failed: ${JSON.stringify(submitRes.body)}`);
    }
  } catch (err) {
    metrics.errors.push(`Student ${stu.nis} exception: ${String(err)}`);
  }
}

const t0 = performance.now();
await Promise.all(students.map((s, i) => simulateStudent(s, i)));
const totalSec = ((performance.now() - t0) / 1000).toFixed(2);

console.log('\n=== CBT 100-STUDENT LOAD TEST SUMMARY ===');
console.log(`Total Students : ${students.length}`);
console.log(`Total Wall Time: ${totalSec}s`);
console.log(`Start  Latency : p50=${percentile(metrics.start, 50)}ms | p95=${percentile(metrics.start, 95)}ms | p99=${percentile(metrics.start, 99)}ms`);
console.log(`Save   Latency : p50=${percentile(metrics.save, 50)}ms | p95=${percentile(metrics.save, 95)}ms | p99=${percentile(metrics.save, 99)}ms`);
console.log(`Submit Latency : p50=${percentile(metrics.submit, 50)}ms | p95=${percentile(metrics.submit, 95)}ms | p99=${percentile(metrics.submit, 99)}ms`);
console.log(`Errors         : ${metrics.errors.length}`);

if (metrics.errors.length > 0) {
  console.error('\nSample errors:', metrics.errors.slice(0, 10));
  process.exit(1);
}
