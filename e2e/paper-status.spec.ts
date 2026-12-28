import { test, expect, type Page } from "./fixtures";

async function cold(page: Page) {
  await page.addInitScript(() => localStorage.setItem("aegis.guideSeen.v1", "1"));
  await page.route("**/api/**", r => r.fulfill({ status: 503, json: {} }));
  await page.route("https://*.neon.tech/**/rest/v1/**", r => r.fulfill({ json: [] }));
}

test("a cold first paint cannot announce a healthy timer or guess account limits", async ({ page }) => {
  const html = await (await page.request.get("/")).text();
  expect(html.includes("Bot alerts — nothing to report")).toBe(false);
  await cold(page);
  await page.goto("/");
  const status = page.getByRole("region", { name: "Today at a glance" });
  await expect(status).toContainText(/No practice run|Status unknown/);
  await expect(status).not.toContainText("Next check");
  await page.getByRole("button", { name: "Rules", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toContainText("$100");
});

test("failed public reads never give a made-up next check", async ({ page }) => {
  await cold(page);
  await page.route("**/rest/v1/experiment_overview*", r => r.fulfill({ status: 502, json: {} }));
  await page.goto("/");
  const status = page.getByRole("region", { name: "Today at a glance" });
  await expect(status).toContainText("Update unavailable");
  await expect(status).not.toContainText("Next check");
  await expect(status.getByRole("button", { name: "Try again" })).toBeVisible();
});
