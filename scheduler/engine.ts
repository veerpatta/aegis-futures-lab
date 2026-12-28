import type { PoolClient } from "pg";
import { bufferAlerts, sendTelegram } from "@/scripts/engine/notify";
import { database, type Deployment, type Event } from "./database";
import { pipeline, type Pipeline, type Stage } from "./pipeline";
import { CRONS, DEADLINE, slotAt, type Slot } from "./slots";

export async function executeSlot(c: PoolClient, slot: Slot, started: number, sha: string, run: Pipeline = pipeline) {
  // The attempt survives a dropped connection. A running row alone is never a success.
  const attempt = (await c.query(`INSERT INTO aegis_private.scheduler_attempt(slot,started,build)
    VALUES ($1,$2,$3) RETURNING id`, [new Date(slot.ms), new Date(started), sha])).rows[0].id;
  let stage: Stage = "claim";
  const messages: string[] = [];
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await c.query("SET LOCAL statement_timeout = '20s'; SET LOCAL lock_timeout = '2s'; SET LOCAL idle_in_transaction_session_timeout = '65s'");
    const claim = (await c.query("SELECT aegis_private.claim_slot($1) AS result", [attempt])).rows[0].result;
    if (claim !== "claimed") {
      const state = claim === "busy" ? "duplicate" : claim;
      await c.query("UPDATE aegis_private.scheduler_attempt SET state=$2,finished=clock_timestamp() WHERE id=$1", [attempt, state]);
      await c.query("COMMIT");
      return { state, attempt };
    }
    if (started < slot.ms || started >= slot.ms + DEADLINE) throw Error("Out of window");
    const receipt = await bufferAlerts(messages, () => run(c, slot, sha, next => { stage = next; }));
    if (slot.holiday !== (receipt === null)) throw Error("Unexpected skip");
    const state = receipt ? "committed" : "skipped";
    const saved = await c.query(`UPDATE aegis_private.scheduler_attempt SET state=$2, stage=$3,
        receipt=$4, finished=clock_timestamp() WHERE id=$1 AND state='running'
        AND clock_timestamp() < slot + interval '10 minutes' RETURNING finished`,
      [attempt, state, stage, receipt ? JSON.stringify(receipt) : null]);
    if (!saved.rowCount) throw Error("Slot expired before commit");
    await c.query("COMMIT");
    for (const message of messages) await sendTelegram(message);
    return { state, attempt, finished: saved.rows[0].finished, receipt };
  } catch {
    // A lost COMMIT reply is ambiguous. Never overwrite a committed receipt.
    await c.query("ROLLBACK").catch(() => {});
    await c.query(`UPDATE aegis_private.scheduler_attempt SET state='failed', stage=$2, finished=clock_timestamp()
      WHERE id=$1 AND state='running'`, [attempt, stage]).catch(() => {});
    throw Error("Paper slot failed at " + stage);
  }
}

export default {
  async scheduled(event: Event, env: Deployment) {
    event.noRetry();
    if (env.ENABLED !== "true") return;
    if (!["0", "1"].includes(process.env.BOT_POLICY_FREEZE ?? "")) throw Error("Policy switch not configured");
    const started = Date.now(), slot = slotAt(event.scheduledTime);
    if (!slot || event.cron !== CRONS[slot.index]) throw Error("Unexpected engine timer");
    try {
      const result = await database(env, "scheduler", c => executeSlot(c, slot, started, env.BUILD_SHA));
      console.log(JSON.stringify({ slot: slot.ms, started, ...result }));
      if (result.state === "fenced") throw Error("Inactive build");
    } catch (error) {
      const message = error instanceof Error && /^Paper slot failed at [a-z]+$/.test(error.message) ? error.message : "Paper scheduler unavailable";
      throw Error(message);
    }
  },
};
