/**
 * Cloudflare Pages Function (`/api/ai-gate`):
 * Server-side security & quota gate for DeepSeek NPC chat, Body Lab image generation, and `NAGI-XXXX` redeem codes.
 * Zero client API keys accepted — all upstream credentials live strictly in Cloudflare `env.*` secrets.
 */

export interface AiGateKvNamespace {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface AiGateEnv {
  AI_GATE_KV?: AiGateKvNamespace;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_BYPASS?: string;
  SESSION_HMAC_SECRET?: string;
  DEEPSEEK_API_KEY?: string;
  ATLASCLOUD_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GLOBAL_HOURLY_CAP?: string;
  PER_IP_HOURLY_CAP?: string;
}

export interface PagesFunctionContext {
  request: Request;
  env: AiGateEnv;
}

const MIN_PLAYTIME_LOCK_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_GLOBAL_HOURLY_CAP = 600;
const DEFAULT_PER_IP_HOURLY_CAP = 24;
const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/v1/chat/completions';
const ATLAS_IMAGE_GEN_URL = 'https://api.atlascloud.ai/api/v1/model/generateImage';

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getClientIp(req: Request): string {
  const cfIp = req.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = req.headers.get('X-Forwarded-For');
  if (xff && xff.trim()) return xff.split(',')[0].trim();
  return '0.0.0.0';
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function signHmacSha256(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

async function verifySessionPlaytimeToken(
  token: string,
  secret: string
): Promise<{ valid: boolean; elapsedMs: number; reason?: string }> {
  if (!secret) {
    return { valid: false, elapsedMs: 0, reason: 'MISSING_SESSION_SECRET' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, elapsedMs: 0, reason: 'MALFORMED_SESSION_TOKEN' };
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = await signHmacSha256(secret, payloadB64);
  if (sigB64.length !== expectedSig.length) {
    return { valid: false, elapsedMs: 0, reason: 'INVALID_SESSION_SIG' };
  }
  let diff = 0;
  for (let i = 0; i < sigB64.length; i += 1) {
    diff |= sigB64.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  if (diff !== 0) {
    return { valid: false, elapsedMs: 0, reason: 'INVALID_SESSION_SIG' };
  }
  try {
    const rawJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const parsed = JSON.parse(rawJson) as { iat?: number };
    const iat = Number(parsed?.iat);
    if (!Number.isFinite(iat) || iat <= 0) {
      return { valid: false, elapsedMs: 0, reason: 'INVALID_SESSION_IAT' };
    }
    const elapsedMs = Date.now() - iat;
    if (elapsedMs < MIN_PLAYTIME_LOCK_MS) {
      return { valid: false, elapsedMs, reason: 'PLAYTIME_LOCK_ACTIVE' };
    }
    return { valid: true, elapsedMs };
  } catch {
    return { valid: false, elapsedMs: 0, reason: 'CORRUPTED_SESSION_PAYLOAD' };
  }
}

async function verifyTurnstileToken(
  token: string,
  secret: string | undefined,
  remoteIp: string,
  bypassFlag: string | undefined
): Promise<boolean> {
  if (bypassFlag === '1') return true;
  if (!secret || !token) return false;
  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  form.set('remoteip', remoteIp);

  const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (!resp.ok) return false;
  const data = (await resp.json().catch(() => null)) as { success?: boolean } | null;
  return Boolean(data?.success);
}

async function enforceDualPoolRateLimit(
  kv: AiGateKvNamespace | undefined,
  clientIp: string,
  env: AiGateEnv
): Promise<{ allowed: boolean; reason?: string; globalRemaining?: number; ipRemaining?: number }> {
  if (!kv) {
    return { allowed: false, reason: 'MISSING_KV_BINDING' };
  }
  const hourBucket = new Date().toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const globalCap = Math.max(1, Number(env.GLOBAL_HOURLY_CAP) || DEFAULT_GLOBAL_HOURLY_CAP);
  const ipCap = Math.max(1, Number(env.PER_IP_HOURLY_CAP) || DEFAULT_PER_IP_HOURLY_CAP);

  const globalKey = `rl:global:${hourBucket}`;
  const ipKey = `rl:ip:${clientIp}:${hourBucket}`;

  const [rawGlobal, rawIp] = await Promise.all([kv.get(globalKey, 'text'), kv.get(ipKey, 'text')]);
  const globalUsed = Number(rawGlobal) || 0;
  const ipUsed = Number(rawIp) || 0;

  if (globalUsed >= globalCap) {
    return { allowed: false, reason: 'GLOBAL_RATE_LIMIT_EXCEEDED', globalRemaining: 0, ipRemaining: Math.max(0, ipCap - ipUsed) };
  }
  if (ipUsed >= ipCap) {
    return { allowed: false, reason: 'IP_RATE_LIMIT_EXCEEDED', globalRemaining: Math.max(0, globalCap - globalUsed), ipRemaining: 0 };
  }

  await Promise.all([
    kv.put(globalKey, String(globalUsed + 1), { expirationTtl: 7200 }),
    kv.put(ipKey, String(ipUsed + 1), { expirationTtl: 7200 }),
  ]);

  return {
    allowed: true,
    globalRemaining: Math.max(0, globalCap - (globalUsed + 1)),
    ipRemaining: Math.max(0, ipCap - (ipUsed + 1)),
  };
}

interface RedeemRecord {
  remaining: number;
  tier?: string;
}

async function handleRedeemCode(
  kv: AiGateKvNamespace | undefined,
  rawCode: string
): Promise<Response> {
  const code = rawCode.trim().toUpperCase();
  if (!/^NAGI-[A-Z0-9]{4,12}$/.test(code)) {
    return jsonResponse({ ok: false, error: 'INVALID_CODE', message: '兌換碼格式無效' }, 400);
  }
  if (!kv) {
    return jsonResponse({ ok: false, error: 'MISSING_KV_BINDING' }, 503);
  }
  const kvKey = `redeem:${code}`;
  const stored = (await kv.get(kvKey, 'json')) as RedeemRecord | null;
  if (!stored || typeof stored.remaining !== 'number') {
    return jsonResponse({ ok: false, error: 'CODE_NOT_FOUND', message: '查無此兌換碼' }, 404);
  }
  if (stored.remaining <= 0) {
    return jsonResponse(
      { ok: false, error: 'QUOTA_EXHAUSTED', code, remaining: 0, message: '此兌換碼額度已用盡' },
      429
    );
  }
  const nextRemaining = stored.remaining - 1;
  await kv.put(
    kvKey,
    JSON.stringify({
      ...stored,
      remaining: nextRemaining,
      lastRedeemedAt: new Date().toISOString(),
    })
  );
  return jsonResponse({
    ok: true,
    code,
    remaining: nextRemaining,
    tier: stored.tier ?? 'standard',
    message: `兌換成功（剩餘 ${nextRemaining} 次）`,
  });
}

export async function onRequestGet(context: PagesFunctionContext): Promise<Response> {
  const { env } = context;
  if (!env.SESSION_HMAC_SECRET) {
    return jsonResponse({ ok: false, error: 'MISSING_SESSION_SECRET' }, 503);
  }
  const payloadBytes = new TextEncoder().encode(JSON.stringify({ iat: Date.now() }));
  const payloadB64 = toBase64Url(payloadBytes);
  const sigB64 = await signHmacSha256(env.SESSION_HMAC_SECRET, payloadB64);
  const sessionToken = `${payloadB64}.${sigB64}`;
  return jsonResponse({
    ok: true,
    sessionToken,
    minPlaytimeMs: MIN_PLAYTIME_LOCK_MS,
  });
}

export async function onRequestPost(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  // Strictly reject any client-supplied API keys
  if (
    request.headers.get('x-deepseek-key') ||
    request.headers.get('x-atlas-key') ||
    request.headers.get('x-gemini-key') ||
    'apiKey' in body
  ) {
    return jsonResponse({ ok: false, error: 'CLIENT_KEY_FORBIDDEN' }, 400);
  }

  const clientIp = getClientIp(request);
  const action = String(body.action || 'npc_chat');

  // 1. Turnstile verification
  const turnstileToken = String(body.turnstileToken || request.headers.get('cf-turnstile-response') || '');
  const turnstileOk = await verifyTurnstileToken(
    turnstileToken,
    env.TURNSTILE_SECRET_KEY,
    clientIp,
    env.TURNSTILE_BYPASS
  );
  if (!turnstileOk) {
    return jsonResponse({ ok: false, error: 'TURNSTILE_FAILED' }, 403);
  }

  // Independent NAGI-XXXX redeem code path (dual-pool IP check + KV quota decrement)
  if (action === 'redeem') {
    const rl = await enforceDualPoolRateLimit(env.AI_GATE_KV, clientIp, env);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: rl.reason }, 429);
    }
    return handleRedeemCode(env.AI_GATE_KV, String(body.code || ''));
  }

  // 2. Signed session >= 15m playtime lock (or valid redeem code bypasses playtime lock if verified)
  const sessionToken = String(body.sessionToken || request.headers.get('x-nagi-session') || '');
  const sessionCheck = await verifySessionPlaytimeToken(
    sessionToken,
    env.SESSION_HMAC_SECRET || ''
  );
  if (!sessionCheck.valid) {
    return jsonResponse(
      {
        ok: false,
        error: sessionCheck.reason || 'SESSION_LOCKED',
        requiredPlaytimeMs: MIN_PLAYTIME_LOCK_MS,
        elapsedMs: sessionCheck.elapsedMs,
      },
      403
    );
  }

  // 3. Dual-pool global + per-IP KV rate limiting
  const rateLimit = await enforceDualPoolRateLimit(env.AI_GATE_KV, clientIp, env);
  if (!rateLimit.allowed) {
    return jsonResponse({ ok: false, error: rateLimit.reason }, 429);
  }

  // 4. Proxy to DeepSeek or Image backend via env.* secrets
  if (action === 'npc_chat') {
    if (!env.DEEPSEEK_API_KEY) {
      return jsonResponse({ ok: false, error: 'UPSTREAM_NOT_CONFIGURED' }, 503);
    }
    const npcName = String(body.npcName || '常客').slice(0, 24);
    const relationshipLabel = String(body.relationshipLabel || body.roleLabel || '熟客').slice(0, 24);
    const moodHint = String(body.moodHint || '平穩放鬆').slice(0, 24);
    const playerDigest = Array.isArray(body.playerDigest)
      ? body.playerDigest.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
      : [];
    const turnIndex = Math.max(1, Number(body.turnIndex) || 1);
    const minTurns = 1;
    const maxTurnsCap = 20;
    const rawMaxTurns = Number(body.maxTurns) || 10;
    const maxTurns =
      minTurns >= maxTurnsCap
        ? minTurns
        : Math.max(minTurns, Math.min(maxTurnsCap, rawMaxTurns));
    const venueName = String(body.venueName || '凪 本店').slice(0, 32);
    const userMessage = String(body.userMessage || '').trim().slice(0, 240);
    if (!userMessage) {
      return jsonResponse({ ok: false, error: 'EMPTY_MESSAGE' }, 400);
    }

    const digestLine =
      playerDigest.length > 0
        ? `你對對方的近期印象：${playerDigest.join('；')}。`
        : '';
    const pacingLine =
      turnIndex >= maxTurns
        ? `這是第 ${turnIndex}/${maxTurns} 回最後一句，請自然道別收尾。`
        : `目前自由閒聊第 ${turnIndex}/${maxTurns} 回。`;
    const rawHistory = Array.isArray(body.history) ? body.history.slice(-8) : [];

    const messages = [
      {
        role: 'system',
        content: [
          `你是現代東京靜謐舒壓沙龍《凪》中的角色「${npcName}」（關係階段：${relationshipLabel}，心境：${moodHint}）。`,
          `場景：${venueName}；形式：手機私訊傳訊息。`,
          digestLine,
          pacingLine,
          '請用自然口語繁體中文回覆（1-2 句短句，不超過 48 字）。嚴禁引號、括號旁白、提及 AI 或系統字眼，保持清新 SFW。',
        ]
          .filter(Boolean)
          .join('\n'),
      },
      ...rawHistory
        .filter((m): m is { sender?: string; text?: string } => Boolean(m && typeof (m as { text?: unknown }).text === 'string'))
        .map((m) => ({
          role: m.sender === 'player' ? 'user' : 'assistant',
          content: String(m.text).slice(0, 160),
        })),
      { role: 'user', content: userMessage },
    ];

    const upstream = await fetch(DEEPSEEK_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages,
        max_tokens: 96,
        temperature: 0.82,
        stream: false,
      }),
    });
    if (!upstream.ok) {
      return jsonResponse({ ok: false, error: `UPSTREAM_HTTP_${upstream.status}` }, 502);
    }
    const data = (await upstream.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawReply = String(data?.choices?.[0]?.message?.content || '').trim();
    const cleanReply = rawReply.replace(/^["「『]+|["」』]+$/g, '').trim();
    return jsonResponse({
      ok: Boolean(cleanReply),
      reply: cleanReply || '剛剛有點走神，你再說一次？',
      viaLlm: true,
      globalRemaining: rateLimit.globalRemaining,
      ipRemaining: rateLimit.ipRemaining,
    });
  }

  if (action === 'image_gen') {
    if (!env.ATLASCLOUD_API_KEY) {
      return jsonResponse({ ok: false, error: 'IMAGE_UPSTREAM_NOT_CONFIGURED' }, 503);
    }
    const prompt = String(body.prompt || '').trim().slice(0, 600);
    const model = String(body.model || 'bytedance/seedream-v5.0-flash/text-to-image').slice(0, 96);
    if (!prompt) {
      return jsonResponse({ ok: false, error: 'EMPTY_PROMPT' }, 400);
    }
    const upstream = await fetch(ATLAS_IMAGE_GEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.ATLASCLOUD_API_KEY}`,
      },
      body: JSON.stringify({ model, prompt }),
    });
    const out = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return jsonResponse({ ok: false, error: `IMAGE_UPSTREAM_${upstream.status}` }, 502);
    }
    return jsonResponse({
      ok: true,
      data: out,
      globalRemaining: rateLimit.globalRemaining,
      ipRemaining: rateLimit.ipRemaining,
    });
  }

  return jsonResponse({ ok: false, error: 'UNSUPPORTED_ACTION' }, 400);
}
