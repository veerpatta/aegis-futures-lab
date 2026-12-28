import { stableHash } from "@/lib/experiment/hash";
import { PAYOFF, RULE_HASH } from "@/lib/payoff-study/rules";

// A separate prospective question. Never inserted into the running campaign.
export const QUESTION=Object.freeze({
  id:"offline-confidence-20261228-v1", created:"2026-12-28T17:39:00Z", parent:RULE_HASH,
  reason:"Small training sets can give extreme probabilities. Does moving a fifth of each forecast back toward the training win rate help?",
  variant:"0.8 * p + 0.2 * past win rate, unchanged payoff threshold and average fallback",
  inputs:"Same as parent. Only complete sessions, frozen features and settled labels available before the embargo.",
  family:Object.freeze([...PAYOFF.family,"confidence-v1"]), controls:Object.freeze([...PAYOFF.controls,PAYOFF.id]),
  minimum:PAYOFF.prereg.gates, schedule:"One development run per pin. Unseen review Sundays 07:05 UTC after approval, earliest 2027-01-03.",
  reject:"Any registered failure, no positive lower bound over parent, worse calibration or nonpositive net after removing the best winner.",
  retire:"First failed scheduled review, any revised input, integrity failure or end of authorized period. Never retune or recycle.",
  evidence:"Only approved, registered, timely unseen decisions qualify. Historical and generated rows cannot pass.",
  collect:false, promote:false
} as const);
export const definition=stableHash(QUESTION);
