import { afterEach, describe, expect, it, vi } from "vitest";
import engine from "@/scheduler/engine";
import watchdog from "@/scheduler/watchdog";
import { CRONS, DEADLINE, GRACE, MINUTE, slotAt, WATCH_CRONS } from "@/scheduler/slots";
import { scheduledMinute } from "@/scheduler/window";
import { signal } from "@/scheduler/alerts";

const db = vi.hoisted(() => vi.fn());
vi.mock("@/scheduler/database", () => ({ database: db }));
const start = Date.parse("2026-12-28T09:36:00Z"), check = start + GRACE;
const env = { ENABLED:"true", BUILD_SHA:"a".repeat(40), DATABASE_URL:"", ALERT_MODE:"workers-logs",
  LEASE_USAGE: JSON.stringify({through:"2026-12-28T09:06:00Z",start:"2026-12-28T09:36:00Z",end:"2026-12-28T10:01:00Z",
    fixedCU:0.25,settled:true,cuSeconds:1000,transferBytes:10000,pairBytes:4000000,workersCpuMs:1000,workersRequests:10}),
  CANARY_START:"2026-12-28T09:36:00Z", CANARY_END:"2026-12-28T10:01:00Z" };
const drill = { ...env, ENABLED:"false", PROBE_UTC:"2026-12-28T09:40:00Z" };
const event = (scheduledTime: number, cron = WATCH_CRONS[0]) => ({ scheduledTime, cron, noRetry:vi.fn() });
const offsets = [0, 7000, 7852, 59999];
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); db.mockReset(); });

