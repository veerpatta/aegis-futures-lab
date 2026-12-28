import { DEADLINE, GRACE, MINUTE, slotAt } from "./slots";

export type WindowVars = { CANARY_START?: string; CANARY_END?: string };
export type Window = { start: number; end: number };

// Cloudflare supplies Unix milliseconds, sometimes partway into the cron
// minute. Check the raw value before removing only its 0..59,999 ms offset.
// Never round to a nearby cron or derive the slot from the wall clock.
export function scheduledMinute(raw: number, now: number): number | null {
  if (!Number.isSafeInteger(raw) || raw < 1e12 || raw >= 1e13 ||
      !Number.isSafeInteger(now) || raw > now) return null;
  return raw - raw % MINUTE;
}

// This revision deliberately has no evergreen switch. Configure the same two
// UTC bounds on both Workers and the control row. The entire final slot,
// including its four-minute check, fits before the exclusive end.
export function utc(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/.test(value)) throw Error("Invalid UTC timer");
  const ms = Date.parse(value);
  if (!Number.isSafeInteger(ms) || new Date(ms).toISOString() !== value.replace("Z", ".000Z")) throw Error("Invalid UTC timer");
  return ms;
}
export function windowFor(env: WindowVars, scheduled: number, monitor: boolean, now = Date.now()): Window | null {
  const start = utc(env.CANARY_START), end = utc(env.CANARY_END);
  if (end - start < DEADLINE || end - start > 24 * 60 * MINUTE || !slotAt(start) || !slotAt(end - DEADLINE))
    throw Error("Invalid canary window");
  const due = scheduled - (monitor ? GRACE : 0);
  if (!Number.isSafeInteger(scheduled) || scheduled % MINUTE || now < start || now >= end ||
      scheduled > now || due < start || due + DEADLINE > end || now >= due + DEADLINE) return null;
  return { start, end };
}
