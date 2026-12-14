"use client";
import { useEffect, useState } from "react";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import { Term } from "@/components/ui/Glossary";
import ShowNumbers from "@/components/ui/ShowNumbers";
import { money } from "@/lib/format";
import { clockIn, dateTimeIn, dayKeyLabel, etWindowLabel } from "@/lib/time/zones";
import { moveText, priceText, scoreText } from "@/lib/plain/session-strength";
import { MAX_DELAY } from "@/lib/session-strength/model";
import type { Period, Snapshot, Strip, Zone } from "@/lib/session-lab/readings";
import type { EdgeRow, LabReport, Trial } from "@/lib/session-lab/report";
import s from "./lab.module.css";

const horizons = [5, 15, 30, 60];
const tabs = ["Sessions", "Twin bot", "Edge report"] as const;
const names = { overnight: "Overnight", day: "US daytime" };
function zoneName(z: Zone | null) {
  if (!z) return "No block yet";
  if (z.failed) return "Block ended";
  if (z.visits === 0) return "Fresh";
  return z.visits === 1 ? "One return" : z.visits + " returns";
}
function location(q: Snapshot) {
  if (q.vwap === null) return "Volume unavailable";
  return q.last > q.vwap ? "Above VWAP" : q.last < q.vwap ? "Below VWAP" : "At VWAP";
}

