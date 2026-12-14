import { describe, expect, it } from "vitest";
import {
  atClose,
  baseline,
  checkedBars,
  displayWindow,
  firstBlock,
  historyRange,
  minuteSession,
  repeated,
  shiftDay,
  strength,
  summary,
  veto,
  windowFor,
} from "@/lib/session-strength/model";
import { decisionWindow, reconstruct, type DecisionInput } from "@/lib/session-strength/decision";
import { practice } from "@/lib/session-strength/practice";
import { compareScores, scoreText } from "@/lib/plain/session-strength";
import { clockIn } from "@/lib/time/zones";

const { bars, base } = practice("MES", "recovery");
const day = base.day,
  { start, end } = windowFor(day);
const iso = (t: number) => new Date(t * 1000).toISOString();
const minutes = Array.from({ length: 361 }, (_, i) => ({
  open: 100,
  high: 103,
  low: 99,
  close: 102,
  time: start + 60 * i,
}));
const tape = Array.from({ length: 72 }, (_, i) => ({ ...minutes[i], time: start + 300 * i }));
const reading = { open: 100, up: 6, down: 3, move: 6, through: start + 300 };
const decision: DecisionInput = {
  symbol: "MES",
  session_key: day,
  provenance: "prospective",
  mode: "live",
  info_cutoff: iso(start + 28 * 300),
  decided_at: iso(start + 28 * 300),
  ref_price: 6109.5,
};

