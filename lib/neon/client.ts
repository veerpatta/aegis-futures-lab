import { createClient, SupabaseAuthAdapter } from "@neondatabase/neon-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NEON_AUTH_URL, NEON_DATA_API_URL } from "./config";

// Neon implements the PostgREST and Supabase-auth methods this UI uses. Keep
// the established row inference until generated Neon types replace it.
type BrowserClient = SupabaseClient;
let client: BrowserClient | null = null;

/* One shared browser client. Public data is readable anonymously; journal
   writes require a Neon Auth session and owner-only database policies. */
export function getNeon(): BrowserClient {
  if (!client)
    client = createClient({
      auth: {
        adapter: SupabaseAuthAdapter(),
        url: NEON_AUTH_URL,
        allowAnonymous: true,
      },
      dataApi: { url: NEON_DATA_API_URL },
    }) as unknown as BrowserClient;
  return client;
}

/* Row shapes for the tables the dashboard reads. */
export interface SignalRow {
  id: number;
  tier: "A" | "B";
  symbol: string;
  dedupe_key: string;
  timeframe: string;
  direction: "long" | "short";
  entry_price: number;
  stop_price: number;
  target_price: number | null;
  rr: number | null;
  qty: number | null;
  score: number | null;
  status:
    | "pending"
    | "triggered"
    | "hit_target"
    | "hit_stop"
    /* Closed profitably without touching the bracket — a strategy-signal or
       session-flat exit that made money. Was mislabelled "expired" until the
       2.2 fix (lib/signals/status.ts). */
    | "closed_win"
    | "expired"
    | "cancelled";
  reason: string | null;
  signal_ts: string;
  exit_ts: string | null;
  exit_price: number | null;
  pnl_usd: number | null;
  risk_usd: number | null;
  regime: string | null;
  fill_confidence: "clean" | "marginal" | "doubtful" | null;
  vix_bucket: "low" | "high" | null;
  /* Breaker-paused streams: the row still simulates but is hidden from headline
     stats and alerts (shown only in the "paused streams" drawer). Defaults
     false; may be absent on old rows read before the column existed. */
  suppressed?: boolean;
  /* Item 2.4 — the run that produced this row read bars past the age limit.
     Excluded from every headline number, from alerts and from model training,
     on the same footing as `suppressed`; shown in its own drawer. */
  stale_data?: boolean;
  /* Ring 1b: the model's predicted win probability, and whether this row fell
     in its bottom decile. The veto only takes effect while the model is ACTIVE;
     in observe/demoted it is a ghost flag the digest grades. Surfaced on the
     signal cards (item 2.8). Optional — absent on rows written before Ring 1b. */
  win_prob?: number | null;
  model_veto?: boolean;
  /* A later deterministic mirror recompute no longer emitted this row after a
     vendor bar revision. Kept for audit; excluded by liveOnly(). */
  orphaned?: boolean;
}

/* bot_policy: append-only audit of automatic policy actions (breaker pauses/
   resumes, model graduation/demotion). Current state of a stream = its latest
   row by changed_at. */
/* engine_clock: the engine clock's attempts to start the engine (lib/clock/handler.ts).
   Public health data; never holds the GitHub key. */
export interface EngineClockRow {
  fired_at: string;
  route: "engine" | "learn" | "review" | "nightly-learn";
  outcome: "dispatched" | "not-configured" | "rejected" | "failed" | "stale-trigger";
  http_status: number | null;
  message: string | null;
}

export interface BotPolicyRow {
  id: number;
  changed_at: string;
  actor: "breaker" | "model" | "human";
  stream: string;
  action: "paused" | "resumed" | "veto_enabled" | "veto_disabled" | "observe";
  reason: string | null;
  metrics: Record<string, unknown> | null;
}

/* model_registry: one row per nightly training of the win-probability model.
   Latest row = current model + lifecycle status. */
export interface ModelRegistryRow {
  id: number;
  trained_at: string;
  model: string;
  train_n: number | null;
  oos_brier: number | null;
  baseline_brier: number | null;
  calibration: { bin: number; meanPredicted: number; actual: number; n: number }[] | null;
  status: "observe" | "active" | "demoted";
  deployed?: boolean;
  feature_version?: string | null;
  code_sha?: string | null;
  data_cutoff?: string | null;
  dataset_hash?: string | null;
  artifact_hash?: string | null;
}

/* learned_stats: one versioned row per stat_key per NY trading day, written
   by the nightly learn job (scripts/engine/learn.ts). payload is stat-shaped
   JSON — the /brain page narrows it per stat_key. */
export interface LearnedStatsRow {
  id: number;
  computed_at: string;
  stat_key: string;
  date_key: string;
  payload: unknown;
}

export interface LearningRunRow {
  id: number;
  started_at: string;
  finished_at: string | null;
  cadence: "daily" | "weekly" | "monthly";
  status: "running" | "ok" | "blocked" | "error";
  code_sha: string | null;
  data_cutoff: string | null;
  feature_version: string | null;
  dataset_hash: string | null;
  artifact_hash: string | null;
  metrics: Record<string, unknown>;
  gate_results: Record<string, unknown>;
  message: string | null;
}

export interface PromotionDecisionRow {
  id: number;
  created_at: string;
  candidate_key: string;
  learning_run_id: number | null;
  decision: "observing" | "canary" | "active" | "rejected" | "rolled_back" | "paused";
  reason_codes: string[];
  evidence: Record<string, unknown>;
  code_sha: string | null;
}

export interface ZoneRow {
  id: number;
  symbol: string;
  timeframe: string;
  zone_type: "demand" | "supply";
  price_high: number;
  price_low: number;
  status: "fresh" | "tested" | "broken";
  fresh: boolean | null;
  achieved: boolean | null;
  blocked80: boolean | null;
  source_candle_ts: string | null;
}

export interface EngineRunRow {
  id: number;
  ran_at: string;
  status: "ok" | "error" | "skipped";
  symbols: string[] | null;
  zones_upserted: number | null;
  signals_created: number | null;
  tier_a_signals: number | null;
  tier_b_signals: number | null;
  duration_ms: number | null;
  source: string | null;
  message: string | null;
}

export interface TradeRow {
  id: number;
  symbol: string;
  direction: "long" | "short" | null;
  qty: number | null;
  entry_ts: string | null;
  entry_price: number | null;
  exit_ts: string | null;
  exit_price: number | null;
  pnl: number | null;
  fees: number | null;
  source: string | null;
  signal_id: number | null;
  notes: string | null;
}
