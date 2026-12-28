import type { ExpOverview } from "@/lib/experiment/view";

export const cents = (dollars: number) => Math.round(dollars * 100);
export function tails(t: ExpOverview["campaign_totals"], best: number[], worst: number[], n: number | null) {
  if (!t || n !== t.closed || !Number.isSafeInteger(n) || n < 1 || !Number.isFinite(t.net) ||
      [best, worst].some(side => side.length !== Math.min(n, 5) || !side.every(Number.isFinite)) ||
      best.some((x, i) => i > 0 && x > best[i-1]) || worst.some((x, i) => i > 0 && x < worst[i-1])) return null;
  const sum = (xs: number[]) => xs.reduce((s, x) => s + cents(x), 0);
  const top = sum(best), bottom = sum(worst), net = cents(t.net);
  // For small runs the tails overlap. Otherwise every omitted result must
  // lie between the two inner endpoints, even when the totals look plausible.
  const middle = n - best.length - worst.length;
  if (middle < 0) {
    const overlap = best.slice(middle).reverse();
    if (overlap.some((x, i) => cents(x) !== cents(worst[worst.length + middle + i])) ||
        top + bottom - sum(overlap) !== net) return null;
  } else {
    const lo = cents(worst.at(-1)!), hi = cents(best.at(-1)!);
    if (lo > hi || net - top - bottom < middle * lo || net - top - bottom > middle * hi) return null;
  }
  return { size: best.length, top: top / 100, bottom: bottom / 100,
    withoutTop: (net - top) / 100, withoutBottom: (net - bottom) / 100, rest: n - best.length };
}

// Only use the saved model identity. A pass can still fail another gate.
export function activeRule(o: ExpOverview | null) {
  if (!o?.model || o.experiment.mode === "synthetic") return "No confirmed rule for this account.";
  if (o.model.kind === "take_all") return "No new rule has taken over. The original rule takes each eligible idea within the limits.";
  if (o.model.kind === "logit") return "A statistical filter is in charge. See its adoption record in Learn.";
  return "The active rule could not be checked.";
}
