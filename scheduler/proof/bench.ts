import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { seed, SHA } from "./seed";
import { sampleHeap } from "./memory";
import { bundle } from "../build";
import { AS_OF, chart } from "./synthetic";

const tools = createRequire(resolve(process.env.AEGIS_PROOF_TOOLS!, "package.json"));
const { Miniflare } = tools("miniflare");
const port = Number(process.env.AEGIS_PROOF_PORT);
const socket = process.env.AEGIS_PROOF_SOCKET!;
const dbName = process.env.AEGIS_PROOF_DB!;
const read = (s: string) => readFileSync(s, "utf8");
const hz = Number(execFileSync("getconf", ["CLK_TCK"]));
function workerdProcess() {
  const pids = readdirSync("/proc").filter(s => /^\d+$/.test(s));
  for (const pid of pids) try {
    if (read("/proc/" + pid + "/stat").split(" ")[3] === String(process.pid) && read("/proc/" + pid + "/comm").trim() === "workerd") return pid;
  } catch { /* unrelated process exited */ }
  throw Error("Workerd child missing");
}
function metrics(pid: string) {
  const fields = read("/proc/" + pid + "/stat").split(" ");
  const mem = read("/proc/" + pid + "/status");
  return { cpu: (Number(fields[13]) + Number(fields[14])) * 1000 / hz,
    rssKiB: Number(mem.match(/VmRSS:\s+(\d+)/)![1]), peakKiB: Number(mem.match(/VmHWM:\s+(\d+)/)![1]) };
}
async function main() {
  assert(existsSync(socket + "/.s.PGSQL." + port) && /^proof_\d+$/.test(dbName));
  const pool = new Pool({ user: "fixture", host: socket, port, database: dbName });
  try {
    await seed(pool);
  } finally { await pool.end(); }
  await bundle("scheduler/proof/runtime.ts", "scheduler/dist/proof.mjs");
  for (const days of [7, 60]) {
    const data = { MES: chart("MES", days), MNQ: chart("MNQ", days) };
    const mf = new Miniflare({
      inspectorPort: 0, modules: true, scriptPath: "scheduler/dist/proof.mjs", compatibilityDate: "2026-07-01", compatibilityFlags: ["nodejs_compat"],
      bindings: { PORT: String(port), DB: dbName, SHA, AI_SHADOW_CAPTURE_ENABLED: "true", AI_SHADOW_STUDY_ID: "fixture-only" }, outboundService: { network: { allow: ["127.0.0.1/32"] } },
      serviceBindings: { FEED: async (req: Request) => {
        const symbol = req.url.includes("MNQ") ? "MNQ" : "MES";
        if (!req.url.includes("interval=5m")) return Response.json({ chart: { result: [{ timestamp: [AS_OF / 1000 - 86400],
          indicators: { quote: [{ close: [16] }] } }] } });
        return Response.json(data[symbol]);
      } },
    });
    let heap;
    try {
      await mf.ready;
      heap = await sampleHeap(await mf.getInspectorURL());
      const pid = workerdProcess();
      for (const run of ["cold", "warm", "repeat"]) {
        const start = metrics(pid), t0 = performance.now();
        const response = await mf.dispatchFetch("http://localhost/");
        const result = await response.json();
        const end = metrics(pid);
        console.log(JSON.stringify({ run, days, barsPerSymbol: data.MES.chart.result[0].timestamp.length,
          wallMs: Math.round(performance.now() - t0), cpuMs: end.cpu - start.cpu, beforeKiB: start.rssKiB,
          maxRssKiB: end.peakKiB, heap: heap.sample(), ...result }));
        assert.equal(response.status, 200);
        assert.equal(result.calls, result.counts.decisions);
        assert(result.calls >= 2 && result.provenance.some((r: { provenance: string }) => r.provenance === "replay"));
        assert(result.receipt?.forward && result.receipt?.lab === "ok" && result.receipt?.dataAsOf >= result.receipt?.requiredThrough);
      }
    } finally { heap?.stop(); await mf.dispose(); }
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
