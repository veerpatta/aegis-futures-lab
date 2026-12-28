# Aegis Futures Lab — User Manual

*For traders and for anyone curious. Everything you need to use the app, in plain language.*

Live app: https://aegis-futures-lab-khaki.vercel.app
This manual is also inside the app on the **Guide** page (More → Guide).

---

## 1. Start here

Aegis has a bot that watches two stock-index futures — the S&P micro (MES) and the Nasdaq micro (MNQ) — and tests trading methods on them. It shows you what it finds in plain words, and it keeps an honest score.

Aegis uses one **virtual $10,000 account**. Its **experimental learner** simulates trades on delayed prices and keeps an honest record of fills, costs and skips. **No method has beaten chance yet.** Virtual trading is practice, not proof that anything makes money. Trade ideas are not advice.

> **Nothing here touches real money.** There is no broker connection. Prices usually arrive 10–15 minutes late and can be much older. Use these figures for practice only.

The original rule takes every idea that fits the limits. A higher practice balance cannot tell you whether a better rule has been learned. Check the rule actually in charge on Learn.

## 2. The five tabs

| Tab | What it answers |
|---|---|
| **Today** | Is the bot working, how is the virtual money, what happened today in plain words, the last three trades, whether it is learning, the two markets and the next big news. On a computer it shows two columns. |
| **Trades** | Every decision in this run, taken or skipped. Open one for what it saw, what it did, what happened and whether the alternative might have helped. The costs and the rule saved at the time are underneath. |
| **Learn** | See the checks, the original rule, each candidate and the optional AI study. Read the weekly verdict. Compare the two markets. Open the sections below for the job log, earlier versions, owner controls, Paper lab and method research. |
| **Chart** | Prices, the price areas the bot watches, the learner's virtual trades as arrows, why there is no idea right now, and the next big news it steps aside for. |
| **More** | Records (Method ideas, Results calendar, My journal), Help (this Guide), Settings (ET or IST, hide money) and the Research room. |

Any word with a dotted underline can be tapped for a short meaning. Close a sheet with its ✕ or Escape. A section marked ▸ is folded; tap it to open. Folded sections load only when opened, so the main screens stay short.

### Read the widgets

- **Status card.** Look for the last matched check. It links both price feeds to the learner. A start request alone cannot show that it finished. Use the main button to see open trades, open the last decision, check limits when locked or retry a failed read.
- **Virtual balance.** The large amount includes the latest estimate on open trades. The result below counts finished trades after simulated costs. Today follows the New York trading day. All runs include earlier losses.
- **Risk.** The largest fall is measured from a previous high in this run. Open risk shows the amount at stake down to the stops. A gap can lose more. Rules shows the limits saved for this run.
- **Large winners.** Open the amounts explanation to see the result without the five best trades and without the five worst. Both are checks on how dependent the total is on a few trades. Nothing is removed.
- **Privacy.** The eye button hides money amounts and the balance chart. Prices, trading times and counts stay visible.
- **Trade rows.** A waiting or cancelled order has no booked gain. A skipped trade can have a hypothetical result for a different size. That result never changes the balance. A loss can follow the rules perfectly.
- **Find a trade.** Use All, Taken, Skipped, Open, Closed or Past campaigns. At decision hides the result and uses the recorded price cutoff. Earlier arrival times and later revisions may be unverified.
- **Is it learning?** Check the rule in charge. A completed training job alone does not mean a better version took over.
- **Market tiles.** Each price shows its change since yesterday's settle, marked "today". Tap a market name for its meaning or the price for its chart.
- **Market clock and price range.** Chart shows time left in the entry window. Its ring follows that window, including early closes. The price range marks the last close between the low and high of the loaded candles. The dates below say which period it covers. It is not a forecast.
- **Find a tool.** In More, search for a tool by name or what it does. Clear the search to see all tools and the settings. These display settings stay on your device.
- **Learning progress.** On Learn, the ring counts usable examples toward the 50 needed to start training. It is not a score of skill or profitability. A fair review and fresh confirmation need more evidence.
- **More detail, when needed.** Folded sections hold the research detail: Under the hood on Trades and Learn, the rule and saved values on each trade, the engine's counts on Chart. Your phone's reduced-motion setting turns off the animations. Hide money also hides the account chart.

