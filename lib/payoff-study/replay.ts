// In-memory mechanics only. There is intentionally no live input adapter.
import type { Bar } from "@/lib/types";
import type { Account, Decision, ExperimentConfig, ExpSymbol, Fill, Opportunity, Outcome, Position } from "@/lib/experiment/types";
import { EXP_SYMBOLS } from "@/lib/experiment/types";
import { stepTick } from "@/lib/experiment/step";
import { TAKE_ALL_V1 } from "@/lib/experiment/models";
import { stableHash } from "@/lib/experiment/hash";
import { BAR_SEC, flattenAtSession } from "@/lib/experiment/execution";
import { nyAt } from "@/lib/experiment/synthetic";
import { tradingDayKey } from "@/lib/time/ny";
import { PAYOFF } from "./rules";
import type { ExitPlan } from "./forecast";

export interface Frame {
  at: number; receivedAt: number; session: string;
  // New closed bars only. Duplicate timestamps (including revisions) are refused.
  bars: Record<ExpSymbol, Bar[]>;
  proposals: { idea: Opportunity; plan: ExitPlan }[];
}
export interface Tape { source: "synthetic"; frames: Frame[]; readonly sessions: string[] }

export function verifyTape(tape: Tape) {
  if (tape.source !== "synthetic" || !tape.frames.length) throw new Error("No market adapter authorized");
  const seen = new Set<string>();
  let previous = -Infinity, receipt = -Infinity;
  const sessions = new Set<string>();
  const cursor = { MES: 0, MNQ: 0 };
  let last = "";
  for (const f of tape.frames) {
    if (!Number.isSafeInteger(f.at) || !Number.isSafeInteger(f.receivedAt) || f.at <= previous || f.receivedAt < f.at
      || f.receivedAt <= receipt || tradingDayKey(f.at - 1) !== f.session) throw new Error("Invalid clock");
    if (last && f.session !== last && previous < flattenAtSession(last)) throw new Error("Incomplete session");
    sessions.add(f.session);
    for (const symbol of EXP_SYMBOLS) {
      // The frozen fixture starts each trading day at 02:00 ET. Check the first chunk too.
      if (f.session !== last) cursor[symbol] = nyAt(f.session, 120);
      for (const b of f.bars[symbol]) {
        if (b.time !== cursor[symbol] || b.time + BAR_SEC > f.at || tradingDayKey(b.time) !== f.session) throw new Error("Missing, future or revised bar");
        cursor[symbol] = b.time + BAR_SEC;
      }
      if (cursor[symbol] !== f.at) throw new Error("Missing price at cutoff");
    }
    for (const { idea } of f.proposals) {
      if (seen.has(idea.key)) throw new Error("Duplicate opportunity");
      if (!EXP_SYMBOLS.includes(idea.symbol) || !["LONG", "SHORT"].includes(idea.side)
        || tradingDayKey(idea.signalTs) !== f.session || idea.signalTs > idea.seenAt || idea.seenAt > f.at
        || (idea.observedAt ?? idea.seenAt) > f.receivedAt || idea.exitTs !== null
        || idea.decisionEvidence !== undefined) throw new Error("Invalid opportunity cutoff");
      seen.add(idea.key);
    }
    last = f.session;
    previous = f.at;
    receipt = f.receivedAt;
  }
  if (previous < flattenAtSession(last) || stableHash([...sessions]) !== stableHash(tape.sessions)) throw new Error("Incomplete session");
}

export type Ledger = ReturnType<typeof replay>;

export function replay(tape: Tape, picks: ReadonlyMap<string, boolean> = new Map()) {
  verifyTape(tape);
  const capital = PAYOFF.risk.capital;
  const exp: ExperimentConfig = {
    id: PAYOFF.id, lineage: "fixture", campaign: 1, mode: "synthetic", status: "active",
    capital, startedAt: tape.frames[0].bars.MES[0].time, seed: PAYOFF.prereg.seed,
    executionClock: "delayed_market", riskVersion: PAYOFF.risk.version, preregVersion: PAYOFF.prereg.version,
  };
  let account: Account = { equity: capital, realized: 0, unrealized: 0, peak: capital, dayKey: "",
    dayStartEquity: capital, dailyPnl: 0, dayHalted: false, openRisk: 0, unpricedPositions: 0, lockedAt: null,
    cursor: {}, staleSymbols: [], lastOkTickAt: null };
  const positions = new Map<string, Position>(), outcomes = new Map<string, Outcome>();
  const decisions: Decision[] = [], fills: Fill[] = [];
  const availability = new Map<string, number>(), plans = new Map<string, ExitPlan>();
  let bars: Frame["bars"] = { MES: [], MNQ: [] }, session = "";
  for (const frame of tape.frames) {
    if (frame.session !== session) {
      session = frame.session;
      bars = { MES: [], MNQ: [] };
    }
    for (const symbol of EXP_SYMBOLS) bars[symbol].push(...frame.bars[symbol]);
    // A veto removes only that entry request. Existing positions, caps, fills,
    // day halts and locks still advance through every bar in every arm.
    const opportunities: Opportunity[] = [];
    for (const { idea, plan } of frame.proposals) {
      const key = exp.id + ":" + idea.key;
      plans.set(key, plan);
      if (picks.get(key) !== false) opportunities.push(idea);
    }
    const r = stepTick({
      exp, account, bars, nowSec: frame.at, provenance: "synthetic", opportunities, quota: "normal",
      positions: [...positions.values()].filter(p => p.status === "pending_fill" || p.status === "open"),
      outcomes: [...outcomes.values()].filter(o => o.status === "pending" || o.status === "open"),
      model: { versionId: TAKE_ALL_V1.id, artifact: TAKE_ALL_V1 }, challengers: [],
    });
    account = r.account;
    decisions.push(...r.decisions);
    fills.push(...r.fills);
    for (const p of r.positions) positions.set(p.decisionKey, p);
    for (const o of r.outcomes) {
      outcomes.set(o.decisionKey, o);
      if (o.status === "closed" || o.status === "void") availability.set(o.decisionKey, frame.receivedAt);
    }
  }
  if (Array.from(positions.values()).some(p => p.status === "pending_fill" || p.status === "open")) throw new Error("Incomplete ledger");
  const sha = stableHash({ account, decisions, fills, positions: [...positions.values()], outcomes: [...outcomes.values()] });
  return { account, decisions, fills, positions, outcomes, availability, plans, sha };
}
