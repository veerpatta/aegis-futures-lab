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
  for (const day of days) {
    for (let t = 120; t <= 930; t += 30) {
      const tick = { job: "tick", invocationId: day + "-" + t, trigger: "test", store, lineage: "syn", nowSec: nyTimeToUnix(day, t) } as const;
      expect((await runJob(tick)).status).toBe("ok");
      if (t === 720) expect((await runJob(tick)).status).toBe("replayed");
      for (const d of store.decisions.values()) {
        if (!observer || seen.has(d.key)) continue;
        seen.add(d.key);
        await observer(Object.freeze({ action: d.action, cutoff: d.infoCutoff })).catch(() => undefined);
      }
    }
  }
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
