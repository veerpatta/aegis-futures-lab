import { NextResponse } from "next/server";
import { getNeon } from "@/lib/neon/client";
import { ENABLED } from "@/lib/session-strength/model";
import { LAB } from "@/lib/session-lab/readings";
import type { LabReport } from "@/lib/session-lab/report";

export const dynamic = "force-dynamic";

// This endpoint can never run the experiment. It serves the latest atomic
// publication and cannot accept a user-provided strategy or trading account.
export async function GET() {
  if (!ENABLED) return new NextResponse(null, { status: 404 });
  try {
    const { data, error } = await getNeon().from("session_lab").select("report").eq("version", LAB).limit(1);
    if (error) throw Error();
    const report = data?.[0]?.report as LabReport | undefined;
    if (!report) return NextResponse.json({ status: "waiting" }, { headers: { "Cache-Control": "no-store" } });
    if (report.version !== LAB || !report.trial || !Array.isArray(report.edges) || report.strips?.length !== 4)
      throw Error();
    const { version, updated, through, trial, edges, strips } = report;
    return NextResponse.json(
      { version, updated, through, trial, edges, strips },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Paper lab unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
