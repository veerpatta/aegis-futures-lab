"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Term } from "@/components/ui/Glossary";
import { useZone } from "@/components/providers/ZoneProvider";
import type { ExpSymbol } from "@/lib/experiment/types";
import type { MarketPayload } from "@/lib/data/fetch";
import type { Bar } from "@/lib/types";
import { displayWindow, MAX_DELAY, minuteSession, readMove, strength, SYMBOLS } from "@/lib/session-strength/model";
import { practice } from "@/lib/session-strength/practice";
import { compareScores, moveText, problem, scoreText } from "@/lib/plain/session-strength";
import { clockIn, dayKeyLabel } from "@/lib/time/zones";
import { useBaseline } from "./useBaseline";
import { Replay } from "./Replay";
import s from "./strength.module.css";

export type BoardMode = "full" | "session" | "practice";

function Spark({ bars }: { bars: Bar[] }) {
  if (bars.length < 2) return null;
  const values = [bars[0].open, ...bars.map((b) => b.close)];
  const low = Math.min(...values),
    high = Math.max(...values);
  const y = (p: number) => 27 - (24 * (p - low)) / (high - low || 1);
  return (
    <svg viewBox="0 0 80 30" className={s.spark} aria-hidden="true">
      <path stroke="currentColor" opacity=".4" strokeDasharray="2 3" d={`M0 ${y(values[0])} H80`} />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        points={values.map((v, i) => `${(i * 80) / (values.length - 1)},${y(v)}`).join(" ")}
      />
    </svg>
  );
}

interface Props {
  mes: MarketPayload | null;
  mnq: MarketPayload | null;
  now: number;
  selected: ExpSymbol;
  mode: BoardMode;
  choose: (symbol: ExpSymbol, mode: BoardMode) => void;
}

