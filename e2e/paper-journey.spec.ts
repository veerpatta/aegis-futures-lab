import { test, expect, type Page } from "./fixtures";
import { now, iso, unix, engine, tick, batch, overview, learning, trade, paper_health } from "./paper-case";

const amounts = [-10, 82, -32, 23, -7, 4, -18.4];
const ledger = amounts.map((net, i) => {
  const symbol = i < 6 && i % 2 === 0 ? "MES" : "MNQ";
  return {
    ...trade, net, id: i + 1, symbol, frozen: symbol, paused: "false", provenance: !i ? "replay" : "prospective",
    decision_key: `fixture:${i}`, opportunity_key: `opportunity:${i}`,
    decided_at: iso(265 - i * 10), info_cutoff: iso(266 - i * 10), exit_ts: iso(210 - i * 10),
    shadow_net_per_contract: net, strategy: "zone-v5",
  };
});
const subject = learning.versions[1].id;
const reviewed = {
  ...learning, prereg: { gates: { minOos: 150, freshDecisions: 60, freshSessions: 20, minNewOutcomes: 10, reviewGapDays: 6 } },
  versions: [learning.versions[0], { ...learning.versions[1], status: "shadowing", status_reason: null }],
  evaluations: learning.evaluations.map(e => ({ ...e, verdict: "inconclusive", n_oos: 18, created_at: iso(15),
    metrics: { ...e.metrics, fresh: { decisions: 4, sessions: 1 }, newOutcomes: 5 } })),
  changes: learning.changes.slice(1),
};
const current = {
  ...overview, open_positions: [], latest_learning: null, today_reasons:{taken:7},
  account: { ...overview.account, equity: 10041.6, realized: 41.6, unrealized: 0, daily_pnl: 41.6, open_risk: 0, peak: 10072 },
  today: { closed: 7, net: 41.6, wins: 3 },
  campaign_totals: { closed: 7, net: 41.6, wins: 3, fees: 16.8 },
  lifetime: { ...overview.lifetime, campaigns: 2, closed: 8, net: 20.6 },
  recent_decisions: [{ ...overview.recent_decisions[0], id: 7, position_status: "closed", net: -18.4 }],
};

type State = "normal" | "pausedClock" | "expired" | "lock" | "stale" | "missing" | "partial" | "cold" | "error" |
  "none" | "watch" | "delivery" | "noApproval" | "newRule" | "duplicate" | "short" | "noScores";
