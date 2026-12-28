"use client";

import { useMemo } from "react";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { usePaperStatus } from "@/components/providers/PaperStatusProvider";
import type { ExpLearning } from "@/lib/experiment/view";
import { methodName } from "@/lib/plain/strategies";
import { versionName } from "@/lib/plain/experiment";
import { contributions, quality, journal, conditions } from "@/lib/paper-report/insights";
import { money } from "@/lib/format";
import { stamp } from "@/lib/paper-report/slots";
import { WEEK } from "@/lib/paper-report/digest";
import type { Report } from "@/lib/paper-report/report";
import page from "@/components/ui/page.module.css";
import s from "./Report.module.css";

const method=(name:string)=>name==="unknown" ? "Method unrecorded" : methodName(name);
const dollars=(n:number)=>money(n,true);

export function WeeklyEvidence({report,learning,asOf}:{report?:Report|null;learning:ExpLearning|null;asOf:number}){
  const {privacy}=usePrivacy();
  const {schedule}=usePaperStatus();
  const c=schedule?.coverage?.find(r=>r.days===7), obs=schedule?.observations?.find(r=>r.days===7);
  const inWeek=(date:string|null)=>{const t=stamp(date);return t!==null && t>asOf-WEEK && t<=asOf;};
  const exits=report?.rows.filter(r=>r.position_status==="closed" && inWeek(r.exit_ts));
  const decisions=report?.rows.filter(r=>inWeek(r.decided_at));
  const reviews=learning?.evaluations.filter(r=>r.kind==="walk_forward" && inWeek(r.created_at));
  const labels=new Map<string,number>();
  for(const d of decisions??[]){
    const tag=journal(d).label;
    labels.set(tag,(labels.get(tag)??0)+1);
  }
  const common=[...labels].filter(([,n])=>n>1).map(([tag,n])=>tag+" × "+n);
  const gains=exits?.map(r=>r.net!).sort((a,b)=>b-a);
  return <details>
    <summary>Weekly evidence and repeated patterns</summary>
    <p>{c ? `${c.verified} verified of ${c.due} due.` : obs ? `${obs.verified} verified checks. Approved total unknown.` : "Schedule coverage unknown."}</p>
    {decisions ? <p>By decision time · {decisions.length} ideas, {decisions.filter(r=>r.provenance==="prospective").length} timely, {decisions.filter(r=>r.provenance==="replay").length} replay, {decisions.filter(r=>!["prospective","replay"].includes(r.provenance)).length} other.</p> : <p>Decision timing unavailable.</p>}
    {!privacy && exits && gains && gains.length>0 && <>
      <p>After costs by method · {contributions(exits,r=>r.method??"unknown").map(g=>`${method(g.name)} ${dollars(g.net)} (${g.n})`).join(" · ")}</p>
      <p>Without the best result of {dollars(gains[0])}, the rest came to {dollars(gains.slice(1).reduce((a,b)=>a+b,0))}. Every trade stays in the account.</p>
    </>}
    {!privacy && decisions && <p>Journal · {common.join(" · ") || "No repeated category recorded."} Repetition alone cannot show a faulty rule.</p>}
    <p>{!reviews ? "Candidate history unknown." : !reviews.length ? "No candidate review recorded." :
      reviews.map(r=>`${versionName(r.model_version_id)} · ${r.verdict==="inconclusive"?"too little evidence":r.verdict==="fail"?"failed":r.verdict==="pass"?"passed this review":"invalid data"}`).join(". ")}</p>
    <p>Offline only · The payoff test and a test of less extreme forecasts failed on made-up examples. Neither has earned market evidence. No rule changed because of them.</p>
  </details>;
}

