# Aegis Futures Lab — instructions for Claude

## Keep the user manual in sync (standing rule)

Three artifacts describe the app to a non-technical trader and MUST stay consistent
with each other and with the app:

1. `app/guide/page.tsx` — the in-app Guide page (source of truth for wording)
2. `docs/USER-MANUAL.md` — the same content as markdown
3. `docs/user-manual.pdf` — generated from the markdown

Whenever a change alters what a user sees or does — a new page, a renamed page, a
changed signal field/status, new tiers or tier rules, a changed daily routine, new
journal/import behavior — update the Guide page AND `docs/USER-MANUAL.md` in the same
commit, regenerate `docs/user-manual.pdf` from the markdown, and bump the "matches the
app as of <date>" line at the bottom of both documents. Purely internal refactors
(no user-visible change) do not require a manual update.

Regenerate the PDF with `node scripts/docs/build-manual-pdf.mjs` (renders the markdown
to a plain A4 print sheet and drives headless Chrome; `KEEP_HTML=1` keeps the
intermediate HTML when the markdown grows a construct the small converter misses).

Writing style for all three: plain trading language, no tech jargon, sentence case,
short sentences. The reader knows trading but not software. Always keep the
"nothing here touches real money / delayed data" warning prominent.

<!-- BEGIN:dev-workflow -->
## Default development workflow (owner, 23 December 2026)

