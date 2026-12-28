/* Shared availability is separate from study quality. A recovery may
   bypass initial probation, never a cooldown or an unreadable health book. */
import { isModelId, PROBATION_MODELS, type ChatAttempt, type ModelHealth } from "./nvidia";

export const REST_BASE_MS = 15 * 60_000;
export const REST_MAX_MS = 6 * 3600_000;
/** A timeout counts against a model only when the attempt had at least this
    long: a call cut short by the end of a pass says nothing about the model. */
export const SLOW_TIMEOUT_MS = 15_000;

export interface HealthRow {
  /** Epoch ms of the last answer, or null. */
  okAt: number | null;
  /** Epoch ms of the last counted failure, or null. */
  failAt: number | null;
  /** Counted failures since the last answer. */
  fails: number;
  /** The last counted failure's code. */
  code: string | null;
}

/** What one attempt says about the model itself, or null when it says nothing
    (skipped, cut off by the deadline, our key or our request refused). An
    empty answer is still an answer: the model is up. */
export function healthSignal(attempt: Pick<ChatAttempt, "outcome" | "ms">): "ok" | "fail" | null {
  switch (attempt.outcome) {
    case "ok":
    case "empty":
      return "ok";
    case "not-found":
    case "busy":
    case "network":
    case "rate-limited":
    case "bad-response":
      return "fail";
    case "timeout":
      return attempt.ms >= SLOW_TIMEOUT_MS ? "fail" : null;
    default:
      return null;
  }
}

/** How long a model rests after `fails` failures in a row. */
export function restMs(fails: number): number {
  if (fails <= 0) return 0;
  return Math.min(REST_MAX_MS, REST_BASE_MS * 2 ** Math.min(fails - 1, 20));
}

// Persist an upper bound through the existing restricted code field. A
// second instance must never resume earlier than the provider requested.
function failureCode(attempt: ChatAttempt, now: number) {
  if (attempt.outcome !== "rate-limited") return attempt.outcome;
  const wait = (attempt.retryUntil ?? now) - now;
  if (wait <= REST_MAX_MS) return "rate-limited";
  if (wait <= 24 * 3600_000) return "rate-limited-day";
  if (wait <= 168 * 3600_000) return "rate-limited-week";
  return "rate-limited-hold";
}

export function restUntil(row: HealthRow | undefined): number | null {
  if (!row || row.fails <= 0 || row.failAt === null) return null;
  if (row.code === "rate-limited-hold") return null;
  const ms = row.code === "not-found" ? [6, 24, 72, 168][Math.min(row.fails, 4) - 1] * 3600_000
    : row.code === "rate-limited-week" ? 168 * 3600_000
    : row.code === "rate-limited-day" ? 24 * 3600_000
    : row.code === "rate-limited" ? REST_MAX_MS : restMs(row.fails);
  return row.failAt + ms;
}

export function isUsable(model: string, row: HealthRow | undefined, now: number): boolean {
  if (PROBATION_MODELS.has(model) && (!row || row.okAt === null)) return false;
  if (!row || row.fails <= 0) return true;
  return now >= (restUntil(row) ?? Infinity);
}

function providerDeadline(row: HealthRow | undefined) {
  return row && row.fails > 0 && row.code?.startsWith("rate-limited") ? restUntil(row) ?? Infinity : -Infinity;
}

// An in-flight answer or a shorter limit cannot lift a credential-wide hold.
// Apply this both before saving and when asynchronous saves return out of order.
function preserveHold(current: HealthRow | undefined, incoming: HealthRow, at: number) {
  return current && providerDeadline(current) > Math.max(at, providerDeadline(incoming)) ? current : incoming;
}

/** The row after one more signal (what the database upsert computes too). */
export function nextRow(row: HealthRow | undefined, signal: "ok" | "fail", code: string, at: number): HealthRow {
  const r = row ?? { okAt: null, failAt: null, fails: 0, code: null };
  const result = signal === "ok"
    ? { ...r, okAt: Math.max(r.okAt ?? at, at), fails: 0 }
    : { ...r, failAt: Math.max(r.failAt ?? at, at), fails: Math.min(r.fails + 1, 1000), code };
  return preserveHold(row, result, at);
}

export interface HealthStore {
  load(): Promise<Map<string, HealthRow>>;
  /** Records one signal; returns the stored row, or null if none came back. */
  save(model: string, signal: "ok" | "fail", code: string, at: number): Promise<HealthRow | null>;
}

/** One pass's (or one request's) view of the shared record. */
export class HealthBook implements ModelHealth {
  private constructor(private readonly rows: Map<string, HealthRow>, private store: HealthStore | null) {}

  /** An unreadable record disables attempts and saves for the pass. */
  static async open(store: HealthStore | null): Promise<HealthBook> {
    if (!store) return new HealthBook(new Map(), null);
    try {
      return new HealthBook(await store.load(), store);
    } catch {
      return new HealthBook(new Map(), null);
    }
  }

