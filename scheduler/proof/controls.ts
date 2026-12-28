import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { Pool, type PoolClient } from "pg";
import { PgStore } from "@/lib/experiment/store-pg";
import { runJob } from "@/lib/experiment/jobs";
import { executeSlot } from "../engine";
import { slotAt, MINUTE } from "../slots";
import { monitor } from "../watchdog";
import { AS_OF } from "./synthetic";
import { seed, SHA } from "./seed";

export async function controls(host: string, port: number) {
  const connect = (user: string) => new Pool({ host, port, database: "proof_3", user });
  const admin = connect("fixture"), writer = connect("aegis_scheduler"), watch = connect("aegis_watchdog");
  const [c, w] = await Promise.all([writer.connect(), watch.connect()]);
  const sql = async (s: string, v: unknown[] = []) => (await admin.query(s,v)).rows[0];
  const store = new PgStore(admin);
  const fixed = slotAt(AS_OF)!;
  const cli = (action: string) => execFileSync(process.execPath, ["--import","tsx","scheduler/proof/private-cli.cjs",
    action,host,String(port)], { stdio: "inherit" });
  try {
    await seed(admin);
    // The writer can neither invent a new account nor inspect private authentication data.
    await assert.rejects(c.query("INSERT INTO experiment_account(experiment_id,equity,peak,day_start_equity) VALUES('learner-99',1,1,1)"), /row-level security/);
    for (const table of ["admin_control_commands", "neon_auth.\"user\"", "private_research.aegis_owner", "aegis_private.scheduler_owner_lock"])
      await assert.rejects(c.query("SELECT * FROM "+table), /permission denied/);
    await assert.rejects(c.query("INSERT INTO experiment_changes(experiment_id,kind,reason,actor,event_key) VALUES('learner-3','paused','unclaimed','owner','fake-owner')"),/row-level security/);
    await assert.rejects(c.query("SELECT * FROM aegis_private.scheduler_owner_next(1)"), /No active claim/);
    await assert.rejects(c.query("SELECT aegis_private.scheduler_owner_finish('fake','applied','bad')"), /no rows/);
    await assert.rejects(w.query("SELECT * FROM aegis_private.scheduler_owner_next(1)"), /permission denied/);
    await assert.rejects(w.query("SELECT * FROM experiment_positions"),/permission denied/);
    assert.equal(Number((await w.query("SELECT stuck FROM aegis_private.scheduler_summary")).rows[0].stuck),0);
    const run = async (action: string, expected: string, status = "applied") => {
      const id = randomUUID();
      await sql(`INSERT INTO admin_control_commands(id,owner_id,action,reason,expected_experiment_id)
        VALUES($1,'test',$2,'Synthetic owner-only text',$3)`,[id,action,expected]);
      const t = Date.now(), slot = { ...fixed, ms:t-3000 };
      await assert.rejects(executeSlot(c, slot, t, SHA, async (_db,_slot,_sha,stage) => {
        stage("source"); throw Error("Feed intentionally unavailable");
      }), /failed at source/);
      const cmd = await sql("SELECT status,result FROM admin_control_commands WHERE id=$1",[id]);
      assert.equal(cmd.status,status,cmd.result);
      const change = await sql("SELECT reason FROM experiment_changes WHERE event_key=$1",["owner-command:"+id]);
      assert.equal(!!change,status==="applied");
      assert(!change?.reason.includes("owner-only"));
      assert.equal((await sql("SELECT count(*) AS n FROM aegis_private.scheduler_owner_lock")).n,0);
    };
    const current = () => store.activeExperiment("learner");
    await run("pause","learner-1","failed");
    await sql('UPDATE neon_auth."user" SET banned=true');
    await run("pause","learner-3","failed");
    await sql('UPDATE neon_auth."user" SET banned=false');
    await run("pause","learner-3");
    assert.equal((await current())?.status,"paused");
    await run("resume","learner-3");
    assert.equal((await current())?.status,"active");
    await run("start","learner-3","failed");
    await run("stop","learner-3");
    assert.equal((await current())?.status,"stopped");
    await run("start","learner-3");
    assert.equal((await current())?.id,"learner-4");
    assert.equal((await current())?.executionClock,"delayed_market");
    assert.equal((await sql("SELECT count(*) n FROM experiment_runs WHERE job='tick'")).n,0);
    for (const [action,expected] of [["pause","paused"],["resume","active"],["stop","stopped"],["start","active"]]) {
      cli(action);
      assert.equal((await current())?.status,expected);
    }
    assert.equal((await current())?.id,"learner-5");
    assert.equal((await sql("SELECT count(*) n FROM experiment_account")).n,3);
    for (const job of ["learn","review"] as const) {
      const result = await runJob({job,invocationId:"fixture-"+job,trigger:"github",store,codeSha:SHA});
      assert.equal(result.status,"ok",result.message);
    }
    cli("daily");
    assert.equal((await sql("SELECT count(*) n FROM learned_stats")).n,6);
    await sql("INSERT INTO bot_policy(actor,stream,action) VALUES('human','fixture','paused'),('model','fixture','observe')");
    await assert.rejects(sql("INSERT INTO bot_policy(actor,stream,action) VALUES('breaker','fixture','paused')"), /fenced/);
    await assert.rejects(sql("INSERT INTO learned_stats(stat_key,date_key,payload) VALUES('daily_funnel','2026-12-21','{}')"), /fenced/);
    await assert.rejects(sql("UPDATE experiment_account SET version=version+1"),/fenced/);
    await sql("UPDATE aegis_private.scheduler_control SET active_until=active_from+interval '24 hours'");
    for (const duration of ["9 minutes","24 hours 1 second"])
      await assert.rejects(sql("UPDATE aegis_private.scheduler_control SET active_until=active_from+$1::interval",[duration]),/check constraint/);
    await assert.rejects(sql("UPDATE aegis_private.scheduler_control SET active_until='infinity'"),/check constraint/);
    await sql("UPDATE aegis_private.scheduler_control SET active_from=clock_timestamp()-interval '20 minutes',active_until=clock_timestamp()-interval '1 minute'");
    const t = Date.now();
    assert.equal((await executeSlot(c,{...fixed,ms:t-900000},t,SHA)).state,"fenced");
    assert.equal((await sql("SELECT count(*) n FROM engine_runs")).n,0);
    const setWindow = async (from: number) => sql("UPDATE aegis_private.scheduler_control SET active_from=$1,active_until=$2",
      [new Date(from),new Date(from+120*MINUTE)]);
    await setWindow(AS_OF);
    const forbidden = async () => { throw Error("Telegram disabled"); };
    for (const minutes of [0,0,15,30,60,75])
      await monitor(w,AS_OF+minutes*MINUTE,SHA,forbidden,"workers-logs");
    const outbox = (await admin.query("SELECT * FROM aegis_private.scheduler_notice ORDER BY due")).rows;
    assert.deepEqual(outbox.map(r=>r.kind),["opened","reminder"]);
    assert.equal(outbox[0].incident_id,outbox[1].incident_id);
    assert(outbox.every(r=>r.emitted_at && !r.telegram_ack_at));
    assert.equal(await monitor(w, AS_OF+120*MINUTE, SHA, forbidden, "workers-logs"),undefined);
    assert.equal((await sql("SELECT count(*) n FROM aegis_private.scheduler_notice")).n,2);
    // Inject a verified receipt in the health-view read only. State changes,
    // rollback, deduplication and emission still use the real restricted DB role.
    const recovery = AS_OF+90*MINUTE;
    const healthy = { query: (q: string, v?: unknown[]) => q.includes("FROM aegis_private.scheduler_health")
      ? { rows: [{slot:new Date(recovery), started:new Date(recovery), finished:new Date(recovery+2000),
          state:"committed", verified:true, receipt:{source:10,batch:"engine:10",tick:2,before:1,
            dataAsOf:2,requiredThrough:2,backlog:0,forward:true,lab:"ok",components:[]}}] }
      : w.query(q,v) } as PoolClient;
    await monitor(healthy,recovery,SHA,forbidden,"workers-logs");
    await monitor(healthy,recovery,SHA,forbidden,"workers-logs");
    const recovered = await sql("SELECT * FROM aegis_private.scheduler_notice WHERE kind='recovered'");
    assert.equal(recovered.incident_id,outbox[0].incident_id);
    assert(recovered.emitted_at && !recovered.telegram_ack_at);
    assert.equal((await sql("SELECT incident FROM aegis_private.scheduler_watch")).incident,null);
    assert.equal((await sql("SELECT count(*) n FROM aegis_private.scheduler_notice")).n,3);
    // In a separate synthetic incident, a failed Telegram signal cannot undo
    // persisted state or create a false acknowledgement. Retry the same id.
    await setWindow(AS_OF+120*MINUTE);
    await assert.rejects(monitor(w,AS_OF+120*MINUTE,SHA,forbidden), /disabled/);
    const pending = await sql("SELECT * FROM aegis_private.scheduler_notice WHERE channel='telegram'");
    assert(!pending.emitted_at && !pending.telegram_ack_at);
    assert((await sql("SELECT incident FROM aegis_private.scheduler_watch")).incident);
    const sent: string[] = [];
    await monitor(w,AS_OF+135*MINUTE,SHA,async text=>{sent.push(text);});
    assert.equal(sent.length,1);
    assert(sent[0].includes(pending.id));
    assert((await sql("SELECT telegram_ack_at FROM aegis_private.scheduler_notice WHERE id=$1",[pending.id])).telegram_ack_at);
    console.log(JSON.stringify({proof:"bounded activation and controls",mode:"cloudflare",oldWriter:"blocked",
      ownerQueue:"pause, resume, stop, start. Verified revoked, stale and invalid requests refused",
      manual:"pause, resume, stop, start",accountsPreserved:3,independentJobs:["learn","review","daily"],
      expired:"fenced",notices:["opened","reminder","recovered"],emailAcknowledgements:0,telegramRetry:"same id"}));
  } finally {
    c.release(); w.release();
    await Promise.all([admin.end(),writer.end(),watch.end()]);
  }
}
