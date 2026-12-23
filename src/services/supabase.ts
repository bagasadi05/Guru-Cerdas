/**
 * Supabase Client Configuration
 * 
 * This module initializes and exports the Supabase client for database operations
 * in the Portal Guru application.
 * 
 * @module services/supabase
 * @since 1.0.0
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types'; // This will be generated from your Supabase schema
import { networkResilience } from './networkResilience';
import { addToQueue } from './offlineQueue';
import { logger } from './logger';
import { isSyncBypassActive } from './syncBypass';

export const OFFLINE_QUEUED_HEADER = 'X-Offline-Queued';

export const isOfflineQueuedResponse = (response: unknown): boolean => {
  if (!response) return false;
  if (response instanceof Response) {
    return response.headers.get(OFFLINE_QUEUED_HEADER) === 'true';
  }
  if (Array.isArray(response)) {
    return (
      response.length > 0 &&
      response.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          (item as Record<string, unknown>).offline === true &&
          (item as Record<string, unknown>).queued === true
      )
    );
  }
  if (typeof response === 'object') {
    const rec = response as Record<string, unknown>;
    return rec.offline === true && rec.queued === true;
  }
  return false;
};

type OfflineQueueWindow = Window & {
  __last_supabase_offline_queued?: number;
};

export const wasLastResponseQueued = (): boolean => {
  if (typeof window === 'undefined') return false;
  const lastQueued = (window as OfflineQueueWindow).__last_supabase_offline_queued;
  if (!lastQueued) return false;
  return Date.now() - lastQueued < 2000;
};

const rawUrl = import.meta.env.VITE_SUPABASE_URL;
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  rawUrl &&
  rawAnonKey &&
  rawUrl !== 'https://your-project.supabase.co' &&
  !rawUrl.includes('placeholder')
);

// Fallback prevents module-level crash "supabaseUrl is required" when env vars are missing
const supabaseUrl = rawUrl || 'https://placeholder.supabase.co';
const supabaseAnonKey = rawAnonKey || 'placeholder-anon-key';

if (!isSupabaseConfigured && typeof window !== 'undefined') {
  logger.warn('Supabase environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) are not configured. Running in offline/fallback mode.');
}

// Network Resilience Fetch helpers
const getRequestPriority = (url: string): 'low' | 'normal' | 'high' | 'critical' => {
  if (url.includes('/auth/')) return 'critical';
  if (url.includes('/realtime')) return 'high';
  if (url.includes('/storage/')) return 'normal';
  if (url.includes('/analytics') || url.includes('/logs')) return 'low';
  return 'normal';
};

const getRetryCount = (url: string): number => {
  if (url.includes('/auth/')) return 5;
  if (url.includes('/realtime')) return 1;
  return 3;
};

const isMutationRequest = (method?: string): boolean => {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method?.toUpperCase() || '');
};

const queueOfflineRequest = async (url: string, init?: RequestInit): Promise<void> => {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split('/');
    const restIndex = pathParts.indexOf('rest');
    if (restIndex === -1) return;
    const tableIndex = restIndex + 2;
    const tableName = pathParts[tableIndex];
    
    // Explicitly reject RPC endpoints, non-sync tables (e.g. audit_logs), and empty table names
    const NON_OFFLINE_SYNC_TABLES = new Set(['rpc', 'audit_logs']);
    if (!tableName || NON_OFFLINE_SYNC_TABLES.has(tableName) || urlObj.pathname.includes('/rpc/')) {
      return;
    }

    let operation: 'upsert' | 'insert' | 'update' | 'delete' = 'insert';
    const method = init?.method?.toUpperCase() || 'POST';
    
    switch (method) {
      case 'POST':
        operation = urlObj.searchParams.has('on_conflict') ? 'upsert' : 'insert';
        break;
      case 'PATCH':
        operation = 'update';
        break;
      case 'DELETE':
        operation = 'delete';
        break;
    }

    let payload = {};
    if (init?.body) {
      try {
        payload = JSON.parse(init.body as string);
      } catch (e) {
        logger.warn('Failed to parse request body for offline queue', 'ResilientSupabase', e);
      }
    }

    const headersRecord: Record<string, string> = {};
    if (init?.headers) {
      const hdrs = init.headers;
      if (hdrs instanceof Headers) {
        hdrs.forEach((val, key) => {
          const lowerKey = key.toLowerCase();
          if (['prefer', 'content-type', 'content-profile', 'accept-profile'].includes(lowerKey)) {
            headersRecord[lowerKey] = val;
          }
        });
      } else if (Array.isArray(hdrs)) {
        hdrs.forEach(([key, val]) => {
          const lowerKey = key.toLowerCase();
          if (['prefer', 'content-type', 'content-profile', 'accept-profile'].includes(lowerKey)) {
            headersRecord[lowerKey] = val;
          }
        });
      } else {
        Object.entries(hdrs).forEach(([key, val]) => {
          const lowerKey = key.toLowerCase();
          if (['prefer', 'content-type', 'content-profile', 'accept-profile'].includes(lowerKey)) {
            headersRecord[lowerKey] = val;
          }
        });
      }
    }

    const sessionData = await supabase.auth.getSession().catch(() => null);
    const userId = sessionData?.data?.session?.user?.id || null;

    await addToQueue({
      table: tableName as keyof Database['public']['Tables'],
      operation,
      payload,
      onConflict: urlObj.searchParams.get('on_conflict') || undefined,
      userId,
      request: {
        url,
        method,
        body: init?.body ? String(init.body) : null,
        headers: headersRecord
      }
    }, { requirePersistence: tableName === 'attendance' });

    logger.info('Request queued for offline processing', 'ResilientSupabase', {
      table: tableName,
      operation,
      url
    });
  } catch (error) {
    logger.error('Failed to queue offline request', error as Error, { url });
  }
};

/**
 * Clears any stale/invalid Supabase auth tokens from storage.
 *
 * A "400 Bad Request" on the `token?grant_type=refresh_token` endpoint means the
 * stored refresh token is expired, revoked, or malformed. When that happens the
 * client can get stuck retrying with a token that will never succeed. This helper
 * removes the persisted auth entry so the app can fall back to a clean logged-out
 * state instead of looping on failed refreshes.
 *
 * @since 1.0.0
 */
