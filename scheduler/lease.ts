import { DEADLINE, MINUTE, intended } from "./slots";
import { utc, type Window } from "./window";

// Operator attestation, never a credential. Use provider counters through a
// settled cutoff, not the time the dashboard was opened. Account for the
// unmetered interval once, including any overlap with a previous lease.
export function reserveLease(raw: string | undefined, window: Window) {
  function refuse(): never { throw Error("Paper lease budget refused"); }
  let usage;
  try { usage = JSON.parse(raw ?? ""); } catch { return refuse(); }
  if (!usage || typeof usage !== "object" || usage.fixedCU !== 0.25 || usage.settled !== true) return refuse();
  const { start, end } = window;
  const { cuSeconds, transferBytes, pairBytes, workersCpuMs, workersRequests } = usage;
  if (![cuSeconds, transferBytes, pairBytes, workersCpuMs, workersRequests].every(n => Number.isSafeInteger(n) && n >= 0)
      || pairBytes === 0) return refuse();
  let through;
  try {
    through = utc(usage.through);
    if (utc(usage.start) !== start || utc(usage.end) !== end) return refuse();
  } catch { return refuse(); }
  const until = end + 5 * MINUTE;
  if (through >= start || start - through > 120 * MINUTE || end <= start || end - start > 24 * 60 * MINUTE ||
      new Date(through).toISOString().slice(0,7) !== new Date(until).toISOString().slice(0,7)) return refuse();

  // Allow a pair already underway at cutoff, late delivery and a 25% duplicate
  // margin. Reserve the whole interval awake, plus one CU-hour and 250 MB
  // shared/lag headroom. Never bank estimated idle time to extend this lease.
  const pairs = [...intended(through - DEADLINE, end - DEADLINE)].length;
  const attempts = Math.ceil(pairs * 1.25);
  const compute = cuSeconds + Math.ceil((until - through) / 4000) + 3600;
  const transfer = transferBytes + attempts * Math.max(4_000_000, pairBytes) + 250_000_000;
  const cpu = workersCpuMs + attempts * 10500;
  const requests = workersRequests + 2 * attempts;
  if (!pairs || compute >= 90 * 3600 || transfer >= 4_000_000_000 || cpu >= 28_000_000 || requests >= 9_000_000)
    return refuse();
  return { pairs, attempts, compute, transfer, cpu, requests };
}
