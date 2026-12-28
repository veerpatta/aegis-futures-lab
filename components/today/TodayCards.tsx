"use client";

import { TodayStrength } from "@/components/strength/TodayStrength";
import { ENABLED, freshnessClock } from "@/lib/session-strength/model";

/* The cards of the Today screen (TodayClient.tsx), each answering one question
   a non-trader asks, in this order:

     StatusCard    Is the bot working?          (activity, timer, next check)
     BalanceCard   How is my virtual money?     (balance, today, since start)
     StoryCard     What happened, in words?     (from the saved record)
     LatestTrades  What did it do?              (last three decisions)
     LearningCard  Is it getting smarter?       (who is in charge, next check, AI scoreboard)
     MarketsCard   What is the market doing?    (two delayed quotes)

   Research numbers live on the other tabs and in folded sections. */

import Link from "next/link";
import { useExperiment } from "@/components/providers/ExperimentProvider";
import { usePaperStatus } from "@/components/providers/PaperStatusProvider";
import { requestRefresh } from "@/lib/hooks/useLiveRefresh";
import { activeRule } from "@/lib/paper-report/account";
import { PAPER_UI } from "@/lib/paper-report/flags";
import { stamp, exchange } from "@/lib/paper-report/slots";
import { useRisk } from "./useRisk";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import { useQuotes } from "@/components/providers/QuoteProvider";
import { useAi } from "@/components/ai/AiProvider";
import { TradeRow } from "@/components/trades/TradeRow";
import { useTrades } from "@/components/trades/useTrades";
import { EquityChart, Sparkline } from "@/components/widgets/TradingWidgets";
import BottomSheet, { SheetClose } from "@/components/ui/BottomSheet";
import { Term } from "@/components/ui/Glossary";
import type { useDay } from "./useDay";
type Split = ReturnType<typeof useDay>;
import { aiSummaryLine } from "@/lib/plain/ai";
import { EXP_BADGE_LONG, EXP_WHY, LEARNING_WORDS, expLimits, versionName } from "@/lib/plain/experiment";
import { MARKET_NAMES } from "@/lib/plain/idea";
import { learningState } from "@/lib/experiment/view";
import { marketPhase } from "@/lib/time/session";
import { tradingDayKey } from "@/lib/time/ny";
import { dateShortIn, stampIn } from "@/lib/time/zones";
import { money } from "@/lib/format";
import page from "@/components/ui/page.module.css";
import s from "./home.module.css";

/** A shared status and one action. A recent read need not be a fresh check. */
export function StatusCard({ now, onRules }: { now: number | null; onRules: () => void }) {
  const { data: o } = useExperiment();
  const { zone } = useZone();
  const status = usePaperStatus();
  const { proof, schedule, key, next } = status;
  const open = o?.open_positions.filter(p => p.status === "open").length;
  const pending = o?.open_positions.filter(p => p.status === "pending_fill").length;
  const latest = o?.recent_decisions[0];
  const learner = stamp(o?.account?.last_ok_tick_at);
  const last = proof?.finished ?? learner;
  const risk = key === "lock" || key === "limit";
  const trouble = ["fault", "incident", "missing", "partial"].includes(key);
  const tone = trouble || key === "failure" ? s.bad : status.moving || key === "quiet" ? s.good :
    ["closed", "hours", "upcoming", "expired", "paused"].includes(key) ? s.info : s.warn;
  return (
    <section className={`${page.card} ${s.status}`} aria-label="Today at a glance">
      <div role="status" aria-atomic="true" className={s.statusCopy}>
        <div className={s.statusTop}>
          <span className={`${s.dot} ${tone}`} aria-hidden />
          <h2>{status.title}</h2>
        </div>
        <p className={s.statusDetail}>{status.detail}</p>
      </div>
      <div className={s.times}>
        <span>{status.verified ? "Last verified check" : proof ? "Last matched check" : "Last learner update"} · <b>{last ? stampIn(last, zone) : "Unknown"}</b></span>
        {next && <span>Next approved check · <b>{stampIn(next, zone)}</b></span>}
        {!schedule && !["loading", "empty", "failure", "offline"].includes(key) && <span>Test window unconfirmed</span>}
      </div>
      {key !== "loading" && <p className={s.statusDetail}>{risk || trouble ? "Review the recorded reason before relying on these results." : key==="offline" ? "No action can be queued offline." : ["stale","unknown","expired","paused","job","failure"].includes(key) ? "No money is at stake. Learn shows the last completed checks." : "No action needed. Only approved checks can add new decisions."}</p>}
      <div className={s.actions}>
        {key === "failure" ? <button type="button" className={s.mainAction} onClick={requestRefresh}>Try again</button> :
          key === "offline" ? <span>Reconnect to refresh</span> :
          key === "loading" ? null :
          risk ? <button type="button" className={s.mainAction} onClick={onRules} aria-haspopup="dialog">Review limits →</button> :
          (open || pending) && !trouble ? <Link className={s.mainAction} href="/trades?view=open">{open ?? 0} Open trades{pending ? ` · ${pending} waiting` : ""} →</Link> :
          <Link className={s.mainAction} href={trouble || !latest ? "/brain" : `/trades/${latest.id}`}>
            {trouble ? "Review the check" : latest ? "View last decision" : "See how it works"} →
          </Link>}
        {o && <small>{o.today && now && o.account?.day_key === tradingDayKey(now) ? `${o.today.closed} closed today` : `${o.open_positions.length} open or waiting`}</small>}
      </div>
    </section>
  );
}

