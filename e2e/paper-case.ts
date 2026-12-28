// This account, both feeds, the authorization and the watch are fictional.
export const now = new Date("2026-10-07T14:12:00Z");
export const iso = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
export const unix = (min: number) => Date.parse(iso(min)) / 1000;
export const build = "c".repeat(40);
const watermarks = { available: { MES: unix(17), MNQ: unix(17) }, settlementSeconds: 1800, MES: unix(47), MNQ: unix(47) };
const publication = "engine:321";
export const counts = { bars: 6, taken: 0, decisions: 0, publication, dataAsOf: unix(47), backlog: 0,
  freshness: { MES: "current", MNQ: "current" }, sourceAvailable: watermarks.available, sourceReady: { MES: unix(47), MNQ: unix(47) }, sourceSettlementSeconds: 1800 };
export const paper_health = { asOf: unix(0), build, window: { start: unix(6), end: unix(-19) }, paused: false,
  verifiedSlot: unix(6), watchSlot: unix(6), incident: false, failedStage: null };
export const engine = { id: 321, status: "ok", ran_at: iso(5.8), source: "cloudflare", signals_created: 0, message: null };
export const tick = { scheduled_at: iso(6), trigger: "cloudflare", code_sha: build, finished_at: iso(4), publication, status: "ok" };
export const batch = { id: publication, source_sha: build, published_at: iso(5.5), watermarks };

export const overview = {
  paper_health,
  lineage: "learner",
  experiment: { id: "learner-1", lineage: "learner", campaign: 1, mode: "live", status: "active", status_reason: null, capital: 10000, started_at: iso(60 * 24 * 3), data_label: "delayed", execution_clock: "delayed_market" },
  risk: { capital: 10000, riskPerTrade: 100, totalOpenRisk: 200, dailyLoss: 400, maxDrawdown: 2000 },
  account: {
    equity: 9984.6, realized: -18.2, unrealized: 2.8, unpriced_positions: 0, peak: 10012, day_key: "2026-10-07", day_start_equity: 10000,
    daily_pnl: -15.4, open_risk: 61.2, day_halted: false, locked_at: null, stale_symbols: [], last_ok_tick_at: iso(5), updated_at: iso(4), data_as_of: iso(47), backlog_count: 0,
  },
  model: { version_id: "learner-1:v1-take-all", previous_version_id: null, since: iso(60 * 24 * 3), kind: "take_all", spec: {}, status: "adopted" },
  open_positions: [
    {
      id: "learner-1:A:zone-v5:MES:9", decision_id: 9, decision_key: "learner-1:A:zone-v5:MES:9", opportunity_key: "A:zone-v5:MES:9", symbol: "MES", side: "LONG", qty: 1,
      stop: 5990, target: 6020, status: "open", fill_ts: iso(30), fill_price: 6000.25, mark: 6001.5, mark_ts: iso(10), stale: false, exit_ts: null, exit_price: null,
      exit_reason: null, net: null, risk: 51.15, decided_at: iso(32), provenance: "prospective", model_version_id: "learner-1:v1-take-all", idea: { strategy: "zone-v5" },
    },
  ],
  latest_trade: {
    id: "learner-1:A:zone-v5:MNQ:7", decision_id: 7, decision_key: "learner-1:A:zone-v5:MNQ:7", opportunity_key: "A:zone-v5:MNQ:7", symbol: "MNQ", side: "SHORT", qty: 1,
    stop: 20520, target: 20460, status: "closed", fill_ts: iso(200), fill_price: 20500, mark: 20508, mark_ts: iso(150), stale: false, exit_ts: iso(150), exit_price: 20508,
    exit_reason: "stop", net: -18.2, risk: 44, decided_at: iso(205), provenance: "prospective", model_version_id: "learner-1:v1-take-all", idea: { strategy: "zone-v5" },
  },
  today_reasons: { taken: 2, "model-skip": 0, "session-over": 1 },
  today: { closed: 2, net: -15.4, wins: 1 },
  campaign_totals: { closed: 5, net: -18.2, wins: 2, fees: 12 },
  lifetime: { campaigns: 1, closed: 5, net: -18.2, first_start: iso(60 * 24 * 3) },
  latest_learning: { id: 4, kind: "rejected", from_version: "learner-1:2026-W40:c1", to_version: null, reason: "beatsIncumbent, beatsRandom", created_at: iso(60 * 24) },
  last_runs: { tick: { status: "ok", started_at: iso(5), finished_at: iso(4), message: "Watching", quota_level: "normal", counts } },
  last_success: { tick: iso(4) },
  quota_level: "normal",
  equity_eod: [],
  recent_decisions: [{ id: 9, opportunity_key: "A:zone-v5:MES:1", action: "take", reason: "taken", qty: 1, decided_at: iso(32), position_status: "open", net: null }],
};

