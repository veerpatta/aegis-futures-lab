import { expect, test } from "vitest";
import { daySplit, quality, journal, conditions } from "@/lib/paper-report/insights";
import type { RecordRow } from "@/lib/paper-report/report";

test("a partial or duplicate day cannot label a gain timely", () => {
  const rows = [1,2].map(id => ({ id, provenance:"replay", position_status:"closed", net:id, action:"take" }));
  const totals = { closed:2, net:3, wins:2 };
  expect(daySplit(rows, 2, totals)?.replay.net).toBe(3);
  expect(daySplit(rows, 3, totals)).toBeNull();
  expect(daySplit([rows[0], rows[0]], 2, totals)).toBeNull();
  expect(daySplit(rows, 2, {...totals, net:4})).toBeNull();
  expect(daySplit([{...rows[0], provenance:"?"},rows[1]], 2, totals)).toBeNull();
});
test("quality uses actual closes, including losses, and groups simultaneous exits",()=>{
  const rows = [-6, 4, 1].map((net,i)=>({net,session_key:"2026-12-01",exit_ts:new Date(1700000000000+1000*(i?1:0)).toISOString(),position_status:"closed",symbol:"MES",fees:2})) as RecordRow[];
  expect(quality(rows,10000)).toMatchObject({net:-1,profitFactor:5/6,streak:1,fall:6});
  expect(quality([],10000)).toBeNull();
  expect(conditions(rows)).toEqual([]);
  expect(journal({action:"take",position_status:"closed",net:-1,exit_reason:"stop",provenance:"prospective",reason:"taken"}).why).toContain("worse than planned");
  expect(journal({action:"skip",position_status:null,net:null,provenance:"prospective",reason:"model-skip",
    shadow_qty:1,shadow_status:"closed",shadow_net_per_contract:-5,shadow_ambiguous:true}).label).toBe("Execution uncertainty");
});
