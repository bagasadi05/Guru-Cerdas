import type { IncomingMessage } from 'http';

export interface AuthResult {
  authorized: boolean;
  userId?: string;
  statusCode?: number;
  error?: string;
}

const AUTH_TIMEOUT_MS = 5_000;

/**
 * Verifies Supabase Auth JWT token from Authorization header (Bearer <token>)
 * and checks that the user has an approved, non-deleted row in user_roles.
 * In local development (NODE_ENV or VERCEL_ENV = development) a missing token
 * is allowed only when the caller opts in with `allowDevWithoutAuth: true`.
 */
export async function authenticateRequest(
  req: IncomingMessage,
  options: { allowDevWithoutAuth?: boolean } = {}
): Promise<AuthResult> {
  // Always permit OPTIONS preflights without credentials
  if (req.method === 'OPTIONS') {
    return { authorized: true };
  }

  const authHeader = req.headers.authorization;
  const token = (authHeader && authHeader.startsWith('Bearer '))
    ? authHeader.slice(7).trim()
    : null;

  // Only the runtime environment decides this. Host and X-Forwarded-Host come
  // from the client, so trusting "localhost" in them let anyone skip login.
  const isDev = process.env.NODE_ENV === 'development' ||
    process.env.VERCEL_ENV === 'development';
  const allowDevWithoutAuth = options.allowDevWithoutAuth === true;

  if (!token) {
    if (isDev && allowDevWithoutAuth) {
      return { authorized: true, userId: 'dev-bypass-local' };
    }
    return { authorized: false, statusCode: 401, error: 'Unauthorized: Missing Authorization header' };
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    // If backend env vars are missing during local development, allow graceful bypass
    if (isDev && allowDevWithoutAuth) {
      return { authorized: true, userId: 'dev-bypass-no-env' };
    }
    return {
      authorized: false,
      statusCode: 500,
      error: 'Internal Server Error: Supabase credentials not configured',
    };
  }

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });

    if (!res.ok) {
      return { authorized: false, statusCode: 401, error: 'Unauthorized: Invalid or expired session token' };
    }

    const user = (await res.json()) as { id?: string };
    if (!user.id) {
      return { authorized: false, statusCode: 401, error: 'Unauthorized: Missing user identity' };
    }

    const roleParams = new URLSearchParams({
      select: 'role,is_approved',
      user_id: `eq.${user.id}`,
      is_approved: 'eq.true',
      deleted_at: 'is.null',
      limit: '1',
    });

    const roleRes = await fetch(`${supabaseUrl}/rest/v1/user_roles?${roleParams.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });

    if (!roleRes.ok) {
      return {
        authorized: false,
        statusCode: 403,
        error: 'Forbidden: Account approval status could not be verified',
      };
    }

    const roles = (await roleRes.json()) as Array<{ role?: string; is_approved?: boolean }>;
    if (!Array.isArray(roles) || roles.length === 0 || roles[0]?.is_approved !== true) {
      return {
        authorized: false,
        statusCode: 403,
        error: 'Forbidden: Account pending admin approval',
      };
    }

    return { authorized: true, userId: user.id };
  } catch (err: unknown) {
    console.error('Authentication service error:', err);
    return {
      authorized: false,
      statusCode: 503,
      error: 'Authentication service unavailable',
    };
  }
}

/**
 * Verifies that the request carries a valid Supabase Auth JWT belonging to an approved admin user.
 * Never skips authentication in development so admin-only endpoints stay consistent with Edge Functions.
 */
export async function authenticateAdminRequest(req: IncomingMessage): Promise<AuthResult> {
  const auth = await authenticateRequest(req, { allowDevWithoutAuth: false });
  if (!auth.authorized) {
    return { ...auth, statusCode: auth.statusCode ?? 401 };
  }

  if (!auth.userId) {
    return { authorized: false, statusCode: 401, error: 'Unauthorized: Missing user identity' };
  }

  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey || !token) {
    return { authorized: false, statusCode: 500, error: 'Internal Server Error: Supabase credentials not configured' };
  }

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/is_admin_user`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user_id: auth.userId }),
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });

    if (!res.ok) {
      return { authorized: false, statusCode: 403, error: 'Forbidden: Admin access required' };
    }

    const isAdmin = await res.json();
    if (isAdmin !== true) {
      return { authorized: false, statusCode: 403, error: 'Forbidden: Admin access required' };
    }

    return { authorized: true, userId: auth.userId };
  } catch (err: unknown) {
    console.error('Authorization service error:', err);
    return {
      authorized: false,
      statusCode: 503,
      error: 'Authorization service unavailable',
    };
  }
}
