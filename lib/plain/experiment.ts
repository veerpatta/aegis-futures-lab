/* The experimental learner, in plain words.

   "Virtual money" is the learner's single $10,000 pretend account. Its
   results stay separate from source ideas. Every place says VIRTUAL ONLY and,
   "delayed". Copy is rendered from the limits, never typed as numbers. */

import { EXP_RISK } from "@/lib/experiment/policy";
import type { ExecutionState, FreshnessState, LearningState, ExpTradeRow } from "@/lib/experiment/view";

/** A closed simulation is not necessarily an eligible learning example.
 * The dataset also checks its cutoff and counts each idea only once. */
type LearningOutcome = Pick<ExpTradeRow, "shadow_status" | "shadow_qty" | "shadow_net_per_contract" | "features" | "provenance">;
export function learningPracticeNet(row: Pick<LearningOutcome, "shadow_status" | "shadow_qty" | "shadow_net_per_contract">): number | null {
  if (row.shadow_status !== "closed" || row.shadow_qty == null || !Number.isFinite(row.shadow_qty) || row.shadow_qty < 1 || row.shadow_net_per_contract == null || !Number.isFinite(row.shadow_net_per_contract)) return null;
  return row.shadow_qty * row.shadow_net_per_contract;
}
export function learningOutcomeState(row: LearningOutcome): "waiting" | "excluded" | "unknown" | "ready" {
  if (row.shadow_status === "void") return "excluded";
  if (row.shadow_status == null || row.shadow_status === "pending" || row.shadow_status === "open") return "waiting";
  if (row.shadow_status !== "closed") return "unknown";
  if (row.shadow_qty == null || !Number.isFinite(row.shadow_qty)) return "unknown";
  if (row.shadow_qty < 1 || !row.features) return "excluded";
  if (row.shadow_net_per_contract == null || !Number.isFinite(row.shadow_net_per_contract)) return "unknown";
  return "ready";
}
export function learningOutcomeWords(row: LearningOutcome): string {
  if (row.shadow_status === "void") return "No fill was possible, so this result is not used for learning.";
  if (row.shadow_status == null || row.shadow_status === "pending" || row.shadow_status === "open") return "The practice result is not finished yet.";
  if (row.shadow_status !== "closed") return "The saved practice status is unknown.";
  if (row.shadow_qty == null || !Number.isFinite(row.shadow_qty)) return "The saved contract size is missing, so learning eligibility is unknown.";
  if (row.shadow_qty < 1) return "One contract was too risky, so this result is not used for learning.";
  if (!row.features) return "The saved idea details are missing, so this result is not used for learning.";
  if (row.shadow_net_per_contract == null || !Number.isFinite(row.shadow_net_per_contract)) return "The saved result is incomplete, so learning eligibility is unknown.";
  return `This result can be considered at the next learning check, which counts each idea once.${row.provenance === "prospective" ? "" : " This is not fresh evidence."}`;
}
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export const EXP_NAME = "Experimental learner";
export const EXP_BADGE = "Virtual only";
export const EXP_BADGE_LONG = "Virtual only — one pretend account, separate from research results and your journal";

const SKIPS: Record<string, string> = {
  "model-skip": "its current model said the odds were not good enough",
  "risk-budget": `one contract would risk more than ${usd(EXP_RISK.riskPerTrade)}`,
  "open-risk": `not enough room remained under the ${usd(EXP_RISK.totalOpenRisk)} open-risk limit for one contract`,
  "daily-loss": `the remaining daily loss allowance could not cover another trade (limit ${usd(EXP_RISK.dailyLoss)})`,
  locked: `the campaign stopped after losing ${usd(EXP_RISK.maxDrawdown)} from its best`,
  paused: "the learner was paused",
  "stale-data": "prices were not fresh enough to trade on",
  "stop-too-small": `the stop was closer than ${EXP_RISK.minStopPoints} points`,
  "stop-breached": "price had already passed the stop",
  "target-passed": "price had already reached the target",
  "idea-closed": "the idea had already finished by the time it was seen",
  "session-over": "the session's entry window had closed",
  "no-risk": "its risk could not be worked out",
  "model-invalid": "the model gave an unusable answer",
  quota: "free service limits were nearly used",
  "late-source": "this idea was published after that market period had already been processed",
};

/** `limits` are the decision's saved limits when known: a v3 campaign's one-contract
    exception makes its risk-budget skips mean "more than $150", not "more than $100". */
export function skipWords(reason: string, limits?: { singleContractMax?: number } | null): string {
  if (reason === "risk-budget" && limits?.singleContractMax) return `Skipped: one contract would risk more than ${usd(limits.singleContractMax)}`;
  return SKIPS[reason] ? `Skipped: ${SKIPS[reason]}` : `Skipped: reason not recognised (${reason || "not recorded"})`;
}

