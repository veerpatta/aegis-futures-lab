import type { PoolClient } from "pg";
import { withEngineSession, savepoint } from "@/lib/neon/server";
import { runSourcePass } from "@/scripts/engine/source-pass";
import { publishPass } from "@/scripts/experiment/publish-pass";
import { PgStore } from "@/lib/experiment/store-pg";
import { runJob } from "@/lib/experiment/jobs";
import { forwardPass } from "@/scripts/tm-study/forward-pass";
import { publishLabPass } from "@/scripts/session-lab/publish";
import { LAB } from "@/lib/session-lab/readings";
import { failedComponents } from "@/lib/engine/markers";
import { STALE_BAR_AGE_MIN } from "@/lib/signals/freshness";
import type { Receipt, Slot } from "./slots";

export type Stage = "claim" | "source" | "market" | "publish" | "learner" | "forward" | "lab" | "complete" | "holiday";
export type Pipeline = (db: PoolClient, slot: Slot, sha: string, stage: (name: Stage) => void) => Promise<Receipt | null>;

export function verifyMarket(ends: Record<string, string | null>, now: number, fresh: boolean) {
  for (const symbol of ["MES", "MNQ"]) {
    const end = Date.parse(ends[symbol] ?? "");
    if (!Number.isSafeInteger(end) || end % 300000 || end > now ||
        (fresh && Math.round((now - end + 300000) / 60000) > STALE_BAR_AGE_MIN)) {
      throw Error("Missing, stale or invalid completed market boundary");
    }
  }
}

// All writes below run on one backend. The original rules choose decision
// provenance from actual observation time, never from the scheduled timestamp.
export const pipeline: Pipeline = async (db, slot, sha, stage) => {
  stage("source");
  const source = await withEngineSession(db, () => runSourcePass({ worker: db, codeSha: sha }));
  if (!Number.isSafeInteger(source.id) || source.holiday !== slot.holiday) throw Error("Unexpected market session");
  if (source.holiday) { stage("holiday"); return null; }
  stage("market");
  verifyMarket(source.activity.marketAsOf, Date.now(), slot.requireFresh);
  stage("publish");
  const published = await publishPass(db, sha, source.id);
  if (!published.batch || published.duplicate) throw Error("Missing or duplicate publication");
  for (const symbol of ["MES", "MNQ"] as const) {
    if (published.watermarks.available?.[symbol] !== Date.parse(source.activity.marketAsOf[symbol]!) / 1000)
      throw Error("Archive does not cover the source pass");
  }
  stage("learner");
  const store = new PgStore(db);
  const campaign = await store.activeExperiment("learner");
  if (!campaign || campaign.mode !== "live" || campaign.executionClock !== "delayed_market")
    throw Error("Expected the existing delayed virtual learner");
  const prior = (await db.query("SELECT extract(epoch FROM data_as_of)::float8 AS t FROM experiment_account WHERE experiment_id=$1",
    [campaign.id])).rows[0];
  const invocationId = "cf:tick:" + slot.ms;
  const tick = await runJob({ job: "tick", invocationId, trigger: "cloudflare", store, lineage: "learner",
    scheduledAt: slot.ms / 1000, codeSha: sha });
  // The tick holds the experiment lock. Reject a stale repeatable-read
  // snapshot if a separate manual status change committed during the source pass.
  await db.query("SELECT id FROM experiments WHERE id=$1 FOR UPDATE", [campaign.id]);
  // Respect an owner stop without disabling source updates. A missing campaign,
  // a busy lock or waiting for a publication cannot use this exception.
  const stopped = campaign.status === "stopped" && tick.status === "skipped" &&
    tick.message === "Campaign stopped; no virtual positions remain.";
  if (tick.experimentId !== campaign.id || (!stopped && (tick.status !== "ok" || tick.counts.publication !== published.batch)))
    throw Error("Missing learner receipt for this publication");
  const proof = (await db.query(`SELECT r.id,extract(epoch FROM a.data_as_of)::float8 AS t,a.backlog_count
    FROM experiment_runs r JOIN experiment_account a ON a.experiment_id=r.experiment_id
    WHERE r.experiment_id=$1 AND r.invocation_id=$2 AND r.finished_at IS NOT NULL
      AND ((r.status='ok' AND r.counts->>'publication'=$3) OR (r.status='skipped' AND $4::boolean))`,
    [campaign.id, invocationId, published.batch, stopped])).rows[0];
  if (!proof || (!stopped && (!Number.isFinite(proof.t) || proof.t !== tick.counts.dataAsOf || proof.backlog_count !== tick.counts.backlog ||
      (prior.t != null && proof.t < prior.t)))) throw Error("Ledger cursor verification failed");
  // Account cursors move on real bar closes only. No made-up movement over a break.
  const horizon = Math.min(published.watermarks.MES!, published.watermarks.MNQ!);
  const ends = (await db.query(`SELECT s, (SELECT time+300 FROM bars_5m WHERE source='yahoo' AND symbol=s
      AND time <= $1::bigint-300 ORDER BY time DESC LIMIT 1) AS t FROM unnest(ARRAY['MES','MNQ']) s`, [horizon])).rows;
  if (ends.length !== 2 || ends.some(x => x.t == null)) throw Error("Incomplete learner input");
  const requiredThrough = Math.min(...ends.map(x => Number(x.t)));
  const components = [...new Set(source.warnings.flatMap(failedComponents))] as string[];
  if (source.fromArchive) components.push("archive-fallback");
  stage("forward");
  let forward = true;
  // A research outage must not undo a completed paper tick. Keep the failed
  // receipt visible to the watchdog. Next pass retries eligible calls once.
  try { await savepoint(db, () => forwardPass(db, sha)); }
  catch { forward = false; components.push("forward"); }
  stage("lab");
  let lab: Receipt["lab"] = "off";
  if (process.env.AEGIS_PAPER_LAB !== "off") {
    try {
      await savepoint(db, async () => {
        const lock = await db.query("SELECT pg_try_advisory_xact_lock(hashtext($1)) AS acquired", [LAB]);
        if (!lock.rows[0]?.acquired) throw Error("Paper lab busy");
        await publishLabPass(db, sha);
      });
      lab = "ok";
    } catch { lab = "failed"; components.push("paper-lab"); }
  }
  stage("complete");
  return { source: source.id, batch: published.batch, tick: Number(proof.id), before: prior.t, dataAsOf: proof.t,
    requiredThrough, backlog: proof.backlog_count, forward, lab, components, stopped };
};