export function BalanceCard({ now, rules, setRules, split }: { split: Split; now: number | null; rules: boolean; setRules: (open: boolean) => void }) {
  const exp = useExperiment();
  const { mask, privacy } = usePrivacy();
  const { zone } = useZone();
  const o = exp.data, a = o?.account ?? null, t = o?.campaign_totals;
  const info = useRisk(o, exp.online && !exp.failed && !exp.fromSnapshot && !privacy);
  const x = info?.extremes;
  const cash = (n: number | undefined | null, sign = true) => n == null || !Number.isFinite(n) ? "Unknown" : mask(money(n, sign));
  const today = now && a?.day_key === tradingDayKey(now) ? o?.today : null;
  const tone = (v?: number | null) => v == null || v === 0 || privacy ? page.dim : v > 0 ? page.good : page.bad;
  const limits = o?.risk;
  const known = limits && [limits.capital, limits.riskPerTrade, limits.totalOpenRisk, limits.dailyLoss, limits.maxDrawdown].every(Number.isFinite);
  return (
    <section className={`${page.card} ${s.balance}`} aria-label="Virtual account" id="learner">
      <div className={s.balanceHead}>
        <span><Term k="virtualEquity">Virtual balance</Term>{o && ` · Run ${o.experiment.campaign}`}</span>
        <button type="button" className={page.linkButton} onClick={() => setRules(true)} aria-haspopup="dialog">Rules</button>
      </div>
      {!o || !a ? (
        <p className={page.loading}>{exp.loading ? "Reading the practice account…" : "Account figures are unavailable."}</p>
      ) : (
        <>
          <b className={`${s.balanceValue} num`}>{cash(a.equity, false)}</b>
          <p className={s.result}>
            <strong className={`num ${tone(t?.net)}`}>{cash(t?.net)}</strong> after costs
            {t && ` · ${t.closed} finished trades`}
          </p>
          {PAPER_UI && <>
            {x && !privacy && x.rest > 0 && <p className={s.fragile}>
              {t && t.net > 0 && x.withoutTop < 0 ? `The best ${x.size} trades made more than the whole gain.` :
                `The best ${x.size} trades contributed ${cash(x.top)}.`} The other {x.rest} came to {cash(x.withoutTop)}.
            </p>}
            <p className={s.rule}>{activeRule(o)}</p>
          </>}
          {a.unpriced_positions > 0 && <p className={page.warning}>{a.unpriced_positions} trade(s) lack a fresh price. The balance is an estimate.</p>}
          <dl className={s.ledger}>
            <div><dt>Today · {split && split.replay.closed && split.replay.closed===today?.closed ? "all replay" : split ? "finished trades" : "timing unconfirmed"}</dt><dd className={tone(today?.net)}>{today ? today.closed ? cash(today.net) : "None yet" : "Unknown"}</dd></div>
            {split && (split.groups.length>1 || !split.replay.closed) && split.groups.map(g=><div key={g.name}><dt>{g.name} · {g.ideas} {g.ideas===1?"idea":"ideas"}, {g.closed} closed</dt><dd>{g.closed ? cash(g.net) : "—"}</dd></div>)}
            <div><dt>All runs · {o.lifetime?.closed ?? "—"} finished</dt><dd className={tone(o.lifetime?.net)}>{cash(o.lifetime?.net)}</dd></div>
            <div><dt>Largest fall from a high</dt><dd>{privacy ? mask("") : cash(info?.decline, false)}</dd></div>
            <div><dt>Risk still open</dt><dd>{cash(a.open_risk, false)}</dd></div>
          </dl>
          {split && split.replay.ideas>0 && <p className={s.fragile}>Replay uses older prices processed later. Each close counts once. It earns no fresh evidence.</p>}
          <details className={s.more}>
            <summary>What these amounts mean</summary>
            <p>Pretend money only. This run started {dateShortIn(Date.parse(o.experiment.started_at) / 1000, zone)} with {cash(o.experiment.capital, false)}. Its balance includes {cash(a.unrealized)} on unfinished trades.</p>
            <p>Finished trades include simulated price slippage and {cash(t?.fees, false)} in fees this run. Today follows the New York trading day. All runs add up finished trades across resets.</p>
            <p>The largest fall measures the worst recorded drop from a previous high this run. Open risk is the amount at stake to the stops. A price jump can lose more.</p>
            {x && x.rest > 0 && !privacy ? <p>Without the best {x.size} ({cash(x.top)}), the result would be {cash(x.withoutTop)}. Without the worst {x.size} ({cash(x.bottom)}), it would be {cash(x.withoutBottom)}. Every trade still counts.</p> :
              !privacy && <p>There is no complete five-trade comparison available.</p>}
          </details>
          {!privacy && <EquityChart data={o} compact />}
        </>
      )}
      <BottomSheet open={rules} onClose={() => setRules(false)} title="Virtual account rules">
        <div className={s.sheet}>
          <div className={s.balanceHead}><h2 className={page.cardTitle}>Virtual account rules</h2><SheetClose onClose={() => setRules(false)} /></div>
          <p>{EXP_WHY}</p>
          {privacy ? <p>Money limits are hidden.</p> : known ? <ul>{expLimits(limits).map(l => <li key={l}>{l}</li>)}</ul> : <p>Waiting for this run’s recorded limits.</p>}
          <p className={page.note}>{EXP_BADGE_LONG}.</p>
        </div>
      </BottomSheet>
    </section>
  );
}

