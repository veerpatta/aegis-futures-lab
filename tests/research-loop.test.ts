import {expect,it} from "vitest";
import { investigate, record } from "@/lib/research-loop/study";
import { historical, type Archive } from "@/lib/research-loop/archive";
import { stableHash } from "@/lib/experiment/hash";
import { syntheticTape,fixturePins } from "@/scripts/diag/payoff-fixture";
import { replay } from "@/lib/payoff-study/replay";
import { buildEvalRows } from "@/lib/experiment/learning";
import { activation,eligible } from "@/ops/maintenance";
import { conditions,journal } from "@/lib/paper-report/insights";
import type { RecordRow } from "@/lib/paper-report/report";

it("retains a failed question, cannot recycle it or alter the account",()=>{
  const tape=syntheticTape(),r=investigate(tape,fixturePins);
  expect(r.register[0]).toMatchObject({status:"rejected",result:"94b4ab0a3757453a33eb58e15a7615a367ebe7b0acb6e4646b13a7b788eddcf9"});
  expect(r.portfolios.incumbent.ledger).toBe(fixturePins.control);
  expect(r.portfolios.none.net).toBe(0);
  expect(r.eligibleFresh).toBe(0);
  expect(r.portfolios.candidate.doubleCostNet).toBeLessThan(0);
  expect(record(r.register,r.register[0])).toEqual(r.register);
  expect(()=>record(r.register,{...r.register[0],status:"request evidence"})).toThrow();
  expect(()=>investigate(tape,{...fixturePins,tape:"changed"})).toThrow();
  expect(replay(tape).sha).toBe(fixturePins.control);
},30000);
it("archive adapter excludes late labels and refuses revisions, duplicates and post-cutoff features",()=>{
  // Exercise the archive shape entirely in memory on generated rows.
  const t=syntheticTape(), b=replay(t), cutoff=t.frames.at(-1)!.receivedAt+1;
  const labels=buildEvalRows(b.decisions,[...b.outcomes.values()],cutoff);
  const a:Archive={scope:"synthetic",cutoff,sessions:t.sessions.map(day=>{
    const group=t.frames.filter(f=>f.session===day);
    return {day,start:group[0].bars.MES[0].time,end:group.at(-1)!.at+1};
  }),rows:b.decisions.filter(d=>d.features).map(d=>{
    const l=labels.find(x=>x.key===d.key);
    return {decision:d,recorded:d.observedAt??d.decidedAt,plan:b.plans.get(d.key)??"unknown",label:l?{...l,availableAt:b.availability.get(d.key)!}:null};
  })};
  const pin=stableHash(a);
  const r=historical(a,pin);
  expect(r.scored).toBeGreaterThan(0);
  expect(r.eligibleFresh).toBe(0);
  const final=a.rows.filter(x=>x.label).at(-1)!;
  final.label!.availableAt=cutoff+1;
  expect(()=>historical(a,pin)).toThrow();
  const delayed=historical(a,stableHash(a));
  expect(delayed.candidate.hash).toBe(r.candidate.hash);
  a.rows.push(final);
  expect(()=>historical(a,stableHash(a))).toThrow();
  a.rows.pop();
  const future=structuredClone(a);
  const changed=future.rows[0].decision;
  changed.features!.signal_ts=new Date((changed.infoCutoff+60)*1000).toISOString();
  changed.snapshotHash=stableHash({idea:changed.idea,features:changed.features});
  future.rows[0].label=null;
  expect(()=>historical(future,stableHash(future))).toThrow("Invalid decision");
  const late=structuredClone(a);
  late.rows[0].recorded=late.rows[0].decision.observedAt!-1;
  expect(()=>historical(late,stableHash(late))).toThrow("Invalid decision");
  final.decision.infoCutoff=final.decision.decidedAt+1;
  expect(()=>historical(a,stableHash(a))).toThrow();
},30000);
it("limits maintenance retries and never treats a budget as authority",()=>{
  const slot=Date.parse("2026-12-27T07:05:00Z")/1000;
  const p={slot,job:"review" as const,build:"f".repeat(40),expires:slot+600};
  expect(eligible(p,slot+589)).toBe(true);
  expect(eligible(p,p.expires)).toBe(false);
  expect(eligible({...p,slot:slot-60},slot)).toBe(false);
  const start=Date.parse("2026-12-28T14:06:00Z")/1000;
  expect(activation({start,end:start+1500},null)).toMatchObject({authorized:false,capacityFits:false});
});
it("uses only matching frozen market context, with no tiny-group verdict",()=>{
  const row={symbol:"MES",frozen:"MES",method:"x",signal:"2026-12-01T10:00:00Z",info_cutoff:"2026-12-01T10:05:00Z",
    decided_at:"2026-12-01T10:15:00Z",regime:"range-low-vol",fees:1,position_status:"closed",net:-2,provenance:"prospective"} as RecordRow;
  expect(conditions([row,{...row,signal:row.decided_at},{...row,provenance:"replay"},{...row,frozen:"MNQ"}])[0])
    .toMatchObject({n:1,weak:false,interval:null,extraFees:-3});
  expect(journal({...row,stale:true}).label).toBe("Check the data");
  expect(journal({...row,action:"skip",shadow_qty:1,shadow_net_per_contract:2,shadow_status:"closed"}).label).toContain("missed");
});