export function Insights({report,capital}:{report?:Report|null;capital:number}){
  const {privacy}=usePrivacy();
  const q=useMemo(()=>report&&!privacy?quality(report.rows,capital):null,[report,capital,privacy]);
  const groups=useMemo(()=>report&&!privacy?conditions(report.rows):[],[report,privacy]);
  return <section className={page.card+" "+s.group} aria-label="Insights" id="insights">
    <h2 className={page.cardTitle}>Insights · How steady were the results?</h2>
    {privacy ? <p>Money figures hidden. Show figures to read the comparisons.</p> :
    !report || !q ? <p className={s.unknown}>{report && !report.total.n ? "No finished trades yet." : "Waiting for a complete, matched record."}</p> : <>
    <p>After costs · <strong>{dollars(q.net)} on {q.n} closes ({q.percent.toFixed(2)}% of starting money)</strong>. {q.markets.map(g=>`${g.name} ${dollars(g.net)} on ${g.n}`).join(" · ")}.</p>
    <p>Best single result {dollars(q.best)}. Worst {dollars(q.worst)}. {report.total.extremes && q.n>5 && `Without the best five, ${dollars(report.total.extremes.withoutTop)}. Without the worst five, ${dollars(report.total.extremes.withoutBottom)}.`}</p>
    <p className={s.unknown}>{report.rows.some(d=>d.provenance==="replay" && d.position_status==="closed")?"Includes replay. ":""}A small number of trading days can dominate the result. No yearly forecast or risk-adjusted rating.</p>
    <details><summary>Gains, losses and risk</summary>
      <dl>
        <div><dt>Largest fall after closing trades</dt><dd>{money(q.fall,false)} from a previous high. Today also counts changes while trades are open.</dd></div>
        <div><dt>Average win and loss</dt><dd>{q.win===null?"No wins":dollars(q.win)} on {q.wins} wins · {q.loss===null?"No losses":dollars(q.loss)} on {report.rows.filter(r=>r.position_status==="closed" && r.net!<0).length} losses.</dd></div>
        <div><dt>Profit factor</dt><dd>{q.profitFactor===null?"No loss to divide by.":`${q.profitFactor.toFixed(2)} gained for each dollar lost on ${q.n} trades.`}</dd></div>
        <div><dt>Average per decision with a result</dt><dd>{dollars(q.perIdea)} across {q.ideas} ideas with a fill or a settled, tradable alternative. Skips count as zero. Unfilled and open trades are excluded.</dd></div>
        <div><dt>How uncertain is that average?</dt><dd>{q.interval ? `Re-sampling whole days gave a 95% range from ${dollars(q.interval.lo)} to ${dollars(q.interval.hi)}. This describes these records only.` : "Too few results. We require 30 closes across 20 market days to show a range."}</dd></div>
        <div><dt>Longest run of losses</dt><dd>{q.streak} losing closes in a row. Simultaneous exits count as one combined result.</dd></div>
      </dl>
    </details>
    <details><summary>Methods and daily results</summary>
      {q.methods.map(g=><p key={g.name}>{method(g.name)} · {dollars(g.net)} on {g.n} closes</p>)}
      <p>{q.positive} of {q.days.length} market days with closes gained ({(q.positive*100/q.days.length).toFixed(1)}%). {q.days.filter(x=>x.net<0).length} lost. Days are ranked by result, using the saved trading session.</p>
      <table><thead><tr><th>Market day</th><th>Closed</th><th>Net</th><th>Of start</th></tr></thead>
        <tbody>{q.days.map(g=><tr key={g.name}><td>{g.name}</td><td>{g.n}</td><td>{dollars(g.net)}</td><td>{(g.net*100/capital).toFixed(2)}%</td></tr>)}</tbody>
      </table>
    </details>
    <details><summary>When did each method struggle?</summary>
      <p>Exploration only. We use timely closes with conditions saved at the decision. {q.n-groups.reduce((n,g)=>n+g.n,0)} closes are excluded. Earlier price revisions cannot be verified.</p>
      {groups.length===0 && <p>No comparable group yet.</p>}
      {groups.map(g=><div className={s.line} key={g.method+g.condition}>
        <strong>{method(g.method)} · {g.condition}</strong>
        <p>{g.n} closes over {g.sessions} days. {dollars(g.net)} after costs, {dollars(g.extraFees)} if fees doubled. {g.markets.map(m=>`${m.name} ${dollars(m.net)} on ${m.n}`).join(" · ")}.</p>
        {g.worstDay && g.worstDay.net<0 && <p>Largest losing day · {g.worstDay.name} · {dollars(g.worstDay.net)}</p>}
        <p>{g.interval ? `Range per trade ${dollars(g.interval.lo)} to ${dollars(g.interval.hi)}. ${g.weak?"Possible repeated weakness. Investigate on unseen days.":"No confirmed weakness."}` : "Too little evidence. At least 30 closes and 20 days needed."}</p>
      </div>)}
      <p>Ranges resample entire days and allow for multiple comparisons. These patterns never change a decision.</p>
    </details>
    </>}
  </section>;
}
