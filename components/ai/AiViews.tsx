"use client";

// Only historical, app-computed numbers. No provider text.

import Link from "next/link";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import { useAi } from "@/components/ai/AiProvider";
import { money } from "@/lib/format";
import { dateShortIn } from "@/lib/time/zones";
import {
  AI_VERDICT_WORDS, IDEA_VERDICT_WORDS, aiComparison, aiModelName, aiProgress, ideaProgress,
  type AiStudyScore,
} from "@/lib/plain/ai";
import page from "@/components/ui/page.module.css";
import s from "./ai.module.css";

const chipTone = { amber: page.chip_amber, green: page.chip_green, red: page.chip_red } as const;

function StudyBoard({ study }: { study: AiStudyScore }) {
  const { mask } = usePrivacy();
  const {zone}=useZone();
  const v = AI_VERDICT_WORDS[study.verdict];
  if (study.status === "waiting-for-model")
    return (
      <div className={s.study}>
        <div className={s.studyHead}>
          <b>{aiModelName(study.model)}</b>
          <span className={`${page.chip} ${page.chip_dim}`}>No recorded answers</span>
        </div>
        <p className={page.note}>The study did not start. Availability checks are excluded from results.</p>
      </div>
    );
  return (
    <div className={s.study}>
      <div className={s.studyHead}>
        <b>{aiModelName(study.model)}</b>
        <span className={`${page.chip} ${chipTone[v.tone]}`}>{v.label}</span>
      </div>
      <p className={page.note}>Historical · {study.startedAt ? dateShortIn(Date.parse(study.startedAt)/1000,zone) : "Start unknown"} · {study.calls} recorded answers, {study.resolved} settled. End date, eligible total, missing responses and errors require the private study history.</p>
      <p className={page.note}>{aiProgress(study)}. {v.detail}</p>
      {study.resolved > 0 && (
        <dl className={s.compare}>
          {aiComparison(study, (n) => mask(money(n))).map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd className={line.tone === "good" ? page.good : line.tone === "bad" ? page.bad : line.tone === "amber" ? page.warn : page.dim}>
                <b className="num">{line.value}</b>
                {line.note && <small> · {line.note}</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** The AI helper's scoreboard: what it is, how it is doing, why it is fair. */
export function AiScoreCard() {
  const ai = useAi();
  const studies = ai.scoreboard?.studies ?? [];
  return (
    <section className={page.card} aria-label="AI second opinion">
      <div className={s.cardHead}>
        <h2 className={page.cardTitle}><span className={s.spark} aria-hidden>✦</span> AI second opinion</h2>
        <span className={`${page.chip} ${page.chip_dim}`}>Off · past results</span>
      </div>
      <p className={s.lede}>
        Current availability is unknown. Inference is off. The app compares recorded opinions with taking every eligible idea and with random picks, after simulated costs.
        A missing opinion contributes no result. These tests have no control over trades.
      </p>
      {ai.scoreboard === null ? (
        <p className={page.loading}>Loading the AI scoreboard…</p>
      ) : !ai.scoreboard.available || studies.length === 0 ? (
        <p className={page.empty}>No study results confirmed. The account works with AI off.</p>
      ) : (
        studies.map((study) => <StudyBoard key={study.id} study={study} />)
      )}
      <p className={page.note}>
        <Link href="/guide#ai">How to read the study →</Link>
      </p>
      <OwnerHint />
    </section>
  );
}

function OwnerHint() {
  return <p className={s.hint}><Link href="/brain#ai-research">Owner sign-in and stored AI checks</Link></p>;
}

/** The AI's research ideas: simple skip rules, each tested only on later trades. */
export function AiIdeasCard() {
  const ai = useAi();
  const { mask } = usePrivacy();
  const { zone } = useZone();
  const scores = ai.scoreboard?.ideas ?? [];
  return (
    <section className={page.card} aria-label="AI research ideas">
      <div className={s.cardHead}>
        <h2 className={page.cardTitle}><span className={s.spark} aria-hidden>✦</span> Past suggestions</h2>
        <span className={`${page.chip} ${page.chip_dim}`}>Off · past results</span>
      </div>
      <p className={s.lede}>
        Each suggested rule was checked against later opportunities only. No new suggestions are requested here.
      </p>
      {ai.scoreboard === null ? (
        <p className={page.loading}>Loading the AI&apos;s ideas…</p>
      ) : scores.length === 0 ? (
        <p className={page.empty}>No saved rule comparison confirmed.</p>
      ) : (
        <ol className={s.ideas}>
          {scores.map((score, i) => {
            const v = IDEA_VERDICT_WORDS[score.verdict];
            const proposed = Date.parse(score.proposedAt);
            return (
              <li key={score.id} className={s.study}>
                <div className={s.studyHead}>
                  <b>Rule {i + 1}</b>
                  <span className={`${page.chip} ${chipTone[v.tone]}`}>{score.status === "retired" && score.verdict !== "pass" && score.verdict !== "fail" ? "Finished" : v.label}</span>
                </div>
                <p className={page.note}>
                  Proposed {Number.isFinite(proposed) ? dateShortIn(proposed / 1000, zone) : "—"} by {aiModelName(score.model)} · {ideaProgress(score)}. {v.detail}
                </p>
                {score.resolved > 0 && (
                  <dl className={s.compare}>
                    <div>
                      <dt>Trades it would keep</dt>
                      <dd className={score.verdict === "too-early" ? page.warn : score.keptNet > 0 ? page.good : score.keptNet < 0 ? page.bad : page.dim}>
                        <b className="num">{mask(money(score.keptNet))}</b><small> · n={score.resolved - score.skipped}</small>
                      </dd>
                    </div>
                    <div>
                      <dt>Taking every idea</dt>
                      <dd className={score.verdict === "too-early" ? page.warn : score.takeAllNet > 0 ? page.good : score.takeAllNet < 0 ? page.bad : page.dim}>
                        <b className="num">{mask(money(score.takeAllNet))}</b><small> · n={score.resolved}</small>
                      </dd>
                    </div>
                    {score.randomPercentile !== null && (
                      <div>
                        <dt>Random skips of the same size</dt>
                        <dd className={score.verdict === "too-early" ? page.warn : page.dim}>
                          <b className="num">beat {Math.round(score.randomPercentile)}% of them</b><small> · n={score.skipped}</small>
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <OwnerHint />
    </section>
  );
}
