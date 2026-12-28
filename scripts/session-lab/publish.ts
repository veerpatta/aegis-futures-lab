// Optional, after the normal learner pass. The only writes are to the lab.
// Publishing a complete snapshot makes the reader a single small public GET.
import type { PoolClient, Pool } from "pg";
import { DEFAULT_BAR_SOURCE } from "@/lib/data/source";
import type { ExpSymbol } from "@/lib/experiment/types";
import type { ExpOverview } from "@/lib/experiment/view";
import { byDay, MAX_DELAY, shiftDay, SYMBOLS, windowFor, type Baseline } from "@/lib/session-strength/model";
import {
  LAB,
  PERIODS,
  atCutoff,
  displayDay,
  periodAt,
  sessionBase,
  span,
  strip,
  type Depth,
  type Market,
  type Period,
  type Snapshot,
} from "@/lib/session-lab/readings";
import {
  edgeRow,
  seconds,
  startDay,
  trial,
  type Frozen,
  type LabReport,
  type Order,
} from "@/lib/session-lab/report";

type Published = LabReport & { bases: Baseline[] };
const takeFields = `id,experiment_id,campaign,symbol,side,session_key,decided_at,info_cutoff,recorded_at,
provenance,action,qty,ref_price,idea,position_status,cancel_reason,fill_ts,fill_price,exit_ts,exit_price,
exit_reason,fees,net,mode`;

async function loadBars(db: PoolClient, days: Set<string>, now: number) {
  const out: Market = { MES: [], MNQ: [] };
  const bounds = [...days]
    .sort()
    .map((day) => ({ start: span(day, "overnight").start - 300, end: windowFor(day).end }));
  // Send only requested days. The close of the 01:55 candle can price a 02:00 decision.
  const { rows } = await db.query(
    `SELECT b.symbol, b.time::float8, b.open::float8,b.high::float8,b.low::float8,b.close::float8,b.volume::float8
 FROM jsonb_to_recordset($1::jsonb) AS w(start bigint,"end" bigint)
 JOIN public.bars_5m b ON b.time>=w.start AND b.time<w."end"
 WHERE b.symbol IN ('MES','MNQ') AND b.source=$2 AND b.time <= $3
 ORDER BY b.time`,
    [JSON.stringify(bounds), DEFAULT_BAR_SOURCE, now - 300],
  );
  for (const { symbol, ...b } of rows) out[symbol as ExpSymbol].push(b as Market["MES"][number]);
  return out;
}

