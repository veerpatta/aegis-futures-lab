# Aegis paper scheduler handoff

This is an inactive release candidate. It targets two private scheduled Workers named
`aegis-paper-engine` and `aegis-paper-watchdog`. Leave the existing
`aegis-futures-lab` frontend, domains, routes, bindings and account limits alone.
Only the existing delayed MES and MNQ paper pipeline is in scope. No order endpoint,
broker, paid feed, AI inference or journal access is needed.

## Discover

The inspected base is `5280bce0c435438971743c79f0a60c57cd4e0169`. The Neon clock asks
GitHub to dispatch a workflow. Billing can prevent the runner from doing any work
after GitHub accepts that request. In incident 101 a 23:02 UTC dispatch on December 23
followed a 22:06 heartbeat. Recovery was at 03:07 on December 24. In digest 102,
398 attempts and zero errors coexisted with a watchdog issue. These historical facts
are supplied fixtures. The reconstruction tests are synthetic, including the positions
of missing and duplicate attempts in the digest example.

Preserve the intended Neon slots. In UTC, Monday through Friday use minutes
06, 21, 36 and 51 from 05 through 21 inclusive. Use minute 06 for hours 00–04
and 22–23 and Sunday hours 22–23. There are 377 scheduled engine events per full week.
The independent monitor runs four minutes after each. Named weekdays avoid the
GitHub and Cloudflare numeric weekday difference. The existing New York session
code handles DST and rolls at 18:00 ET. The checked calendar covers 2026 and 2027.
Reconfirm exchange hours near holidays and extend the calendar before 2028.

## Build and decisions

| Choice | Decision and reason |
| --- | --- |
| Dispatch GitHub from a new timer | Rejected. An accepted dispatch left the runner failure unresolved. |
| Add timers and secrets to the frontend | Rejected. It couples the dashboard to the writer and would expand its permissions. |
| Containers or Workflows | Deferred. The native Worker fixture fits the local tests and preserves one transaction. Containers have separate resource billing. Retrying individual steps would need durable cross-step coordination. |
| Cloudflare Cron and PostgreSQL | Selected. A native Worker uses the repository's node-postgres transport with the workerd socket export, one bounded pool per event and verified TLS. The independent monitor has a separate login, schedule and delivery path. |
| Reimplement strategies or replay missing slots | Rejected. Reuse the same source, model, filters, tick, registered delayed-clock rules, forward study and lab. Build the pinned research fingerprint from disk before bundling. Never walk the repository on the Worker. |

The clock event and the actual start and finish remain separate. A fresh attempt
is durable before running the source. The database checks the build, active time,
isolated login, lock and unique committed slot. A transaction marker binds source
writes to a claim. Rollback and transfer wait for in-flight transactions. The old job
cannot get this identity by setting an environment flag. Remove old privileged
credentials as well. A database administrator can change DDL and defeat any trigger.

An expired event (ten minutes), an older replay or a duplicate cannot advance the
account. One repeatable-read transaction publishes the exact inserted heartbeat,
checks both archived bar boundaries, processes the existing learner, compares its
stored cursor and batch, runs the forward study and the isolated paper lab, then
records the receipt. Alerts are buffered until commit. A failed core transaction
rolls back completely. An unknown commit response cannot overwrite a saved receipt.
The delayed-clock learner processes its registered backlog at the next genuine
slot. Stale and missing feeds fail closed when prices are expected. A full holiday
writes the source's skip heartbeat and ends before publishing or advancing the
learner. No prior batch gets credit. An intentionally stopped campaign with no open
positions permits source updates and a verified skip. A stopped campaign is never
started by this job.

Forward failure rolls back that component and marks the receipt unhealthy. The
completed paper tick survives, as in the old best-effort study. Lab or research
component failures on consecutive checks also alert. No stale trigger or replay
resets the alert. New market work must reach the eligible cursor, with no backlog,
and finish its forward pass. Market closures cannot close an existing incident.
The monitor reads a private view joining engine, batch, learner and receipt, plus
stream silence and stuck-position metadata. Telegram delivery must acknowledge
the message. A database outage takes the independent notification path. Delivery
after a lost acknowledgement can repeat. A provider-wide outage can affect both
Workers, so keep an external operator check on the monitor's own last checked time.

## Prove locally

