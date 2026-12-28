import { chat, resetAvailability } from "@/lib/ai-free/nvidia";
import { expect, it } from "vitest";
import { MemoryStore } from "@/lib/experiment/store-memory";
import { createCampaign, runJob } from "@/lib/experiment/jobs";
import { stableHash } from "@/lib/experiment/hash";
import { nyTimeToUnix } from "@/lib/time/ny";

// Run the same fixed, entirely in-memory clock on the base and on every revision.
export async function fixtureLedger(observer?: (decision: Readonly<{ action: string; cutoff: number }>) => Promise<unknown>) {
  const store = new MemoryStore();
  const days = ["02", "03", "04", "05", "06"].map(day => "2026-03-" + day);
  const exp = await createCampaign(store, { lineage: "syn", campaign: 1, mode: "synthetic",
    startedAt: nyTimeToUnix(days[0], 60), reason: "Fixed synthetic ledger test" });
  const seen = new Set<string>();
  const observations: Promise<unknown>[] = [];
  for (const day of days) {
    for (let t = 120; t <= 930; t += 30) {
      const tick = { job: "tick", invocationId: day + "-" + t, trigger: "test", store, lineage: "syn", nowSec: nyTimeToUnix(day, t) } as const;
      expect((await runJob(tick)).status).toBe("ok");
      if (t === 720) expect((await runJob(tick)).status).toBe("replayed");
      for (const d of store.decisions.values()) {
        if (!observer || seen.has(d.key)) continue;
        seen.add(d.key);
        observations.push(observer(Object.freeze({ action: d.action, cutoff: d.infoCutoff })).catch(() => undefined));
      }
    }
  }
  await Promise.all(observations);
  const decisions = Array.from(store.decisions.values()), positions = Array.from(store.positions.values());
  const fills = Array.from(store.fills.values()), account = store.accounts.get(exp.id);
  expect(decisions.length).toBeGreaterThan(0);
  expect(fills.length).toBeGreaterThan(0);
  expect(new Set(decisions.map(d => d.opportunityKey)).size).toBe(decisions.length);
  expect(positions.length).toBe(decisions.filter(d => d.action === "take").length);
  return { decisions: decisions.length, fills: fills.length, sha: stableHash({ decisions, positions, fills, account, outcomes: [...store.outcomes.values()] }) };
}

it("keeps the original synthetic account, decisions, outcomes and fills byte-for-byte", async () => {
  const result = await fixtureLedger();
  expect(result.sha).toBe("902727e978ebc72b037cb6532f7bb80e4894b3d1d6a667137caa513541abb4ff");
});

it.each(["wrong", "slow", "timeout", "malformed", "throttled", "outage"])("preserves the entire original ledger alongside %s optional AI", async mode => {
  resetAvailability();
  let attempts = 0;
  const result = await fixtureLedger(async d => {
    expect(Object.isFrozen(d)).toBe(true);
    const opposite = d.action === "take" ? "skip" : "take";
    return chat({ system: "fixture", user: String(d.cutoff), models: ["fixture/only"] }, {
      now: () => d.cutoff * 1000,
      health: { usable: () => true, record: () => {} },
      env: { AEGIS_PRIVATE_EVALUATION: "true", NVIDIA_API_KEY: "fixture" },
      fetch: async () => {
        attempts++;
        if (mode === "timeout") throw new DOMException("fixture", "TimeoutError");
        if (mode === "throttled") return new Response(null, { status: 429 });
        if (mode === "outage") throw new Error("offline");
        if (mode === "malformed") return new Response("{");
        if (mode === "slow") await new Promise(resolve => setTimeout(resolve, 20));
        const content = JSON.stringify({ decision: opposite, confidence: 100, reason: "fixture" });
        return Response.json({ choices: [{ message: { content } }] });
      },
    });
  });
  expect(attempts).toBeGreaterThan(0);
  expect(result.sha).toBe("902727e978ebc72b037cb6532f7bb80e4894b3d1d6a667137caa513541abb4ff");
  resetAvailability();
}, 30_000);
