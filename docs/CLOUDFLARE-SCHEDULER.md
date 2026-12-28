# Aegis paper scheduler handoff

This revision authorizes a bounded paper canary only. Its deployed defaults have no triggers. It targets two private scheduled Workers named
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
stream silence and a restricted count of stuck positions. An aggregate over the
underlying tables avoids requiring direct access to the security-invoker health
view's positions. The persistent notice queue commits separately from delivery.
It records Telegram acknowledgement only after an HTTP success and an explicit
positive response. A lost acknowledgement can cause repeat delivery.
Cloudflare log mode records local emissions only. A database outage also emits
an error log without depending on the database. A provider-wide outage can affect both
Workers, so keep an external operator check on the monitor's own last checked time.

## Follow-up decisions

- The operator saw a 09:40 UTC drill on December 28, 2026 with a logged
  scheduled time of 1798450807 seconds. The old module returned success
  without a probe for both +7 s and +7.852 s in a local workerd replay.
  The [scheduled handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/)
  receives Unix milliseconds. Reject invalid units and future times first.
  Use the start of that same UTC minute for the slot and all deadlines.
  The permissible offset is 0 through 59,999 ms. Require the exact cron
  and calendar match. Never derive a slot from the invocation clock.
  The original start and database finish times retain their precision.
  No database migration or trigger change is required for this correction.
- The prior default deployments have no triggers. This is a replacement for the
  unapplied migration, not a second migration on top of it. Stop if any scheduler
  role or object already exists. Never apply both versions.
- No approved Telegram secret is available. Explicitly use workers-logs and
  account Monitors. Keep Telegram as a separate opt-in. No borrowed key,
  additional web endpoint, GitHub identity change or new service is needed.
- Both Workers require the same future UTC start and exclusive end. This build
  has no permanent enable setting. The database independently rejects windows
  over two hours and claims after expiry. Events outside the window return
  before opening a connection. No cron gets silently converted to a different
  slot. The last eligible slot must have all ten minutes available.
- The retired Neon tick also consumed owner requests. The new writer checks one
  queued request after a successful slot claim. A security-definer function
  locks it and rechecks the pinned, unbanned administrator in that transaction.
  No direct access to the queue, user or private owner tables is granted.
  A private transaction record restricts registration inserts to the next
  eligible campaign after an authorized start. The existing rules still check
  the campaign and any unsettled positions. A valid command commits separately
  so a market outage cannot undo an owner pause. The writer then reacquires
  its claim. A conflicting direct status change invalidates a stale tick.
  Manual status changes touch experiments. Starts insert a fresh account.
  Updates to existing account balances remain fenced. Commands queued after
  expiration wait for the next authorized processor.
- Unrelated learning routes are unchanged. Their code was exercised locally
  with the database in Cloudflare mode. GitHub billing can still prevent
  unrelated workflows from starting. Do not describe them as live or migrated.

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
env -i PATH="$PATH" HOME="$tools" AEGIS_PROOF_TOOLS="$tools" node scheduler/proof/entry.cjs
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

