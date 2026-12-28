import { DEADLINE, GRACE, slotAt } from "./slots";

export type WindowVars = { CANARY_START?: string; CANARY_END?: string };
export type Window = { start: number; end: number };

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
  if (end - start < DEADLINE || end - start > 120 * 60000 || !slotAt(start) || !slotAt(end - DEADLINE))
    throw Error("Invalid canary window");
  const due = scheduled - (monitor ? GRACE : 0);
  if (now < start || now >= end || scheduled > now || due < start || due + DEADLINE > end) return null;
  return { start, end };
}
