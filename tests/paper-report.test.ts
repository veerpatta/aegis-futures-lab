import { expect, it } from "vitest";
import type { ExpLearning, ExpOverview } from "@/lib/experiment/view";
import { PREREG_V3 } from "@/lib/experiment/prereg";
import { buildReport, candidate, finished, reviewsFor, type RecordRow } from "@/lib/paper-report/report";
import { verdictLines, weeklyDigest } from "@/lib/paper-report/digest";
import { tails } from "@/lib/paper-report/account";

const time = (days: number) => new Date(Date.UTC(2026, 8, 1 + days, 12)).toISOString();
const now = Date.parse(time(14)) / 1000;
const d = (i: number, change: Partial<RecordRow> = {}): RecordRow => ({
  experiment_id: "demo", decision_key: `d${i}`, opportunity_key: `k${i}`, session_key: `s${i}`,
  decided_at: time(i), info_cutoff: time(i), symbol: "MES", action: "take", reason: "taken", provenance: "prospective",
  net: 0.45, fees: 1.20, position_status: "closed", exit_ts: time(i+1), shadow_status: "closed", shadow_qty: 1,
  shadow_net_per_contract: 0.45, paused: "false", frozen: "MES", ...change,
});
const rows = [
  d(1), d(8, { net: -20.15, symbol: "MNQ", frozen: "MNQ", provenance: "replay" }),
  d(9, { net: 29.77, paused: "true" }),
  d(10, { action: "skip", reason: "model-skip", net: null, fees: null, exit_ts: null, position_status: null, shadow_net_per_contract: -400 }),
  d(11, { position_status: "cancelled", net: null, fees: null, exit_ts: null, shadow_status: "void" }),
  d(12, { position_status: "open", net: null, fees: null, exit_ts: null, shadow_status: "open" }),
];
const o = { experiment: { id: "demo" }, campaign_totals: { closed: 3, wins: 2, net: 10.07, fees: 3.60 }, open_positions: [{}],
  account: { last_ok_tick_at: time(13) }, model: { version_id: "v1" }, last_runs: { tick: { status: "ok", finished_at: time(13), counts: { bars: 4, backlog: 0 } } },
} as unknown as ExpOverview;
const version = { id: "v2", kind: "logit", registered_at: time(7) } as ExpLearning["versions"][number];
const score = (decision_key: string) => ({ decision_key, model_version_id: version.id, would_take: true });
const review = (i: number, n: number, id = "v2", verdict = "pass") => ({ id: i, model_version_id: id, kind: "walk_forward",
  created_at: time(i), verdict, metrics: { newOutcomes: n, fresh: { sessions: 3, decisions: 4 } } });
const learn = { experiment_id: "demo", active_version_id: "v1", prereg: PREREG_V3, changes: [], versions: [version],
  evaluations: [review(9, 10), review(10, 16, "v3"), review(15, 10)] } as unknown as ExpLearning;
const report = buildReport(o, rows, rows.length, rows.map(r => score(r.decision_key)))!;
it("attributes only finished fills, including losses, with fees charged exactly once", () => {
  expect(report.total).toMatchObject({ n: 3, net: 10.07, fees: 3.6, wins: 2, fall: 20.15 });
  expect(report.markets.map(r => r.net)).toEqual([30.22,-20.15]);
  expect(report.flow).toMatchObject({ taken: 5, skips: 1, cancelled: 1, closed: 3, open: 1, usable: 4, paused: 1 });
  expect(report.timing.map(x => x.n)).toEqual([2, 1, 0, 0]);
  expect(finished([{ net: -5, exit_ts: time(2) }, { net: 20, exit_ts: time(2) }])?.fall).toBe(0);
});
it("withholds a mismatched, truncated, duplicated or future-cutoff report", () => {
  expect(buildReport(o, rows, null, [])).toBeNull();
  expect(buildReport(o, rows.slice(0,-1), rows.length, [])).toBeNull();
  for (const bad of [{ net: 45 }, { fees: 20 }, { session_key: "" }, { opportunity_key: "k9" }, { info_cutoff: time(3) }, { experiment_id: "old" }])
    expect(buildReport(o, [d(1, bad), ...rows.slice(1)], rows.length, [])).toBeNull();
});
it("pairs the same version only, never re-labels replay or missing labels, never adds hypothetical net", () => {
  expect(candidate(report, version)).toMatchObject({ flow: { decisions: 5, usable: 3 }, eligible: { scored: 5, decisions: 2, sessions: 2 } });
  expect(candidate({ ...report, scores: null }, version)?.eligible).toBeNull();
  expect(candidate({ ...report, scores: [score("d10"), score("d10")] }, version)?.eligible).toBeNull();
  expect(candidate({ ...report, scores: [{ ...score("d10"), model_version_id: "v3" }] }, version)?.eligible?.decisions).toBe(0);
});
it("counts two passes only with the registered gap and new outcomes at both reviews", () => {
  expect(reviewsFor(learn, version).passes).toBe(2);
  for (const pair of [[review(9, 9), review(15, 10)], [review(10, 10), review(15, 10)], [review(9, 12, "other"),review(15, 11)]])
    expect(reviewsFor({ ...learn, evaluations: pair as unknown as ExpLearning["evaluations"] }, version).passes).toBe(1);
  expect(reviewsFor({ ...learn, prereg: null }, version).passes).toBeNull();
});
it("weekly verdict distinguishes missing, empty and flat, and excludes future reviews", () => {
  const closed = rows.filter(r => r.position_status === "closed");
  const w = weeklyDigest(o, learn, closed, now);
  expect(w.results).toMatchObject({ n: 2, net: 9.62 });
  expect(w).toMatchObject({ ran: true, reviews: 2, timely: { n: 1 }, replay: { n: 1 } });
  const lines = (r: typeof closed | null) => verdictLines(weeklyDigest(o, learn, r, now), () => "hidden")[1][1];
  expect(lines(null)).toContain("unavailable");
  expect(lines([])).toContain("No trades");
  expect(lines([d(10,{ net: 0 })])).toContain("Even");
  expect(weeklyDigest(o, null, closed, now).verdict).toContain("unavailable");
});
it("reports both sides of a concentration check in cents", () => {
  const t = { closed: 10, net: 4.03, fees: 0, wins: 5 };
  expect(tails(t, [4.01,3.02,2,1,1], [-3,-1,-1,-1,-1], 10)).toMatchObject({ withoutTop: -7, withoutBottom: 11.03, rest: 5 });
  expect(tails(t, [1], [1], 9)).toBeNull();
});

it("rejects unordered or non-reconciling tails, even when counts happen to match", () => {
  const t = { closed: 7, net: 28, fees: 3, wins: 7 };
  expect(tails(t, [7, 6, 5, 4, 3], [1, 2, 3, 4, 5], 7)).toMatchObject({ top: 25, bottom: 15 });
  expect(tails(t, [6, 7, 5, 4, 3], [1, 2, 3, 4, 5], 7)).toBeNull();
  expect(tails(t, [7, 6, 5, 4, 2], [1, 2, 3, 4, 5], 7)).toBeNull();
  expect(tails({ ...t, net: 30 }, [7, 6, 5, 4, 3], [1, 2, 3, 4, 5], 7)).toBeNull();
  expect(tails({ ...t, closed: 12, net: 5000 }, [9, 8, 7, 6, 5], [-1, 0, 1, 2, 4], 12)).toBeNull();
});