## 3. How to read a trade idea

1. **Buy or Sell, and which market.** "Sell · Nasdaq micro" means the idea expected the Nasdaq micro to fall.
2. **The badge.** A red "Method hasn't beaten chance" means the method behind it was tested on years of prices and did no better than random entries. Amber "Not tested yet" means nobody has checked.
3. **The bar.** Stop on the left, target on the right, the white tick is the entry. The red part is the room to be wrong; the green part is how far it aimed. A ring shows where it ended.
4. **The sentence.** "Exits at X if wrong (−$Y per contract) or Z if right (+$W)" turns the prices into dollars for one contract. MES moves $5 a point, MNQ $2 a point.
5. **The ending.** Reached its target, Stopped out, Closed before stop or target, Open now — or "Not resolved yet" when the bot has not recorded how an old idea finished. Results are after costs.
6. **Details.** Tap a card for why the bot took it and, under "How this kind of idea has done", the numbers with their sample sizes.

### Session strength and replay

On **Today**, tap the comparison under the two markets. On **Chart**, MES is the S&P 500 micro and MNQ is the Nasdaq micro. Both use delayed prices. A higher score only describes a bigger move relative to that market’s own range.

The usual window runs from 09:30 to 15:30 in New York and ends sooner on short days. Aegis waits for five minutes, then checks closed minutes. It compares the markets only at matching times. A gap, a contract change or a delay over 20 minutes can hide the reading. After hours, the last session uses a complete set of archived five-minute candles. Missing candles keep the score hidden.

**Read the score.** A move of +0.75× means price is up three quarters of a usual range from the open. The usual range is the average high minus low across at least 25 complete sessions in the prior 50 calendar days. To count, one side must travel more than twice as far from the open as the other, and the close must stay on that side. Mixed means zero. A dash means no reading.

**Replay a market.** Tap MES or MNQ for five-minute closes. Slide back or step one candle at a time. Tap **Why this score?** for the calculation. Try **One setup, two endings** and jump to **First return**. Switch between Recovery and Failure, then step forward once. The two simulated paths show why a return alone cannot predict the next move.

**Read the lines.** Blue marks the last opposite candle before the first confirmed break. Z is its near edge. A close at or through the red line ends it, even if the candle also touched the band. Gold marks two similar highs or lows only after two more candles confirm the turn. The line disappears when crossed. These are price patterns. Nobody can see hidden orders here.

**At decision** on a trade or skip hides the result and stops at the last close used by the bot. **Show rest of session** reveals later prices. This is a reconstruction because the archive does not say when prices arrived.

Open **Learn → Session strength** to see what would have happened if the bot skipped entries when both the score and the first active block disagreed with them. The comparison keeps other skips and the same account limits. It hides results if it cannot reproduce the original fills and costs. This is practice only. Nothing here changes the bot or touches real money.

### Paper lab

Open **Learn → Paper lab** from Today or Chart. MES and MNQ use delayed five-minute prices. Results are for practice. Nothing in this lab places an order or changes the main bot.

**Sessions** compares the overnight entry window from 02:00–09:30 ET with US daytime from 09:30–15:30 ET. Each starts again with its own open, average range, volume and first block. The daytime window ends earlier on short days. The dashed line shows the latest VWAP estimate. Fresh means no return. Several candles inside count as one visit. Another visit requires leaving and coming back. Order flow needs a separate feed of classified trades and displayed quantities.

**Twin bot** starts on the first full learner day after registration. It tests skipping a paper entry only when the move, a fresh block and the price relative to VWAP all oppose that entry. It needs a reading saved before the learner recorded the delayed decision. A missed reading leaves the decision alone. Both accounts use the same limits, fills and fees. Results wait for the session to end and the original fills to match. The twin can never take over automatically.

