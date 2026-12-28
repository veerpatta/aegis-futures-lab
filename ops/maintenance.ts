/** Unwired adapter for the existing Worker runtime. No fetch, credentials, triggers
 * or pooled connection here. A caller must inject an isolated transaction and
 * a pure evaluator. There is no model, campaign or messaging write path. */
import { stableHash } from "@/lib/experiment/hash";
import { slots, exchange, covers, validWindow, type Window } from "@/lib/paper-report/slots";

export const times = {
  method: [5,30], training:[6,50], review:[7,5], challenger:[4,0], benchmark:[5,0], digest:[6,30]
} as const;
type Job = keyof typeof times;
export type Permit = { job: Job; slot:number; build:string; expires:number };
export function eligible(p:Permit, now:number){
  if(!Object.hasOwn(times,p.job) || !Number.isSafeInteger(now) || !Number.isSafeInteger(p.slot) ||
    !Number.isSafeInteger(p.expires) || !/^[a-f0-9]{40}$/.test(p.build) ||
    p.expires<=now || p.expires>p.slot+600 || now<p.slot || p.slot%60!==0)return false;
  const d=new Date(p.slot*1000), dow=d.getUTCDay();
  const [h,m]=times[p.job];
  return (p.job==="digest" ? dow===6 : p.job==="review" || p.job==="challenger" || p.job==="benchmark" ? dow===0 : dow>=2 && dow<=6)
    && h===d.getUTCHours() && m===d.getUTCMinutes();
}

// Read-only portfolio reports only. The existing scheduler remains the only market writer.
interface Tx {
  query(sql:string,values?:unknown[]):Promise<{rows:Record<string,unknown>[]}>;
}
type Atomic=<T>(body:(tx:Tx)=>Promise<T>)=>Promise<T>;
export async function runOnce(p:Permit, atomic:Atomic, evaluate:()=>Promise<{
  digest:string; observations:number; cutoff:number;
}>) {
  return atomic(async tx=>{
    const clock=async()=>Number((await tx.query("select floor(extract(epoch from clock_timestamp())) as t")).rows[0].t);
    if(!eligible(p,await clock())) return "expired";
    const values=[p.job,p.slot];
    const found=await tx.query("select build, expires from aegis_private.research_permit where job=$1 and slot=$2 and enabled for update",values);
    if(found.rows.length!==1 || found.rows[0].build!==p.build || Number(found.rows[0].expires)!==p.expires) return "denied";
    if((await tx.query("select 1 from aegis_private.research_receipt where job=$1 and slot=$2",values)).rows.length)return "duplicate";
    const out=await evaluate();
    if(!Number.isSafeInteger(out.observations) || out.observations<0 || !Number.isSafeInteger(out.cutoff) ||
      out.cutoff<=0 || out.cutoff>p.slot || !/^[a-f0-9]{64}$/.test(out.digest))throw Error("Invalid result");
    if(!eligible(p,await clock()))throw Error("Expired during work");
    await tx.query("insert into aegis_private.research_receipt(job,slot,result_hash,n) values ($1,$2,$3,$4)",
      [...values,stableHash({p,out}),out.observations]);
    return "completed";
  });
}

export function activation(w:Window, capacity:{cpuMs:number; requests:number; cuHours:number; verified:boolean} | null) {
  if(!validWindow(w))return null;
  const planned=slots(w.start,w.end).filter(t=>covers(w,t));
  if(!planned.length || planned.some(t=>exchange(t)==="unknown"))return null;
  const starts=planned.filter(t=>exchange(t)==="open");
  const budget={requests:planned.length*4,cpuMs:planned.length*21000,cuHours:((w.end-w.start)/60+10)/60*.25};
  const fits=!!capacity && capacity.verified===true &&
    (Object.keys(budget) as Array<keyof typeof budget>).every(k=>Number.isFinite(capacity[k]) && capacity[k]>=budget[k]);
  return {starts,budget,capacityFits:fits,authorized:false};
}
