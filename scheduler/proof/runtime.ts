/** Local-only Workerd fixture. No import from either production entry point to this file. */
import { Pool } from "pg";
import { PgStore } from "@/lib/experiment/store-pg";
import { pipeline, type Stage } from "../pipeline";
import { slotAt } from "../slots";
import { AS_OF } from "./synthetic";

export default {
  async fetch(_request: Request, env: { FEED: { fetch: typeof fetch }; PORT: string; DB: string; SHA: string }) {
    // No possible market or notification request. All HTTP is routed to a local fixture.
    globalThis.fetch = (input, init) => env.FEED.fetch(input, init);
    Date.now = () => AS_OF;
    const slot = slotAt(AS_OF)!;
    const pool = new Pool({ user: "aegis_scheduler", host: "127.0.0.1", port: Number(env.PORT), database: env.DB, max: 1, connectionTimeoutMillis: 4000 });
    let current: Stage = "claim";
    try {
      const c = await pool.connect();
      try {
        // Exercise the real role and fence with the database server's actual clock.
        // This fixture transaction always rolls back. Scheduled timestamps in the
        // deterministic workload below use the frozen price fixture's time.
        await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
        const result = await c.query(`INSERT INTO aegis_private.scheduler_attempt(slot,started,build)
          VALUES(clock_timestamp(),clock_timestamp(),$1) RETURNING id`, [env.SHA]);
        if ((await c.query("SELECT aegis_private.claim_slot($1) AS claim", [result.rows[0].id])).rows[0].claim !== "claimed")
          throw Error("Fixture was not authorized");
        if (await new PgStore(c).processSchedulerCommand(result.rows[0].id)) throw Error("Unexpected synthetic command");
        await c.query("SET LOCAL search_path=fixture_time,pg_catalog,public");
        const receipt = await pipeline(c, slot, env.SHA, stage => { current = stage; });
        const heartbeat = (await c.query("SELECT message FROM engine_runs WHERE id=$1", [receipt?.source])).rows[0];
        const counts = (await c.query("SELECT counts FROM experiment_runs WHERE id=$1", [receipt?.tick])).rows[0];
        const provenance = (await c.query("SELECT symbol,provenance FROM experiment_decisions ORDER BY symbol")).rows;
        const calls = (await c.query("SELECT count(*)::int AS n FROM tm_filter_calls")).rows[0].n;
        return Response.json({ current, receipt, provenance, calls, message: heartbeat?.message?.split("activity_v1=")[0], counts: counts?.counts });
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    } catch (err) { return Response.json({ current, error: String(err) }, { status: 500 }); }
    finally { await pool.end(); }
  },
};
