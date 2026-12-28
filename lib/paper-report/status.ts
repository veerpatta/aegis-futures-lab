import type { ExpOverview } from "@/lib/experiment/view";
import type { EngineRunRow } from "@/lib/neon/client";
import { tradingDayKey } from "@/lib/time/ny";
import { inEntryWindow } from "@/lib/time/session";
import { STALE_BAR_AGE_MIN } from "@/lib/signals/freshness";
import { DEADLINE, GRACE, MIN, covers, exchange, intended, slots, stamp, validWindow, type Window } from "./slots";
import type { BotMood } from "@/lib/plain/companion";

export interface PublicCheck {
  campaign: string; slot: number; build: string; published: number; finished: number;
  engine: number; cutoff: number; mes: number; mnq: number; settlement: number;
}
type Observed = { days:7|28; verified:number; late:number; failed:number; replay:number; duplicates:number };
export type SlotReport = {
  asOf: number; build: string; window: Window | null; paused: boolean;
  verifiedSlot: number | null; watchSlot: number | null; incident: boolean | null;
  failedStage: "source" | "market" | "publish" | "learner" | "forward" | "delivery" | "unknown" | null;
  verifiedAt?: number | null;
  observations?: Observed[];
  coverage?: { days: 7 | 28; due: number; verified: number; outside: number | null; missing?:number; failed?:number; replay?:number; duplicates?:number; late?:number }[];
};
export interface StatusInput {
  now: number | null; overview: ExpOverview | null; engine: EngineRunRow | null; proof: PublicCheck | null;
  schedule: SlotReport | null; online: boolean; failed: boolean; loading: boolean; cached: boolean;
  componentFailed: boolean;
}
type Tick = { scheduled_at: string; trigger: string; code_sha: string; finished_at: string; publication: string; status: string };
type Batch = { id: string; source_sha: string; published_at: string; watermarks: Record<string, unknown> };
type Pair = { MES?: number; MNQ?: number };

const hash = (s: string) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const bar = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value % 300 === 0;

/** The public chain establishes a completed check, never the control window
 * or the private atomic receipt. The overview's last_success includes skips. */
export function publicCheck(o: ExpOverview, engine: EngineRunRow | null, run?: Tick, batch?: Batch): PublicCheck | null {
  const tick = o.last_runs.tick, c = tick?.counts, account = o.account;
  if (!run || !batch || !engine || !account || !c || tick?.status !== "ok" || run.status !== "ok" ||
      engine.status !== "ok" || engine.source !== "cloudflare" || run.trigger !== engine.source ||
      run.publication !== "engine:" + engine.id || c.publication !== run.publication ||
      batch.id !== run.publication || !hash(run.code_sha) || batch.source_sha !== run.code_sha) return null;
  const slot = stamp(run.scheduled_at), finished = stamp(run.finished_at), published = stamp(batch.published_at);
  const ran = stamp(engine.ran_at), started = stamp(tick.started_at), last = stamp(account.last_ok_tick_at);
  if (!slot || !intended(slot) || !ran || !started || !finished || !published || !last ||
      ran < slot || ran > published || published > started || started > finished || finished > slot + DEADLINE ||
      Math.abs(last - started) > 2 || finished !== stamp(tick.finished_at)) return null;
  const available = c.sourceAvailable as Pair | undefined, ready = c.sourceReady as Pair | undefined;
  const w = batch.watermarks, observed = w?.available as Pair | undefined;
  const mes = available?.MES, mnq = available?.MNQ, settlement = c.sourceSettlementSeconds;
  if (!bar(mes) || !bar(mnq) || Math.max(mes, mnq) > published || !bar(settlement) || settlement !== w?.settlementSeconds ||
      mes !== observed?.MES || mnq !== observed?.MNQ || ready?.MES !== mes - settlement ||
      ready?.MNQ !== mnq - settlement || w.MES !== ready.MES || w.MNQ !== ready.MNQ ||
      !bar(c.dataAsOf) || stamp(account.data_as_of) !== c.dataAsOf || c.dataAsOf > Math.min(ready.MES, ready.MNQ) ||
      c.backlog !== 0 || account.backlog_count !== 0) return null;
  return { campaign: o.experiment.id, slot, engine: engine.id, build: run.code_sha, published, finished, mes, mnq,
    settlement, cutoff: c.dataAsOf };
}

const missed = { unknown:"The latest check did not finish correctly.", source: "The price check failed.", market: "Both markets could not be confirmed.",
  publish: "Prices did not reach the learner.", learner: "The learner did not finish.",
  forward: "The separate comparison failed.", delivery: "The alert could not be delivered." };
