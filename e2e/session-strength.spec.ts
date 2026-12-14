import { test, expect, type Page } from "./fixtures";
import { practice } from "../lib/session-strength/practice";
import { summary } from "../lib/session-strength/model";

const fixture = practice("MES", "recovery");
const start = fixture.bars[0].time;
const now = start + 36 * 300 + 600;
const cutoff = start + 28 * 300;
const iso = (n: number) => new Date(n * 1000).toISOString();
const priceTape = fixture.bars.concat(fixture.bars.map((b) => ({ ...b, time: b.time + 36 * 300 })));
const trade = {
  id: 7,
  decision_key: "fixture:7",
  experiment_id: "fixture",
  campaign: 1,
  mode: "live",
  symbol: "MES",
  side: "SHORT",
  lineage: "learner",
  session_key: fixture.base.day,
  info_cutoff: iso(cutoff),
  decided_at: iso(cutoff),
  seen_at: iso(cutoff),
  provenance: "prospective",
  idea: { entry: 6109.5, stop: 6120, target: 6090, strategy: "demo", signalTs: cutoff - 300 },
  action: "take",
  reason: "taken",
  qty: 1,
  ref_price: 6109.5,
  position_status: "closed",
  fill_ts: iso(cutoff),
  fill_price: 6109.25,
  exit_ts: iso(cutoff + 600),
  exit_price: 6120.25,
  mark: 6120.25,
  net: -57.4,
  gross: -55,
  fees: 2.4,
  entry_slip: 0.25,
  exit_slip: 0.25,
  exit_reason: "stop",
  features: {},
  snapshot_hash: "sample",
  shadow_ambiguous: false,
  shadow_net_per_contract: -57.4,
  shadow_status: "closed",
  threshold: null,
  execution_clock: "delayed_market",
};

async function stub(page: Page, zone = "ET") {
  await page.addInitScript((tz) => {
    localStorage.setItem("aegis.guideSeen.v1", "1");
    localStorage.setItem("aegis.displayZone.v1", tz);
    localStorage.setItem("aegis.privacy.v1", "1");
  }, zone);
  await page.clock.setFixedTime(new Date(iso(now)));
  const archives: number[][] = [],
    histories: string[] = [],
    errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("https://*.neon.tech/**/rest/v1/**", (r) =>
    r.fulfill({ json: new URL(r.request().url()).pathname.endsWith("/experiment_trades") ? [trade] : [] }),
  );
  await page.route("**/api/events*", (r) => r.fulfill({ json: { events: [], verified: true } }));
  await page.route("**/api/history?*", (r) => {
    histories.push(r.request().url());
    return r.fulfill({ json: { bars: fixture.bars, interval: "5m", symbol: "MES", delayed: true } });
  });
  await page.route("**/api/archive?*", (r) => {
    const qs = new URL(r.request().url()).searchParams;
    const from = Number(qs.get("from")),
      to = Number(qs.get("to"));
    archives.push([from, to]);
    return r.fulfill({
      json: { symbol: "MES", interval: "5m", bars: priceTape.filter((b) => b.time >= from && b.time <= to) },
    });
  });
  await page.route("**/api/market?*", (r) => {
    const symbol = new URL(r.request().url()).searchParams.get("symbol") === "MNQ" ? "MNQ" : "MES";
    const data = practice(symbol, "recovery");
    const bars = data.bars.flatMap((b) => Array.from({ length: 5 }, (_, i) => ({ ...b, time: b.time + i * 60 })));
    bars.push({ ...bars.at(-1)!, time: start + 36 * 300 });
    return r.fulfill({
      json: {
        symbol,
        price: bars.at(-1)!.close,
        previousClose: bars[0].open,
        delayed: true,
        change: bars.at(-1)!.close - bars[0].open,
        dataTimestamp: iso(start + 36 * 300),
        bars,
        session: summary(bars, now),
      },
    });
  });
  await page.route("**/api/session-strength?*", (r) => {
    const symbol = new URL(r.request().url()).searchParams.get("symbol") === "MNQ" ? "MNQ" : "MES";
    return r.fulfill({ json: { ...practice(symbol, "recovery").base, source: "yahoo" } });
  });
  return { archives, histories, errors };
}
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

