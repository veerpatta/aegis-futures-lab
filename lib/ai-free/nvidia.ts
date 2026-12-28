/* Private trial evaluation only. Hosted apps never invoke the provider, even
   with a key or an old enable flag. Errors carry only fixed codes. */
import { hostedApp } from "@/lib/ai-cost/hosting";

export const NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
export const FREE_AI_SWITCH = "AEGIS_FREE_AI";
export const FREE_AI_MODELS_ENV = "AEGIS_FREE_AI_MODELS";
export const KIMI_K31_PRO = "moonshotai/kimi-k3.1-pro";
export const KIMI_K26 = "moonshotai/kimi-k2.6";
export const NEMOTRON_ULTRA = "nvidia/nemotron-3-ultra-550b-a55b";
export const GEMMA_4 = "google/gemma-4-31b-it";
export const DEEPSEEK_V41_FLASH = "deepseek-ai/deepseek-v4.1-flash";
export const DEFAULT_MODEL_CHAIN: readonly string[] = Object.freeze([KIMI_K31_PRO, KIMI_K26, DEEPSEEK_V41_FLASH, NEMOTRON_ULTRA, GEMMA_4]);
/** Models asked only after the shared health record shows they have answered
    once (their failure is slow: ~30 s on 2026-11-06). Without a health record
    they are never asked, except by an explicit health check. */
export const PROBATION_MODELS: ReadonlySet<string> = new Set([DEEPSEEK_V41_FLASH]);

/** Names an owner is likely to have used for the key on Vercel, in order. */
export const KEY_NAMES: readonly string[] = Object.freeze([
  "NVIDIA_API_KEY", "NVIDIA_NIM_API_KEY", "NIM_API_KEY", "NGC_API_KEY", "KIMI_API_KEY", "NVAPI_KEY", "NVIDIA_KEY",
]);
/** NVIDIA API catalog keys start with this prefix. */
const NVIDIA_KEY_PREFIX = "nvapi-";
/** A model that answered "not found"/"gone" is not asked again for this long. */
export const NOT_FOUND_BACKOFF_MS = 6 * 3600_000;
export const DEFAULT_TIMEOUT_MS = 40_000;
export const DEFAULT_MAX_TOKENS = 1500;

type Env = Record<string, string | undefined>;

export function freeAiEnabled(env: Env = process.env): boolean {
  return !hostedApp(env) && env.AEGIS_PRIVATE_EVALUATION === "true"
    && (env[FREE_AI_SWITCH] ?? "").trim().toLowerCase() !== "off";
}

/** Only the signed-in owner's aggregate can show whether a key is stored. */
export const trialConfigured = (env: Env = process.env) => storedKey(env) !== null;

export function findFreeAiKey(env: Env = process.env): { key: string; name: string } | null {
  return freeAiEnabled(env) ? storedKey(env) : null;
}

function storedKey(env: Env): { key: string; name: string } | null {
  for (const name of KEY_NAMES) {
    const value = env[name]?.trim();
    if (value) return { key: value, name };
  }
  // The owner saved the key on Vercel under a name we cannot list from here.
  // NVIDIA keys are recognisable by their prefix, so look for one.
  for (const name of Object.keys(env).sort()) {
    const value = env[name]?.trim();
    if (value && value.startsWith(NVIDIA_KEY_PREFIX) && value.length > NVIDIA_KEY_PREFIX.length + 8) return { key: value, name };
  }
  return null;
}

const MODEL_ID = /^[a-z0-9][a-z0-9._-]{0,63}\/[a-z0-9][a-z0-9._-]{0,95}$/i;
export const isModelId = (value: unknown): value is string => typeof value === "string" && MODEL_ID.test(value);

/** The model chain, optionally overridden by AEGIS_FREE_AI_MODELS (comma list). */
export function modelChain(env: Env = process.env): string[] {
  const raw = env[FREE_AI_MODELS_ENV];
  const listed = raw ? raw.split(",").map((s) => s.trim()).filter((s) => MODEL_ID.test(s)) : [];
  return listed.length ? [...new Set(listed)] : [...DEFAULT_MODEL_CHAIN];
}

export type FreeAiErrorCode =
  | "disabled" | "no-key" | "not-found" | "unauthorized" | "rate-limited" | "busy"
  | "timeout" | "network" | "bad-request" | "bad-response" | "empty" | "deadline" | "all-unavailable";

