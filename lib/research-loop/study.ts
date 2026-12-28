import { stableHash, seedOf } from "@/lib/experiment/hash";
import { buildEvalRows } from "@/lib/experiment/learning";
import { sessionBootstrapMean } from "@/lib/experiment/stats";
import { matchedPicks, portfolio, standalone, walk } from "@/lib/payoff-study/compare";
import type { Forecast } from "@/lib/payoff-study/forecast";
import { replay, type Tape } from "@/lib/payoff-study/replay";
import { definition, QUESTION } from "./protocol";

export function shrink(r: Forecast):Forecast {
  const p=.8*r.p+.2*r.base;
  const average=p>=r.threshold;
  const take=r.win===null || r.loss===null ? average : p>r.loss/(r.loss+r.win);
  const revised={...r,p,average,take};
  return Object.freeze({...revised,hash:stableHash({definition,revised})});
}

// A one-item research register. Repeat is a verification, never a new look.
export type Entry={id:string; definition:string; input:string; result:string; status:"rejected"|"inconclusive"|"request evidence"};
export function record(entries:readonly Entry[], next:Entry){
  const old=entries.find(r=>r.id===next.id);
  if(next.definition!==definition || next.id!==QUESTION.id || (old && stableHash(old)!==stableHash(next)))
    throw Error("Locked question or results changed");
  return old ? entries : [...entries,Object.freeze({...next})];
}

export function investigate(tape:Tape,pin:{tape:string;control:string}){
  const input=stableHash(tape);
  if(input!==pin.tape)throw Error("Revised tape");
  const ledger=replay(tape);
  if(ledger.sha!==pin.control)throw Error("Different baseline");
  const {forecasts,folds}=walk(tape,ledger);
  const scores=Object.freeze(forecasts.map(shrink));
  const execute=(choose:(r:Forecast)=>boolean)=>portfolio(replay(tape,new Map(scores.map(r=>[r.key,choose(r)]))),scores);
  const arms={
    incumbent:portfolio(ledger,scores), none:execute(()=>false),
    matched:portfolio(replay(tape,matchedPicks(scores)),scores),
    average:execute(r=>r.average), parent:portfolio(replay(tape,new Map(forecasts.map(r=>[r.key,r.take]))),scores),
    candidate:execute(r=>r.take)
  };
  const g=QUESTION.minimum;
  const contrasts=Object.entries(arms).filter(([name])=>name!=="candidate").map(([name,a])=>({
    name,...sessionBootstrapMean(scores.map((r,i)=>({session:r.session,value:arms.candidate.amounts[i]-a.amounts[i]})),
      g.bootstrapB,seedOf(definition,name),g.alpha/(QUESTION.family.length*5))
  }));
  const cutoff=tape.frames.at(-1)!.receivedAt;
  const labels=new Map(buildEvalRows(ledger.decisions,[...ledger.outcomes.values()],cutoff)
    .filter(r=>(ledger.availability.get(r.key)??Infinity)<=cutoff).map(r=>[r.key,r]));
  const pairs=scores.flatMap((r,i)=>{
    const outcome=labels.get(r.key);
    return outcome ? [{...r,outcome,parent:forecasts[i].p}]:[];
  });
  const active=folds.filter(f=>f.scored).length;
  const study=pairs.length?standalone(pairs,active,QUESTION.family.length):null;
  const diagnostics=folds.map((f,i)=>{
    const group=pairs.filter(r=>r.session>=f.firstSession && (!folds[i+1] || r.session<folds[i+1].firstSession));
    const mean=(value:(r:typeof pairs[number])=>number)=>group.length ? group.reduce((s,r)=>s+value(r),0)/group.length:null;
    return {...f,paired:group.length,missing:f.opportunities-group.length, bias:mean(r=>r.p-r.outcome.win),
      squaredError:mean(r=>(r.p-r.outcome.win)**2), parentError:mean(r=>(r.parent-r.outcome.win)**2)};
  });
  const parentError=pairs.length ? pairs.reduce((s,r)=>s+(r.parent-r.outcome.win)**2,0)/pairs.length:null;
  const candidate=arms.candidate.result;
  const verdict=study?.diagnostics.verdict;
  const enough=!!study && study.metrics.nOos>=g.minOos && active===g.folds && pairs.length===scores.length;
  const failed=verdict==="invalid" || verdict==="fail" || (enough && (candidate.withoutLargestWinner<=0 ||
    candidate.doubleCostNet<=0 || study!.metrics.brierC>parentError! || contrasts.some(x=>x.hi<=0)));
  const status=failed ? "rejected" : enough && verdict==="pass" && contrasts.every(x=>x.lo>0) ? "request evidence":"inconclusive";
  const result={source:tape.source,cutoff,input,control:ledger.sha,definition,scoreHash:stableHash(scores.map(r=>r.hash)),
    diagnostics,study,parentError,contrasts,portfolios:Object.fromEntries(Object.entries(arms).map(([k,a])=>[k,a.result])),
    eligibleFresh:0,marketEvidence:"pending",collect:false,promote:false};
  const register=record([],{id:QUESTION.id,definition,input,result:stableHash(result),status});
  return {register,...result};
}
