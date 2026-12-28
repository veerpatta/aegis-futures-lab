// Independent regression oracle. This file imports no scheduler or engine module.
// Compare protected trees, unchanged simulation code and CLI extraction to the
// approved parent tree. Inspect both built module graphs and trigger manifests.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
const base = "0f12f013861b44c5aebc70a7a107c2f3d0535682";
const ancestor = "5280bce0c435438971743c79f0a60c57cd4e0169";
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const read = (s: string) => readFileSync(s, "utf8");
const protectedTrees = ["app", "components", "lib/strategies", "lib/market", "lib/time", "lib/backtest", "lib/costs",
  "lib/validation", "lib/indicators", "lib/paper", "lib/experiment/jobs.ts", "lib/experiment/delayed.ts", "lib/experiment/step.ts",
  "scripts/engine/research-code.ts", "scripts/engine/tiers.ts", "scripts/engine/research-observer.ts", "lib/ai-auth"];
assert.equal(git("diff", "--name-only", base, "--", ...protectedTrees), "");
const original = git("show", base + ":scripts/engine/run-live.ts");
const extracted = read("scripts/engine/source-pass.ts");
function between(src: string, start: string, end: string) {
  const i = src.indexOf(start), j = src.indexOf(end, i + start.length);
  assert(i >= 0 && j > i);
  return src.slice(i, j);
}
for (const [start, end] of [
  ["function dedupeKey(", "  const started = Date.now();"],
  ["  // 1) Signals from every tier stream.", "  // Optional, separate research evidence."],
  ["  if (oldStatus) {", "  const activity = sourceActivity("],
]) {
  const boundary = start.includes("dedupeKey") ? "\nasync function main()" : end;
  const baseline = between(original, start, boundary);
  assert(extracted.includes(baseline));
}
// All PR #103 files must match main. Every other script, workflow and
// scheduler source must match the reviewed lease except this oracle.
const priorLease = "0ffedd50572ef4f6d7979bc2df7c7f0edb2acae4";
assert.equal(git("merge-base", base, priorLease), ancestor);
const mainChanges = git("diff", "--name-only", ancestor, base).split("\n");
assert.equal(mainChanges.length, 92);
assert.equal(git("diff", "--name-only", base, "--", ...mainChanges), "");
assert.equal(git("diff", "--name-only", priorLease, "--", "scripts", "functions", ".github", "scheduler",
  "lib/experiment/owner-control.ts", ":(exclude)scheduler/proof/review.ts",
  ...mainChanges.filter(path => path.startsWith("scripts/")).map(path => ":(exclude)" + path)), "");
const migration = read("db/migrations/20261228_cloudflare_scheduler.sql");
assert(!/GRANT[^;]*ON (?:public\.admin_control_commands|neon_auth\.|private_research\.|public\.experiment_positions TO aegis_watchdog)/i.test(migration));
assert(migration.includes("interval '2 hours'") && migration.includes("clock_timestamp() >= ctrl.active_until"));
assert(migration.includes("AS RESTRICTIVE FOR INSERT") && migration.includes("FOR SHARE OF u"));
const lease = read("db/migrations/20261228_scheduler_lease.sql");
assert(lease.includes("interval '24 hours'") && lease.includes("mode='paused'") && lease.includes("rolcanlogin"));
assert(!/GRANT|DROP TABLE|DROP TRIGGER|CREATE OR REPLACE FUNCTION/i.test(lease));
const forward = git("show", base + ":scripts/tm-study/forward.ts");
const logic = between(forward,"  const st =","\n}\n\nmain()");
const originalRead = between(logic, "    const r = await pool.query(", "    for (const d of mine)");
assert(read("scripts/tm-study/forward-pass.ts").includes(logic.replace(originalRead,
  "    const days = indexDays(await readForwardBars(pool, symbol, from, to));\n")));
for (const name of ["engine", "watchdog"]) {
  const buf = readFileSync("scheduler/dist/" + name + ".mjs");
  const config = JSON.parse(read("scheduler/wrangler." + name + ".json"));
  assert(!config.workers_dev && !config.preview_urls && !config.triggers.crons.length);
  assert.equal(config.env.scheduled.triggers.crons.length, 3);
  assert.equal(config.env.scheduled.vars.CANARY_START,"UNSET");
  assert.equal(config.env.scheduled.vars.CANARY_END,"UNSET");
  assert.equal(config.env.scheduled.vars.LEASE_USAGE,"UNSET");
  assert(buf.includes("LEASE_USAGE") && buf.includes("Paper lease budget refused"));
  assert(buf.includes("CANARY_START") && buf.includes("CANARY_END"));
  if (name === "watchdog") {
    assert.equal(config.env.probe.vars.ENABLED,"false");
    assert.equal(config.env.scheduled.observability.head_sampling_rate,1);
    assert(buf.includes("aegis_paper_alert") && buf.includes("aegis_paper_recovery"));
  }
  // The forward study imports outcomeState from the judge store. esbuild
  // retains an inert frozen list of key names. It must remain unreferenced.
  const code = buf.toString();
  if (code.includes("NVIDIA_API_KEY")) {
    const names = /var ([\w$]+)=Object\.freeze\(\["NVIDIA_API_KEY",/.exec(code);
    assert(names && code.split(names[1]).length === 2);
  }
  assert(!/integrate\.api\.nvidia|AEGIS_FREE_AI|AEGIS_ALLOW_PAID_AI|OPENAI_API_KEY|github\.com|openai\.com|databento\.com|ENGINE_DISPATCH_TOKEN|GITHUB_TOKEN|pg-native\.node/.test(buf.toString()));
  assert(buf.includes("cloudflare:sockets") && buf.includes(git("rev-parse", "HEAD")));
  assert(!buf.includes("fixture_time"));
  if (name === "watchdog") assert(!buf.includes("finance.yahoo.com"));
  console.log(JSON.stringify({ name, bytes: buf.length, gzip: gzipSync(buf).length, sha256: createHash("sha256").update(buf).digest("hex") }));
}
console.log(JSON.stringify({ baseline: base, priorLease, preservedMainPaths: mainChanges.length, candidate: git("rev-parse", "HEAD"), unchanged: protectedTrees,
  sourceSimulation: "exact", forwardEvaluation: "exact", identity: "Cloudflare sockets, no GitHub token or AI endpoint" }));
