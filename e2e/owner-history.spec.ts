import { test, expect } from "./fixtures";
import { now, iso } from "./paper-case";

test("owner history is explicit, handles revocation, never displays generated content and clears offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.clock.setFixedTime(now);
  const user = { id: "fixture-account", email: "fixture@example.invalid", name: "Fixture",
    isAnonymous: false, emailVerified: true, createdAt: iso(200), updatedAt: iso(100) };
  const session = { id: "fixture-session", userId: user.id, token: "fixture-only",
    createdAt: iso(30), updatedAt: iso(5), expiresAt: "2030-01-01T00:00:00Z" };
  await page.route("**/auth/get-session*", r => r.fulfill({ json: { user, session } }));
  let reads = 0, sent = 0, authorized = true;
  page.on("request", r => { if (r.url().includes("/api/ai/") && r.method() !== "GET") sent++; });
  await page.route("**/api/ai/owner", r => {
    reads++;
    if (!authorized) return r.fulfill({ status: 401, json: {} });
    return r.fulfill({ json: { inference: "off", configured: true, calls: [{ reason: "unwanted text" }],
      studies: [{ id: "test-study", model: "fixture/model", prompt: "prompt-v1", label: "Fixture study", stats: {
        started: Date.parse(iso(5000)), attempted: Date.parse(iso(120)), lastValid: Date.parse(iso(900)), cooldown: null,
        cause: "Timed out", eligible: 16, onTime: 7, invalid: 1, errors: 9, recoveryResults: 4, timed: 0, latency: null,
        paired: 4, ai: 1234.56, baseline: -432.12 } }, { id: "other", label: "Missing study", model: "fixture/other", prompt: "prompt-v1", stats: null }] } });
  });
  await page.goto("/brain#ai-research");
  const read = page.getByRole("button", { name: "Read stored checks" });
  await expect(read).toBeVisible();
  expect(reads).toBe(0);
  await read.press("Enter");
  const panel = page.getByRole("region", { name: "Stored AI checks" });
  await expect(panel).toContainText("7 of 16 eligible decisions");
  await expect(panel).toContainText("Average response time · Unknown");
  await expect(panel).toContainText("Registration unverified");
  await expect(panel).not.toContainText("unwanted text");
  await expect(panel).toContainText("1,234.56");
  await page.getByRole("button", { name: "Hide money figures" }).click();
  expect(await panel.ariaSnapshot()).not.toMatch(/1,234|432\.12|fixture@example/);
  await context.setOffline(true);
  await expect(panel).not.toContainText("7 of 16");
  await context.setOffline(false);
  authorized = false;
  await read.click();
  await expect(panel).toContainText("Only the owner");
  await expect(panel).not.toContainText("Fixture study");
  expect(reads).toBe(2);
  expect(sent).toBe(0);
});