export class FreeAiError extends Error {
  readonly code: FreeAiErrorCode;
  readonly status: number | null;
  readonly model: string | null;
  constructor(code: FreeAiErrorCode, status: number | null = null, model: string | null = null) {
    const safeStatus = status !== null && Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
    super(`Free AI ${code}${safeStatus ? ` (${safeStatus})` : ""}`);
    this.code = code;
    this.status = safeStatus;
    this.model = model && MODEL_ID.test(model) ? model : null;
  }
}

// Per-instance cooldowns supplement the shared database health record.
let rateLimitedUntil = 0;
const unavailableUntil = new Map<string, number>();
const memKey = (scope: string, model: string) => `${scope}\u0001${model}`;
export function markUnavailable(model: string, now: number, ms: number = NOT_FOUND_BACKOFF_MS, scope = "chain"): void {
  unavailableUntil.set(memKey(scope, model), now + ms);
}
export function isUnavailable(model: string, now: number, scope = "chain"): boolean {
  const key = memKey(scope, model);
  const until = unavailableUntil.get(key);
  if (until === undefined) return false;
  if (until <= now) {
    unavailableUntil.delete(key);
    return false;
  }
  return true;
}
/** Tests only. */
export function resetAvailability(): void {
  rateLimitedUntil = 0;
  unavailableUntil.clear();
  lastAnsweredModel = null;
}

/* The model that answered most recently in this instance, so screens can name
   the model that would answer next rather than the first one in the chain
   (Kimi K3.1 Pro heads the chain but is not on the API yet). */
let lastAnsweredModel: string | null = null;
export function lastAnswered(): string | null {
  return lastAnsweredModel;
}

/** The model the chain would try first right now: the last one that answered,
    else the first not known to be unavailable (a model on probation counts
    only once it has answered here). */
export function likelyModel(env: Env = process.env, now: number = Date.now()): string | null {
  const chain = modelChain(env);
  if (lastAnsweredModel && chain.includes(lastAnsweredModel) && !isUnavailable(lastAnsweredModel, now)) return lastAnsweredModel;
  return chain.find((m) => !isUnavailable(m, now) && !PROBATION_MODELS.has(m)) ?? null;
}

/** Remove reasoning that some models put inside the answer text. */
export function stripThinking(text: string): string {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  // An unterminated block at the start means the model ran out of room while
  // still thinking: nothing after it is an answer.
  if (/^\s*<think>/i.test(out)) out = "";
  return out.trim();
}

function firstJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Parse the first JSON object in a model's answer: plain, fenced (```json),
    or wrapped in prose. Null when there is none. */
export function extractJson(text: string): unknown {
  const clean = stripThinking(text);
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(clean)?.[1];
  for (const candidate of [fenced, clean]) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate.trim());
    } catch {
      const obj = firstJsonObject(candidate);
      if (obj) {
        try {
          return JSON.parse(obj);
        } catch {
          /* try the next candidate */
        }
      }
    }
  }
  return null;
}

export interface ChatRequest {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  /** Longest single attempt (capped by `deadline`). */
  timeoutMs?: number;
  /** Absolute epoch ms: no attempt runs past it, and none starts with less
      than MIN_ATTEMPT_MS left, however many models remain in the chain. */
  deadline?: number;
  /** Ask this chain instead of the configured one. */
  models?: readonly string[];
  /** A registered study must receive only this model, confirmed in the answer. */
  registeredModel?: string;
  /** Which "not found" memory to use and for how long (default: the shared
      six-hour chain memory). */
  memory?: { scope: string; ms: number };
  /** A claimed recovery may clear probation only after the cooldown. */
  healthCheck?: boolean;
}
/** No attempt starts with less time than this before the deadline. */
export const MIN_ATTEMPT_MS = 5_000;
export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
}
export interface ChatAttempt {
  model: string;
  outcome: "ok" | "skipped" | FreeAiErrorCode;
  status: number | null;
  ms: number;
  retryUntil?: number;
}
export interface ChatResult {
  model: string;
  text: string;
  usage: ChatUsage | null;
  ms: number;
  attempts: ChatAttempt[];
}
/** The shared record of which models answer (lib/ai-free/health.ts). */
export interface ModelHealth {
  /** False while the model rests after failures in a row, and for a model on
      probation until it has answered once. */
  usable(model: string, now: number): boolean;
  recoveryDue?(model: string, now: number): boolean;
  /** Called after every attempt that reached the provider. Best effort. */
  record(attempt: ChatAttempt, now: number): void | Promise<void>;
}
export interface FreeAiDeps {
  fetch?: typeof fetch;
  env?: Env;
  now?: () => number;
  /** Missing or unreadable health blocks every evaluation attempt. */
  health?: ModelHealth;
}