The owner's default for all his software is **Discover → Build → Prove → Release and improve**. The full
method lives in one place, his Notion page [AI Software Development Workflow](https://app.notion.com/p/43db9c8fd93181e9ae32dc5a7791b6fe)
(private). Read it when you can reach it; if you can't, say so in one line and follow this summary.
Where the two differ, the rules in this repository win.

- **Discover.** Find the real problem before the asked-for solution, and say so when there is a better one. For a
  meaningful feature compare a simple, a balanced and an ambitious option, recommend one, and write down what
  success and failure look like. Don't widen the approved scope silently.
- **Build.** Reproduce a bug before fixing its root cause. Make the smallest complete change, with its tests and its
  loading, empty, error and recovery states. Decide routine, reversible things yourself.
- **Prove.** Have a reviewer with fresh context check a meaningful change against the original request and the actual
  diff, then fix and recheck. Record each check as passed, failed, blocked or not run. Never call an unrun check
  passed, and say so when no independent review was possible.
- **Release and improve.** Follow this repository's release rules. Check the live result only where that is allowed.
  Turn a repeated mistake into a test or a rule.
- **Scale it to the risk.** Cosmetic: light. Normal: all four steps. Major: more research, a prototype, a separate
  evaluation. Money, personal data, sign-in, permissions and database migrations: the strictest checks here, and the
  owner's authorisation where these rules ask for it.
- **Report** meaningful work briefly: what changed and why this way, improvements noticed, what was independently
  reviewed, checks that passed, what is unverified, ready to merge or not, ready to roll out or not, live status, and
  the next best improvement.

**In this repository:** run `npm test` before every push and keep the user manual in sync.
The research and evidence rules under "Repo facts" always apply.
<!-- END:dev-workflow -->

## Repo facts

- Routes (virtual trading and learning plan, 2026-10-07): five phone tabs — Today `/`
  (`components/today/TodayClient.tsx`), Trades `/trades` + `/trades/[id]`
  (`components/trades/*`), Learn `/brain` (`components/bot/BotClient.tsx` + `LearnSection.tsx`),
  Chart `/markets`, More `/more`. URLs kept their old paths on purpose. `components/nav/links.tsx`
  holds `NAV_LINKS` and `MORE_GROUPS` (Records: Method ideas `/signals`, Results calendar `/review`,
  My journal `/replay` · Help: Guide · Research room: Method research `/brain#research`, Historical
  practice `/brain#history`, Lab, Diagnostics, Data); `MoreClient` finds groups by title, never by
  position. Compare, the legacy dashboard (`/research-history`) and `/brain/history` were removed;
  `next.config.ts` redirects them. SIMPLER SCREENS (2026-11-07, plan
  `docs/superpowers/plans/2026-11-07-free-ai-and-ui-revamp.md`): Today is cards in
  `components/today/TodayCards.tsx` (status, balance, plain-words recap from `lib/plain/recap.ts`,
  latest trades, learning, markets), two columns ≥1100px; Trades rows are `components/trades/TradeRow.tsx`
  fed by `useTrades.ts`; research detail (Trades' activity funnel, Learn's jobs/history/owner/research,
  a trade's saved values) sits in `components/ui/Fold.tsx` folds that render only when opened (and
  open from a matching `#hash`). The account card appears only on Today; `ExperimentCard`,
  `TodayPulse`, `TradeBreakdown` were removed. The phone header has no ET/IST switch (More → Settings).
- EXPERIMENTAL LEARNER (2026-10-07, replaced the never-applied trial account): a virtual-only
  $10,000 account in `lib/experiment/` (outside the research-code hash) that decides on every
  visible, filled idea, simulates its own fills on `bars_5m` (next bar open after the decision,
  stop-first when a bar touches both, gap fills at the open, flat by the session close, no
  invented exits on stale data), gives every decision a one-contract shadow outcome, and learns
  in batches: nightly versioned dataset + rollback monitor, weekly review of ≤3 preregistered
  logistic challengers (`search.ts` grid) with purged walk-forward, session bootstrap, matched
  random control and the adoption floors in `prereg.ts`
  (`docs/research/2026-10-07-experiment-preregistration.md`). v1 is the frozen "take every idea"
  control. Adoption and rollback move ONLY `experiment_pointer` (never `model_registry.deployed`,
  never `paper_*`). Tables `experiment_*` (migration `db/migrations/20261007_experiment_learner.sql`,
  triggers make history append-only/write-once and pointer/status changes need a change row);
  read models `experiment_overview|trades|learning|health`. Runtime: Neon Function `aegisexp`
  (`functions/aegisexp/index.ts`, bundle `node scripts/experiment/bundle-function.mjs`, triggers in
  `scripts/experiment/triggers.json`, auth = Neon's `X-Neon-Trigger-Invocation-Id` header);
  fallback `scripts/experiment/run.ts` via `experiment-fallback.yml`; owner pause/resume/stop/
  new campaign via `experiment-control.yml` (no reset, lifetime totals keep old losses).
  `scripts/experiment/synthetic-run.ts` is the reproducible synthetic proof (memory, or a
  throwaway Neon branch with `--store pg`; it refuses the production endpoint). The learner is
  evidence collection, not a qualification path: it never edits standing or the promotion gate.
  Applying a migration: `tsx scripts/experiment/apply-migration.ts <file>` (one transaction; the
  Neon MCP statement splitter breaks dollar-quoted trigger bodies). New tables/views are invisible
  to the browser (404) until the Data API schema cache is refreshed:
  `PATCH https://console.neon.tech/api/v2/projects/floral-cell-79900814/branches/br-small-mode-b3y8iq6w/data-api/neondb`
  with body `{}` (or `neon data-api refresh-schema --database neondb`).
  Redeploying the function after a change to `lib/experiment` (Vercel does NOT deploy it):
  `node scripts/experiment/bundle-function.mjs`, then POST `dist/functions/aegisexp.zip` as
  multipart field `zip` (plus `runtime=nodejs24`, `environment={"AEGIS_CODE_SHA":"<sha>",
  "AEGIS_EXPERIMENT_LINEAGE":"learner"}`) to
  `https://console.neon.tech/api/v2/projects/floral-cell-79900814/branches/br-small-mode-b3y8iq6w/functions/aegisexp/deployments`
  with `Authorization: Bearer $NEON_API_KEY`. Invocation URL:
  `https://br-small-mode-b3y8iq6w-aegisexp.compute.c-4.ap-southeast-1.aws.neon.tech/health`.
- RULE AMENDMENTS (2026-10-07): a running campaign's `experiments.prereg` is write-once, so a
  correction is an amendment — declared in `AMENDMENTS` (`lib/experiment/prereg.ts`) and in force
  only once a `rules_amended` change row records it; it may touch the LIFECYCLE only, applies to
  challengers registered after the record, and a recorded amendment the code does not declare (or
  whose rules differ) stops the review. Amendment 1 (`exp-amend-2026-10-07-lifecycle`, migration
  `db/migrations/20261007_experiment_lifecycle_amendment.sql`): 52-week horizon, only inconclusive
  reviews with ≥150 out-of-sample outcomes count toward the 6-in-a-row retirement, at most 3
  native challengers shadowing at once. Learner-1's frozen v1 rules hash `50c2fd5d…4105` is pinned
  by `tests/experiment-amendment.test.ts`; new campaigns use `exp-prereg-2026-10-07-v2` (same
  floors, this lifecycle built in). Never edit `PREREG_2026_10_07`.
- ENGINE CLOCK (2026-11-06, `docs/ENGINE-CLOCK.md`): since 2026-11-02 GitHub fires this repo's
  schedules only every 4-8 h (engine 70-93 runs/weekday → 2-4). Neon Function `aegisclock`
  (`functions/aegisclock`, `lib/clock/handler.ts`, bundle `node scripts/clock/bundle.mjs` — 3 KB,
  deployable via the Neon MCP `deploy_function` base64 zip) calls GitHub `workflow_dispatch` for
  `signal-engine.yml` at :06/:21/:36/:51 (one DB wake with the learner's :07 tick; Neon Free = 100
  CU-h/month). Its GitHub key is the Actions secret `ENGINE_DISPATCH_TOKEN`, copied each engine run
  by `scripts/clock/sync-token.ts` into `aegis_private.engine_clock_token` (owner-only; "off"
  clears it). Every attempt is logged publicly in `engine_clock` (never the key); the watchdog and
  Today's timer line (`lib/plain/timer.ts`) read it. Triggers in `scripts/clock/triggers.json`;
  since the v3 handover (2026-11-06) its learn (06:50 UTC Tue-Sat) and review (07:05 UTC Sun)
  triggers are enabled and dispatch `experiment-fallback.yml`, and the learner ticks inside
  `signal-engine.yml` right after publish. Migration
  `db/migrations/20261106_engine_clock.sql`. `run.ts --if-stale` now counts any runner's runs.
- LEARNER v3 RULES (2026-11-06, `docs/research/2026-11-06-learner-v3-preregistration.md`):
  `PREREG_V3`/`EXP_RISK_V3` (= `CAMPAIGN_RULES`/`CAMPAIGN_RISK`, what NEW campaigns register;
  running ones keep theirs via `rulesFor`/`riskFor`). v3 decides paused methods' ideas too
  (`sourcePaused`; `publish.ts` now publishes them, v1/v2 still filter them out), allows ONE
  contract up to $150 when $100 buys none, and labels delayed-market decisions processed within
  2 h "prospective" (v2 labelled all "replay", so adoption was impossible). Pinned by
  `tests/experiment-v3-rules.test.ts`. The Neon learner `aegisexp` is build `f194c9a` and knows
  v1/v2 only; the handover is DONE (2026-11-06): `db/migrations/20261106_learner_v3_runner_fence.sql`
  is applied (it refuses that build's runs for v3 campaigns), all `aegisexp` triggers are disabled,
  and campaign 3 (`learner-3`) runs the v3 rules.
- ZERO-COST AI (2026-11-06): every OpenAI call reads its key through `paidAiKey()`
  (`lib/ai-cost/paid-ai.ts`), which returns it only with the server env `AEGIS_ALLOW_PAID_AI=true`.
  `tests/ai-zero-cost.test.ts` fails if any code reads `process.env.OPENAI_API_SECRET` directly.
- FREE AI HELPER (2026-11-07, `docs/AI-HELPER.md`): NVIDIA's free OpenAI-compatible API
  (`lib/ai-free/`), key from `NVIDIA_API_KEY` (or any env value starting `nvapi-`; only the NAME is
  ever reported), model chain Kimi K3.1 Pro → Kimi K2.6 → DeepSeek V4.1 Flash → Nemotron 3 Ultra →
  Gemma 4 with a 6-hour "not found" memory and a shared MODEL HEALTH record (`lib/ai-free/health.ts`,
  table `ai_model_health`): a model failing in a row rests 15 min, doubling to at most 6 h; DeepSeek is
  on PROBATION (no chain asks it until it has answered once: on 2026-11-06 it 502'd after ~30 s);
  `AEGIS_FREE_AI=off` switches it off. On 2026-11-06 the owner's key got 404 for
  both Kimi models (K3.1 Pro playground-only, K2.6 "not found for account"). The AI SECOND OPINION
  (`lib/ai-judge/`, preregistration `docs/research/2026-11-07-ai-second-opinion-preregistration.md`,
  hash pinned) judges each active-campaign learner decision from facts at its `info_cutoff` only,
  write-once per (study, decision), never trades, and is scored on the learner's one-contract
  outcomes vs take-all, matched random and no-trade (looks at 60 and 150 resolved). One study per
  model: `ai-judge-nemotron-ultra-v1` active; `ai-judge-kimi-k3.1-pro-v1` and
  `ai-judge-deepseek-v4.1-flash-v1` (addendum `docs/research/2026-11-07-ai-second-opinion-deepseek-addendum.md`,
  migration `db/migrations/20261107_ai_deepseek.sql`, same frozen rules) wait and activate on their first
  answer to the six-hourly probe; a study whose model rests is not asked (nothing claimed). Coach notes (`lib/ai-coach/`) are number-checked. NVIDIA's trial terms (evaluation
  only; no sharing generated text; may use inputs) ⇒ AI TEXT IS OWNER-ONLY (`/api/ai/owner`,
  `/api/ai/research`); the public `/api/ai/scoreboard` is numbers only; screens use
  `components/ai/AiProvider.tsx` + `AiViews.tsx`, words in `lib/plain/ai.ts`. `POST /api/ai/run` is
  called by the `ai-helper` job in `signal-engine.yml` with a GitHub OIDC token
  (`lib/ai-auth/github-oidc.ts`: repo, main, that workflow file) — no shared secret. Tables
  `ai_judge_studies|ai_judge_calls|ai_looks|ai_notes|ai_hypotheses` (migration
  `db/migrations/20261107_ai_helper.sql`, RLS on, no browser grants, `aegis_ai` least privilege; a final
  answer needs a claim and must land within 2 h of its decision; TRUNCATE refused; `aegis_ai_app` has a
  10 s statement timeout). Looks are FROZEN: a look's window is a prefix of decisions in recorded order,
  waits while any call in it is open, and is stored once in `ai_looks` (the scoreboard shows the stored
  verdict). AI RESEARCH IDEAS (`lib/ai-ideas/`, preregistration
  `docs/research/2026-11-07-ai-ideas-preregistration.md`): at most weekly, ≤3 concurrent skip rules in a
  whitelisted DSL (`dsl.ts`; learner features only), proposed from a facts table our code builds, tested
  ONLY on decisions recorded after the proposal with stricter looks (99.5%/98.5%); a pass is eligibility
  for a future campaign, never automatic. Every NVIDIA call streams (its gateway 502s non-streamed
  answers past ~30 s); `chat()` takes an absolute deadline. `GET /api/ai/status` reports key/model/DB
  without calling a model.
- CLAUDE SKILLS (2026-11-12): `.claude/skills/trader-*` are ten day-trading skills from
  github.com/Jakeschincariol/day-trader-skill (MIT, commit `3d0f4ef`; see `.claude/skills/README.md`).
  They are agent helpers, not app code: nothing in the engine, learner, site or research-code hash
  reads them, and their working folder `trader/` is git-ignored. `trader-broker` (real broker orders)
  is deliberately NOT installed. They are built for US stocks; an idea they surface is unmeasured and
  goes through `/diagnostics` and the promotion gate, never straight to a tier. The time machine skill's
  method is ported into the app (TIME MACHINE below).
- DAY TRADER ORB (2026-11-26, `docs/research/2026-11-26-day-trader-orb.md`): the pack's opening-range rule
  (`trader-entry` + `trader-exit`) is a Lab method, `lib/strategies/day-trader-orb.ts` (`day-trader-orb`):
  15-minute range, first 5-minute close strictly above the high, long only, stop at the range midpoint, 2R,
  last trigger the 15:15 bar (Aegis flattens 15:25), incomplete ranges skipped. Not the refuted `orb`
  (different rule, own id). Listed unmeasured in `research-standing.json`, so the weekly auto-benchmark
  measures it; not in tiers or the shadow lab. Adding it moved the research code hash (pinned). An
  unregistered SQL preview put it at the 97.5th (MES) and 91st (MNQ) percentile vs random, still slightly
  negative avg net R on MES. Tests `tests/day-trader-orb.test.ts`.
- TIME MACHINE (2026-11-12, the app's first use of the day-trader skill pack): every bot trade page
  (`components/trades/TradeDetail.tsx`) has a `#time-machine` Fold (`components/trades/TimeMachine.tsx`) that
  replays the rest of that trade's day 10,000 times (seed 19, mulberry32) from the bot's own delayed `bars_5m`
  at the same time of day (±2 bars) on the latest 59 full days BEFORE the trade's NY date, with the learner's
  rules (stop first, touch-both = stop, gap through the stop fills at the open, flat 15:25 ET), plus the same
  bracket on each past day's real bars. Engine `lib/timemachine/` (pure, OUTSIDE the research-code hash; it
  never feeds a decision), words `lib/plain/timemachine.ts`, tests `tests/timemachine.test.ts`. Window
  02:00-15:25 ET = `inEntryWindow` (pinned); needs ≥20 full days, refuses early-close days. Bars come from
  `/api/archive?...&session=ny`, which reads only each weekday's 01:55-15:25 window in parallel 6-day groups
  (~4 s vs ~13 s for a full read). Odds are before costs; one line adds one contract's commission + slippage
  from `lib/experiment/policy`. It is context, not evidence: it is not a benchmark and moves no standing.
- TIME MACHINE FILTER TEST (2026-11-12, owner chose "evidence first"): preregistration
  `docs/research/2026-11-12-time-machine-filter-preregistration.md`, rules `lib/tm-study/rules.ts`
  (`tm-filter-v1`, hash pinned by `tests/tm-filter-rules.test.ts`). Rule: skip an idea when the time
  machine's average replay R minus one contract's cost R is below zero (entry = the learner's ref_price,
  start = decided_at, idea stop/target); take when it cannot run. Historical test: manual
  `tm-filter-study.yml` → `scripts/tm-study/historical.ts`, regenerates every eligible row of
  `hist-2026-10-07` with `streamIdeas`/`replayIdea` (any outcome mismatch stops it), pool = Databento
  days minus flagged days, ONE look (95% interval, random pct ≥ 95, kept net > 0, skip 10-60%),
  development-exposed. Forward test: `scripts/tm-study/forward.ts` in `signal-engine.yml` after the
  learner tick (best effort), one call per new learner decision within 24 h (DB-enforced), looks at
  60/150 (99/95). Tables `tm_filter_studies|calls|looks` (migration `db/migrations/20261112_tm_filter.sql`,
  write-once triggers, public read). Scoring reuses `lib/ai-ideas/score.ts`. A historical PASS only
  makes it eligible to SHADOW as a learner challenger (learner adoption rules decide); fail/inconclusive
  closes v1's path to trades. Screens: Learn `#tm-filter` (`components/tmfilter/TmFilterSection.tsx`,
  words `lib/plain/tmfilter.ts`), a line on each trade's time machine card, More → Research room.
  RESULT (2026-11-12, `docs/research/2026-11-12-time-machine-filter-result.md`): all 1,897 rows regenerated
  and matched; historical look INCONCLUSIVE (delta +$2.29/idea [0.38, 4.19] but 0.7th pct vs random skips,
  kept −$4,512, skip 62.7%). The 132 ideas it approved lost −$12.70/idea vs −$3.65 for those it skipped:
  it only loses less by skipping most of a losing stream. v1 is NOT shadow-eligible; the forward test runs
  for information. Do not invert or tune it on these rows (post-hoc); a new idea needs a new version.
- Market quotes: `app/api/market` uses yesterday's settle (`lib/data/daily-change.ts`), not
  Yahoo's 5-day `chartPreviousClose`, so the "% today" figures are daily changes.
- The watchdog (`scripts/engine/watchdog.mjs`) also checks the learner: label `watchdog-learner`
  fires when no ok tick for 90 min inside the futures week or the last two ticks errored
  (`findLearnerProblems`, pinned by `tests/experiment-watchdog.test.ts`).
- HISTORICAL STUDY (2026-10-07, `lib/history/`, outside the research-code hash): a separate,
  registered replay of the Databento MES/MNQ archive (2019-05-06 → 2026-09-23) through the
  learner's own `stepTick` + execution simulator, decided at modelled observation times (frozen
  measured delay). Rules in `lib/history/rules.ts` (`HIST_RULES`, version `hist-study-2026-10-07`),
  write-up `docs/research/2026-10-07-historical-study-preregistration.md`. Stages, each idempotent:
  `register` (manifest + 3 seeded trials, write-once) → `replay` (one symbol-month per chunk,
  checkpointed, 5-min jobs, 30 active min total, quota pause) → `study` (60/20/20 session split,
  fold-coverage rule, controls, ONE final look, labelled development-exposed) → `shadow` (copies a
  pass/inconclusive candidate into the live experiment as a SHADOWING version via
  `importShadowCandidate` — no ledger, pointer or balance change). Run ONLY through the manual
  `historical-study.yml` workflow (`npx tsx scripts/history/run.ts <stage>` locally would hit
  production). Tables `history_*` are private (RLS on, no grants); the browser reads the
  `history_overview` totals view (Learn → `#history`, `components/history/HistorySection.tsx`,
  words in `lib/plain/history.ts`). `lib/history` must never be imported by the function bundle
  (it imports `scripts/engine/context.ts`); `tests/experiment-isolation.test.ts` pins that.
  Campaign rules are now looked up by version (`rulesFor`, `PREREG_VERSIONS`); an imported
  candidate's lifecycle comes from `IMPORTED_LIFECYCLES` (pinned equal to
  `HIST_RULES.importedLifecycle`). Open question in the ledger: the Data page shows raw Databento
  bars publicly; licence scope unverified. RESULT (2026-10-07): replay 178/178 months, 1,897
  eligible rows; all 3 trials passed fold coverage; the selected filter FAILED its one final look
  (net −$8.76/idea, 48.8th pct vs random, p95 drawdown $4,617) — it only loses less than
  take-every-idea by skipping losers. Not shadow-eligible; nothing entered the live experiment.
  This study version is closed (its final period is used); a new search needs a new version.
