import type { Metadata } from "next";
import { ENABLED as SHOW_SESSION } from "@/lib/session-strength/model";
import { GLOSSARY, GLOSSARY_KEYS } from "@/lib/glossary";
import { EXP_RISK, EXP_RISK_V3 } from "@/lib/experiment/policy";
import { PREREG, PREREG_V3 } from "@/lib/experiment/prereg";
import { HIST_RULES } from "@/lib/history/rules";
import { dayWords } from "@/lib/plain/history";
import { etTimeLabel, etWindowLabel } from "@/lib/time/zones";
import styles from "./guide.module.css";

export const metadata: Metadata = {
  title: "How to use this app — Aegis Futures Lab",
  description:
    "A plain-English guide to Aegis: the five tabs, one virtual account on delayed prices, historical practice, trade ideas, and how a method earns trust.",
};

/* Session times print both clocks from the current US daylight-saving state
   (CLAUDE.md: never hardcode the gap), so the page re-renders daily. */
export const revalidate = 86400;

/* The trader's manual, in the app itself. Written for someone who knows
   trading but not software — or neither. Keep this page, docs/USER-MANUAL.md
   and docs/user-manual.pdf in sync (CLAUDE.md). The word list renders from
   lib/glossary.ts, the same text the tap-a-word sheets show. */

const usd = (v: number) => `$${v.toLocaleString("en-US")}`;
/* Campaign 3 rules (docs/research/2026-11-06-learner-v3-preregistration.md). */
const SINGLE_MAX = EXP_RISK_V3.singleContractMax ?? EXP_RISK_V3.riskPerTrade;
const FRESH_HOURS = (PREREG_V3.freshness?.delayedProspectiveLagSec ?? 0) / 3600;