export const trade = {
  id: 7, decision_key: "learner-1:A:zone-v5:MNQ:7", experiment_id: "learner-1", opportunity_key: "A:zone-v5:MNQ:7", signal_id: 7, symbol: "MNQ", side: "SHORT",
  session_key: "2026-10-07", seen_at: iso(206), info_cutoff: iso(206), decided_at: iso(205), provenance: "prospective", model_version_id: "learner-1:v1-take-all",
  p_win: null, threshold: null, action: "take", reason: "taken", qty: 1, est_risk: 44, ref_price: 20499,
  idea: { entry: 20500, stop: 20520, target: 20460, strategy: "zone-v5", signalTs: 0, tier: "A", regime: "trend-high-vol", score: 1, rr: 2 },
  features: { tier: "A", regime: "trend-high-vol", atr_pct: 0.12 }, feature_version: "exp-features-1", snapshot_hash: "abcdef0123456789abcdef",
  position_id: "learner-1:A:zone-v5:MNQ:7", position_status: "closed", cancel_reason: null, fill_ts: iso(200), fill_price: 20500, entry_slip: 0.25, risk: 44,
  mark: 20508, mark_ts: iso(150), stale: false, exit_ts: iso(150), exit_price: 20508, exit_slip: 0.25, exit_reason: "stop", ambiguous: true, gross: -16, fees: 2.4,
  net: -18.4, shadow_status: "closed", shadow_void_reason: null, shadow_qty: 2, shadow_exit_reason: "stop", shadow_net_per_contract: -18.4, shadow_ambiguous: true,
  mode: "live", data_label: "delayed", campaign: 1, lineage: "learner", execution_clock: "delayed_market", observed_at: iso(170), recorded_at: iso(6),
};

export const learning = {
  lineage: "learner", experiment_id: "learner-1", mode: "live", prereg: {}, active_version_id: "learner-1:v1-take-all",
  versions: [
    { id: "learner-1:v1-take-all", kind: "take_all", spec: {}, week_key: "2026-W40", registered_at: iso(60 * 24 * 3), status: "adopted", status_reason: "frozen control", trained_at: null, threshold: null, train: null },
    { id: "learner-1:2026-W40:c1", kind: "logit", spec: { windowSessions: 60, featureSet: "v2", l2: 0.01 }, week_key: "2026-W40", registered_at: iso(60 * 24 * 2), status: "rejected", status_reason: "beatsIncumbent", trained_at: iso(60 * 24 * 2), threshold: { tau: 0.45 }, train: { n: 64 } },
  ],
  evaluations: [
    {
      id: 3, model_version_id: "learner-1:2026-W40:c1", incumbent_version_id: "learner-1:v1-take-all", kind: "walk_forward", n_oos: 160, n_sessions: 30, total_outcomes: 190,
      metrics: { delta: { est: -4, lo: -9, hi: -1 }, expectancy: { est: -2, lo: -5, hi: 1 }, randomPct: 40, stressP95: 900, costStressNet: -100, brierC: 0.26, brierInc: 0.25, takeRate: 0.4,
        checks: { enoughOutcomes: true, beatsIncumbent: false, beatsNoTrade: false, beatsRandom: false, drawdownOk: true, survivesDoubleCosts: false, betterCalibrated: false } },
      verdict: "fail", reasons: ["beatsIncumbent"], created_at: iso(60 * 24), window_from: iso(60 * 24 * 40), window_to: iso(60 * 24),
    },
  ],
  changes: [
    { id: 4, kind: "rejected", from_status: null, to_status: null, from_version: "learner-1:2026-W40:c1", to_version: null, reason: "beatsIncumbent, beatsRandom", evidence: {}, actor: "system", created_at: iso(60 * 24) },
    { id: 1, kind: "campaign_started", from_status: null, to_status: "active", from_version: null, to_version: "learner-1:v1-take-all", reason: "first campaign", evidence: {}, actor: "owner", created_at: iso(60 * 24 * 3) },
  ],
  progress: { closed_outcomes: 190, closed_prospective: 170, sessions_prospective: 30, decisions: 260, taken: 120 },
  latest_dataset: { id: "dataset-test", built_at: iso(60), cutoff: iso(60), row_count: 190, rows_hash: "test" },
};