- `self-heal.yml` is MANUAL ONLY since 2026-10-07 (zero-cost autonomous mode; pinned by
  `tests/experiment-isolation.test.ts`). The learner's function bundle refuses Databento,
  Anthropic, the Yahoo fetcher and Telegram modules.
- Plain-language layer: every jargon word on screen goes through `<Term k=…>`
  (`components/ui/Glossary.tsx`) backed by `lib/glossary.ts`, which also renders the Guide's
  word list and must match `docs/USER-MANUAL.md` word for word (tests/plain-language pins it).
  Research numbers sit behind `components/ui/ShowNumbers.tsx`. Idea cards
  (`components/signals/IdeaCard.tsx`) always carry their method's standing badge
  (`lib/plain/idea.ts`). Sentences and verdicts live in `lib/plain/`.
- RESEARCH CODE HASH: `scripts/engine/research-code.ts` hashes `lib/strategies`, `lib/backtest`,
  `lib/costs`, `lib/indicators`, `lib/time`, `lib/market`, `lib/validation`,
  `lib/paper/policy.ts`, `lib/types.ts`, `regime.ts`, `research-observer.ts`,
  `paper-broker.ts`. Editing any of them restarts forward evidence and pauses releases.
  `tests/research-code-pin.test.ts` pins the hash — UI copy goes in `lib/plain/`, never in a
  hashed folder, and a deliberate research-code revision updates the pin in its own commit. The hash
  must be identical on Windows and Linux (paths are normalised before sorting; until
  2026-10-03 they were not, and a Windows-run measurement never matched the Linux engine's
  forward evidence). Run research measurements in CI (`registered-research-v2`), not locally.
