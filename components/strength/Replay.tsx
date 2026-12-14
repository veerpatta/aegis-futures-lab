"use client";

import { type ReactNode, useMemo, useState } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import { useZone } from "@/components/providers/ZoneProvider";
import CandleChart, { type ZoneBox } from "@/components/chart/CandleChart";
import { Term } from "@/components/ui/Glossary";
import ShowNumbers from "@/components/ui/ShowNumbers";
import { clockIn } from "@/lib/time/zones";
import type { ExpSymbol } from "@/lib/experiment/types";
import type { Bar } from "@/lib/types";
import { atClose, type Baseline } from "@/lib/session-strength/model";
import { explainMove, moveText, priceText, scoreText } from "@/lib/plain/session-strength";
import s from "./strength.module.css";

export function Replay({
  bars,
  symbol,
  base,
  through,
  onChange,
  now = false,
  sample = false,
  endings,
}: {
  bars: Bar[];
  symbol: ExpSymbol;
  base: Baseline | null;
  through: number | null;
  onChange: (through: number | null) => void;
  now?: boolean;
  sample?: boolean;
  endings?: ReactNode;
}) {
  const { zone } = useZone();
  const [showBlock, toggleBlock] = useState(true);
  const [showLevels, toggleLevels] = useState(true);
  const shown = useMemo(() => (through === null ? bars : bars.filter((b) => b.time + 300 <= through)), [bars, through]);
  // Use *close* timestamps on this axis so a box cannot start before its confirmation.
  const candles = useMemo(() => shown.map((b) => ({ ...b, time: b.time + 300 })), [shown]);
  const { reading: r, score, block, levels } = useMemo(() => atClose(shown, base), [shown, base]);
  const visible = block && (!block.failure || !now || through !== null) ? block : null;
  const boxes = useMemo(() => {
    const list: ZoneBox[] = [];
    if (showBlock && visible) {
      const edges = {
        kind: visible.side > 0 ? ("demand" as const) : ("supply" as const),
        fromTime: visible.confirmed as UTCTimestamp,
        throughTime: visible.failure ? (visible.failure as UTCTimestamp) : undefined,
      };
      list.push({
        ...edges,
        annotation: "block",
        proximal: visible.near,
        distal: visible.far,
        label: visible.failure ? "Ended" : "Block",
        freshness: visible.failure ? 0.2 : 1,
      });
      list.push({ ...edges, annotation: "failure", proximal: visible.invalid, distal: visible.invalid });
    }
    if (showLevels)
      for (const level of levels)
        list.push({
          annotation: "level",
          kind: level.side > 0 ? "supply" : "demand",
          proximal: level.price,
          distal: level.price,
          fromTime: level.confirmed as UTCTimestamp,
        });
    return list;
  }, [visible, showBlock, showLevels, levels]);
  if (!r) return <p className={s.caution}>No complete five-minute candles at this time.</p>;
  const time = (stamp: number) => clockIn(stamp, zone);
  const count = shown.length;
  const go = (n: number) => onChange(n >= bars.length ? null : bars[Math.max(0, n - 1)].time + 300);
  const status = !block
    ? "No confirmed block"
    : block.failure
      ? "Block failed"
      : block.touch
        ? "Price returned"
        : "Fresh block";
  return (
    <section className={s.replay} aria-label={`${symbol} session replay`}>
      <div className={s.row}>
        <div>
          <span className={s.kicker}>{symbol} · 5 min closes</span>
          <div className={s.last}>{priceText(r.open + r.move)}</div>
        </div>
        <div className={s.right}>
          <span className={s.kicker}>
            {time(r.through)} {zone}
          </span>
          <div className={s.value} data-sign={Math.sign(score ?? 0)}>
            {scoreText(score)}
          </div>
        </div>
      </div>
      <div className={s.switches} role="group" aria-label="Chart layers">
        <button type="button" aria-pressed={showBlock} onClick={() => toggleBlock(!showBlock)}>
          Order block
        </button>
        <button type="button" aria-pressed={showLevels} onClick={() => toggleLevels(!showLevels)}>
          Repeated levels
        </button>
      </div>
      <div
        className={s.plot}
        role="img"
        aria-label={`${symbol}, ${count} five-minute candles. Open ${priceText(r.open)}, last ${priceText(r.open + r.move)} at ${time(r.through)} ${zone}. ${status}.`}
      >
        <CandleChart bars={candles} boxes={boxes} height="clamp(200px, 29vh, 330px)" fitKey={`${symbol}-${count}`} />
      </div>
      {((showBlock && visible) || (showLevels && levels.length > 0)) && (
        <div className={s.legend}>
          {showBlock && visible && (
            <>
              <span className={s.blue}>
                <Term k="blockEdge">Z</Term> {priceText(visible.near)}
              </span>
              <span className={s.rose}>
                <Term k="blockFailure">{visible.side > 0 ? "S1" : "R1"}</Term> {priceText(visible.invalid)}
              </span>
            </>
          )}
          {showLevels &&
            levels.map((level) => (
              <span key={level.side} className={s.gold}>
                <Term k="repeatedLevel">{level.side > 0 ? "Highs" : "Lows"}</Term> {priceText(level.price)}
              </span>
            ))}
        </div>
      )}
      <div className={s.transport}>
        <button type="button" disabled={count <= 1} aria-label="Previous five minutes" onClick={() => go(count - 1)}>
          ‹
        </button>
        <input
          aria-label="Replay up to"
          type="range"
          min={1}
          max={bars.length}
          value={count}
          step={1}
          disabled={bars.length === 1}
          aria-valuetext={`${time(r.through)} ${zone}`}
          onChange={(e) => go(Number(e.target.value))}
        />
        <button
          type="button"
          disabled={count === bars.length}
          aria-label="Next five minutes"
          onClick={() => go(count + 1)}
        >
          ›
        </button>
      </div>
      <div className={s.jumps}>
        {sample ? (
          [13, 14, 28, 36].map((n, i) => (
            <button type="button" key={n} aria-pressed={count === n} onClick={() => go(n)}>
              {["Before", "Breakout", "First return", "End"][i]}
            </button>
          ))
        ) : (
          <>
            <button type="button" disabled={count === 1} onClick={() => go(1)}>
              First close
            </button>
            <span>
              {count} of {bars.length}
            </span>
            <button type="button" disabled={count === bars.length} onClick={() => go(bars.length)}>
              Latest close
            </button>
          </>
        )}
      </div>
      {endings}
      <div className={s.story} aria-live="polite">
        <strong>{status}</strong>
        <span>
          {!block
            ? "A strong move alone does not confirm a zone."
            : block.failure
              ? `At ${time(block.failure)}, price closed at or beyond ${priceText(block.invalid)}. The block is no longer active.`
              : block.touch
                ? `Price came back to the ${priceText(Math.min(block.near, block.far))}–${priceText(Math.max(block.near, block.far))} band at ${time(block.touch)}. It has held so far.`
                : `The ${time(block.confirmed)} close confirmed ${block.side === 1 ? "an upward" : "a downward"} break. Price has yet to return.`}
        </span>
      </div>
      <ShowNumbers label="Why this score?" hideLabel="Hide calculation">
        <div className={s.math}>
          <span>
            From the open of {priceText(r.open)}, price rose as much as {priceText(r.up)} points and fell as much as{" "}
            {priceText(r.down)} points.
          </span>
          <span>{explainMove(r)}</span>
          <b>
            {base?.mean && score !== null
              ? score === 0
                ? "Mixed movement · 0.00×"
                : `${moveText(r.move)} ÷ ${priceText(base.mean)} ≈ ${scoreText(score)}`
              : "Usual range unavailable"}
          </b>
          <span>
            {base ? (
              <>
                {sample ? "Illustrative average" : "Average range"} · {base.count} full sessions in the previous 50
                calendar days. At least 25 are needed.
              </>
            ) : (
              "Waiting for enough history to verify the usual range."
            )}
          </span>
          {block && (
            <span>
              <Term k="orderBlock" /> confirmed at {time(block.confirmed)} {zone}.{" "}
              {block.touch && `First return at ${time(block.touch)}.`}
            </span>
          )}
          <span>Repeated levels are observed prices. Candles cannot reveal hidden orders.</span>
        </div>
      </ShowNumbers>
    </section>
  );
}