const refresh = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event("aegis:refresh")); });
async function setup(page: Page, width = 360, initial: State = "normal") {
  const api = { state: initial, reads: [] as URL[], release: () => {} };
  const hold = new Promise<void>(resolve => { api.release = resolve; });
  await page.clock.setFixedTime(now);
  await page.setViewportSize({ width, height: width < 400 ? 800 : 940 });
  await page.addInitScript(() => localStorage.setItem("aegis.guideSeen.v1", "1"));
  await page.route("**/api/events", r => r.fulfill({ json: { events: [], verified: true } }));
  await page.route("**/api/market?*", r => r.fulfill({ json: { price: 6001, previousClose: 5990, change: 11, dataTimestamp: iso(0), bars: [] } }));
  await page.route("https://*.neon.tech/**/rest/v1/**", async r => {
    const url = new URL(r.request().url()), q = url.searchParams, table = url.pathname.split("/").at(-1);
    if (r.request().method() !== "GET") return r.fulfill({ status: 405 });
    api.reads.push(url);
    if (api.state === "cold" && table === "experiment_overview") await hold;
    const state = api.state;
    const reply = (json: unknown[], count = json.length) => r.fulfill({ json,
      headers: { "Access-Control-Expose-Headers": "Content-Range", "Content-Range": `0-${json.length - 1}/${count}` } });
    switch (table) {
      case "paper_health":
      case "experiment_overview": {
        if (state === "none") return reply([]);
        if (state === "error") return r.fulfill({ status: 403, json: {} });
        if (state === "partial") return reply([{ ...current, account: { equity: 0 } }]);
        const health = state === "pausedClock" ? {...paper_health,paused:true,window:null} : state === "expired" ? { ...paper_health, window: { start: unix(21), end: unix(11) } } :
          state === "watch" ? { ...paper_health, watchSlot: unix(21) } :
          state === "delivery" ? { ...paper_health, failedStage: "delivery" } :
          state === "noApproval" ? null : paper_health;
        if(table==="paper_health"){
          expect(q.get("select")).toBe("summary");
          return reply(health?[{summary:health}]:[]);
        }
        const account = { ...current.account, day_halted: false, stale_symbols: state === "stale" || state==="pausedClock" ? ["MES"] : [],
          locked_at: state === "lock" ? iso(3) : null };
        const model = state === "newRule" ? { ...current.model, kind: "logit", version_id: subject } : current.model;
        return reply([{ ...current, model, account, paper_health: process.env.NEXT_PUBLIC_AEGIS_HEALTH_VIEW==="on"?undefined:health }]);
      }
      case "experiment_learning": return reply([reviewed]);
      case "experiment_runs": return reply([tick]);
      case "experiment_source_batches": return reply(state === "missing" ? [] : [batch]);
      case "engine_runs": return reply([engine]);
      case "experiment_equity": return reply([{ drawdown: 32 }]);
      case "experiment_positions": {
        const ordered = [...amounts].sort((a, b) => a - b);
        return reply((q.get("order")?.includes("desc") ? ordered.reverse() : ordered).slice(0, 5).map(net => ({ net })), 7);
      }
      case "experiment_trades":
        if(q.has("session_key"))return reply(ledger,state==="short"?8:7);
        if (q.get("select")?.includes("shadow_qty")) {
          if (state === "duplicate") return reply([...ledger.slice(0, -1), ledger[0]]);
          return reply(ledger, state === "short" ? 8 : 7);
        }
        if (q.has("id")) return reply([trade]);
        return reply(ledger.slice(-Number(q.get("limit") ?? 3)).reverse());
      case "experiment_shadow_scores":
        if (state === "noScores") return r.fulfill({ status: 403, json: {} });
        return reply(ledger.slice(0, 6).map((d,i) => ({ decision_key: d.decision_key, would_take: !!(i % 2), model_version_id: subject })));
      default: return reply([]);
    }
  });
  return api;
}
const region = (p: Page, name: string) => p.getByRole("region", { name, exact: true });
const glance = (p: Page) => region(p, "Today at a glance");
const fit = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const shot = async (page: Page, name: string) => {
  if (process.env.AEGIS_PROOF_DIR) await page.screenshot({ path: `${process.env.AEGIS_PROOF_DIR}/fixture-${name}.png`, animations: "disabled" });
};

