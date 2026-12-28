import type { ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import { sessionBootstrapMean } from "@/lib/experiment/stats";
import { cents } from "./account";
import { finished, type RecordRow } from "./report";
import { stamp } from "./slots";

type DayRow = { id: number; action: string; position_status: string | null; provenance: string; net: number | null };
const kinds = ["prospective","replay","synthetic","late"] as const;
export const names = { prospective:"Timely", replay:"Replay", synthetic:"Synthetic test", late:"Late" };
export function daySplit(rows: DayRow[], count: number | null, t: ExpOverview["today"], expected?: number) {
  if (!t || count !== rows.length || (expected !== undefined && count !== expected) ||
      new Set(rows.map(x => x.id)).size !== count || !Number.isFinite(t.net)) return null;
  const group = () => ({ ideas:0, closed:0, net:0 });
  const parts = { prospective:group(), replay:group(), synthetic:group(), late:group() };
  let wins=0, net=0, closed=0, skipped=0, open=0, pending=0, cancelled=0;
  for (const r of rows) {
    if (!Number.isSafeInteger(r.id) || r.id <= 0 || !Object.hasOwn(parts,r.provenance)) return null;
    const p=parts[r.provenance as keyof typeof parts];
    p.ideas++;
    if (r.action==="skip" && r.position_status===null) skipped++;
    else if (r.action!=="take") return null;
    else if (r.position_status==="closed" && r.net!==null && Number.isFinite(r.net)) {
      closed++; p.closed++; if (r.net>0) wins++;
      net+=cents(r.net); p.net+=cents(r.net);
    } else if (r.position_status==="open") open++;
    else if (r.position_status==="pending_fill") pending++;
    else if (r.position_status==="cancelled") cancelled++;
    else return null;
  }
  if (closed!==t.closed || net!==cents(t.net) || wins!==t.wins) return null;
  for (const k of kinds) parts[k].net/=100;
  return { ...parts, skipped, open, pending, cancelled, ideas:count,
    groups:kinds.filter(k=>parts[k].ideas).map(k=>({name:names[k], ...parts[k]})) };
}

type Detail = Pick<ExpTradeRow,"action"|"position_status"|"net"|"provenance"|"reason"> &
  Partial<Pick<ExpTradeRow,"exit_reason"|"ambiguous"|"shadow_ambiguous"|"gross"|"stale"|"shadow_status"|"shadow_net_per_contract"|"shadow_qty">>;
export function journal(r: Detail) {
  const timing = r.provenance==="replay" ? "Replayed from older prices." :
    r.provenance==="prospective" ? "Recorded on time for the delayed feed." :
    r.provenance==="synthetic" ? "Test only." : "Outside confirmed timing.";
  const note=(label:string, why:string)=>({label,why,timing});
  if (r.stale || !Object.hasOwn(names,r.provenance)) return note("Check the data","A price was stale or the timing was unknown.");
  if (r.ambiguous || (r.action==="skip" && r.shadow_ambiguous)) return note("Execution uncertainty","The order of price movements was unclear. The assumed fill matters.");
  if (r.action==="skip") {
    const filled=r.shadow_status==="closed" && (r.shadow_qty??0)>0 && Number.isFinite(r.shadow_net_per_contract);
    if (!filled) return note("Insufficient evidence","A completed hypothetical fill is missing.");
    return r.shadow_net_per_contract!>0 ? note("Possible missed opportunity","A separate simulation gained. The actual balance was unchanged.") :
      note("No missed gain","The separate simulation broke even or lost. Skipping earned zero.");
  }
  if (r.position_status==="cancelled") return note("No fill","The order was cancelled. No gain or loss.");
  if (r.position_status!=="closed" || !Number.isFinite(r.net)) return note("Insufficient evidence","No settled result to judge.");
  if (r.net!<0 && Number.isFinite(r.gross) && r.gross!>=0) return note("Costs mattered","The fill result turned negative after fees.");
  if (r.net!<0 && r.exit_reason==="stop" && r.reason==="taken")
    return note("Stop triggered","A stop ended this trade. Prices can jump past it, so the fill can be worse than planned. A loss alone does not show a mistake.");
  return r.net!<0 ? note("Ordinary loss","One loss cannot establish a recurring problem.") :
    note("Finished as recorded","A single result cannot prove a better rule.");
}

const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
export function contributions(rows:RecordRow[],key:(r:RecordRow)=>string) {
  const groups=new Map<string,{n:number;net:number}>();
  for(const r of rows) if(r.position_status==="closed" && Number.isFinite(r.net)){
    const k=key(r), g=groups.get(k)??{n:0,net:0};
    g.n++;g.net+=cents(r.net!);groups.set(k,g);
  }
  return [...groups].map(([name,g])=>({name,n:g.n,net:g.net/100})).sort((a,b)=>b.net-a.net || a.name.localeCompare(b.name));
}
export function quality(rows:RecordRow[],capital:number){
  const closed=rows.filter(r=>r.position_status==="closed").sort((a,b)=>stamp(a.exit_ts)!-stamp(b.exit_ts)!);
  const result=finished(closed);
  if (!result || !closed.length || !Number.isFinite(capital) || capital<=0) return null;
  const amounts=closed.map(r=>cents(r.net!)),wins=amounts.filter(x=>x>0),loss=amounts.filter(x=>x<0);
  const days=contributions(closed,r=>r.session_key);
  let streak=0, run=0;
  const marks=new Map<number,number>();
  for(const r of closed){const t=stamp(r.exit_ts)!; marks.set(t,(marks.get(t)??0)+cents(r.net!));}
  for(const x of marks.values()){run=x<0?run+1:0;streak=Math.max(streak,run);}
  const eligible=rows.filter(r=>r.position_status==="closed" || (r.action==="skip" && r.shadow_status==="closed" && (r.shadow_qty??0)>0 && Number.isFinite(r.shadow_net_per_contract)));
  const interval=days.length>=20 && closed.length>=30 ?
    sessionBootstrapMean(eligible.map(r=>({session:r.session_key,value:r.action==="skip"?0:r.net!})),2000,282026,.05):null;
  return {...result,days,streak, positive:days.filter(x=>x.net>0).length,
    percent:100*result.net/capital,profitFactor:loss.length?sum(wins)/-sum(loss):null,
    win:wins.length?sum(wins)/wins.length/100:null, loss:loss.length?sum(loss)/loss.length/100:null,
    best:Math.max(...amounts)/100,worst:Math.min(...amounts)/100,
    perIdea:result.net/eligible.length,ideas:eligible.length,interval,
    methods:contributions(closed,r=>r.method||"unknown"),markets:contributions(closed,r=>r.symbol)};
}

// Only recorded, frozen features enter a group. No reconstructed bars or exit-derived labels.
const labels = {"range-high-vol":"Sideways, larger moves","range-low-vol":"Sideways, smaller moves",
  "trend-high-vol":"Trending, larger moves","trend-low-vol":"Trending, smaller moves"};
export function conditions(rows:RecordRow[]){
  const groups=new Map<string,RecordRow[]>();
  for(const r of rows){
    const cut=stamp(r.info_cutoff), decided=stamp(r.decided_at), signal=stamp(r.signal);
    if (!r.method || !r.regime || !Object.hasOwn(labels,r.regime) || r.frozen!==r.symbol ||
        !cut || !decided || !signal || signal>cut || cut>decided || r.provenance!=="prospective" ||
        r.position_status!=="closed" || !Number.isFinite(r.net) || !Number.isFinite(r.fees)) continue;
    const name=r.method+"|"+r.regime;
    const g=groups.get(name)??[];g.push(r);groups.set(name,g);
  }
  return [...groups.values()].map(g=>{
    const sessions=new Set(g.map(r=>r.session_key)).size;
    const interval=g.length>=30 && sessions>=20 ? sessionBootstrapMean(g.map(r=>({session:r.session_key,value:r.net!})),2000,71228,.05/Math.max(1,groups.size)):null;
    return {method:g[0].method!,condition:labels[g[0].regime as keyof typeof labels],n:g.length,sessions,interval,
      net:sum(g.map(r=>cents(r.net!)))/100, extraFees:sum(g.map(r=>cents(r.net!)-cents(r.fees!)))/100,
      weak:!!interval && interval.hi<0, markets:contributions(g,r=>r.symbol), worstDay:contributions(g,r=>r.session_key).at(-1)};
  }).sort((a,b)=>b.n-a.n);
}
