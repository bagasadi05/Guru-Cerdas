import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { S3Client, ListObjectsV2Command } from 'npm:@aws-sdk/client-s3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const ADMIN_ROLES = ['admin', 'kepala_sekolah', 'kepala_madrasah'];

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function safeEqual(a: string, b: string): boolean {
  if (!a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const client = new S3Client({
  region: 'auto',
  endpoint: Deno.env.get('R2_ENDPOINT'),
  credentials: {
    accessKeyId: Deno.env.get('R2_ACCESS_KEY_ID')!,
    secretAccessKey: Deno.env.get('R2_SECRET_ACCESS_KEY')!,
  },
});

const FOLDERS = ['student_avatars', 'teacher_avatars', 'violations', 'achievement_certificates', 'teaching_journals'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase environment variables not configured' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Authenticate before querying R2 or writing snapshots:
  // Allow X-Internal-Secret (constant-time), Authorization Bearer service role key (constant-time),
  // or a valid JWT belonging to an approved admin user.
  const internalSecret = req.headers.get('X-Internal-Secret') ?? '';
  const expectedInternalSecret =
    Deno.env.get('STORAGE_USAGE_SECRET') || Deno.env.get('SCHEDULED_BACKUP_SECRET') || '';

  let authorized = false;

  if (internalSecret && expectedInternalSecret && safeEqual(internalSecret, expectedInternalSecret)) {
    authorized = true;
  } else {
    const authHeader = req.headers.get('Authorization') ?? '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = bearerMatch ? bearerMatch[1].trim() : '';

    if (!token) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    if (safeEqual(token, serviceRoleKey)) {
      authorized = true;
    } else {
      const { data: { user }, error: userError } = await supabase.auth.getUser(token);
      if (userError || !user) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const { data: roleData, error: roleError } = await supabase
        .from('user_roles')
        .select('role, is_approved')
        .eq('user_id', user.id)
        .eq('is_approved', true)
        .is('deleted_at', null)
        .in('role', ADMIN_ROLES)
        .maybeSingle();

      if (roleError || !roleData) {
        return jsonResponse({ error: 'Forbidden: Admin access required' }, 403);
      }

      authorized = true;
    }
  }

  if (!authorized) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const results = [];
  for (const folder of FOLDERS) {
    const cmd = new ListObjectsV2Command({ Bucket: Deno.env.get('R2_BUCKET_NAME'), Prefix: `${folder}/` });
    const resp = await client.send(cmd);
    const contents = resp.Contents || [];
    results.push({
      folder,
      object_count: contents.length,
      total_size_bytes: contents.reduce((sum, obj) => sum + (obj.Size || 0), 0),
    });
  }

  for (const r of results) {
    await supabase.from('storage_usage_snapshots').insert({
      folder: r.folder,
      object_count: r.object_count,
      total_size_bytes: r.total_size_bytes,
    });
  }

  return jsonResponse({ ok: true, results });
});