function Trace({ trace, reading }: { trace: number[]; reading: Snapshot }) {
  const points = reading.vwap === null ? trace : trace.concat(reading.vwap);
  const low = Math.min(...points),
    high = Math.max(...points);
  const y = (n: number) => 48 - (42 * (n - low)) / (high - low || 1);
  return (
    <svg viewBox="0 0 196 54" className={s.plot} aria-hidden="true" preserveAspectRatio="none">
      <path d={`M1 ${y(trace[0])} H195`} stroke="var(--border-live)" />
      {reading.vwap !== null && (
        <path d={`M1 ${y(reading.vwap)} H195`} stroke="var(--amber)" strokeDasharray="3 4" />
      )}
      <polyline
        points={trace.map((v, i) => `${2 + (i * 191) / Math.max(1, trace.length - 1)},${y(v)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.9"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx="193" cy={y(reading.last)} r="2.5" fill="currentColor" />
    </svg>
  );
}

function SessionTile({ item, now }: { item: Strip; now: number }) {
  const { zone } = useZone();
  const q = item.reading;
  const late = item.status === "stale" || (item.status === "delayed" && q && now - q.through > MAX_DELAY);
  const label =
    item.status === "closed"
      ? "Closed"
      : late
        ? "Stale"
        : item.status === "gap"
          ? "Price gap"
          : item.status === "expiry"
            ? "Expiry day"
            : item.status === "waiting"
              ? "Waiting"
              : "Delayed";
  const z = q?.zone;
  return (
    <article className={s.tile}>
      <div className={s.line}>
        <strong>{item.symbol}</strong>
        <small className={late || !q ? s.amber : ""}>{label}</small>
      </div>
      {q && !late ? (
        <>
          <div className={s.direction} data-sign={Math.sign(q.score ?? 0)}>
            <b>{scoreText(q.score)}</b>
            <small>
              {q.score === null
                ? `${q.count} / 25 sessions`
                : q.score > 0
                  ? "Rising"
                  : q.score < 0
                    ? "Falling"
                    : "Mixed"}
            </small>
            <Trace trace={item.trace} reading={q} />
          </div>
          <div className={s.facts}>
            <span>
              Last close <strong>{priceText(q.last)}</strong>
            </span>
            <span>
              {location(q)} <strong>{q.vwap === null ? "—" : priceText(q.vwap)}</strong>
            </span>
            <span>
              {zoneName(q.zone)} <strong>{z && !z.failed ? (z.side === 1 ? "Bullish" : "Bearish") : "—"}</strong>
            </span>
          </div>
          {z && !z.failed && (
            <small>
              {priceText(Math.min(z.near, z.far))} – {priceText(Math.max(z.near, z.far))}
            </small>
          )}
        </>
      ) : (
        <p className={s.amber}>
          {late
            ? "Waiting for a fresh close."
            : item.status === "gap"
              ? "A candle is missing."
              : item.status === "expiry"
                ? "Contract change."
                : "Waiting for a full candle."}
        </p>
      )}
      {q && (
        <small>
          {dateTimeIn(q.through, zone)} {zone}
        </small>
      )}
    </article>
  );
}

function Sessions({ report, now }: { report: LabReport; now: number }) {
  const { zone } = useZone();
  const current = report.strips.find(
    (r) => r.status === "delayed" || r.status === "waiting" || r.status === "stale",
  )?.period;
  const [selection, pick] = useState<Period>();
  const period = selection ?? current ?? "day";
  const tiles = report.strips.filter((x) => x.period === period);
  const market = tiles[0].day;
  const flow = tiles.filter(
    (x) =>
      x.reading?.flow &&
      (x.status === "closed" || (x.status === "delayed" && now - x.reading.through <= MAX_DELAY)),
  );
  return (
    <section aria-label="Session comparison">
      <div className={s.line}>
        <div className={s.periods} role="group" aria-label="Session window">
          {(["overnight", "day"] as const).map((k) => (
            <button type="button" key={k} aria-pressed={period === k} onClick={() => pick(k)}>
              {names[k]}
            </button>
          ))}
        </div>
        <small>{dayKeyLabel(market)} ET</small>
      </div>
      <p className={s.hint}>
        {period === "day" ? etWindowLabel("09:30", "15:30") : etWindowLabel("02:00", "09:30")} ·{" "}
        {period === "day" ? "Ends earlier on short days." : "Starts when Aegis can take its first idea."}
      </p>
      <div className={s.duo}>
        {tiles.map((item) => (
          <SessionTile item={item} key={item.symbol} now={now} />
        ))}
      </div>
      <p>
        Each market starts from its own open. A <Term k="sessionStrength">score of 1×</Term> is one usual range for
        this window. The dashed line shows the latest <Term k="vwap" /> estimate.
      </p>
      <details className={s.more}>
        <summary>What makes a block fresh?</summary>
        <p>
          The first confirmed <Term k="orderBlock" /> is fresh until price comes back. Several candles inside count
          as one return. A new visit counts only after price leaves. A close one tick beyond the far side ends the
          block.
        </p>
        <p>
          Scores use at least 25 complete sessions from the prior 50 calendar days. A missing reading stays blank.
        </p>
      </details>
      <details className={s.more}>
        <summary>Order flow · {flow.length ? "Available" : "Feed needed"}</summary>
        <p>
          <Term k="cvd" /> needs trades classified by side. <Term k="bookImbalance" /> needs quantities at the bid
          and ask. Candles alone cannot supply these figures. Neither affects the twin.
        </p>
        {flow.map(({ symbol, reading: q }) => (
          <p key={symbol}>
            {symbol} · {q!.flow!.source} · {clockIn(q!.through, zone)} {zone}
            <br />
            CVD {q!.flow!.cvd.toLocaleString()} contracts · Book imbalance {(q!.flow!.imbalance * 100).toFixed(1)}%
          </p>
        ))}
      </details>
    </section>
  );
}

function count(n: number, one: string, plural = one + "s") {
  return n + " " + (n === 1 ? one : plural);
}

function Twin({ trial: t, through }: { trial: Trial; through: number }) {
  const { mask } = usePrivacy(),
    { zone } = useZone();
  const pair = t.comparison;
  const summary =
    t.status === "incomplete"
      ? "Missing prices or an unfinished order prevent a complete comparison."
      : t.status === "parity"
        ? "The control could not match the original fills. Results are hidden."
        : !pair
          ? !t.accepted
            ? "Waiting for the first eligible paper entry."
            : "Collecting entries until the session closes."
          : !t.covered
            ? "Both accounts kept the same entries. No timely readings yet."
            : pair.change > 0
              ? "The twin finished ahead on completed days."
              : pair.change < 0
                ? "The original finished ahead on completed days."
                : "Both accounts finished level on completed days.";
  return (
    <section aria-label="Parallel paper accounts">
      <div className={s.banner}>
        <small>
          Campaign {t.campaign} · From {t.starts} ET
        </small>
        <h3 className={!pair ? s.amber : ""}>{summary}</h3>
        <p>
          The twin can only skip a paper entry. It needs a fresh block, the session move and price versus VWAP all
          pointing against that trade.
        </p>
        <small>
          Registered {dateTimeIn(t.registered, zone)} {zone} · Learner through {dateTimeIn(through, zone)} {zone}
        </small>
      </div>
      <div className={s.totals}>
        <span>
          <b>{t.accepted}</b>Accepted
        </span>
        <span>
          <b>{t.covered}</b>Checked
        </span>
        <span>
          <b>{t.skipped}</b>Would skip
        </span>
      </div>
      {t.accepted > t.covered && <p>Kept without a usable reading · {t.accepted - t.covered}</p>}
      {t.pending > 0 && <p>Waiting for the session to close · {t.pending}</p>}
      {pair && (
        <ShowNumbers label="Compare both accounts" hideLabel="Hide account results">
          <div className={s.duo}>
            {[pair.original, pair.twin].map((p, i) => (
              <div className={s.tile} key={i}>
                <small>{i ? "Twin bot" : "Original bot"}</small>
                <strong className={s.cash}>{mask(money(p.net))}</strong>
                <small>{count(p.closed, "closed trade")}</small>
                <small>Largest drop at daily closes</small>
                <b>{mask(money(p.drawdown, false))}</b>
              </div>
            ))}
          </div>
          <div className={s.line}>
            <b>Difference after costs</b>
            <b>{mask(money(pair.change))}</b>
          </div>
          <p>
            {count(t.avoided, "loss", "losses")} avoided · {count(t.missed, "win")} missed. Both use the same
            limits, fill rules and fees. Sizing can change as each balance changes.
          </p>
          <details className={s.more}>
            <summary>Daily results · {count(pair.days.length, "day")}</summary>
            {pair.days.map((d, i) => (
              <div className={s.line} key={d}>
                <span>{dayKeyLabel(d)}</span>
                <span>
                  {mask(money(pair.original.daily[i]))} → {mask(money(pair.twin.daily[i]))}
                </span>
              </div>
            ))}
          </details>
        </ShowNumbers>
      )}
      {!!t.latest.length && (
        <details className={s.more}>
          <summary>Recent decisions</summary>
          {t.latest.map((c) => (
            <div key={c.id} className={s.line}>
              <span>
                {c.symbol} {c.side.toLowerCase()}
                <small>
                  {dateTimeIn(c.time, zone)} {zone}
                </small>
              </span>
              <b>{c.skip == null ? "No reading" : c.skip ? "Would skip" : "Keep"}</b>
            </div>
          ))}
        </details>
      )}
      <p>
        Both accounts start fresh. Only a snapshot saved before the learner records its delayed decision can change
        the twin. This trial cannot change the main bot or qualify a strategy.
      </p>
    </section>
  );
}

function EdgeTrade({ row: r }: { row: EdgeRow }) {
  const { mask } = usePrivacy(),
    { zone } = useZone();
  const q = r.snapshot;
  return (
    <details className={s.trade}>
      <summary>
        <span>
          <b>
            {r.symbol} {r.side.toLowerCase()}
          </b>
          <small>
            {dateTimeIn(r.at, zone)} {zone}
          </small>
        </span>
        <span className={s.end}>
          {mask(money(r.net))}
          <small>{q ? zoneName(q.zone) : "No reading"}</small>
        </span>
      </summary>
      <div className={s.expand}>
        <small>
          {names[r.period]} · Campaign {r.campaign} · {r.origin === "prospective" ? "Recorded" : "Replay"} · #
          {r.id}
        </small>
        <p>
          {q ? (
            <>
              At {priceText(q.last)}, strength was {scoreText(q.score)}. {location(q)}
              {q.vwap !== null ? ` at ${priceText(q.vwap)}` : ""}.
            </>
          ) : (
            "The saved prices could not confirm a session reading."
          )}
        </p>
        {q?.zone && (
          <p>
            {q.zone.side > 0 ? "Bullish" : "Bearish"} block · {priceText(Math.min(q.zone.near, q.zone.far))}–
            {priceText(Math.max(q.zone.near, q.zone.far))} · {zoneName(q.zone)}
          </p>
        )}
        <div className={s.columns}>
          {horizons.map((m, i) => (
            <span key={m}>
              <small>{m} min</small>
              <b data-sign={Math.sign(r.moves[i] ?? 0)}>{r.moves[i] === null ? "—" : moveText(r.moves[i]!)}</b>
              {r.held[i] !== null && <small>{r.held[i] ? "Held" : "Broke"}</small>}
            </span>
          ))}
        </div>
        <small>
          Points from the decision price. A block holds until a five-minute close crosses its failure level.
        </small>
        {r.originalSkip && (
          <p className={s.amber}>The original daytime block rule would have skipped this trade.</p>
        )}
      </div>
    </details>
  );
}

function Edge({ rows }: { rows: EdgeRow[] }) {
  const [market, symbol] = useState("All"),
    [group, pick] = useState("All trades"),
    [limit, more] = useState(8);
  const { mask } = usePrivacy();
  const shown = rows.filter((r) => {
    if (market !== "All" && r.symbol !== market) return false;
    const z = r.snapshot?.zone;
    switch (group) {
      case "Overnight":
        return r.period === "overnight";
      case "US daytime":
        return r.period === "day";
      case "Fresh block":
        return z && !z.failed && !z.visits;
      case "One return":
        return z && !z.failed && z.visits === 1;
      case "Repeated returns":
        return z && !z.failed && z.visits > 1;
      case "Against VWAP":
        return r.snapshot?.vwap != null && (r.side === "LONG" ? 1 : -1) * (r.snapshot.last - r.snapshot.vwap) < 0;
      case "Day rule skips":
        return r.originalSkip;
      default:
        return true;
    }
  });
  const dropped = rows.filter((r) => r.originalSkip);
  const amount = (set: EdgeRow[]) => set.reduce((n, r) => n + Math.round(r.net * 100), 0) / 100;
  const eligible = rows.filter((r) => r.period === "day" && r.snapshot?.score != null);
  return (
    <section aria-label="Trade outcomes">
      <h3>What happened after entry?</h3>
      <p>
        Each column counts trades that moved in the bot’s direction from the decision price. Later moves can happen
        after an exit.
      </p>
      <div className={s.controls}>
        <label>
          Market
          <select
            value={market}
            onChange={(e) => {
              symbol(e.target.value);
              more(8);
            }}
          >
            {["All", "MES", "MNQ"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Group
          <select
            value={group}
            onChange={(e) => {
              pick(e.target.value);
              more(8);
            }}
          >
            {[
              "All trades",
              "Overnight",
              "US daytime",
              "Fresh block",
              "One return",
              "Repeated returns",
              "Against VWAP",
              "Day rule skips",
            ].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div aria-live="polite">
        {shown.length ? (
          <>
            <div className={s.columns}>
              {horizons.map((m, i) => {
                const available = shown.filter((r) => r.moves[i] !== null),
                  n = available.filter((r) => r.moves[i]! > 0).length;
                return (
                  <span key={m}>
                    <small>{m} min</small>
                    <b>{available.length ? `${n}/${available.length}` : "—"}</b>
                    <i aria-hidden="true">
                      <i style={{ width: (available.length ? (100 * n) / available.length : 0) + "%" }} />
                    </i>
                  </span>
                );
              })}
            </div>
            <small>
              {count(shown.length, "closed trade")} · Missing or unfinished periods stay out of each count.
            </small>
          </>
        ) : (
          <p className={s.amber}>No closed trades match this group yet.</p>
        )}
      </div>
      {!!shown.length && (
        <ShowNumbers label="Review these trades" hideLabel="Hide trade details">
          <div className={s.line}>
            <b>Recorded net after costs</b>
            <b>{mask(money(amount(shown)))}</b>
          </div>
          <p>
            Positive points favor the original direction. Open a trade to see its block, VWAP and later prices.
          </p>
          {shown.slice(0, limit).map((r) => (
            <EdgeTrade key={r.id} row={r} />
          ))}
          {limit < shown.length && (
            <button type="button" className={s.link} onClick={() => more(limit + 12)}>
              Show more trades · {shown.length - limit} left
            </button>
          )}
        </ShowNumbers>
      )}
      {!!rows.length && (
        <ShowNumbers label="Original daytime rule · all campaigns" hideLabel="Hide daytime audit">
          <p>
            {eligible.length} of {count(rows.length, "trade")} could be checked. The original rule would have
            skipped {dropped.length} when session strength and the first active block both opposed the trade.
          </p>
          <div className={s.line}>
            <span>Recorded net</span>
            <b>{mask(money(amount(rows)))}</b>
          </div>
          <div className={s.line}>
            <span>After removing those trades</span>
            <b>{mask(money(amount(rows) - amount(dropped)))}</b>
          </div>
          <div className={s.line}>
            <span>Change</span>
            <b>{mask(money(-amount(dropped)))}</b>
          </div>
          <p>
            Historical estimate only. All other sizes, fills and exits stay fixed. The full account replay and the
            new twin are separate tests.
          </p>
        </ShowNumbers>
      )}
      <p>
        Historical reconstruction · Closed paper trades from all campaigns, including replays. The twin starts with
        new decisions only.
      </p>
    </section>
  );
}

export default function PaperLab() {
  const { zone } = useZone();
  const [tab, setTab] = useState<(typeof tabs)[number]>("Sessions");
  const [data, set] = useState<LabReport | null>();
  const [error, failed] = useState(false),
    [attempt, retry] = useState(0);
  const [now, clock] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const res = await fetch("/api/session-strength/lab", { signal: controller.signal });
        if (!res.ok) throw Error();
        const report = await res.json();
        if (controller.signal.aborted) return;
        set(report.status === "waiting" ? null : report);
        failed(false);
      } catch {
        if (!controller.signal.aborted) failed(true);
      } finally {
        loading = false;
      }
    };
    const tick = () => clock(Math.floor(Date.now() / 1000));
    tick();
    void refresh();
    const timer = setInterval(refresh, 180000),
      time = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      clearInterval(time);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [attempt]);
  return (
    <div className={s.lab}>
      {error && (
        <div className={s.line}>
          <span role="status" className={s.amber}>
            {data ? "Refresh failed. Last saved view." : "Paper lab could not load."}
          </span>
          <button
            className={s.link}
            type="button"
            onClick={() => {
              failed(false);
              retry(attempt + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {!data && !error && (
        <p role="status">
          {data === undefined
            ? "Loading session readings…"
            : "Waiting for the first market update. The original bot continues as usual."}
        </p>
      )}
      {data && (
        <>
          <div className={s.tabs} role="group" aria-label="Paper lab views">
            {tabs.map((name) => (
              <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
                {name}
              </button>
            ))}
          </div>
          <div className={s.line}>
            <small>
              Delayed · {dateTimeIn(data.updated, zone)} {zone}
            </small>
            <button className={s.link} type="button" onClick={() => retry(attempt + 1)}>
              Refresh
            </button>
          </div>
          {now - data.updated > 2700 && (
            <p className={s.amber}>Showing a saved snapshot. The next update has not arrived.</p>
          )}
          {tab === "Sessions" ? (
            <Sessions report={data} now={now} />
          ) : tab === "Twin bot" ? (
            <Twin trial={data.trial} through={data.through} />
          ) : (
            <Edge rows={data.edges} />
          )}
        </>
      )}
    </div>
  );
}