export function safeSchedule(s: SlotReport | null, now: number): SlotReport | null {
  if (!s) return null;
  const validSlot = (x: number | null) => x === null || (intended(x) && x <= s.asOf);
  if (!hash(s.build) || !Number.isFinite(s.asOf) || now < s.asOf || now - s.asOf > 120 ||
      typeof s.paused !== "boolean" || (!s.paused && !s.window) ||
      (s.window !== null && (!s.window || !validWindow(s.window))) ||
      !validSlot(s.verifiedSlot) || !validSlot(s.watchSlot) ||
      !(s.incident === null || typeof s.incident === "boolean") ||
      (s.failedStage !== null && !Object.hasOwn(missed, s.failedStage))) return null;
  const count=(x:unknown)=>Number.isSafeInteger(x) && Number(x)>=0;
  if (s.verifiedAt!=null && (!s.verifiedSlot || !Number.isFinite(s.verifiedAt) || s.verifiedAt<s.verifiedSlot ||
      s.verifiedAt>s.asOf+1 || s.verifiedAt>s.verifiedSlot+DEADLINE)) return null;
  if (s.observations!==undefined && (!Array.isArray(s.observations) || s.observations.length!==2 ||
    s.observations.some((o,i)=>!o || o.days!==[7,28][i] ||
      ![o.verified,o.late,o.failed,o.replay,o.duplicates].every(count) || o.late>o.verified))) return null;
  if (s.coverage !== undefined && (!Array.isArray(s.coverage) || s.coverage.length > 2 ||
      new Set(s.coverage.map(c => c?.days)).size !== s.coverage.length ||
      s.coverage.some(c => !c || ![7, 28].includes(c.days) || !Number.isSafeInteger(c.due) ||
        !Number.isSafeInteger(c.verified) || c.verified < 0 || c.verified > c.due ||
        [c.missing,c.failed,c.late,c.duplicates,c.replay].some(n=>n!==undefined && !count(n)) ||
        (c.late??0)>c.verified || c.verified+(c.missing??0)+(c.failed??0)+(c.replay??0)>c.due ||
        !(c.outside === null || (Number.isSafeInteger(c.outside) && c.outside >= 0))))) return null;
  return s;
}

