import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as daily } from "@/app/api/session-strength/route";
import { GET as comparison } from "@/app/api/session-strength/study/route";
import { GET as quote } from "@/app/api/market/route";
import { readSessions } from "@/lib/session-strength/archive";
import { shiftDay, VERSION, windowFor } from "@/lib/session-strength/model";

const mock = vi.hoisted(() => ({ from: vi.fn(), rawBars: vi.fn() }));
vi.mock("@/lib/neon/client", () => ({ getNeon: () => ({ from: mock.from }) }));
vi.mock("@/lib/data/yahoo", () => ({
  rawBars: mock.rawBars,
  fetchChart: async (_symbol: string, _step: string, _days: string, convert: (value: unknown) => unknown) =>
    convert({ meta: {} }),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const day = "2026-12-14";
const { start, end } = windowFor(day);
const url = (query: string) => new NextRequest("https://example.test/api/session-strength?" + query);
const historic = Array.from({ length: 50 }, (_, i) => shiftDay(day, -1 - i)).flatMap((d) => {
  const w = windowFor(d);
  return w.session
    ? Array.from({ length: 72 }, (_, j) => ({
        time: w.start + 300 * j,
        open: 6100,
        high: 6115,
        low: 6091,
        close: 6112,
      }))
    : [];
});
function fakeArchive(fail = false) {
  const hits: { symbol: string; source: string; spans: string }[] = [];
  mock.from.mockImplementation((name: string) => {
    expect(name).toBe("bars_5m");
    const args: Record<string, string> = {};
    const query = {
      select: () => query,
      eq: (k: string, v: string) => {
        args[k] = v;
        return query;
      },
      order: () => query,
      or: (spans: string) => {
        args.spans = spans;
        return query;
      },
      range: () => {
        hits.push({ symbol: args.symbol, source: args.source, spans: args.spans });
        const windows = [...args.spans.matchAll(/time\.gte\.(\d+),time\.lt\.(\d+)/g)];
        return {
          error: fail ? new Error() : null,
          data: historic.filter((b) => windows.some((m) => b.time >= Number(m[1]) && b.time < Number(m[2]))),
        };
      },
    };
    return query;
  });
  return hits;
}
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("compact session APIs", () => {
  it("refuses unsupported markets, calendar typos, future and unbounded history before any read", async () => {
    vi.setSystemTime(start * 1000);
    for (const pair of [
      "symbol=MGC&day=2026-12-14",
      "symbol=MNQ&day=2026-02-30",
      "symbol=MES&day=2026-12-15",
      "symbol=MES&day=2010-01-01",
    ])
      expect((await daily(url(pair))).status).toBe(400);
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("requests only completed Yahoo windows and returns no full price arrays", async () => {
    vi.setSystemTime(start * 1000);
    const hits = fakeArchive();
    const r = await daily(url("symbol=MES&day=" + day));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toEqual({
      day,
      symbol: "MES",
      source: "yahoo",
      mean: 24,
      count: expect.any(Number),
      version: VERSION,
    });
    expect(body.count).toBeGreaterThanOrEqual(25);
    expect(hits.length).toBeLessThanOrEqual(4);
    expect(hits.every((h) => h.symbol === "MES" && h.source === "yahoo" && !h.spans.includes(String(start)))).toBe(
      true,
    );
  });
  it("keeps failures separate from a zero range", async () => {
    vi.setSystemTime(start * 1000);
    fakeArchive(true);
    expect((await daily(url("symbol=MNQ&day=" + day))).status).toBe(503);
    await expect(readSessions("MES", day, day)).rejects.toThrow();
  });
  it("uses every closed minute before thinning the chart line", async () => {
    vi.setSystemTime(end * 1000);
    mock.rawBars.mockReturnValue(
      Array.from({ length: 361 }, (_, i) => ({
        time: start + i * 60,
        open: 6100,
        high: i === 360 ? 6600 : i === 177 ? 6140 : 6110,
        low: 6095,
        close: 6105,
      })),
    );
    const r = await quote(url("symbol=MES&view=quote"));
    const body = await r.json();
    expect(body.bars.length).toBeLessThanOrEqual(120);
    expect(body.session.reading).toEqual({ open: 6100, up: 40, down: 5, move: 5, through: end });
    expect((await (await quote(url("symbol=MNQ"))).json()).session).toBeUndefined();
  });
  it("fails closed on a truncated campaign and makes no price requests", async () => {
    vi.setSystemTime(start * 1000);
    const chain = {
      select: () => chain,
      eq: () => chain,
      lt: () => chain,
      order: () => chain,
      limit: () => ({
        data: [{ experiment: { id: "demo", mode: "live" }, account: { data_as_of: day + "T14:30:00Z" } }],
      }),
      range: () => ({ data: [], count: 1001 }),
    };
    mock.from.mockReturnValue(chain);
    expect((await comparison()).status).toBe(503);
    expect(mock.from.mock.calls.map((c) => c[0])).toEqual(["experiment_overview", "experiment_trades"]);
  });
});

describe("completed-session archive", () => {
  it("returns an identical five-minute close to Today and Chart, with bars only on Chart", async () => {
    vi.setSystemTime(start * 1000);
    fakeArchive();
    const last = "2026-12-11";
    const req = (view: string) => daily(url("symbol=MES&day=" + last + "&view=" + view));
    const home = await (await req("close")).json();
    const chart = await (await req("replay")).json();
    expect(home.closing).toMatchObject({ through: windowFor(last).end, move: 12 });
    expect(chart.closing).toEqual(home.closing);
    expect(home).not.toHaveProperty("bars");
    expect(chart.bars).toHaveLength(72);
  });
  it("refuses an unfinished day, a missing archive and an expiry session", async () => {
    vi.setSystemTime((start + 600) * 1000);
    fakeArchive();
    expect((await daily(url("symbol=MES&day=" + day + "&view=close"))).status).toBe(400);
    expect(mock.from).not.toHaveBeenCalled();
    vi.setSystemTime((end + 60) * 1000);
    expect((await daily(url("symbol=MES&day=" + day + "&view=replay"))).status).toBe(503);
    vi.setSystemTime((end + 7 * 86400) * 1000);
    expect((await daily(url("symbol=MES&day=2026-12-18&view=replay"))).status).toBe(400);
  });
});
