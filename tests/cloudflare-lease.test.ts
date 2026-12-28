import { afterEach, describe, expect, it, vi } from "vitest";
import { reserveLease } from "@/scheduler/lease";
import { windowFor } from "@/scheduler/window";
import engine from "@/scheduler/engine";
import watch from "@/scheduler/watchdog";
import { CRONS, WATCH_CRONS, GRACE, intended } from "@/scheduler/slots";
const database = vi.hoisted(() => vi.fn());
vi.mock("@/scheduler/database", () => ({ database }));
const input = { through:"2026-12-28T23:36:00Z", start:"2026-12-29T00:06:00Z", end:"2026-12-29T23:16:00Z",
  fixedCU:0.25, settled:true, cuSeconds:286596, transferBytes:1519000000, pairBytes:4000000,
  workersCpuMs:300000, workersRequests:50000 };
const start = Date.parse(input.start), end = Date.parse(input.end);
const env = { CANARY_START:input.start,CANARY_END:input.end,ENABLED:"true",DATABASE_URL:"",BUILD_SHA:"a".repeat(40),
  ALERT_MODE:"workers-logs",LEASE_USAGE:JSON.stringify(input) };
const budget = (changes = {}) => reserveLease(JSON.stringify({...input,...changes}),{start,end});
afterEach(() => {vi.restoreAllMocks();database.mockReset();});
describe("bounded budget renewal", () => {
  it("covers 75 corresponding pairs including the final hourly monitor, never a 25th hour", () => {
    const slots = [...intended(start,end)];
    expect(slots).toHaveLength(75);
    for (const {ms} of slots) for (const monitor of [true,false]) {
      const scheduled = ms+(monitor?GRACE:0);
      expect(windowFor(env,scheduled,monitor,scheduled+7000)).toEqual({start,end});
    }
    expect(windowFor(env,end-600000,false,end)).toBeNull();
    expect(()=>windowFor({...env,CANARY_END:"2026-12-30T00:16:00Z"},start,false,start)).toThrow();
    // Includes previous 23:06 only if the unsettled interval overlaps it.
    expect(budget()).toEqual({pairs:75,attempts:94,compute:311571,transfer:2145000000,cpu:1287000,requests:50188});
    expect(budget({through:"2026-12-28T23:01:00Z"}).pairs).toBe(76);
    expect(budget({pairBytes:1})).toEqual(budget());
    expect(budget({pairBytes:6000000}).transfer).toBe(2333000000);
  });
  it("refuses missing, stale, mismatched, unconfirmed, wrong-unit and cross-month snapshots", () => {
    for (const change of [{through:input.start},{through:"2026-12-28T22:05:00Z"},{settled:false},{fixedCU:0.5},
      {start:input.end},{end:input.start},{cuSeconds:"10"},{cuSeconds:-1},{cuSeconds:79.61},{pairBytes:0},
      {transferBytes:null},{workersRequests:undefined},{workersCpuMs:1e20}]) expect(()=>budget(change)).toThrow(/budget/);
    const crossing = { ...input,through:"2026-12-31T23:35:00Z",start:"2027-01-01T00:06:00Z",end:"2027-01-01T01:16:00Z" };
    expect(()=>reserveLease(JSON.stringify(crossing),{start:Date.parse(crossing.start),end:Date.parse(crossing.end)})).toThrow();
  });
  it("blocks equality at each conservative ceiling", () => {
    for (const [field,limit,total] of [["cuSeconds",324000,budget().compute],["transferBytes",4e9,budget().transfer],
      ["workersCpuMs",28e6,budget().cpu],["workersRequests",9e6,budget().requests]] as const) {
      const edge = input[field] + limit - total;
      expect(()=>budget({[field]:edge-1})).not.toThrow();
      expect(()=>budget({[field]:edge})).toThrow(/budget/);
    }
  });
  it("fails before database access for either actor, records a stable budget alert and stops at expiry",async()=>{
    const now=vi.spyOn(Date,"now").mockReturnValue(start+GRACE+7000);
    const alarm=vi.spyOn(console,"error").mockImplementation(()=>{});
    for(const LEASE_USAGE of [undefined,"UNSET","null","{}",JSON.stringify({...input,cuSeconds:310000})]){
      for(const [actor,time,cron] of [[engine,start,CRONS[1]],[watch,start+GRACE,WATCH_CRONS[1]]] as const) {
        const e={scheduledTime:time+7000,cron,noRetry:vi.fn()};
        await expect(actor.scheduled(e,{...env,LEASE_USAGE})).rejects.toThrow(/budget/);
        expect(e.noRetry).toHaveBeenCalledOnce();
      }
    }
    now.mockReturnValue(end);
    await watch.scheduled({scheduledTime:end-360000,cron:WATCH_CRONS[1],noRetry:vi.fn()},{...env,LEASE_USAGE:"UNSET"});
    expect(alarm).toHaveBeenCalledTimes(5);
    expect(alarm.mock.calls[0][0]).toMatchObject({kind:"budget",event:"aegis_paper_alert"});
    expect(new Set(alarm.mock.calls.map(([e])=>e.event_id)).size).toBe(1);
    expect(database).not.toHaveBeenCalled();
  });
});
