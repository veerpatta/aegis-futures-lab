"use client";

/* One bot trade, told as a story (plan:
   docs/superpowers/plans/2026-11-07-free-ai-and-ui-revamp.md): the result
   first, then what happened in plain words (the AI's note for the signed-in
   owner, the app's own words otherwise), the AI's second opinion, the
   timeline and costs, and, folded, the rule and the values saved at decision
   time. No story is invented after a loss: a single result is not a pattern,
   and the page says so. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { getNeon } from "@/lib/neon/client";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import { Term } from "@/components/ui/Glossary";
import ShowNumbers from "@/components/ui/ShowNumbers";
import PriceLadder from "@/components/signals/PriceLadder";
import { WidgetIcon } from "@/components/widgets/TradingWidgets";
import type { ExpTradeRow } from "@/lib/experiment/view";
import { PROVENANCE, cancelWords, exitWords, skipWords, versionName, decisionExplanation, learningOutcomeWords, learningPracticeNet } from "@/lib/plain/experiment";
import { marketName } from "@/lib/plain/idea";
import { COMMISSION_RT, pointValue } from "@/lib/experiment/policy";
import { money } from "@/lib/format";
import { stampIn } from "@/lib/time/zones";
import page from "@/components/ui/page.module.css";
import styles from "@/components/experiment/experiment.module.css";
import visual from "./trades.module.css";
import { outcomeLine, sideWord } from "./TradeRow";
import dynamic from "next/dynamic";
import { ENABLED } from "@/lib/session-strength/model";
import Fold from "@/components/ui/Fold";
import { useAi } from "@/components/ai/AiProvider";
import { AiByline, AiOpinion } from "@/components/ai/AiViews";
import { tradeStory } from "@/lib/plain/recap";
import TimeMachine from "./TimeMachine";
import { TM_SUMMARY, TM_TITLE } from "@/lib/plain/timemachine";

const px = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const DecisionReplay = dynamic(() => import("@/components/strength/DecisionReplay"), { loading: () => <p>Opening the replay…</p> });

export default function TradeDetail({ id }: { id: string }) {
  const { mask } = usePrivacy();
  const { zone } = useZone();
  const ai = useAi();
  const [row, setRow] = useState<ExpTradeRow | null>(null);
  const [state, setState] = useState<"loading" | "missing" | "failed" | "ok">("loading");
  const [viewing, setViewing] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let live = true;
    setState("loading");
    setRow(null);
    (async () => {
      try {
        const n = Number(id);
        if (!Number.isInteger(n)) return setState("missing");
        const res = await getNeon().from("experiment_trades").select("*").eq("id", n).limit(1);
        if (res.error) throw new Error(res.error.message);
        if (!live) return;
        const r = (res.data?.[0] ?? null) as ExpTradeRow | null;
        setRow(r);
        setState(r ? "ok" : "missing");
      } catch {
        if (live) setState("failed");
      }
    })();
    return () => {
      live = false;
    };
  }, [id, retry]);

  const when = (iso: string | null) => (iso ? stampIn(Date.parse(iso) / 1000, zone) : "—");
  if (state !== "ok" || !row)
    return (
      <div className={page.page}>
        <header className={page.head}>
          <h1 className="pageTitle">Trade</h1>
          <Link href="/trades" className={page.linkButton}>
            ← All bot trades
          </Link>
        </header>
        <p className={state === "failed" ? page.warning : page.loading}>
          {state === "loading" ? "Loading…" : state === "missing" ? "No bot trade with this number." : "This trade could not load."}
        </p>
        {state === "failed" && <button type="button" className={page.linkButton} onClick={() => setRetry(n => n + 1)}>Try again</button>}
      </div>
    );

  if (ENABLED && viewing === id) return (
    <div className={page.page}>
      <header className={page.head}>
        <button type="button" className={page.linkButton} onClick={() => setViewing(null)}>← Back to trade</button>
        <h1 className="pageTitle">At decision</h1>
        <p className={page.paperLine}>{marketName(row.symbol)} · {when(row.decided_at)} · Virtual money</p>
      </header>
      <DecisionReplay row={row} key={id} />
    </div>
  );

  const taken = row.action === "take";
  const closed = row.position_status === "closed";
  const open = row.position_status === "open";
  const unrealized = open && row.mark !== null && row.fill_price !== null ? (row.mark - row.fill_price) * (row.side === "LONG" ? 1 : -1) * pointValue(row.symbol) * row.qty - COMMISSION_RT * row.qty : null;
  const shownResult = closed ? row.net : unrealized;
  const slipDollars = ((row.entry_slip ?? 0) + (row.exit_slip ?? 0)) * pointValue(row.symbol) * (row.qty || 1);
  const idea = row.idea;
  const prov = PROVENANCE[row.provenance];
  const shadowNet = learningPracticeNet(row);
  const note = ai.ownerStatus === "ready" ? ai.noteFor("trade", row.decision_key) : null;

  return (
    <div className={page.page}>
      <header className={page.head}>
        <Link href="/trades" className={page.linkButton}>
          ← All trades
        </Link>
        <h1 className="pageTitle">
          {marketName(row.symbol)} · {sideWord(row.side)}
        </h1>
        <p className={page.paperLine}>
          Campaign {row.campaign} · {when(row.decided_at)} · Virtual money · {row.mode === "synthetic" ? "Synthetic prices" : "Delayed prices"}
        </p>
        {ENABLED && <button type="button" className={page.linkButton} onClick={() => setViewing(id)}>At decision · replay with result hidden →</button>}
      </header>

      <section className={`${page.card} ${visual.detailHero}`} aria-label="Result">
        <div className={styles.hero}>
          <div>
            <span className={styles.heroLabel}>
              {taken ? (closed ? ((row.net ?? 0) >= 0 ? "Closed gain" : "Closed loss") : outcomeLine(row)) : "Skipped idea"}
              {taken ? ` · ${row.qty} contract${row.qty === 1 ? "" : "s"}` : ""}
            </span>
            <b className={`${styles.heroValue} num ${shownResult === null || (!closed && row.stale) ? page.dim : shownResult > 0 ? page.good : shownResult < 0 ? page.bad : page.dim}`}>
              {shownResult !== null ? `${!closed && row.stale ? "~" : ""}${mask(money(shownResult))}` : taken ? row.position_status === "cancelled" ? "Not filled" : "Waiting" : "Not taken"}
            </b>
            <span className={styles.heroSub}>{closed ? `${exitWords(row.exit_reason)} · final result after costs` : open ? row.stale ? "Last estimate · stale price · after costs" : "Open estimate · after costs" : outcomeLine(row)}</span>
          </div>
        </div>
        {idea && row.fill_price !== null && (open || closed) && <div className={visual.detailPrice}><PriceLadder stop={idea.stop} entry={row.fill_price} target={idea.target} marker={closed ? row.exit_price : row.mark} markerLabel={closed ? "Exit price" : "Last delayed price"} /></div>}
        <p className={page.note}>
          {prov?.label}: {prov?.note}
        </p>
      </section>

      <section className={page.card} aria-label="In plain words">
        <h2 className={page.cardTitle}>In plain words</h2>
        {note ? (
          <>
            <p className={styles.reason}>{note.text}</p>
            <AiByline model={note.model} />
          </>
        ) : (
          <p className={styles.reason}>{tradeStory(row, (n) => mask(money(n)))}</p>
        )}
      </section>

      {ai.ownerStatus === "ready" && (
        <section className={page.card} aria-label="AI second opinion">
          <h2 className={page.cardTitle}>AI second opinion</h2>
          <AiOpinion decisionKey={row.decision_key} botAction={row.action} />
        </section>
      )}

      <section className={`${page.card} ${styles.card}`} aria-label="What happened">
        <h2 className={page.cardTitle}>What happened</h2>
        {taken ? (
          <><ol className={visual.journey}>
            <li><span className={visual.journeyIcon}><WidgetIcon name="learn" /></span><div className={visual.journeyText}><b>{row.execution_clock === "delayed_market" ? "Simulated decision" : "Decided"}</b><small>{when(row.decided_at)}</small>{row.observed_at && <><span>Idea received</span><small>{when(row.observed_at)}</small></>}</div></li>
            <li><span className={visual.journeyIcon}><WidgetIcon name={row.fill_ts ? "check" : "clock"} /></span><div className={visual.journeyText}><b>{row.fill_ts ? `Filled · ${px(row.fill_price)}` : row.position_status === "cancelled" ? "Not filled" : "Waiting for a price"}</b><small>{row.fill_ts ? when(row.fill_ts) : row.position_status === "cancelled" ? cancelWords(row.cancel_reason) : "No fill recorded yet"}</small></div></li>
            {row.fill_ts && <li><span className={visual.journeyIcon}><WidgetIcon name={closed ? "check" : "activity"} /></span><div className={visual.journeyText}><b>{closed ? `${exitWords(row.exit_reason)} · ${px(row.exit_price)}` : "Open now"}</b><small>{closed ? when(row.exit_ts) : "The bot is managing the stop and target"}</small></div></li>}
          </ol><dl className={styles.facts}>
            {closed && (
              <>
                <dt>Price move</dt>
                <dd>{row.gross === null ? "—" : mask(money(row.gross))}</dd>
                <dt>
                  <Term k="costs">Commission</Term>
                </dt>
                <dd>{row.fees === null ? "—" : mask(money(-row.fees))}</dd>
                <dt>
                  <Term k="slippage">Slippage</Term>
                </dt>
                <dd>{mask(money(-slipDollars))} (already in the prices)</dd>
                <dt>Net</dt>
                <dd>{row.net === null ? "—" : mask(money(row.net))}</dd>
              </>
            )}
            {row.position_status === "open" && (
              <>
                <dt>Last mark</dt>
                <dd>
                  {px(row.mark)} at {when(row.mark_ts)}
                  {row.stale ? " · stale, no fresh price" : " · delayed"}
                </dd>
              </>
            )}
          </dl></>
        ) : (
          <><p className={styles.reason}>{skipWords(row.reason, row.idea?.decisionEvidence?.limits)}.</p>
          <ul>{decisionExplanation(row, n => mask(money(n, false))).map(line => <li key={line}>{line}</li>)}</ul>
          <dl className={styles.facts}><dt>Simulated decision</dt><dd>{when(row.decided_at)}</dd><dt>Idea received</dt><dd>{when(row.observed_at ?? row.seen_at)}</dd><dt>Recorded</dt><dd>{when(row.recorded_at ?? null)}</dd></dl></>
        )}
        {row.ambiguous && (
          <p className={page.warning}>
            One price bar touched both the stop and the target. One bar can&apos;t say which came first, so the stop was assumed.
          </p>
        )}
      </section>

      {idea && (
        <Fold id="time-machine" summary={TM_SUMMARY}>
          <section className={`${page.card} ${styles.card}`} aria-label={TM_TITLE}>
            <h2 className={page.cardTitle}>{TM_TITLE}</h2>
            <TimeMachine row={row} />
          </section>
        </Fold>
      )}

      <Fold summary={taken ? "Why it entered · the rule and the values saved at decision time" : "The idea it saw · the rule and the values saved at decision time"}>
      <section className={`${page.card} ${styles.card}`} aria-label="Why it entered">
        <h2 className={page.cardTitle}>{taken ? "Why it entered" : "The idea it saw"}</h2>
        <dl className={styles.facts}>
          <dt>Method</dt>
          <dd>{idea?.strategy ?? "—"}</dd>
          <dt>Idea prices</dt>
          <dd>
            entry {px(idea?.entry)} · stop {px(idea?.stop)} · target {idea?.target == null ? "none" : px(idea.target)}
          </dd>
          <dt>Price when decided</dt>
          <dd>{px(row.ref_price)}</dd>
          <dt>Rule</dt>
          <dd>
            {row.threshold === null
              ? "Take every eligible idea (frozen control)."
              : `Take when the model's odds ≥ ${(row.threshold * 100).toFixed(0)}%. It gave ${row.p_win === null ? "—" : `${(row.p_win * 100).toFixed(0)}%`}.`}
          </dd>
          {taken && (
            <>
              <dt>At risk</dt>
              <dd>{row.risk === null ? (row.est_risk === null ? "—" : mask(money(row.est_risk, false))) : mask(money(row.risk, false))} incl. costs</dd>
            </>
          )}
        </dl>
        <ShowNumbers label="Values saved at decision time">
          <dl className={styles.facts}>
            {Object.entries(row.features ?? {}).map(([k, v]) => (
              <span key={k} style={{ display: "contents" }}>
                <dt>{k}</dt>
                <dd>{v === null ? "—" : typeof v === "number" ? v.toFixed(3) : String(v)}</dd>
              </span>
            ))}
            <dt>Features</dt>
            <dd>{row.feature_version}</dd>
            <dt>Snapshot</dt>
            <dd>{row.snapshot_hash.slice(0, 16)}…</dd>
            <dt>Model</dt>
            <dd>{row.model_version_id}</dd>
            <dt>Decision key</dt>
            <dd>{row.decision_key}</dd>
          </dl>
        </ShowNumbers>
      </section>
      </Fold>

      <section className={`${page.card} ${styles.card}`} aria-label="What was learned">
        <h2 className={page.cardTitle}>What was learned</h2>
        <p className={styles.reason}>
          One result is not a pattern, and a loss is not automatically a mistake. The bot learns from many finished ideas at once,
          including the ones it skipped, so it cannot learn only from its winners. {learningOutcomeWords(row)}
        </p>
        {shadowNet !== null && (
          <p className={page.note}>For learning, every idea is also scored as one contract: {mask(money(shadowNet))} after costs. That score is kept apart from the account.</p>
        )}
        {shadowNet !== null && row.shadow_ambiguous && <p className={page.warning}>One practice price bar touched both the stop and target, so the stop was assumed.</p>}
        <Link href="/brain" className={page.linkButton}>
          See what the learner has learned →
        </Link>
      </section>
    </div>
  );
}
