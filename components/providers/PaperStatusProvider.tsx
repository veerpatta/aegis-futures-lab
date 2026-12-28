"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getNeon } from "@/lib/neon/client";
import { REPORTS, SLOT_REPORT } from "@/lib/paper-report/flags";
import { paperStatus, publicCheck, type PaperStatus, type SlotReport } from "@/lib/paper-report/status";
import { useBotHealth } from "./BotHealthProvider";
import { useExperiment } from "./ExperimentProvider";

const Context = createContext<PaperStatus | null>(null);
export function usePaperStatus() {
  const status = useContext(Context);
  if (!status) throw new Error("Missing paper status provider");
  return status;
}

type Tick = Parameters<typeof publicCheck>[2];
type Batch = Parameters<typeof publicCheck>[3];
type Pair = { key: string; tick: Tick; batch: Batch };

// One narrow pair per *changed* check. There is no second refresh loop, no
// scheduler credential and no private schema in the browser. Request the
// exact batch referenced by the account, never the nearest one by time.
async function evidence(key: string, campaign: string, publication: string): Promise<Pair> {
  const db = getNeon();
  const [r, b] = await Promise.all([
    db.from("experiment_runs")
      .select("scheduled_at,trigger,code_sha,finished_at,status,publication:counts->>publication")
      .eq("experiment_id", campaign).eq("job", "tick").order("started_at", { ascending: false }).limit(1),
    db.from("experiment_source_batches").select("id,source_sha,published_at,watermarks")
      .eq("id", publication).limit(1),
  ]);
  if (r.error || b.error) throw new Error("Partial check");
  return { key, tick: r.data?.[0] as Tick, batch: b.data?.[0] as Batch };
}

export function PaperStatusProvider({ children }: { children: React.ReactNode }) {
  const exp = useExperiment(), health = useBotHealth();
  const o = exp.data, engine = health.lastRun;
  const tick = o?.last_runs.tick, publication = tick?.counts?.publication;
  const id = o?.experiment.id;
  const key = REPORTS && exp.online && !exp.failed && !exp.fromSnapshot && !health.loadFailed &&
    !!id && tick?.status === "ok" && engine?.source === "cloudflare" && publication === "engine:" + engine.id
    ? [id, tick.finished_at, engine.id].join("|") : null;
  const [pair, setPair] = useState<Pair>();
  const pending = useRef<{key: string; request: Promise<Pair>} | null>(null);
  useEffect(() => {
    if (!key || !id || typeof publication !== "string" || pair?.key === key) return;
    let alive = true;
    if (pending.current?.key !== key) pending.current = { key, request: evidence(key, id, publication) };
    const job = pending.current;
    job.request.then(p => {
      if (alive && p.tick && p.batch && p.tick.publication === publication) setPair(p);
    }).catch(() => { /* no proof until a successful read on an existing refresh */ })
      .finally(() => { if (pending.current === job) pending.current = null; });
    return () => { alive = false; };
  }, [key, id, publication, pair, exp.loadedAt, health.revision]);

  // This optional field needs a separately approved, aggregated public view.
  // A mode, a publication or a cached authorization is never a substitute.
  const [aggregate,setAggregate]=useState<{at:number;overview:typeof o;value:SlotReport}>();
  const at=exp.loadedAt;
  const canRead=SLOT_REPORT && REPORTS && process.env.NEXT_PUBLIC_AEGIS_HEALTH_VIEW==="on" &&
    exp.online && !exp.failed && !exp.fromSnapshot;
  useEffect(()=>{
    if(!canRead || !at)return;
    let active=true;
    async function read(){
      const res=await getNeon().from("paper_health").select("summary").limit(1);
      if(active && !res.error && res.data?.length===1) setAggregate({at:at!,overview:o,value:res.data[0].summary});
    }
    void read().catch(()=>{ /* Do not reuse a previous authorization. */ });
    return ()=>{active=false;};
  },[at,canRead,o]);
  const schedule = canRead ? (aggregate?.at===at && aggregate?.overview===o ? aggregate?.value??null : null) : SLOT_REPORT ? (o as { paper_health?: SlotReport } | null)?.paper_health ?? null : null;
  const status = paperStatus({
    now: health.nowSec, overview: o, engine,
    proof: o && pair?.key === key && pair ? publicCheck(o, engine, pair.tick, pair.batch) : null,
    online: exp.online, failed: exp.failed || health.loadFailed, loading: exp.loading || health.loading,
    cached: exp.fromSnapshot, componentFailed: !!health.failing.length, schedule,
  });
  return <Context.Provider value={status}>{children}</Context.Provider>;
}