Use an unmodified checkout, Node 22 and the checked-in .npmrc. The existing
production CLI must never be run locally. All proof data is generated in memory or
in a disposable local PostgreSQL cluster. The production entry points omit the
fixture. The optional proof tools below are for Linux x64 only. Use a private
writable directory outside the repository and no secrets.

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npm run test:e2e
npm run scheduler:build
npx tsx scheduler/proof/review.ts
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts --no-audit --no-fund @embedded-postgres/linux-x64@17.12.0-beta.19 miniflare@4.20260730.0
node "$tools/node_modules/@embedded-postgres/linux-x64/scripts/hydrate-symlinks.js"
env -i PATH="$PATH" HOME="$tools" AEGIS_PROOF_TOOLS="$tools" node_modules/.bin/tsx scheduler/proof/local.ts
```

Use the installed Playwright Chromium revision or install it before the browser
suite. The proof cluster binds one ephemeral loopback port for the synthetic
writer only. The administrator uses a private Unix socket. The test creates
its own roles, mock auth and database, applies the repository schema and the
listed follow-up migrations, then stops that cluster. Fixture files remain under
ignored scheduler/dist. Package only the named production modules. No secrets
are read, no real APIs are contacted, and no GitHub job is started.

The proof drives genuine engine queries through pg-cloudflare on loopback.
The harness freezes the market time at 2026-12-23 14:06 UTC and substitutes a
local feed. It replays the same two synthetic histories three times each, with
a cold archive, due decisions and forward calls. Each benchmark transaction
rolls back. The separate crash and concurrency case commits to the disposable
database. It uses DB wall time for the fence and projects elapsed timestamps
onto a fixed UTC slot for reconciliation. The independent source oracle checks
protected trees, exact simulation and study sections, and built dependency
boundaries against the base commit. See the attached raw proof logs for
measurements. This is automated review. A separate release reviewer still needs
to verify the target, account limits and live schema.

## Capacity and gates

[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Cron syntax](https://developers.cloudflare.com/workers/configuration/cron-triggers/),
[scheduled time](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/)
and [socket TLS](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/)
were checked for this candidate. Free has 10 ms of CPU per invocation, 128 MB
per isolate and five Cron Triggers. Six timers and the measured workload rule
it out. Paid has the same memory limit, 10,000 subrequests and six concurrent
outgoing connections. The published sub-hour CPU default is 30 seconds,
configurable to 300 seconds. Hourly Cron has a separate 900-second CPU ceiling.
Use 10,000 ms for the engine and 500 ms for the monitor as configured budgets.
Do not treat them as hard account caps, especially for hourly runs.

A 31-day upper bound is 1,735 engine attempts and 1,735 watchdog checks before
duplicate delivery. At both configured budgets that is 18,217,500 CPU ms and
3,470 invocations. At 4,000 ms per engine plus 500 ms per monitor the projection
is 7,807,500 CPU ms. Allow margin for variance and duplicates. Workers Paid has
a $5 monthly minimum, 10 million requests and 30 million CPU ms shared across
the account. Overage is $0.30 per million requests and $0.02 per million CPU ms.
The owner independently verified Paid. Reserve actual remaining capacity before
activation. A zero incremental bill is conditional on shared headroom. Use the
account dashboard's more conservative trigger count and confirm six slots free.
Do not change spending settings or activate additional products.

On a 0.25 CU database, an illustrative nine awake minutes per pair with a
five-minute suspend window would consume 65.1 CU-hours in that month before
other database activity, additional compute and timing variance. Confirm actual
suspend settings, compute, storage and transfer headroom with the owner. The
local timings measure Linux workerd process CPU in clock ticks. The sampled V8
figures include embedder and backing storage. Whole-process RSS includes
Miniflare and supporting isolates. Neither measure guarantees a production
quota result. Block release on unexpected memory pressure, inadequate headroom,
wrong region or role, missing bindings or unverified fence behavior.

## Release by the authorized operator only

1. Verify the exact base, candidate commit and SHA256 manifest in a clean private
   checkout. Build only the audited revision. Dirty builds are stamped unreleased.
   Check the intended account, six triggers, existing budgets, network reachability
   and the two new names. Leave automatic frontend builds and GitHub CI out of
   the release route. Record the existing runner, role privileges, jobs and
   trigger states before changes. Verify a recoverable database checkpoint.
2. Compare live schema and trigger definitions with the migration prerequisites.
   In particular verify the paper lab, forward study, v3 learner and delayed-clock
   tables and the experiment trigger constraint. Test the exact migration on a
   disposable schema first. With migration authorization, apply
   `db/migrations/20261228_cloudflare_scheduler.sql` once with a transaction-aware
   client. It starts in legacy mode with NOLOGIN roles. Do not apply the bundled
   schema or fixture setup to production. Provision independent login access
   securely for the two restricted roles only, with no inherited roles or DDL
   rights. Confirm session_user, TLS and row policies through the pooled endpoint.
3. Deploy the default disabled configurations to the two new Workers. Store
   DATABASE_URL separately per Worker with its matching login (aegis_scheduler or
   aegis_watchdog). Supply TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID as private
   bindings on both. Verify the destination through an approved test. No GitHub
   credential, paid API key or account-wide token belongs in a Worker. Carry over
   BOT_POLICY_FREEZE explicitly as 0 or 1. Confirm AI_SHADOW_CAPTURE_ENABLED,
   AI_SHADOW_STUDY_ID and AEGIS_PAPER_LAB against the approved flags. Only the
   preregistered local capture is included. GitHub OIDC and the guarded AI route
   remain unchanged. Optional AI inference stays inactive without its own
   authorized runner.
4. Retire and drain all old engine and watchdog jobs including queued reruns,
   external dispatchers, the three Neon engine triggers and both old learner tick
   triggers. Remove the tick cron in experiment-fallback. Confirm the manual
   legacy switch is unset. Preserve unrelated learn, review and nightly routes.
   Remove legacy access to the privileged writer credential without breaking
   unrelated workloads. Never bulk apply either legacy trigger template. Move
   scheduler_control to paused and verify old writes fail. Then deploy the
   scheduled configurations while the database remains paused. Allow up to
   15 minutes for propagation. Hold release if an old writer remains.
5. After the staged checks, set mode to cloudflare, build to the exact 40-hex
   revision and active_from to a future intended UTC slot in one controlled
   update. Use the SQL below with psql variables bound from the reviewed release.
   Require exactly one returned row. Watch at least two natural open-market
   slots and an hourly boundary. Validate both symbol watermarks, stored
   publication, learner id, cursor, backlog, forward and lab, monitor heartbeat,
   zero duplicate writes, CPU and heap. Check alert delivery and recovery.
   The pre-existing frontend timer wording still assumes GitHub. Use this
   verified report as the release authority and retire misleading setup copy
   in a separately reviewed frontend change. Do not create a GitHub key.

```sh
REV="$(git rev-parse HEAD)"
test -z "$(git status --porcelain)" && npm run scheduler:build && npx tsx scheduler/proof/review.ts
wrangler deploy --config scheduler/wrangler.engine.json
wrangler deploy --config scheduler/wrangler.watchdog.json
# Only after restricted bindings, retirement, pause and release checks above.
wrangler deploy --config scheduler/wrangler.watchdog.json --env scheduled --var "BUILD_SHA:$REV"
wrangler deploy --config scheduler/wrangler.engine.json --env scheduled --var "BUILD_SHA:$REV" --var "BOT_POLICY_FREEZE:${BOT_POLICY_FREEZE:?}"
```

```sql
UPDATE aegis_private.scheduler_control SET mode='paused'
 WHERE singleton AND mode='legacy' RETURNING mode;
