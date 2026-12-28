import type { PoolClient } from "pg";
import type { Incident } from "./slots";

export type Kind = "opened" | "reminder" | "recovered" | "database" | "probe" | "delivery" | "verified" | "budget";
export type Channel = "workers-logs" | "telegram";
export type Signal = { id: string; incident: string; kind: Kind; due: number };
export type Notify = (text: string) => Promise<void>;

export function signal(kind: Kind, due: number, opened = due): Signal {
  const incident = "aegis-paper-" + opened;
  return { id: incident + "-" + kind + "-" + due, incident, kind, due };
}
export function emit(s: Signal) {
  const alert = !["recovered", "verified"].includes(s.kind);
  const record = { event: alert ? "aegis_paper_alert" : s.kind === "verified" ? "aegis_paper_verified" : "aegis_paper_recovery",
    message: alert ? "AEGIS_PAPER_ALERT" : s.kind === "verified" ? "AEGIS_PAPER_VERIFIED" : "AEGIS_PAPER_RECOVERY",
    kind: s.kind, event_id: s.id, incident_id: s.incident, slot_utc: new Date(s.due).toISOString() };
  if (alert) console.error(record);
  else console.info(record);
}

// Give a continuing incident one stable identity. Log reminders protect against
// lost ingestion. They do not imply that any email was delivered.
export function nextNotice(prior: Incident | null, current: Incident | null, due: number,
  last: number | null, channel: Channel) {
  if (!prior && current) return signal("opened", due, current.slot);
  if (prior && !current) return signal("recovered", due, prior.slot);
  if (prior && current && channel === "workers-logs" && (!last || due - last >= 3600000))
    return signal("reminder", due, prior.slot);
  return null;
}

export function noticeText(kind: Kind, due: number, reason: string) {
  return kind === "recovered" ? "Aegis paper checks recovered. The engine, market batch, learner and forward check completed."
    : "Aegis paper check incomplete at " + new Date(due).toISOString() + " UTC. " + reason;
}

// State and outbox are committed before delivery, independently of the paper
// writer. Keep a failed notification pending. On an ambiguous result the same
// event id can appear twice. A successful console call is only a local emission.
export async function flush(db: PoolClient, channel: Channel, notify: Notify) {
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='10s'");
    const { rows } = await db.query(`SELECT * FROM aegis_private.scheduler_notice WHERE emitted_at IS NULL
      ORDER BY due LIMIT 2 FOR UPDATE`);
    for (const r of rows) {
      if (channel !== r.channel) throw Error("Outstanding notice requires its original channel");
      const due = +new Date(r.due);
      if (channel === "workers-logs") emit({ id: r.id, incident: r.incident_id, kind: r.kind, due });
      else await notify(noticeText(r.kind, due, r.reason) + " [" + r.id + "]");
      await db.query(`UPDATE aegis_private.scheduler_notice SET emitted_at=clock_timestamp(),
        telegram_ack_at=CASE WHEN channel='telegram' THEN clock_timestamp() END WHERE id=$1`, [r.id]);
    }
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  }
}
