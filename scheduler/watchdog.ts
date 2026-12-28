import type { PoolClient } from "pg";
import expected from "@/lib/engine/expected-streams.json";
import { tradingDaysBetween } from "@/lib/time/trading-days";
import { database, type Deployment, type Event } from "./database";
import { GRACE, latestProblem, reconcile, slotAt, WATCH_CRONS, type Observation, type Incident } from "./slots";

export type Notify = (text: string) => Promise<void>;
interface WatchDeployment extends Deployment { TELEGRAM_BOT_TOKEN: string; TELEGRAM_CHAT_ID: string }

// An acknowledgement is mandatory. A failed delivery leaves the incident
// unchanged so the next invocation will try it again.
export async function transition(previous: Incident | null, current: Incident | null, notify: Notify) {
  if (current && !previous)
    await notify("Aegis paper check incomplete at " + new Date(current.slot).toISOString() + " UTC. " + current.reason);
  else if (previous && !current)
    await notify("Aegis paper checks recovered. The engine, market batch, learner and forward check completed.");
  return current;
}
export async function telegram(env: WatchDeployment, text: string) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) throw Error("Missing alert destination");
  const r = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
    headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
  });
  if (!r.ok || (await r.json() as { ok?: boolean }).ok !== true) throw Error("Alert unacknowledged");
}

export async function observations(c: PoolClient, from: number, to: number): Promise<Observation[]> {
  const rows = (await c.query(`SELECT slot,started,finished,state,stage,receipt,verified
    FROM aegis_private.scheduler_health WHERE slot BETWEEN $1 AND $2 ORDER BY slot,id`,
    [new Date(from), new Date(to)])).rows;
  return rows.map(r => ({ slot: +new Date(r.slot), started: +new Date(r.started),
    finished: r.finished ? +new Date(r.finished) : null, state: r.state, stage: r.stage,
    receipt: r.verified === true ? r.receipt : null }));
}

export async function monitor(c: PoolClient, due: number, sha: string, notify: Notify) {
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='10s'");
    const control = (await c.query("SELECT * FROM aegis_private.scheduler_control WHERE singleton")).rows[0];
    if (control.mode !== "cloudflare" || control.build !== sha || due < +new Date(control.active_from)) {
      await c.query("ROLLBACK");
      return;
    }
    const prior = (await c.query("SELECT * FROM aegis_private.scheduler_watch WHERE singleton FOR UPDATE")).rows[0];
    if (prior.checked && +new Date(prior.checked) >= due) { await c.query("ROLLBACK"); return; }
    const from = Math.max(+new Date(control.active_from), due - 3 * 86400_000);
    const report = reconcile(from, due, await observations(c, from, due));
    let incident = latestProblem(report, prior.incident);
    const slot = slotAt(due);
    if (slot && !slot.holiday && !incident) {
      const summary = (await c.query("SELECT * FROM aegis_private.scheduler_summary")).rows[0];
      const streams = (await c.query("SELECT * FROM aegis_private.scheduler_streams")).rows;
      const limits: Record<string, number> = expected.silenceTradingDaysByStream;
      const silent = expected.streams.some(key => {
        const t = streams.find(s => s.stream === key)?.newest ?? summary.first_run;
        return t && tradingDaysBetween(+new Date(t) / 1000, due / 1000) >= (limits[key] ?? expected.silenceTradingDays);
      });
      if (Number(summary.stuck) > 0 || silent) incident = { slot: due, reason: silent ? "source stream silent" : "virtual position stalled" };
    }
    // A closure cannot resolve an existing alert or create one for a scheduled rest.
    if (slot?.holiday) incident = prior.incident;
    await transition(prior.incident, incident, notify);
    await c.query("UPDATE aegis_private.scheduler_watch SET checked=$1,incident=$2 WHERE singleton", [new Date(due), incident]);
    await c.query("COMMIT");
    console.log(JSON.stringify({ due, incident, totals: report.totals, duplicateAttempts: report.duplicateAttempts, duplicateWrites: report.duplicateWrites }));
    return { incident, report };
  } catch (error) {
    await c.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

export default {
  async scheduled(event: Event, env: WatchDeployment) {
    event.noRetry();
    if (env.ENABLED !== "true") return;
    const due = event.scheduledTime - GRACE;
    let attempted = false;
    try {
      const slot = slotAt(due);
      if (!slot || event.cron !== WATCH_CRONS[slot.index]) throw Error("Unexpected monitor timer");
      await database(env, "watchdog", c => monitor(c, due, env.BUILD_SHA, async text => {
        attempted = true;
        await telegram(env, text);
      }));
    } catch {
      // If the database is unavailable the watchdog still owns an independent delivery path.
      if (!attempted) await telegram(env, "Aegis paper watchdog cannot verify completion. Check the monitor and database.").catch(() => {});
      throw Error("Aegis watchdog could not verify or deliver status");
    }
  },
};