describe("normalization and clocks", () => {
  it("uses the exchange calendar on both sides of DST", () => {
    expect(clockIn(start, "IST")).toBe("20:00");
    expect(clockIn(windowFor("2026-07-08").start, "IST")).toBe("19:00");
    expect(clockIn(windowFor("2026-11-27").end, "ET")).toBe("13:00");
    expect(windowFor("2026-12-25").session).toBe(false);
    expect(windowFor("2026-12-18").expiry).toBe(true);
    expect(displayWindow(start - 1)).toMatchObject({ day: "2026-12-11", closed: true });
    expect(displayWindow(end)).toMatchObject({ day, closed: true });
    expect(minuteSession([], windowFor("2026-12-18").start + 300).issue).toBe("roll");
  });
  it("uses only complete and normal 72-bar sessions", () => {
    expect(historyRange(day, tape)).toBe(4);
    expect(historyRange(day, tape.slice(1))).toBeNull();
    expect(historyRange(day, tape.slice(0, 71))).toBeNull();
    expect(
      historyRange(
        day,
        tape.map((b) => ({ ...b, high: 100, low: 100, close: 100 })),
      ),
    ).toBeNull();
    expect(
      historyRange(
        "2026-11-27",
        tape.map((b, i) => ({ ...b, time: windowFor("2026-11-27").start + i * 300 })),
      ),
    ).toBeNull();
  });
  it("locks the 50 calendar day range, excludes today, and requires 25 usable days", () => {
    const ranges = new Map(Array.from({ length: 24 }, (_, i) => [shiftDay(day, -i - 1), 24]));
    for (const i of [-51, 0, 1]) ranges.set(shiftDay(day, i), 950);
    expect(baseline("MES", day, ranges)).toMatchObject({ count: 24, mean: null });
    ranges.set(shiftDay(day, -50), 24);
    expect(baseline("MES", day, ranges)).toMatchObject({ count: 25, mean: 24 });
  });
  it("distinguishes a tie, a wrong-side close, a move and missing inputs", () => {
    expect(strength(reading, base)).toBe(0);
    expect(strength({ ...reading, up: 6.25, move: -2 }, base)).toBe(0);
    expect(strength({ ...reading, up: 6.25 }, base)).toBe(0.25);
    expect(strength({ ...reading, down: 13, move: -12 }, base)).toBe(-0.5);
    expect(strength(reading, { ...base, count: 24 })).toBeNull();
    expect(strength(reading, { ...base, mean: 0 })).toBeNull();
    expect(scoreText(null)).toBe("—");
    expect(scoreText(0)).toBe("0.00×");
    expect(compareScores(null, 1)).toBeNull();
    expect(compareScores(0, 1)).toBe("Mixed");
    expect(compareScores(-1, 1)).toBe("Split");
  });
});
describe("closed minute witness", () => {
  it("never assumes the last received candle is closed", () => {
    expect(minuteSession(minutes.slice(0, 5), start + 300).issue).toBe("warming");
    const quote = minuteSession(minutes.slice(0, 7), start + 360);
    expect(quote.reading?.through).toBe(start + 360);
    expect(quote.bars).toEqual(tape.slice(0, 1));
    expect(summary(minutes, start + 300)).toMatchObject({ reading: { through: start + 300, move: 2 } });
    expect(summary(minutes, start + 300)).not.toHaveProperty("bars");
    expect(minuteSession(minutes.slice(0, 6), start + 1500).issue).toBeNull();
    expect(minuteSession(minutes.slice(0, 6), start + 1501).issue).toBe("late");
    expect(minuteSession(minutes, end + 3600).reading?.through).toBe(end);
    expect(minuteSession(minutes.slice(0, -1), end + 3600).issue).toBe("gap");
  });
  it("rejects holes, conflicts, invalid ticks, known revisions and contract seams", () => {
    const check = (src: Parameters<typeof checkedBars>[0]) => checkedBars(src, start, start + 300, 60).issue;
    expect(check(minutes.slice(1))).toBe("gap");
    expect(check([minutes[0], ...minutes].reverse())).toBeNull();
    expect(check([{ ...minutes[0], close: 102.5 }, ...minutes])).toBe("revision");
    expect(check([{ ...minutes[0], low: 99.3 }, ...minutes.slice(1)])).toBe("gap");
    expect(check([{ ...minutes[0], revised: true }, ...minutes])).toBe("revision");
    expect(check([{ ...minutes[0], contract: "Z" }, { ...minutes[1], contract: "H" }, ...minutes.slice(2)])).toBe(
      "roll",
    );
  });
});
describe("one setup, two endings", () => {
  it("starts the box and the level only on confirmation", () => {
    expect(firstBlock(bars.slice(0, 13))).toBeNull();
    expect(firstBlock(bars.slice(0, 14))).toMatchObject({
      side: 1,
      confirmed: start + 14 * 300,
      near: 6109,
      far: 6105,
      invalid: 6104.75,
      touch: null,
    });
    expect(repeated(bars.slice(0, 24), 1)).toBeNull();
    expect(repeated(bars.slice(0, 25), 1)).toMatchObject({ price: 6122.5, confirmed: start + 25 * 300 });
    expect(repeated([...bars, { ...bars.at(-1)!, time: start + 36 * 300, high: 6122.75 }], 1)).toBeNull();
    expect(scoreText(atClose(bars, base).score)).toBe("+0.75×");
    const down = practice("MNQ", "recovery");
    expect(atClose(down.bars, down.base)).toMatchObject({ score: -0.5, block: { side: -1 } });
  });
  it("does not repaint either prefix, including the first return", () => {
    for (const symbol of ["MES", "MNQ"] as const) {
      const ok = practice(symbol, "recovery"),
        fail = practice(symbol, "failure");
      expect(ok.bars.slice(0, 28)).toEqual(fail.bars.slice(0, 28));
      for (let i = 1; i <= 28; i++)
        expect(atClose(ok.bars.slice(0, i), ok.base)).toEqual(atClose(fail.bars.slice(0, i), fail.base));
      expect(firstBlock(ok.bars)?.touch).toBe(start + 28 * 300);
      expect(firstBlock(fail.bars)?.failure).toBe(start + 29 * 300);
    }
    const failure = practice("MES", "failure").bars;
    expect(scoreText(atClose(failure.slice(0, 28), base).score)).toBe("+0.40×");
    expect(scoreText(atClose(failure.slice(0, 29), base).score)).toBe("+0.18×");
    expect(atClose(failure, base).score).toBe(0);
    expect(veto("SHORT", atClose(failure.slice(0, 28), base))).toBe(true);
    expect(veto("SHORT", atClose(failure.slice(0, 29), base))).toBe(false);
    expect(veto("SHORT", atClose(failure.slice(0, 28), null))).toBe(false);
    expect(veto("LONG", atClose(bars, base))).toBe(false);
  });
  it("gives a close at the failure line priority over a touch and never replaces it", () => {
    const breakBar = { ...bars[14], low: 6104, close: 6104.75 };
    expect(firstBlock([...bars.slice(0, 14), breakBar, ...bars.slice(15)])).toMatchObject({
      failure: breakBar.time + 300,
      touch: null,
    });
  });
});
describe("at decision", () => {
  const real = { ...base, source: "yahoo" as const };
  it("never includes the outcome or later prices and never upgrades an old archive", () => {
    const view = reconstruct(decision, bars, real);
    expect(view?.bars).toHaveLength(28);
    expect(view).toMatchObject({ evidence: "reconstruction", firstObserved: null, score: 9.5 / 24 });
    expect(reconstruct(decision, practice("MES", "failure").bars, real)).toEqual(view);
    expect(reconstruct(decision, bars, base)?.score).toBeNull();
    expect(reconstruct(decision, bars, { ...real, symbol: "MNQ" })?.score).toBeNull();
    expect(reconstruct(decision, bars.slice(1), real)).toBeNull();
    expect(reconstruct({ ...decision, ref_price: 6110 }, bars, real)).toBeNull();
  });
  it("rejects a future receipt, a future cutoff, an old or pre-open close and a synthetic source", () => {
    expect(
      reconstruct(
        decision,
        bars.map((b) => ({ ...b, observedAt: b.time + 301 })),
        real,
      ),
    ).toBeNull();
    expect(decisionWindow({ ...decision, decided_at: iso(start + 27 * 300) })).toBeNull();
    expect(decisionWindow({ ...decision, decided_at: iso(start + 33 * 300) })).toBeNull();
    expect(decisionWindow({ ...decision, info_cutoff: iso(start), decided_at: iso(start) })).toBeNull();
    expect(decisionWindow({ ...decision, mode: "synthetic" })).toBeNull();
  });
});