export default function GuidePage() {
  return (
    <div className={styles.guide}>
      <h1 className="pageTitle">How to use this app</h1>
      <p className="pageSub">Five minutes. No tech knowledge needed.</p>

      <section className={styles.card} id="start">
        <h2>Start here</h2>
        <p>
          Aegis has a bot that watches two stock-index futures — the S&amp;P micro (MES) and the Nasdaq micro (MNQ) —
          and tests trading methods on them. It shows you what it finds in plain words, and it keeps an honest score.
        </p>
        <p>
          Aegis uses one <b>virtual {usd(EXP_RISK.capital)} account</b>. Its <b>experimental learner</b> simulates trades on delayed prices and keeps an honest record of fills, costs and skips. <b>No method has beaten chance yet.</b> Virtual trading is practice, not proof that anything makes money. Trade ideas are not advice.
        </p>
        <div className={styles.warn}>
          <b>Nothing here touches real money.</b> There is no broker connection. Prices usually arrive 10–15 minutes late and can be much older. Use these figures for practice only.
        </div>
        <p>
          The original rule takes every idea that fits the limits. A higher practice balance cannot tell you whether a better rule has been learned. Check the rule actually in charge on Learn.
        </p>
      </section>

      <section className={styles.card}>
        <h2>The five tabs</h2>
        <dl className={styles.dl}>
          <dt>Today</dt>
          <dd>
            Is the bot working, how is the virtual money, what happened today in plain words, the last three trades,
            whether it is learning, the two markets and the next big news. On a computer it shows two columns.
          </dd>
          <dt>Trades</dt>
          <dd>
            Every decision in this run, taken or skipped. Open one for what it saw, what it did, what happened and whether the alternative might have helped. The costs and the rule saved at the time are underneath.
          </dd>
          <dt>Learn</dt>
          <dd>
            See the checks, the original rule, each candidate and the optional AI study. Read the weekly verdict. Compare the two markets. Open the sections below for the job log, earlier versions, owner controls, Paper lab and method research.
          </dd>
          <dt>Chart</dt>
          <dd>
            Prices, the price areas the bot watches, the learner&apos;s virtual trades as arrows, why there is no idea
            right now, and the next big news it steps aside for.
          </dd>
          <dt>More</dt>
          <dd>
            Records (Method ideas, Results calendar, My journal), Help (this Guide), Settings (ET or IST, hide money)
            and the Research room.
          </dd>
        </dl>
        <p className={styles.note}>
          Any word with a dotted underline can be tapped for a short meaning. Close a sheet with its ✕ or Escape. A
          section marked ▸ is folded; tap it to open. Folded sections load only when opened, so the main screens stay short.
        </p>
      </section>

      <section className={styles.card}>
        <h2>Read the widgets</h2>
        <ul>
          <li><b>Status card.</b> Look for the last matched check. It links both price feeds to the learner. A start request alone cannot show that it finished. Use the main button to see open trades, open the last decision, check limits when locked or retry a failed read.</li>
          <li><b>Virtual balance.</b> The large amount includes the latest estimate on open trades. The result below counts finished trades after simulated costs. Today follows the New York trading day. All runs include earlier losses.</li>
          <li><b>Risk.</b> The largest fall is measured from a previous high in this run. Open risk shows the amount at stake down to the stops. A gap can lose more. Rules shows the limits saved for this run.</li>
          <li><b>Large winners.</b> Open the amounts explanation to see the result without the five best trades and without the five worst. Both are checks on how dependent the total is on a few trades. Nothing is removed.</li>
          <li><b>Privacy.</b> The eye button hides money amounts and the balance chart. Prices, trading times and counts stay visible.</li>
          <li><b>Trade rows.</b> A waiting or cancelled order has no booked gain. A skipped trade can have a hypothetical result for a different size. That result never changes the balance. A loss can follow the rules perfectly.</li>
          <li><b>Find a trade.</b> Use All, Taken, Skipped, Open, Closed or Past campaigns. At decision hides the result and uses the recorded price cutoff. Earlier arrival times and later revisions may be unverified.</li>
          <li><b>Is it learning?</b> Check the rule in charge. A completed training job alone does not mean a better version took over.</li>
          <li><b>Market tiles.</b> Each price shows its change since yesterday&apos;s settle, marked &ldquo;today&rdquo;. Tap a market name for its meaning or the price for its chart.</li>
          <li><b>Market clock and price range.</b> Chart shows time left in the entry window. Its ring follows that window, including early closes. The price range marks the last close between the low and high of the loaded candles. The dates below say which period it covers. It is not a forecast.</li>
          <li><b>Find a tool.</b> In More, search for a tool by name or what it does. Clear the search to see all tools and the settings. These display settings stay on your device.</li>
          <li><b>Learning progress.</b> On Learn, the ring counts usable examples toward the 50 needed to start training. It is not a score of skill or profitability. A fair review and fresh confirmation need more evidence.</li>
          <li><b>More detail, when needed.</b> Folded sections hold the research detail: Under the hood on Trades and Learn, the rule and saved values on each trade, the engine&apos;s counts on Chart. Your phone&apos;s reduced-motion setting turns off the animations. Hide money also hides the account chart.</li>
        </ul>
      </section>

      <section className={styles.card}>
        <h2>How to read a trade idea</h2>
        <ol className={styles.steps}>
          <li>
            <b>Buy or Sell, and which market.</b> &ldquo;Sell · Nasdaq micro&rdquo; means the idea expected the Nasdaq
            micro to fall.
          </li>
          <li>
            <b>The badge.</b> A red &ldquo;Method hasn&apos;t beaten chance&rdquo; means the method behind it was tested
            on years of prices and did no better than random entries. Amber &ldquo;Not tested yet&rdquo; means nobody
            has checked.
          </li>
          <li>
            <b>The bar.</b> Stop on the left, target on the right, the white tick is the entry. The red part is the
            room to be wrong; the green part is how far it aimed. A ring shows where it ended.
          </li>
          <li>
            <b>The sentence.</b> &ldquo;Exits at X if wrong (−$Y per contract) or Z if right (+$W)&rdquo; turns the
            prices into dollars for one contract. MES moves $5 a point, MNQ $2 a point.
          </li>
          <li>
            <b>The ending.</b> Reached its target, Stopped out, Closed before stop or target, Open now — or &ldquo;Not
            resolved yet&rdquo; when the bot has not recorded how an old idea finished. Results are after costs.
          </li>
          <li>
            <b>Details.</b> Tap a card for why the bot took it and, under &ldquo;How this kind of idea has
            done&rdquo;, the numbers with their sample sizes.
          </li>
        </ol>
      </section>

      {SHOW_SESSION && <section className={styles.card} id="session-strength">
        <h2>Session strength and replay</h2>
        <p>On <b>Today</b>, tap the comparison under the two markets. On <b>Chart</b>, MES is the S&P 500 micro and MNQ is the Nasdaq micro. Both use delayed prices. A higher score only describes a bigger move relative to that market’s own range.</p>
        <p>The usual window runs from {etWindowLabel("09:30", "15:30")} and ends sooner on short days. Aegis waits for five minutes, then checks closed minutes. It compares the markets only at matching times. A gap, a contract change or a delay over 20 minutes can hide the reading. After hours, the last session uses a complete set of archived five-minute candles. Missing candles keep the score hidden.</p>
        <p><b>Read the score.</b> A move of +0.75× means price is up three quarters of a usual range from the open. The usual range is the average high minus low across at least 25 complete sessions in the prior 50 calendar days. To count, one side must travel more than twice as far from the open as the other, and the close must stay on that side. Mixed means zero. A dash means no reading.</p>
        <p><b>Replay a market.</b> Tap MES or MNQ for five-minute closes. Slide back or step one candle at a time. Tap <b>Why this score?</b> for the calculation. Try <b>One setup, two endings</b> and jump to <b>First return</b>. Switch between Recovery and Failure, then step forward once. The two simulated paths show why a return alone cannot predict the next move.</p>
        <p><b>Read the lines.</b> Blue marks the last opposite candle before the first confirmed break. Z is its near edge. A close at or through the red line ends it, even if the candle also touched the band. Gold marks two similar highs or lows only after two more candles confirm the turn. The line disappears when crossed. These are price patterns. Nobody can see hidden orders here.</p>
        <p><b>At decision</b> on a trade or skip hides the result and stops at the last close used by the bot. <b>Show rest of session</b> reveals later prices. This is a reconstruction because the archive does not say when prices arrived.</p>
        <p>Open <b>Learn → Session strength</b> to see what would have happened if the bot skipped entries when both the score and the first active block disagreed with them. The comparison keeps other skips and the same account limits. It hides results if it cannot reproduce the original fills and costs. This is practice only. Nothing here changes the bot or touches real money.</p>
      </section>}

      {SHOW_SESSION && <section className={styles.card} id="paper-lab">
        <h2>Paper lab</h2>
        <p>Open <b>Learn → Paper lab</b> from Today or Chart. MES and MNQ use delayed five-minute prices. Results are for practice. Nothing in this lab places an order or changes the main bot.</p>
        <p><b>Sessions</b> compares the overnight entry window from {etWindowLabel("02:00", "09:30")} with US daytime from {etWindowLabel("09:30", "15:30")}. Each starts again with its own open, average range, volume and first block. The daytime window ends earlier on short days. The dashed line shows the latest VWAP estimate. Fresh means no return. Several candles inside count as one visit. Another visit requires leaving and coming back. Order flow needs a separate feed of classified trades and displayed quantities.</p>
        <p><b>Twin bot</b> starts on the first full learner day after registration. It tests skipping a paper entry only when the move, a fresh block and the price relative to VWAP all oppose that entry. It needs a reading saved before the learner recorded the delayed decision. A missed reading leaves the decision alone. Both accounts use the same limits, fills and fees. Results wait for the session to end and the original fills to match. The twin can never take over automatically.</p>
        <p><b>Edge report</b> looks back across closed paper trades, including replays. Choose a market and group. Each column counts how many trades moved in their original direction out of those with complete prices at 5, 15, 30 or 60 minutes. Open a trade to see points from the decision price. Positive points favor that trade. Prices can keep moving after an exit. Held means no five-minute close broke the block through that checkpoint.</p>
        <p><b>Original daytime rule</b> removes trades opposed by both session strength and the first active block. It keeps all other trades fixed. This historical estimate can still be available when the full account replay lacks prices.</p>
      </section>}

      <section className={styles.card} id="time-machine">
        <h2>The time machine</h2>
        <p>
          Open any bot trade and tap <b>Time machine</b> for the honest odds before that trade. It replays the rest of that
          trading day 10,000 times. Each replay is built from the bot&apos;s own delayed 5-minute prices at the same time of
          day on the 59 full trading days before the trade. It never uses that day&apos;s prices or later ones.
        </p>
        <ul>
          <li>
            <b>Target first, Stop first, Still open.</b> How the 10,000 replays ended. Still open means neither was reached by the close. The bot&apos;s own rules
            apply: the stop is checked first, a price bar that touches both counts as the stop, and everything is closed by{" "}
            {etTimeLabel("15:25")}.
          </li>
          <li>
            <b>The verdict.</b> &ldquo;Close to a coin flip&rdquo; or &ldquo;Close to break-even&rdquo; means the target
            came first about as often as it needed to just to break even. &ldquo;Leans toward&rdquo; and &ldquo;Strongly
            toward&rdquo; mean 5 and 15 points away from that. A farther target needs to win less often: 1 in 2 when it is
            as far as the stop, 1 in 3 when it is twice as far.
          </li>
          <li>
            <b>Costs.</b> The odds are before costs. One line puts back one contract&apos;s commission and slippage. With a
            tight stop, costs are a big share of the risk.
          </li>
          <li>
            <b>The past days.</b> The same stop and target, placed at the same time of day on each past day, on the real
            prices. It shows what that bracket did at that hour, whatever the idea said.
          </li>
        </ul>
        <p>
          It is a simulation, not a prediction. News, a Fed day or a halt can do things those days never did. It needs at
          least 20 full past days, replays only {etWindowLabel("02:00", "15:25")}, and does not run on short trading days.
          It never changes a trade.
        </p>
      </section>

      <section className={styles.card} id="tm-filter">
        <h2>The time machine filter test</h2>
        <p>
          Can the time machine make the bot trade better? One rule was written down and locked before any result: skip an
          idea when the time machine&apos;s average replay, after one contract&apos;s costs, is below zero. Find it in Learn
          (or More → Time machine filter test).
        </p>
        <ul>
          <li>
            <b>On past ideas.</b> The same ideas the historical study replayed from 2019 to 2026 are rebuilt and checked
            first. Then the rule is judged once: it must beat taking every idea, beat random skips of the same size, and
            make money after costs. Those years were used by earlier research, so this is a check, not fresh evidence.
          </li>
          <li>
            <b>On new decisions.</b> Every new learner decision gets the filter&apos;s call within a day. Looks come at 60
            and 150 finished ideas and are stored once. Each trade&apos;s time machine card says whether the filter would
            have taken or skipped it.
          </li>
          <li>
            <b>What a pass changes.</b> A pass on past ideas lets the filter shadow in the learner as a new candidate. The
            learner&apos;s own rules then decide whether it ever takes charge of trades. A fail or an unclear result changes
            nothing.
          </li>
        </ul>
      </section>

      <section className={styles.card} id="learner">
        <h2>The experimental learner</h2>
        <h3>Meet the bot on Learn</h3>
        <p>Learn opens with the last recorded checks. Compare the original rule with the candidates and the optional AI opinion. Only the rule in charge can decide what goes into this virtual account.</p>
        <p>The weekly verdict covers seven days in this run. It counts trades by their simulated exit time and shows what changed in the saved versions. A replay can fill in an earlier day. A week without finished trades has no result to compare.</p>
        <p>Compare the Micro E-mini S&amp;P 500 and the Micro E-mini Nasdaq-100 side by side. The worst fall here uses only finished trades in that market. The account also measures open trades. Neither a small sample nor one big winner proves an advantage.</p>
        <p>Under each candidate, compare the last review with the ideas since it was registered. Only timely ideas scored by that version with a usable result can count toward fresh evidence. Replays stay separate. Unseen tests use later sessions held out from training.</p>
        <p>My learning notebook counts usable examples at the last recorded check. A repeat check can reuse the same examples. Possible check times show when a job could be requested. A time alone cannot guarantee delivery. Open the job log for recorded finishes.</p>
        <p>The payoff test asks if each idea’s target, stop and costs help make a better choice at the same estimated chance of winning. It has run only on made-up examples. It has no market result and cannot change a trade.</p>
        <p>Today groups finished results by the New York trading day. Timely means the decision arrived within the allowed delay. Replay means older prices were processed later. Both count once toward the practice balance. Only timely decisions can earn fresh evidence. If the day’s records do not match, the timing stays unknown.</p>
        <p>The website can work while scheduled checks are paused. An old price alone cannot tell you why. Look at System checks in Learn for the last confirmed work. If the next check is unknown, there is no confirmed time to wait for. No action is needed to protect real money.</p>
        <p>Open a decision in Trades to see its journal. A stop can fill at a worse price than planned. A loss alone does not show a mistake. A skipped idea can show what a separate simulation did. That result never changes the balance.</p>
        <p>In Learn, open Insights to compare gains, losses, trading days and market conditions. Small groups stay inconclusive. Weekly evidence separates when decisions were made from when trades finished. Hide money figures to hide the comparisons.</p>
        <p>A second offline test made forecasts less extreme. It failed on made-up examples. Neither test can change the practice rule. AI study answers are historical. Trading works with AI off.</p>
        <h3 id="ai">Optional AI studies</h3>
        <p>The app works with AI off. Its summaries and trade stories come from saved facts. NVIDIA trial inference and AI-written notes are off in the deployed app, including for the owner. No paid model takes their place.</p>
        <p>Earlier studies compare answers with taking every eligible idea, matched random choices and doing nothing. A missing or late answer stays missing. A successful connection test is separate from a scored answer. A study cannot place orders or change the account.</p>
        <p>In Learn, open Owner sign-in and stored AI checks. Choose Read stored checks to see when each study last tried, when it last answered in time and why it may be resting. The comparison uses one practice contract on the same finished ideas. Missing replies stay out. A saved setup cannot prove the service is working. Unknown response time stays unknown.</p>
        <h3>How the practice account works</h3>
        <p>
          The learner is the bot&apos;s own <b>virtual {usd(EXP_RISK.capital)}</b> account. After each complete market update, it processes ideas and price bars in market-time order. The simulation stays 30 minutes behind received prices so source checks can finish before it passes an idea. This planned wait is separate from feed delay. It decides after the idea&apos;s bar closes and fills on the next available bar. It only uses prices available at that simulated moment. Skipped ideas are followed too, so it cannot learn only from its own winners.
        </p>
        <ol className={styles.steps}>
          <li>
            <b>Limits.</b> The usual limit is {usd(EXP_RISK.riskPerTrade)} on one trade. Campaign 3 allows a single contract up to {usd(SINGLE_MAX)}. The total limit is {usd(EXP_RISK.totalOpenRisk)}{" "}
            across open trades. A {usd(EXP_RISK.dailyLoss)} daily loss stops it until the next session. A{" "}
            {usd(EXP_RISK.maxDrawdown)} drop from its best stops the campaign for good. It never raises risk after a loss,
            and a new campaign keeps the earlier losses on record.
          </li>
          <li>
            <b>Honest fills.</b> An order fills on the next price after the decision, with costs on both sides. A bar that
            touches both stop and target counts as the stop. A gap through the stop fills at the worse price. If the
            next market period has no price, the order waits; the app never invents a price. It can fill fewer contracts
            if risk is higher at the opening price. Filled trades show the actual size. Waiting and cancelled orders
            are labelled separately.
          </li>
          <li>
            <b>Nightly.</b> Finished trades go into a numbered learning record. Nothing is learned from a single loss.
          </li>
          <li>
            <b>Weekly.</b> It may test up to {PREREG.search.maxPerWeek} new model versions from a fixed list, side by side
            with the current one on the same fresh ideas. A new version takes over only after {PREREG.gates.minOos} results
            it never trained on, {PREREG.gates.freshSessions} fresh trading days, {PREREG.gates.freshDecisions} fresh ideas
            and two passing reviews at least {PREREG.gates.reviewGapDays} days apart. Each review needs at least 10 new results. A candidate must beat the current rule, doing nothing and matched random choices after costs. Its estimates of win chances, risk of a large fall and result at double costs must also pass. The previous version is kept for rollback.
          </li>
          <li>
            <b>How long a test lasts.</b> At most {PREREG.lifecycle.maxShadowing} candidates are tested at a time, each for
            up to {PREREG.lifecycle.shadowWeeks} weeks, because fresh results come slowly — about one usable idea a day. A
            candidate is retired after {PREREG.lifecycle.maxInconclusive} inconclusive reviews in a row once it has{" "}
            {PREREG.gates.minOos} results it never trained on, or after {PREREG.lifecycle.shadowWeeks} weeks without a
            passing review. A new candidate takes the free place.
          </li>
          <li>
            <b>Why 50 is not enough.</b> Training can start at {PREREG.gates.minTrainRows} finished trades. A fair review
            splits the record into {PREREG.gates.folds + 1} blocks by date, and each of its {PREREG.gates.folds} test
            periods needs {PREREG.gates.minTrainRows} earlier trades to learn from — roughly{" "}
            {PREREG.gates.minTrainRows * (PREREG.gates.folds + 1)}. Periods that are too thin are shown and skipped, never
            counted. Ideas too risky for one contract under the campaign&apos;s limits are not counted at all.
          </li>
        </ol>
        <h3>Campaign 3 rules (6 November 2026)</h3>
        <p>A new campaign uses three changes, written down before it starts. Every evidence check, the list of versions to try and every other limit stay the same. Campaign 2 keeps its own rules until it is stopped.</p>
        <ol className={styles.steps}>
          <li><b>Every idea.</b> It decides on every filled idea from every method, including methods their loss guard has paused. Each decision shows that the method was paused. Before, a fully paused source left it with nothing to decide: from 16 to 30 October it saw no ideas at all.</li>
          <li><b>One micro contract.</b> When a single contract alone risks more than {usd(EXP_RISK.riskPerTrade)} but no more than {usd(SINGLE_MAX)}, it may take that one contract, still inside the {usd(EXP_RISK.totalOpenRisk)} open and {usd(EXP_RISK.dailyLoss)} daily limits. Most Nasdaq micro ideas have wide stops, so before this nearly all of them were skipped.</li>
          <li><b>Fresh evidence.</b> A decision processed within {FRESH_HOURS} hours of its market time counts as fresh, so a candidate can finally qualify. A later backlog stays replay. Before, every delayed decision was replay, so no candidate could ever take over.</li>
        </ol>
        <p>Today explains the latest check. Open Learn for recent jobs and each rule’s missing evidence. A review with too few results leaves the current rule in charge.</p>
        <p>The simulated decision time and actual receipt time are separate. Earlier runs stay under Trades → Past campaigns. Replays can help train and test candidates, but never supply fresh evidence for a change. Synthetic data never counts as market evidence. Offline, the app is read-only.</p>
      </section>

      <section className={styles.card} id="activity">
        <h2>Behind the trades</h2>
        <p>At the bottom of Trades, open <b>Under the hood · how today&apos;s ideas reached the bot</b> for the day&apos;s source checks, source fills, accepted ideas, filled trades, cancelled orders and learner skips. Source fills count distinct current ideas, including paused methods. The learner decides separately. Accepted does not mean filled. Filled and cancelled counts follow decisions from the selected day, even if an order finishes later. Open an unfilled order for its reason. Choose a date in ET or IST. These are calendar-day counts; source setup checks below them follow the New York trading session.</p>
        <p>Practice finished counts closed practice outcomes for those decisions. Ready for check counts results with the saved details needed for learning; the next learning check still applies its time cutoff and counts each idea once. Open Recorded decisions to follow each decision to its fill and learning status.</p>
        <p>Account timing separates prices received from prices already simulated. A healthy feed can be ahead of the simulation while source checks finish. Truly late corrections are still skipped. Earlier fills, skips and balances are never rewritten to make activity look better.</p>
        <p>Open a source method to see why its loss guard paused it and how its separate practice results are recovering. The guard pauses below a 0.80 profit-to-loss ratio over 20 usable closed results. It resumes after 15 in-pause results reach 1.10, or have wins with no losses, with at least three trading days between changes. A full progress bar alone does not pass the guard. Practice continues during a pause and never changes the learner&apos;s balance.</p>
        <p>Open Paused method practice to see the selected day&apos;s recorded source simulations. Stale prices and uncertain fills are labelled. These results can change when the source price history changes; revised-away ideas stay visible but are not counted as results. These source results never change the learner&apos;s balance or count as a new study. Under campaign 3 rules the learner makes its own decision on each paused method&apos;s idea; under earlier rules it never sees them. If the loss guard cannot be checked, the source check stops and no new batch is published until a later check succeeds.</p>
        <p>Open a skipped decision for its saved comparison: contract risk and remaining allowance, model odds and required odds, or the missing prerequisite. Older records may lack these values; the app says so. Decision time, receipt time, saved time and campaign context explain delayed processing. The check timeline separates normal waiting from missing prices, stale data and failed checks. A failed refresh shows a warning and keeps the last successful update for that day.</p>
      </section>

      <section className={styles.card} id="history">
        <h2>Historical practice</h2>
        <p>
          The bot also replays its own older market archive — the S&amp;P and Nasdaq micros from{" "}
          {dayWords(HIST_RULES.scope.from)} to {dayWords(HIST_RULES.scope.to)} — to prepare a better candidate. It is
          practice on old data, kept apart from everything else.
        </p>
        <ol className={styles.steps}>
          <li>
            <b>Only what it could know then.</b> At each old idea it decides with the prices it could have seen at that
            moment, using the historical study&apos;s original receipt-time rules, about 25 minutes late at the next 15-minute check. This study stays separate from the virtual account&apos;s delayed market clock. Gaps and contract-roll jumps in the old data are marked and the
            ideas near them left out — never patched.
          </li>
          <li>
            <b>Counted once.</b> Each idea counts once, however many copies the records hold. Ideas too risky for one
            contract under the {usd(EXP_RISK.riskPerTrade)} limit are not counted.
          </li>
          <li>
            <b>Rules first.</b> The dates, the {HIST_RULES.maxTrials} versions to try and every check were frozen before
            any old result was read. The oldest 60% of trading days trains, the next 20% checks, and the newest 20% is
            tested once. All {HIST_RULES.maxTrials} versions are kept, including the ones that fail.
          </li>
          <li>
            <b>Fair comparisons.</b> Each version is compared on the same ideas with the current model, a simple
            average-rate guess, not trading at all and random picks — with costs doubled as a stress test and with the
            same account limits.
          </li>
          <li>
            <b>Already seen.</b> Earlier research has looked at all of these dates, so the result is marked &ldquo;already
            seen&rdquo;: practice, not proof.
          </li>
          <li>
            <b>Then fresh ideas.</b> A candidate that is not rejected is frozen and watches new ideas beside the current
            model without changing a single decision. It must then pass every adoption check on fresh ideas —{" "}
            {PREREG.gates.freshSessions} fresh trading days, {PREREG.gates.freshDecisions} fresh ideas and two passing
            reviews — like any other candidate. Old data counts for none of these. Practice results still go into the
            learning record. Under campaign 1 and 2 rules fresh confirmation waits while the account uses delayed
            simulations; campaign 3 counts promptly processed decisions as fresh. The older candidate remains saved.
          </li>
        </ol>
        <p>
          Learn → Historical practice shows an evidence checklist: <b>Data ready</b>, <b>Historical test complete</b>,{" "}
          <b>Fresh confirmation waiting</b> and <b>Validated paper improvement</b>. There is no maturity score, and the
          last line never means proven for real money. &ldquo;No validated improvement yet&rdquo; is an honest result, not
          a fault.
        </p>
        <p className={styles.note}>
          The study never refills or resets the virtual account and never adds old profit to it. It runs at $0 on data the
          project already holds, in short capped runs, and pauses itself when the free limits run low.
        </p>
      </section>

      <section className={styles.card}>
        <h2>One virtual account and separate records</h2>
        <p><b>The experimental learner</b> uses the only active virtual account. Today shows its balance and Trades shows its trade history; Learn shows how it learns.</p>
        <p><b>Trade ideas</b> are the methods&apos; separate research record. Their own results are never added to the account balance.</p>
        <p><b>Your journal</b> records your own decisions. It does not change the bot&apos;s money.</p>
        <p>The earlier qualification account is retired. Its old record is kept for audit, and the qualification tests remain under More → Method research. Historical practice on years of older data stays separate and never adds old profit to the account.</p>
      </section>

      <section className={styles.card}>
        <h2>How a method earns trust</h2>
        <ol className={styles.steps}>
          <li>
            <b>Watch.</b> Every 15 minutes, all futures week, the bot reads prices and posts any idea its methods spot.
            New ideas only start {etWindowLabel("02:00", "15:25")}, and everything is closed by {etTimeLabel("15:25")}.
          </li>
          <li>
            <b>Test.</b> A method must beat thousands of random entries on years of past prices, pass a separate
            confirmation period, then earn 60 new trades over 20 trading days and two weekly reviews. Past replays
            never count as new trades.
          </li>
          <li>
            <b>Qualification.</b> Passing every check records a research result. It does not start a second account
            or turn replay results into fresh proof. The virtual account keeps the limits listed above.
          </li>
        </ol>
        <p>
          Every week the bot also tests any method marked &ldquo;Not tested yet&rdquo; against random entries by itself,
          and reports the result on Learn. It never promotes a method on its own — a person has to.
        </p>
        <p>Open Learn → Method research → Weekly method screens to see recorded comparisons with random entries and with doing nothing ($0). Historical results are after modelled costs and show how many trades were tested, the price source and the dates covered. A positive historical total is not proof that a method will make money or has passed qualification.</p>
        <p className={styles.note}>
          Too little evidence is shown in amber, never red: too little data is not a loss. Red is only for a measured
          loss. Every rate is shown with its n, and below 30 trades it is marked &ldquo;previewed, not judged&rdquo;.
        </p>
      </section>

      <section className={styles.card}>
        <h2>Is the bot working?</h2>
        <dl className={styles.dl}>
          <dt>Status unknown</dt>
          <dd>The app is checking. A missing reading or an empty bell cannot confirm success.</dd>
          <dt>Last matched check</dt>
          <dd>The engine published both markets and the learner processed that batch. The recorded price time can be earlier because prices arrive late and must settle.</dd>
          <dt>Last verified check</dt>
          <dd>The independent monitor confirmed the same approved check. This does not guarantee another check.</dd>
          <dt>Schedule unverified</dt>
          <dd>The public app cannot confirm an approved test window or the independent monitor. It cannot promise the next check.</dd>
          <dt>Test window ended</dt>
          <dd>The last permission has expired. A running switch by itself cannot authorize another check.</dd>
          <dt>Market closed</dt>
          <dd>Weekend, holiday and exchange breaks can explain a gap. A short session can end early.</dd>
          <dt>No new learner decision</dt>
          <dd>Both markets were checked in an approved slot. The learner advanced and recorded no new decision. A failed or missing check cannot say this.</dd>
          <dt>A check needs attention</dt>
          <dd>A stage failed or the independent monitor reported a problem. Open Learn for the last recorded stage. A warning can also fail to reach its destination.</dd>
          <dt>Practice account locked</dt>
          <dd>The run reached its loss limit. New entries are blocked. A fresh run must never be used to erase a loss.</dd>
          <dt>Offline for now</dt>
          <dd>The figures may be a saved copy. Reconnect and check the time again. When the update fails, use Try again.</dd>
        </dl>
        <p id="timer">Use the bell or Learn to see the latest report. A completed price check says nothing about training, the weekly review, the optional AI or alert delivery. Seven and 28 day coverage are unknown without verified records of both the checks and their approved windows. A short test cannot prove a full week.</p>
      </section>

      <section className={styles.card}>
        <h2>Your journal</h2>
        <p>
          More → My journal is yours alone. Pick the trading day, type in a trade or import your broker&apos;s file
          (Tradovate and Topstep exports work), and export it any time. Entry and exit times are typed in New York time
          to match the chart. Sign in with an email code or your account password to keep a private copy across devices; local saving always works.
        </p>
        <p>
          &ldquo;Compare with the bot&rdquo; re-runs the zone method over 60 days in your browser and shows what it did
          on your days. It takes a few seconds, so it only loads when you open it.
        </p>
      </section>

      <section className={styles.card}>
        <h2>ET or IST</h2>
        <p>
          Times follow the ET/IST switch under More → Settings (on a computer it is also in the sidebar). Phones in India start on IST. Two
          things stay in New York time on purpose: trading days (a day&apos;s ideas group by the New York date) and
          journal entry times. Session rules print both clocks, for example flat by {etTimeLabel("15:25")}.
        </p>
      </section>

      <section className={styles.card}>
        <h2>The research room</h2>
        <p>
          More → Research room holds the raw tools: the Strategy Lab (test a method on past prices yourself),
          Diagnostics (the beat-random test, market-year by market-year) and Data (import price files, replay a past
          day). They use statistics words on purpose; tap any underlined word, or see the list below.
        </p>
        <p>
          Methods carry their standing everywhere: <b>red &ldquo;hasn&apos;t beaten chance&rdquo;</b> means tested
          and failed; <b>amber &ldquo;not tested yet&rdquo;</b> means unknown. Lab results never become trade ideas.
        </p>
      </section>

      <section className={styles.card}>
        <h2>Put it on your phone</h2>
        <p>
          iPhone: open the site in Safari, tap Share, then Add to Home Screen. Android: open it in Chrome, tap ⋮, then
          Add to Home screen. It opens straight onto Today.
        </p>
      </section>

      <section className={styles.card} id="words">
        <h2>Words you&apos;ll see</h2>
        <dl className={styles.dl}>
          {GLOSSARY_KEYS.map((k) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{GLOSSARY[k].term}</dt>
              <dd>{GLOSSARY[k].meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={styles.card}>
        <h2>If something looks wrong</h2>
        <ul className={styles.steps}>
          <li>A warning with &ldquo;Try again&rdquo; means a read failed; the screen keeps the last good numbers.</li>
          <li>If prices look old, check the price time and the last learner update on Learn. The time the phone read the figures only tells you when it opened that copy.</li>
          <li>An idea marked &ldquo;Not resolved yet&rdquo; is left out of every total until the bot records its end.</li>
          <li>A dash (—) means there is no number yet, not zero.</li>
          <li>An open learner trade marked &ldquo;~&rdquo; or &ldquo;stale&rdquo; has no fresh price; its result is an estimate.</li>
          <li>Still stuck? Check the bell, then Learn → health. The research drawers on Ideas show every excluded row.</li>
        </ul>
      </section>

      <p className={styles.foot}>
        Matches the app as of 2026-12-28 (Aegis 2.0 · replay, journal, insights and weekly evidence). A printable version of this guide lives in
        the project as{" "}
        <a href="https://github.com/veerpatta/aegis-futures-lab/blob/main/docs/user-manual.pdf" target="_blank" rel="noreferrer">
          docs/user-manual.pdf
        </a>
        .
      </p>
    </div>
  );
}