/** May this model be asked now? Memories first, then the health record. */
function resting(model: string, now: number, scope: string, req: ChatRequest, health: ModelHealth | undefined): boolean {
  if (isUnavailable(model, now, scope) || now < rateLimitedUntil) return true;
  if (!health) return true;
  try {
    return (req.healthCheck ? health.recoveryDue?.(model, now) : health.usable(model, now)) !== true;
  } catch {
    return true;
  }
}

async function noteHealth(health: ModelHealth | undefined, attempt: ChatAttempt, now: number): Promise<void> {
  if (!health) return;
  try {
    await health.record(attempt, now);
  } catch {
    /* best effort: the health record never breaks or delays an answer's use */
  }
}

/** Kimi K3.x fixes its own sampling (temperature 1.0, top_p 0.95) and Moonshot
    asks callers to leave both out; other models take the caller's temperature. */
function samplingFor(model: string, temperature: number | undefined): Record<string, number> {
  if (model.startsWith("moonshotai/kimi-k3")) return {};
  return temperature === undefined ? {} : { temperature };
}

/** One request to one model. Throws FreeAiError with a fixed code. */
/** Most text a streamed answer may accumulate before it is cut off. */
const MAX_STREAM_CHARS = 200_000;

type Usage = { prompt_tokens?: unknown; completion_tokens?: unknown } | undefined;
const usageOf = (u: Usage): ChatUsage | null =>
  u && Number.isSafeInteger(u.prompt_tokens) && Number.isSafeInteger(u.completion_tokens) ? { inputTokens: u.prompt_tokens as number, outputTokens: u.completion_tokens as number } : null;

/** Read an OpenAI-style server-sent event stream: the answer is the sum of
    `delta.content`; `delta.reasoning_content` / `delta.reasoning` are ignored. */
async function readStream(body: ReadableStream<Uint8Array>, model: string, strict: boolean): Promise<{ text: string; usage: ChatUsage | null }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", text = "";
  let usage: ChatUsage | null = null;
  const take = (line: string): boolean => {
    if (!line.startsWith("data:")) return false;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return true;
    try {
      const event = JSON.parse(data) as { model?: unknown; choices?: { delta?: { content?: unknown } }[]; usage?: Usage };
      const piece = event.choices?.[0]?.delta?.content;
      if (strict && (event.model !== undefined || (typeof piece === "string" && piece.length > 0)) && event.model !== model)
        throw new FreeAiError("bad-response", null, model);
      if (typeof piece === "string") text += piece;
      usage = usageOf(event.usage) ?? usage;
    } catch (err) {
      if (err instanceof FreeAiError) throw err;
      if (strict && data) throw new FreeAiError("bad-response", null, model);
      /* a keep-alive or a malformed line carries no answer */
    }
    return false;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) if (take(line.trim())) { await reader.cancel().catch(() => {}); return { text, usage }; }
      if (text.length > MAX_STREAM_CHARS) { await reader.cancel().catch(() => {}); break; }
    }
    take(buffer.trim());
  } catch (err) {
    await reader.cancel().catch(() => {});
    if (err instanceof FreeAiError) throw err;
    const name = err instanceof Error ? err.name : "";
    throw new FreeAiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null, model);
  }
  return { text, usage };
}