- Stale open rows: `run-live.ts` reconciles `triggered`/`pending` rows older than the 7-day
  mirror window (`lib/engine/stale-open.ts`), and the screens never show a row past its
  session's flatten time as OPEN (`lib/signals/open-state.ts`). Best-effort engine parts
  write `component_failed[<part>]` into the heartbeat (`lib/engine/markers.ts`); the
  watchdog's `watchdog-components` check alerts when one fails twice in a row.
- Weekly self-research: `.github/workflows/weekly-benchmark.yml` runs
  `scripts/diag/auto-benchmark.ts`, which measures ONE unmeasured method per run against
  matched random entries (preregistered `research_trials` row, append-only
  `research_baselines` row, issue + Telegram, Bot activity). Decision rule:
  `lib/research/auto-benchmark.ts`. It never promotes and never edits standing — a person
  moves a method in `lib/strategies/research-standing.json` (unhashed, so moving one does
  not restart forward evidence). Each method is measured once per research-code hash.
  2026-11-12: all four classics were measured (ema-cross 10-11, orb 10-18, vwap-reversion 10-25,
  bollinger-breakout 11-01, all `no-edge`) and the owner moved them to `refuted`; nothing is
  `unmeasured` now, so weekly runs are quiet until a new method or research-code revision arrives. 2026-11-26: `day-trader-orb` added as unmeasured.