describe("Cloudflare scheduledTime in Unix milliseconds", () => {
  it("canonically identifies only the provider minute, even if actual start is in a later minute", () => {
    expect(check + 7000).toBe(1798450807 * 1000); // Operator's analytics row is in seconds.
    for (const stamp of ["2026-12-28T09:36", "2026-12-28T04:06", "2026-12-27T23:06",
      "2026-12-25T14:06", "2026-03-08T22:06", "2026-11-01T23:06"]) {
      const due = Date.parse(stamp + ":00Z");
      for (const offset of offsets) {
        expect(scheduledMinute(due + offset, due + MINUTE + 1)).toBe(due);
        expect(scheduledMinute(due + GRACE + offset, due + GRACE + MINUTE + 1)).toBe(due + GRACE);
        expect(slotAt(scheduledMinute(due + offset, due + MINUTE)!)).toEqual(slotAt(due));
      }
    }
    expect(slotAt(start + 7852)).toBeNull(); // The ledger clock remains strict.
  });

  it("rejects wrong units, non-integers and raw future times before removing seconds", async () => {
    const now = vi.spyOn(Date,"now");
    const error = vi.spyOn(console,"error").mockImplementation(()=>{});
    for (const [worker, due, cron] of [[engine,start,CRONS[0]], [watchdog,check,WATCH_CRONS[0]]] as const) {
      now.mockReturnValue(due + 7000);
      for (const raw of [due / 1000, due * 1000, NaN, Infinity, -1, 0, due + 0.25, due + 7001, String(due) as unknown as number]) {
        expect(scheduledMinute(raw,Date.now())).toBeNull();
        const e = event(raw,cron);
        await worker.scheduled(e,env);
        expect(e.noRetry).toHaveBeenCalledOnce();
      }
    }
    expect(db).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("replays the 09:40:07.852 drill on the original minute with a stable ID and no socket", async () => {
    const now = vi.spyOn(Date,"now");
    const alarm = vi.spyOn(console,"error").mockImplementation(()=>{});
    const diag = vi.spyOn(console,"info").mockImplementation(()=>{});
    for (const offset of offsets) {
      now.mockReturnValue(check + Math.max(offset,7852));
      await watchdog.scheduled(event(check + offset),drill);
      expect(alarm).toHaveBeenLastCalledWith(expect.objectContaining({
        event:"aegis_paper_alert",kind:"probe",event_id:signal("probe",check).id,slot_utc:"2026-12-28T09:40:00.000Z"
      }));
    }
    now.mockReturnValue(check + 119999);
    await watchdog.scheduled(event(check + 7000),drill);
    expect(alarm).toHaveBeenCalledTimes(offsets.length + 1);
    expect(diag).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });

  it("diagnoses a skipped drill without leaking the config, emitting an alert or accepting adjacent minutes", async () => {
    const now = vi.spyOn(Date,"now").mockReturnValue(check + MINUTE);
    const alarm = vi.spyOn(console,"error").mockImplementation(()=>{});
    const diag = vi.spyOn(console,"info").mockImplementation(()=>{});
    for (const raw of [check - 1,check + MINUTE]) await watchdog.scheduled(event(raw),drill);
    await watchdog.scheduled(event(check + 7,WATCH_CRONS[1]),drill);
    await watchdog.scheduled(event(check + MINUTE + 1),drill);
    await watchdog.scheduled(event(check),{...drill,PROBE_UTC:"bad-config-value"});
    now.mockReturnValue(check + 2 * MINUTE);
    await watchdog.scheduled(event(check + 59999),drill);
    expect(diag.mock.calls.map(([r]) => r.reason)).toEqual(["different_minute","different_minute","unexpected_timer",
      "invalid_or_future_timestamp","invalid_target","expired"]);
    for (const [record] of diag.mock.calls) {
      expect(Object.keys(record).sort()).toEqual(["event","reason","slot_utc"]);
      expect(record.event).toBe("aegis_paper_probe_skipped");
    }
    expect(diag.mock.calls.at(-1)?.[0].slot_utc).toBe("2026-12-28T09:40:00.000Z");
    expect(alarm).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });

  it("passes the original slot and unrounded start to SQL, including the last slot of the canary", async () => {
    vi.stubEnv("BOT_POLICY_FREEZE","1");
    vi.spyOn(console,"log").mockImplementation(()=>{});
    const now = vi.spyOn(Date,"now");
    const attempts: number[][] = [];
    db.mockImplementation((_env,role,work) => {
      expect(role).toBe("scheduler");
      return work({ query: async (q:string, p:Date[]) => {
        if (q.includes("INSERT INTO aegis_private.scheduler_attempt")) {
          attempts.push([+p[0],+p[1]]);
          return {rows:[{id:attempts.length}]};
        }
        if (q.includes("claim_slot")) return {rows:[{result:"duplicate"}]};
        return {rows:[]};
      }});
    });
    for (const due of [start,start+15*MINUTE]) for (const offset of offsets) {
      const actual = due + MINUTE + 789;
      now.mockReturnValue(actual);
      await engine.scheduled(event(due + offset,CRONS[0]),env);
      expect(attempts.at(-1)).toEqual([due,actual]);
    }
    expect(attempts).toHaveLength(8);
  });

  it("checks one canonical engine slot four minutes earlier, including the last watchdog minute", async () => {
    const now = vi.spyOn(Date,"now");
    const checked: number[] = [];
    db.mockImplementation((_env, role, work) => {
      expect(role).toBe("watchdog");
      return work({ query: async (q:string, p:Date[]) => {
        if (q.includes("FROM aegis_private.scheduler_control")) return {rows:[{
          mode:"cloudflare",build:env.BUILD_SHA,active_from:env.CANARY_START,active_until:env.CANARY_END
        }]};
        if (q.includes("FROM aegis_private.scheduler_watch")) return {rows:[{checked:null,incident:null}]};
        if (q.includes("UPDATE aegis_private.scheduler_watch")) checked.push(+p[0]);
        return {rows:[]};
      }});
    });
    for (const due of [start,start+15*MINUTE]) for (const offset of offsets) {
      now.mockReturnValue(due + GRACE + MINUTE + 789);
      await watchdog.scheduled(event(due + GRACE + offset),env);
      expect(checked.at(-1)).toBe(due);
    }
    expect(checked).toHaveLength(8);
  });

  it("never rolls adjacent minutes, mismatched crons or stale attempts into a valid later slot", async () => {
    vi.stubEnv("BOT_POLICY_FREEZE","1");
    const alarm = vi.spyOn(console,"error").mockImplementation(()=>{});
    const now = vi.spyOn(Date,"now");
    for (const [worker,due,crons] of [[engine,start,CRONS], [watchdog,check,WATCH_CRONS]] as const) {
      now.mockReturnValue(due + 2*MINUTE);
      await expect(worker.scheduled(event(due + MINUTE,crons[0]),env)).rejects.toThrow("timer");
      await expect(worker.scheduled(event(due + 7852,crons[1]),env)).rejects.toThrow("timer");
      await worker.scheduled(event(due - 1,crons[0]),env);
      for (const time of [start + DEADLINE, due + 15*MINUTE + 7000, Date.parse(env.CANARY_END)]) {
        now.mockReturnValue(time);
        await worker.scheduled(event(due + 59999,crons[0]),env);
      }
    }
    expect(db).not.toHaveBeenCalled();
    expect(alarm).not.toHaveBeenCalled();
  });
});
