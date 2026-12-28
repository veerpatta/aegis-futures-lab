import { beforeAll, expect, it } from "vitest";
import { syntheticTape, fixturePins } from "@/scripts/diag/payoff-fixture";
import { fitBefore, forecast, payoff, type Forecast } from "@/lib/payoff-study/forecast";
import { calibration, compare, matchedPicks } from "@/lib/payoff-study/compare";
import { replay, verifyTape, type Tape, type Ledger } from "@/lib/payoff-study/replay";
import { buildEvalRows } from "@/lib/experiment/learning";
import { stableHash } from "@/lib/experiment/hash";
import { nyAt } from "@/lib/experiment/synthetic";
import { newSimTrade, simulate } from "@/lib/experiment/execution";

const s = { symbol: "MES", side: "LONG", at: nyAt("2026-04-15", 700),
  plan: "bracket", current: true, price: 5000, target: 5010, stop: 4995 } as const;
let tape: Tape, ledger: Ledger;

beforeAll(() => {
  tape = syntheticTape();
  ledger = replay(tape);
}, 30000);

it("charges commission once, slips the entry and stop, and requires strictly positive value", () => {
  const q = payoff(s, 0.5, false);
  expect(q.take).toBe(true);
  expect(q.win).toBeCloseTo(46.35);
  expect(q.loss).toBeCloseTo(29.9);
  expect(payoff(s, 0.3, true).take).toBe(false);
  expect(payoff({ ...s, side: "SHORT", target: 4990, stop: 5005 }, 0.5, true)).toEqual(q);
  expect(payoff({ ...s, symbol: "MNQ" }, 0.5, true).win).toBeCloseTo(17.1);
  const equal = payoff(s, q.loss! / (q.win! + q.loss!), true);
  expect(equal.take).toBe(false);
  for (const change of [{ plan: "other" }, { target: null }, { price: null }, { stop: NaN }, { current: false }] as const) {
    for (const baseline of [true, false]) {
      const r = payoff({ ...s, ...change }, 0.5, baseline);
      expect(r.reason).toBeTruthy();
      expect(r.take).toBe(baseline);
    }
  }
  expect(() => payoff(s, NaN, false)).toThrow("probability");
});

it("keeps a gap loss larger than the approximation instead of substituting the bracket", () => {
  const a = newSimTrade({ ...s, decidedAt: s.at, sessionKey: "2026-04-15", qty: 1 });
  const t = simulate(a, [
    { time: s.at, open: 5000, high: 5002, low: 4999, close: 5000, volume: 100 },
    { time: s.at + 300, open: 4980, high: 4985, low: 4975, close: 4985, volume: 100 },
  ]);
  expect(t.exitReason).toBe("stop");
  expect(t.net!).toBeLessThan(-payoff(s, 0.7, false).loss!);
});

it("refuses duplicate or future inputs, revised bars and an incomplete session", () => {
  const frames = tape.frames.slice(0, tape.frames.findIndex(f => f.session !== tape.sessions[0]));
  const day: Tape = { source: "synthetic", sessions: [tape.sessions[0]], frames };
  verifyTape(day);
  for (const symbol of ["MES", "MNQ"] as const) for (const offset of [0, 1]) {
    const missing = structuredClone(day);
    missing.frames[0].bars[symbol].splice(offset, 1);
    expect(() => verifyTape(missing)).toThrow("Missing");
  }
  const copy = () => structuredClone(day);
  const dup = copy();
  dup.frames[0].proposals.push(dup.frames[0].proposals[0]);
  expect(() => verifyTape(dup)).toThrow("Duplicate");
  const rev = copy();
  rev.frames[1].bars.MES.unshift(rev.frames[0].bars.MES.at(-1)!);
  expect(() => verifyTape(rev)).toThrow("revised");
  const early = copy();
  early.frames[0].proposals[0].idea.observedAt = early.frames[0].receivedAt + 1;
  expect(() => verifyTape(early)).toThrow("cutoff");
  const future = copy();
  future.frames[0].bars.MES.at(-1)!.time += 300;
  expect(() => verifyTape(future)).toThrow("future");
  expect(() => verifyTape({ ...day, frames: frames.slice(0, -1) })).toThrow("Incomplete");
  expect(() => compare(day, fixturePins)).toThrow("revision");
  expect(() => compare(day, { tape: stableHash(day), control: "wrong" })).toThrow("control mismatch");
});