-- After both scheduled versions and role checks are verified.
UPDATE aegis_private.scheduler_control
 SET mode='cloudflare', build=:'rev', active_from=:'first_slot'::timestamptz
 WHERE singleton AND mode='paused' AND :'first_slot'::timestamptz > clock_timestamp()
 RETURNING mode,build,active_from;
SELECT checked,incident FROM aegis_private.scheduler_watch;
```

For a private inclusive range of completed slots, bind AEGIS_WATCH_DATABASE_URL
through the operator's secret store and run
`npx tsx scheduler/report.ts 2026-12-23T22:06:00Z 2026-12-24T03:06:00Z`
with actual post-cutover UTC bounds. Compare intended slots against on-time,
late, replay, failed, expected-skip and missing. The report counts duplicate
deliveries and committed duplicate writes separately. A timer firing alone is
insufficient. Never relabel historical attempts as new forward evidence.

## Rollback

First set scheduler_control.mode to paused from cloudflare and wait for the
in-flight transaction to commit or abort. Deploy both default disabled configs
and verify the trigger lists are empty after propagation. Disable the two new
logins and drain remaining sessions. Preserve all attempts, source history,
learner evidence and constraints. Do not replay the failed slot. If and only if
the legacy runner is available and separately authorized, restore the legacy
credential, change paused to legacy, and enable a single old source of ticks
under AEGIS_LEGACY_ENGINE. Verify one complete receipt before normal monitoring.
If Actions remains billing-blocked, stay paused and alert the owner. Restoring
a dispatch alone is not recovery. Never enable two writer identities together.
