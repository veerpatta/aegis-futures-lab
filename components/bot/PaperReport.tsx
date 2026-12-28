"use client";

import { Insights, WeeklyEvidence } from "./Insights";
import Link from "next/link";
import { useAi } from "@/components/ai/AiProvider";
import { useBotHealth } from "@/components/providers/BotHealthProvider";
import { useExperiment } from "@/components/providers/ExperimentProvider";
import { usePaper } from "@/components/providers/PaperProvider";
import { usePaperStatus } from "@/components/providers/PaperStatusProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import type { ExpLearning } from "@/lib/experiment/view";
import { CONTRACT_LABELS } from "@/lib/market/contracts";
import { money } from "@/lib/format";
import { activeRule } from "@/lib/paper-report/account";
import { weeklyDigest, verdictLines, WEEK } from "@/lib/paper-report/digest";
import { candidate, reviewsFor, type Report } from "@/lib/paper-report/report";
import { stamp } from "@/lib/paper-report/slots";
import { nextLearningCheck } from "@/lib/plain/companion";
import { savedReason, versionName } from "@/lib/plain/experiment";
import { dateShortIn, stampIn } from "@/lib/time/zones";
import page from "@/components/ui/page.module.css";
import s from "./Report.module.css";

const card = `${page.card} ${s.group}`;

export function HealthSummary() {
  const status = usePaperStatus(), health = useBotHealth(), exp = useExperiment(), paper = usePaper();
  const { zone } = useZone(), { schedule, proof } = status;
  const fmt = (n?: number | null) => n ? stampIn(n, zone) : "Unknown";
  const o = exp.data, run = health.lastRun;
  const usual = (job: "learn" | "review") => health.nowSec ? fmt(nextLearningCheck(health.nowSec, job)) : "Unknown";
  function last(job: "review" | "learn" | "tick") {
    const row = o?.last_runs[job];
    if (!row) return "No receipt";
    const time = fmt(stamp(row.finished_at ?? row.started_at));
    if (row.status === "ok" && row.finished_at) return `Finished ${time}`;
    if (row.status === "skipped") return `Skipped ${time}`;
    if (row.status === "error") return `Failed ${time}`;
    return `Completion unconfirmed · ${time}`;
  }
  return <section className={card} aria-label="System checks">
    <h2 className={page.cardTitle} role="status">{status.title}</h2>
    <p>{status.detail}</p>
    <p>Website · {!exp.online ? "Offline copy" : exp.failed ? "Account read failed" : exp.fromSnapshot || !exp.loadedAt ? "Checking connection" : "Online at last read"}</p>
    <p>Scheduled checks · {schedule?.paused ? "Paused" : status.key==="expired" ? "Window ended" : status.verified ? "Verified for the last check" : "Unconfirmed"}</p>
    {schedule?.verifiedAt && <p>Verified finish · {fmt(schedule.verifiedAt)}</p>}
    <p>Training · {last("learn")} · Review · {last("review")}</p>
    <p>Last learner update · {fmt(stamp(o?.account?.last_ok_tick_at))}</p>
    <details>
      <summary>Price checks, training and review</summary>
      <dl className={s.line}>
        <div><dt>Price engine · last record</dt><dd>{run ? `${run.status === "ok" ? "Completed" : run.status === "error" ? "Failed" : "Skipped"} · ${fmt(stamp(run.ran_at))}` : "Unknown"}</dd></div>
        {proof && <>
          <div><dt>Intended start · {fmt(proof.slot)}</dt><dd>Published {fmt(proof.published)} · build {proof.build.slice(0, 8)}</dd></div>
          <div><dt>Newest delayed prices</dt><dd>MES · {fmt(proof.mes)}<br />MNQ · {fmt(proof.mnq)}</dd></div>
          <div><dt>Prices processed through {fmt(proof.cutoff)}</dt><dd>The learner leaves {proof.settlement / 60} minutes for prices to settle. Outcomes may still be open.</dd></div>
        </>}
        <div><dt>Practice learner</dt><dd>{last("tick")}</dd></div>
        <div><dt>Training examples</dt><dd>{last("learn")} · Usual time {usual("learn")}</dd></div>
        <div><dt>Separate method training</dt><dd>{paper.data?.learning?.status === "ok" ? fmt(stamp(paper.data.learning.finished_at)) : "No confirmed finish"}</dd></div>
        <div><dt>Weekly rule review</dt><dd>{last("review")} · Usual time {usual("review")}</dd></div>
        <div><dt>Optional AI</dt><dd>Off in this app. Older studies are separate.</dd></div>
        <div><dt>Independent monitor</dt><dd>{schedule?.watchSlot ? `Last slot checked · ${fmt(schedule.watchSlot)}` : "No public confirmation"}. Alert delivery is separate.</dd></div>
        <div><dt>Test window</dt><dd>{schedule?.paused ? "Off" : schedule?.window ?
          `${fmt(schedule.window.start)} – ${fmt(schedule.window.end)}` : "Unknown. The public record cannot confirm permission for another check."}</dd></div>
        {([7, 28] as const).map(days => {
          const c = schedule?.coverage?.find(c => c.days === days);
          const seen=schedule?.observations?.find(r=>r.days===days);
          return <div key={days}><dt>Last {days} days</dt><dd>{c ?
            `${c.verified} verified of ${c.due} due. ${c.outside ?? "Unknown"} slots outside approval. Missing ${c.missing??"unknown"}, late ${c.late??"unknown"}, failed ${c.failed??"unknown"}, replay ${c.replay??"unknown"}, duplicates ${c.duplicates??"unknown"}.` :
            seen ? `${seen.verified} verified, ${seen.late} late, ${seen.failed} failed, ${seen.replay} replay and ${seen.duplicates} duplicates. Expected and missing counts unknown.` :
            "Verified coverage and hours outside approved windows are unknown."}</dd></div>;
        })}
      </dl>
      <p>Usual times cannot confirm delivery. A completed slot does not establish a full week of service. Benchmark results and digest delivery need separate receipts.</p>
    </details>
  </section>;
}

