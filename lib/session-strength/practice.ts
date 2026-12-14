import type { ExpSymbol } from "@/lib/experiment/types";
import { windowFor, VERSION, type Baseline } from "./model";

// Fixtures live only behind the explicit Practice button. No path from here to a quote or a study.
const paths = {
  MES: {
    open: 6100,
    unit: 1,
    mean: 24,
    lead: [
      -1.5, -2.75, -1, 1.5, 0.25, 2.5, 4.25, 3.25, 5.75, 4.5, 6.5, 8, 6, 14.5, 16.5, 15.75, 18.25, 21.25, 19.75, 17.75,
      16.5, 19.5, 21.5, 19, 17, 15, 11.25, 9.5,
    ],
    recovery: [12.5, 11.5, 14.5, 15.75, 14, 16.25, 17.25, 18],
    failure: [4.25, 2, -1.25, -5.75, -6.5, -9, -12, -10.25],
  },
  MNQ: {
    open: 22000,
    unit: -5,
    mean: 150,
    lead: [
      1.25, -1, -3.5, -5, -3.25, -1.75, 1.25, 2.75, 0.75, 3, 5.5, 6.25, 4, 12.5, 15, 17, 16, 19.5, 17.5, 15.5, 17.25,
      16, 19, 17, 13.5, 12, 9, 7.5,
    ],
    recovery: [8.75, 11.25, 10.5, 12, 11.25, 14.25, 15.5, 15],
    failure: [2.5, 0.75, 3.5, 1, -2.75, -3.75, -5.25, -4.5],
  },
};
export function practice(symbol: ExpSymbol, ending: "recovery" | "failure") {
  const ref = paths[symbol],
    w = windowFor("2026-12-14");
  const px = (x: number) => ref.open + ref.unit * x;
  const bars = ref.lead.concat(ref[ending]).map((v, i, a) => {
    const prior = i ? a[i - 1] : 0,
      hi = Math.max(v, prior),
      lo = Math.min(v, prior);
    let top = hi + [0.75, 1.25, 0.5, 1, 0.75, 0.5][i % 6],
      bottom = lo - [0.75, 0.5, 1.25, 0.5, 1, 0.75, 0.5][i % 7];
    if (i === 1 && symbol === "MES") bottom = -4;
    if (i === 12) {
      top = hi + 1;
      bottom = lo - 1;
    }
    if (i === 17 || i === 22) top = symbol === "MES" ? 22.5 : 20.25;
    if (i === 18 || i === 23) top = hi + 0.25;
    if (i === 27) bottom = symbol === "MES" ? 8 : 6.25;
    if (i === 28 && ending === "recovery") bottom = lo - 0.25;
    if (i === 34 && ending === "failure" && symbol === "MES") bottom = -13;
    return {
      time: w.start + i * 300,
      open: px(prior),
      close: px(v),
      high: Math.max(px(top), px(bottom)),
      low: Math.min(px(top), px(bottom)),
    };
  });
  const base: Baseline = { day: w.day, symbol, source: "sample", version: VERSION, count: 33, mean: ref.mean };
  return { bars, base };
}
