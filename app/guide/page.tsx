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
/* Keep the bot on time (docs/ENGINE-CLOCK.md). Owner-only pages on GitHub. */
const KEY_FORM = "https://github.com/settings/personal-access-tokens/new?name=Aegis+engine+clock&description=Lets+the+Neon+clock+start+the+Aegis+engine+every+15+minutes&target_name=veerpatta&expires_in=366&actions=write";
const SECRET_FORM = "https://github.com/veerpatta/aegis-futures-lab/settings/secrets/actions/new";
const ENGINE_RUNS = "https://github.com/veerpatta/aegis-futures-lab/actions/workflows/signal-engine.yml";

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
          <b>Nothing here touches real money.</b> There is no broker connection. Prices are delayed 10–15 minutes and
          trade ideas arrive 5–15 minutes after the setup. Use the app to practice, learn and keep score — never as a
          live trade instruction.
        </div>
        <p>
          A free AI from NVIDIA&apos;s trial service gives a <b>second opinion</b> on each idea the bot decides. It never
          changes a trade, and its calls are scored honestly against simple alternatives (see <a href="#ai">The AI second opinion</a>).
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
            Every decision of the current campaign, taken or skipped, as one list under a summary. Tap one for its story:
            the result, what happened in plain words, the price bar, the timeline and costs, then (folded) the rule and
            the values saved when it decided.
          </dd>
          <dt>Learn</dt>
          <dd>
            Learning progress, who is in charge and the AI helper: the AI second opinion&apos;s scoreboard and the rules the AI is testing. Folded below: change
            history, how learning works, the bot&apos;s recent jobs, Ask the AI, owner controls, historical practice and
            method research.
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
          <li><b>Status card.</b> The top card on Today says what the bot is doing, with open trades, trades closed today and the next expected check. Tap a count to open Trades.</li>
          <li><b>Timer.</b> The pill beside the headline says whether the bot is on time. &ldquo;On time&rdquo; means checks every 15 minutes. &ldquo;Running late&rdquo; means GitHub&apos;s free timer started the bot hours late; &ldquo;How to fix it&rdquo; opens the one-time, free setup below. Late is amber, never red. A red &ldquo;Timer key refused&rdquo; means the key needs renewing.</li>
          <li><b>Virtual balance.</b> The large number is what the account is worth now, after costs, with today&apos;s closed result and the change since this campaign began. The line joins the starting balance, saved daily closes and the latest estimate; it is not a tick-by-tick chart, and open results can still change. Rules opens the account&apos;s limits.</li>
          <li><b>Today in plain words.</b> A few sentences built only from the account&apos;s own record. When the owner is signed in, an AI-written note can take their place; it is labelled &ldquo;Written by AI&rdquo; and is shown only if every number in it matches the record.</li>
          <li><b>Why it has been quiet.</b> When nothing is open or closed today, Today lists the saved reasons from the past week: skipped ideas and why, methods paused by their loss guard, or no ideas at all.</li>
          <li><b>Trade rows.</b> Each row on Today and Trades shows the market, Buy or Sell, the method and the time, then the result after costs. An open trade&apos;s result is an estimate marked &ldquo;~&rdquo;; a skipped idea says &ldquo;Not taken&rdquo;. Waiting and cancelled orders never show a made-up result. When the owner is signed in, a small &ldquo;AI: take&rdquo; or &ldquo;AI: skip&rdquo; shows the AI&apos;s second opinion. Tap a row for its story.</li>
          <li><b>Find a trade.</b> Use the filter row at the top of Trades: All, Taken, Skipped, Open, Closed or Past campaigns.</li>
          <li><b>Is it learning?</b> Today&apos;s learning card shows the version in charge, what the learner is doing, the next learning check and one line on the AI second opinion. Tap it for Learn.</li>
          <li><b>Market tiles.</b> Each price shows its change since yesterday&apos;s settle, marked &ldquo;today&rdquo;. Tap a tile to open its chart.</li>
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
        <p>Learn opens with <b>My learning notebook</b>: usable examples at the last recorded check, with its date, plus versions trained, changes adopted and fresh results. Taken and skipped ideas can both supply examples. A bigger count is more evidence, not proof of better trading. The next milestone explains what is missing. Open <b>The path to a better bot</b> for all the steps.</p>
        <p><b>Working on its own</b> shows expected check, notebook and review times in your selected clock. The jobs continue when you close the app. <b>Who is in charge</b> names the version deciding now and since when. The <b>AI helper</b> cards follow: the AI second opinion and the ideas the AI is testing (below).</p>
        <p>Open <b>Under the hood · the bot&apos;s recent jobs</b> for the animated bot and the job log. The bot shows the latest recorded activity: watching for ideas, following virtual trades, organising examples, testing versions, waiting or needing attention. Watching means it is between scheduled checks, not training continuously. Offline or when a job has not reported back, the animation stops and the reason stays visible. You can pause the animation. It also rests off screen and follows your phone&apos;s reduced-motion setting. <b>Recent activity</b> shows recorded job times and outcomes. Open <b>Example quality at the last check</b> for usable examples, waiting outcomes and exclusions. Its date matters; it is a report from that check.</p>
        <p>The learner uses stored outcomes and small models on the existing service. It makes no paid AI calls or new data purchases. Identical training inputs share one calculation within a review. Unchanged datasets are reused. The normal review, risk and fresh-evidence requirements still apply. Usage limits can defer optional work; the app&apos;s usage guard is not a provider billing meter.</p>
        <h3 id="ai">The AI second opinion</h3>
        <p>A free AI model on NVIDIA&apos;s trial service reads the facts the bot had when it decided each idea: the market, Buy or Sell, the method, its stop and target, and how prices moved in the hours before. It says whether it would take the idea, how sure it is and why. It is asked within two hours of the decision and only sees prices up to the decision time. <b>It never changes a trade.</b></p>
        <p>Its calls are scored against taking every idea, against random picks of the same size and against not trading, after costs, using each idea&apos;s one-contract result. The rules were written down before its first call. The first fair check comes after 60 finished calls over 15 trading days; the final one after 150. Until then the scoreboard says &ldquo;Too early to tell&rdquo; in amber. Only a passed check makes the AI eligible to filter trades, and only if the owner starts a new campaign for it.</p>
        <p>You asked for Kimi, and then for DeepSeek. NVIDIA lists Kimi K3.1 Pro but has not switched on its API for free keys yet, and Kimi K2.6 is not served to free accounts. DeepSeek V4.1 Flash is listed too, but on 6 November its servers did not answer. Until one of them answers, the second opinion comes from NVIDIA&apos;s own Nemotron 3 Ultra. The helper checks both every six hours. Each starts its own study the moment it answers, so evidence from different models is never mixed. Its opinion is then the one shown on trades, Kimi first, while the Nemotron study carries on. Once DeepSeek has answered, the AI&apos;s notes and Ask the AI use it too. A model that keeps failing is left alone for a while, so a slow one never holds up the rest.</p>
        <p>NVIDIA&apos;s free key is for testing and evaluation. Its terms do not allow sharing AI-written text with the public, so the AI&apos;s words (its reasons, notes and answers) are shown only to the signed-in owner. Everyone else sees the scoreboard numbers, which the app works out itself. NVIDIA may use what is sent to improve its models; only market facts and the bot&apos;s own records are sent. It costs nothing: the free service has no billing.</p>
        <h3 id="ai-ideas">AI research ideas</h3>
        <p>Each week the AI studies the bot&apos;s finished trades and suggests up to three simple rules for ideas to skip, such as &ldquo;skip sells when price is far above the day&apos;s average&rdquo;. The app writes each rule down with the time it was proposed, then tests it <b>only on trades that come after it</b>: the trades the rule would keep, against taking every idea and against random skips of the same size, after costs. The first fair check comes after 60 such trades over 15 trading days; the final one after 150. Until then a rule shows &ldquo;Too early to tell&rdquo; in amber. Because several rules are tested at once, each must clear a stricter bar than a single test would.</p>
        <p>A rule that passes is only eligible: the owner can add it to a new campaign, and nothing changes the running account. This is how the AI can help the bot improve without guessing: it suggests, and fresh trades decide.</p>
        <p>The rules and the AI&apos;s weekly note (&ldquo;This week the AI noticed…&rdquo;) are AI-written, so they are shown only to the signed-in owner. Everyone else sees each rule&apos;s numbers. To sign in, open Ask the AI on Learn.</p>
        <h3>Ask the AI</h3>
        <p>On Learn, open <b>Ask the AI about your bot</b> and sign in with an email code or your account password to ask about recorded evidence or suggest a research question. Your question and the bot&apos;s records go to the free AI model on NVIDIA&apos;s servers. Do not paste passwords, API keys or private journal details. The AI can be wrong; a cited record does not prove its answer. It cannot change the learner, its trades or the bot&apos;s rules. Deeper answers take longer. The free service is sometimes busy; if it is, try again a few minutes later. Each account has a daily limit on questions.</p>
        <p><b>Paid AI stays off</b> unless the owner turns it on with the server setting AEGIS_ALLOW_PAID_AI. While it is off nothing can be charged. If the owner ever turns it on, signed-in users share an Aegis allowance of up to $25 per month and paid requests may incur OpenAI charges. The bot, its trades and its learning never need AI.</p>
        <p>Under Owner controls on Learn, the owner can request pause, resume, stop or start and enter a reason. The next learner check records whether the request was applied or failed; refresh to see the result. Pause prevents new virtual entries while existing trades are managed. Stop waits for open and pending trades to settle. Starting another campaign preserves earlier results. The owner can also change their password there.</p>
        <p>The owner can run one AI connection check there. It uses a fixed test message and costs at most $0.01 on the configured OpenAI account. It does not start automatic AI processing. If the result is uncertain, do not retry; a reservation may still be counted in the allowance.</p>
        <p>An earlier paid-AI shadow study stays dormant while paid AI is off; the AI second opinion above replaces it. Neither changes the learner&apos;s balance, and practice results are not proof of profitable trading or live-market performance.</p>
        <p>
          The learner is the bot&apos;s own <b>virtual {usd(EXP_RISK.capital)}</b> account. After each complete market update, it processes ideas and price bars in market-time order. The simulation stays 30 minutes behind received prices so source checks can finish before it passes an idea. This planned wait is separate from feed delay. It decides after the idea&apos;s bar closes and fills on the next available bar. It only uses prices available at that simulated moment. Skipped ideas are followed too, so it cannot learn only from its own winners.
        </p>
        <ol className={styles.steps}>
          <li>
            <b>Limits.</b> At most {usd(EXP_RISK.riskPerTrade)} at risk on one trade and {usd(EXP_RISK.totalOpenRisk)}{" "}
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
            and two passing reviews at least {PREREG.gates.reviewGapDays} days apart. It must clearly beat the current
            model, not trading at all and random picks, after costs. The old version is kept and comes back automatically
            if the new one does worse.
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
        <p className={styles.note}>The ideas still come from methods that have not beaten chance. More trades most likely mean more virtual losses. The point is evidence, not profit.</p>
        <p>
          Its state shows in plain words, each with a reason. Today&apos;s status card says what it is doing (watching the
          market, managing trades, waiting, paused, stopped, last check failed or status unknown) and warns when data is
          late, stale or offline. The learning card says where learning stands: collecting results, candidate ready, change
          adopted, candidate rejected or no proven gain yet. A missing check reads &ldquo;status unknown&rdquo;, never
          &ldquo;running&rdquo;. &ldquo;No proven gain yet&rdquo; is an honest result, not a fault.
        </p>
        <p className={styles.note}>
          The repaired account replays ideas from 7 October 2026. Those trades and later delayed-market fills are labelled &ldquo;Simulated on delayed prices&rdquo;. The time of the simulated decision and the actual time the idea was received are shown separately. Earlier campaigns&apos; decisions remain under Trades → Past campaigns. Under campaign 1 and 2 rules, replay results can help train and test candidates, but never count as fresh evidence for a model taking over. Synthetic test prices never count as market evidence. Only the owner can pause it through the project&apos;s GitHub controls. Offline, the app is read-only.
        </p>
      </section>

      <section className={styles.card} id="activity">
        <h2>Behind the trades</h2>
        <p>At the bottom of Trades, open <b>Under the hood · how today&apos;s ideas reached the bot</b> for the day&apos;s source checks, eligible ideas, accepted ideas, filled trades, cancelled orders and learner skips. Accepted does not mean filled. Filled and cancelled counts follow decisions from the selected day, even if an order finishes later. Open an unfilled order for its reason. Choose a date in ET or IST. These are calendar-day counts; source setup checks below them follow the New York trading session.</p>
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
          <dt>Running</dt>
          <dd>Price checks are arriving every 15 minutes.</dd>
          <dt>Resting</dt>
          <dd>The market is closed (weekends, holidays). That is the schedule, not a fault.</dd>
          <dt>Prices delayed / Running late</dt>
          <dd>The feed or a check is behind. Ideas catch up on the next pass.</dd>
          <dt>Needs attention</dt>
          <dd>Part of a check had a problem, such as the virtual account update. Trade ideas are still checked.</dd>
          <dt>Last check failed</dt>
          <dd>The newest check errored. The next one runs within 15 minutes; a watchdog alerts if it keeps failing.</dd>
          <dt>Timer · On time</dt>
          <dd>The 15-minute timer started the latest check.</dd>
          <dt>Timer · Running late</dt>
          <dd>GitHub&apos;s free timer started the bot hours late. The bot catches up on prices it missed, but its decisions then come late. Fix it once, below.</dd>
          <dt>Timer · Waiting for GitHub</dt>
          <dd>The timer asked GitHub to start a check and GitHub has not run it yet. Usually minutes.</dd>
          <dt>Timer · Key refused</dt>
          <dd>GitHub refused the timer&apos;s key; it may have expired. Make a new one, below.</dd>
        </dl>
        <p>
          The bell in the header lists anything worth a look. Its dot is amber for a warning and red only when something
          failed. News notes alone do not light it.
        </p>
      </section>

      <section className={styles.card} id="timer">
        <h2>Keep the bot on time</h2>
        <p>The bot needs a reliable timer. Since 2 November 2026 GitHub&apos;s free timer has started it only every 4 to 8 hours instead of every 15 minutes, so prices on the screens were hours old. A free timer on Neon, the app&apos;s database service, now starts it on time once you give it one GitHub key. It costs nothing and touches no real money.</p>
        <ol className={styles.steps}>
          <li><b>Make the key.</b> Open <a href={KEY_FORM} target="_blank" rel="noreferrer">GitHub&apos;s pre-filled key form</a>. Under Repository access choose Only select repositories and pick aegis-futures-lab. Check that Permissions → Actions says Read and write. Click Generate token and copy it.</li>
          <li><b>Store it.</b> Open <a href={SECRET_FORM} target="_blank" rel="noreferrer">the project&apos;s new-secret page</a> (Settings → Secrets and variables → Actions). Name it ENGINE_DISPATCH_TOKEN, paste the key and save.</li>
          <li><b>Start the bot once.</b> Open <a href={ENGINE_RUNS} target="_blank" rel="noreferrer">Actions → signal-engine</a> and press Run workflow. Within 15 minutes Today&apos;s timer line reads &ldquo;On time&rdquo;.</li>
        </ol>
        <p className={styles.note}>The key can only start or stop this project&apos;s jobs. Never paste it anywhere else. It lasts a year; when it expires the timer line turns red and you repeat the steps. To stop the timer, set the secret to &ldquo;off&rdquo; and run step 3.</p>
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
          <li>Prices hours old and the timer says &ldquo;Running late&rdquo;? GitHub&apos;s free timer is late; see Keep the bot on time.</li>
          <li>An idea marked &ldquo;Not resolved yet&rdquo; is left out of every total until the bot records its end.</li>
          <li>A dash (—) means there is no number yet, not zero.</li>
          <li>An open learner trade marked &ldquo;~&rdquo; or &ldquo;stale&rdquo; has no fresh price; its result is an estimate.</li>
          <li>Still stuck? Check the bell, then Learn → health. The research drawers on Ideas show every excluded row.</li>
        </ul>
      </section>

      <p className={styles.foot}>
        Matches the app as of 2026-12-14 (Paper lab, overnight strength, twin bot and Edge report). A printable version of this guide lives in
        the project as{" "}
        <a href="https://github.com/veerpatta/aegis-futures-lab/blob/main/docs/user-manual.pdf" target="_blank" rel="noreferrer">
          docs/user-manual.pdf
        </a>
        .
      </p>
    </div>
  );
}