**Edge report** looks back across closed paper trades, including replays. Choose a market and group. Each column counts how many trades moved in their original direction out of those with complete prices at 5, 15, 30 or 60 minutes. Open a trade to see points from the decision price. Positive points favor that trade. Prices can keep moving after an exit. Held means no five-minute close broke the block through that checkpoint.

**Original daytime rule** removes trades opposed by both session strength and the first active block. It keeps all other trades fixed. This historical estimate can still be available when the full account replay lacks prices.

### The time machine

Open any bot trade and tap **Time machine** for the honest odds before that trade. It replays the rest of that trading day 10,000 times. Each replay is built from the bot's own delayed 5-minute prices at the same time of day on the 59 full trading days before the trade. It never uses that day's prices or later ones.

- **Target first, Stop first, Still open.** How the 10,000 replays ended. Still open means neither was reached by the close. The bot's own rules apply: the stop is checked first, a price bar that touches both counts as the stop, and everything is closed by 15:25 New York time.
- **The verdict.** "Close to a coin flip" or "Close to break-even" means the target came first about as often as it needed to just to break even. "Leans toward" and "Strongly toward" mean 5 and 15 points away from that. A farther target needs to win less often: 1 in 2 when it is as far as the stop, 1 in 3 when it is twice as far.
- **Costs.** The odds are before costs. One line puts back one contract's commission and slippage. With a tight stop, costs are a big share of the risk.
- **The past days.** The same stop and target, placed at the same time of day on each past day, on the real prices. It shows what that bracket did at that hour, whatever the idea said.

It is a simulation, not a prediction. News, a Fed day or a halt can do things those days never did. It needs at least 20 full past days, replays only 02:00 to 15:25 New York time (11:30–00:55 IST while the US is on summer time, 12:30–01:55 IST in winter), and does not run on short trading days. It never changes a trade.

### The time machine filter test

Can the time machine make the bot trade better? One rule was written down and locked before any result: skip an idea when the time machine's average replay, after one contract's costs, is below zero. Find it in Learn (or More → Time machine filter test).

- **On past ideas.** The same ideas the historical study replayed from 2019 to 2026 are rebuilt and checked first. Then the rule is judged once: it must beat taking every idea, beat random skips of the same size, and make money after costs. Those years were used by earlier research, so this is a check, not fresh evidence.
- **On new decisions.** Every new learner decision gets the filter's call within a day. Looks come at 60 and 150 finished ideas and are stored once. Each trade's time machine card says whether the filter would have taken or skipped it.
- **What a pass changes.** A pass on past ideas lets the filter shadow in the learner as a new candidate. The learner's own rules then decide whether it ever takes charge of trades. A fail or an unclear result changes nothing.

## 4. The experimental learner

### Meet the bot on Learn

Learn opens with the last recorded checks. Compare the original rule with the candidates and the optional AI opinion. Only the rule in charge can decide what goes into this virtual account.

The weekly verdict covers seven days in this run. It counts trades by their simulated exit time and shows what changed in the saved versions. A replay can fill in an earlier day. A week without finished trades has no result to compare.

Compare the Micro E-mini S&P 500 and the Micro E-mini Nasdaq-100 side by side. The worst fall here uses only finished trades in that market. The account also measures open trades. Neither a small sample nor one big winner proves an advantage.

Under each candidate, compare the last review with the ideas since it was registered. Only timely ideas scored by that version with a usable result can count toward fresh evidence. Replays stay separate. Unseen tests use later sessions held out from training.

My learning notebook counts usable examples at the last recorded check. A repeat check can reuse the same examples. Possible check times show when a job could be requested. A time alone cannot guarantee delivery. Open the job log for recorded finishes.

The payoff test asks if each idea’s target, stop and costs help make a better choice at the same estimated chance of winning. It has run only on made-up examples. It has no market result and cannot change a trade.

Today groups finished results by the New York trading day. Timely means the decision arrived within the allowed delay. Replay means older prices were processed later. Both count once toward the practice balance. Only timely decisions can earn fresh evidence. If the day’s records do not match, the timing stays unknown.

