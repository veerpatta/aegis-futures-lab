import type { Pool } from "pg";
import { createCampaign } from "@/lib/experiment/jobs";
import { PgStore } from "@/lib/experiment/store-pg";
import { TM_FILTER_RULES, TM_FILTER_VERSION, TM_FWD_STUDY, tmFilterRulesHash } from "@/lib/tm-study/rules";
import { AS_OF } from "./synthetic";

export const SHA = "f".repeat(40);
export async function seed(pool: Pool) {
  // In the throwaway database only. Fix SQL now() to match the synthetic market.
  // The security-definer fence and receipt timestamps use real clock_timestamp().
  await pool.query(`CREATE SCHEMA fixture_time;
    CREATE FUNCTION fixture_time.now() RETURNS timestamptz LANGUAGE sql STABLE AS
    $$SELECT '2026-12-23T14:06:00Z'::timestamptz$$;
    GRANT USAGE ON SCHEMA fixture_time TO aegis_scheduler;
    ALTER TABLE signals ALTER COLUMN created_at SET DEFAULT fixture_time.now()`);
  await createCampaign(new PgStore(pool), { lineage: "learner", campaign: 3, mode: "live", startedAt: AS_OF / 1000 - 6 * 3600,
    executionClock: "delayed_market", reason: "Local synthetic fixture only" });
  await pool.query(`INSERT INTO tm_filter_studies (id,version,kind,rules,rules_hash,registered_at)
    VALUES($1,$2,'forward',$3,$4,'2026-12-20')`, [TM_FWD_STUDY, TM_FILTER_VERSION, TM_FILTER_RULES, tmFilterRulesHash()]);
  await pool.query(`INSERT INTO ai_shadow_studies(id,model,prompt_version,feature_version,config,registered_at)
     VALUES('fixture-only','none','none','none','{}','2026-12-19')`);
  await pool.query(`INSERT INTO experiment_source_batches(id,watermarks,published_at) VALUES('fixture','{}','2026-12-23T13:20Z')`);
  for (const [symbol, hour, price] of [["MES", "10", 6000], ["MNQ", "13", 21900]] as const) {
    const t = "2026-12-23T" + hour + ":00:00Z";
    const key = "B:rsi-reversion:" + symbol + ":" + (Date.parse(t) / 1000);
    await pool.query(`INSERT INTO experiment_source_ideas(opportunity_key,batch_id,signal_ts,signal_row)
      VALUES($1,'fixture',$2,$3)`, [key, t, {
      symbol, dedupe_key: key, signal_ts: t, created_at: t, entry_price: price, stop_price: price - 10,
      target_price: price + 10, tier: "B", direction: "long", status: "triggered", suppressed: true,
      stale_data: false, orphaned: false,
    }]);
  }
  await pool.query("UPDATE aegis_private.scheduler_control SET mode='cloudflare',build=$1,active_from=clock_timestamp()-interval '5 minutes',active_until=clock_timestamp()+interval '1 hour'", [SHA]);
}
