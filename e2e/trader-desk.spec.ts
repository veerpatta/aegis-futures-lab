import { test, expect } from "./fixtures";

/* The virtual account on Today (plan 2026-11-07): the status card names what
   the bot is doing in each state, the balance card shows the money and its
   rules, money hides on request, and nothing is wider than the screen. Learn
   never shows a second account. */

import { now as testClock, iso, counts, paper_health, engine, tick, batch } from "./paper-case";

const DOING = {
  scanning: "No new learner decision",
  open: "Following virtual trades",
  waiting: "Risk limit reached",
  paused: "Practice run paused",
  locked: "Practice account locked",
  error: "A check needs attention",
} as const;

for (const width of [360, 390, 430, 1440]) for (const mode of ["scanning", "open", "waiting", "paused", "locked", "error"] as const) {
  test(`${width}px ${mode} virtual account is clear and usable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const now = testClock.toISOString();
    await page.clock.install({ time: new Date(now) });
    await page.route("**/api/events", (r) => r.fulfill({ json: { events: [], verified: true } }));
    await page.route("**/api/market?*", (r) => r.fulfill({ json: { price: 5000, dataTimestamp: now, bars: [] } }));
    await page.route("**/api/ai/**", (r) => r.fulfill({ json: { available: false, updatedAt: null, studies: [] } }));
    await page.route("https://*.neon.tech/**/rest/v1/**", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path.endsWith("/paper_health")) return r.fulfill({json:[{summary:paper_health}]});
      if (path.endsWith("/engine_runs")) return r.fulfill({ json: [engine] });
      if (path.endsWith("/experiment_runs")) return r.fulfill({ json: [tick] });
      if (path.endsWith("/experiment_source_batches")) return r.fulfill({ json: [batch] });
      if (path.endsWith("/experiment_overview")) return r.fulfill({ json: [{
        paper_health, last_success: { tick: iso(4) },
        lineage: "learner", experiment: { id: "learner-2", lineage: "learner", campaign: 2, mode: "live", execution_clock: "delayed_market", status: mode === "paused" || mode === "locked" ? mode : "active", capital: 10000, started_at: now },
        account: { equity: 10000, peak: 10000, realized: 0, unrealized: 0, unpriced_positions: 0, open_risk: 0, daily_pnl: 0, day_halted: mode === "waiting", locked_at: mode === "locked" ? now : null, stale_symbols: [], last_ok_tick_at: iso(5), day_key: "2026-10-07", data_as_of: iso(47), backlog_count: 0 },
        risk: { capital: 10000, riskPerTrade: 100, totalOpenRisk: 200, dailyLoss: 400, maxDrawdown: 2000 },
        open_positions: mode === "open" ? [{ id: "open-1", decision_id: 1, symbol: "MES", side: "LONG", qty: 1, status: "pending_fill", mark: null, fill_price: null, net: null }] : [],
        last_runs: { tick: { status: mode === "error" ? "error" : "ok", started_at: iso(5), finished_at: iso(4), counts } }, today_reasons: {}, today: { closed: 0, net: 0 }, campaign_totals: { closed: 0, net: 0, fees: 0 }, lifetime: { net: 0, closed: 0, campaigns: 2 }, equity_eod: [], recent_decisions: [],
      }] });
      return r.fulfill({ json: [] });
    });
    await page.goto("/");
    const status = page.getByRole("region", { name: "Today at a glance" });
    await expect(status.getByRole("heading", { name: DOING[mode] })).toBeVisible();
    if (mode === "error") await expect(status).toContainText("The learner did not finish");
    if (mode === "locked") await expect(status).toContainText("New trades are blocked");
    await expect(page.getByRole("button", { name: /Bot alerts/ })).toHaveAccessibleName(new RegExp(DOING[mode]));
    const account = page.getByRole("region", { name: "Virtual account" });
    await expect(account).toContainText("$10,000.00");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await account.getByRole("button", { name: "Rules", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("pretend account");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Hide money figures" }).click();
    await expect(account.getByText("$10,000.00", { exact: true })).toHaveCount(0);
    await page.goto("/brain");
    await expect(page.getByRole("region", { name: "Virtual account" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Practice money" })).toHaveCount(0);
    await page.goto("/more");
    await expect(page.getByRole("link", { name: /Guide/ }).last()).toBeVisible();
  });
}
