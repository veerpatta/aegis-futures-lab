import { expect, it } from "vitest";
import { freshnessState, type ExpOverview } from "@/lib/experiment/view";
import { isUsable } from "@/lib/ai-free/health";
import { freeAiEnabled } from "@/lib/ai-free/nvidia";

const now = Date.parse("2026-12-28T15:12:00Z") / 1000;
const overview = { experiment: { mode: "live" }, account: { last_ok_tick_at: null }, last_runs: {} } as unknown as ExpOverview;
it("requires a check before calling delayed prices current", () => {
  expect(freshnessState(overview, now, true, false).state).toBe("unavailable");
});
it("never certifies a saved account after a failed network read", () => {
  const saved = { ...overview, account: { ...overview.account!, last_ok_tick_at: new Date(now * 1000).toISOString() } };
  expect(freshnessState(saved, now, true, true).state).toBe("unavailable");
});
it("disables trial inference on hosted builds even when a key and switch exist", () => {
  expect(freeAiEnabled({ VERCEL_ENV: "production", AEGIS_FREE_AI: "on", NVIDIA_API_KEY: "fixture" })).toBe(false);
});
it("repeated missing models do not get a fresh attempt every six hours", () => {
  expect(isUsable("test/model", { okAt: null, failAt: 0, fails: 7, code: "not-found" }, 7 * 3600000)).toBe(false);
});