it("purges final availability, excludes future labels and freezes the same probability for both rules", () => {
  const all = buildEvalRows(ledger.decisions, [...ledger.outcomes.values()], tape.frames.at(-1)!.receivedAt)
    .map(r => ({ ...r, availableAt: ledger.availability.get(r.key)! }));
  const day = tape.sessions[50], at = nyAt(day, 120);
  const fit = fitBefore(all, at, day);
  const changed = all.map(r => r.session >= day ? { ...r, net: r.net + 2000, win: (1 - r.win) as 0 | 1,
    features: { ...r.features, score: 999 } } : r);
  expect(fitBefore(changed, at, day)).toEqual(fit);
  const delayed = [{ ...all[0], availableAt: at + 300 }, ...all.slice(1)];
  expect(fitBefore(delayed, at, day).coverage.train).toBe(fit.coverage.train - 1);
  const d = ledger.decisions.find(d => d.sessionKey === day && d.features)!;
  const score = forecast(d, "bracket", fit.trained!);
  expect(score.provenance).toBe("synthetic");
  expect(Object.isFrozen(score)).toBe(true);
  expect(score.p >= score.threshold).toBe(score.average);
  expect(forecast({ ...d, provenance: "replay" }, "bracket", fit.trained!).provenance).toBe("replay");
  const later = forecast(d, "other", fit.trained!);
  expect(later.p).toBe(score.p);
  expect(later.take).toBe(score.average);
  expect(() => forecast({ ...d, infoCutoff: d.decidedAt + 300 }, "bracket", fit.trained!)).toThrow();
  expect(() => forecast({ ...d, features: { ...d.features!, rr: 88 } }, "bracket", fit.trained!)).toThrow();
  expect(() => forecast({ ...d, idea: { ...d.idea, exitTs: at + 86400 } }, "bracket", fit.trained!)).toThrow();
});

it("matches pick counts inside each session and withholds sparse reliability bins", () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ key: String(i), session: i < 7 ? "a" : "b", take: i < 3 || i === 9 } as Forecast));
  const random = matchedPicks(rows);
  for (const day of ["a", "b"]) {
    const group = rows.filter(r => r.session === day);
    expect(group.filter(r => random.get(r.key)).length).toBe(group.filter(r => r.take).length);
  }
  const bins = calibration(rows.map((_, i) => ({ p: i < 10 ? 0.60 : 0.15, win: i % 2 })));
  expect(bins.published).toMatchObject([{ from: 0.6, n: 10, wins: 5 }]);
  expect(bins.suppressed).toBe(4);
});

it("reconciles the baseline, pairs every eligible idea, keeps skips at zero and awards zero evidence", () => {
  const r = compare(tape, fixturePins);
  expect(r.controlHash).toBe(ledger.sha);
  expect(r.forecastHash).toBe("bc02927dd651e7298d53ab07998fc2f3be22014e5501d73e9d644207697d5a1f");
  expect(r.coverage.otherExits).toBeGreaterThan(0);
  expect(r.coverage.paired).toBe(r.standalone!.metrics.nOos);
  expect(r.folds[0].scored).toBe(0);
  expect(r.folds.some(f => f.scored && f.train < 50)).toBe(false);
  expect(r.standalone!.metrics.alpha).toBe(0.05 / 4);
  expect(r.portfolios.noTrade.net).toBe(0);
  expect(r.portfolios.takeAll.ledger).toBe(ledger.sha);
  expect(r.portfolios.payoff.skipped).toBeGreaterThan(0);
  for (const arm of Object.values(r.portfolios)) {
    expect(arm.closed + arm.skipped + arm.cancelled).toBe(r.coverage.forecasts);
    expect(arm.dollarsPerIdea! * arm.ideas).toBeCloseTo(arm.net);
    expect(arm.doubleCostNet).toBeLessThanOrEqual(arm.net);
  }
  expect(r.standalone!.diagnostics.verdict).toBe("fail");
  expect(r.adoption.adopt).toBe(false);
  expect(r.marketEvidence).toBe("pending");
  expect(r.eligibleFresh).toBe(0);
}, 30000);