A zero Neon suspend_timeout_seconds uses the [plan default](https://neon.com/docs/guides/scale-to-zero-guide).
[Neon Free](https://neon.com/docs/introduction/plans) sleeps after five idle minutes.
At 0.25 CU, nine awake minutes per pair would consume 65.1 CU-hours in a full
31-day month before other usage. A two-hour window permits at most eight new
slots and eight checks. At constant 0.25 CU, even remaining awake throughout
two hours plus five idle minutes would take roughly 0.52 CU-hours, excluding
activity after that interval. Check actual usage before and after each canary.
Public transfer, compute, storage and shared usage are separate gates. The
local timings measure Linux workerd process CPU in clock ticks. The sampled V8
figures include embedder and backing storage. Whole-process RSS includes
Miniflare and supporting isolates. Neither measure guarantees a production
quota result. Block release on unexpected memory pressure, inadequate headroom,
wrong region or role, missing bindings or unverified fence behavior.

## Stage disabled modules

Verify the private account, current main, candidate commit and SHA256 manifest.
Use only the two new names and explicit config paths. Do not deploy the root
frontend config. Confirm six free Cron slots, a recovery point, existing
triggers, role owners, grants, RLS and policies before changes. Reproduce the
build and compare both binaries to the package. Stage both without triggers,
public routes or preview URLs.

```sh
set -eu
REV="$(git rev-parse HEAD)"
test -z "$(git status --porcelain)"
npm run scheduler:build
node_modules/.bin/tsx scheduler/proof/review.ts
wrangler deploy --config scheduler/wrangler.engine.json
wrangler deploy --config scheduler/wrangler.watchdog.json
```

## Verify the alert destination first

Use [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/),
[Monitors](https://developers.cloudflare.com/notifications/monitors/),
[dataset discovery](https://developers.cloudflare.com/analytics/sql-api/datasets/)
and [Observability pricing](https://developers.cloudflare.com/observability/pricing/).
The release operator found Workers Logs in the account monitor picker.
Verify the actual custom field using query preview. Do not substitute an
invocation count for the event filter.

1. In Observability → Alerts → Monitors, verify the existing account-scoped Threshold
   monitor for the Aegis paper watchdog. Select Workers Logs (logs.workersLogs),
   metric COUNT, and combine these three exact filters with AND.

   | Field | Equality value |
   | --- | --- |
   | Worker / scriptName | aegis-paper-watchdog |
   | Log level | error |
   | Structured custom attribute event | aegis_paper_alert |

   Use count greater than 0 over the previous 15 minutes. Evaluate every
   5 minutes if supported, otherwise use Default and verify it is at most
   10 minutes. Use one-hour repeat notifications. Select only Raj's approved
   email destination. Keep existing monitors and account settings intact.
   The account's five monitors are already allocated. Verify recovery in
   Workers Logs at level info with event aegis_paper_recovery and match its
   incident_id to the durable notice and a healthy receipt. No recovery
   email is configured. An alert window aging out is not a verified recovery.

2. Run the following one-slot drill on the watchdog only after the alert
   destination is approved. Choose PROBE_UTC at an actual future watcher
   minute (10/25/40/55 in the daytime, 10 at night) at least 20 minutes away.
   Use the exact format YYYY-MM-DDTHH:MM:00Z. The probe configuration leaves
   ENABLED false. Only its matching event within two minutes of the specified
   minute emits an error with kind probe. Check that slot_utc is precisely
   the target minute. A skipped drill logs aegis_paper_probe_skipped at info
   level with a reason and the provider minute, or null for a rejected time.
   Neither path connects to a database. Use a new future slot for each drill.

```sh
wrangler deploy --config scheduler/wrangler.watchdog.json --env probe \
  --var "PROBE_UTC:${PROBE_UTC:?}"
# After observing the intended drill, restore the no-cron version.
wrangler deploy --config scheduler/wrangler.watchdog.json
```

3. Confirm the probe log, matching count, trigger history and actual receipt
   by Raj at the approved destination. Allow the query window to clear before
   a real canary. Confirm removed triggers after propagation. If delivery or
   entitlement is unverified, keep both Workers disabled. A local emission or
   a successful deploy is insufficient. Neither this builder nor the Worker
   claims delivery by email.
4. Structured records contain event, message, kind, event_id, incident_id
   and slot_utc. Kinds opened, reminder, database, delivery and probe are
   error events. A verified close emits recovered. An ordinary verified
   receipt emits aegis_paper_verified at info level. A single incident ID
   survives repeated bad slots and recovery. Each event ID includes kind
   and slot. Duplicate deliveries for an already checked slot are suppressed.
   Log reminders are limited to one per hour of continuing failure. While
   the database is unavailable, each affected due slot emits a deterministic
   database signal. Duplicate outage logs can share an ID. Verify subsequent
   healthy receipts separately. No database outage can create a durable row
   while that database is unreachable.
5. Head sampling is 1. Account-level sampling or log loss can still occur.
   Keep the database incident and notice records as the durable source.
   Inspect checked, incident, last_notice and pending notices after every
   canary. A log row's emitted_at means the console call returned.
   telegram_ack_at remains null for all log notices. A Telegram-only
   deployment requires ALERT_MODE=telegram plus approved TELEGRAM_BOT_TOKEN
   and TELEGRAM_CHAT_ID on the watchdog. Any pending notices must drain on
   their original channel. No Telegram settings are needed for log mode.
   Engine-specific Telegram messages remain optional and are skipped without
   credentials. The log monitor covers scheduler health only.
6. The default shared retention is seven days. Paid includes 50 GB of
   ingestion and 10 GB-month storage per cycle. An illustrative 4 KiB per
   invocation including metadata across 3,470 events is about 14.2 MB.
   Measure actual enriched logs and other applications before expanding.
   Check the monitor heartbeat independently during the test. A complete
   provider outage may affect both services.

## Authorize a finite canary

1. Compare the live schema with the migration prerequisites. Include the
   existing paper lab, delayed learner, owner queue, private owner mapping,
   Neon Auth user relation and the actual trigger constraint. Verify that
   the migration owner can perform the existing FOR SHARE authorization
   query. Review the restricted registration policies and function grants
   on a disposable schema. Apply only db/migrations/20261228_cloudflare_scheduler.sql
   once with a transaction-aware client and stop on error. It starts in
   legacy mode with two NOLOGIN roles. Do not use a naive semicolon splitter.
2. Provision independent logins without membership or DDL rights for
   aegis_scheduler and aegis_watchdog. Bind each corresponding DATABASE_URL
   using the secure secret channel. Check TLS and session_user on the pooled
   endpoint. Confirm BOT_POLICY_FREEZE (0 or 1), AI_SHADOW_CAPTURE_ENABLED,
   AI_SHADOW_STUDY_ID and AEGIS_PAPER_LAB against approved settings. Keep
   GitHub OIDC and optional inference separate.
3. Drain queued legacy jobs and reruns. Retire the GitHub engine and watchdog
   schedules, the fallback tick, all three Neon engine routes, both legacy
   tick routes and external dispatchers. Keep AEGIS_LEGACY_ENGINE unset.
   Verify privileged prior jobs no longer have writer access. Preserve
   unrelated manual, learn, review and nightly jobs. Never apply an entire
   legacy trigger template. Record before and after states.
4. Pause the database first. Require a single returned row and prove old
   writer rejection. Set START to a future intended engine slot at least
   20 minutes after deployment and END to exactly ten minutes after the last
   intended slot. Include the same seconds and Z suffix as the probe.
   For example a normal weekday from 04:06 to 05:46 UTC covers 04:06,
   05:06, 05:21 and 05:36 plus the four watchdog checks. Choose separate
   bounded windows if needed for representative open-market activity and
   an hourly boundary. Confirm calendar, market status and quotas first.

```sql
UPDATE aegis_private.scheduler_control SET mode='paused'
 WHERE singleton AND mode='legacy' RETURNING mode;
```

```sh
wrangler deploy --config scheduler/wrangler.watchdog.json --env scheduled \
  --var "BUILD_SHA:$REV" --var "CANARY_START:${START:?}" --var "CANARY_END:${END:?}"
wrangler deploy --config scheduler/wrangler.engine.json --env scheduled \
  --var "BUILD_SHA:$REV" --var "CANARY_START:$START" --var "CANARY_END:$END" \
  --var "BOT_POLICY_FREEZE:${BOT_POLICY_FREEZE:?}"
```

5. Verify effective bindings, matching bounds, all six triggers and propagation
   before the start. Activate only through the conditional update below, with
   psql variables rev, first_slot and stop_at matching REV, START and END.
   Require exactly one returned row. If the first slot is missed, stay paused
   and choose a future slot. Do not backfill it.

```sql
UPDATE aegis_private.scheduler_control
 SET mode='cloudflare',build=:'rev',active_from=:'first_slot'::timestamptz,
     active_until=:'stop_at'::timestamptz
 WHERE singleton AND mode='paused' AND :'first_slot'::timestamptz>clock_timestamp()
 RETURNING mode,build,active_from,active_until;
SELECT checked,incident,last_notice FROM aegis_private.scheduler_watch;
SELECT id,incident_id,kind,channel,due,emitted_at,telegram_ack_at
 FROM aegis_private.scheduler_notice ORDER BY due DESC LIMIT 10;
```

6. Use the restricted monitor login via AEGIS_WATCH_DATABASE_URL and run
   `node_modules/.bin/tsx scheduler/report.ts "$START" "$END"` after the window.
   Check on-time, late, replay, failed, expected-skip, missing and duplicate
   writes separately. Verify actual starts, finishes, both symbol watermarks,
   batch, account cursor, backlog, forward and lab results. Confirm zero
   duplicate writes and observe the monitor. The frontend timer still refers
   to GitHub. Use the verified report as the operational source.
7. Record before and after compute, transfer, storage, application traffic,
   CPU and memory. Wait for usage counters to update. Expiry stops new
   database connections and leaves the legacy fence in force. It does not
   modify the control row or delete triggers. Explicitly pause and remove
   both sets of triggers as below. Verify no new attempts after expiry.
   Do not silently renew. Continuous operation needs separate reviewed code,
   representative open and hourly results, confirmed alert delivery and
   actual capacity including other workloads.

## Pause and rollback

```sql
UPDATE aegis_private.scheduler_control SET mode='paused'
 WHERE singleton AND mode='cloudflare' RETURNING mode,build,active_until;
```

Wait for in-flight transactions. Deploy both default no-cron configs from
the staging section. Verify their trigger lists are empty after propagation.
Disable the new logins and drain remaining sessions. Preserve evidence,
pending notices, owner changes and all constraints. If a tested legacy
runner is separately authorized, restore its scoped credential, switch
paused to legacy and re-enable one source only. Leave the guard paused if
Actions remains billing-blocked. Do not replay or erase missed slots.
