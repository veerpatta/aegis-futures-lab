import type { Issue, Reading } from "@/lib/session-strength/model";

export const problem: Record<Issue, string> = {
  warming: "Waiting for the first five minutes",
  missing: "Waiting for prices",
  gap: "Missing candles",
  roll: "Contract change",
  late: "Prices are too old",
  closed: "Session closed",
  closing: "Waiting for final prices",
  revision: "Prices disagree",
};
export const priceText = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const moveText = (v: number) => (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(2);
export function scoreText(v: number | null) {
  if (v === null) return "—";
  if (v !== 0 && Math.abs(v) < 0.005) return (v < 0 ? "−" : "+") + "<0.01×";
  return moveText(v) + "×";
}
export function compareScores(a: number | null, b: number | null) {
  if (a === null || b === null) return null;
  if (!a || !b) return "Mixed";
  if (a * b < 0) return "Split";
  return a > 0 ? "Both rising" : "Both falling";
}
export function explainMove(r: Reading) {
  if (Math.max(r.up, r.down) <= 2 * Math.min(r.up, r.down))
    return "Neither side moved more than twice as far as the other.";
  if ((r.up - r.down) * r.move <= 0) return "The close returned to the open or crossed to the weaker side.";
  return r.move > 0
    ? "The rise was more than twice the dip below the open."
    : "The fall was more than twice the rise above the open.";
}
