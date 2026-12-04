// Vercel AI SDK provider for the ZAI gateway (OpenAI-compatible).
//
// Every LLM call in the app flows through this provider, which is created via
// `@ai-sdk/openai-compatible` and mounted on a custom fetch wrapper. The
// wrapper preserves the exact request semantics the raw-fetch client had:
//
//   - config is re-read on EVERY request from the same search order
//     (./.z-ai-config, ~/.z-ai-config, /etc/.z-ai-config) — the platform
//     rotates the token between turns, so caching it would 401;
//   - SDK-parity headers (Authorization, X-Token, X-Chat-Id, X-User-Id,
//     X-Z-AI-From) are injected per request;
//   - `thinking: {type: 'disabled'}` is forced into the body;
//   - the gateway's two 429 flavours are classified here: a daily budget of
//     zero is a hard stop (QuotaExhaustedError, never retried), anything
//     else is transient and left to the caller's retry policy;
//   - the 'env' origin now points at a self-hosted LiteLLM proxy
//     (OpenAI-compatible) deployed in front of TokenHarbor. On a free
//     hosting tier it spins down between requests, so while it cold-boots
//     the edge answers 502/503/504 or refuses/resets connections — one
//     delayed boot retry per request absorbs the wake-up.
//
// The wrapper calls the global `fetch` so tests can stub `globalThis.fetch`.

import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

export interface ZaiConfig {
  baseUrl: string;
  apiKey: string;
  chatId?: string;
  userId?: string;
  token?: string;
  /** 'env' = explicit deployment config (any OpenAI-compatible gateway);
   *  'file' = the sandbox's rotating .z-ai-config. Controls which
   *  gateway-specific request shaping applies. */
  origin?: 'env' | 'file';
}

/** Model id sent to the gateway (it accepts and routes by name). */
export const ZAI_MODEL = process.env.AI_MODEL || process.env.ZAI_MODEL || 'glm-4.6';

export class QuotaExhaustedError extends Error {
  constructor() {
    super(
      'The daily AI generation quota for this chat is used up (300-request limit reached). ' +
      'Generation resumes automatically when the quota resets — meanwhile editing, export and your library keep working.',
    );
    this.name = 'QuotaExhaustedError';
  }
}

/**
 * Read fresh on EVERY call: the platform rotates the token in /etc/.z-ai-config.
 * Candidates that carry a `token` are preferred over token-less ones: during a
 * rotation the file can briefly be rewritten without the token, and the
 * gateway then rejects the request ("missing X-Token header") — a config with
 * a token from another location is always the better pick.
 */
export async function loadZaiConfig(): Promise<ZaiConfig> {
  // Production deployments configure the gateway explicitly via env vars —
  // any OpenAI-compatible endpoint (TokenHarbor, OpenRouter, OpenAI, …).
  const envBaseUrl = process.env.AI_BASE_URL?.trim();
  const envApiKey = process.env.AI_API_KEY?.trim();
  if (envBaseUrl && envApiKey) {
    return { baseUrl: envBaseUrl.replace(/\/+$/, ''), apiKey: envApiKey, origin: 'env' };
  }
  const candidates = [
    path.join(process.cwd(), '.z-ai-config'),
    path.join(os.homedir(), '.z-ai-config'),
    '/etc/.z-ai-config',
  ];
  let tokenless: ZaiConfig | undefined;
  for (const p of candidates) {
    try {
      const cfg = JSON.parse(await fs.readFile(p, 'utf-8'));
      if (cfg.baseUrl && cfg.apiKey) {
        const conf = cfg as ZaiConfig;
        if (conf.token) return { ...conf, origin: 'file' };
        if (!tokenless) tokenless = { ...conf, origin: 'file' };
      }
    } catch {
      // missing, empty or invalid — try next location
    }
  }
  if (tokenless) return tokenless;
  throw new Error('AI service configuration is unavailable (.z-ai-config not found) — generation is disabled until the environment provides it. Editing, export and the library still work.');
}

const REQUEST_TIMEOUT_MS = 180_000;

/**
 * Custom fetch for the AI SDK: fresh config, SDK-parity headers, forced
 * non-thinking mode, 429 classification, free-tier cold-boot retry and a
 * hard 180s timeout.
 */
const zaiFetch: typeof globalThis.fetch = (input, init) => doZaiFetch(input, init, false);

/** Wait for the platform to finish rotating the gateway token. */
const AUTH_RETRY_DELAY_MS = 1_500;

/**
 * Wait out a free-tier gateway cold start: the self-hosted LiteLLM proxy runs
 * on a free hosting plan that spins it down between requests, and while the
 * container boots the edge 502/503/504s or the connection is refused/reset.
 */
const BOOT_RETRY_DELAY_MS = 4_000;

/** setTimeout-based sleep with an unref'd timer, like the request timeout. */
const unrefSleep = (ms: number) => new Promise<void>(resolve => {
  const t = setTimeout(resolve, ms);
  (t as { unref?: () => void }).unref?.();
});

