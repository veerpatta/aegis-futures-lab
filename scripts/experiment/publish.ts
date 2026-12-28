import { experimentPool } from "@/lib/experiment/store-pg";
import { publishPass } from "./publish-pass";

async function main() {
  const pool = experimentPool();
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const result = await publishPass(c, process.env.GITHUB_SHA ?? process.env.AEGIS_CODE_SHA ?? null);
    await c.query("COMMIT");
    console.log(JSON.stringify(result));
  } catch (err) { await c.query("ROLLBACK"); throw err; }
  finally { c.release(); await pool.end(); }
}
main().catch((err) => { console.error(err instanceof Error ? err.message : "Publication failed"); process.exitCode = 1; });
