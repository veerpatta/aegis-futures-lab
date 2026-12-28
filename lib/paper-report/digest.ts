import type { ExpLearning, ExpOverview } from "@/lib/experiment/view";
import { finished, type RecordRow } from "./report";
import { stamp } from "./slots";

export const WEEK = 7 * 86400;
export const DIGEST_PATH = "/brain#weekly";
type ClosedRows = Pick<RecordRow, "exit_ts" | "net" | "provenance">[];
export function weeklyDigest(o: ExpOverview, d: ExpLearning | null, closed: ClosedRows | null, asOf: number) {
  // A rolling window uses market exit time. A later replay remains labelled.
  const inWeek = (t?: string | null) => {
    const at = stamp(t);
    return at !== null && at > asOf - WEEK && at <= asOf;
  };
  const recent = !closed || closed.some(r => !stamp(r.exit_ts)) ? null : closed.filter(r => inWeek(r.exit_ts));
  const results = recent && finished(recent);
  const timely = recent && finished(recent.filter(r => r.provenance === "prospective"));
  const replay = recent && finished(recent.filter(r => r.provenance === "replay"));
  const tick = o.last_runs.tick;
  const ran = tick?.status === "ok" && inWeek(tick.finished_at) && inWeek(o.account?.last_ok_tick_at) &&
    Number(tick.counts?.bars) > 0 && tick.counts?.backlog === 0;
  const linked = d?.experiment_id === o.experiment.id && d.active_version_id === o.model?.version_id;
  const changes = linked ? d.changes.filter(c => inWeek(c.created_at)) : [];
  const latest = changes.filter(c => ["adopted", "rolled_back"].includes(c.kind))
    .sort((a, b) => stamp(b.created_at)! - stamp(a.created_at)!)[0];
  const added = linked ? d.versions.filter(v => v.kind === "logit" && inWeek(v.registered_at)).length : null;
  const reviews = linked ? d.evaluations.filter(e => e.kind === "walk_forward" && inWeek(e.created_at)) : [];
  const verdict = !linked ? "Review data unavailable." :
    latest?.kind === "rolled_back" ? "A rule was rolled back." :
    latest?.kind === "adopted" && latest.to_version === d.active_version_id ? "A reviewed rule took over." :
    !reviews.length ? "No recorded comparison this week." :
    reviews.some(e => e.verdict === "pass") ? "One review passed. No change was adopted." :
    reviews.every(e => e.verdict === "fail") ? "No tested rule passed the required comparisons." :
    reviews.some(e => e.verdict === "invalid") ? "A comparison failed its data checks. No change confirmed." :
    "Not enough evidence to change the rule.";
  return { ran, results, timely, replay, verdict, added, changes, latest, reviews: linked ? reviews.length : null };
}

export function verdictLines(d: ReturnType<typeof weeklyDigest>, cash: (n: number) => string) {
  const r = d.results;
  return [
    ["Did it run?", d.ran ? "A learner check finished. Full-week coverage is separate." : "No completed price and learner check confirmed here."],
    ["Did it gain after costs?", !r ? "Results unavailable." : !r.n ? "No trades finished." :
      `${r.net < 0 ? "Down" : r.net > 0 ? "Up" : "Even"} · ${cash(r.net)} on ${r.n} finished trades. ${d.timely!.n} timely · ${d.replay!.n} replay · ${r.n - d.timely!.n - d.replay!.n} other.`],
    ["Did a new rule beat the old one?", d.verdict],
    ["What changed?", d.added === null ? "Version history unavailable." :
      `${d.added} new candidates and ${d.reviews} comparisons recorded. ${d.latest ? "The rule changed." : "No rule change recorded."}`],
    ["What happens next?", "Wait for approved checks and settled results. The next review still needs a confirmed start."],
  ] as const;
}
