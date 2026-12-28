import { reserveLease } from "./lease";
import type { PoolClient } from "pg";
import expected from "@/lib/engine/expected-streams.json";
import { tradingDaysBetween } from "@/lib/time/trading-days";
import { database, type Deployment, type Event } from "./database";
import { GRACE, MINUTE, latestProblem, reconcile, slotAt, WATCH_CRONS, type Observation, type Incident } from "./slots";

import { emit, flush, nextNotice, noticeText, signal, type Channel, type Notify } from "./alerts";
import { scheduledMinute, utc, windowFor, type Window } from "./window";

interface WatchDeployment extends Deployment { ALERT_MODE?: string; PROBE_UTC?: string; TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_ID?: string }

// Pure transition helper used by incident reconstruction and the fixture.
export async function transition(previous: Incident | null, current: Incident | null, notify: Notify) {
  const due = current?.slot ?? previous?.slot ?? 0;
  const event = nextNotice(previous, current, due, null, "telegram");
  if (event) await notify(noticeText(event.kind, due, current?.reason ?? ""));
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

export async function monitor(c: PoolClient, due: number, sha: string, notify: Notify,
  channel: Channel = "telegram", window?: Window) {
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='10s'");
    const control = (await c.query("SELECT * FROM aegis_private.scheduler_control WHERE singleton")).rows[0];
    if (control.mode !== "cloudflare" || control.build !== sha || due < +new Date(control.active_from) ||
        due + 600000 > +new Date(control.active_until)) {
      await c.query("ROLLBACK");
      return;
    }
    if (window && (+new Date(control.active_from) !== window.start || +new Date(control.active_until) !== window.end))
      throw Error("Watchdog release bounds disagree");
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
    // Never acknowledge recovery on a rest or inform the owner of a
    // scheduled break as a failure. Preserve the opening slot across repeats.
    const rest = report.rows.at(-1)?.result === "expected-skip";
    if (rest) incident = prior.incident;
    if (incident && prior.incident) incident = { slot: prior.incident.slot, reason: incident.reason };
    const notice = rest ? null : nextNotice(prior.incident, incident, due,
      prior.last_notice && +new Date(prior.last_notice), channel);
    if (window && Date.now() >= window.end) { await c.query("ROLLBACK"); return; }
    if (notice) await c.query(`INSERT INTO aegis_private.scheduler_notice
      (id,incident_id,due,kind,reason,channel) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [notice.id, notice.incident, new Date(due), notice.kind, incident?.reason ?? "", channel]);
    await c.query(`UPDATE aegis_private.scheduler_watch SET checked=$1,incident=$2,
      last_notice=CASE WHEN $3 THEN $1 ELSE last_notice END WHERE singleton`, [new Date(due), incident, !!notice]);
    await c.query("COMMIT");
    await flush(c, channel, notify);
    if (channel === "workers-logs" && !rest && !incident && !notice) emit(signal("verified", due));
    return { incident, report };
  } catch (error) {
    await c.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

function probe(target: string, cron: string, minute: number | null, now: number) {
  const skip = (reason: string) => console.info({ event: "aegis_paper_probe_skipped", reason,
    slot_utc: minute === null ? null : new Date(minute).toISOString() });
  if (minute === null) return skip("invalid_or_future_timestamp");
  let expected: number;
  try { expected = utc(target); } catch { return skip("invalid_target"); }
  if (expected !== minute) return skip("different_minute");
  if (now >= minute + 2 * MINUTE) return skip("expired");
  const slot = slotAt(minute - GRACE);
  if (!slot || cron !== WATCH_CRONS[slot.index]) return skip("unexpected_timer");
  emit(signal("probe", minute));
}

export default {
  async scheduled(event: Event, env: WatchDeployment) {
    event.noRetry();
    const started = Date.now(), minute = scheduledMinute(event.scheduledTime, started);
    if (env.ENABLED !== "true") {
      // Separate one-slot delivery drill. Never opens a socket or touches state.
      if (env.ALERT_MODE === "workers-logs" && env.PROBE_UTC) probe(env.PROBE_UTC, event.cron, minute, started);
      return;
    }
    if (minute === null) return;
    const due = minute - GRACE;
    const window = windowFor(env, minute, true, started);
    if (!window) return;
    const channel = env.ALERT_MODE;
    if (channel !== "workers-logs" && channel !== "telegram") throw Error("Choose a watchdog channel");
    const slot = slotAt(due);
    if (!slot || event.cron !== WATCH_CRONS[slot.index]) throw Error("Unexpected monitor timer");
    try { reserveLease(env.LEASE_USAGE, window); }
    catch {
      const fault = signal("budget", due);
      emit(fault);
      if (channel === "telegram") await telegram(env, "Aegis paper lease budget refused. [" + fault.id + "]");
      throw Error("Paper lease budget refused");
    }
    let deliveryFailed = false;
    try {
      await database(env, "watchdog", c => monitor(c, due, env.BUILD_SHA, async text => {
        try { await telegram(env, text); }
        catch { deliveryFailed = true; throw Error("Unacknowledged Telegram notice"); }
      }, channel, window));
    } catch {
      // Even without PostgreSQL, a deterministic per-slot signal reaches
      // Workers Logs. The monitor threshold groups duplicate outage reports.
      if (Date.now() >= window.end) return;
      const fault = signal(deliveryFailed ? "delivery" : "database", due);
      emit(fault);
      if (!deliveryFailed && channel === "telegram")
        await telegram(env, "Aegis paper watchdog cannot verify completion. [" + fault.id + "]").catch(() => {});
      throw Error("Aegis watchdog could not verify or deliver status");
    }
  },
};