/** This is deterministic even for the signed-in owner. */
export function StoryCard({ now, split }: { split: Split; now: number | null }) {
  const { data: o } = useExperiment();
  if (now === null || !o?.account) return null;
  const current = o.account.day_key === tradingDayKey(now);
  return (
    <section className={page.card} aria-label="Today in plain words">
      <h2 className={page.cardTitle}>Today in plain words</h2>
      <p className={s.story}>
        {current && o.today && o.today.closed>0 && `${o.today.closed} ${o.today.closed===1?"trade":"trades"} finished today (${o.today.wins} won, ${o.today.closed-o.today.wins} did not gain). `}
        {current ? split ? `On ${o.account?.day_key} in New York, ${split.ideas} ideas reached the bot. ${split.prospective.ideas} timely, ${split.replay.ideas} replay, ${split.late.ideas} late and ${split.synthetic.ideas} test. ${split.skipped} skipped, ${split.cancelled} cancelled, ${split.open} open and ${split.pending} waiting for a fill.` : "The full day’s timing could not be confirmed. Recent trades alone cannot explain the day." :
          "There is no account update for this trading day. The balance is from the previous record."}
      </p>
    </section>
  );
}

/** What did the bot do? The last three decisions, taken or skipped. */
export function LatestTrades({trades}:{trades:ReturnType<typeof useTrades>}) {
  return (
    <section className={page.stack} aria-label="Latest trades">
      <div className={page.sectionHead}>
        <h2>Latest trades</h2>
        <Link href="/trades">All trades →</Link>
      </div>
      {trades.failed && !!trades.rows.length && <p className={page.warning}>Saved trades only. The refresh failed.</p>}
      {trades.failed && !trades.rows.length ? (
        <p className={page.warning}>Trades could not load. <button type="button" onClick={() => void trades.load(0)}>Try again</button></p>
      ) : trades.loading && !trades.rows.length ? (
        <p className={page.loading}>Loading trades…</p>
      ) : !trades.rows.length ? (
        <p className={page.empty}>No recorded decisions for this run.</p>
      ) : (
        <div className={page.list}>{trades.rows.map((r) => <TradeRow key={r.id} row={r} />)}</div>
      )}
    </section>
  );
}