export const clearStaleAuthTokens = (): void => {
  try {
    if (typeof window === 'undefined') return;
    
    // Clear localStorage
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith('portal-guru-auth') || key.startsWith('sb-'))
      .forEach((key) => window.localStorage.removeItem(key));

    // Clear sessionStorage
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith('portal-guru-auth') || key.startsWith('sb-'))
      .forEach((key) => window.sessionStorage.removeItem(key));

    // Clear cookies starting with sb- or portal-guru-auth
    document.cookie.split(';').forEach((cookie) => {
      const eqIdx = cookie.indexOf('=');
      const name = eqIdx > -1 ? cookie.substring(0, eqIdx).trim() : cookie.trim();
      if (name.startsWith('sb-') || name.startsWith('portal-guru-auth')) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${window.location.hostname};`;
        
        // Also try cleaning subdomain cookies
        const domainParts = window.location.hostname.split('.');
        if (domainParts.length > 2) {
          const rootDomain = '.' + domainParts.slice(-2).join('.');
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${rootDomain};`;
        }
      }
    });
  } catch (error) {
    logger.warn('Failed to clear stale auth tokens', 'Supabase', error);
  }
};

const resilientSupabaseFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input.toString();
  logger.debug(`[SupabaseFetch] Request starting: ${url} (${init?.method || 'GET'})`);
  const isAuth = url.includes('/auth/');
  const isRpc = url.includes('/rest/v1/rpc');
  const isMutation = isMutationRequest(init?.method);
  const isSystemBSync = isSyncBypassActive();
  
  try {
    const response = await networkResilience.fetch(url, {
      ...init,
      priority: getRequestPriority(url),
      retries: getRetryCount(url),
      queueWhenOffline: isMutation && !isAuth && !isRpc && !isSystemBSync
    });
    if (url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token') && response.status === 400) {
      clearStaleAuthTokens();
    }
    // Clear stale global offline-queued marker whenever a real network response arrives
    // so subsequent mutations/errors cannot be misclassified as offline-queued.
    if (typeof window !== 'undefined' && !isOfflineQueuedResponse(response)) {
      delete (window as OfflineQueueWindow).__last_supabase_offline_queued;
    }
    logger.debug(`[SupabaseFetch] Request succeeded: ${url} (${response.status})`);
    return response;
  } catch (error) {
    logger.debug(`[SupabaseFetch] Request failed: ${url}`, undefined, error);
    logger.error('Supabase request failed', error as Error, {
      url,
      method: init?.method || 'GET'
    });
    
    if (isSystemBSync) {
      throw error;
    }
    
    if (isMutation && !isAuth && !isRpc) {
      await queueOfflineRequest(url, init);
      
      if (typeof window !== 'undefined') {
        (window as OfflineQueueWindow).__last_supabase_offline_queued = Date.now();
      }

      const method = init?.method?.toUpperCase();
      
      let isSingleObjectRequested = false;
      if (init?.headers) {
        if (init.headers instanceof Headers) {
          isSingleObjectRequested = Boolean(init.headers.get('Accept')?.includes('application/vnd.pgrst.object+json'));
        } else if (Array.isArray(init.headers)) {
          isSingleObjectRequested = init.headers.some(([k, v]) => k.toLowerCase() === 'accept' && v.includes('application/vnd.pgrst.object+json'));
        } else if (typeof init.headers === 'object') {
          const headersObj = init.headers as Record<string, string>;
          const acceptKey = Object.keys(headersObj).find(k => k.toLowerCase() === 'accept');
          if (acceptKey && headersObj[acceptKey]?.includes('application/vnd.pgrst.object+json')) {
            isSingleObjectRequested = true;
          }
        }
      }

      let parsedBody: unknown = null;
      if (init?.body) {
        try {
          parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
        } catch {
          parsedBody = null;
        }
      }

      let mockBodyText: string;
      const contentType = isSingleObjectRequested
        ? 'application/vnd.pgrst.object+json'
        : 'application/json';

      if (isSingleObjectRequested) {
        let singleItem: Record<string, unknown> = { offline: true, queued: true };
        if (Array.isArray(parsedBody) && parsedBody.length > 0 && typeof parsedBody[0] === 'object' && parsedBody[0] !== null) {
          singleItem = { ...(parsedBody[0] as Record<string, unknown>), offline: true, queued: true };
        } else if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
          singleItem = { ...(parsedBody as Record<string, unknown>), offline: true, queued: true };
        }
        mockBodyText = JSON.stringify(singleItem);
      } else if (method === 'POST') {
        if (Array.isArray(parsedBody)) {
          mockBodyText = JSON.stringify(parsedBody.map(item => typeof item === 'object' && item !== null ? { ...(item as Record<string, unknown>), offline: true, queued: true } : item));
        } else if (parsedBody && typeof parsedBody === 'object') {
          mockBodyText = JSON.stringify([{ ...(parsedBody as Record<string, unknown>), offline: true, queued: true }]);
        } else {
          mockBodyText = '[]';
        }
      } else if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
        mockBodyText = JSON.stringify({ ...(parsedBody as Record<string, unknown>), offline: true, queued: true });
      } else if (Array.isArray(parsedBody)) {
        mockBodyText = JSON.stringify(parsedBody.map(item => typeof item === 'object' && item !== null ? { ...(item as Record<string, unknown>), offline: true, queued: true } : item));
      } else {
        mockBodyText = JSON.stringify({ offline: true, queued: true });
      }
      
      return new Response(mockBodyText, {
        status: 202,
        statusText: 'Accepted (Offline Queued)',
        headers: { 
          'Content-Type': contentType,
          [OFFLINE_QUEUED_HEADER]: 'true'
        }
      });
    }
    
    throw error;
  }
};

