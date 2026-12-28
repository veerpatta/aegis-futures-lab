import { mulberry32 } from "@/scripts/engine/montecarlo";
import { stableHash, seedOf } from "@/lib/experiment/hash";
import { buildEvalRows } from "@/lib/experiment/learning";
import { pointValue } from "@/lib/experiment/policy";
import { adoptionDecision, verdictOf, type EvalRow, type Metrics } from "@/lib/experiment/evaluate";
import { brier, matchedRandomPercentile, maxDrawdown, sessionBootstrapMean, stressDrawdownP95 } from "@/lib/experiment/stats";
import { fitBefore, forecast, type Forecast } from "./forecast";
import { replay, type Ledger, type Tape } from "./replay";
import { PAYOFF, RULE_HASH } from "./rules";

const gates = PAYOFF.prereg.gates;
const seed = (task: string) => seedOf(PAYOFF.prereg.seed, PAYOFF.id, task);
const alpha = gates.alpha / PAYOFF.family.length;
const sum = (xs: number[]) => xs.reduce((total, x) => total + x, 0);
const dollars = (x: number) => Math.round(x * 100) / 100;

export function calibration(scored: { p: number; win: number }[]) {
  const bins = Array.from({ length: 10 }, (_, i) => ({
    from: i / 10, through: (i + 1) / 10, n: 0, wins: 0, predicted: 0,
  }));
  for (const r of scored) {
    const b = bins[Math.min(9, Math.floor(r.p / PAYOFF.reliability.width + 1e-10))];
    b.n++;
    b.wins += r.win;
    b.predicted += r.p;
  }
  return {
    published: bins.filter(b => b.n >= PAYOFF.reliability.minimum).map(b => ({ ...b, predicted: b.predicted / b.n })),
    suppressed: sum(bins.filter(b => b.n < PAYOFF.reliability.minimum).map(b => b.n)),
  };
}

export function matchedPicks(rows: readonly Forecast[]) {
  const picks = new Map<string, boolean>();
  const rand = mulberry32(seed("portfolio-random"));
  for (const s of new Set(rows.map(r => r.session))) {
    const all = rows.filter(r => r.session === s);
    const k = all.filter(r => r.take).length;
    for (let i = 0; i < all.length; i++) {
      const j = i + Math.floor(rand() * (all.length - i));
      [all[i], all[j]] = [all[j], all[i]];
      picks.set(all[i].key, i < k);
    }
  }
  return picks;
}

// The split is based only on the predeclared session calendar. No outcome
// (including whether an idea will fill or resolve) chooses its test fold.
export function walk(tape: Tape, control: Ledger) {
  const size = Math.floor(tape.sessions.length / (gates.folds + 1));
  const folds = [];
  const forecasts: Forecast[] = [];
  for (let f = 1; size > 0 && f <= gates.folds; f++) {
    const group = tape.sessions.slice(f * size, f === gates.folds ? undefined : (f + 1) * size);
    const start = tape.frames.find(t => t.session === group[0])!.bars.MES[0].time;
    const past = control.decisions.filter(d => d.sessionKey < group[0] && (control.availability.get(d.key) ?? Infinity) < start);
    const labels = buildEvalRows(past, past.map(d => control.outcomes.get(d.key)!), start)
      .map(r => ({ ...r, availableAt: control.availability.get(r.key)! }));
    const { coverage, trained } = fitBefore(labels, start, group[0]);
    const test = control.decisions.filter(d => group.includes(d.sessionKey));
    const ready = test.filter(d => d.features);
    folds.push({ fold: f, ...coverage, sessions: group.length, opportunities: test.length,
      scored: trained ? ready.length : 0, trainingHash: trained?.trainingHash ?? null });
    if (!trained) continue;
    for (const d of ready) forecasts.push(forecast(d, control.plans.get(d.key) ?? "unknown", trained));
  }
  return { folds, forecasts: Object.freeze(forecasts) };
}