/** The summary has no right to substitute current or default limits for an
 * old decision. Saved numbers, when available, go through the masked detail. */
export function savedReason(reason: string): string {
  const risk: Record<string, string> = {
    "risk-budget": "one contract exceeded the trade limit",
    "open-risk": "too little room remained under the open risk limit",
    "daily-loss": "the remaining daily loss allowance could not cover this trade",
    locked: "the loss limit from the previous high had been reached",
    "stop-too-small": "the stop was too close",
  };
  return Object.hasOwn(risk, reason) ? risk[reason] :
    Object.hasOwn(SKIPS, reason) ? SKIPS[reason] : "no recognized reason was saved";
}

/** Only saved values; never today's balance as yesterday's explanation. */
export function decisionExplanation(row: Pick<ExpTradeRow, "reason" | "p_win" | "threshold" | "ref_price" | "idea">, cash: (n: number) => string): string[] {
  const valid = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const saved = row.idea?.decisionEvidence;
  const e = saved?.version === 1 && saved.limits && [saved.openRisk, saved.openRoom, saved.dailyPnl, saved.dayRoom, saved.drawdown, saved.budget, saved.limits.riskPerTrade, saved.limits.totalOpenRisk, saved.limits.dailyLoss, saved.limits.maxDrawdown, saved.limits.minStopPoints].every(valid) ? saved : undefined;
  if (row.reason === "model-skip") return valid(row.p_win) && valid(row.threshold)
    ? [`Model odds ${(row.p_win * 100).toFixed(1)}%; required ${(row.threshold * 100).toFixed(1)}%.`]
    : ["The model odds or required threshold were not recorded."];
  if (row.reason === "stop-breached" || row.reason === "target-passed") return valid(row.ref_price) && row.idea
    ? [`Price ${row.ref_price.toFixed(2)}; stop ${row.idea.stop.toFixed(2)}${row.idea.target == null ? "" : `; target ${row.idea.target.toFixed(2)}`}.`]
    : ["The comparison price was not recorded."];
  if (row.reason === "stop-too-small" && valid(row.ref_price) && row.idea)
    return [`Stop distance ${Math.abs(row.ref_price - row.idea.stop).toFixed(2)} points; minimum ${e?.limits?.minStopPoints ?? EXP_RISK.minStopPoints} points.`];
  if (row.reason === "session-over") return ["The idea was checked outside its permitted entry window; the normal window is 02:00-15:25 ET and ends earlier on short sessions."];
  if (row.reason === "late-source") return ["The idea arrived behind this market's completed simulation cursor. It is recorded without rewriting earlier fills or balances."];
  if (row.reason === "idea-closed") return ["The source had already recorded the idea's end before the learner could consider a new entry."];
  if (row.reason === "model-invalid") return ["The model did not return usable odds. A simulated trade requires a valid model answer."];
  if (!e || e.version !== 1) return ["The account values at this decision were not saved. Today's balance cannot explain an earlier skip."];
  const risk = valid(e.contractRisk) ? cash(e.contractRisk) : "not recorded";
  switch (row.reason) {
    case "risk-budget": return e.limits.singleContractMax
      ? [`One contract risk including costs: ${risk}; limit for a single contract ${cash(e.limits.singleContractMax)}.`]
      : [`One contract risk including costs: ${risk}; trade limit ${cash(e.limits.riskPerTrade)}.`];
    case "open-risk": return [`One contract needed ${risk}. Already open: ${cash(e.openRisk)}; room left: ${cash(e.openRoom)} of ${cash(e.limits.totalOpenRisk)}.`];
    case "daily-loss": return [`Session result: ${cash(e.dailyPnl)}; loss allowance left: ${cash(e.dayRoom)} of ${cash(e.limits.dailyLoss)}.`, e.dayHalted ? "Entries were halted for this session." : `One contract needed ${risk}; the remaining allowance was too small.`];
    case "locked": return [`Fall from the account's best: ${cash(e.drawdown)}; stop limit ${cash(e.limits.maxDrawdown)}.`];
    case "stale-data": return [`Price state at the decision: ${e.freshness}. A missing or unusable price prevents a simulated entry.`];
    case "paused": return [`Campaign state at the decision: ${e.campaignStatus}.`];
    case "quota": return [`Free service level at the decision: ${e.quota}.`];
    default: return [`Available risk budget: ${cash(e.budget)}. One contract risk: ${risk}.`];
  }
}

