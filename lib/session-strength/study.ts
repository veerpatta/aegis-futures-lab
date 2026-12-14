// A read-only counterfactual. No learner jobs, model fitting, account writes or
// calls to a broker. stepTick runs in memory, with the same limits on all paths.
import { seedOf } from "@/lib/experiment/hash";
import { riskFor } from "@/lib/experiment/policy";
import { TAKE_ALL_V1 } from "@/lib/experiment/models";
import { stepTick } from "@/lib/experiment/step";
import type { Account, ExperimentConfig, ExpSymbol, Opportunity, Position } from "@/lib/experiment/types";
import type { ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import { nyMeta } from "@/lib/time/ny";
import { baseline, byDay, checkedBars, rangesFor, SYMBOLS, VERSION, veto, windowFor, type Sample } from "./model";
import { reconstruct } from "./decision";

type Config = Pick<ExpOverview, "experiment" | "risk">;
type Prices = Record<ExpSymbol, Sample[]>;
type History = Record<ExpSymbol, Map<string, Sample[]>>;
type Coverage = { total: number; covered: number; late: number; skipped: number };
type Path = { net: number; drawdown: number; daily: number[]; closed: number };
type Result = {
  control: number;
  filtered: number;
  change: number;
  originalDrop: number;
  filteredDrop: number;
  days: { day: string; difference: number }[];
  random: number | null;
  alternatives: number;
  avoided: number;
  missed: number;
};
export type Study = Coverage & {
  campaign: number;
  status: "empty" | "incomplete" | "parity" | "ready";
  result: Result | null;
};
const cents = (n: number) => Math.round(n * 100) / 100;
const time = (s: string | null) => (s === null ? null : Date.parse(s) / 1000);
const matches = (p: Position, row: ExpTradeRow) =>
  p.status === row.position_status &&
  p.qty === row.qty &&
  p.fillPrice === row.fill_price &&
  p.fillTs === time(row.fill_ts) &&
  p.exitTs === time(row.exit_ts) &&
  p.exitPrice === row.exit_price &&
  p.exitReason === row.exit_reason &&
  p.cancelReason === row.cancel_reason &&
  p.fees === row.fees &&
  p.net === row.net;

function config({ experiment: e, risk }: Config): ExperimentConfig {
  if (e.mode !== "live" || !risk?.version || !e.execution_clock) throw Error("Missing campaign settings");
  const limits = riskFor(risk.version);
  for (const key of [
    "capital",
    "riskPerTrade",
    "totalOpenRisk",
    "dailyLoss",
    "maxDrawdown",
    "singleContractMax",
  ] as const)
    if (limits[key] !== risk[key]) throw Error("Changed limits");
  if (limits.capital !== e.capital) throw Error("Changed capital");
  return {
    id: e.id,
    lineage: e.lineage,
    campaign: e.campaign,
    mode: e.mode,
    status: "active",
    capital: e.capital,
    startedAt: Date.parse(e.started_at) / 1000,
    seed: 0,
    riskVersion: risk.version,
    executionClock: e.execution_clock,
    executionVersion: e.execution_version,
    simulationFrom: e.simulation_from ? Date.parse(e.simulation_from) / 1000 : undefined,
  };
}

function initial(capital: number): Account {
  return {
    equity: capital,
    peak: capital,
    dayStartEquity: capital,
    realized: 0,
    unrealized: 0,
    unpricedPositions: 0,
    dailyPnl: 0,
    openRisk: 0,
    dayKey: "",
    dayHalted: false,
    lockedAt: null,
    cursor: {},
    staleSymbols: [],
    lastOkTickAt: null,
  };
}

function opportunity(row: ExpTradeRow): Opportunity {
  if (!row.idea || !Number.isFinite(row.idea.signalTs) || !Number.isFinite(row.idea.stop))
    throw Error("Missing order terms");
  return {
    ...row.idea,
    key: String(row.id),
    symbol: row.symbol,
    side: row.side,
    signalId: null,
    seenAt: Date.parse(row.decided_at) / 1000,
    vixBucket: null,
    lateSource: false,
    exitTs: null,
  };
}

function dayPlan(day: string, orders: ExpTradeRow[], history: History) {
  const batches = new Map<number, ExpTradeRow[]>();
  const { end } = windowFor(day);
  const bars: Prices = { MES: [], MNQ: [] };
  for (const row of orders) {
    const at = Date.parse(row.decided_at) / 1000;
    if (!Number.isFinite(at) || at >= end || !row.idea || row.mode !== "live") throw Error("Incomplete day");
    const group = batches.get(at) ?? [];
    group.push(row);
    batches.set(at, group);
  }
  for (const symbol of SYMBOLS) {
    const first = orders.find((row) => row.symbol === symbol);
    if (!first) continue;
    // Require a continuous execution tape from the first reference price to
    // flatten, even if an alternative account could have stayed open longer.
    const start = Date.parse(first.info_cutoff) / 1000 - 300;
    if (!Number.isFinite(start) || start < end - 86400) throw Error("Invalid time");
    const checked = checkedBars(history[symbol].get(day) ?? [], start, end, 300);
    if (checked.issue) throw Error("Missing execution prices");
    bars[symbol] = checked.bars;
  }
  batches.set(end, []);
  return { day, bars, batches, orders };
}

function driver(exp: ExperimentConfig, plans: ReturnType<typeof dayPlan>[]) {
  // A session ends flat. Only reuse a completed day with identical starting
  // equity, high water mark, lock state and exactly the same excluded ideas.
  const cache = new Map<string, { account: Account; fills: number }>();
  return (omit: Set<number>, verify = false): Path => {
    let account = initial(exp.capital),
      peak = exp.capital,
      drawdown = 0;
    const daily: number[] = [];
    let closed = 0;
    for (const { day, orders, batches, bars } of plans) {
      const before = account.realized;
      const key = [
        day,
        before,
        account.peak,
        account.lockedAt,
        ...orders.filter((r) => omit.has(r.id)).map((r) => r.id),
      ].join("|");
      const saved = cache.get(key);
      if (saved && !verify) {
        account = saved.account;
        closed += saved.fills;
      } else {
        const book = new Map<string, Position>();
        for (const [nowSec, group] of batches) {
          const input = group.filter((r) => !omit.has(r.id));
          const result = stepTick({
            exp,
            account,
            positions: [...book.values()].filter((p) => p.status === "open" || p.status === "pending_fill"),
            bars,
            outcomes: [],
            opportunities: input.map(opportunity),
            nowSec,
            quota: "normal",
            provenance: "replay",
            model: { artifact: TAKE_ALL_V1, versionId: VERSION },
            challengers: [],
          });
          if (
            verify &&
            result.decisions.some(
              (d, i) =>
                d.action !== "take" ||
                d.refPrice !== input[i].ref_price ||
                d.infoCutoff !== time(input[i].info_cutoff) ||
                d.sessionKey !== day,
            )
          )
            throw Error("Parity");
          account = result.account;
          for (const p of result.positions) book.set(p.id, p);
        }
        if ([...book.values()].some((p) => p.status !== "closed" && p.status !== "cancelled"))
          throw Error("Incomplete position");
        if (verify)
          for (const r of orders) {
            const p = book.get(exp.id + ":" + r.id);
            if (!p || !matches(p, r)) throw Error("Parity");
          }
        const fills = [...book.values()].filter((p) => p.status === "closed").length;
        closed += fills;
        if (cache.size < 4000) cache.set(key, { account, fills });
      }
      daily.push(cents(account.realized - before));
      peak = Math.max(peak, account.equity);
      drawdown = Math.max(drawdown, peak - account.equity);
    }
    return { net: account.realized, drawdown: cents(drawdown), daily, closed };
  };
}

export function shuffleSkips(eligible: ExpTradeRow[], omit: Set<number>, seed: number) {
  const groups = new Map<string, number[]>();
  for (const r of eligible) {
    const key = JSON.stringify([r.symbol, r.side, r.idea?.strategy, nyMeta(Date.parse(r.decided_at) / 1000).hour]);
    const ids = groups.get(key) ?? [];
    ids.push(r.id);
    groups.set(key, ids);
  }
  const next = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: 99 }, () => {
    const picked = new Set<number>();
    for (const ids of groups.values()) {
      const n = ids.filter((id) => omit.has(id)).length;
      const pool = ids.slice();
      for (let i = 0; i < n; i++) {
        const j = i + Math.floor(next() * (pool.length - i));
        picked.add(pool[j]);
        pool[j] = pool[i];
      }
    }
    return picked;
  });
}

