// Supabase Edge Function: telegram-proxy
// Proxy aman untuk memanggil Telegram Bot API dari browser tanpa melanggar CSP.
// Mendukung dua aksi: 'send' (kirim pesan) dan 'getMe' (verifikasi token bot).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const TELEGRAM_BASE_URL = "https://api.telegram.org";
const TELEGRAM_TIMEOUT_MS = 10_000;
const MAX_MESSAGE_LENGTH = 4096;
const CHAT_ID_PATTERN = /^-?\d{1,20}$/;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function checkUserRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateLimitStore.get(key);
  if (!entry || now >= entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const envRaw = Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("TELEGRAM_ALLOWED_ORIGIN") ?? "";
  const envOrigins = envRaw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const normalizedOrigin = origin.replace(/\/+$/, "");
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin);
  const isVercelApp = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalizedOrigin);
  const isProductionDomain = /^https:\/\/([a-z0-9-]+\.)?guru-cerdas\.my\.id$/i.test(normalizedOrigin);
  const isAllowedEnv = envOrigins.length > 0 && envOrigins.includes(normalizedOrigin);

  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (normalizedOrigin && (isAllowedEnv || (envOrigins.length === 0 && (isLocalhost || isVercelApp || isProductionDomain)))) {
    headers["Access-Control-Allow-Origin"] = normalizedOrigin;
  }

  return headers;
}

function resolveBotToken(
  envToken: string,
  dbToken: unknown,
  configToken: unknown,
): string {
  if (envToken.trim()) return envToken.trim();
  if (typeof dbToken === "string" && dbToken.trim()) return dbToken.trim();
  if (typeof configToken === "string" && configToken.trim()) return configToken.trim();
  if (configToken && typeof configToken === "object") {
    const cfg = configToken as Record<string, unknown>;
    if (typeof cfg.token === "string" && cfg.token.trim()) return cfg.token.trim();
  }
  return "";
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // --- Auth: hanya admin aktif & disetujui yang boleh memanggil ---
  const authHeader = req.headers.get("authorization");
  let isAuthorized = false;
  let rateLimitKey = "anonymous";

  if (authHeader) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (serviceKey && constantTimeEqual(token, serviceKey)) {
      isAuthorized = true;
      rateLimitKey = "service_role";
    } else if (token.length > 20) {
      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      if (!userError && userData?.user) {
        const userId = userData.user.id;
        rateLimitKey = `user:${userId}`;
        const { data: roleRow, error: roleError } = await supabase
          .from("user_roles")
          .select("role, is_approved, deleted_at")
          .eq("user_id", userId)
          .maybeSingle();

        if (
          !roleError &&
          roleRow &&
          roleRow.role === "admin" &&
          roleRow.is_approved === true &&
          !roleRow.deleted_at
        ) {
          isAuthorized = true;
        }
      }
    }
  }

  if (!isAuthorized) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // --- Per-user in-memory rate limit ---
  if (rateLimitKey !== "service_role") {
    const rl = checkUserRateLimit(rateLimitKey);
    if (!rl.allowed) {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Retry-After": String(rl.retryAfterSec),
        },
      });
    }
  }

  // --- Parse request ---
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const action = String(body.action || "send");

  // --- Resolve Telegram bot token dari env → app_config ---
  const envToken = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
  const { data: dbToken } = await supabase.rpc("get_app_config", { p_key: "telegram_bot_token" });
  const { data: configValue } = await supabase.rpc("get_app_config", { p_key: "telegram_config" });
  let cfg: unknown = null;
  if (configValue) {
    try {
      cfg = typeof configValue === "string" ? JSON.parse(configValue) : configValue;
    } catch { /* ignore */ }
  }

  const botToken = resolveBotToken(envToken, dbToken, cfg);

  if (!botToken) {
    return new Response(
      JSON.stringify({ error: "TELEGRAM_BOT_TOKEN belum dikonfigurasi" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    if (action === "send") {
      const chatId = typeof body.chatId === "string" ? body.chatId.trim() : "";
      const message = typeof body.message === "string" ? body.message : "";

      if (!chatId || !CHAT_ID_PATTERN.test(chatId)) {
        return new Response(
          JSON.stringify({ error: "Format chatId tidak valid" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      if (!message || message.length > MAX_MESSAGE_LENGTH) {
        return new Response(
          JSON.stringify({ error: `message wajib diisi dan maksimal ${MAX_MESSAGE_LENGTH} karakter` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      let resp = await fetch(`${TELEGRAM_BASE_URL}/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "Markdown",
        }),
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      });

      let data = await resp.json().catch(() => ({ ok: false }));

      // Fallback: jika Telegram mengembalikan 400 karena error parsing Markdown entities,
      // kirim ulang sebagai teks biasa (tanpa parse_mode).
      const desc = typeof data?.description === "string" ? data.description.toLowerCase() : "";
      if (!resp.ok && resp.status === 400 && (desc.includes("parse") || desc.includes("entities"))) {
        resp = await fetch(`${TELEGRAM_BASE_URL}/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: message,
          }),
          signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
        });
        data = await resp.json().catch(() => ({ ok: false }));
      }

      const ok = data?.ok === true;
      return new Response(JSON.stringify({ ok, ...data }), {
        status: resp.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "getMe") {
      // Verifikasi token bot valid
      const resp = await fetch(`${TELEGRAM_BASE_URL}/bot${botToken}/getMe`, {
        signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      });
      const data = await resp.json();
      return new Response(JSON.stringify(data), {
        status: resp.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({ error: `Aksi '${action}' tidak dikenali. Gunakan 'send' atau 'getMe'.` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("telegram-proxy error:", err);
    return new Response(
      JSON.stringify({ error: "Failed to reach Telegram" }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
