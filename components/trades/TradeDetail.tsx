"use client";

/* Generated only from the recorded decision, execution and separate counterfactual. */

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
import { PROVENANCE, cancelWords, exitWords, savedReason, versionName, decisionExplanation, learningOutcomeWords, learningPracticeNet } from "@/lib/plain/experiment";
import { methodName } from "@/lib/plain/strategies";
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
import { journal } from "@/lib/paper-report/insights";
import { tradeStory } from "@/lib/plain/recap";
import TimeMachine from "./TimeMachine";
import { TM_SUMMARY, TM_TITLE } from "@/lib/plain/timemachine";

const px = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const DecisionReplay = dynamic(() => import("@/components/strength/DecisionReplay"), { loading: () => <p>Opening the replay…</p> });

export default function TradeDetail({ id }: { id: string }) {
  const { mask, privacy } = usePrivacy();
  const { zone } = useZone();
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
  const slipDollars = row.entry_slip == null || row.exit_slip == null ? null : (row.entry_slip + row.exit_slip) * pointValue(row.symbol) * (row.qty || 1);
  const idea = row.idea;
  const entry = journal(row);
  const prov = PROVENANCE[row.provenance];
  const shadowNet = learningPracticeNet(row);
  const rule = row.model_version_id?.endsWith(":v1-take-all") ? "The original rule accepts every eligible idea within the risk limits." :
    row.threshold != null && row.p_win != null ? `Saved chance of a win ${(row.p_win * 100).toFixed(1)}%. This version needed ${(row.threshold * 100).toFixed(1)}%.` :
    "The rule comparison was not recorded.";
  const alternative = !taken ? shadowNet === null ? `No comparison available. ${learningOutcomeWords(row)}` :
    `${shadowNet === 0 ? "No difference." : shadowNet > 0 ? "Yes, for this idea alone." : "No, the skip avoided a loss."} The hypothetical ${row.shadow_qty}-contract result was ${mask(money(shadowNet))} after costs. It never enters the balance.` :
    closed && row.net != null ? `${row.net < 0 ? "Yes, skipping would have avoided this loss." : row.net > 0 ? "No, skipping would have missed this gain." : "The result was even."} A skip earns zero. One outcome cannot prove a rule is better.` :
      row.position_status === "cancelled" ? "No difference. No order filled, so neither choice changed the balance." :
        "Comparison pending. There is no final result for this trade.";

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

      <section className={`${page.card} ${visual.questions}`} aria-label="In plain words">
        <h2>What it saw</h2>
        <p>{idea?.strategy ? methodName(idea.strategy) : "Method unknown"} · {row.side === "LONG" ? "A possible rise" : "A possible fall"}. Recorded price cutoff {when(row.info_cutoff)}.</p>
        <h2>What it did</h2>
        <p>{taken ? `It chose to enter. ${rule}` : `It skipped the idea because ${savedReason(row.reason)}.`}</p>
        <h2>What happened</h2>
        <p>{!taken ? "No position was opened. This idea changed no money." :
          !row.position_status ? "The order record is missing." : tradeStory(row, n => mask(money(n)))}</p>
        <h2>Would the alternative have helped?</h2>
        <p>{alternative}</p>
        <p><strong>Journal · {entry.label}</strong> {entry.why} {entry.timing}</p>
        <Link href="/brain#insights">Compare similar decisions →</Link>
      </section>

      <section className={`${page.card} ${visual.detailHero}`} aria-label="Result">
        <div className={styles.hero}>
          <div>
            <span className={styles.heroLabel}>
              {taken ? (closed ? (row.net == null ? "Result missing" : row.net > 0 ? "Closed gain" : row.net < 0 ? "Closed loss" : "Broke even") : outcomeLine(row)) : "Skipped idea"}
              {taken && row.fill_ts ? ` · Filled ${row.qty} contract${row.qty === 1 ? "" : "s"}` : ""}
            </span>
            <b className={`${styles.heroValue} num ${shownResult === null || (!closed && row.stale) ? page.dim : shownResult > 0 ? page.good : shownResult < 0 ? page.bad : page.dim}`}>
              {shownResult !== null ? `${!closed && row.stale ? "~" : ""}${mask(money(shownResult))}` : taken ? row.position_status === "cancelled" ? "Not filled" : "Waiting" : "Not taken"}
            </b>
            <span className={styles.heroSub}>{closed ? `${exitWords(row.exit_reason)} · final result after costs` : open ? row.stale ? "Last estimate · stale price · after costs" : "Open estimate · after costs" : taken ? outcomeLine(row) : savedReason(row.reason)}</span>
          </div>
        </div>
        {idea && row.fill_price !== null && (open || closed) && <div className={visual.detailPrice}><PriceLadder stop={idea.stop} entry={row.fill_price} target={idea.target} marker={closed ? row.exit_price : row.mark} markerLabel={closed ? "Exit price" : "Last delayed price"} /></div>}
        <p className={page.note}>
          {prov?.label}: {prov?.note}
        </p>
      </section>

      <section className={`${page.card} ${styles.card}`} aria-label="What happened">
        <h2 className={page.cardTitle}>Times and costs</h2>
        {taken ? (
          <><ol className={visual.journey}>
            <li><span className={visual.journeyIcon}><WidgetIcon name="learn" /></span><div className={visual.journeyText}><b>{row.execution_clock === "delayed_market" ? "Simulated decision" : "Decided"}</b><small>{when(row.decided_at)}</small>{row.observed_at && <><span>Idea received</span><small>{when(row.observed_at)}</small></>}</div></li>
            <li><span className={visual.journeyIcon}><WidgetIcon name={row.fill_ts ? "check" : "clock"} /></span><div className={visual.journeyText}><b>{row.fill_ts ? `Filled · ${px(row.fill_price)}` : row.position_status === "cancelled" ? "Not filled" : "Waiting for a price"}</b><small>{row.fill_ts ? when(row.fill_ts) : row.position_status === "cancelled" ? cancelWords(row.cancel_reason) : "No fill recorded yet"}</small></div></li>
            {row.fill_ts && <li><span className={visual.journeyIcon}><WidgetIcon name={closed ? "check" : "activity"} /></span><div className={visual.journeyText}><b>{closed ? `${exitWords(row.exit_reason)} · ${px(row.exit_price)}` : "Open now"}</b><small>{closed ? when(row.exit_ts) : "Open at the last update"}</small></div></li>}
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
                <dd>{slipDollars === null ? "Unknown" : mask(money(-slipDollars))} (already in the prices)</dd>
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
          <><p className={styles.reason}>{savedReason(row.reason)}.</p>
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
            {rule}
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
            {!privacy && Object.entries(row.features ?? {}).map(([k, v]) => (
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
            <dt>Version</dt>
            <dd>{versionName(row.model_version_id)}</dd>
          </dl>
        </ShowNumbers>
      </section>
      </Fold>

      <section className={`${page.card} ${styles.card}`} aria-label="What was learned">
        <h2 className={page.cardTitle}>What was learned</h2>
        <p className={styles.reason}>
          A disciplined trade can still lose. The learner checks eligible outcomes together, including skipped ideas. {learningOutcomeWords(row)}
        </p>
        {shadowNet !== null && (
          <p className={page.note}>Hypothetical result for {row.shadow_qty} contract{row.shadow_qty === 1 ? "" : "s"} · {mask(money(shadowNet))} after costs. That score is kept apart from the account.</p>
        )}
        {shadowNet !== null && row.shadow_ambiguous && <p className={page.warning}>One practice price bar touched both the stop and target, so the stop was assumed.</p>}
        <Link href="/brain" className={page.linkButton}>
          See what the learner has learned →
        </Link>
      </section>
    </div>
  );
}
