import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { getNeon } from "@/lib/neon/client";
import { nyDateKey } from "@/lib/time/ny";
import type { ExpOverview, ExpTradeRow } from "@/lib/experiment/view";
import { ENABLED, shiftDay, VERSION } from "@/lib/session-strength/model";
import { study } from "@/lib/session-strength/study";
import { readSessions } from "@/lib/session-strength/archive";

export const dynamic = "force-dynamic";

// One fixed, public read-only comparison per cache window. No arbitrary
// portfolio/date selectors and no owner-only data in the response.
const compare = unstable_cache(
  async (today: string) => {
    const db = getNeon();
    const overview = await db
      .from("experiment_overview")
      .select("experiment,risk,account")
      .eq("lineage", "learner")
      .limit(1);
    if (overview.error || !overview.data?.[0]) throw Error("Unavailable campaign");
    const settings = overview.data[0] as Pick<ExpOverview, "experiment" | "risk" | "account">;
    const { experiment, account } = settings;
    const asOf = account?.data_as_of ?? account?.last_ok_tick_at;
    if (!asOf || experiment.mode !== "live") throw Error("Incomplete campaign");
    const cutoff = nyDateKey(Date.parse(asOf) / 1000);
    const before = cutoff < today ? cutoff : today;
    const { data, count, error } = await db
      .from("experiment_trades")
      .select(
        "id,experiment_id,symbol,side,session_key,decided_at,info_cutoff,provenance,action,qty,ref_price,idea,position_status,cancel_reason,fill_ts,fill_price,exit_ts,exit_price,exit_reason,fees,net,mode",
        { count: "exact" },
      )
      .eq("experiment_id", experiment.id)
      .eq("action", "take")
      .lt("session_key", before)
      .order("decided_at")
      .order("id")
      .range(0, 999);
    if (error || !data || count !== data.length) throw Error("Incomplete history");
    const orders = data as ExpTradeRow[];
    if (!orders.length) return study(settings, [], { MES: [], MNQ: [] });
    const days = new Set(orders.map((row) => row.session_key));
    const first = orders[0].session_key,
      last = orders[orders.length - 1].session_key;
    if (first < shiftDay(last, -730) || last >= today) throw Error("Unverified date range");
    const load = (symbol: "MES" | "MNQ") =>
      orders.some((row) => row.symbol === symbol)
        ? readSessions(symbol, shiftDay(first, -50), last, days)
        : Promise.resolve([]);
    const [MES, MNQ] = await Promise.all([load("MES"), load("MNQ")]);
    return study(settings, orders, { MES, MNQ });
  },
  [VERSION, "learner"],
  { revalidate: 14400 },
);

export async function GET() {
  if (!ENABLED) return new NextResponse(null, { status: 404 });
  try {
    const report = await compare(nyDateKey(Date.now() / 1000));
    return NextResponse.json(report, { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } });
  } catch {
    return NextResponse.json({ error: "Comparison unavailable" }, { status: 503 });
  }
}
