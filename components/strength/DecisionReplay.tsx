"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useZone } from "@/components/providers/ZoneProvider";
import { clockIn } from "@/lib/time/zones";
import { fetchArchive } from "@/lib/data/fetch";
import type { ExpTradeRow } from "@/lib/experiment/view";
import type { Bar } from "@/lib/types";
import { decisionWindow, reconstruct } from "@/lib/session-strength/decision";
import { checkedBars, veto } from "@/lib/session-strength/model";
import { Replay } from "./Replay";
import { useBaseline } from "./useBaseline";
import s from "./strength.module.css";

export default function DecisionReplay({ row }: { row: ExpTradeRow }) {
  const { zone } = useZone();
  const window = decisionWindow(row);
  const { base, retry } = useBaseline(row.symbol, window?.day);
  const [prefix, save] = useState<Bar[] | null>();
  const [extra, reveal] = useState<Bar[] | null>();
  const [busy, setBusy] = useState(false);
  const [through, seek] = useState<number | null>(null);
  const [attempt, reload] = useState(0);
  useEffect(() => {
    const w = decisionWindow(row);
    if (!w) return;
    let active = true;
    fetchArchive(row.symbol, w.start, w.cutoff - 300)
      .then((data) => {
        if (active) save(data.symbol === row.symbol && data.interval === "5m" ? data.bars : null);
      })
      .catch(() => {
        if (active) save(null);
      });
    return () => {
      active = false;
    };
  }, [row, attempt]);

  if (!window)
    return (
      <p className={s.caution}>
        {row.mode === "synthetic" || row.provenance === "synthetic"
          ? "This practice trade used simulated prices. It has no matching market replay."
          : "No reliable close in the study window for this decision. The price may be too early, too late or from a contract change."}
      </p>
    );
  const { start, cutoff, end } = window;
  const stamp = clockIn(cutoff, zone);
  if (prefix === undefined || base === undefined)
    return (
      <p role="status">
        Rebuilding prices up to {stamp} {zone}…
      </p>
    );
  const view = prefix && reconstruct(row, prefix, base);
  if (!view)
    return (
      <section className={s.board}>
        <p className={s.caution}>
          The archive is incomplete or disagrees with the saved decision price. No replay is shown.
        </p>
        <button
          className={s.action}
          type="button"
          onClick={() => {
            save(undefined);
            reload((n) => n + 1);
          }}
        >
          Retry prices
        </button>
      </section>
    );

  async function later() {
    seek(null);
    if (extra) {
      reveal(undefined);
      return;
    }
    if (Date.now() / 1000 < end) {
      reveal(null);
      return;
    }
    setBusy(true);
    try {
      const data = await fetchArchive(row.symbol, cutoff, end - 300);
      const checked = checkedBars(data.bars, cutoff, end, 300);
      reveal(data.symbol === row.symbol && data.interval === "5m" && !checked.issue ? checked.bars : null);
    } catch {
      reveal(null);
    } finally {
      setBusy(false);
    }
  }
  const atCutoff = (through ?? (extra ? end : cutoff)) === cutoff;
  const rule =
    row.provenance === "late"
      ? "This idea was processed late. It cannot trigger a skip in the comparison."
      : row.action !== "take"
        ? "A saved skip stays skipped."
        : view.score === null
          ? "The comparison leaves this decision alone because the usual range is missing."
          : veto(row.side, view)
            ? "Both measures opposed the idea. The practice rule would have skipped this entry."
            : "The two measures did not both oppose the idea. The practice rule leaves it alone.";
  return (
    <section className={s.board} aria-label="Decision reconstruction">
      <div className={s.row}>
        <h2>
          {row.symbol} · {stamp} {zone}
        </h2>
        <span className={s.caution}>Reconstruction</span>
      </div>
      <p className={s.sub}>
        Yahoo · five-minute closes from {clockIn(start, zone)} {zone}. The archive has no arrival times, so it cannot
        prove what was available then.
      </p>
      <p className={s.story}>
        {extra
          ? "Later prices revealed. The trade result stays hidden."
          : atCutoff
            ? rule
            : "Replaying earlier prices. Return to the last close to see the comparison."}
      </p>
      {base === null && (
        <button type="button" className={s.action} onClick={retry}>
          Retry usual range
        </button>
      )}
      <Replay
        bars={extra ? view.bars.concat(extra) : view.bars}
        symbol={row.symbol}
        base={base}
        through={through}
        onChange={seek}
      />
      {cutoff < end && (
        <button type="button" disabled={busy} className={s.try} onClick={later}>
          {busy ? "Checking prices…" : extra ? "Hide later prices" : "Show rest of session"}
          <span aria-hidden>{extra ? "↶" : "→"}</span>
        </button>
      )}
      {extra === null && (
        <p className={s.caution}>The rest of this session is incomplete. The chart still ends at the decision.</p>
      )}
      <Link href="/brain#session-test" className={s.action}>
        See the practice comparison →
      </Link>
    </section>
  );
}
