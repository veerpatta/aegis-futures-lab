import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { nyDateKey } from "@/lib/time/ny";
import { baseline, ENABLED, rangesFor, shiftDay, VERSION } from "@/lib/session-strength/model";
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

export async function GET(req: NextRequest) {
  if (!ENABLED) return new NextResponse(null, { status: 404 });
  const symbol = req.nextUrl.searchParams.get("symbol");
  const day = req.nextUrl.searchParams.get("day") ?? "";
  const today = nyDateKey(Date.now() / 1000);
  if (
    (symbol !== "MES" && symbol !== "MNQ") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    shiftDay(day, 0) !== day ||
    day > today ||
    day < shiftDay(today, -730)
  )
    return NextResponse.json({ error: "Invalid market or day" }, { status: 400 });
  try {
    return NextResponse.json(await daily(symbol, day), {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch {
    return NextResponse.json({ error: "Daily range unavailable" }, { status: 503 });
  }
}
