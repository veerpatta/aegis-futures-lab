// Owner only. Return stored aggregates, never generated content or private records.
import { verifyNeonResearchUser } from "@/lib/ai-auth/verify";
import { requireOwner } from "@/lib/ai-auth/owner";
import { aiDatabaseConfigured, aiPool } from "@/lib/ai-free/pool";
import { ownerHealth } from "@/lib/ai-judge/owner-health";
import { trialConfigured } from "@/lib/ai-free/nvidia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request): Promise<Response> {
  if (!aiDatabaseConfigured()) return json({ error: "The AI helper is not configured." }, 503);
  const identity = await verifyNeonResearchUser(request)
    .then((id) => requireOwner(id, async (userId) => (await aiPool().query("SELECT 1 FROM public.admin_control_authorized WHERE user_id=$1", [userId])).rows.length === 1))
    .catch(() => ({ ok: false as const, status: 503 as const, error: "Sign-in verification is temporarily unavailable." }));
  if (!identity.ok) return json({ error: identity.error }, identity.status);
  try {
    const studies = await ownerHealth(aiPool());
    return json({ configured: trialConfigured(), inference: "off", studies });
  } catch {
    console.error("[AI owner] unavailable");
    return json({ error: "The AI helper is temporarily unavailable." }, 503);
  }
}