async function callModel(model: string, key: string, req: ChatRequest, deps: FreeAiDeps = {}): Promise<{ text: string; usage: ChatUsage | null }> {
  if (hostedApp() || !freeAiEnabled(deps.env ?? process.env)) throw new FreeAiError("disabled");
  const transport = deps.fetch ?? fetch;
  let res: Response;
  try {
    // Streamed: NVIDIA's gateway answers 502 when a non-streamed answer takes
    // about 30 s (measured 2026-11-07), and a reasoning model often does.
    // Streaming keeps bytes flowing; the answer itself is unchanged.
    res = await transport(NVIDIA_CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
      signal: AbortSignal.timeout(req.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
        max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
        stream: true,
        stream_options: { include_usage: true },
        ...samplingFor(model, req.temperature),
      }),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    throw new FreeAiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null, model);
  }
  if (!res.ok) {
    // Drain without reading the text into any message.
    await res.body?.cancel().catch(() => {});
    const s = res.status;
    // 403 is model-specific on this catalog (a model the account may not use),
    // like "not found"; 401 means the key itself is refused.
    if (s === 404 || s === 410 || s === 403) throw new FreeAiError("not-found", s, model);
    if (s === 401) throw new FreeAiError("unauthorized", s, model);
    if (s === 429) {
      // A throttle applies to the evaluation credential. Never step through the chain.
      const now = (deps.now ?? Date.now)();
      const retry = res.headers.get("retry-after")?.trim() ?? "";
      const until = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry);
      rateLimitedUntil = Math.max(rateLimitedUntil, now + 900_000, Number.isFinite(until) ? until : 0);
      throw new FreeAiError("rate-limited", s, model);
    }
    if (s === 400 || s === 422) throw new FreeAiError("bad-request", s, model);
    throw new FreeAiError("busy", s, model);
  }
  const strict = req.registeredModel !== undefined || req.healthCheck === true;
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream") && res.body) {
    const streamed = await readStream(res.body, model, strict);
    const text = stripThinking(streamed.text);
    if (!text) throw new FreeAiError("empty", res.status, model);
    return { text, usage: streamed.usage };
  }
  // A plain JSON answer (some deployments ignore `stream`).
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new FreeAiError("bad-response", res.status, model);
  }
  if (strict && (body as { model?: unknown } | null)?.model !== model) throw new FreeAiError("bad-response", res.status, model);
  const choice = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0];
  const content = choice?.message?.content;
  const text = typeof content === "string" ? stripThinking(content) : "";
  if (!text) throw new FreeAiError("empty", res.status, model);
  return { text, usage: usageOf((body as { usage?: Usage }).usage) };
}

/** Ask the chain in order and return the first usable answer.
    - skip resting models, including recovery attempts during cooldowns;
    - missing, busy, timeout, empty or a rejected request: try the next;
    - unauthorized or rate-limited: stop the entire chain;
    - the deadline: stop starting attempts with under 5 s left.
    When every model asked gave an empty answer the error is "empty": a real,
    unusable answer, which callers record as final instead of re-asking. */
export async function chat(req: ChatRequest, deps: FreeAiDeps = {}): Promise<ChatResult> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  if (hostedApp() || !freeAiEnabled(env)) throw new FreeAiError("disabled");
  const found = findFreeAiKey(env);
  if (!found) throw new FreeAiError("no-key");
  const models = req.models?.length ? [...req.models] : modelChain(env);
  if (req.registeredModel !== undefined && (!isModelId(req.registeredModel) || models.length !== 1 || models[0] !== req.registeredModel))
    throw new FreeAiError("bad-request");
  const scope = req.memory?.scope ?? "chain";
  const memoryMs = req.memory?.ms ?? NOT_FOUND_BACKOFF_MS;
  const attempts: ChatAttempt[] = [];
  const started = now();
  let deadlineHit = false;
  for (const model of models) {
    const t0 = now();
    if (resting(model, t0, scope, req, deps.health)) {
      attempts.push({ model, outcome: "skipped", status: null, ms: 0 });
      continue;
    }
    const left = req.deadline === undefined ? Number.POSITIVE_INFINITY : req.deadline - t0;
    if (left < MIN_ATTEMPT_MS) {
      deadlineHit = true;
      attempts.push({ model, outcome: "deadline", status: null, ms: 0 });
      break;
    }
    try {
      const { text, usage } = await callModel(model, found.key, { ...req, timeoutMs: Math.min(req.timeoutMs ?? DEFAULT_TIMEOUT_MS, left) }, deps);
      const attempt: ChatAttempt = { model, outcome: "ok", status: 200, ms: now() - t0 };
      attempts.push(attempt);
      lastAnsweredModel = model;
      await noteHealth(deps.health, attempt, now());
      return { model, text, usage, ms: now() - started, attempts };
    } catch (err) {
      const e = err instanceof FreeAiError ? err : new FreeAiError("network", null, model);
      const attempt: ChatAttempt = { model, outcome: e.code, status: e.status, ms: now() - t0 };
      if (e.code === "rate-limited") attempt.retryUntil = rateLimitedUntil;
      attempts.push(attempt);
      if (e.code === "not-found") markUnavailable(model, now(), memoryMs, scope);
      await noteHealth(deps.health, attempt, now());
      if (e.code === "unauthorized" || e.code === "rate-limited") throw e;
    }
  }
  const asked = attempts.filter((a) => a.outcome !== "skipped" && a.outcome !== "deadline");
  const code: FreeAiErrorCode = asked.length && asked.every((a) => a.outcome === "empty") ? "empty" : deadlineHit && !asked.length ? "deadline" : "all-unavailable";
  const error = new FreeAiError(code);
  (error as FreeAiError & { attempts?: ChatAttempt[] }).attempts = attempts;
  throw error;
}
