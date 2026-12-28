"use client";

import { useEffect, useState } from "react";
import type { ExpLearning } from "@/lib/experiment/view";
import { getNeon } from "@/lib/neon/client";
import { REPORTS } from "@/lib/paper-report/flags";
import { buildReport, type Score, type RecordRow, type Report } from "@/lib/paper-report/report";
import { useExperiment } from "@/components/providers/ExperimentProvider";

const LIMIT = 1000;
const columns = "experiment_id,decision_key,opportunity_key,session_key,decided_at,info_cutoff,symbol,action,reason,provenance," +
  "net,fees,position_status,exit_ts,shadow_status,shadow_ambiguous,shadow_qty,shadow_net_per_contract,exit_reason,ambiguous,gross,stale,method:features->>strategy,regime:features->>regime,signal:features->>signal_ts,paused:idea->>sourcePaused,frozen:features->>symbol";

// Learn only. Read a small projection when the ledger or candidate set
// changes. An incomplete page must never supply a total or a zero.
export function useReport(d: ExpLearning | null) {
  const exp = useExperiment(), o = exp.data;
  const [stored, save] = useState<{key: string; report: Report | null}>();
  const ids = d?.versions.filter(v => v.status === "shadowing").map(v => v.id).sort().join(",") ?? "";
  const key = [o?.experiment.id, o?.last_runs.tick?.finished_at, o?.campaign_totals?.closed, o?.campaign_totals?.net,
    o?.model?.version_id, ids].join("|");
  const enabled = REPORTS && !!o && exp.online && !exp.failed && !exp.fromSnapshot && d?.experiment_id === o.experiment.id;
  const loaded = stored?.key === key && !!stored.report?.scores;
  useEffect(() => {
    if (!enabled || loaded || !o) return;
    let alive = true;
    const db = getNeon();
    const read = async () => {
      const [r, s] = await Promise.all([
        db.from("experiment_trades").select(columns, { count: "exact" }).eq("experiment_id", o.experiment.id)
          .order("decided_at").limit(LIMIT),
        ids ? db.from("experiment_shadow_scores").select("decision_key,model_version_id,would_take", { count: "exact" })
          .in("model_version_id", ids.split(",")).limit(LIMIT) : null,
      ]);
      if (r.error || !r.data || !alive) throw new Error("Ledger unavailable");
      const scores = !s ? [] : !s.error && s.count === s.data?.length ? s.data as Score[] : null;
      const report = buildReport(o, r.data as unknown as RecordRow[], r.count, scores);
      if (alive) save({ key, report });
    };
    void read().catch(() => { if (alive) save({ key, report: null }); });
    return () => { alive = false; };
  }, [enabled, key, o, ids, loaded]);
  return enabled && stored?.key === key ? stored.report : undefined;
}
