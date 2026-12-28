/**
 * Disposable Linux x64 fixture. Never read database settings from the environment.
 * Postgres, its restricted loopback listener and the Workerd processes are local.
 */
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { Pool } from "pg";
import { verify } from "./verify";
import { controls } from "./controls";
import { archiveParity } from "./archive";

async function main() {
  if (process.env.DATABASE_URL || process.env.TELEGRAM_BOT_TOKEN || process.env.GITHUB_TOKEN || process.env.PGHOST)
    throw Error("Run the local proof with an empty environment");
  const tools = resolve(process.env.AEGIS_PROOF_TOOLS!);
  const bin = join(tools, "node_modules/@embedded-postgres/linux-x64/native/bin");
  const root = resolve("scheduler/dist");
  mkdirSync(root, { recursive: true });
  const host = mkdtempSync(join(root, "fixture-")), data = join(host, "data");
  const port = randomInt(26000, 47000);
  const pg = (tool: string, args: string[]) => execFileSync(join(bin, tool), args, { stdio: "inherit" });
  pg("initdb", ["--locale=C", "--encoding=UTF8", "-U", "fixture", "--auth=trust", "-D", data]);
  // Only a disposable writer for synthetic bars over loopback. The fixture
  // owner and monitor can only use this user's mode-0700 Unix socket directory.
  writeFileSync(join(data, "pg_hba.conf"), "local all all trust\nhost proof_2 aegis_scheduler 127.0.0.1/32 trust\n");
  pg("pg_ctl", ["-D", data, "-l", join(host, "postgres.log"), "-o", "-h 127.0.0.1 -k " + host + " -p " + port, "start"]);
  try {
    const pool = new Pool({ host, port, user: "fixture", database: "postgres" });
    try {
      await pool.query(`CREATE ROLE anonymous; CREATE ROLE authenticated; CREATE SCHEMA auth;
        CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql AS $$SELECT 'test'::text$$;
        CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id text, role text, banned boolean);
        INSERT INTO neon_auth."user" VALUES ('test','admin',false)`);
      for (const path of ["db/neon-schema.sql", ...["20261106_learner_v3_runner_fence", "20261112_tm_filter",
        "20261209_nightly_learning_clock", "20261214_paper_lab", "20261228_cloudflare_scheduler"].map(m => "db/migrations/" + m + ".sql")]) {
        await pool.query(readFileSync(path, "utf8"));
        console.log("Applied to disposable fixture", path);
      }
      await pool.query("UPDATE aegis_private.scheduler_control SET mode='paused'");
      await pool.query(readFileSync("db/migrations/20261228_scheduler_lease.sql", "utf8"));
      await pool.query(readFileSync("db/rollback/20261228_scheduler_lease.sql", "utf8"));
      await pool.query(readFileSync("db/migrations/20261228_scheduler_lease.sql", "utf8"));
      console.log("Verified paused lease migration, rollback and reapply");
      await pool.query("UPDATE aegis_private.scheduler_control SET mode='legacy'");
      await archiveParity(pool);
      await pool.query("ALTER ROLE aegis_scheduler LOGIN; ALTER ROLE aegis_watchdog LOGIN");
      await pool.query("CREATE DATABASE proof_1 TEMPLATE postgres");
      await pool.query("CREATE DATABASE proof_2 TEMPLATE postgres");
      await pool.query("CREATE DATABASE proof_3 TEMPLATE postgres");
    } finally { await pool.end(); }
    await controls(host,port);
    await verify(host, port, "proof_1");
    execFileSync(process.execPath, ["--import", "tsx", "scheduler/proof/bench.ts"], {
      stdio: "inherit",
      env: { ...process.env, AEGIS_PROOF_DB: "proof_2", AEGIS_PROOF_SOCKET: host, AEGIS_PROOF_PORT: String(port) },
    });
  } finally {
    pg("pg_ctl", ["-D", data, "-m", "fast", "stop"]);
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