export function AtAGlance({ d, report }: { d: ExpLearning | null; report?: Report | null }) {
  const { data: o } = useExperiment(), { zone } = useZone(), { nowSec } = useBotHealth(), ai = useAi();
  const fmt = (iso?: string | null) => stamp(iso) ? dateShortIn(stamp(iso)!, zone) : "date unknown";
  const trial = d?.versions.filter(v => v.status === "shadowing");
  const original = d?.versions.find(v => v.kind === "take_all");
  const next = nowSec ? stampIn(nextLearningCheck(nowSec, "review"), zone) : "unknown";
  return <section className={card} aria-label="Rule comparison">
    <h2 className={page.cardTitle}>Has a better rule taken over?</h2>
    <div className={s.line}>
      <b>Original rule · {fmt(original?.registered_at)}</b>
      <p>{activeRule(o)} {report ? `${report.flow.taken} taken and ${report.flow.skips} skipped across this run.` : "Run counts unconfirmed."}</p>
    </div>
    <div className={s.line}>
      <b>Rules under test · {trial?.length ?? "Unknown"}</b>
      {trial?.map(v => {
        const { fresh, latest, gates } = reviewsFor(d!, v);
        return <p key={v.id}>{versionName(v.id)} since {fmt(v.registered_at)}. {latest ?
          `Review on ${fmt(latest.created_at)} · ${fresh?.decisions ?? "?"} of ${gates?.freshDecisions ?? "?"} timely results, ${fresh?.sessions ?? "?"} of ${gates?.freshSessions ?? "?"} sessions. ${latest.verdict === "inconclusive" ? "Not enough evidence to change the rule." : latest.verdict === "pass" ? "This review passed. Other requirements still apply." : "The comparison did not pass."}` :
          "No recorded review yet."}</p>;
      })}
      <p>Usual review time · {next}. Scheduling unconfirmed.</p>
    </div>
    <div className={s.line}>
      <b>Optional AI opinion · off</b>
      <p>{ai.primary ? `Study from ${fmt(ai.primary.startedAt)} · ${ai.primary.resolved} finished comparisons from ${ai.primary.calls} recorded answers.` : "No public study count confirmed."} No trial calls or scheduled AI review here. The account works without it.</p>
    </div>
  </section>;
}

function Skips({ flow }: { flow: Report["flow"] }) {
  if (!flow.reasons.length) return null;
  return <ul>{flow.reasons.map(([reason, n]) => <li key={reason}>{n} skipped because {savedReason(reason)}.</li>)}</ul>;
}

export function CandidateFlow({ report, v }: { report?: Report | null; v: ExpLearning["versions"][number] }) {
  const x = report && candidate(report, v);
  if (!x) return <p className={page.note}>The current count since registration is unconfirmed.</p>;
  const { flow: f, eligible: e } = x;
  return <details className={s.group}>
    <summary>Ideas since registration · {f.decisions}</summary>
    <p>{f.timely} timely. The account took {f.taken}, cancelled {f.cancelled} of those and skipped {f.skips}. {f.paused} ideas came from paused sources. {f.unknownPause} lack a pause record.</p>
    <Skips flow={f} />
    <p>{f.usable} resolved examples, {f.voids} without fills and {f.missing} unfinished or ineligible. Price revisions cannot be verified here.</p>
    <p>{e ? `This version scored ${e.scored}, would take ${e.chose} before risk limits and would skip ${e.scored - e.chose}. ${e.missing} without scores. Only ${e.decisions} timely, usable scores across ${e.sessions} sessions match so far. Progress above uses the last review only.` :
      "The saved scores are incomplete. No missing answer is counted as a skip."}</p>
  </details>;
}

