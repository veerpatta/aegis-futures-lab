# Aegis 2.0 · release boundaries

## Discover

Baseline for this change is PR #103. Use the private release handoff for measured
usage and account comparisons. Market activity is virtual MES and MNQ only.
The website, the market writer, the monitor and the learning jobs have separate
clocks. A committed engine invocation cannot certify a weekly job. A historical
workflow success cannot grant a new slot.

## Ownership and recovery

UTC times below describe existing schedules. They confer no authority.
GitHub dependencies are historical only for the first two rows. No additional
Actions, service, message, route or cron is part of this release.

| Work | Existing path and schedule | Completion evidence and recovery |
| --- | --- | --- |
| Prices, signals, paper lab, learner tick and outcomes | Cloudflare engine during a separately authorized window only. Weekdays 05–21 at :06/:21/:36/:51, remaining hours :06, Sunday 22 and 23 at :06 | Require a single transaction with matched source batch, both watermarks, tick, cursor, forward and lab. Fence interrupted commits. Consume existing prices at the next permitted slot. Keep catch-up as replay. |
| Independent watchdog | Separate Cloudflare Worker four minutes later | Match the checked slot and incident state. Verify alert delivery separately. Do not retry by running the writer. |
| Method training | Neon clock to GitHub nightly-learn Tue–Sat 05:30 | Require training completion. Do not infer training from dispatch. |
| Candidate learning and review | Neon clock to GitHub experiment-fallback Tue–Sat 06:50 and Sun 07:05 | Require a completed learn or review row and corresponding candidate records. Fallback disabled. |
| Method proposals and benchmark | GitHub weekly-challenger Sun 04:00, weekly-benchmark Sun 05:00 | Require a completed job and output. No automatic promotion. |
| Digest | GitHub weekly-digest Sat 06:30 | Require a completed report. Website can show evidence without a message. |
| AI | Off. Historical evaluation only | A claim or probe is not a prediction. Retain errors and abstentions. No retry in production. |

For the GitHub-dependent rows there is no approved alternative production
runner or automatic recovery here. Preserve failed receipts. Never infer
zero work from a failed dispatch or backdate a missing review. For the
smallest separate replacement, reuse the existing Worker runtime and
inject a **pure** report function into `ops/maintenance.ts`. The adapter
uses a locked one-slot permit, the database clock and a unique receipt.
It requires a transaction on one connection. Failures roll back. Retry
within the same ten minutes only, at most once by the caller. After an
uncertain acknowledgement, check the existing receipt. This adapter can
record a computed report hash only. It cannot publish decisions, train a
live model, send a digest or issue a permit. It has no production entry
point. The proposed tables in `ops/staged` are empty, ungranted and unapplied.
No integration is authorized until job-specific cost, report contents,
deadline and rollback have been reviewed. Preserve any future receipts
on shutdown by disabling permits and revoking runner access.

## Capacity gate and rollback

