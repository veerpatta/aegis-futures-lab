// Local build only. Do not bundle a runtime filesystem walk, the CLI entry
// points, a credential, or a branch name in place of the actual research hash.
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { researchCodeHash } from "@/scripts/engine/research-code";

export async function bundle(entry: string, path: string) {
  const hash = researchCodeHash();
  if (!readFileSync("tests/research-code-pin.test.ts", "utf8").includes('const PINNED = "' + hash + '"')) throw Error("Research pin mismatch");
  const clean = !execFileSync("git", ["status", "--porcelain", "--untracked-files=normal"], { encoding: "utf8" }).trim();
  const revision = clean ? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() : "unreleased";
  const result = await build({
    define: { __SCHEDULER_REVISION__: JSON.stringify(revision) },
    entryPoints: [entry], outfile: path, platform: "node", target: "es2022", format: "esm", bundle: true, minify: true,
    tsconfig: "tsconfig.json", conditions: ["workerd"], external: ["cloudflare:sockets"], metafile: true,
    banner: { js: 'import { createRequire } from "node:module";const require=createRequire("/worker.mjs");' },
    plugins: [{ name: "portable", setup(b) {
      b.onLoad({ filter: /[/\\]scripts[/\\]engine[/\\]research-code\.ts$/ }, () => ({
        contents: "export const researchCodeHash=()=>" + JSON.stringify(hash),
      }));
      b.onResolve({ filter: /^pg-native$/ }, () => ({ path: "pg-native", namespace: "disabled" }));
      b.onLoad({ filter: /.*/, namespace: "disabled" }, () => ({ contents: 'throw Error("Native pg is unsupported")' }));
    } }],
  });
  const inputs = Object.keys(result.metafile.inputs);
  const bytes = readFileSync(path);
  if (!inputs.includes("node_modules/pg-cloudflare/dist/index.js") ||
    inputs.some(i => /scripts\/(engine\/run-live|experiment\/(publish|run)|tm-study\/forward)\.ts$/.test(i)) ||
    /api\.openai\.com|api\.github\.com|api\.anthropic\.com|databento\.com|ENGINE_DISPATCH_TOKEN|AI_SHADOW_CRON_SECRET|GITHUB_TOKEN/.test(bytes.toString()))
    throw Error("Unexpected Worker dependency graph");
  console.log({ path, bytes: bytes.length, gzip: gzipSync(bytes).length, hash, revision, inputs: inputs.length });
}
if (process.argv[1]?.endsWith("/scheduler/build.ts")) {
  (async () => {
    for (const name of ["engine", "watchdog"]) await bundle("scheduler/" + name + ".ts", "scheduler/dist/" + name + ".mjs");
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
