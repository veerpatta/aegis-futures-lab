import { describe, expect, it } from "vitest";
import { counts, engine, batch, tick, iso, paper_health, unix } from "../e2e/paper-case";
import { coverage, exchange, slots, type CheckedSlot } from "@/lib/paper-report/slots";
import { paperStatus, publicCheck, safeSchedule, type StatusInput } from "@/lib/paper-report/status";
import type { ExpOverview } from "@/lib/experiment/view";
import type { EngineRunRow } from "@/lib/neon/client";

const o = {
  experiment: { id: "study", status: "active", mode: "live" },
  last_runs: { tick: { ...tick, started_at: iso(5), counts } },
  account: { day_key: "2026-10-07", last_ok_tick_at: iso(5), data_as_of: iso(47), backlog_count: 0, stale_symbols: [], unpriced_positions: 0 },
  open_positions: [], quota_level: "normal",
} as unknown as ExpOverview;
const e = engine as unknown as EngineRunRow;
const proof = publicCheck(o, e, tick, batch);
const status = (over: Partial<StatusInput> = {}) => paperStatus({ now: unix(0), overview: o, proof, engine: e,
  schedule: paper_health, online: true, failed: false, loading: false, cached: false, componentFailed: false, ...over });
const at = (s: string) => Date.parse(s) / 1000;
const setCounts = (change: object) => ({ ...o, last_runs: { tick: { ...o.last_runs.tick!, counts: { ...counts, ...change } } } });
describe("only a matching, independent, current report can describe a quiet slot", () => {
  it("joins publication, both markets, build and cutoff, refusing mismatches", () => {
    expect(proof).toMatchObject({ slot: unix(6), cutoff: unix(47), campaign: "study" });
    expect(publicCheck(o, e, { ...tick, publication: "engine:322" }, batch)).toBeNull();
    expect(publicCheck(o, e, tick, { ...batch, source_sha: "a".repeat(40) })).toBeNull();
    expect(publicCheck(o, e, tick, { ...batch, published_at: iso(4) })).toBeNull();
    expect(publicCheck(o, e, tick, { ...batch, watermarks: { ...batch.watermarks, MNQ: unix(52) } })).toBeNull();
    expect(publicCheck(setCounts({ backlog: 1 }), e, tick, batch)).toBeNull();
    expect(publicCheck(setCounts({ sourceAvailable: { MES: unix(17) } }), e, tick, batch)).toBeNull();
    expect(publicCheck(setCounts({ dataAsOf: unix(37) }), e, tick, batch)).toBeNull();
    expect(publicCheck(o, e, { ...tick, scheduled_at: iso(7) }, batch)).toBeNull();
    expect(publicCheck(o, { ...e, source: "github" }, tick, batch)).toBeNull();
    expect(publicCheck(o, e, { ...tick, status: "skipped" }, batch)).toBeNull();
  });
  it("separates a matched job from a verified slot and a real quiet period", () => {
    expect(status().key).toBe("quiet");
    expect(status({ schedule: null })).toMatchObject({ key: "unknown", verified: false, next: null });
    expect(status({ schedule: { ...paper_health, watchSlot: null } }).key).toBe("watch");
    expect(status({ schedule: { ...paper_health, failedStage: "delivery" } }).key).toBe("incident");
    expect(status({ schedule: { ...paper_health, incident: true } }).key).toBe("incident");
    expect(status({ componentFailed: true }).key).toBe("fault");
    expect(status({ proof: null }).key).toBe("waiting");
    expect(status({ engine: { ...e, signals_created: 1 } }).key).toBe("quiet");
    expect(status({ overview: setCounts({ bars: 0 }) }).key).toBe("replay");
    expect(status({ overview: setCounts({ decisions: 2 }) }).key).toBe("skip");
    expect(status({ overview: { ...o, account: { ...o.account!, day_halted: true } } }).key).toBe("limit");
    expect(status({ overview: { ...o, experiment: { ...o.experiment, status: "locked" } } }).key).toBe("lock");
  });
  it("requires the independent check for this slot, never a future or malformed confirmation", () => {
    const prior = { ...o, account: { ...o.account!, day_key: "2026-10-06", day_halted: true } };
    expect(status({ overview: prior, now: unix(-19), schedule: { ...paper_health, asOf: unix(-19) } }).key).toBe("expired");
    expect(status({ overview: prior, now: unix(-35), schedule: null }).key).toBe("stale");
    expect(status({ schedule: { ...paper_health, watchSlot: unix(21) } })).toMatchObject({ verified: false, key: "watch" });
    expect(status({ schedule: { ...paper_health, incident: true } }).verified).toBe(false);
    expect(status({ schedule: { ...paper_health, failedStage: "learner" } }).verified).toBe(false);
    expect(status({ schedule: { ...paper_health, asOf: unix(2.2) } }).verified).toBe(false);
    expect(safeSchedule({ ...paper_health, paused: true, window: { start: NaN, end: unix(3) } }, unix(0))).toBeNull();
    expect(status({ overview: { ...o, experiment: { ...o.experiment, mode: "synthetic" } } }).verified).toBe(false);
    expect(status({ overview: setCounts({ freshness: { MES: "stale", MNQ: "current" } }) }).key).toBe("stale");
    expect(status({ overview: setCounts({ freshness: { MES: "current" } }) }).key).toBe("partial");
    expect(status({ overview: setCounts({ decisions: 0, taken: 1 }) }).key).not.toBe("quiet");
  });
  it("never forecasts on a saved, failed, offline, missing or expired record", () => {
    for (const x of [{ loading: true }, { failed: true }, { online: false }, { cached: true }, { now: null }])
      expect(status(x)).toMatchObject({ moving: false, verified: false, next: null });
    expect(status({ overview: null }).key).toBe("empty");
    expect(status({ schedule: { ...paper_health, paused: true } })).toMatchObject({ key: "paused", next: null });
    const future = { start: unix(-9), end: unix(-19) };
    expect(status({ schedule: { ...paper_health, window: future } })).toMatchObject({ key: "upcoming", next: unix(-9) });
    for (const [time, expected] of [[-5, "missing"], [-19, "expired"]] as const) {
      const now = unix(time);
      expect(status({ now, proof: null, schedule: { ...paper_health, asOf: now } }).key).toBe(expected);
    }
    expect(status({ now: unix(-35), schedule: null }).key).toBe("stale");
    expect(status({ schedule: null, overview: setCounts({ sourceAvailable: { MES: unix(17) } }) }).key).toBe("partial");
    expect(safeSchedule({ ...paper_health, asOf: unix(3) }, unix(0))).toBeNull();
    expect(safeSchedule({ ...paper_health, window: { start: unix(6), end: unix(-160) } }, unix(0))).toBeNull();
    expect(safeSchedule({ ...paper_health, coverage: [{ days: 7, verified: 3, due: 2, outside: 0 }] }, unix(0))).toBeNull();
  });
});
describe("bounded UTC slots and exchange breaks", () => {
  it("includes the two Sunday hours, handles DST and early close, never invents next year's calendar", () => {
    const start = at("2026-12-21T00:00Z");
    expect(slots(start, start + 7 * 86400)).toHaveLength(377);
    expect(exchange(at("2026-12-27T22:06Z"))).toBe("weekend");
    expect(exchange(at("2026-12-27T23:06Z"))).toBe("reopening");
    expect(exchange(at("2026-06-14T22:06Z"))).toBe("reopening");
    expect(exchange(at("2026-10-07T21:06Z"))).toBe("break");
    expect(exchange(at("2026-12-24T18:06Z"))).toBe("early");
    expect(exchange(at("2026-12-25T17:06Z"))).toBe("holiday");
    expect(exchange(at("2031-12-24T18:06Z"))).toBe("unknown");
  });
  it("reports failed, replay, missing and duplicate deliveries separately on both horizons", () => {
    const a = unix(6), slot = (i: number) => a + i * 900;
    const row = (i: number, extra: Partial<CheckedSlot> = {}): CheckedSlot => ({ slot: slot(i), started: slot(i) + 1, finished: slot(i) + 2,
      state: "committed", matched: true, bothPrices: true, advanced: true, settled: true, forward: true, stopped: false, ...extra });
    const attempts = [row(0), row(0, { state: "duplicate" }), row(1, { finished: slot(1) + 260 }), row(2), row(2),
      row(3, { state: "failed" }), row(4, { state: "replay" }), row(5, { bothPrices: false }), row(6, { advanced: false })];
    for (const days of [7, 28] as const) {
      const c = coverage(days, slot(10), [{ start: a, end: slot(7) + 600 }], attempts, a);
      expect(c).toMatchObject({ due: 8, verified: 2, failed: 3, replay: 2, late: 1, duplicates: 1, duplicateWrites: 1, missing: 1, outside: 3 });
      expect(c.unconfirmed).toBeGreaterThan(0);
      expect(c.last).toBe(slot(1) + 260);
    }
  });
});