export function study(settings: Config, rows: ExpTradeRow[], prices: Prices): Study {
  const takes = rows
    .filter((r) => r.action === "take")
    .sort((a, b) => Date.parse(a.decided_at) - Date.parse(b.decided_at) || a.id - b.id);
  const report: Study = {
    campaign: settings.experiment.campaign,
    status: takes.length ? "incomplete" : "empty",
    total: takes.length,
    covered: 0,
    late: 0,
    skipped: 0,
    result: null,
  };
  if (!takes.length) return report;
  try {
    const exp = config(settings);
    const history: History = { MES: byDay(prices.MES), MNQ: byDay(prices.MNQ) };
    const ranges = { MES: rangesFor(prices.MES), MNQ: rangesFor(prices.MNQ) };
    const sessions = new Map<string, ExpTradeRow[]>();
    const eligible: ExpTradeRow[] = [];
    const omit = new Set<number>();
    for (const r of takes) {
      if (
        r.experiment_id !== exp.id ||
        r.mode !== "live" ||
        r.provenance === "synthetic" ||
        !["cancelled", "closed"].includes(r.position_status ?? "")
      )
        return report;
      const day = r.session_key;
      const orders = sessions.get(day) ?? [];
      orders.push(r);
      sessions.set(day, orders);
      if (r.provenance === "late") {
        report.late++;
        continue;
      }
      const view = reconstruct(r, history[r.symbol].get(day) ?? [], baseline(r.symbol, day, ranges[r.symbol]));
      if (!view || view.score === null) continue;
      eligible.push(r);
      report.covered++;
      if (veto(r.side, view)) omit.add(r.id);
    }
    report.skipped = omit.size;
    const plans = [...sessions].map(([day, orders]) => dayPlan(day, orders, history));
    const simulate = driver(exp, plans);
    const control = simulate(new Set(), true);
    const filtered = simulate(omit);
    const alternatives = new Set<string>();
    const random = shuffleSkips(eligible, omit, seedOf(VERSION, exp.id))
      .map((mask) => {
        if ([...mask].some((id) => !omit.has(id))) alternatives.add([...mask].sort().join(","));
        return simulate(mask).net;
      })
      .sort((a, b) => a - b);
    const skipped = takes.filter((r) => omit.has(r.id));
    report.status = "ready";
    report.result = {
      control: control.net,
      filtered: filtered.net,
      change: cents(filtered.net - control.net),
      originalDrop: control.drawdown,
      filteredDrop: filtered.drawdown,
      days: plans.map(({ day }, i) => ({ day, difference: cents(filtered.daily[i] - control.daily[i]) })),
      random: alternatives.size ? random[49] : null,
      alternatives: alternatives.size,
      avoided: skipped.filter((r) => (r.net ?? 0) < 0).length,
      missed: skipped.filter((r) => (r.net ?? 0) > 0).length,
    };
  } catch (error) {
    if (error instanceof Error && error.message === "Parity") report.status = "parity";
  }
  return report;
}

// A separate comparison starting at the new trial. Reuse the registered
// execution and control checks. Never borrow a historical filter's results.
export function parallelAccounts(settings: Config, rows: ExpTradeRow[], prices: Prices, omit: Set<number>) {
  const exp = config(settings);
  const history: History = { MES: byDay(prices.MES), MNQ: byDay(prices.MNQ) };
  const groups = new Map<string, ExpTradeRow[]>();
  for (const row of rows
    .slice()
    .sort((a, b) => Date.parse(a.decided_at) - Date.parse(b.decided_at) || a.id - b.id)) {
    if (
      row.experiment_id !== exp.id ||
      row.mode !== "live" ||
      row.provenance === "synthetic" ||
      row.action !== "take" ||
      !["closed", "cancelled"].includes(row.position_status ?? "")
    )
      throw Error("Incomplete trial");
    const group = groups.get(row.session_key) ?? [];
    group.push(row);
    groups.set(row.session_key, group);
  }
  const plans = [...groups].map(([day, orders]) => dayPlan(day, orders, history));
  const simulate = driver(exp, plans);
  const original = simulate(new Set(), true);
  const twin = simulate(omit);
  return { original, twin, change: cents(twin.net - original.net), days: plans.map((p) => p.day) };
}
