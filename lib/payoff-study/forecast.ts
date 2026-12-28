// The forecaster has no outcome input. Only training rows carry labels.
import { direction } from "@/lib/experiment/execution";
import { stableHash } from "@/lib/experiment/hash";
import { fitLogit, featuresFor, type FittedLogit } from "@/lib/experiment/models";
import { toModelRow } from "@/lib/experiment/features";
import { COMMISSION_RT, pointValue, slipPoints } from "@/lib/experiment/policy";
import { pastEmbargo, predictProba } from "@/scripts/engine/winprob";
import type { EvalRow } from "@/lib/experiment/evaluate";
import type { Decision, ExpSide, ExpSymbol } from "@/lib/experiment/types";
import { PAYOFF, RULE_HASH } from "./rules";

export type ExitPlan = "bracket" | "other" | "unknown";
interface Setup {
  plan: ExitPlan; symbol: ExpSymbol; side: ExpSide; current: boolean;
  price: number | null; target: number | null; stop: number; at: number;
}

export function payoff(s: Setup, p: number, average: boolean) {
  const fallback = (reason: string) => ({ take: average, reason, win: null, loss: null });
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new Error("Invalid probability");
  if (s.plan !== "bracket") return fallback("nonbinary-or-unknown");
  if (!s.current || s.price === null) return fallback("stale-or-missing");
  if (s.target === null) return fallback("no-target");
  const d = direction(s.side);
  if (![s.price, s.target, s.stop, s.at].every(v => Number.isFinite(v) && v > 0)
    || d * (s.target - s.price) <= 0 || d * (s.price - s.stop) <= 0) return fallback("invalid-bracket");
  const unit = pointValue(s.symbol), slip = slipPoints(s.symbol, s.at);
  // Reference is a close, not a slipped fill. The resting target pays no exit slip.
  const win = (d * (s.target - s.price) - slip) * unit - COMMISSION_RT;
  const loss = (d * (s.price - s.stop) + 2 * slip) * unit + COMMISSION_RT;
  if (!(win > 0 && loss > 0)) return fallback("nonbinary-net");
  // The equivalent break-even ratio makes equality a skip even at a floating-point tie.
  return { take: p > loss / (win + loss), reason: null, win, loss };
}

export interface Settled extends EvalRow { availableAt: number }

export function fitBefore(rows: readonly Settled[], start: number, firstSession: string) {
  const earlier = rows.filter(r => r.session < firstSession && r.decidedAt < start);
  const train = earlier.filter(r => {
    const available = Math.max(r.exitTs, r.availableAt);
    return available < start && pastEmbargo(available, start);
  });
  const coverage = { train: train.length, purged: earlier.length - train.length, start, firstSession };
  if (train.length < PAYOFF.prereg.gates.minTrainRows) return { coverage, trained: null };
  const fit = fitLogit(PAYOFF.spec, train.map(r => ({
    features: r.features, win: r.win, net: r.net, sessionKey: r.session,
  })));
  const base = train.reduce((s, r) => s + r.win, 0) / train.length;
  return { coverage, trained: { fit, base, trainingHash: stableHash({ train, fit, start, rule: RULE_HASH }) } };
}

export function forecast(d: Decision, plan: ExitPlan, model: { fit: FittedLogit; base: number; trainingHash: string }) {
  if (!d.features || d.featureVersion !== PAYOFF.featureVersion || d.infoCutoff > d.decidedAt
    || d.seenAt > d.decidedAt || d.idea.signalTs > d.infoCutoff || d.idea.exitTs !== null
    || d.snapshotHash !== stableHash({ idea: d.idea, features: d.features })) throw new Error("Unverified decision inputs");
  const { fit, base, trainingHash } = model;
  const p = predictProba(fit.coefficients, featuresFor(PAYOFF.spec.featureSet, toModelRow(d.features), fit.normalizer));
  const average = p >= fit.tau;
  const e = d.idea.decisionEvidence;
  const choice = payoff({ plan, side: d.side, symbol: d.symbol, price: d.refPrice, stop: d.idea.stop,
    target: d.idea.target, at: d.decidedAt, current: e?.freshness === "current" && e.priceAt === d.infoCutoff }, p, average);
  const frozen = { key: d.key, session: d.sessionKey, p, base, average, threshold: fit.tau, trainingHash,
    infoCutoff: d.infoCutoff, decidedAt: d.decidedAt, snapshot: d.snapshotHash, provenance: d.provenance, plan, ...choice };
  return Object.freeze({ ...frozen, hash: stableHash(frozen) });
}

export type Forecast = ReturnType<typeof forecast>;
