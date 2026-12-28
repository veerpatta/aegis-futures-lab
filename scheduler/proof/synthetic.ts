import { nyMeta, tradingDayKey } from "@/lib/time/ny";
import { earlyCloseMinuteNy, holidayFor } from "@/lib/market/holidays";

export const AS_OF = Date.parse("2026-12-23T14:06:00Z");
export function chart(symbol: string, days: number, at = AS_OF) {
  const start = Math.floor(at / 300000) * 300;
  let seed = symbol === "MES" ? 20261223 : 101102, price = symbol === "MES" ? 6010 : 21920;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const round = (n: number) => Math.round(n * 4) / 4;
  const timestamp: number[] = [], quote = { open: [] as number[], high: [] as number[], low: [] as number[], close: [] as number[], volume: [] as number[] };
  for (let t = start - days * 86400; t + 300 <= start - 600; t += 300) {
    const m = nyMeta(t);
    if (m.weekday === "Sat" || (m.weekday === "Sun" && m.minutes < 1080) ||
      (m.weekday === "Fri" && m.minutes >= 1020) || holidayFor(tradingDayKey(t))?.kind === "closed" ||
      (m.minutes >= (earlyCloseMinuteNy(m.dateKey) ?? 1020) && m.minutes < 1080)) continue;
    const active = m.minutes >= 570 && m.minutes < 960;
    const vol = (active ? 7 : 2.5) * (symbol === "MES" ? 1 : 3.5);
    const close = round(price + vol * (random() + random() + random() - 1.5));
    timestamp.push(t);
    quote.open.push(price);
    quote.close.push(close);
    quote.high.push(round(Math.max(price, close) + random() * vol));
    quote.low.push(round(Math.min(price, close) - random() * vol));
    quote.volume.push(Math.floor((active ? 8000 : 1000) * (0.15 + random())));
    price = close;
  }
  return { chart: { result: [{ meta: {}, timestamp, indicators: { quote: [quote] } }] } };
}
