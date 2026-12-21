import type { IncomingMessage, ServerResponse } from 'http';

export interface ExtendedRequest extends IncomingMessage {
  query: Record<string, string | string[]>;
  cookies: Record<string, string>;
  body?: Record<string, unknown>;
}

export interface ExtendedResponse extends ServerResponse {
  status(statusCode: number): ExtendedResponse;
  json(jsonBody: unknown): void;
  send(body: string | Buffer): void;
}

export interface RateLimitConfig {
  prefix: string;
  windowMs: number;
  max: number;
  burst: number;
  failClosedOnRedisError?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

type RateLimitEntry = { count: number; resetAt: number; burstUsed: number };

const PRODUCTION_ORIGIN_PATTERNS = [
  'https://guru-cerdas.my.id',
  'https://*.guru-cerdas.my.id',
];

const DEV_ORIGIN_PATTERNS = [
  'http://localhost:*',
  'http://127.0.0.1:*',
];

const REDIS_TIMEOUT_MS = 1_500;

/**
 * Beyond this size the in-memory store is pruned of expired entries (and oldest
 * entries if still full) before a new one is written, so a flood of unique IPs
 * cannot grow it without bound.
 */
const MAX_RATE_LIMIT_ENTRIES = 5_000;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

function extractExplicitOrigin(req: ExtendedRequest): string | undefined {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) return origin;
  const referer = req.headers.referer;
  if (typeof referer === 'string') {
    try {
      return new URL(referer).origin;
    } catch {
      /* ignore malformed Referer header */
    }
  }
  return undefined;
}

function buildWildcardRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[-/\\^$+?.()|[\]{}]/g, '\\$&');
  const regexBody = escaped
    .replace(/:\*$/, ':\\d+')
    .replace(/\*/g, '[a-z0-9-]+');
  return new RegExp(`^${regexBody}$`, 'i');
}

function matchesAllowlist(origin: string, allowedOriginEnv: string | undefined): boolean {
  const configuredPatterns = allowedOriginEnv
    ? allowedOriginEnv.split(',').map((item) => item.trim()).filter(Boolean)
    : [];
  const defaultPatterns = isProductionEnv()
    ? PRODUCTION_ORIGIN_PATTERNS
    : [...PRODUCTION_ORIGIN_PATTERNS, ...DEV_ORIGIN_PATTERNS];
  const allPatterns = [...configuredPatterns, ...defaultPatterns];

  return allPatterns.some((pattern) => {
    if (pattern === origin) return true;
    if (pattern.includes('*')) {
      return buildWildcardRegex(pattern).test(origin);
    }
    try {
      const patternUrl = new URL(pattern);
      const originUrl = new URL(origin);
      if (patternUrl.protocol === originUrl.protocol && patternUrl.port === originUrl.port) {
        const pHost = patternUrl.hostname.toLowerCase();
        const oHost = originUrl.hostname.toLowerCase();
        return oHost === pHost || oHost.endsWith('.' + pHost);
      }
    } catch {
      /* ignore malformed URL or pattern */
    }
    return false;
  });
}

/**
 * Verifies that the request comes from an allowed browser origin or same-host allowlist.
 * When both Origin and Referer are omitted, falls back to host allowlist matching
 * instead of auto-trusting an arbitrary Host header.
 */
export function isOriginAllowed(req: ExtendedRequest, allowedOriginEnv: string | undefined): boolean {
  const explicitOrigin = extractExplicitOrigin(req);
  if (explicitOrigin) {
    return matchesAllowlist(explicitOrigin, allowedOriginEnv);
  }

  const reqHost = ((req.headers['x-forwarded-host'] || req.headers.host) as string | undefined)?.toLowerCase();
  if (!reqHost) return false;
  const proto = ((req.headers['x-forwarded-proto'] || 'https') as string).toLowerCase();
  return matchesAllowlist(`${proto}://${reqHost}`, allowedOriginEnv);
}

