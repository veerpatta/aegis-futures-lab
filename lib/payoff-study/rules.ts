// Source-only registration. No database, environment enablement, worker or route.
import { stableHash } from "@/lib/experiment/hash";
import { EXP_FEATURE_VERSION } from "@/lib/experiment/features";
import { COMMISSION_RT, COST_VERSION, EXP_RISK_V3, FRICTION } from "@/lib/experiment/policy";
import { PREREG_V3 } from "@/lib/experiment/prereg";
import { EMBARGO_DAYS } from "@/scripts/engine/winprob";

export const PAYOFF = Object.freeze({
  id: "paper-setup-payoff-20261228-v1",
  version: 1, state: "offline-only", collect: false, promote: false,
  series: ["MES", "MNQ"], featureVersion: EXP_FEATURE_VERSION,
  // First registered specification in registration order. Never rank by its results.
  spec: Object.freeze({ featureSet: "v2" as const, windowSessions: null, l2: 0.1 }),
  variants: 1, family: ["native-c1", "native-c2", "native-c3", "setup-payoff-v1"],
  controls: ["take-all", "no-trade", "session-matched-random", "same-probability-training-average"],
  inputs: ["frozen features", "reference close", "stop", "target", "side", "point value", "decision-time slip", "round-trip fee"],
  hypothesis: "p * net target - (1-p) * absolute net stop > 0 per contract",
  unsupported: "Use average cutoff when the known exit plan is nonbinary, a target is missing or price is stale. Never inspect eventual exit.",
  costs: { version: COST_VERSION, roundTrip: COMMISSION_RT, friction: FRICTION, slip: "entry and stop only" },
  sample: "one immutable decision per idea, complete NY sessions, closed standalone with positive quantity, gaps and timeouts included",
  purge: "later of final availability and exit", embargoTradingDays: EMBARGO_DAYS,
  reliability: { width: 0.1, minimum: 10 },
  schedule: "Sundays 07:05 UTC after separate registration. First possible 2027-01-03. Never backdate.",
  archiveOn: ["revised inputs", "duplicate", "control mismatch", "leakage", "failed review", "expired shadow"],
  evidence: "Only future timely decisions after authorized registration. Pre-existing history is development only.",
  prereg: PREREG_V3, risk: EXP_RISK_V3,
} as const);

export const RULE_HASH = stableHash(PAYOFF);
