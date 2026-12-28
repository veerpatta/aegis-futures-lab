// Local proof only. Force the existing manual controls and daily job onto
// the throwaway Unix socket, with no TLS configuration or external fetch.
const pg = require("pg"), fs = require("node:fs"), assert = require("node:assert/strict");
const [op, host, port] = process.argv.slice(2);
assert(host.startsWith(process.cwd() + "/scheduler/dist/fixture-") && /^\d+$/.test(port));
assert(fs.statSync(host + "/.s.PGSQL." + port).isSocket());
assert(!process.env.DATABASE_URL && !process.env.GITHUB_TOKEN && !process.env.TELEGRAM_BOT_TOKEN);
globalThis.fetch = () => { throw Error("Network disabled in synthetic control proof"); };
pg.Pool = class extends pg.Pool {
  constructor() { super({ host, port: Number(port), database: "proof_3", user: "fixture", max: 1, allowExitOnIdle: true }); }
};
process.env.DATABASE_URL = "postgresql://fixture@localhost/proof_3";
process.env.BOT_POLICY_FREEZE = "1";
process.argv.splice(2, 3, op, "Synthetic change for fixture");
if (op === "daily") require("../../scripts/engine/learn.ts");
else {
  assert(["pause","resume","stop","start"].includes(op));
  require("../../scripts/experiment/control.ts");
}
