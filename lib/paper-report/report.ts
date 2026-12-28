/* All joins are scoped to one run. Never reconstruct a missing score, label a
   replay as timely or infer eligibility from the account's lifetime count. */
import type { ExpLearning, ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import { cents, tails } from "./account";
import { stamp } from "./slots";

export type RecordRow = Pick<ExpTradeRow,
  "experiment_id" | "decision_key" | "opportunity_key" | "session_key" | "decided_at" | "info_cutoff" |
  "symbol" | "action" | "reason" | "provenance" | "net" | "fees" | "position_status" | "exit_ts" |
  "shadow_status" | "shadow_qty" | "shadow_net_per_contract"> & {
    method?: string | null; regime?: string | null; signal?: string | null;
    exit_reason?: string | null; ambiguous?: boolean | null; shadow_ambiguous?: boolean | null; gross?: number | null; stale?: boolean | null;
    paused: "true" | "false" | null; frozen: string | null;
  };
export type Score = { decision_key: string; model_version_id: string; would_take: boolean };
type Version = ExpLearning["versions"][number];
type Review = ExpLearning["evaluations"][number];
type Closed = Pick<RecordRow, "net" | "exit_ts">;

export function finished(rows: Closed[]) {
  let net = 0, wins = 0, high = 0, fall = 0;
  const byExit = new Map<number, number>();
  for (const { net: amount, exit_ts } of rows) {
    const t = stamp(exit_ts);
    if (t === null || amount === null || !Number.isFinite(amount)) return null;
    if (amount > 0) wins++;
    byExit.set(t, (byExit.get(t) ?? 0) + cents(amount));
  }
  // Same timestamp means one balance mark, independent of database order.
  for (const [, change] of [...byExit.entries()].sort(([a], [b]) => a - b)) {
    net += change;
    high = Math.max(high, net);
    fall = Math.max(fall, high - net);
  }
  return { n: rows.length, wins, net: net / 100, fall: fall / 100 };
}
function results(rows: RecordRow[]) {
  const closed = rows.filter(d => d.position_status === "closed");
  const f = finished(closed);
  if (!f || closed.some(d => d.fees === null || !Number.isFinite(d.fees))) return null;
  const fees = closed.reduce((s, d) => s + cents(d.fees!), 0) / 100;
  const sorted = closed.map(d => d.net!).sort((a, b) => a - b);
  const extremes = tails({ closed: f.n, wins: f.wins, net: f.net, fees }, sorted.slice(-5).reverse(), sorted.slice(0, 5), f.n);
  return { ...f, fees, extremes, decisions: rows.length };
}

export const usable = (d: RecordRow) => d.shadow_status === "closed" && d.frozen === d.symbol &&
  Number.isInteger(d.shadow_qty) && d.shadow_qty! > 0 && Number.isFinite(d.shadow_net_per_contract);
function funnel(rows: RecordRow[]) {
  const reasons = new Map<string, number>();
  for (const d of rows) if (d.action === "skip") reasons.set(d.reason, (reasons.get(d.reason) ?? 0) + 1);
  const count = (f: (d: RecordRow) => boolean) => rows.filter(f).length;
  return {
    decisions: rows.length, taken: count(d => d.action === "take"), skips: count(d => d.action === "skip"),
    reasons: [...reasons], open: count(d => d.position_status === "open"), pending: count(d => d.position_status === "pending_fill"),
    cancelled: count(d => d.position_status === "cancelled"), closed: count(d => d.position_status === "closed"),
    usable: count(usable), paused: count(d => d.paused === "true"), unknownPause: count(d => d.paused == null),
    voids: count(d => d.shadow_status === "void"), missing: count(d => d.shadow_status !== "void" && !usable(d)),
    tooRisky: count(d => d.shadow_status === "closed" && d.shadow_qty === 0),
    timely: count(d => d.provenance === "prospective"),
  };
}
export type Report = NonNullable<ReturnType<typeof buildReport>>;
export function buildReport(o: ExpOverview, rows: RecordRow[], count: number | null, scores: Score[] | null) {
  const totals = o.campaign_totals;
  if (!totals || rows.length !== count || new Set(rows.map(d => d.decision_key)).size !== count ||
    new Set(rows.map(d => d.opportunity_key)).size !== count || rows.some(d =>
      d.experiment_id !== o.experiment.id || !d.decision_key || !d.opportunity_key || !d.session_key ||
      !["MES", "MNQ"].includes(d.symbol) || !["take", "skip"].includes(d.action) ||
      !["prospective", "replay", "late", "synthetic"].includes(d.provenance) ||
      !stamp(d.info_cutoff) || !stamp(d.decided_at) || stamp(d.info_cutoff)! > stamp(d.decided_at)! ||
      (d.action === "skip" ? d.position_status !== null : !["open","pending_fill","closed","cancelled"].includes(d.position_status ?? "")))
  ) return null;
  const flow = funnel(rows), total = results(rows);
  if (!total || total.n !== totals.closed || total.wins !== totals.wins || !Number.isFinite(totals.fees) ||
      cents(total.fees) !== cents(totals.fees) || cents(total.net) !== cents(totals.net) ||
      flow.open + flow.pending !== o.open_positions.length) return null;
  return {
    rows, scores, total, flow,
    markets: (["MES", "MNQ"] as const).map(symbol => ({ symbol, ...results(rows.filter(d => d.symbol === symbol))! })),
    timing: (["prospective", "replay", "late", "synthetic"] as const)
      .map(kind => ({ kind, ...results(rows.filter(d => d.provenance === kind))! })),
  };
}

/** A live count from the frozen score ledger can move after review. Only
 * stored review metrics drive the progress bars. */
export function candidate(report: Report, v: Version) {
  const start = stamp(v.registered_at);
  if (start === null) return null;
  const rows = report.rows.filter(d => stamp(d.decided_at)! > start);
  const scores = report.scores?.filter(s => s.model_version_id === v.id);
  const map = new Map(scores?.map(s => [s.decision_key, s.would_take]));
  const flow = funnel(rows);
  if (!scores || scores.length !== map.size || scores.some(s => typeof s.would_take !== "boolean"))
    return { flow, eligible: null };
  const scored = rows.filter(d => map.has(d.decision_key));
  const paired = scored.filter(d => d.provenance === "prospective" && usable(d));
  return { flow, eligible: {
    scored: scored.length, chose: scored.filter(d => map.get(d.decision_key)).length, missing: rows.length - scored.length,
    decisions: paired.length, sessions: new Set(paired.map(d => d.session_key)).size,
  } };
}

export function reviewsFor(d: ExpLearning, v: Version) {
  const start = stamp(v.registered_at);
  const reviews = d.evaluations.filter(e => e.model_version_id === v.id && e.kind === "walk_forward" &&
      start !== null && (stamp(e.created_at) ?? 0) >= start)
    .sort((a, b) => stamp(b.created_at)! - stamp(a.created_at)!);
  const g = d.prereg?.gates;
  const latest: Review | undefined = reviews[0];
  const fresh = latest?.metrics?.fresh as { decisions?: number; sessions?: number } | undefined;
  const newOutcomes = latest?.metrics?.newOutcomes;
  const known = !!g && [g.freshSessions, g.freshDecisions, g.minOos, g.reviewGapDays, g.minNewOutcomes].every(n => Number.isSafeInteger(n) && n > 0);
  const passed = (e: Review) => e.verdict === "pass" && typeof e.metrics?.newOutcomes === "number" &&
    Number.isSafeInteger(e.metrics.newOutcomes) && e.metrics.newOutcomes >= g!.minNewOutcomes;
  // Each latest review must pass again. Two historic passes cannot rescue
  // an inconclusive current review or two retries of the same review.
  const passes = !known || !latest ? null : !passed(latest) ? 0 :
    reviews.slice(1).some(e => passed(e) && stamp(latest.created_at)! - stamp(e.created_at)! >= g.reviewGapDays * 86400) ? 2 : 1;
  return { latest, fresh, newOutcomes, passes, gates: known ? g : null };
}
