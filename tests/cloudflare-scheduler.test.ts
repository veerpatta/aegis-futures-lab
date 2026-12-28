import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CRONS, DEADLINE, GRACE, intended, latestProblem, MINUTE, reconcile, slotAt, WATCH_CRONS, type Observation, type Receipt } from "@/scheduler/slots";
import { transition, telegram } from "@/scheduler/watchdog";
import { verifyMarket } from "@/scheduler/pipeline";
import { bufferAlerts, sendTelegram } from "@/scripts/engine/notify";
import engine from "@/scheduler/wrangler.engine.json";
import watchdog from "@/scheduler/wrangler.watchdog.json";

const ms = (s: string) => Date.parse("2026-" + s + ":00Z");
const base = ms("12-23T14:06");
function complete(slot: number, patch: Partial<Receipt> = {}): Observation {
  return { slot, started: slot + 2000, finished: slot + MINUTE, state: "committed",
    receipt: { source: 10, batch: "engine:10", tick: 2, before: slot / 1000 - 3600,
      dataAsOf: slot / 1000 - 2700, requiredThrough: slot / 1000 - 2700, backlog: 0, forward: true,
      lab: "ok", components: [], ...patch } };
}
function fired(slot: number): Observation {
  return { slot, started: slot + 200, finished: null, state: "running" };
}
describe("Cloudflare paper timers", () => {
  it("keeps the existing UTC slots, including the hourly overnight window", () => {
    const week = [...intended(ms("12-13T00:00"), ms("12-19T23:59"))];
    expect(week.length).toBe(5 * (17 * 4 + 7) + 2);
    expect(week.slice(0, 4).map(r => r.ms)).toEqual(["12-13T22:06", "12-13T23:06", "12-14T00:06", "12-14T01:06"].map(ms));
    for (const s of ["12-23T04:21", "12-23T22:21", "12-26T06:06", "12-20T21:06"]) expect(slotAt(ms(s))).toBeNull();
    expect(slotAt(base + 1)).toBeNull();
    expect(slotAt(ms("12-23T05:21"))?.index).toBe(0);
    expect(slotAt(ms("12-23T21:51"))?.index).toBe(0);
  });
  it("keys holidays to the New York trading day and respects DST and early closes", () => {
    expect(slotAt(ms("12-24T23:06"))?.holiday).toBe(true);
    expect(slotAt(ms("12-24T17:51"))?.requireFresh).toBe(true);
    expect(slotAt(ms("12-24T18:06"))?.requireFresh).toBe(false);
    expect(slotAt(ms("11-26T23:06"))?.holiday).toBe(false);
    expect(slotAt(ms("03-08T23:06"))?.requireFresh).toBe(true);
    expect(slotAt(ms("11-01T23:06"))?.requireFresh).toBe(false);
    expect(slotAt(ms("11-02T00:06"))?.requireFresh).toBe(true);
    expect(() => slotAt(Date.parse("2028-01-03T12:06:00Z"))).toThrow(/calendar/);
  });
  it("has no public route or automatic deployment default and leaves paid AI outside the runner", () => {
    for (const [config, timers] of [[engine, CRONS], [watchdog, WATCH_CRONS]] as const) {
      expect(config.workers_dev || config.preview_urls).toBe(false);
      expect(config.vars.ENABLED).toBe("false");
      expect(config.triggers.crons).toEqual([]);
      expect(config.env.scheduled.triggers.crons).toEqual(timers);
      expect(JSON.stringify(config)).not.toMatch(/GITHUB_TOKEN|API_SECRET|ALLOW_PAID_AI|DATABASE_URL/);
    }
    const workflow = (name: string) => readFileSync(".github/workflows/" + name + ".yml", "utf8");
    for (const name of ["watchdog", "signal-engine"]) {
      expect(workflow(name)).not.toMatch(/^\s*schedule:/m);
      expect(workflow(name)).toContain("vars.AEGIS_LEGACY_ENGINE == 'true'");
    }
    expect(workflow("experiment-fallback")).not.toContain("40 */2");
    expect(workflow("experiment-fallback")).toContain("inputs.job != 'tick'");
  });
  it("detects stale, missing, off-grid and future watermarks without inventing break prices", () => {
    const good = new Date(base - 11 * MINUTE).toISOString(), old = new Date(base - 56 * MINUTE).toISOString();
    expect(() => verifyMarket({ MES: good, MNQ: good }, base, true)).not.toThrow();
    for (const bad of [old, null, "", new Date(base).toISOString(), new Date(base + 4 * MINUTE).toISOString()])
      expect(() => verifyMarket({ MES: good, MNQ: bad }, base, true)).toThrow();
    expect(() => verifyMarket({ MES: old, MNQ: good }, base, false)).not.toThrow();
  });
  it("reconciles intended slots instead of counting successful starts", () => {
    const t = Array.from({ length: 6 }, (_, i) => base + i * 15 * MINUTE);
    const a = complete(t[0]), b = complete(t[1]);
    b.finished = b.slot + GRACE + 1;
    const data = [a, b, { ...fired(t[0]), state: "duplicate" as const }, complete(t[2], { backlog: 7 }), fired(t[3]),
      { ...fired(t[5]), state: "replay" as const }];
    const report = reconcile(base, t[5], data);
    expect(report.totals).toEqual({ "on-time": 1, late: 1, replay: 2, failed: 1, missing: 1, "expected-skip": 0 });
    expect(report.duplicateAttempts).toBe(1);
    expect(report.duplicateWrites).toBe(0);
    expect(reconcile(base, base, [a, { ...a, started: a.started + 5 }]).duplicateWrites).toBe(1);
    expect(reconcile(base, base, [{ ...a, finished: base + DEADLINE + 1 }]).totals.failed).toBe(1);
  });
  it("replays incident 101. A dispatch at 23:02 did not move the 22:06 heartbeat", async () => {
    const old = ms("12-23T22:06"), due = ms("12-23T23:06"), recovery = ms("12-24T03:06");
    const dispatch = { at: ms("12-23T23:02"), http: 204 };
    const observed = [complete(old)];
    expect(dispatch.at - old).toBe(56 * MINUTE);
    expect(latestProblem(reconcile(old, dispatch.at, observed), null)).toBeNull();
    observed.push(fired(due));
    const alert = vi.fn(async (_text: string) => {});
    const problem = await transition(null, latestProblem(reconcile(old, due, observed), null), alert);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(expect.stringContaining("incomplete"));
    for (const patch of [{ batch: "engine:9" }, { tick: 0 }, { forward: false }, { dataAsOf: recovery / 1000 - 3600 }, { backlog: 1 }]) {
      const still = latestProblem(reconcile(old, recovery, [...observed, complete(recovery, patch)]), problem);
      expect(await transition(problem, still, alert)).toBeTruthy();
    }
    expect(alert).toHaveBeenCalledTimes(1);
    observed.push(complete(recovery));
    expect(observed.at(-1)?.finished).toBe(ms("12-24T03:07"));
    expect(await transition(problem, latestProblem(reconcile(old, recovery, observed), problem), alert)).toBeNull();
    expect(alert).toHaveBeenLastCalledWith(expect.stringContaining("recovered"));
    expect(alert).toHaveBeenCalledTimes(2);
  });
  it("replays the aggregate trap in digest 102. Even 398 starts and zero reported errors can hide a missing check", () => {
    const times = [...intended(ms("12-07T00:06"), ms("12-15T23:06"))].slice(0, 398).map(s => s.ms);
    const attempts = [...times.slice(0, -1).map(t => complete(t)), { ...fired(times[0]), state: "duplicate" as const }];
    expect(attempts).toHaveLength(398);
    expect(attempts.filter(a => a.state === "failed")).toHaveLength(0);
    const result = reconcile(times[0], times.at(-1)!, attempts);
    expect(result.duplicateWrites).toBe(0);
    expect(result.totals.missing).toBe(1);
    expect(latestProblem(result, null)?.reason).toBe("missing");
  });
  it("does not raise alarms for the normal hourly gap or holiday, or clear an incident on a rest", () => {
    const t = ms("12-23T22:06"), h = ms("12-25T14:06");
    expect(latestProblem(reconcile(t, t + 59 * MINUTE, [complete(t)]), null)).toBeNull();
    expect(latestProblem(reconcile(h, h, []), null)).toBeNull();
    const previous = { slot: t, reason: "missing" };
    expect(latestProblem(reconcile(h, h, []), previous)).toBe(previous);
    expect(reconcile(t, t, [complete(t, { stopped: true, dataAsOf: null })]).totals["expected-skip"]).toBe(1);
    expect(reconcile(t, t, [complete(t, { dataAsOf: null })]).totals.failed).toBe(1);
  });
  it("never silently acknowledges an unavailable alert path or uses GitHub credentials", async () => {
    const send = vi.fn(async () => { throw Error("failed mock"); });
    await expect(transition(null, { slot: base, reason: "missing" }, send)).rejects.toThrow("failed mock");
    await expect(telegram({ ENABLED: "true", BUILD_SHA: "", DATABASE_URL: "", TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "" }, "x"))
      .rejects.toThrow("Missing alert");
    const a: string[] = [], b: string[] = [];
    await Promise.all([bufferAlerts(a, () => sendTelegram("a")), bufferAlerts(b, () => sendTelegram("b"))]);
    expect(a).toEqual(["a"]);
    expect(b).toEqual(["b"]);
  });
});
