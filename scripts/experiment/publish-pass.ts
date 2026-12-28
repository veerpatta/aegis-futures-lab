/** Publish a completed signal-engine pass. No market fetch, only snapshots.
 * The workflow serializes producer passes through the end of this step.
 *
 * Since 2026-11-06 this publishes every live, filled idea not built on stale
 * bars, INCLUDING ideas from a method its loss guard paused (the snapshot keeps
 * `suppressed`). Each campaign applies its own registered rule when it reads
 * them: v1/v2 still drop paused ideas (visibleSignals), so their decisions are
 * unchanged; v3 decides them too. A row's pause stamp is fixed by its entry time
 * (scripts/engine/breakers.ts), so publishing it early cannot change a later
 * reading of it. */
import type { PoolClient } from "pg";
import { FILLED, publishableSignals } from "@/lib/experiment/opportunities";
import type { SignalRow } from "@/lib/neon/client";
import { isHolidaySkip, readSourceActivity } from "@/lib/engine/activity";
import { publicationWatermarks } from "@/lib/experiment/publication";

/** The caller holds the transaction. Scheduled publication pins the exact
 * heartbeat returned in this transaction, even if timestamps tie. */
export async function publishPass(c: PoolClient, codeSha: string | null, runId?: number) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended('aegis-exp:publish',0))");
  const run = (await (runId === undefined
    ? c.query("SELECT id,status,message FROM engine_runs ORDER BY ran_at DESC,id DESC LIMIT 1")
    : c.query("SELECT id,status,message FROM engine_runs WHERE id=$1 AND source='cloudflare'", [runId]))).rows[0];
  if (!run || run.status !== "ok") throw new Error("The latest signal-engine pass has not completed successfully.");
  if (/\b(MES|MNQ) archive write failed/.test(run.message ?? "")) throw new Error("Required market bars were not archived.");
  // A market-holiday pass looked at no market, so there is no batch to publish.
  // Rest like the engine did (green), so the learner's tick still runs after us.
  if (isHolidaySkip(run.message)) {
    return { batch: null, skipped: "market holiday", run: run.id } as const;
  }
  const source = readSourceActivity(run.message);
  if (!source) throw new Error("The source pass has no completed market boundaries; publication must wait.");
  const id = `engine:${run.id}`;
  const ends = (await c.query("SELECT symbol,max(time)+300 AS t FROM bars_5m WHERE source='yahoo' AND symbol IN ('MES','MNQ') AND time+300<=extract(epoch FROM now()) GROUP BY symbol")).rows;
  if (ends.length !== 2) throw new Error("Both market archives are required.");
  const watermarks = publicationWatermarks(source.marketAsOf,
    Object.fromEntries(ends.map((r) => [r.symbol, Number(r.t)])), Math.floor(Date.now() / 1000));
  const inserted = await c.query("INSERT INTO experiment_source_batches(id,watermarks,source_sha) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
    [id, JSON.stringify(watermarks), codeSha]);
  let ideas = 0;
  if (inserted.rowCount) {
    const rows = (await c.query("SELECT * FROM signals WHERE signal_ts >= now()-interval '8 days' ORDER BY signal_ts,id")).rows as SignalRow[];
    for (const row of publishableSignals(rows)) {
      if ((row.symbol !== "MES" && row.symbol !== "MNQ") || !FILLED.has(row.status)) continue;
      // Keep setup inputs only. Source exits and P&L are never decision inputs.
      const snapshot = { ...row, exit_ts: null, exit_price: null, pnl_usd: null, status: "triggered" };
      const r = await c.query("INSERT INTO experiment_source_ideas(opportunity_key,batch_id,signal_ts,signal_row) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [row.dedupe_key, id, row.signal_ts, JSON.stringify(snapshot)]);
      ideas += r.rowCount ?? 0;
    }
  }
  return { batch: id, newIdeas: ideas, watermarks, duplicate: !inserted.rowCount };
}
