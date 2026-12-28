import { expect, it, vi } from "vitest";
import { ownerHealth, OWNER_HEALTH_SQL, registrations } from "@/lib/ai-judge/owner-health";
import { HealthBook, restUntil } from "@/lib/ai-free/health";
import { DEEPSEEK_V41_FLASH, chat, resetAvailability } from "@/lib/ai-free/nvidia";
const now = Date.parse("2026-03-02T14:00:00Z");
const row = { id: registrations[0].id, attempted: now, last_valid: null, invalids: 2, errors: 5, recoveries: 10,
  eligible: 16, on_time: 0, paired: 0, timed: 0, latency: null, filtered: null, unfiltered: null, fails: 3, fail_at: now,
  fail_code: "not-found", private: "sensitive text" };

it("discloses only per-registration, timely aggregate pairs and never invents latency or a missing vote", async () => {
  const query = vi.fn(async () => ({ rows: [row, { ...row, id: registrations[1].id, paired: 2,
    on_time: 3, filtered: "1.25", unfiltered: "-5", timed: 2, latency: "450.5", last_valid: now, fail_code: "sensitive text" }] }));
  const studies = await ownerHealth({ query });
  expect(studies[0].stats).toMatchObject({ cooldown: now + 72 * 3600000, eligible: 16, onTime: 0,
    ai: null, baseline: null, latency: null, invalid: 2, lastValid: null, recoveryResults: 10 });
  expect(studies[1].stats).toMatchObject({ paired: 2, ai: 1.25, baseline: -5, latency: 451, timed: 2, cause: "Unknown" });
  expect(studies[2].stats).toBeNull();
  expect(JSON.stringify(studies)).not.toContain("sensitive");
  expect(query).toHaveBeenCalledWith(OWNER_HEALTH_SQL, [JSON.stringify(registrations)]);
  expect(OWNER_HEALTH_SQL).not.toMatch(/\b(?:insert|update|delete|truncate|grant|alter|drop)\b/i);
  expect(OWNER_HEALTH_SQL).not.toMatch(/->>?'(?:reason|input|raw)'/i);
  expect(OWNER_HEALTH_SQL).toContain("c.created_at BETWEEN d.created_at");
  expect(OWNER_HEALTH_SQL).toContain("count(c.event_key) = 1");
});

it("rejects inconsistent counts instead of claiming extra coverage", async () => {
  await expect(ownerHealth({ query: async () => ({ rows: [{ ...row, paired: 1 }] }) })).rejects.toThrow("Unreconciled");
});

it("bounds repeated 404s and prevents both probation and another worker from bypassing a cooldown", async () => {
  resetAvailability();
  const record = { okAt: null, fails: 30, failAt: now, code: "not-found" };
  const until = restUntil(record)!;
  expect(until).toBe(now + 168 * 3600000);
  const book = await HealthBook.open({ load: async () => new Map([[DEEPSEEK_V41_FLASH, record]]), save: async () => null });
  expect(book.recoveryDue(DEEPSEEK_V41_FLASH, until - 1)).toBe(false);
  expect(book.recoveryDue(DEEPSEEK_V41_FLASH, until)).toBe(true);
  const mock = vi.fn(async () => new Response(null, { status: 404 }));
  await expect(chat({ system: "test", user: "test", models: [DEEPSEEK_V41_FLASH], healthCheck: true },
    { fetch: mock, health: book, env: { NVIDIA_API_KEY: "fixture", AEGIS_PRIVATE_EVALUATION: "true" }, now: () => until - 1 }))
    .rejects.toMatchObject({ code: "all-unavailable" });
  expect(mock).not.toHaveBeenCalled();
  const down = await HealthBook.open({ load: async () => { throw Error("offline"); }, save: async () => null });
  expect(down.recoveryDue(DEEPSEEK_V41_FLASH, until)).toBe(false);
});