The website can work while scheduled checks are paused. An old price alone cannot tell you why. Look at System checks in Learn for the last confirmed work. If the next check is unknown, there is no confirmed time to wait for. No action is needed to protect real money.

Open a decision in Trades to see its journal. A stop can fill at a worse price than planned. A loss alone does not show a mistake. A skipped idea can show what a separate simulation did. That result never changes the balance.

In Learn, open Insights to compare gains, losses, trading days and market conditions. Small groups stay inconclusive. Weekly evidence separates when decisions were made from when trades finished. Hide money figures to hide the comparisons.

A second offline test made forecasts less extreme. It failed on made-up examples. Neither test can change the practice rule. AI study answers are historical. Trading works with AI off.

### Optional AI studies

The app works with AI off. Its summaries and trade stories come from saved facts. NVIDIA trial inference and AI-written notes are off in the deployed app, including for the owner. No paid model takes their place.

Earlier studies compare answers with taking every eligible idea, matched random choices and doing nothing. A missing or late answer stays missing. A successful connection test is separate from a scored answer. A study cannot place orders or change the account.

In Learn, open Owner sign-in and stored AI checks. Choose Read stored checks to see when each study last tried, when it last answered in time and why it may be resting. The comparison uses one practice contract on the same finished ideas. Missing replies stay out. A saved setup cannot prove the service is working. Unknown response time stays unknown.

### How the practice account works

The learner is the bot's own **virtual $10,000** account. After each complete market update, it processes ideas and price bars in market-time order. The simulation stays 30 minutes behind received prices so source checks can finish before it passes an idea. This planned wait is separate from feed delay. It decides after the idea's bar closes and fills on the next available bar. It only uses prices available at that simulated moment. Skipped ideas are followed too, so it cannot learn only from its own winners.

1. **Limits.** The usual limit is $100 on one trade. Campaign 3 allows a single contract up to $150. The total limit is $200 across open trades. A $400 daily loss stops it until the next session. A $2,000 drop from its best stops the campaign for good. It never raises risk after a loss, and a new campaign keeps the earlier losses on record.
2. **Honest fills.** An order fills on the next price after the decision, with costs on both sides. A bar that touches both stop and target counts as the stop. A gap through the stop fills at the worse price. If the next market period has no price, the order waits; the app never invents a price. It can fill fewer contracts if risk is higher at the opening price. Filled trades show the actual size. Waiting and cancelled orders are labelled separately.
3. **Nightly.** Finished trades go into a numbered learning record. Nothing is learned from a single loss.
4. **Weekly.** It may test up to 3 new model versions from a fixed list, side by side with the current one on the same fresh ideas. A new version takes over only after 150 results it never trained on, 20 fresh trading days, 60 fresh ideas and two passing reviews at least 6 days apart. Each review needs at least 10 new results. A candidate must beat the current rule, doing nothing and matched random choices after costs. Its estimates of win chances, risk of a large fall and result at double costs must also pass. The previous version is kept for rollback.
5. **How long a test lasts.** At most 3 candidates are tested at a time, each for up to 52 weeks, because fresh results come slowly — about one usable idea a day. A candidate is retired after 6 inconclusive reviews in a row once it has 150 results it never trained on, or after 52 weeks without a passing review. A new candidate takes the free place.
6. **Why 50 is not enough.** Training can start at 50 finished trades. A fair review splits the record into 6 blocks by date, and each of its 5 test periods needs 50 earlier trades to learn from — roughly 300. Periods that are too thin are shown and skipped, never counted. Ideas too risky for one contract under the campaign's limits are not counted at all.

### Campaign 3 rules (6 November 2026)

A new campaign uses three changes, written down before it starts. Every evidence check, the list of versions to try and every other limit stay the same. Campaign 2 keeps its own rules until it is stopped.

