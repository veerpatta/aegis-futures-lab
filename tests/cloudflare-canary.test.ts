import { afterEach, describe, expect, it, vi } from "vitest";
import { windowFor } from "@/scheduler/window";
import { signal, emit, nextNotice } from "@/scheduler/alerts";
import { CRONS, WATCH_CRONS, MINUTE } from "@/scheduler/slots";
import engine from "@/scheduler/engine";
import watchdog, { telegram } from "@/scheduler/watchdog";
import a from "@/scheduler/wrangler.engine.json";
import b from "@/scheduler/wrangler.watchdog.json";

const db = vi.hoisted(() => vi.fn());
vi.mock("@/scheduler/database", () => ({ database: db }));
const env = { ENABLED: "true", DATABASE_URL: "", BUILD_SHA: "a".repeat(40), ALERT_MODE: "workers-logs",
  LEASE_USAGE: JSON.stringify({through:"2026-12-23T03:36:00Z",start:"2026-12-23T04:06:00Z",end:"2026-12-23T05:46:00Z",
    fixedCU:0.25,settled:true,cuSeconds:1000,transferBytes:10000,pairBytes:4000000,workersCpuMs:1000,workersRequests:10}),
  CANARY_START: "2026-12-23T04:06:00Z", CANARY_END: "2026-12-23T05:46:00Z" };
const start = Date.parse(env.CANARY_START), end = Date.parse(env.CANARY_END);
function event(m: number, monitor = false) {
  return { cron: (monitor ? WATCH_CRONS : CRONS)[m < 60 ? 1 : 0], scheduledTime: start+(m+(monitor?4:0))*MINUTE, noRetry: vi.fn() };
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); db.mockReset(); });
describe("bounded Aegis activation", () => {
  it("admits only the configured slots with time for a final check and completion", () => {
    for (const minute of [0,60,75,90]) for (const watcher of [true,false]) {
      const scheduledTime = event(minute,watcher).scheduledTime;
      expect(windowFor(env,scheduledTime,watcher,scheduledTime+1500)).toEqual({start,end});
    }
    for (const bad of ["", "UNSET", "2026-12-24T04:16:00Z","2026-12-23T05:45:00Z","2026-12-23T05:46:00+00:00"])
      expect(()=>windowFor({...env,CANARY_END:bad},start,false,start)).toThrow();
    expect(()=>windowFor({...env,CANARY_START:undefined},start,false,start)).toThrow();
    expect(windowFor(env,start-3600000,false,start)).toBeNull();
    expect(windowFor(env,start+3600000,false,start)).toBeNull();
  });
  it("never connects or signals before activation, on expiration or on stale deliveries after expiration", async () => {
    const now = vi.spyOn(Date,"now");
    const alarm = vi.spyOn(console,"error").mockImplementation(()=>{});
    for (const time of [start - 1,end,end+1,end+3600000]) {
      now.mockReturnValue(time);
      for (const m of [0,90,105]) {
        const e = event(m), w = event(m,true);
        await engine.scheduled(e,env);
        await watchdog.scheduled(w,env);
        expect(e.noRetry).toHaveBeenCalledOnce();
        expect(w.noRetry).toHaveBeenCalledOnce();
      }
    }
    expect(db).not.toHaveBeenCalled();
    expect(alarm).not.toHaveBeenCalled();
  });
  it("requires an explicit channel and an exact probe with no database access", async () => {
    const w=event(0,true), now=vi.spyOn(Date,"now").mockReturnValue(w.scheduledTime);
    await expect(watchdog.scheduled(w,{...env,ALERT_MODE:undefined})).rejects.toThrow("channel");
    const alarm=vi.spyOn(console,"error").mockImplementation(()=>{});
    const probe={...env,ENABLED:"false",PROBE_UTC:"2026-12-23T04:10:00Z"};
    await watchdog.scheduled(w,probe);
    expect(alarm).toHaveBeenCalledWith(expect.objectContaining({event:"aegis_paper_alert",message:"AEGIS_PAPER_ALERT",kind:"probe"}));
    now.mockReturnValue(w.scheduledTime+120000);
    await watchdog.scheduled(w,probe);
    await watchdog.scheduled(event(60,true),probe);
    expect(alarm).toHaveBeenCalledOnce();
    expect(db).not.toHaveBeenCalled();
  });
  it("emits a deterministic database outage signal with no secret, exception text or implied acknowledgement", async () => {
    const w=event(0,true);
    vi.spyOn(Date,"now").mockReturnValue(w.scheduledTime);
    const alarm=vi.spyOn(console,"error").mockImplementation(()=>{});
    const network=vi.fn(); vi.stubGlobal("fetch",network);
    db.mockRejectedValue(Error("sensitive-error"));
    for(let retry=0;retry<2;retry++)
      await expect(watchdog.scheduled(w,env)).rejects.toThrow("could not verify");
    expect(network).not.toHaveBeenCalled();
    expect(alarm.mock.calls[0]).toEqual(alarm.mock.calls[1]);
    expect(alarm.mock.calls[0][0]).toMatchObject({message:"AEGIS_PAPER_ALERT",kind:"database",event_id:signal("database",start).id});
    expect(JSON.stringify(alarm.mock.calls)).not.toMatch(/sensitive-error|telegram|delivered|acknowledged|DATABASE_URL/);
  });
  it("holds a single incident identity with distinct opening, reminder and recovery events", () => {
    const incident={slot:start,reason:"unavailable"};
    const open=nextNotice(null,incident,start,null,"workers-logs")!;
    expect(nextNotice(incident,incident,start+15*MINUTE,start,"workers-logs")).toBeNull();
    const again=nextNotice(incident,incident,start+60*MINUTE,start,"workers-logs")!;
    const recovery=nextNotice(incident,null,start+75*MINUTE,start,"workers-logs")!;
    expect(new Set([open,again,recovery].map(s=>s.incident)).size).toBe(1);
    expect(new Set([open,again,recovery].map(s=>s.id)).size).toBe(3);
    expect(nextNotice(incident,incident,start+60*MINUTE,start,"telegram")).toBeNull();
    const log=vi.spyOn(console,"info").mockImplementation(()=>{});
    emit(recovery);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({event:"aegis_paper_recovery",message:"AEGIS_PAPER_RECOVERY",incident_id:open.incident}));
  });
  it("accepts only a real positive Telegram response in Telegram mode", async () => {
    const request=vi.fn();
    vi.stubGlobal("fetch",request);
    const t={...env,ALERT_MODE:"telegram",TELEGRAM_BOT_TOKEN:"synthetic",TELEGRAM_CHAT_ID:"test"};
    request.mockResolvedValueOnce(Response.json({ok:false})).mockResolvedValueOnce(Response.json({ok:true},{status:500})).mockResolvedValueOnce(Response.json({ok:true}));
    await expect(telegram(t,"test")).rejects.toThrow("unacknowledged");
    await expect(telegram(t,"test")).rejects.toThrow("unacknowledged");
    await expect(telegram(t,"test")).resolves.toBeUndefined();
  });
  it("leaves both scripts inert by default with no unlimited scheduled configuration", () => {
    for (const c of [a,b]) {
      expect(c.triggers.crons).toHaveLength(0);
      expect(c.env.scheduled.vars).toMatchObject({CANARY_START:"UNSET",CANARY_END:"UNSET"});
    }
    expect(b.env.probe.vars).toMatchObject({ENABLED:"false",PROBE_UTC:"UNSET"});
    expect(b.env.scheduled.observability).toEqual({enabled:true,head_sampling_rate:1});
    expect(b.env.scheduled.vars.ALERT_MODE).toBe("workers-logs");
  });
});
