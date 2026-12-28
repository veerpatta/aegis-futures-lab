"use client";
import type { useTrades } from "@/components/trades/useTrades";
import { useEffect, useState } from "react";
import { getNeon } from "@/lib/neon/client";
import { REPORTS } from "@/lib/paper-report/flags";
import { daySplit } from "@/lib/paper-report/insights";
import { useExperiment } from "@/components/providers/ExperimentProvider";
import { tradingDayKey } from "@/lib/time/ny";

export function useDay(now: number | null, trades:ReturnType<typeof useTrades>) {
  const exp=useExperiment(), o=exp.data;
  const day=now ? tradingDayKey(now) : null;
  const enabled=REPORTS && exp.online && !exp.failed && !exp.fromSnapshot && !!day && day===o?.account?.day_key;
  const key=enabled && o ? [o.experiment.id,day,o.last_runs.tick?.finished_at,o.account?.updated_at,
    o.today?.closed,o.today?.net,JSON.stringify(o.today_reasons)].join("|") : null;
  const [result,save]=useState<{key:string; split:ReturnType<typeof daySplit>}>();
  // Only use already loaded trades when the independent full-day count,
  // session, unique IDs, closed count, wins and net all reconcile.
  const reasons=Object.values(o?.today_reasons??{});
  const total=o?.today_reasons && reasons.every(n=>Number.isSafeInteger(n)&&n>=0) ?
    reasons.reduce((a,b)=>a+b,0) : null;
  const complete=key && o && total!==null && total<=3 && !trades.failed && !trades.loading ?
    daySplit(trades.rows.filter(r=>r.session_key===day),total,o.today,total) : null;
  useEffect(()=>{
    if(!o || !day || !key || !o.today || result?.key===key && result.split) return;
    if(total===null || total<=3 || total>16)return;
    let alive=true;
    async function read(){
      const r=await getNeon().from("experiment_trades")
        .select("id,action,provenance,position_status,net",{count:"exact"})
        .eq("experiment_id",o!.experiment.id).eq("session_key",day!).limit(16);
      if(!r.error && r.data && alive) save({key:key!,split:daySplit(r.data,r.count,o!.today,total!)});
    }
    void read().catch(()=>{ /* Unknown until a complete read. */ });
    return ()=>{alive=false;};
  },[key,day,o,result?.key,total]);
  return complete ?? (result?.key===key ? result?.split : null);
}