1. **Every idea.** It decides on every filled idea from every method, including methods their loss guard has paused. Each decision shows that the method was paused. Before, a fully paused source left it with nothing to decide: from 16 to 30 October it saw no ideas at all.
2. **One micro contract.** When a single contract alone risks more than $100 but no more than $150, it may take that one contract, still inside the $200 open and $400 daily limits. Most Nasdaq micro ideas have wide stops, so before this nearly all of them were skipped.
3. **Fresh evidence.** A decision processed within 2 hours of its market time counts as fresh, so a candidate can finally qualify. A later backlog stays replay. Before, every delayed decision was replay, so no candidate could ever take over.

Today explains the latest check. Open Learn for recent jobs and each rule’s missing evidence. A review with too few results leaves the current rule in charge.

The simulated decision time and actual receipt time are separate. Earlier runs stay under Trades → Past campaigns. Replays can help train and test candidates, but never supply fresh evidence for a change. Synthetic data never counts as market evidence. Offline, the app is read-only.

### Behind the trades

At the bottom of Trades, open **Under the hood · how today's ideas reached the bot** for the day's source checks, source fills, accepted ideas, filled trades, cancelled orders and learner skips. Source fills count distinct current ideas, including paused methods. The learner decides separately. Accepted does not mean filled. Filled and cancelled counts follow decisions from the selected day, even if an order finishes later. Open an unfilled order for its reason. Choose a date in ET or IST. These are calendar-day counts; source setup checks below them follow the New York trading session.

Practice finished counts closed practice outcomes for those decisions. Ready for check counts results with the saved details needed for learning; the next learning check still applies its time cutoff and counts each idea once. Open Recorded decisions to follow each decision to its fill and learning status.

Account timing separates prices received from prices already simulated. A healthy feed can be ahead of the simulation while source checks finish. Truly late corrections are still skipped. Earlier fills, skips and balances are never rewritten to make activity look better.

Open a source method to see why its loss guard paused it and how its separate practice results are recovering. The guard pauses below a 0.80 profit-to-loss ratio over 20 usable closed results. It resumes after 15 in-pause results reach 1.10, or have wins with no losses, with at least three trading days between changes. A full progress bar alone does not pass the guard. Practice continues during a pause and never changes the learner's balance.

Open Paused method practice to see the selected day's recorded source simulations. Stale prices and uncertain fills are labelled. These results can change when the source price history changes; revised-away ideas stay visible but are not counted as results. These source results never change the learner's balance or count as a new study. Under campaign 3 rules the learner makes its own decision on each paused method's idea; under earlier rules it never sees them. If the loss guard cannot be checked, the source check stops and no new batch is published until a later check succeeds.

Open a skipped decision for its saved comparison: contract risk and remaining allowance, model odds and required odds, or the missing prerequisite. Older records may lack these values; the app says so. Decision time, receipt time, saved time and campaign context explain delayed processing. The check timeline separates normal waiting from missing prices, stale data and failed checks. A failed refresh shows a warning and keeps the last successful update for that day.

## 5. Historical practice

The bot also replays its own older market archive — the S&P and Nasdaq micros from 6 May 2019 to 23 September 2026 — to prepare a better candidate. It is practice on old data, kept apart from everything else.

1. **Only what it could know then.** At each old idea it decides with the prices it could have seen at that moment, using the historical study's original receipt-time rules, about 25 minutes late at the next 15-minute check. This study stays separate from the virtual account's delayed market clock. Gaps and contract-roll jumps in the old data are marked and the ideas near them left out — never patched.
2. **Counted once.** Each idea counts once, however many copies the records hold. Ideas too risky for one contract under the $100 limit are not counted.
3. **Rules first.** The dates, the 3 versions to try and every check were frozen before any old result was read. The oldest 60% of trading days trains, the next 20% checks, and the newest 20% is tested once. All 3 versions are kept, including the ones that fail.
4. **Fair comparisons.** Each version is compared on the same ideas with the current model, a simple average-rate guess, not trading at all and random picks — with costs doubled as a stress test and with the same account limits.
5. **Already seen.** Earlier research has looked at all of these dates, so the result is marked "already seen": practice, not proof.
6. **Then fresh ideas.** A candidate that is not rejected is frozen and watches new ideas beside the current model without changing a single decision. It must then pass every adoption check on fresh ideas — 20 fresh trading days, 60 fresh ideas and two passing reviews — like any other candidate. Old data counts for none of these. Practice results still go into the learning record. Under campaign 1 and 2 rules fresh confirmation waits while the account uses delayed simulations; campaign 3 counts promptly processed decisions as fresh. The older candidate remains saved.

