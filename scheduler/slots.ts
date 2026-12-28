import { nyMeta, tradingDayKey } from "@/lib/time/ny";
import { earlyCloseMinuteNy, holidayFor, MARKET_HOLIDAYS } from "@/lib/market/holidays";

export const MINUTE = 60_000;
export const GRACE = 4 * MINUTE;
export const DEADLINE = 10 * MINUTE;
export const CRONS = ["6,21,36,51 5-21 * * MON-FRI", "6 0-4,22-23 * * MON-FRI", "6 22-23 * * SUN"];
export const WATCH_CRONS = ["10,25,40,55 5-21 * * MON-FRI", "10 0-4,22-23 * * MON-FRI", "10 22-23 * * SUN"];

// Five-field Cloudflare UTC crons use named weekdays. Validate the timestamp too.
// A delayed event must never acquire the identity of a later slot.
export function slotAt(ms: number) {
  if (!Number.isSafeInteger(ms) || ms % MINUTE) return null;
  const d = new Date(ms), day = d.getUTCDay(), hour = d.getUTCHours(), m = d.getUTCMinutes();
  const index = day >= 1 && day <= 5 ? hour >= 5 && hour <= 21 ? 0 : 1 : day === 0 && hour >= 22 ? 2 : -1;
  if (index < 0 || (index === 0 ? m % 15 !== 6 : m !== 6)) return null;
  const sec = ms / 1000, ny = nyMeta(sec), tradingDay = tradingDayKey(sec);
  if (!MARKET_HOLIDAYS.some(h => h.date.slice(0, 4) === tradingDay.slice(0, 4))) {
    throw Error("Exchange calendar needs review");
  }
  const holiday = holidayFor(tradingDay)?.kind === "closed";
  const end = earlyCloseMinuteNy(ny.dateKey) ?? 17 * 60;
  // Include both Sunday hours in the audit. A delayed feed has no fresh
  // post-reopen bars at :06. Breaks still get their ordinary source pass.
  const preopen = ny.weekday === "Sun" && ny.minutes < 18 * 60;
  const open = !preopen && !(ny.weekday === "Fri" && ny.minutes >= end)
    && (ny.minutes < end || ny.minutes >= 18 * 60 + 30);
  return { ms, index, tradingDay, holiday, requireFresh: !holiday && open };
}
export type Slot = NonNullable<ReturnType<typeof slotAt>>;

export function* intended(from: number, until: number) {
  if (!Number.isFinite(from) || !Number.isFinite(until)) throw Error("Invalid UTC range");
  const stride = 15 * MINUTE;
  for (let t = Math.ceil((from - 6 * MINUTE) / stride) * stride + 6 * MINUTE; t <= until; t += stride) {
    const slot = slotAt(t);
    if (slot) yield slot;
  }
}

export type Receipt = {
  source: number;
  batch: string;
  tick: number;
  before: number | null;
  dataAsOf: number | null;
  stopped?: boolean;
  requiredThrough: number;
  backlog: number;
  forward: boolean;
  lab: "ok" | "off" | "failed";
  components: string[];
};
export type Observation = {
  slot: number;
  started: number;
  finished: number | null;
  state: "running" | "committed" | "skipped" | "failed" | "duplicate" | "replay" | "fenced";
  receipt?: Receipt | null;
  stage?: string;
};
export type Outcome = "on-time" | "late" | "replay" | "failed" | "expected-skip" | "missing";

export function reconcile(from: number, until: number, observed: Observation[]) {
  const groups = new Map<number, Observation[]>();
  for (const x of observed) {
    if (!groups.has(x.slot)) groups.set(x.slot, []);
    groups.get(x.slot)!.push(x);
  }
  const totals: Record<Outcome, number> = { "on-time": 0, late: 0, replay: 0, failed: 0, "expected-skip": 0, missing: 0 };
  let duplicateWrites = 0, duplicateAttempts = 0;
  const rows = Array.from(intended(from, until), slot => {
    const attempts = groups.get(slot.ms) ?? [];
    const writes = attempts.filter(a => a.state === "committed" || a.state === "skipped");
    const duplicates = Math.max(0, writes.length - 1);
    duplicateWrites += duplicates;
    duplicateAttempts += attempts.filter(a => a.state === "duplicate").length;
    const run = writes[0], r = run?.receipt;
    let result: Outcome;
    if (duplicates) result = "failed";
    else if (slot.holiday && !r) result = "expected-skip";
    else if (!attempts.length) result = "missing";
    else if (!run && attempts.some(a => a.state === "replay")) result = "replay";
    else if (!run || !run.finished || run.started < slot.ms || run.finished < run.started ||
      run.finished > slot.ms + DEADLINE || !r || !r.source || r.batch !== "engine:" + r.source ||
      !r.tick || !r.forward) result = "failed";
    else if (r.stopped) result = "expected-skip";
    else if (r.dataAsOf === null || !Number.isFinite(r.dataAsOf) || !Number.isFinite(r.requiredThrough) ||
      !Number.isSafeInteger(r.backlog) || r.backlog < 0 || (r.before !== null && r.dataAsOf < r.before)) result = "failed";
    else if (r.backlog > 0 || r.dataAsOf < r.requiredThrough) result = "replay";
    else result = run.finished <= slot.ms + GRACE ? "on-time" : "late";
    totals[result]++;
    return { slot: slot.ms, result, attempts: attempts.length, duplicateWrites: duplicates,
      started: run?.started ?? attempts[0]?.started ?? null, finished: run?.finished ?? null,
      components: r?.components ?? [], stage: run?.stage ?? attempts.at(-1)?.stage ?? null };
  });
  return { totals, duplicateAttempts, duplicateWrites, rows };
}

export type Incident = { slot: number; reason: string };
export function latestProblem(report: ReturnType<typeof reconcile>, previous: Incident | null) {
  const due = report.rows.filter(r => r.result !== "expected-skip");
  const latest = due.at(-1);
  if (!latest || (previous && latest.slot < previous.slot)) return previous;
  if (latest.result !== "on-time" && latest.result !== "late") {
    return { slot: latest.slot, reason: latest.result + (latest.stage ? " (" + latest.stage + ")" : "") };
  }
  const repeated = latest.components.filter(c => due.at(-2)?.components.includes(c));
  if (repeated.length) return { slot: latest.slot, reason: "repeated component failure " + repeated.join(", ") };
  return null;
}