const EXITS: Record<string, string> = {
  stop: "Stopped out",
  target: "Reached its target",
  session: "Closed at the session's end",
  "session-late": "Closed at the next price after the session ended",
  "daily-loss": "Closed at the daily loss limit",
  drawdown: "Closed when the campaign stopped",
  "campaign-end": "Closed when the campaign ended",
};
export const exitWords = (reason: string | null) => (reason ? EXITS[reason] ?? reason : "Open now");

const CANCELS: Record<string, string> = {
  "stop-breached": "Not filled: the next price was already past the stop",
  "target-passed": "Not filled: the next price was already past the target",
  "stop-too-small": "Not filled: the stop ended up too close",
  "session-over": "Not filled: the session closed first",
  "risk-budget": "Not filled: the risk at the real price was over the limit",
};
export const cancelWords = (reason: string | null) => (reason ? CANCELS[reason] ?? "Not filled" : "Not filled");

export const PROVENANCE: Record<string, { label: string; note: string }> = {
  prospective: { label: "Timely", note: "Processed within the registered time limit on delayed prices. The review checks eligibility separately." },
  late: { label: "Caught up late", note: "Processed after the registered deadline. Kept separate from fresh evidence." },
  replay: { label: "Simulated on delayed prices", note: "Prices processed in market-time order. These are virtual fills, not orders placed at that time, and never count as fresh evidence." },
  synthetic: { label: "Synthetic", note: "Generated test prices. Proves the software works, not that anything makes money." },
};

export const EXECUTION_WORDS: Record<ExecutionState, string> = {
  starting: "Starting",
  scanning: "Watching the market",
  managing: "Managing trades",
  waiting: "Waiting",
  paused: "Paused",
  blocked: "Stopped",
  error: "Last check failed",
  unknown: "Status unknown",
};

export const LEARNING_WORDS: Record<LearningState, string> = {
  collecting: "Collecting results",
  training: "Training",
  evaluating: "Evaluating",
  "candidate-ready": "Candidate ready",
  accepted: "Change adopted",
  rejected: "Candidate rejected",
  inconclusive: "No proven gain yet",
  failed: "Learning problem",
};

export const FRESHNESS_WORDS: Record<FreshnessState, string> = {
  current: "Data current",
  delayed: "Data late",
  stale: "Data stale",
  offline: "Offline",
  unavailable: "No data",
};

export type Tone = "good" | "warn" | "bad" | "dim";
export const EXECUTION_TONE: Record<ExecutionState, Tone> = {
  starting: "dim", scanning: "good", managing: "good", waiting: "dim", paused: "warn", blocked: "bad", error: "bad", unknown: "warn",
};
export const LEARNING_TONE: Record<LearningState, Tone> = {
  collecting: "dim", training: "dim", evaluating: "dim", "candidate-ready": "warn", accepted: "good", rejected: "dim", inconclusive: "warn", failed: "bad",
};
export const FRESHNESS_TONE: Record<FreshnessState, Tone> = { current: "good", delayed: "warn", stale: "warn", offline: "warn", unavailable: "warn" };

/** Why a check failed, in plain words (codes from lib/experiment/evaluate.ts). */
export const CHECK_WORDS: Record<string, string> = {
  enoughOutcomes: "At least 150 finished trades it never trained on",
  beatsIncumbent: "Clearly better than the current model on the same ideas",
  beatsNoTrade: "Clearly better than not trading at all",
  beatsRandom: "Better than 95% of random picks on the same days",
  drawdownOk: `Worst likely fall under ${usd(EXP_RISK.maxDrawdown)}`,
  survivesDoubleCosts: "Still positive with costs doubled",
  betterCalibrated: "Its odds are better calibrated than the current model's",
  "numbers-invalid": "Its numbers could not be computed",
};

export const BLOCKER_WORDS: Record<string, string> = {
  "experiment-not-active": "the learner is not active",
  "current-review-not-passed": "this review did not pass",
  "too-few-new-outcomes": "fewer than 10 new finished trades since the last review",
  "needs-second-passing-review": "it needs a second passing review at least 6 days later",
  "fresh-sessions-short": "fewer than 20 fresh trading days since it was registered",
  "fresh-decisions-short": "fewer than 60 fresh ideas since it was registered",
  "fresh-no-gain": "no gain on fresh ideas",
  "fresh-not-positive": "not positive on fresh ideas",
};

export const VERDICT_WORDS: Record<string, { label: string; tone: Tone }> = {
  pass: { label: "Passed this review", tone: "good" },
  fail: { label: "Rejected", tone: "bad" },
  inconclusive: { label: "Inconclusive", tone: "warn" },
  invalid: { label: "Failed its checks", tone: "bad" },
};