- Never run `scripts/engine/run-live.ts` locally: `.env.local` points at production Neon and
  there is no dry-run mode.
- Times on screen follow a global ET/IST switch (`components/providers/ZoneProvider.tsx`,
  `lib/time/zones.ts`), persisted per device and defaulting to IST for Asia/Kolkata
  browsers. Two things stay ET on purpose: signals group by New York trading day
  (`nyMeta().dateKey`), and journal entry times are typed in ET to match the chart.
  Fixed session rules print both clocks via `etTimeLabel`/`etWindowLabel`, computed from
  the current US DST state — never hardcode the 9h30m gap (`tests/zones.test.ts` pins
  both halves of the year).
- The engine's live tier configuration lives in `scripts/engine/tiers.ts`; the
  scheduled runner is `scripts/engine/run-live.ts` (GitHub Actions,
  `.github/workflows/signal-engine.yml`, Node 22 required). `EXECUTION` is
  DERIVED from `lib/costs/` rather than hardcoded. Its scalars are still
  `{cost: 2.4, slippage: 0.25}` — `REALISTIC_MODEL` carries the same $1.20/side
  and the same one tick as `LEGACY_MODEL`. What changed on 2026-08-17 is where
  and how often they are charged: `EXECUTION` now also carries
  `minStopPoints: 2.0`, `restingLimitOrders: true` and a REALISTIC
  `FrictionSpec` (both sides slipped, 1.5x at the session edges, gapped stops
  filled at the open, one exit's slippage inside the sizing risk).
  `tests/costs.test.ts` pins the scalars AND the corrections, so dropping one
  silently reverts the live engine to the book Phase 1 refuted while the
  published figures keep describing the corrected one.
- Every behaviour-changing correction is a PARAM WHOSE DEFAULT IS LEGACY, and
  the live config opts in. `ExecutionConfig`: `minStopPoints`,
  `restingLimitOrders`, `friction`. zone-v5: `causalBlocked80`,
  `sessionAnchoredFrames`, `globexDailyRoll`. rsi-reversion:
  `requireContiguous`. That split is what lets the golden parity oracle stay
  green while live behaviour moves — never change a default to fix a bug.
- All three live streams are REFUTED and the evidence is in
  `docs/research/2026-07-31-phase1-findings.md`, RE-MEASURED on the corrected
  engine in `docs/research/2026-08-17-remeasurement.md`: 0 of 17 symbol-years beat
  matched random entries, on either engine. Two claims from the first run are
  WITHDRAWN by the second and should not be repeated: tier A is NOT
  anti-predictive (percentile 0.0 → 37.2 once impossible fills are removed — 63%
  of its 1,180 trades could not have been taken), and MNQ is NOT break-even gross
  (+$214 → −$19,286 once gapped stops stop filling at a price that never traded,
  so the entries lose before costs too). Do not tune them — the brief
  in that document forbids optimising a signal that does not beat a coin flip, and
  the losing baseline in `research_baselines` is the control for everything after.
  New ideas go through `/diagnostics` and the promotion gate
  (`lib/validation/promotionGate.ts`), never straight to a tier.
- A FOURTH thing is refuted, and it is a candidate rather than a stream:
  gold-silver-zone, measured 2026-08-21 in
  `docs/research/2026-08-21-gold-benchmark.md`. 0 of 9 symbol-years beat
  matched random entries; the full sample sits at the 53.8th percentile on
  1,782 trades. It is NOT anti-predictive (no cell below the 5th) and NOT a
  costs story (gross −$15,056), and the rho 0.735 correlation premise still
  holds — what fails is the inference built on it. It was measured WITHOUT
  being promoted, by `scripts/diag/gold-benchmark.ts`, because a candidate
  that must reach a tier before it can be benchmarked makes the gate
  unfalsifiable. Same rule as the other three: do not tune it.
- Strategy standing is a THREE-state fact in `lib/strategies/registry.ts`:
  `standingOf(id)` returns measured | unmeasured | refuted, and the Lab, the
  idea-card badges (`lib/plain/idea.ts`) and the Ideas verdict all read it. UNMEASURED is amber and REFUTED is red on
  purpose — "nobody has looked" and "we looked, and it is a coin flip" are
  different claims. Before this landed, `isHypothesis` was called
  "load-bearing for the UI" while only tests ever read it.
- A strategy DECLARES the feeds it runs on (`Strategy.feeds`, absent meaning
  the legacy `["MES","MNQ"]`); the UI asks rather than hardcoding the pair.
  `tradableFeedsFor()` derives `ExecutionConfig.tradableSymbols` from
  `ContractSpec.tradable`, so the engine guard cannot disagree with the table
  that role-locks silver to confirmation.
- Visual work follows `docs/design-language.md` — derived from the code, not
  invented. Two rules there are honesty rules, not style: insufficient evidence
  renders AMBER (never red — too little data is not a loss), and no rate renders
  without its `n`.
- Golden parity tests (`tests/*-parity.test.ts`) pin zone-v5 to a legacy oracle:
  behavior changes must be gated behind new params whose defaults preserve legacy
  behavior. Run `npm test` before every push.
- Neon project `floral-cell-79900814` is the active Aegis backend. Its schema,
  indexes, triggers and Data API policies are in `db/neon-schema.sql`. The browser
  reads public data through Neon Data API and uses Neon Auth for owner-scoped
  `journal_entries`; the engine uses a pooled PostgreSQL URL in the GitHub secret
  `NEON_DATABASE_URL`. Keep the URL server-side. The old Supabase project
  `bizgcoljagsnytrnaicr` is a paused migration source. Its historical migrations
  remain under `supabase/migrations/`; do not apply them to Neon. Check the live
  Neon schema against `db/neon-schema.sql` before trusting a rebuild.
- Research tables (`research_baselines`, `research_trials`, `signal_excursion`) are
  guarded by TRIGGERS, not policies, and the distinction is deliberate: the engine
  writes over a privileged database connection, which bypasses RLS. A policy saying "nobody may
  edit this" would be no protection against the only writer that exists. Baselines
  are append-only; a trial's hypothesis/prediction/decision_rule and its recorded
  outcome are write-once.
- Public production URL: https://aegis-futures-lab-khaki.vercel.app (Vercel
  auto-deploys main).
- The parent "AI trading" folder outside this repo is a stale mirror — never edit it.

<!-- BEGIN:browserstack -->
## Cross-browser and real-device testing (BrowserStack)

BrowserStack (Janmejay's GitHub Student Pack licence) is available for this project. Use it after UI, CSS, layout, PWA or mobile changes to check the real browsers and phones that local Chromium can't show - Safari on iPhone, Chrome on Android, Edge and Firefox on Windows.

- **Coding agents (Claude Code, Codex, Cursor):** `.mcp.json` registers BrowserStack's official remote MCP server as `browserstack` (one-time `/mcp` sign-in). Codex: `codex mcp add browserstack --url https://mcp.browserstack.com/mcp`, then `codex mcp login browserstack`.
- **Agents that drive Chrome (Cowork / Claude in Chrome):** Janmejay's Chrome has the BrowserStack extension installed and is signed in - use https://live.browserstack.com/dashboard.
- How-to, default device set, localhost testing and troubleshooting: [docs/BROWSERSTACK.md](docs/BROWSERSTACK.md).
- Never a blocker: if BrowserStack isn't available (no sign-in, plan limit, network), say so in your summary and carry on.
<!-- END:browserstack -->