async function doZaiFetch(input: RequestInfo | URL, init: RequestInit | undefined, isAuthRetry: boolean, isBootRetry = false): Promise<Response> {
  const cfg = await loadZaiConfig();
  const fileGateway = cfg.origin !== 'env';

  // Plain record (not a Headers instance): callers and test stubs index it
  // directly, and property access on a Headers instance returns undefined.
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${cfg.apiKey}`,
  };
  // Sandbox-gateway parity headers — third-party gateways don't know them.
  if (fileGateway) {
    headers['X-Z-AI-From'] = 'Z';
    if (cfg.chatId) headers['X-Chat-Id'] = cfg.chatId;
    if (cfg.userId) headers['X-User-Id'] = cfg.userId;
    if (cfg.token) headers['X-Token'] = cfg.token;
  }
  // preserve non-conflicting caller headers (user-agent etc.). Header names
  // are case-INSENSITIVE: our keys are 'Content-Type'/'Authorization' while
  // the SDK passes lowercase ones, so a plain `k in headers` check lets the
  // caller's 'authorization' slip in next to our 'Authorization' — Bun then
  // comma-joins them into "Bearer <key>, Bearer <key>" (and a doubled
  // content-type), which strict third-party gateways reject as an invalid
  // key. Compare lowercased so ours always wins exactly once.
  const ours = new Set(Object.keys(headers).map(k => k.toLowerCase()));
  if (init?.headers) {
    for (const [k, v] of new Headers(init.headers).entries()) {
      if (!ours.has(k.toLowerCase()) && v !== undefined) headers[k] = v;
    }
  }

  let body: string | undefined = init?.body ? String(init.body) : undefined;
  if (body !== undefined) {
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      if (fileGateway) parsed.thinking = { type: 'disabled' }; // sandbox gateway quirk
      parsed.stream = false; // deterministic request parity — never SSE
      body = JSON.stringify(parsed);
    } catch {
      // not JSON — pass through untouched
    }
  }

  // Hard request timeout via an unref'd timer: the abort fires on schedule,
  // but the pending timer never keeps the Node/Bun process alive on exit.
  const timeoutController = new AbortController();
  const timer = setTimeout(
    () => timeoutController.abort(new Error('AI service request timed out')),
    REQUEST_TIMEOUT_MS,
  );
  (timer as { unref?: () => void }).unref?.();
  const signals = [timeoutController.signal, ...(init?.signal ? [init.signal] : [])];
  const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0]!;

  let res: Response;
  try {
    res = await globalThis.fetch(input, { ...init, headers, body, signal });
  } catch (err) {
    // Free-tier gateway cold boot: while the LiteLLM container wakes up the
    // connection is refused or reset (ECONNREFUSED / ECONNRESET / "fetch
    // failed") before the service can answer. Wait once for the boot to land
    // and replay the request — the flag caps this at one retry. Aborts (our
    // 180s timeout or a caller cancellation) are NOT boot noise, so they fall
    // through to the rethrow and keep the existing error classification.
    if (!isBootRetry && !signal.aborted) {
      await unrefSleep(BOOT_RETRY_DELAY_MS);
      return doZaiFetch(input, init, isAuthRetry, true);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) {
    const daily = res.headers.get('x-ratelimit-remaining-daily');
    if (daily === '0') {
      // the gateway explicitly reports the daily budget as exhausted:
      // retrying is futile (it also burns user-level quota) — fail instantly
      throw new QuotaExhaustedError();
    }
    // QPS / 10-min window / header-less throttle — transient
    throw new Error('AI service is rate limited (transient) — retrying');
  }

  // Free-tier gateway cold boot, HTTP flavour: Render's edge answers
  // 502/503/504 while the spun-down LiteLLM container wakes. Wait out the
  // boot once and replay — at most one boot retry per request.
  if ((res.status === 502 || res.status === 503 || res.status === 504) && !isBootRetry) {
    await unrefSleep(BOOT_RETRY_DELAY_MS);
    return doZaiFetch(input, init, isAuthRetry, true);
  }

  // 401 during a token rotation window: the platform rewrites .z-ai-config and
  // the gateway flips to the new token with a brief gap. Wait once for the
  // rotation to land, re-read the config and replay the request with fresh
  // credentials. The retry flag guarantees this happens at most once; the
  // boot flag is threaded through so that replay keeps its boot-retry budget.
  if (res.status === 401 && !isAuthRetry) {
    await new Promise(r => setTimeout(r, AUTH_RETRY_DELAY_MS));
    return doZaiFetch(input, init, true, isBootRetry);
  }

  return res;
};

// Agent/model caches keyed by gateway baseUrl: the config file can point at a
// stubbed gateway in tests (process.chdir swaps the resolved config), and the
// token rotation never invalidates the cache because zaiFetch reads it fresh.
const providerCache = new Map<string, ReturnType<typeof createOpenAICompatible>>();

export function zaiProvider(baseUrl: string, apiKey: string) {
  let provider = providerCache.get(baseUrl);
  if (!provider) {
    provider = createOpenAICompatible({
      name: 'zai-gateway',
      baseURL: baseUrl,
      apiKey,
      fetch: zaiFetch,
    });
    providerCache.set(baseUrl, provider);
  }
  return provider;
}

/** Resolve the current gateway config and return the AI SDK model for it. */
export async function zaiModel() {
  const cfg = await loadZaiConfig();
  return zaiProvider(cfg.baseUrl, cfg.apiKey)(ZAI_MODEL);
}

/**
 * Walk an error (and its AI SDK wrapper chain) looking for a specific error
 * class or marker text — the SDK wraps thrown fetch errors, so the original
 * cause has to be recovered by traversal.
 */
export function findInErrorChain<T extends Error>(err: unknown, predicate: (e: Error) => boolean): T | undefined {
  let current: unknown = err;
  const seen = new Set<unknown>();
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    if (predicate(current)) return current as T;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return undefined;
}

/**
 * The message of the DEEPEST error in the chain: the AI SDK wraps errors
 * thrown by custom fetch implementations, so classification (429 flavours,
 * timeouts, network failures) must look at the original cause, not the
 * wrapper's generic text.
 */
export function rootCauseMessage(err: unknown): string {
  let current: unknown = err;
  let message = '';
  const seen = new Set<unknown>();
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    if (current.message) message = current.message;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return message || (err instanceof Error ? err.message : String(err));
}