for (const width of [320, 390, 1280])
  test(`${width}px session comparison and two-ending replay`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { errors } = await stub(page, width === 390 ? "IST" : "ET");
    await page.goto("/markets");
    const board = page.getByRole("region", { name: "Session strength", exact: true });
    await expect(board).toContainText("Split");
    await expect(board).toContainText("+0.75×");
    await expect(board).toContainText("−0.50×");
    await expect(board).toContainText("10 min behind");
    await fits(page);

    await board.getByRole("button", { name: /Open MES/ }).click();
    await expect(board.getByRole("slider")).toHaveValue("36");
    await board.getByRole("button", { name: "First close" }).click();
    await expect(board).toContainText("No confirmed block");
    await board.getByRole("button", { name: /Full chart/ }).click();
    await board.getByRole("button", { name: /One setup/ }).click();
    await expect(board).toContainText("Simulated");
    await board.getByRole("button", { name: "Before" }).click();
    await expect(board).toContainText("No confirmed block");
    await board.getByRole("button", { name: "Breakout" }).click();
    await expect(board).toContainText("Fresh block");
    await expect(board).toContainText("6,104.75");
    await board.getByRole("button", { name: "First return" }).click();
    await expect(board).toContainText("Price returned");
    await expect(board).toContainText("6,122.50");
    await expect(board).toContainText(width === 390 ? "22:20 IST" : "11:50 ET");
    await expect(board.locator("canvas").first()).toBeVisible();
    await fits(page);
    await board.getByRole("button", { name: "Failure" }).click();
    await expect(board).toContainText("+0.40×");
    await board.getByRole("button", { name: "Next five minutes" }).click();
    await expect(board).toContainText("Block failed");
    await expect(board).toContainText("+0.18×");
    await board.getByRole("button", { name: "Recovery" }).click();
    await expect(board).toContainText("Price returned");
    await board.getByRole("button", { name: "Repeated levels", exact: true }).click();
    await expect(board).not.toContainText("6,122.50");
    await board.getByRole("button", { name: "Order block", exact: true }).click();
    await expect(board).not.toContainText("6,104.75");
    await board.getByRole("button", { name: /Open MNQ/ }).click();
    await expect(board.getByRole("slider")).toHaveValue("29");
    await board.getByRole("button", { name: "Why this score?" }).click();
    await expect(board).toContainText("33 full sessions");
    await fits(page);
    expect(errors).toEqual([]);
  });

test("Today shows a matched comparison without a history request", async ({ page }) => {
  const { histories, errors } = await stub(page);
  await page.goto("/");
  const link = page.locator('a[href="/markets#strength"]');
  await expect(link).toContainText("Split");
  expect(histories).toEqual([]);
  await link.click();
  await expect(page.locator("#strength")).toContainText("Split");
  expect(errors).toEqual([]);
});

