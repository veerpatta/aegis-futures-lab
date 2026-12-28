import { stableHash } from "@/lib/experiment/hash";
import type { Decision } from "@/lib/experiment/types";
import { fitBefore, forecast, type ExitPlan, type Settled, type Forecast } from "@/lib/payoff-study/forecast";
import { standalone } from "@/lib/payoff-study/compare";
import { QUESTION } from "./protocol";
import { shrink } from "./study";

// In-memory research interchange. No database credentials, live model or final test access.
// Each cutoff is the start of a complete, prelisted New York trading session.
// updated_at alone cannot prove when a record first became available.
export interface Archive {
  scope:"development"|"synthetic"; cutoff:number; sessions:{day:string; start:number; end:number}[];
  rows:{decision:Decision; recorded:number; plan:ExitPlan; label:Settled|null}[];
}
export function historical(a:Archive, pin:string){
  if(stableHash(a)!==pin || !["development","synthetic"].includes(a.scope) || !Number.isSafeInteger(a.cutoff))throw Error("Unpinned archive");
  const sessions=new Map(a.sessions.map(x=>[x.day,x]));
  let end=0,last="";
  for(const s of a.sessions){
    if(!/^\d{4}-\d\d-\d\d$/.test(s.day)||s.day<=last || ![s.start,s.end].every(Number.isSafeInteger) ||
      s.start<end || s.end<=s.start || s.end>a.cutoff)throw Error("Incomplete session");
    last=s.day; end=s.end;
  }
  const seen=new Set<string>(),keys=new Set<string>();
  const labels=new Map<string,Settled>();
  for(const {decision:d,recorded,label:l} of a.rows){
    const s=sessions.get(d.sessionKey);
    if(!s || keys.has(d.key) || seen.has(d.opportunityKey) || !["MES","MNQ"].includes(d.symbol) ||
      (a.scope==="synthetic" ? d.provenance!=="synthetic" : !["prospective","replay","late"].includes(d.provenance)) ||
      ![d.decidedAt,d.infoCutoff,recorded].every(Number.isSafeInteger) || d.decidedAt<s.start || d.decidedAt>=s.end ||
      !Number.isSafeInteger(d.observedAt) || d.observedAt!>recorded || d.observedAt!<d.seenAt ||
      (d.idea.observedAt!==undefined && d.idea.observedAt!==d.observedAt) ||
      recorded<d.decidedAt || recorded>a.cutoff || d.infoCutoff>d.decidedAt || d.idea.signalTs>d.infoCutoff ||
      d.seenAt>d.decidedAt || d.idea.exitTs!==null || !d.features || d.features.symbol!==d.symbol || Date.parse(d.features.signal_ts)!==1000*d.idea.signalTs ||
      d.featureVersion!=="exp-features-1" || stableHash({idea:d.idea,features:d.features})!==d.snapshotHash)
      throw Error("Invalid decision");
    keys.add(d.key);seen.add(d.opportunityKey);
    if(!l || l.availableAt>a.cutoff) continue;
    if(l.key!==d.key || l.session!==d.sessionKey || l.decidedAt!==d.decidedAt || stableHash(l.features)!==stableHash(d.features) ||
      l.provenance!==d.provenance || ![l.availableAt,l.exitTs,l.standaloneQty].every(Number.isSafeInteger) ||
      ![l.net,l.netPerContract,l.frictionPerContract].every(Number.isFinite) || l.availableAt<Math.max(recorded,l.exitTs) ||
      l.exitTs<=d.decidedAt || l.standaloneQty<1 || l.frictionPerContract<0 || l.win!==Number(l.net>0) ||
      Math.round(l.netPerContract*l.standaloneQty*100)!==Math.round(l.net*100)) throw Error("Invalid outcome");
    labels.set(d.key,l);
  }
  const scores:Forecast[]=[], folds:Array<ReturnType<typeof fitBefore>["coverage"] & {n:number;fitHash:string|null}>=[];
  const count=QUESTION.minimum.folds,size=Math.floor(a.sessions.length/(count+1));
  const ordered=[...a.rows].sort((x,y)=>x.decision.decidedAt-y.decision.decidedAt || x.decision.key.localeCompare(y.decision.key));
  for(let i=1;size && i<=count;i++){
    const first=a.sessions[i*size], until=i===count?a.cutoff:a.sessions[(i+1)*size].start;
    const past=ordered.flatMap(({decision:d})=>{
      const l=labels.get(d.key);
      return l && l.availableAt<first.start ? [l]:[];
    });
    const {coverage,trained}=fitBefore(past,first.start,first.day);
    const test=ordered.filter(({decision:d})=>d.decidedAt>=first.start && d.decidedAt<until);
    folds.push({...coverage,n:test.length,fitHash:trained?.trainingHash??null});
    if(trained)for(const {decision,plan} of test)scores.push(forecast(decision,plan,trained));
  }
  const assess=(forecasts:Forecast[])=>{
    const pairs=forecasts.flatMap(f=>{
      const outcome=labels.get(f.key);
      return outcome?.provenance==="prospective" ? [{...f,outcome}]:[];
    });
    return {hash:stableHash(forecasts),timely:pairs.length,metrics:pairs.length ?
      standalone(pairs,folds.filter(f=>f.fitHash).length,QUESTION.family.length):null};
  };
  return {pin,folds,source:a.scope==="synthetic"?"synthetic":"exploratory",scored:scores.length,parent:assess(scores),candidate:assess(scores.map(shrink)),
    eligibleFresh:0,promote:false,portfolio:"requires independently pinned market frames"};
}
