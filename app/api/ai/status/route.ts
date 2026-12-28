// Public policy, never a credential inventory, provider probe or database read.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return Response.json({ freeAi: "off", inference: "disabled", results: "historical-only" },
    { headers: { "Cache-Control": "no-store" } });
}