export async function publishLabPass(db: PoolClient, sha: string) {
  await db.query(
    `INSERT INTO aegis_private.lab_registrations(version,code_sha) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [LAB, sha],
  );
  const state = await db.query(
    `SELECT o.experiment,o.risk,o.account->>'data_as_of' AS horizon,extract(epoch from r.registered_at)::float8 AS registered,
     floor(extract(epoch from clock_timestamp()))::float8 AS now, p.report
   FROM public.experiment_overview o JOIN aegis_private.lab_registrations r ON r.version=$1
   LEFT JOIN public.session_lab p ON p.version=r.version WHERE o.lineage='learner'`,
    [LAB],
  );
  const status = state.rows[0];
  if (!status || status.experiment.mode !== "live" || !status.horizon) throw Error("No learner clock");
  const settings: Pick<ExpOverview, "experiment" | "risk"> = status;
  const { now, registered }: { now: number; registered: number } = status;
  const through = Math.min(now, seconds(status.horizon));
  if (!Number.isFinite(through)) throw Error("No market clock");
  const previous: Published | undefined = status.report;
  const prior = new Map(previous?.edges.filter((x) => x.complete).map((x) => [x.id, x]));
  function reusable(r: Order) {
    const existing = prior.get(r.id);
    if (
      existing &&
      existing.net === r.net &&
      existing.ref === r.ref_price &&
      existing.at === seconds(r.decided_at) &&
      existing.cutoff === seconds(r.info_cutoff) &&
      existing.side === r.side &&
      existing.symbol === r.symbol &&
      existing.origin === r.provenance &&
      existing.campaign === r.campaign &&
      existing.day === r.session_key
    )
      return existing;
  }
  const orders: Order[] = (
    await db.query(`SELECT row_to_json(t) AS item FROM (SELECT ${takeFields} FROM public.experiment_trades
   WHERE lineage='learner' AND action='take' AND mode='live' AND provenance<>'synthetic' AND symbol IN ('MES','MNQ') ORDER BY id) t`)
  ).rows.map((r) => r.item);
  const starts = startDay(registered);
  const today = PERIODS.map((p) => displayDay(now, p));
  const days = new Set(today);
  const bases = new Map<string, Baseline>();
  const ids = new Set<number>();
  const needs = new Map<string, { day: string; period: Period; symbol: ExpSymbol }>();
  function want(symbol: ExpSymbol, day: string, period: Period) {
    days.add(day);
    const key = [symbol, period, day].join("/");
    const idx = PERIODS.indexOf(period) * 2 + SYMBOLS.indexOf(symbol);
    const old = previous?.bases?.[idx];
    if (old?.day === day && old.symbol === symbol) bases.set(key, old);
    else if (!needs.has(key)) {
      needs.set(key, { symbol, day, period });
      for (let i = 1; i <= 50; i++) {
        const past = shiftDay(day, -i);
        if (windowFor(past).session) days.add(past);
      }
    }
    return key;
  }
  const panels = PERIODS.flatMap((period, i) =>
    SYMBOLS.map((symbol) => ({ symbol, period, day: today[i], key: want(symbol, today[i], period) })),
  );
  for (const r of orders) {
    if (r.experiment_id === status.experiment.id && r.session_key >= starts) {
      days.add(r.session_key);
      ids.add(seconds(r.info_cutoff));
    }
    if (r.position_status === "closed" && !reusable(r))
      want(r.symbol, r.session_key, periodAt(r.session_key, seconds(r.info_cutoff)));
  }
  const market = await loadBars(db, days, now);
  const history = { MES: byDay(market.MES), MNQ: byDay(market.MNQ) };
  for (const [key, { symbol, day, period }] of needs)
    bases.set(key, sessionBase(symbol, day, period, history[symbol]));
  const depth: Record<ExpSymbol, Depth[]> = { MES: [], MNQ: [] };
  const depthRows = await db.query(
    `SELECT symbol,bar_time::float8 AS time,vendor AS source,buy_qty::float8 AS buys,sell_qty::float8 AS sells,
   bid_qty::float8 AS bid,ask_qty::float8 AS ask,extract(epoch from received_at)::float8 AS received
   FROM aegis_private.lab_order_flow WHERE bar_time>=$1 AND bar_time<$2`,
    [Math.min(...panels.map((p) => span(p.day, p.period).start)), now],
  );
  for (const { symbol, ...d } of depthRows.rows) depth[symbol as ExpSymbol].push(d as Depth);
  const observations: Snapshot[] = [];
  const strips = panels.map(({ symbol, day, period, key }) => {
    const bars = history[symbol].get(day) ?? [],
      base = bases.get(key)!;
    const w = span(day, period);
    // Price-only observations are frozen for both directions, even if no order arrives.
    // No trade outcomes, side, learner prediction or later candles enter a reading.
    for (let t = Math.floor(now / 300) * 300; t > now - MAX_DELAY && t >= registered; t -= 300) {
      if (t <= w.start || t > w.end || periodAt(day, t) !== period) continue;
      const reading = atCutoff(symbol, day, period, t, bars, base, depth[symbol], now);
      if (reading) observations.push(reading);
    }
    return strip(symbol, period, now, bars, base, depth[symbol]);
  });
  if (observations.length) {
    await db.query(
      `INSERT INTO aegis_private.lab_observations(version,symbol,cutoff,reading)
     SELECT $1, x->>'symbol', (x->>'through')::bigint, x FROM jsonb_array_elements($2::jsonb) x
     WHERE to_timestamp((x->>'through')::bigint+1200)>clock_timestamp()+interval '1 second'
     ON CONFLICT DO NOTHING`,
      [LAB, JSON.stringify(observations)],
    );
  }
  const frozen = new Map<string, Frozen>();
  const calls = await db.query(
    `SELECT symbol,cutoff,reading,extract(epoch from saved_at)::float8 AS saved
   FROM aegis_private.lab_observations WHERE version=$1 AND cutoff=ANY($2::bigint[])`,
    [LAB, [...ids]],
  );
  for (const c of calls.rows) frozen.set(c.symbol + ":" + c.cutoff, { reading: c.reading, saved: c.saved });
  const edges = orders
    .filter((r) => r.position_status === "closed")
    .map((r) => {
      const existing = reusable(r);
      if (existing) return existing;
      const period = periodAt(r.session_key, seconds(r.info_cutoff));
      const base = bases.get([r.symbol, period, r.session_key].join("/"));
      if (!base) throw Error("Trade history changed");
      return edgeRow(r, history[r.symbol].get(r.session_key) ?? [], base, now);
    })
    .reverse();
  const report: Published = {
    version: LAB,
    updated: now,
    through,
    strips,
    edges,
    bases: panels.map((p) => bases.get(p.key)!),
    trial: trial(settings, orders, market, frozen, registered, through),
  };
  await db.query(
    `INSERT INTO public.session_lab(version,report) VALUES ($1,$2::jsonb)
    ON CONFLICT(version) DO UPDATE SET report=excluded.report,published_at=clock_timestamp()`,
    [LAB, JSON.stringify(report)],
  );
  return report;
}

export async function publishLab(pool: Pool, sha: string) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL statement_timeout='12s'");
    const lock = await db.query("SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired", [LAB]);
    if (!lock.rows[0]?.acquired) {
      await db.query("ROLLBACK");
      return;
    }
    const report = await publishLabPass(db, sha);
    await db.query("COMMIT");
    return report;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}
