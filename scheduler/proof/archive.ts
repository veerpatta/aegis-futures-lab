import { strict as assert } from "node:assert";
import type { Pool } from "pg";
import { indexDays } from "@/lib/timemachine";
import { readForwardBars } from "@/scripts/tm-study/forward-pass";

// Run only inside the disposable proof cluster before cloning its template.
export async function archiveParity(pool: Pool) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const start of ["2026-03-06T12:05Z","2026-10-30T12:05Z","2026-12-23T12:05Z"]) {
      const from = Date.parse(start)/1000, to = from + 6*86400;
      await db.query(`INSERT INTO bars_5m(symbol,source,time,open,high,low,close)
        SELECT 'MES',s,t,100.000000000123,101,99,CASE WHEN s='yahoo' THEN 100.25 ELSE 77 END
        FROM generate_series($1::bigint,$2::bigint,300) t, unnest(ARRAY['yahoo','databento']) s
        WHERE t<>$1::bigint+300`,[from,to]);
      const all = (await db.query(`SELECT time, open, high, low, close FROM public.bars_5m
        WHERE symbol='MES' AND source='yahoo' AND time >= $1 AND time < $2 ORDER BY time`,[from,to])).rows;
      const rows = all.map(r=>({time:+r.time,open:+r.open,high:+r.high,low:+r.low,close:+r.close}));
      const subset = await readForwardBars(db,"MES",from,to);
      assert(subset.length > 0 && subset.length < rows.length);
      assert.deepEqual(indexDays(subset),indexDays(rows));
      assert.deepEqual(await readForwardBars(db,"MNQ",from,to),[]);
      console.log(JSON.stringify({archiveParity:start,source:rows.length,transferred:subset.length,identical:true}));
    }
  } finally { await db.query("ROLLBACK"); db.release(); }
}