function interval(rows: readonly { session: string }[], values: number[], task: string) {
  return sessionBootstrapMean(rows.map((r, i) => ({ session: r.session, value: values[i] })), gates.bootstrapB, seed(task), alpha);
}

export function standalone(rows: (Forecast & { outcome: EvalRow })[], folds: number, family: number = PAYOFF.family.length) {
  const alpha = gates.alpha / family;
  const paired = (values: number[], task: string) => sessionBootstrapMean(rows.map((r,i)=>({session:r.session,value:values[i]})),gates.bootstrapB,seed(task),alpha);
  const ys = rows.map(r => r.outcome.win);
  const net = rows.map(r => r.outcome.net);
  const selected = rows.map((r, i) => r.take ? net[i] : 0);
  const c = rows.map((r, i) => ({ session: r.session, value: selected[i] }));
  const metrics: Metrics = {
    nOos: rows.length, nSessions: new Set(rows.map(r => r.session)).size, folds, alpha,
    delta: paired(selected.map((v, i) => v - net[i]), "incumbent"),
    expectancy: paired(selected, "no-trade"),
    randomPct: matchedRandomPercentile(rows.map(r => ({ session: r.session, value: r.outcome.net, take: r.take })),
      gates.randomR, seed("standalone-random")),
    stressP95: stressDrawdownP95(c, gates.stressR, seed("drawdown")),
    costStressNet: dollars(sum(rows.map(({ take, outcome: o }) => take ? (o.netPerContract - o.frictionPerContract) * o.standaloneQty : 0))),
    brierC: brier(rows.map(r => r.p), ys), brierInc: brier(rows.map(r => r.base), ys),
    takeRate: rows.filter(r => r.take).length / rows.length,
    chalNet: dollars(sum(selected)), incNet: dollars(sum(net)), maxDrawdown: dollars(maxDrawdown(selected)),
  };
  return {
    metrics, diagnostics: verdictOf(metrics, PAYOFF.prereg),
    vsAverage: paired(rows.map((r, i) => selected[i] - (r.average ? net[i] : 0)), "average"),
    reliability: calibration(rows.map(r => ({ p: r.p, win: r.outcome.win }))),
  };
}

export function portfolio(ledger: Ledger, rows: readonly Forecast[]) {
  const selected = new Set(rows.map(r => r.key));
  const trades = [...ledger.positions.values()].filter(p => selected.has(p.decisionKey));
  // Use actual exit order (the engine fill sequence breaks timestamp ties).
  const sequence = new Map(ledger.fills.filter(f => f.kind === "exit").map((f, i) => [f.positionId, i]));
  const closed = trades.filter(p => p.status === "closed").sort((a, b) => sequence.get(a.id)! - sequence.get(b.id)!);
  const exits = closed.map(t => t.net!);
  const amounts = rows.map(r => ledger.positions.get(r.key)?.net ?? 0);
  const friction = sum(closed.map(t => t.fees! + (t.entrySlip! + t.exitSlip!) * pointValue(t.symbol) * t.qty));
  const net = sum(exits);
  return {
    amounts,
    result: {
      ideas: rows.length, closed: closed.length, cancelled: trades.length - closed.length,
      skipped: rows.length - trades.length, roundTripContracts: sum(closed.map(t => t.qty)),
      net: dollars(net), dollarsPerIdea: rows.length ? net / rows.length : null,
      closedDrawdown: dollars(maxDrawdown(exits)), doubleCostNet: dollars(net - friction),
      withoutLargestWinner: dollars(net - Math.max(0, ...exits)), ledger: ledger.sha,
    },
  };
}