/** Is it getting smarter? Who is in charge, the next learning check, the AI study. */
export function LearningCard() {
  const exp = useExperiment();
  const ai = useAi();
  const { zone } = useZone();
  const o = exp.data;
  const state = o?.latest_learning || o?.last_runs.review ? learningState(o) : null;
  return (
    <Link href="/brain" className={`${page.card} ${s.learn} pressSm`}>
      <div className={s.learnHead}>
        <h2 className={page.cardTitle}>Is it learning?</h2>
        <span className={page.chev} aria-hidden>›</span>
      </div>
      <p><span className={s.label}>In charge</span> {versionName(o?.model?.version_id)}{o?.model?.since ? ` · since ${dateShortIn(Date.parse(o.model.since) / 1000, zone)}` : ""}</p>
      <p><span className={s.label}>Now</span> {state ? LEARNING_WORDS[state.state] : "Review unconfirmed"}</p>
      <p>Last recorded lesson · {o?.latest_learning?.kind==="rejected" ? "A candidate failed its tests." : o?.last_runs.review?.status==="error" ? "Review failed. No improvement confirmed." : "See the saved review in Learn."}</p>
      <p className={s.aiLine}><span aria-hidden>✦</span> AI off for trading. Historical study only. {ai.primary ? aiSummaryLine(ai.primary) : "No study result confirmed."}</p>
    </Link>
  );
}

/** What is the market doing? Two delayed quotes, each opening its chart. */
export function MarketsCard({ now }: { now: number | null }) {
  const quotes = useQuotes();
  const phase = now === null || exchange(now) === "unknown" ? null : marketPhase(now);
  return (
    <section className={page.stack} aria-label="Markets">
      <div className={page.sectionHead}>
        <h2>Markets</h2>
        <Link href="/markets">Chart →</Link>
      </div>
      <div className={s.quotes}>
        {(["MES", "MNQ"] as const).map((symbol) => {
          const q = quotes[symbol];
          const pct = q && q.previousClose ? (q.change / q.previousClose) * 100 : null;
          return (
            <div key={symbol} className={`${page.card} ${s.quote}`}>
              <span className={s.quoteName}><Term k={symbol === "MES" ? "mes" : "mnq"}>{MARKET_NAMES[symbol]}</Term></span>
              <Link className={`${s.quotePrice} pressSm`} href={`/markets?symbol=${symbol}`}>
                <span className={s.readOut}>{MARKET_NAMES[symbol]} chart </span>
                <b className="num">{q ? q.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</b>
                <span className={pct === null ? page.dim : pct >= 0 ? page.good : page.bad}>
                  {pct === null ? "—" : `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`} <small className={page.note}>today</small>
                </span>
                <Sparkline points={(q?.bars ?? []).map((b) => ({ t: b.time, y: b.close }))} label={`${MARKET_NAMES[symbol]} delayed price history`} tone={pct === null ? "blue" : pct >= 0 ? "good" : "bad"} />
              </Link>
            </div>
          );
        })}
      </div>
      {ENABLED && now !== null && <TodayStrength now={freshnessClock(now)} />}
      <p className={page.note}>
        <span className={phase?.live ? s.openDot : s.closedDot} aria-hidden /> {phase ? phase.label === "Overnight session" ? "Outside entry hours" : `${phase.label} · ${phase.detail}` : "Market hours unconfirmed"} ·{" "}
        <Term k="delayed">delayed 10–15 minutes</Term>
      </p>
    </section>
  );
}