Use the [canary instructions](https://github.com/veerpatta/aegis-futures-lab/blob/f746c632ede04673161ab8910858fe107542a26d/docs/CLOUDFLARE-SCHEDULER.md)
and check the newer scheduler work separately. Never deploy the web tree
as a Worker. Re-read live versions and confirm no other writer. Repeat
both the market-open and hourly tests with representative load, monitor
delivery and delayed usage counters. Measure peak memory, concurrent
connections, retries, CPU, egress and database awake time before seeking
approval. Count 377 pairs per complete week, up to 1,735 pairs per 31-day
planning month. At 10,000 + 500 CPU ms per pair this reserves 18,217,500
CPU ms or 36,435,000 with a single duplicate delivery for every slot.
That exceeds the standard included 30 million even before other jobs.
See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/).
Nine awake minutes at 0.25 CU per pair is about 65.1 CU-hours
before other database consumers. Compare shared demand and actual plan
headroom with [Neon limits](https://neon.com/docs/introduction/plans). Wall time cannot establish CPU usage.

The proposed next step, only after verified headroom and explicit approval,
is one existing bounded canary of at most two hours. Require every slot to
fit including its ten-minute deadline. Use `activation` only as a rejection
filter, never as permission. It budgets for one retry, refuses unknown
calendar years, and always returns authorized false. No automatic renewal.
For rollback by the authorized operator only, freeze new slots first.

```sql
UPDATE aegis_private.scheduler_control SET mode='paused'
 WHERE singleton AND mode='cloudflare' RETURNING mode,build,active_until;
```

Wait for transactions to finish. Use the saved matching scheduler source
and its two default disabled configs. First verify they have no triggers.

```sh
wrangler deploy --config scheduler/wrangler.engine.json
wrangler deploy --config scheduler/wrangler.watchdog.json
```

Verify both actual versions, disabled bindings and empty schedule lists
after propagation. Disable and drain the dedicated runner logins. Check
for any newer attempts and preserve evidence. Leave legacy runners fenced.
No step here is performed by the web deploy.

## Offline evidence and decisions

Use Node 24 with the lockfile. Run `node --import tsx scripts/diag/payoff-report.ts`
and `node --import tsx scripts/diag/confidence-report.ts`. Both are synthetic.
The former keeps the original registered comparison intact. The latter
freezes just one new question before evaluation in `lib/research-loop/protocol.ts`.
Only the training sample sets the normalizer, base rate and fitted model.
Training and test sessions never overlap within a fold. Embargo uses the
later of exit and receipt. Compare on the same decisions and rerun each
portfolio independently, including skips enforced by existing risk rules.
Count the whole family, adjust across portfolio comparisons, report squared
probability errors, signed drift by fold, matched random selections,
double friction and removal of the largest winner. Repeated identical
hashes are verification only. The failed generated result is pinned in
`tests/research-loop.test.ts`. Retire that question. Do not tune it on these results.

Run `scripts/diag/archive-readiness.sql` read-only to reproduce the fixed
development cutoff. The file deliberately uses only the calendar dates for
this slice. Updated timestamps can change. They do not prove original receipt.
For separately authorized development exports, `historical(archive,pin)`
requires a precomputed canonical SHA-256, prelisted complete sessions and
unaltered decision snapshots with distinct availability times. It rejects
duplicates and revisions. It withholds unsettled labels and counts only
timely pairs for exploratory comparisons. Neither synthetic nor archive
results can unlock a live campaign. Independent portfolio claims require
matching immutable market frames. No final evaluation window is accessed.
Future collection requires separate registration, a stored pre-outcome
forecast, trusted input receipts and approved writes. All original gates
including multiple reviews and fresh evidence continue to apply.

[Regularized logistic regression](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LogisticRegression.html) keeps the existing small CPU fit.
The [calibration guidance](https://scikit-learn.org/stable/modules/calibration.html) motivates checking reliability on disjoint
observations. A fixed shrinkage test needs no extra calibration fit.
Use [delayed progressive validation](https://riverml.xyz/dev/api/evaluate/progressive-val-score/) as the order of operations,
but keep deterministic block refits to avoid changing the registered learner.
Incremental coefficients would complicate recovery and exact replay.
[Shallow boosting and LightGBM](https://lightgbm.readthedocs.io/en/stable/Parameters-Tuning.html) add model choices and risk overfitting
tiny groups. Defer both. Track fold bias and missingness descriptively.
An [adaptive detector](https://riverml.xyz/dev/api/drift/ADWIN/) would need separate error control before
any automatic reset. Never start a new search because one failed.
Recorded trend and movement categories in Insights are exploratory.
Suppress intervals below 30 closes or 20 sessions. A recurring pattern
can suggest a future question. It cannot start confirmation.

The [NVIDIA trial terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) limit trial use to internal evaluation.
The [catalog](https://docs.api.nvidia.com/nim/reference/llm-apis) cannot verify a credential or current availability.
No provider request is needed. Historical comparison only uses matched
settled outcomes. Missing, invalid and failed attempts stay separate in
the restricted history. Neither a configuration nor a past answer enables
inference or changes a paper decision.