function firstForwardedIp(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string') return undefined;
  const ip = header.split(',')[0]?.trim();
  return ip || undefined;
}

export function getClientKey(req: ExtendedRequest): string {
  const vercelForwardedFor = firstForwardedIp(req.headers['x-vercel-forwarded-for']);
  const socketIp = req.socket?.remoteAddress?.trim() || undefined;
  const xRealIp = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() || undefined : undefined;
  const xForwardedFor = firstForwardedIp(req.headers['x-forwarded-for']);
  const remoteAddress = vercelForwardedFor ?? socketIp ?? xRealIp ?? xForwardedFor;
  // Deliberately IP-only: a User-Agent in the key lets one caller mint unlimited
  // buckets by rotating the header.
  return remoteAddress || 'unknown';
}

export function createRateLimiter(config: RateLimitConfig) {
  const store = new Map<string, RateLimitEntry>();

  function pruneExpired(now: number): void {
    for (const [key, entry] of store) {
      if (entry.resetAt <= now) store.delete(key);
    }
  }

  function evictIfFull(now: number): void {
    if (store.size < MAX_RATE_LIMIT_ENTRIES) return;
    pruneExpired(now);
    while (store.size >= MAX_RATE_LIMIT_ENTRIES) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
  }

  function allowInMemory(key: string): RateLimitResult {
    const now = Date.now();
    const existing = store.get(key);
    if (!existing || existing.resetAt <= now) {
      if (!existing) evictIfFull(now);
      store.set(key, { count: 1, resetAt: now + config.windowMs, burstUsed: 0 });
      return { allowed: true, retryAfterMs: 0 };
    }
    if (existing.count < config.max) {
      existing.count += 1;
      return { allowed: true, retryAfterMs: 0 };
    }
    if (existing.burstUsed < config.burst) {
      existing.burstUsed += 1;
      return { allowed: true, retryAfterMs: 0 };
    }
    return { allowed: false, retryAfterMs: Math.max(0, existing.resetAt - now) };
  }

  async function allowRedis(key: string, redisUrl: string, redisToken: string): Promise<RateLimitResult> {
    try {
      const baseUrl = redisUrl.replace(/\/+$/, '');
      const windowSeconds = Math.ceil(config.windowMs / 1000);
      const limit = config.max + config.burst;
      const response = await fetch(`${baseUrl}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${redisToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', key], ['TTL', key]]),
        signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`Upstash Redis HTTP error: ${response.status}`);
      }
      const results = await response.json();
      const count = Number(results[0]?.result);
      const ttl = Number(results[1]?.result);
      if (ttl === -1) {
        await fetch(baseUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${redisToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(['EXPIRE', key, windowSeconds]),
          signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
        });
      }
      if (count > limit) {
        const retryAfterMs = ttl > 0 ? ttl * 1000 : config.windowMs;
        return { allowed: false, retryAfterMs };
      }
      return { allowed: true, retryAfterMs: 0 };
    } catch (err) {
      const failClosed = config.failClosedOnRedisError === true;
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'rate_limiter_redis_fallback',
          prefix: config.prefix,
          failClosed,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      if (failClosed) {
        return { allowed: false, retryAfterMs: Math.min(config.windowMs, 10_000) };
      }
      return allowInMemory(key);
    }
  }

  /**
   * Authenticated callers are limited per user id; anonymous ones per IP. Keying
   * on the identity the JWT proves means a new IP cannot reset the budget.
   */
  return async function checkRateLimit(req: ExtendedRequest, subjectId?: string): Promise<RateLimitResult> {
    const subject = subjectId?.trim();
    const clientKey = subject
      ? `${config.prefix}:u:${subject}`
      : `${config.prefix}:ip:${getClientKey(req)}`;
    const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (redisUrl && redisToken) {
      return allowRedis(clientKey, redisUrl, redisToken);
    }
    return allowInMemory(clientKey);
  };
}