export function compare(tape: Tape, pin: { tape: string; control: string }) {
  const inputHash = stableHash(tape);
  if (pin.tape !== inputHash) throw new Error("Input revision refused");
  const control = replay(tape);
  if (pin.control !== control.sha) throw new Error("Take-all control mismatch");
  const { forecasts, folds } = walk(tape, control);
  const forecastHash = stableHash(forecasts.map(r => r.hash));
  // No test labels have entered a fit for their own or any earlier block.
  const labels = buildEvalRows(control.decisions, [...control.outcomes.values()], tape.frames.at(-1)!.receivedAt);
  const lookup = new Map(labels.map(r => [r.key, r]));
  const rows = forecasts.flatMap(r => {
    const outcome = lookup.get(r.key);
    return outcome ? [{ ...r, outcome }] : [];
  });
  const run = (choose: (r: Forecast) => boolean) => replay(tape, new Map(forecasts.map(r => [r.key, choose(r)])));
  const arms = {
    takeAll: portfolio(control, forecasts),
    noTrade: portfolio(run(() => false), forecasts),
    random: portfolio(replay(tape, matchedPicks(forecasts)), forecasts),
    average: portfolio(run(r => r.average), forecasts),
    payoff: portfolio(run(r => r.take), forecasts),
  };
  const summaries = Object.entries(arms).map(([name, arm]) => [name, { ...arm.result,
    differenceToPayoff: interval(forecasts, arms.payoff.amounts.map((v, i) => v - arm.amounts[i]), "portfolio-" + name),
  }] as const);
  const study = rows.length ? standalone(rows, folds.filter(f => f.scored > 0).length) : null;
  const fresh = { sessions: 0, decisions: 0, deltaPerIdea: 0, netPerIdea: 0 };
  // Generated rows can exercise all the numeric gates. They are never reviews.
  const blocked = adoptionDecision({ current: { at: 0, newOutcomes: 0, verdict: "inconclusive" },
    previous: [], fresh, active: false, prereg: PAYOFF.prereg });
  const unresolved = forecasts.filter(r => !lookup.has(r.key)).map(r => control.outcomes.get(r.key));
  const unsupported = forecasts.filter(r => r.reason);
  const byFold = folds.map((f, i) => {
    const group = forecasts.filter(r => r.session >= f.firstSession && (!folds[i + 1] || r.session < folds[i + 1].firstSession));
    const used = rows.filter(r => r.session >= f.firstSession && (!folds[i + 1] || r.session < folds[i + 1].firstSession));
    const n = used.length;
    return { fold: f.fold, n, missingResults: group.length - n, unsupported: group.filter(r => r.reason).length,
      predicted: n ? sum(used.map(r => r.p)) / n : null, wins: sum(used.map(r => r.outcome.win)),
      payoffNet: n ? dollars(sum(used.map(r => r.take ? r.outcome.net : 0))) : null };
  });
  return {
    source: tape.source, study: PAYOFF.id, ruleHash: RULE_HASH, inputHash, controlHash: control.sha,
    forecastHash, comparedVariants: PAYOFF.family.length, sessions: tape.sessions.length, folds, byFold,
    coverage: {
      ideas: control.decisions.length, forecasts: forecasts.length, paired: rows.length,
      missing: unresolved.filter(o => !o || o.status === "pending" || o.status === "open").length,
      void: unresolved.filter(o => o?.status === "void").length,
      zeroQuantity: unresolved.filter(o => o?.status === "closed" && o.standaloneQty < 1).length,
      otherExits: rows.filter(r => !["target", "stop"].includes(control.outcomes.get(r.key)!.sim.exitReason!)).length,
      unsupported: Object.fromEntries([...new Set(unsupported.map(r => r.reason!))].map(k => [k, unsupported.filter(r => r.reason === k).length])),
    },
    standalone: study, portfolios: Object.fromEntries(summaries),
    additionalChecks: { averageLowerBoundPositive: (study?.vsAverage.lo ?? -Infinity) > 0, controlMatched: true },
    marketEvidence: "pending", eligibleFresh: fresh.decisions, adoption: blocked,
    // The diagnostics below contain hashes for reproducibility, no decision data.
    forecastDigests: forecasts.map(r => r.hash),
  };
}
