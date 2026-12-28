// This account, both feeds, the authorization and the watch are fictional.
export const now = new Date("2026-10-07T14:12:00Z");
export const iso = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
export const unix = (min: number) => Date.parse(iso(min)) / 1000;
export const build = "c".repeat(40);
const watermarks = { available: { MES: unix(17), MNQ: unix(17) }, settlementSeconds: 1800, MES: unix(47), MNQ: unix(47) };
const publication = "engine:321";
export const counts = { bars: 6, taken: 0, decisions: 0, publication, dataAsOf: unix(47), backlog: 0,
  sourceAvailable: watermarks.available, sourceReady: { MES: unix(47), MNQ: unix(47) }, sourceSettlementSeconds: 1800 };
export const paper_health = { asOf: unix(0), build, window: { start: unix(6), end: unix(-19) }, paused: false,
  verifiedSlot: unix(6), watchSlot: unix(6), incident: false, failedStage: null };
export const engine = { id: 321, status: "ok", ran_at: iso(5.8), source: "cloudflare", signals_created: 0, message: null };
export const tick = { scheduled_at: iso(6), trigger: "cloudflare", code_sha: build, finished_at: iso(4), publication, status: "ok" };
export const batch = { id: publication, source_sha: build, published_at: iso(5.5), watermarks };
