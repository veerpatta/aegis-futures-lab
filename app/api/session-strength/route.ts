import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { nyDateKey } from "@/lib/time/ny";
import {
  baseline,
  checkedBars,
  ENABLED,
  rangesFor,
  readMove,
  shiftDay,
  VERSION,
  windowFor,
} from "@/lib/session-strength/model";
import { readSessions } from "@/lib/session-strength/archive";

export const dynamic = "force-dynamic";

// No full history payloads on Today. Both screens share the same daily denominator.
const daily = unstable_cache(
  async (symbol: "MES" | "MNQ", day: string) => {
    const bars = await readSessions(symbol, shiftDay(day, -50), shiftDay(day, -1));
    if (!bars.length) throw new Error("Missing archive");
    return baseline(symbol, day, rangesFor(bars));
  },
  [VERSION, "yahoo"],
  { revalidate: 86400 },
);

// After hours the minute feed can have gaps. Use one complete Yahoo archive
// window for both the score and replay. Never splice partial feeds or cache a gap.
const closedBars = unstable_cache(
  async (symbol: "MES" | "MNQ", day: string) => {
    const w = windowFor(day);
    const raw = await readSessions(symbol, day, day);
    const checked = checkedBars(raw, w.start, w.end, 300);
    if (checked.issue) throw Error("Incomplete close");
    return checked.bars;
  },
  [VERSION, "closed-yahoo-5m"],
  { revalidate: 86400 },
);

export async function GET(req: NextRequest) {
  if (!ENABLED) return new NextResponse(null, { status: 404 });
  const symbol = req.nextUrl.searchParams.get("symbol");
  const day = req.nextUrl.searchParams.get("day") ?? "";
  const now = Math.floor(Date.now() / 1000);
  const today = nyDateKey(now);
  const view = req.nextUrl.searchParams.get("view");
  if (
    (symbol !== "MES" && symbol !== "MNQ") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    shiftDay(day, 0) !== day ||
    day > today ||
    day < shiftDay(today, -730)
  )
    return NextResponse.json({ error: "Invalid market or day" }, { status: 400 });
  if (view !== null) {
    const w = windowFor(day);
    if ((view !== "close" && view !== "replay") || !w.session || w.expiry || now < w.end)
      return NextResponse.json({ error: "No closed session" }, { status: 400 });
  }
  try {
    const [range, bars] = await Promise.all([daily(symbol, day), view ? closedBars(symbol, day) : undefined]);
    const payload = bars
      ? { ...range, closing: readMove(bars, 300), bars: view === "replay" ? bars : undefined }
      : range;
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch {
    return NextResponse.json({ error: "Daily range unavailable" }, { status: 503 });
  }
}
