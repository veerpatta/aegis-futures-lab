"use client";

import { useEffect, useState } from "react";
import { getNeon } from "@/lib/neon/client";
import { REPORTS } from "@/lib/paper-report/flags";
import { tails } from "@/lib/paper-report/account";
import type { ExpOverview } from "@/lib/experiment/view";

// No pagination through the ledger on Today. Read only the extremes on a
// changed balance. Reject mismatched counts across the two queries.
async function load(id: string, totals: ExpOverview["campaign_totals"]) {
  const db = getNeon();
  const tail = (ascending: boolean) => db.from("experiment_positions").select("net", { count: "exact" })
    .eq("experiment_id", id).eq("status", "closed").order("net", { ascending }).limit(5);
  const [high, low, drop] = await Promise.all([
    tail(false), tail(true),
    db.from("experiment_equity").select("drawdown").eq("experiment_id", id).order("drawdown", { ascending: false }).limit(1),
  ]);
  const decline = drop.data?.[0]?.drawdown;
  return {
    extremes: !high.error && !low.error && high.count === low.count ?
      tails(totals, (high.data ?? []).map(r => r.net), (low.data ?? []).map(r => r.net), high.count) : null,
    decline: !drop.error && Number.isFinite(decline) && decline >= 0 ? decline as number : null,
  };
}

export function useRisk(o: ExpOverview | null, live: boolean) {
  const [saved, save] = useState<{ key: string; data: Awaited<ReturnType<typeof load>> }>();
  const id = o?.experiment.id, totals = o?.campaign_totals;
  const key = [id, totals?.closed, totals?.net, o?.account?.equity, o?.account?.peak].join("|");
  useEffect(() => {
    if (!REPORTS || !live || !id || !totals || totals.closed === 0 ||
      (saved?.key === key && saved.data.extremes && saved.data.decline !== null)) return;
    let active = true;
    load(id, totals).then(data => { if (active) save({ key, data }); }).catch(() => {});
    return () => { active = false; };
  }, [id, key, totals, live, saved?.key]);
  return saved?.key === key ? saved.data : null;
}