for (const width of [360, 390, 430, 768, 1440]) test(`${width}px · first glance, keyboard decision, results and hidden figures`, async ({ page }) => {
  const api = await setup(page, width);
  await page.goto("/");
  await expect(page.getByText(/Virtual money only/).first()).toBeVisible();
  const card = glance(page), balance = region(page, "Virtual account");
  await expect(card.getByRole("status")).toContainText("No new learner decision");
  await expect(card).toContainText("Last verified check");
  await expect(card).toContainText("Next approved check");
  await expect(balance).toContainText("The best 5 trades made more");
  await expect(balance).toContainText("$10,041.60");
  await expect(balance).toContainText("The original rule");
  await expect(balance).toContainText("$32.00");
  await expect(balance).toContainText("$20.60");
  expect(await balance.ariaSnapshot()).toContain("7 finished trades");
  await expect(balance).toContainText("Replay · 1 idea, 1 closed");
  await expect(region(page,"Today in plain words")).toContainText("6 timely, 1 replay");
  const day=api.reads.filter(u=>u.searchParams.has("session_key"));
  expect(day).toHaveLength(1);
  expect(day[0].searchParams.get("session_key")).toBe("eq.2026-10-07");
  expect(day[0].searchParams.get("select")).toBe("id,action,provenance,position_status,net");
  const history = api.reads.filter(u => u.pathname.endsWith("/experiment_trades")&&!u.searchParams.has("session_key"));
  expect(history.map(u => u.searchParams.get("limit"))).toEqual(["3"]);
  expect(history[0].searchParams.get("select")).not.toMatch(/features|shadow_|(^|,)idea(,|$)/);
  expect(api.reads.some(u => /shadow_scores|scheduler_|experiment_learning/.test(u.pathname))).toBe(false);
  await fit(page);
  await shot(page, `${width}-today`);
  const market = region(page, "Markets");
  const glossary = market.getByRole("button", { name: /Nasdaq micro/ });
  expect((await glossary.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await expect(market.locator("a button")).toHaveCount(0);
  await expect(market.getByRole("link", { name: /Nasdaq micro chart/ })).toHaveAttribute("href", "/markets?symbol=MNQ");
  const action = card.getByRole("link", { name: /View last decision/ });
  for (let i = 0; i < 25 && !(await action.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(action).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/trades\/7$/);
  const words = region(page, "In plain words");
  await expect(words).toContainText("Recorded price cutoff");
  await expect(words).not.toContainText("It chose 1 contract");
  await expect(region(page, "Result")).toContainText("The review checks eligibility separately.");
  for (const name of ["What it saw", "What it did", "What happened", "Would the alternative have helped?"])
    await expect(words.getByRole("heading", { name, exact: true })).toBeVisible();
  await fit(page);
  await shot(page, `${width}-decision`);
  await page.getByRole("navigation").getByRole("link", { name: /^Learn\b/ }).click();
  const markets = region(page, "Market comparison");
  await expect(markets).toContainText("Micro E-mini S&P 500");
  await expect(markets).toContainText("Micro E-mini Nasdaq-100");
  await expect(markets).toContainText("$49.00");
  await expect(markets).toContainText("$90.60");
  await expect(markets).toContainText("Replay · 1 decision,");
  await expect(region(page, "Weekly verdict")).toContainText("$41.60");
  await expect(region(page, "Rule comparison")).toContainText("4 of 60 timely results");
  await expect(region(page, "System checks")).toContainText("No new learner decision");
  const details=region(page,"Insights");
  await expect(details).toContainText("on 7 closes");
  for(const summary of await details.locator("summary").all()) await summary.press("Enter");
  await expect(details.getByText("Average win and loss")).toBeVisible();
  await fit(page);
  await details.scrollIntoViewIfNeeded();
  await shot(page,`${width}-insights`);
  await region(page,"Weekly verdict").getByText("Weekly evidence and repeated patterns").click();
  await expect(region(page,"Weekly verdict")).toContainText("6 timely, 1 replay");
  const candidate = region(page, "Candidates");
  await candidate.locator("summary", { hasText: "Ideas since registration" }).click();
  await expect(candidate).toContainText("Only 5 timely");
  await fit(page);
  await markets.scrollIntoViewIfNeeded();
  await shot(page, `${width}-learn`);
  await page.getByRole("button", { name: "Hide money figures" }).click();
  await expect(markets).toContainText("••••");
  for (const area of [markets, details, region(page, "Weekly verdict")]) expect(await area.ariaSnapshot()).not.toMatch(/\$\d|49\.00|90\.60/);
  await page.goto("/");
  await expect(balance).toContainText("••••");
  await balance.locator("summary").click();
  expect(await balance.ariaSnapshot()).not.toMatch(/\$\d|10,041|41\.60/);
  await expect(balance.locator("svg[role=img]")).toHaveCount(0);
  await balance.getByRole("button", { name: "Rules" }).press("Enter");
  await expect(page.getByText("Money limits are hidden.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Virtual account rules" })).toHaveCount(0);
  await expect(balance.getByRole("button", { name: "Rules" })).toBeFocused();
});

test("cold start, outage, limits, expired permission, invalid read, retry and version switch", async ({ page, context }) => {
  const api = await setup(page, 390, "cold");
  const card = glance(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(card.getByRole("status")).toContainText("Status unknown");
  await expect(page.getByRole("button", { name: /Bot alerts/ })).not.toHaveAccessibleName(/clear|working|healthy/i);
  api.state = "normal"; api.release();
  await expect(card).toContainText("No new learner decision");
  await context.setOffline(true);
  await expect(card).toContainText("Offline for now");
  await expect(page.getByText(/Saved copy/).first()).toBeVisible();
  await expect(card).not.toContainText("Next approved check");
  await shot(page, "offline");
  api.state = "expired";
  await context.setOffline(false);
  await expect(card).toContainText("Test window ended");
  await expect(card).not.toContainText("Next approved check");
  await shot(page, "expired");
  for (const [state, title] of [
    ["watch", "Waiting for independent confirmation"], ["delivery", "The alert could not be delivered"],
    ["pausedClock","Scheduled checks paused"], ["stale", "Prices are out of date"], ["lock", "Practice account locked"],
    ["noApproval", "Schedule unverified"], ["partial", "Update unavailable"], ["normal", "No new learner decision"], ["error", "Update unavailable"],
  ] as const) {
    // Wait for this read, even when two different failures share the same
    // user-facing wording. Otherwise a later fixture can satisfy an older request.
    api.state = state;
    const nextRead = page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/experiment_overview"));
    await refresh(page);
    const reply = await nextRead;
    expect(reply.status()).toBe(state === "error" ? 403 : 200);
    await reply.finished();
    await expect(card.getByRole("status")).toContainText(title);
    if (state === "lock") {
      await card.getByRole("button", { name: /Review limits/ }).click();
      const dialog = page.getByRole("dialog", { name: "Virtual account rules" });
      await expect(dialog).toContainText("$400");
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toHaveCount(0);
    }
  }
  api.state = "normal";
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card).toContainText("No new learner decision");
  api.state = "newRule"; await refresh(page);
  await expect(region(page, "Virtual account")).toContainText("A statistical filter is in charge");
  api.state = "none"; await refresh(page);
  await expect(card).toContainText("No practice run found");
  await expect(region(page, "Virtual account")).not.toContainText("$10,041");
  expect(await page.evaluate(() => localStorage.getItem("aegis.experiment.v1"))).toBeNull();
});

test("missing batch, short page, duplicate and missing scores do not turn into successes or losses", async ({ page }) => {
  const api = await setup(page, 360, "missing");
  await page.goto("/");
  await expect(glance(page)).toContainText("Check is late");
  await expect(glance(page)).not.toContainText("No new learner decision");
  for (const state of ["short", "duplicate", "noScores"] as const) {
    api.state = state;
    await page.goto("/brain");
    if (state === "noScores") {
      const c = region(page, "Candidates");
      await c.locator("summary", { hasText: "Ideas since registration" }).click();
      await expect(c).toContainText("No missing answer is counted as a skip");
      await expect(region(page, "Market comparison")).toContainText("$90.60");
    } else await expect(region(page, "Market comparison")).toContainText("could not be reconciled");
  }
});

test.describe("double scale", () => {
  test.use({ deviceScaleFactor: 2 });
  test("200% zoom equivalent reflows the phone and desktop account and market comparison", async ({ page }) => {
    await setup(page, 1440);
    // A desktop browser at double zoom halves CSS dimensions and doubles DPR.
    for (const physicalWidth of [1440, 720]) {
      await page.setViewportSize({ width: physicalWidth / 2, height: 480 });
      for (const path of ["/", "/brain"]) {
        await page.goto(path);
        await expect(path === "/" ? region(page, "Virtual account") : region(page, "Market comparison")).toContainText(path === "/" ? "$10,041.60" : "$90.60");
        expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);
        await fit(page);
      }
    }
  });
});

test("The full day must match even if the short list looks complete", async ({page})=>{
  await setup(page,390,"short");
  await page.goto("/");
  await expect(region(page,"Virtual account")).toContainText("timing unconfirmed");
  await expect(region(page,"Today in plain words")).toContainText("could not be confirmed");
});