  usable(model: string, now: number): boolean {
    return this.store !== null && !this.throttled(now) && isUsable(model, this.rows.get(model), now);
  }

  private throttled(now: number) {
    return [...this.rows.values()].some(r => providerDeadline(r) > now);
  }

  recoveryDue(model: string, now: number): boolean {
    if (!this.store || this.throttled(now)) return false;
    const row = this.rows.get(model);
    return !row || row.fails === 0 || (restUntil(row) ?? Infinity) <= now;
  }

  /** The listed models that are resting now (for counts in a pass report). */
  resting(models: readonly string[], now: number): string[] {
    return models.filter((m) => !this.usable(m, now));
  }

  async record(attempt: ChatAttempt, now: number): Promise<void> {
    const signal = healthSignal(attempt);
    if (!signal || !isModelId(attempt.model)) return;
    const code = failureCode(attempt, now);
    this.rows.set(attempt.model, nextRow(this.rows.get(attempt.model), signal, code, now));
    if (!this.store) return;
    try {
      const saved = await this.store.save(attempt.model, signal, code, now);
      if (saved) this.rows.set(attempt.model, preserveHold(this.rows.get(attempt.model), saved, now));
      else this.store = null;
    } catch {
      // Preserve this answer but do not risk a second attempt on stale health.
      this.store = null;
    }
  }
}

/* ── Postgres (the restricted aegis_ai login, AI_DATABASE_URL) ── */

interface Db {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

const msOf = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

function rowOf(r: Record<string, unknown>): HealthRow | null {
  const fails = Number(r.fails);
  if (!Number.isInteger(fails) || fails < 0) return null;
  return { okAt: msOf(r.ok_ms), failAt: msOf(r.fail_ms), fails, code: typeof r.fail_code === "string" ? r.fail_code : null };
}

const COLUMNS = `extract(epoch FROM ok_at) * 1000 AS ok_ms, extract(epoch FROM fail_at) * 1000 AS fail_ms, fails, fail_code`;

// Both references below are fixed SQL identifiers. Check the locked row,
// never a prior read. A superseded update returns no row and ends this pass.
const holdDeadline = (ref: "h" | "excluded") => `
  CASE WHEN ${ref}.fails > 0 THEN
    CASE ${ref}.fail_code
      WHEN 'rate-limited' THEN ${ref}.fail_at + interval '6 hours'
      WHEN 'rate-limited-day' THEN ${ref}.fail_at + interval '24 hours'
      WHEN 'rate-limited-week' THEN ${ref}.fail_at + interval '168 hours'
      WHEN 'rate-limited-hold' THEN 'infinity'::timestamptz
    END
  END`;

export class PgHealthStore implements HealthStore {
  constructor(private readonly db: Db) {}

  async load(): Promise<Map<string, HealthRow>> {
    const { rows } = await this.db.query(`SELECT model, ${COLUMNS} FROM public.ai_model_health`);
    const out = new Map<string, HealthRow>();
    for (const r of rows) {
      const row = isModelId(r.model) ? rowOf(r) : null;
      if (row) out.set(r.model as string, row);
    }
    return out;
  }

  async save(model: string, signal: "ok" | "fail", code: string, at: number): Promise<HealthRow | null> {
    // One atomic upsert, so two instances recording at once both count.
    const { rows } = await this.db.query(
      `INSERT INTO public.ai_model_health AS h (model, ok_at, fail_at, fails, fail_code, updated_at)
       VALUES ($1, CASE WHEN $2::boolean THEN $3::timestamptz END, CASE WHEN $2::boolean THEN NULL ELSE $3::timestamptz END,
         CASE WHEN $2::boolean THEN 0 ELSE 1 END, CASE WHEN $2::boolean THEN NULL ELSE $4::text END, now())
       ON CONFLICT (model) DO UPDATE SET
         ok_at = CASE WHEN $2::boolean THEN greatest(h.ok_at, $3::timestamptz) ELSE h.ok_at END,
         fail_at = CASE WHEN $2::boolean THEN h.fail_at ELSE greatest(h.fail_at, $3::timestamptz) END,
         fails = CASE WHEN $2::boolean THEN 0 ELSE least(h.fails + 1, 1000) END,
         fail_code = CASE WHEN $2::boolean THEN h.fail_code ELSE $4::text END,
         updated_at = now()
       WHERE coalesce(${holdDeadline("h")}, '-infinity'::timestamptz)
         <= greatest($3::timestamptz, ${holdDeadline("excluded")})
       RETURNING ${COLUMNS}`,
      [model, signal === "ok", new Date(at).toISOString(), code]);
    return rows[0] ? rowOf(rows[0]) : null;
  }
}