test("an archive replay never requests a later candle until explicit reveal", async ({ page }) => {
  const { archives, errors } = await stub(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.clock.setFixedTime(new Date(iso(start + 73 * 300)));
  await page.goto("/trades/7");
  await page.getByRole("button", { name: /At decision/ }).click();
  await expect(page.getByRole("region", { name: "Result", exact: true })).toHaveCount(0);
  await expect(page.getByText("Reconstruction", { exact: true })).toBeVisible();
  await expect(page.getByRole("slider")).toHaveValue("28");
  expect(archives).toEqual([[start, cutoff - 300]]);
  await fits(page);
  await page.getByRole("button", { name: /Show rest/ }).click();
  await expect(page.getByRole("slider")).toHaveValue("72");
  expect(archives[1]).toEqual([cutoff, start + 71 * 300]);
  await page.getByRole("button", { name: /Hide later/ }).click();
  await expect(page.getByRole("slider")).toHaveValue("28");
  await page.getByRole("button", { name: /Back to trade/ }).click();
  await expect(page.getByRole("region", { name: "Result", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Learn loads only on demand, offers retry and respects privacy", async ({ page }) => {
  await stub(page);
  await page.setViewportSize({ width: 320, height: 760 });
  let calls = 0;
  await page.route("**/api/session-strength/study", (r) =>
    ++calls === 1
      ? r.fulfill({ status: 503 })
      : r.fulfill({
          json: {
            campaign: 3,
            status: "ready",
            total: 5,
            covered: 4,
            late: 1,
            skipped: 1,
            result: {
              control: 120,
              filtered: 200,
              change: 80,
              avoided: 1,
              missed: 0,
              originalDrop: 150,
              filteredDrop: 70,
              days: [{ day: fixture.base.day, difference: 80 }],
              random: 125,
              alternatives: 3,
            },
          },
        }),
  );
  await page.goto("/brain");
  const fold = page.locator("#session-test");
  await expect(fold).toBeVisible();
  expect(calls).toBe(0);
  await fold.locator("summary").click();
  await fold.getByRole("button", { name: "Try again" }).click();
  await expect(fold).toContainText("helped in this reconstruction");
  await fold.getByRole("button", { name: "Show the numbers" }).click();
  await expect(fold).toContainText("4 of 5");
  await expect(fold).toContainText("••••");
  await expect(fold).not.toContainText("$");
  await fits(page);
});

test("mismatched timestamps, feed outage and recovery never borrow the other score", async ({ page }) => {
  await stub(page);
  let mode: "old" | "down" | "restored" = "old";
  await page.route("**/api/market?symbol=MNQ*", (r) => {
    if (mode === "restored") return r.fallback();
    if (mode === "down") return r.fulfill({ status: 503 });
    const bars = fixture.bars
      .slice(0, 35)
      .flatMap((b) => Array.from({ length: 5 }, (_, i) => ({ ...b, time: b.time + 60 * i })));
    bars.push({ ...bars.at(-1)!, time: start + 35 * 300 });
    return r.fulfill({
      json: {
        symbol: "MNQ",
        bars,
        price: 6117,
        change: 17,
        previousClose: 6100,
        dataTimestamp: iso(start + 35 * 300),
        session: summary(bars, now),
      },
    });
  });
  await page.goto("/markets");
  const board = page.locator("#strength");
  await expect(board).toContainText("MNQ is behind");
  await expect(board).not.toContainText("Split");
  mode = "down";
  await page.evaluate(() => window.dispatchEvent(new Event("aegis:refresh")));
  await expect(board.getByRole("button", { name: /Open MNQ/ })).toContainText("Waiting for prices");
  await expect(board.getByRole("button", { name: /Open MES/ })).toContainText("+0.75×");
  mode = "restored";
  await page.evaluate(() => window.dispatchEvent(new Event("aegis:refresh")));
  await expect(board).toContainText("Split");
  await expect(board).not.toContainText("MNQ is behind");
});

test("a missing range retries without replacing either market with a simulation", async ({ page }) => {
  await stub(page);
  let blocked = true;
  await page.route("**/api/session-strength?symbol=MES*", (r) => (blocked ? r.fulfill({ status: 503 }) : r.fallback()));
  await page.goto("/markets");
  const board = page.locator("#strength");
  await expect(board.getByRole("button", { name: /Open MES/ })).toContainText("Range unavailable");
  await expect(board).not.toContainText("Split");
  blocked = false;
  await board.getByRole("button", { name: "Retry MES range" }).click();
  await expect(board).toContainText("Split");
  await board.getByRole("button", { name: /Open MES/ }).click();
  const slider = board.getByRole("slider");
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveValue("35");
  await expect(slider).toHaveAttribute("aria-valuetext", "12:25 ET");
  await expect(board).toContainText("Replaying earlier prices");
});

test("a pre-open decision shows the reason and never loads a later session", async ({ page }) => {
  const { archives } = await stub(page);
  await page.route("**/rest/v1/experiment_trades*", (r) =>
    r.fulfill({ json: [{ ...trade, decided_at: iso(start - 300), info_cutoff: iso(start - 300) }] }),
  );
  await page.goto("/trades/7");
  await page.getByRole("button", { name: /At decision/ }).click();
  await expect(page.getByText(/No reliable close/)).toBeVisible();
  expect(archives).toEqual([]);
});

test("after hours uses a single complete archive without mixing in a gappy minute tape", async ({ page }) => {
  const { histories, errors } = await stub(page);
  await page.clock.setFixedTime(new Date(iso(start + 73 * 300)));
  const views: string[] = [];
  await page.route("**/api/session-strength?*", (r) => {
    const params = new URL(r.request().url()).searchParams;
    const view = params.get("view")!;
    const symbol = params.get("symbol") === "MNQ" ? "MNQ" : "MES";
    const { bars, base } = practice(symbol, "recovery");
    const full = bars.concat(bars.map((b) => ({ ...b, time: b.time + 36 * 300 })));
    views.push(view);
    return r.fulfill({
      json: {
        ...base,
        source: "yahoo",
        bars: view === "replay" ? full : undefined,
        closing: {
          through: start + 72 * 300,
          open: bars[0].open,
          up: Math.max(...bars.map((b) => b.high)) - bars[0].open,
          down: bars[0].open - Math.min(...bars.map((b) => b.low)),
          move: bars.at(-1)!.close - bars[0].open,
        },
      },
    });
  });
  await page.goto("/");
  const link = page.locator('a[href="/markets#strength"]');
  await expect(link).toContainText("Last session · 5 min");
  expect(histories).toEqual([]);
  expect(views).toEqual(["close", "close"]);
  await link.click();
  const board = page.locator("#strength");
  await expect(board).toContainText("5 min archive");
  await expect(board).toContainText("Split");
  await board.getByRole("button", { name: /Open MES/ }).click();
  await expect(board.getByRole("slider")).toHaveValue("72");
  await expect(board).toContainText("+0.75×");
  expect(errors).toEqual([]);
});

test("paper lab separates sessions, the twin and the trade ledger on a private phone", async ({ page }) => {
  const { errors } = await stub(page, "IST");
  await page.setViewportSize({ width: 320, height: 820 });
  let calls = 0;
  const q = {
    symbol: "MES",
    period: "day",
    day: fixture.base.day,
    through: now - 600,
    last: 6110,
    move: 10,
    score: 0.42,
    base: 24,
    count: 34,
    vwap: 6107,
    flow: null,
    zone: { side: 1, near: 6109, far: 6105, visits: 0, failed: false, confirmed: cutoff },
  };
  const lab = {
    updated: now,
    through: cutoff,
    strips: ["overnight", "day"].flatMap((period) =>
      ["MES", "MNQ"].map((symbol) => ({
        symbol,
        day: q.day,
        period,
        reading: { ...q, symbol, period },
        status: period === "day" ? "delayed" : "closed",
        trace: [6100, 6103, 6101, 6110],
      })),
    ),
    edges: [
      {
        id: 7,
        at: cutoff,
        ref: 6110,
        side: "SHORT",
        campaign: 3,
        symbol: "MES",
        origin: "prospective",
        period: "day",
        net: 15,
        snapshot: q,
        originalSkip: true,
        moves: [1, -2, null, null],
        held: [true, true, null, null],
      },
    ],
    trial: {
      campaign: 3,
      starts: q.day,
      registered: now - 86400,
      accepted: 1,
      covered: 1,
      skipped: 1,
      pending: 0,
      avoided: 0,
      missed: 1,
      latest: [],
      status: "ready",
      comparison: {
        original: { net: 15, closed: 1, drawdown: 0, daily: [15] },
        twin: { net: 0, closed: 0, drawdown: 0, daily: [0] },
        change: -15,
        days: [q.day],
      },
    },
  };
  await page.route("**/api/session-strength/lab", (r) =>
    ++calls === 1 ? r.fulfill({ status: 503 }) : r.fulfill({ json: lab }),
  );
  await page.goto("/brain");
  const panel = page.locator("#paper-lab");
  await expect(panel).toBeVisible();
  expect(calls).toBe(0);
  await panel.locator("summary").first().click();
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect(panel).toContainText("Above VWAP");
  await expect(panel).toContainText("IST");
  await panel.getByRole("button", { name: "Overnight" }).click();
  await expect(panel).toContainText("Starts when Aegis");
  await panel.getByText(/Order flow ·/).click();
  await expect(panel).toContainText("Feed needed");
  await fits(page);
  await panel.getByRole("button", { name: "Twin bot" }).click();
  await panel.getByRole("button", { name: "Compare both accounts" }).click();
  await expect(panel).toContainText("1 win missed");
  await expect(panel).not.toContainText("$");
  await panel.getByRole("button", { name: "Edge report" }).click();
  await panel.getByRole("combobox", { name: "Market" }).selectOption("MNQ");
  await expect(panel).toContainText("No closed trades match");
  await panel.getByRole("combobox", { name: "Market" }).selectOption("MES");
  await panel.getByRole("combobox", { name: "Group" }).selectOption("Fresh block");
  await panel.getByRole("button", { name: "Review these trades" }).click();
  await panel.getByText("MES short").click();
  await expect(panel).toContainText("+1.00");
  await expect(panel).toContainText("Held");
  await panel.getByRole("button", { name: /Original daytime rule/ }).click();
  await expect(panel).toContainText("••••");
  await expect(panel).not.toContainText("$");
  await fits(page);
  expect(errors).toEqual([]);
});

test("paper lab direct link opens a safe waiting state before the first publication", async ({ page }) => {
  await stub(page);
  await page.route("**/api/session-strength/lab", (r) => r.fulfill({ json: { status: "waiting" } }));
  await page.goto("/brain#paper-lab");
  await expect(page.locator("#paper-lab")).toContainText("Waiting for the first market update");
  await fits(page);
});