export type PaperStatus = ReturnType<typeof paperStatus>;
export function paperStatus(input: StatusInput) {
  const { now, overview: o, engine, online, failed, loading, cached } = input;
  const a = o?.account, tick = o?.last_runs.tick, c = tick?.counts;
  const proof = input.proof && now && input.proof.campaign === o?.experiment.id &&
    input.proof.finished === stamp(tick?.finished_at) && input.proof.engine === engine?.id &&
    input.proof.finished <= now ? input.proof : null;
  const s = now && online && !failed && !cached && !loading ? safeSchedule(input.schedule, now) : null;
  const w = s && !s.paused && o?.account && o.experiment.mode === "live" ? s.window : null;
  const eligible = w ? slots(w.start, w.end).filter(t => covers(w, t) && exchange(t) === "open") : [];
  const next = now ? eligible.find(t => t > now) ?? null : null;
  const due = now ? eligible.filter(t => t <= now).at(-1) : undefined;
  const matched = !!proof && !!s && o?.experiment.mode === "live" && proof.slot === s.verifiedSlot &&
    proof.build === s.build && proof.finished <= s.asOf && (!w || proof.slot < w.end);
  const verified = matched && s.incident === false && s.failedStage === null &&
    s.watchSlot === proof.slot && s.asOf >= proof.slot + GRACE;
  const result = (key: string, title: string, detail: string, mood: BotMood = "resting", moving = false) =>
    ({ key, title, detail, mood, moving, proof, verified, schedule: s, next });
  if (!online) return result("offline", "Offline for now", o ? "Saved figures only. Reconnect to check for new results." : "Reconnect to read the account.", "offline");
  if (failed) return result("failure", "Update unavailable", "The latest check could not be read. Any saved figures may be old.", "attention");
  if (loading || !now || cached) return result("loading", "Status unknown", cached ? "Showing saved figures while checking." : "Checking the account and prices.", "loading");
  if (!o) return result("empty", "No practice run found", "The account has no current record. Review the setup in Learn.");
  if (!a) return result("unknown", "Status unknown", "Account figures are missing.");
  if (o.experiment.mode === "synthetic") return result("demo", "Test data only", "These examples cannot count as market evidence.");
  if (o.experiment.status === "locked" || a.locked_at)
    return result("lock", "Practice account locked", "The loss limit from the previous high was reached. New trades are blocked.", "attention");
  if (o.experiment.status === "paused" || o.experiment.status === "stopped")
    return result("paused", "Practice run paused", "New trades are off. See Learn for the last recorded change.");
  const haltedToday = a.day_halted && a.day_key === tradingDayKey(now);
  if (haltedToday || (o.risk && a.open_risk >= o.risk.totalOpenRisk))
    return result("limit", "Risk limit reached", haltedToday ? "No more entries this trading day." : "Open trades already use the available risk.");
  if (o.quota_level === "essential") return result("quota", "Usage limit reached", "Optional work is paused. Check the last recorded jobs.");
  if (s?.paused) return result("paused", "Scheduled checks paused", s.incident || s.failedStage ?
    "Checks are off. The last problem still needs review." : "No test window is currently enabled. Prices will age while checks are off.");
  if (s?.failedStage || s?.incident) return result("incident", "A check needs attention", s.failedStage ? missed[s.failedStage] : "The independent check found a problem. Recovery has not been confirmed.", "attention");

  if (w && now < w.start) return result("upcoming", "Between test windows", "Waiting for the next approved check.");
  if (w && now >= w.end) return result("expired", "Test window ended", "No further check is authorized by this window.");
  if (engine?.status === "error" || tick?.status === "error" || input.componentFailed || tick?.status === "partial")
    return result("fault", "A check needs attention", engine?.status === "error" ? missed.source : input.componentFailed ? "Part of the engine check failed." : missed.learner, "attention");
  for (const job of [o.last_runs.learn, o.last_runs.review]) {
    if (job?.status !== "running") continue;
    const started = stamp(job.started_at);
    if (!started || started > now || now - started > 30 * MIN)
      return result("job", "Waiting for a report", "A learning job has not reported back recently. Its progress is unknown.", "attention");
  }
  const session = exchange(now);
  if (session === "unknown") return result("unknown", "Calendar unverified", "Exchange hours need checking.");
  if (session !== "open") return result("closed", session === "reopening" ? "Waiting for delayed prices" : "Market closed",
    ({ weekend: "Weekend break.", holiday: "Exchange holiday.", early: "The market closed early.", break: "Daily market break.",
       reopening: "The market just reopened. The first settled prices take time." })[session]);
  if (due && (!matched || proof?.slot !== due)) {
    if (now >= due + DEADLINE) return result("missing", "Check not confirmed", "An approved slot ended without a verified result.", "attention");
    return result("waiting", now >= due + GRACE ? "Check is late" : "Waiting for a result", "A scheduled start alone does not confirm completion.");
  }
  if (tick?.status === "skipped") return result("skipped", "Check skipped", "No new learner result was confirmed.");
  if (a.backlog_count || c?.backlog) return result("backlog", "Catching up", "Earlier prices are still being processed. Replay stays separate.");
  const available = c?.sourceAvailable as Pair | undefined;
  if (available && (!bar(available.MES) || !bar(available.MNQ))) return result("partial", "One market is missing", "Both delayed price feeds are needed.");
  const feeds = c?.freshness as { MES?: string; MNQ?: string } | undefined;
  const states = [feeds?.MES, feeds?.MNQ];
  if (feeds && states.some(v => !v || !["current","delayed","stale"].includes(v)))
    return result("partial", "One market is missing", "Both delayed price feeds are needed.");
  const ages = (["MES", "MNQ"] as const).map(k => now - (available?.[k] ?? NaN));
  const old = states.includes("stale") || a.stale_symbols?.length || a.unpriced_positions || ages.some(age => age > STALE_BAR_AGE_MIN * MIN) ||
    (stamp(a.last_ok_tick_at) !== null && now - stamp(a.last_ok_tick_at)! > 45 * MIN);
  if (old) return result("stale", s ? "Prices are out of date" : "Schedule unverified",
    s ? "The last account figures may be old. A new check is needed." :
      "Prices are out of date. Checks may be paused. The website cannot confirm another start.", "attention");
  if (!proof || !matched || !w || due !== proof.slot) return result("unknown", "Schedule unverified",
    proof ? "A check completed. The next approved check is unknown." : "There is no matching receipt for the latest price and learner check.");
  if (!verified)
    return result("watch", "Waiting for independent confirmation", "The price check and learner finished. The monitor has not confirmed this slot.");
  if (proof.finished > proof.slot + GRACE) return result("late", "Check finished late", "The result arrived after the monitor was due.");
  if (states.includes("delayed") || ages.some(a => a > 20 * MIN)) return result("delay", "Prices are delayed", "The feed is running behind its usual delay.");
  if (!feeds || !Number.isInteger(c?.bars) || Number(c?.bars) < 1 || c?.dataAsOf !== Math.min(proof.mes, proof.mnq) - proof.settlement)
    return result("replay", "No fresh advance confirmed", "Older prices alone cannot confirm a new setup check.");
  if (o.open_positions.length) return result("open", "Following virtual trades", "The last completed check recorded an open or pending trade.", "managing", true);
  if (!inEntryWindow(now)) return result("hours", "Outside entry hours", "The market is open, but the rules do not allow an entry now.");
  if (c?.decisions === 0 && c.taken === 0)
    return result("quiet", "No new learner decision", "Both feeds were checked. The learner recorded no new decision in this check.");
  if (c?.taken === 0 && typeof c.decisions === "number" && c.decisions > 0)
    return result("skip", "Ideas skipped", "Open the last decision for the saved reason.");
  return result("checked", "Check completed", "Both markets and the learner reported for this slot.", "watching", true);
}