export const VERSION_STATUS_WORDS: Record<string, string> = {
  registered: "Registered",
  shadowing: "Shadowing on fresh ideas",
  adopted: "In charge",
  rejected: "Rejected",
  inconclusive: "Inconclusive",
  invalid: "Failed its checks",
  retired: "Retired",
  rolled_back: "Rolled back",
};

const CHANGE_WORDS: Record<string, string> = {
  created: "Created",
  campaign_started: "Campaign started",
  paused: "Paused",
  resumed: "Resumed",
  locked: "Stopped by the drawdown limit",
  stopped: "Stopped",
  day_halted: "Daily loss limit reached",
  challenger_registered: "New version registered",
  challenger_invalid: "Version failed its checks",
  adopted: "Change adopted",
  rejected: "Version rejected",
  inconclusive: "Review inconclusive",
  retired: "Version retired",
  rolled_back: "Rolled back",
  quota_level: "Free limits level changed",
  rules_amended: "Rules amended",
};
export const changeWords = (kind: string) => CHANGE_WORDS[kind] ?? kind;

/** "Version 3" style names from stored ids (…:v1-take-all, …:2026-W41:c2). */
export function versionName(id: string | null | undefined): string {
  if (!id) return "—";
  if (id.endsWith(":v1-take-all")) return "v1 · take every idea";
  if (id.includes(":hist:")) return "Historical candidate";
  const m = id.match(/:(\d{4})-W(\d{2}):c(\d)$/);
  return m ? `Week ${Number(m[2])} · candidate ${m[3]}` : id.split(":").slice(1).join(":");
}

export function specWords(spec: { windowSessions?: number | null; featureSet?: string; l2?: number } | null | undefined): string {
  if (!spec || !spec.featureSet) return "Takes every eligible idea; the risk limits still apply.";
  const win = spec.windowSessions == null ? "all finished trades" : `the last ${spec.windowSessions} trading days`;
  const feats = spec.featureSet === "v2" ? "basic facts plus market context (range and VWAP distance)" : "basic facts about each idea";
  return `Learns from ${win}, using ${feats}. Skips ideas whose odds don't pay for their risk.`;
}

/** The limits sheet, one rule per line. */
/** The rules sheet, from the campaign's own stored limits (v3 adds one exception). */
export function expLimits(risk?: { singleContractMax?: number; capital?: number; riskPerTrade?: number; dailyLoss?: number; maxDrawdown?: number; totalOpenRisk?: number } | null): string[] {
  const limits = { ...EXP_RISK, ...risk };
  return [
    `Starts with ${usd(limits.capital)} of virtual money. Nothing here can place a real order.`,
    `The usual limit is ${usd(limits.riskPerTrade)} per trade. All open trades together may risk at most ${usd(limits.totalOpenRisk)}.`,
    ...(risk?.singleContractMax
      ? [`When a single contract alone risks more than ${usd(limits.riskPerTrade)} but no more than ${usd(risk.singleContractMax)}, it may take that one contract, still inside the open and daily limits.`]
      : []),
    `After losing ${usd(limits.dailyLoss)} in a day it closes everything and skips the rest of that day.`,
    `After losing ${usd(limits.maxDrawdown)} from its best it stops for good. A new campaign has to be registered, and earlier losses stay on record.`,
    "It never raises its risk after a loss, and a gap through a stop can lose more than planned.",
    "Fills happen on the next price after the decision, with costs on both sides. Stop and target in the same bar count as the stop.",
  ];
}
export const EXP_LIMITS: string[] = expLimits();

export const EXP_WHY =
  "The experimental learner simulates ideas in price-time order in one pretend account. It records fills, costs and skips under fixed limits. " +
  "Recorded timely decisions and replay are counted separately. A losing trade is not automatically a mistake.";

/** One-line take on an idea card: what the learner did with this idea. */
export function decisionLine(d: { action: string; reason: string; qty: number; position_status: string | null; net: number | null } | null, mask: (s: string) => string, money: (v: number) => string): string | null {
  if (!d) return null;
  if (d.action !== "take") return `Learner · Skipped because ${savedReason(d.reason)}`;
  if (d.position_status === "cancelled") return "Learner · order not filled";
  if (d.position_status === "pending_fill") return `Learner · requested ${d.qty} contract${d.qty === 1 ? "" : "s"} · waiting for a price`;
  const size = `took ${d.qty} contract${d.qty === 1 ? "" : "s"}`;
  if (d.position_status === "closed" && d.net !== null) return `Learner · ${size} · ${mask(money(d.net))}`;
  return `Learner · ${size} · open`;
}