Learn → Historical practice shows an evidence checklist: **Data ready**, **Historical test complete**, **Fresh confirmation waiting** and **Validated paper improvement**. There is no maturity score, and the last line never means proven for real money. "No validated improvement yet" is an honest result, not a fault.

The study never refills or resets the virtual account and never adds old profit to it. It runs at $0 on data the project already holds, in short capped runs, and pauses itself when the free limits run low.

## 6. One virtual account and separate records

**The experimental learner** uses the only active virtual account. Today shows its balance and Trades shows its trade history; Learn shows how it learns.

**Trade ideas** are the methods' separate research record. Their own results are never added to the account balance.

**Your journal** records your own decisions. It does not change the bot's money.

The earlier qualification account is retired. Its old record is kept for audit, and the qualification tests remain under More → Method research. Historical practice on years of older data stays separate and never adds old profit to the account.

## 7. How a method earns trust

1. **Watch.** Every 15 minutes, all futures week, the bot reads prices and posts any idea its methods spot. New ideas only start between 02:00 and 15:25 New York time (11:30–00:55 IST while the US is on summer time, 12:30–01:55 IST in winter), and everything is closed by 15:25 New York time.
2. **Test.** A method must beat thousands of random entries on years of past prices, pass a separate confirmation period, then earn 60 new trades over 20 trading days and two weekly reviews. Past replays never count as new trades.
3. **Qualification.** Passing every check records a research result. It does not start a second account or turn replay results into fresh proof. The virtual account keeps the limits listed above.

Every week the bot also tests any method marked "Not tested yet" against random entries by itself, and reports the result on Learn. It never promotes a method on its own — a person has to.

Open Learn → Method research → Weekly method screens to see recorded comparisons with random entries and with doing nothing ($0). Historical results are after modelled costs and show how many trades were tested, the price source and the dates covered. A positive historical total is not proof that a method will make money or has passed qualification.

Too little evidence is shown in amber, never red: too little data is not a loss. Red is only for a measured loss. Every rate is shown with its n, and below 30 trades it is marked "previewed, not judged".

## 8. Is the bot working?

| Word | Meaning |
|---|---|
| **Status unknown** | The app is checking. A missing reading or an empty bell cannot confirm success. |
| **Last matched check** | The engine published both markets and the learner processed that batch. The recorded price time can be earlier because prices arrive late and must settle. |
| **Last verified check** | The independent monitor confirmed the same approved check. This does not guarantee another check. |
| **Schedule unverified** | The public app cannot confirm an approved test window or the independent monitor. It cannot promise the next check. |
| **Test window ended** | The last permission has expired. A running switch by itself cannot authorize another check. |
| **Market closed** | Weekend, holiday and exchange breaks can explain a gap. A short session can end early. |
| **No new learner decision** | Both markets were checked in an approved slot. The learner advanced and recorded no new decision. A failed or missing check cannot say this. |
| **A check needs attention** | A stage failed or the independent monitor reported a problem. Open Learn for the last recorded stage. A warning can also fail to reach its destination. |
| **Practice account locked** | The run reached its loss limit. New entries are blocked. A fresh run must never be used to erase a loss. |
| **Offline for now** | The figures may be a saved copy. Reconnect and check the time again. When the update fails, use Try again. |

Use the bell or Learn to see the latest report. A completed price check says nothing about training, the weekly review, the optional AI or alert delivery. Seven and 28 day coverage are unknown without verified records of both the checks and their approved windows. A short test cannot prove a full week.

## 9. Your journal

More → My journal is yours alone. Pick the trading day, type in a trade or import your broker's file (Tradovate and Topstep exports work), and export it any time. Entry and exit times are typed in New York time to match the chart. Sign in with an email code or your account password to keep a private copy across devices; local saving always works.