/**
 * Supabase client instance for database operations.
 * 
 * This client provides type-safe access to the Portal Guru database through
 * Supabase's PostgreSQL backend. All database operations should use this client
 * to ensure proper authentication and Row Level Security (RLS) enforcement.
 * 
 * The client is configured with the Database type for full TypeScript type safety,
 * ensuring compile-time validation of table names, column types, and query results.
 * 
 * @example
 * ```typescript
 * // Fetch all students for the current user
 * const { data, error } = await supabase
 *   .from('students')
 *   .select('*')
 *   .eq('user_id', userId);
 * 
 * if (error) {
 *   console.error('Failed to fetch students:', error);
 * } else {
 *   console.log('Students:', data);
 * }
 * ```
 * 
 * @see {@link https://supabase.com/docs/reference/javascript/introduction} Supabase JS Client Documentation
 * @since 1.0.0
 */
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Persist the session in localStorage and keep it fresh automatically.
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'portal-guru-auth',
  },
  global: {
    fetch: resilientSupabaseFetch
  }
});

// Centralized AI Client Configuration (Gemini)
// Production: the client calls the bundled serverless proxy (api/gemini.ts) —
// the real key stays server-side, so VITE_GEMINI_API_KEY is only a dev fallback.
const geminiProxyUrl = import.meta.env.VITE_GEMINI_PROXY_URL || '';
const geminiApiKey = import.meta.env.VITE_GEMINI_API_KEY || '';