function SessionBoard({ mes, mnq, now, selected, mode, choose }: Props) {
  const { zone } = useZone();
  const [ending, setEnding] = useState<"recovery" | "failure">("recovery");
  const [position, setPosition] = useState<number | null>(null);
  const sample = mode === "practice";
  const board = useRef<HTMLElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const lastMode = useRef(mode);
  useEffect(() => {
    const initialLink = mode === "full" && window.location.hash === "#strength";
    if (mode !== lastMode.current || initialLink) {
      const target = mode === "full" ? board.current : detail.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    }
    lastMode.current = mode;
  }, [mode]);
  const w = useMemo(() => displayWindow(now), [now]);
  const left = useMemo(() => minuteSession(mes?.bars ?? [], now), [mes, now]);
  const right = useMemo(() => minuteSession(mnq?.bars ?? [], now), [mnq, now]);
  const historical = !!w?.closed && !w.expiry;
  const one = useBaseline("MES", historical || left.reading ? w?.day : undefined, historical ? "replay" : undefined);
  const two = useBaseline("MNQ", historical || right.reading ? w?.day : undefined, historical ? "replay" : undefined);
  const examples = useMemo(() => ({ MES: practice("MES", ending), MNQ: practice("MNQ", ending) }), [ending]);
  const day = sample ? examples.MES.base.day : w?.day;
  const start = sample ? examples.MES.bars[0].time : w?.start;
  const through =
    position && start && position > start && position <= start + 21600 && mode !== "full" ? position : null;
  const rows = SYMBOLS.map((symbol) => {
    const live = symbol === "MES" ? left : right;
    const daily = symbol === "MES" ? one : two;
    const lastFive = live.bars.at(-1);
    const stale = mode === "session" && !w?.closed && lastFive && now - lastFive.time - 300 > MAX_DELAY;
    const archived = historical && !sample;
    const { bars, base } = sample
      ? examples[symbol]
      : { bars: archived ? (daily.base?.bars ?? []) : stale ? [] : live.bars, base: daily.base };
    const prefix =
      mode === "full" && !archived
        ? live.minutes
        : through === null
          ? bars
          : bars.filter((b) => b.time + 300 <= through);
    const r = mode === "full" && !archived ? live.reading : readMove(prefix, 300);
    const score = strength(r, base);
    const reason =
      archived && !base
        ? base === null
          ? "Close unavailable"
          : "Loading close…"
        : !sample && !archived && live.issue
          ? problem[live.issue]
          : stale
            ? "Waiting for a fresh close"
            : !r
              ? "No closed candles"
              : base === undefined
                ? "Measuring…"
                : base === null
                  ? "Range unavailable"
                  : !base.mean
                    ? `${base.count} of 25 days`
                    : "";
    return { symbol, r, score, reason, bars, prefix, base, retry: daily.retry };
  });
  const row = selected === "MES" ? rows[0] : rows[1];
  const [a, b] = rows;
  const together = a.r && b.r && a.r.through === b.r.through;
  const comparison = together ? compareScores(a.score, b.score) : null;
  const lag = row.r && !sample && !w?.closed && !through ? Math.max(0, Math.floor((now - row.r.through) / 60)) : null;
  const switchView = (view: BoardMode) => {
    setPosition(view === "practice" ? examples.MES.bars[27].time + 300 : null);
    setEnding("recovery");
    choose(selected, view);
  };
  return (
    <section ref={board} tabIndex={-1} id="strength" aria-label="Session strength" className={s.board}>
      <div className={s.row}>
        <h2>Session strength</h2>
        <span className={sample ? s.caution : s.meta}>
          {sample ? "Simulated" : w?.closed ? "Last session" : "Delayed"}
        </span>
      </div>
      <div className={s.sub}>
        {day && dayKeyLabel(day)} · {historical && !sample ? "5 min archive" : mode === "full" ? "1 min" : "5 min"} ·{" "}
        {zone}
        {comparison && (
          <>
            {" "}
            · <strong>{comparison}</strong>
          </>
        )}
      </div>
      <div role="group" aria-label="Open a session chart" className={s.markets}>
        {rows.map(({ symbol, r, score, prefix, reason }) => (
          <button
            type="button"
            className={s.market}
            key={symbol}
            aria-pressed={selected === symbol && mode !== "full"}
            aria-label={`Open ${symbol} session · ${score === null ? reason : scoreText(score)}${r ? ", " + moveText(r.move) + " points at " + clockIn(r.through, zone) + " " + zone : ""}`}
            onClick={() => {
              if (mode === "full") setPosition(null);
              choose(symbol, sample ? "practice" : "session");
            }}
          >
            <span className={s.row}>
              <b>{symbol}</b>
              <svg aria-hidden="true" className={s.arrow} width="17" height="17" viewBox="0 0 20 20" fill="none">
                <path
                  d="M5 15 15 5M5 5h10v10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className={s.metric} data-sign={Math.sign(score ?? 0)}>
              <span>{scoreText(score)}</span>
              <Spark bars={prefix} />
            </span>
            <span className={s.caption}>{reason || (score! > 0 ? "Bullish" : score! < 0 ? "Bearish" : "Mixed")}</span>
            {r && (
              <span className={s.small}>
                {moveText(r.move)} pts · {clockIn(r.through, zone)}
                {!sample && !w?.closed && !through && mode === "full" && (
                  <span className={s.small}>{Math.floor((now - r.through) / 60)} min behind</span>
                )}
              </span>
            )}
          </button>
        ))}
      </div>
      {a.r && b.r && !together && (
        <p className={s.caution}>{a.r.through < b.r.through ? "MES" : "MNQ"} is behind. Waiting for matching closes.</p>
      )}
      {rows
        .filter((r) => r.base === null && (r.r || historical))
        .map((r) => (
          <button type="button" key={r.symbol} onClick={r.retry} className={s.action}>
            Retry {r.symbol} {historical ? "close" : "range"}
          </button>
        ))}
      {mode === "full" ? (
        <>
          <p className={s.sub}>
            Tap a market to replay its move. <Term k="sessionStrength">1×</Term> is one usual range.
          </p>
          <Link href="/brain#paper-lab" className={s.action}>
            Overnight, VWAP and trade outcomes →
          </Link>
          <button type="button" className={s.try} onClick={() => switchView("practice")}>
            <span>
              <b>One setup, two endings</b>
              <small>Try a simulated replay</small>
            </span>
            <span aria-hidden>→</span>
          </button>
        </>
      ) : (
        <>
          <div className={s.detail} ref={detail} tabIndex={-1}>
            <div className={s.row}>
              <button type="button" className={s.action} onClick={() => switchView("full")}>
                ← Full chart
              </button>
              {!sample && (
                <button type="button" className={s.action} onClick={() => switchView("practice")}>
                  Try a sample
                </button>
              )}
            </div>
            {sample ? (
              <span className={s.caution}>Simulated · One setup, two endings</span>
            ) : (
              <span className={s.sub}>
                {through
                  ? "Replaying earlier prices"
                  : lag !== null
                    ? `Last five-minute close · ${lag} min behind`
                    : w?.closed
                      ? "Previous study window"
                      : "Delayed prices"}{" "}
                · Display only
              </span>
            )}
          </div>
          {row.bars.length ? (
            <Replay
              bars={row.bars}
              base={row.base ?? null}
              symbol={selected}
              through={through}
              onChange={setPosition}
              now={!sample && !w?.closed}
              sample={sample}
              endings={
                sample && (
                  <div className={s.practice}>
                    <div className={s.switches} role="group" aria-label="Simulated ending">
                      <button type="button" aria-pressed={ending === "recovery"} onClick={() => setEnding("recovery")}>
                        Recovery
                      </button>
                      <button type="button" aria-pressed={ending === "failure"} onClick={() => setEnding("failure")}>
                        Failure
                      </button>
                    </div>
                    <span>
                      {through && through <= examples.MES.bars[28].time
                        ? "Both endings match through the first return. Step past it to see the difference."
                        : "Switch the ending to compare the same moment. First return takes you back."}
                    </span>
                  </div>
                )
              }
            />
          ) : (
            <p className={s.caution}>{row.reason}. The chart will return when complete prices arrive.</p>
          )}
          <Link className={s.action} href="/brain#session-test">
            Did this help the bot? →
          </Link>
        </>
      )}
    </section>
  );
}
export default memo(SessionBoard);