export function PaperReport({ d, report }: { d: ExpLearning | null; report?: Report | null }) {
  const { data: o, loadedAt, failed, online, fromSnapshot } = useExperiment(), { zone } = useZone();
  const { mask } = usePrivacy();
  const cash = (n: number, signed = true) => mask(money(n, signed));
  if (!o || !loadedAt) return null;
  const asOf = Math.floor(loadedAt / 1000);
  const digest = weeklyDigest(o, d, report?.rows.filter(r => r.position_status === "closed") ?? null, asOf);
  const flow = report?.flow, names = { prospective: "Timely", replay: "Replay", synthetic: "Synthetic", late: "Late" };
  const saved = fromSnapshot || failed || !online;
  return <>
    <section id="weekly" className={card} aria-label="Weekly verdict">
      <h2 className={page.cardTitle}>Weekly verdict</h2>
      <p>{saved && "Saved copy · "}{stampIn(asOf - WEEK, zone)} to {stampIn(asOf, zone)} · Run {o.experiment.campaign}</p>
      <dl className={s.line}>
        {verdictLines(digest, cash).map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}
      </dl>
      <WeeklyEvidence report={report} learning={d} asOf={asOf} />
      <p>Counts follow the simulated exit time. Older prices processed later can change a past week’s result.</p>
    </section>
    <Insights report={report} capital={o.experiment.capital} />
    <section className={card} aria-label="Market comparison">
      <h2 className={page.cardTitle}>Both markets · this run</h2>
      {!report || !flow ? <p className={s.unknown}>{report === null ?
        "The ledger could not be reconciled. The comparison is unavailable." : "Waiting for a complete ledger."}</p> : <>
        <table aria-label="Finished trades by market">
          <thead><tr><th>After costs</th><th>{CONTRACT_LABELS.MES} <span>MES</span></th><th>{CONTRACT_LABELS.MNQ} <span>MNQ</span></th></tr></thead>
          <tbody>
            <tr><th scope="row">Finished</th>{report.markets.map(m => <td key={m.symbol}>{m.n}</td>)}</tr>
            <tr><th scope="row">Winners</th>{report.markets.map(m => <td key={m.symbol}>{m.wins}</td>)}</tr>
            <tr><th scope="row">Net</th>{report.markets.map(m => <td key={m.symbol}>{m.n ? cash(m.net) : "—"}</td>)}</tr>
            <tr><th scope="row">Fees paid</th>{report.markets.map(m => <td key={m.symbol}>{m.n ? cash(m.fees, false) : "—"}</td>)}</tr>
            <tr><th scope="row">Worst fall</th>{report.markets.map(m => <td key={m.symbol}>{m.n ? cash(m.fall, false) : "—"}</td>)}</tr>
          </tbody>
        </table>
        <p>The fall uses each market’s finished trades from its own highest result. Open trades can make the account’s fall different. Small samples can mislead.</p>
        {report.timing.filter(t => t.decisions > 0).map(t => <p key={t.kind}><strong>{names[t.kind]}</strong> · {t.decisions} {t.decisions === 1 ? "decision" : "decisions"}, {t.n} finished {t.n > 0 && `· ${cash(t.net)}`}</p>)}
        <details>
          <summary>How {flow.decisions} distinct ideas became {report.total.n} finished trades</summary>
          <p>{flow.taken} taken · {flow.closed} closed, {flow.open} open, {flow.pending} waiting, {flow.cancelled} cancelled. {flow.skips} skipped.</p>
          <Skips flow={flow} />
          <p>{flow.usable} resolved examples include separate outcomes for skipped ideas. {flow.voids} could not fill. {flow.missing} were incomplete or ineligible, including {flow.tooRisky} too risky for one contract.</p>
          <p>{flow.paused} came from paused sources. {flow.unknownPause} lack a pause record. The source revision history is unconfirmed.</p>
          <p>These are ideas that reached the learner. Open <Link href="/trades#activity">source activity</Link> to check the earlier steps for a day.</p>
        </details>
      </>}
    </section>
  </>;
}
