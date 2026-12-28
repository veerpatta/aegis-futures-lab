import assert from "node:assert/strict";
import { Pool, type PoolClient } from "pg";
import { executeSlot } from "../engine";
import { pipeline, type Pipeline } from "../pipeline";
import { monitor, observations, transition } from "../watchdog";
import { latestProblem, reconcile, slotAt, MINUTE } from "../slots";
import { scheduledMinute } from "../window";
import { AS_OF, chart } from "./synthetic";
import { SHA, seed } from "./seed";

export async function verify(host: string, port: number, database: string) {
  assert(/^proof_\d+$/.test(database) && host.startsWith("/"));
  const admin = new Pool({ host, port, database, user: "fixture" });
  const writers = new Pool({ host, port, database, user: "aegis_scheduler" });
  const monitors = new Pool({ host, port, database, user: "aegis_watchdog" });
  const [a, b, watcher] = await Promise.all([writers.connect(), writers.connect(), monitors.connect()]);
  const allowed = (sql: string) => admin.query(sql);
  const blocked = (sql: string) => assert.rejects(allowed(sql), /writer fenced/);
  const logs: string[] = [];
  const mock = async (text: string) => { logs.push(text); };
  const actualNow = Date.now;
  const original = globalThis.fetch;
  try {
    await seed(admin);
    await blocked("INSERT INTO engine_runs(status,source) VALUES ('ok','github-actions')");
    await blocked("UPDATE signals SET updated_at=clock_timestamp()");
    await blocked("INSERT INTO experiment_source_batches(id,watermarks) VALUES('old','{}')");
    await blocked("INSERT INTO experiment_runs(experiment_id,job,trigger,invocation_id) VALUES('learner-3','tick','github','legacy')");
    await blocked("UPDATE experiment_account SET version=version+1");
    await assert.rejects(a.query("INSERT INTO engine_runs(status,source) VALUES ('ok','cloudflare')"), /writer fenced/);
    await assert.rejects(watcher.query("SELECT * FROM public.signals"), /permission denied/);
    await assert.rejects(a.query("SELECT * FROM aegis_private.engine_clock_token"), /permission denied/);
    await assert.rejects(a.query("SELECT * FROM public.journal_entries"), /permission denied/);
    // A timer with no completion is independently actionable. No real alert transport.
    await admin.query("INSERT INTO aegis_private.scheduler_attempt(slot,started,build) VALUES($1,$1,$2)", [new Date(AS_OF), SHA]);
    const watchWindow = async (time: number) => admin.query(`UPDATE aegis_private.scheduler_control
      SET active_from=$1,active_until=$2`,[new Date(time),new Date(time+90*MINUTE)]);
    await watchWindow(AS_OF);
    const alarm = await monitor(watcher, AS_OF, SHA, mock);
    assert.equal(logs.length, 1);
    assert(alarm?.incident);
    await monitor(watcher, AS_OF, SHA, mock);
    assert.equal(logs.length, 1);
    await watchWindow(Date.parse("2026-12-25T14:06:00Z"));
    await monitor(watcher, Date.parse("2026-12-25T14:06:00Z"), SHA, mock);
    assert.equal(logs.length, 1);
    await watchWindow(actualNow()-20*MINUTE);
    const controlled = slotAt(AS_OF)!;
    const started = actualNow();
    // The SQL fence checks a real DB clock. Give the in-process transaction a
    // current timestamp. Cron admission and fixed UTC slot identities are covered
    // separately by the timer fixtures. No test bypass exists in the Worker.
    const slot = { ...controlled, ms: started - 1500 };
    Date.now = () => AS_OF;
    const capture = (days: number) => {
      const charts = { MES: chart("MES", days), MNQ: chart("MNQ", days) };
      globalThis.fetch = async request => {
        const url = String(request);
        if (!url.match(/^https:\/\/query[12]\.finance\.yahoo\.com\/v8\/finance\/chart\//)) throw Error("Unexpected outbound request");
        if (!url.includes("interval=5m")) return Response.json({ chart: { result: [{ timestamp: [AS_OF / 1000 - 86400],
          indicators: { quote: [{ close: [16] }] } }] } });
        return Response.json(url.includes("MNQ") ? charts.MNQ : charts.MES);
      };
    };
    capture(7);
    const first = async (db: PoolClient) => { await db.query("SET LOCAL search_path=fixture_time,pg_catalog,public"); };
    const exercise: Pipeline = async (db, s, sha, stage) => {
      await first(db);
      return pipeline(db, s, sha, stage);
    };
    const broken: Pipeline = async (...args) => {
      await exercise(...args);
      throw Error("simulated crash before commit");
    };
    const forbidden: Pipeline = async () => { throw Error("a fenced invocation entered the pipeline"); };
    assert.equal((await executeSlot(a, slot, started, "0".repeat(40), forbidden)).state, "fenced");
    assert.equal((await executeSlot(a, { ...slot, ms: started - 7200_000 }, started, SHA, forbidden)).state, "fenced");
    assert.equal((await executeSlot(a, { ...slot, ms: started - 11*MINUTE }, started, SHA, forbidden)).state, "replay");
    await assert.rejects(executeSlot(a, slot, started, SHA, forbidden, {start:started,end:started+MINUTE}), /failed at claim/);
    await assert.rejects(executeSlot(a, slot, started, SHA, broken), /failed at complete/);
    const tally = async () => (await admin.query(`SELECT
      (SELECT count(*)::int FROM engine_runs) AS sources,
      (SELECT count(*)::int FROM experiment_source_batches WHERE id LIKE 'engine:%') AS batches,
      (SELECT count(*)::int FROM experiment_runs WHERE job='tick') AS ticks,
      (SELECT count(*)::int FROM experiment_decisions) AS decisions,
      (SELECT count(*)::int FROM tm_filter_calls) AS calls,
      (SELECT count(*)::int FROM session_lab) AS labs,
      (SELECT count(*)::int FROM experiment_account WHERE data_as_of IS NOT NULL) AS advanced`)).rows[0];
    const rolledBack = await tally();
    assert(Object.values(rolledBack).every(x => x === 0));
    // Two distinct provider timestamps for one minute must contend for
    // precisely the same SQL key. Translate both by the same fixture delta.
    const providerOffsets = [7852, 59999];
    const results = await Promise.all([a, b].map((c,i) => {
      const due = scheduledMinute(AS_OF + providerOffsets[i], AS_OF + MINUTE);
      assert.equal(due, AS_OF);
      return executeSlot(c, { ...slot, ms: due + (slot.ms - AS_OF) }, started, SHA, exercise);
    }));
    assert.deepEqual(results.map(r => r.state).sort(), ["committed", "duplicate"]);
    const saved = await tally();
    assert.deepEqual([saved.sources, saved.batches, saved.ticks, saved.labs, saved.advanced], [1, 1, 1, 1, 1]);
    assert(saved.decisions >= 2 && saved.decisions === saved.calls);
    assert.equal((await executeSlot(a, slot, started, SHA, forbidden)).state, "duplicate");
    assert.deepEqual(await tally(), saved);
    const runs = await observations(watcher, slot.ms, slot.ms);
    const committed = runs.filter(x => x.state === "committed");
    assert.equal(committed.length, 1);
    assert(committed[0].receipt?.forward && committed[0].receipt.lab === "ok");
    // Project only elapsed durations onto the next fixed slot to test the
    // incident state machine independently of the computer's calendar.
    const next = AS_OF + 15 * MINUTE, delta = next - slot.ms;
    const report = reconcile(next, next, runs.map(x => ({
      ...x, slot: next, started: x.started + delta, finished: x.finished && x.finished + delta,
    })));
    assert.equal(report.duplicateWrites, 0);
    assert.equal(report.duplicateAttempts, 2);
    assert.equal(report.totals["on-time"], 1);
    await transition(alarm.incident, latestProblem(report, alarm.incident), mock);
    assert.equal(logs.length, 2);
    assert.match(logs[1], /recovered/);
    const replay = (await admin.query("SELECT provenance FROM experiment_decisions WHERE opportunity_key=$1",
      ["B:rsi-reversion:MES:" + Date.parse("2026-12-23T10:00:00Z") / 1000])).rows[0];
    assert.equal(replay.provenance, "replay");
    await allowed("UPDATE aegis_private.scheduler_control SET mode='paused'");
    await blocked("INSERT INTO engine_runs(status,source) VALUES ('ok','github-actions')");
    assert.equal((await executeSlot(a, slot, started, SHA, forbidden)).state, "fenced");
    await allowed("UPDATE aegis_private.scheduler_control SET mode='legacy'");
    await allowed("INSERT INTO engine_runs(status,source) VALUES ('ok','github-actions')");
    assert.equal((await executeSlot(a, slot, started, SHA, forbidden)).state, "fenced");
    console.log(JSON.stringify({ proof: "PostgreSQL isolated paper fixture", providerOffsets, rolledBack, saved, alerts: logs,
      oldWriter: "blocked", rollback: "legacy only", delayedProvenance: replay.provenance, report }));
  } finally {
    Date.now = actualNow; globalThis.fetch = original;
    a.release(); b.release(); watcher.release();
    await Promise.all([admin.end(), writers.end(), monitors.end()]);
  }
}