"Compare with the bot" re-runs the zone method over 60 days in your browser and shows what it did on your days. It takes a few seconds, so it only loads when you open it.

## 10. ET or IST

Times follow the ET/IST switch under More → Settings (on a computer it is also in the sidebar). Phones in India start on IST. Two things stay in New York time on purpose: trading days (a day's ideas group by the New York date) and journal entry times. Session rules print both clocks in the app.

## 11. The research room

More → Research room holds the raw tools: the Strategy Lab (test a method on past prices yourself), Diagnostics (the beat-random test, market-year by market-year) and Data (import price files, replay a past day). They use statistics words on purpose; tap any underlined word, or see the list below.

Methods carry their standing everywhere: **red "hasn't beaten chance"** means tested and failed; **amber "not tested yet"** means unknown. Lab results never become trade ideas.

## 12. Put it on your phone

iPhone: open the site in Safari, tap Share, then Add to Home Screen. Android: open it in Chrome, tap ⋮, then Add to Home screen. It opens straight onto Today.

## 13. Words you'll see

| Word | Meaning |
|---|---|
| **Paper trading** | Practice trades with imaginary money. Every trade in this app is a paper trade. Nothing here touches real money. |
| **Delayed prices** | Prices here are 10 to 15 minutes old, and trade ideas arrive 5 to 15 minutes after the setup. Never use them as a live order. |
| **Practice money** | The earlier qualification account, now retired. Virtual trading uses the learner's single account; the qualification tests remain available. |
| **Experimental learner** | The bot's own virtual $10,000 account. It takes trade ideas by itself, records every take and skip, and learns under fixed rules. Its results are evidence being collected, not proof. |
| **Virtual equity** | What the learner's pretend account is worth now: $10,000 plus finished results plus an estimate for open trades. It is pretend money only. |
| **Model version** | The rule the learner uses to take or skip ideas. Version 1 takes every idea. Later versions are small models trained on the learner's own finished trades. |
| **Candidate** | A new model version tested side by side with the current one on the same fresh ideas. It takes over only after every check passes, twice. |
| **Rolled back** | A version that took over was put back to the previous one because it did worse or gave an unusable answer. A rolled-back version can never return. |
| **Shadow result** | What an idea would have done with one contract, whether the learner took it or not. It lets the learner learn from skipped ideas too. |
| **Synthetic prices** | Made-up test prices used to prove the software works. Results on them never count as evidence that anything makes money. |
| **Historical practice** | The bot replays older market data, deciding each idea only with what it could have known then. It can prepare a candidate, but never counts as fresh trading days and never changes the virtual account. |
| **Already seen** | A stretch of older data that earlier research has already looked at. A result on it is practice, not proof, because the methods were shaped while looking at it. |
| **Trade idea** | A buy or sell setup the bot spotted and then followed to its end on delayed prices. It is a simulated record, not a trade in the practice account. |
| **MES · S&P micro** | The Micro E-mini S&P 500 future. Each 1-point move is worth $5 per contract. |
| **MNQ · Nasdaq micro** | The Micro E-mini Nasdaq-100 future. Each 1-point move is worth $2 per contract. |
| **Entry** | The price where the idea gets in. |
| **Stop** | The price that proves the idea wrong. If price reaches it, the trade closes with a planned loss. Fast markets can fill a little beyond it. |
| **Target** | The price where the idea takes its profit. |
| **Reward to risk** | How far the target is compared with the stop. 1.5 : 1 means the possible gain is one and a half times the possible loss. |
| **Zone** | A price area where strong buying or selling showed up before. Buy areas sit below price, sell areas above it. |
| **Session strength** | How far price has moved from the New York open compared with its usual range. A mixed move scores zero. A dash means data is missing. This is not a prediction. |
| **VWAP** | A volume-weighted average price. Aegis estimates it from each five-minute candle’s high, low and close, giving more weight to candles with higher volume. |
| **Cumulative volume delta** | The number of contracts bought aggressively minus those sold aggressively since the window opened. This needs trades classified by side. |
| **Book imbalance** | The difference between displayed bid and ask quantities divided by their sum. Positive means more contracts on the bid side. |
| **Order block** | The range of the last opposite candle before a confirmed break. Blue marks the range. A return means price came back to it. The candles cannot tell us who traded. |
| **Zone edge (Z)** | The edge of the blue band nearest the breakout. It is the upper edge for an upward break and the lower edge for a downward break. |
| **Failure level (S1 or R1)** | A five-minute close at least one tick past the far edge ends the block. S1 is below an upward block and R1 is above a downward block. |
| **Repeated highs or lows** | Two confirmed turning points within two ticks of each other. Gold marks the outer price until it is crossed. A line cannot show actual stop orders. |
| **Fresh zone** | A zone price has not come back to yet. Tested means it has been touched once already. |
| **Flat by 15:25 ET** | Every idea closes by 15:25 New York time, just before the session ends. No overnight positions. |
| **News pause** | The bot takes no new ideas from 30 minutes before to 30 minutes after big US news like CPI, jobs or a Fed decision. |
| **Win rate** | The share of closed trades that made money. A high win rate can still lose money if the losses are bigger than the wins. |
| **Profit factor** | Money won divided by money lost. Above 1 means winners outweigh losers; below 1 means the method lost money. |
| **Expectancy** | The average result per trade after costs. Below zero means each trade loses money on average. |
| **n (sample size)** | How many trades a number is based on. Under 30 is too few to judge, so those numbers are shown faded and marked amber. |
| **Likely range** | Where the true value probably sits, given how few trades there are. A wide range means the number could easily be luck. |
| **Costs** | Commission ($1.20 per side per contract) and one tick of slippage on the way in and out. Every result here is after costs. |
| **Slippage** | Getting filled at a slightly worse price than planned. The app charges it on every trade. |
| **Equity** | What the practice account is worth right now, including any open trade. |
| **Open risk** | How much the practice account could lose if every open trade hit its stop. |
| **Drawdown** | How far the account has fallen from its highest point. A $2,000 drawdown locks the practice account until it is reset. |
| **Beat-random test** | The method's trades are compared with thousands of random entries on the same days. If it cannot beat random entries, it has no real edge. |
| **Hasn't beaten chance** | The method was tested on years of data and did no better than random entries. Its ideas are kept as a record, not as advice. |
| **Not tested yet** | Nobody has run the beat-random test on this method yet. Untested is not the same as losing — it just isn't known. |
| **New trades** | Trades the bot recorded live, as the prices arrived. Past replays never count, so a method has to prove itself going forward. |
| **Qualify** | A method earns qualification with a passed history test, a separate confirmation, 60 new trades over 20 trading days, and two weekly reviews. Delayed simulations never count as fresh proof. |
| **Probation** | The earlier qualification account used half risk ($50 per trade) for newly qualified methods. That account is now retired; the single virtual account follows its own fixed limits. |
| **Zone setup and daily flow** | The two kinds of trade ideas. Zone setups are rare returns to strong price areas. Daily flow fades short sharp moves, at most twice a day. |
| **Paused by the breaker** | When a kind of idea loses too often lately, the bot keeps simulating it but hides it from the results until it recovers. |
| **Journal** | Your own trades, typed in or imported from your broker. They stay separate from the bot and are private to you. |

## 14. If something looks wrong

- A warning with "Try again" means a read failed; the screen keeps the last good numbers.
- If prices look old, check the price time and the last learner update on Learn. The time the phone read the figures only tells you when it opened that copy.
- An idea marked "Not resolved yet" is left out of every total until the bot records its end.
- A dash (—) means there is no number yet, not zero.
- An open learner trade marked "~" or "stale" has no fresh price; its result is an estimate.
- Still stuck? Check the bell, then Learn → health. The research drawers on Ideas show every excluded row.

---

*Manual version: matches the app as of 2026-12-28 (Aegis 2.0 · replay, journal, insights and weekly evidence). If the app has changed since, the in-app Guide is the source of truth.*
