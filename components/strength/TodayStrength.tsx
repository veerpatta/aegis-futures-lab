"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useQuotes } from "@/components/providers/QuoteProvider";
import { displayWindow, MAX_DELAY, strength, type MinuteSummary } from "@/lib/session-strength/model";
import { compareScores, scoreText } from "@/lib/plain/session-strength";
import { useBaseline } from "./useBaseline";
import s from "./strength.module.css";

function current(quote: MinuteSummary | undefined, w: ReturnType<typeof displayWindow>, now: number) {
  if (!quote?.reading || quote.issue || !w || quote.day !== w.day || quote.closed !== w.closed) return null;
  const end = quote.reading.through;
  if (
    end > now ||
    end < w.start + 300 ||
    end > w.end ||
    (w.closed && end < w.end) ||
    (end < w.end && now - end > MAX_DELAY)
  )
    return null;
  return quote.reading;
}

export function TodayStrength({ now }: { now: number }) {
  const quotes = useQuotes();
  const w = useMemo(() => displayWindow(now), [now]);
  const historical = !!w?.closed && !w.expiry;
  const mes = current(quotes.MES?.session, w, now);
  const mnq = current(quotes.MNQ?.session, w, now);
  const one = useBaseline("MES", historical || mes ? w?.day : undefined, historical ? "close" : undefined);
  const two = useBaseline("MNQ", historical || mnq ? w?.day : undefined, historical ? "close" : undefined);
  const a = historical ? one.base?.closing : mes;
  const b = historical ? two.base?.closing : mnq;
  const left = strength(a, one.base),
    right = strength(b, two.base);
  const sync = a && b && a.through === b.through;
  const comparison = sync && compareScores(left, right);
  const describe = (value: number) =>
    value === 0 ? "mixed" : (value > 0 ? "up " : "down ") + scoreText(Math.abs(value)).slice(1);
  return (
    <>
      <Link href="/markets#strength" className={s.today}>
        <span>
          {comparison ? (
            <>
              {w?.closed ? "Last session · 5 min" : comparison} · MES {describe(left!)} · MNQ {describe(right!)}
            </>
          ) : a && b && !sync ? (
            `Waiting for ${a.through < b.through ? "MES" : "MNQ"} to catch up`
          ) : (
            "Compare session strength"
          )}
        </span>
        <span aria-hidden>→</span>
      </Link>
      <Link href="/brain#paper-lab" className={s.today}>
        <span>Paper lab · Overnight and US daytime</span>
        <span aria-hidden>→</span>
      </Link>
    </>
  );
}
