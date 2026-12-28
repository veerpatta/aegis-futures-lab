// Read-only operational report. Use only the restricted monitor login.
import { Pool } from "pg";
import { observations } from "./watchdog";
import { reconcile } from "./slots";

async function main() {
  const [from, to] = process.argv.slice(2).map(v => /^\d{4}-\d\d-\d\dT.*Z$/.test(v) ? Date.parse(v) : NaN);
  if (!Number.isFinite(from + to) || from > to || to - from > 32 * 86400_000)
    throw Error("Provide two inclusive UTC ISO timestamps up to 32 days apart");
  const url = new URL(process.env.AEGIS_WATCH_DATABASE_URL!);
  if (url.username !== "aegis_watchdog" || !url.hostname.endsWith(".neon.tech")) throw Error("Use the watcher login");
  url.search = "?sslmode=verify-full";
  const pool = new Pool({ connectionString: url.toString(), max: 1, connectionTimeoutMillis: 8000, query_timeout: 20000 });
  const db = await pool.connect();
  try {
    await db.query("BEGIN READ ONLY");
    const events = await observations(db, from, to);
    const report = reconcile(from, to, events);
    console.log(JSON.stringify({ from, to, ...report, observations: events }, null, 2));
    await db.query("COMMIT");
  } finally { db.release(true); await pool.end(); }
}
main().catch(() => { console.error("Unable to produce a private slot report. Check UTC bounds and the restricted binding."); process.exitCode = 1; });
