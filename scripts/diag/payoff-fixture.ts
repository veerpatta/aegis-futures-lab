// Generated sessions only. No network, environment file, database, keys or provider.
import { syntheticBars, syntheticOpportunities, nyAt } from "@/lib/experiment/synthetic";
import { EXP_SYMBOLS } from "@/lib/experiment/types";
import { tradingDayKey } from "@/lib/time/ny";
import { PAYOFF } from "@/lib/payoff-study/rules";
import type { Frame, Tape } from "@/lib/payoff-study/replay";

export function syntheticTape(): Tape {
  const from = nyAt("2026-03-02", 120), to = nyAt("2026-06-30", 17 * 60);
  const bars = EXP_SYMBOLS.map(s => syntheticBars(PAYOFF.prereg.seed, s, from, to));
  const proposals = EXP_SYMBOLS.flatMap((s, i) => syntheticOpportunities(bars[i], s));
  const days = new Map<string, Frame["bars"]>();
  EXP_SYMBOLS.forEach((s, i) => {
    for (const b of bars[i]) {
      const key = tradingDayKey(b.time);
      if (!days.has(key)) days.set(key, { MES: [], MNQ: [] });
      days.get(key)![s].push(b);
    }
  });
  const frames: Frame[] = [];
  for (const [session, bySymbol] of days) {
    const ideas = proposals.filter(o => tradingDayKey(o.signalTs) === session);
    const times = new Set([...ideas.map(o => o.seenAt), nyAt(session, 17 * 60)]);
    let after = -Infinity;
    for (const at of [...times].sort((a, b) => a - b)) {
      const receivedAt = at + 1800;
      const through = (b: { time: number }) => b.time >= after && b.time < at;
      frames.push({ session, at, receivedAt,
        proposals: ideas.filter(o => o.seenAt === at).map(o => ({ idea: { ...o, observedAt: receivedAt }, plan: "bracket" })),
        bars: { MES: bySymbol.MES.filter(through), MNQ: bySymbol.MNQ.filter(through) },
      });
      after = at;
    }
  }
  return { source: "synthetic", frames, sessions: [...days.keys()] };
}

// Reproduced by the unmodified 5280bce engine and ledger on these generated inputs.
export const fixturePins = {
  tape: "e01d59d25b0aabf7ebe5927c78c93cc3f3cf00d21dac051a2585a46e3a78710a",
  control: "5b234400ed4c2f8e5e47f40e63f45030456507b3539c90c75b59990af0c661a3",
} as const;
