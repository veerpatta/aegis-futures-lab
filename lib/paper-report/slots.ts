/* Read-only reconstruction of the intended UTC minutes. Never schedule work
   from here. Compare scheduler/slots.ts at f746c63 and the later ae7d789. */
import { earlyCloseMinuteNy, holidayFor, MARKET_HOLIDAYS } from "@/lib/market/holidays";
import { nyMeta, tradingDayKey } from "@/lib/time/ny";

export const MIN = 60, DEADLINE = 10 * MIN, GRACE = 4 * MIN;
export type Window = { start: number; end: number }; // seconds, end exclusive
export const stamp = (x?: string | null) => {
  const t = typeof x === "string" ? Date.parse(x) / 1000 : NaN;
  return Number.isFinite(t) ? t : null;
};

export function exchange(t: number) {
  const ny = nyMeta(t), day = tradingDayKey(t);
  if (!MARKET_HOLIDAYS.some(h => h.date.slice(0, 4) === day.slice(0, 4))) return "unknown";
  if (ny.weekday === "Sat" || (ny.weekday === "Sun" && ny.minutes < 1080) ||
      (ny.weekday === "Fri" && ny.minutes >= 1020)) return "weekend";
  if (holidayFor(day)?.kind === "closed") return "holiday";
  const early = earlyCloseMinuteNy(ny.dateKey);
  if (early !== null && ny.minutes >= early && (ny.minutes < 1080 || ny.weekday === "Fri")) return "early";
  if (ny.minutes >= 1020 && ny.minutes < 1080) return "break";
  if (ny.minutes >= 1080 && ny.minutes < 1110) return "reopening";
  return "open";
}

export function intended(t: number) {
  if (!Number.isSafeInteger(t) || t % MIN) return false;
  const d = new Date(t * 1000), day = d.getUTCDay(), h = d.getUTCHours(), m = d.getUTCMinutes();
  if (day === 0) return h >= 22 && m === 6;
  return day >= 1 && day <= 5 && (h >= 5 && h <= 21 ? m % 15 === 6 : m === 6);
}

export function slots(start: number, end: number): number[] {
  const result: number[] = [];
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start > 32 * 86400) return result;
  for (let t = Math.ceil((start - 360) / 900) * 900 + 360; t < end; t += 900)
    if (intended(t)) result.push(t);
  return result;
}

export const validWindow = (w: Window) => intended(w.start) && w.end - w.start >= DEADLINE &&
  w.end - w.start <= 7200 && intended(w.end - DEADLINE);
export const covers = (w: Window, t: number) => validWindow(w) && t >= w.start && t + DEADLINE <= w.end;

export type CheckedSlot = {
  slot: number; started: number; finished: number | null;
  state: "committed" | "skipped" | "failed" | "replay" | "duplicate" | "fenced" | "running";
  matched: boolean; bothPrices: boolean; advanced: boolean; settled: boolean; forward: boolean; stopped: boolean;
};
export type Coverage = { days: number; due: number; verified: number; late: number; missing: number;
  failed: number; replay: number; rests: number; outside: number; unconfirmed: number;
  duplicates: number; duplicateWrites: number; last: number | null };

/** An attested window is required for the denominator. The mutable current
 * control cannot establish a historical gap. Outside hours stay separate
 * when the operator can independently bound the history of authorization. */
export function coverage(days: 7 | 28, now: number, windows: Window[], attempts: CheckedSlot[], authorityKnownFrom: number | null) {
  const out: Coverage = { days, due: 0, verified: 0, late: 0, missing: 0, failed: 0, replay: 0, rests: 0,
    outside: 0, unconfirmed: 0, duplicates: 0, duplicateWrites: 0, last: null };
  const groups = new Map<number, CheckedSlot[]>();
  for (const a of attempts) groups.set(a.slot, [...(groups.get(a.slot) ?? []), a]);
  for (const t of slots(now - days * 86400, now + 1)) {
    const session = exchange(t);
    if (session === "unknown") { out.unconfirmed++; continue; }
    if (!windows.some(w => covers(w, t))) {
      if (session !== "open") out.rests++;
      else if (authorityKnownFrom !== null && t >= authorityKnownFrom) out.outside++;
      else out.unconfirmed++;
      continue;
    }
    const list = groups.get(t) ?? [];
    const writes = list.filter(a => a.state === "committed" || a.state === "skipped");
    out.duplicates += list.filter(a => a.state === "duplicate").length;
    out.duplicateWrites += Math.max(0, writes.length - 1);
    if (session === "holiday" || session === "weekend" || session === "early" || session === "break" || session === "reopening") {
      out.rests++;
      if (writes.length > 1 || list.some(a => a.state === "failed")) out.failed++;
      continue;
    }
    if (!writes.length && now < t + DEADLINE && !list.some(a => a.state === "failed")) continue;
    out.due++;
    const a = writes[0];
    if (!list.length) out.missing++;
    else if (!a && list.some(x => x.state === "replay")) out.replay++;
    else if (writes.length !== 1 || !a.matched || a.finished === null || !Number.isFinite(a.started) ||
        !Number.isFinite(a.finished) || a.started < t || a.finished < a.started || a.finished > Math.min(now, t + DEADLINE)) out.failed++;
    else if (a.stopped) { out.rests++; out.due--; }
    else if (a.state !== "committed" || !a.bothPrices || !a.forward) out.failed++;
    else if (!a.advanced || !a.settled) out.replay++;
    else {
      out.verified++;
      if (a.finished > t + GRACE) out.late++;
      out.last = a.finished;
    }
  }
  return out;
}