/**
 * Flag indicating whether AI features are enabled.
 * 
 * This boolean is true when a valid AI API key is configured,
 * allowing the application to use AI-powered features such as:
 * - Student performance analysis
 * - Automated report generation
 * - Intelligent insights and recommendations
 * 
 * Components should check this flag before attempting to use AI features
 * to gracefully degrade functionality when AI is unavailable.
 * 
 * @example
 * ```typescript
 * if (isAiEnabled) {
 *   const analysis = await generateStudentAnalysis(studentId);
 * } else {
 *   console.log('AI features are disabled');
 * }
 * ```
 * 
 * @since 1.0.0
 */
// Explicit kill-switch: VITE_ENABLE_AI_FEATURES=false force-disables ALL AI features.
// When unset or any other value, AI availability is auto-derived from the proxy/dev key.
const aiFeatureFlag = String(import.meta.env.VITE_ENABLE_AI_FEATURES ?? '').toLowerCase();
const aiExplicitlyDisabled = aiFeatureFlag === 'false';
// Prod ships with the serverless proxy (default /api/gemini), so no client key is needed.
// Dev needs either a proxy env or a direct dev key.
export const isAiEnabled =
  !aiExplicitlyDisabled &&
  (!!geminiProxyUrl || !import.meta.env.DEV || !!geminiApiKey);

if (!isAiEnabled) {
    logger.warn("AI API Keys are not set. AI features will not work.", "Supabase");
}

/**
 * Note on Offline Sync:
 * A robust offline strategy with Supabase might involve:
 * 1. Using a state management library like React Query or Zustand with a persistence layer (e.g., persist middleware with localStorage or IndexedDB).
 * 2. When offline, mutations (adds, updates, deletes) are queued locally.
 * 3. A service worker or a listener for the 'online' event detects when the connection is restored.
 * 4. The queue of mutations is then processed and sent to Supabase.
 * 5. Data is fetched from Supabase upon re-connecting to ensure local state is fresh.
 * This setup is advanced and beyond the scope of this single file generation.
 */
