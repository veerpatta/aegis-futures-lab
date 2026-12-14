"use client";

import { useEffect, useState } from "react";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import ShowNumbers from "@/components/ui/ShowNumbers";
import { Term } from "@/components/ui/Glossary";
import { money } from "@/lib/format";
import type { Study as Report } from "@/lib/session-strength/study";
import s from "./strength.module.css";

export default function Study() {
  const [report, set] = useState<Report | null>();
  const [attempt, retry] = useState(0);
  const { mask } = usePrivacy();
  const amount = (n: number) => mask(money(n));
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/session-strength/study", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const r = await res.json();
        if (!controller.signal.aborted) set(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null);
      });
    return () => controller.abort();
  }, [attempt]);
  const result = report?.result;
  const verdict =
    report === undefined
      ? "Checking the saved trades…"
      : report === null
        ? "Could not check the whole campaign. No figures shown."
        : report.status === "empty"
          ? "Waiting for a completed day with a paper entry."
          : report.status === "parity"
            ? "The replay did not match the paper account. Results are hidden."
            : !result
              ? "Some prices, trade records or limits are missing. Results are hidden."
              : !report.covered
                ? "No decisions have enough history to test the rule yet."
                : !report.skipped
                  ? "The rule would have left every entry alone."
                  : result.change > 0
                    ? "Skipping these entries helped in this reconstruction."
                    : result.change < 0
                      ? "Skipping these entries hurt in this reconstruction."
                      : "Skipping these entries made no difference to the final balance.";
  return (
    <section className={s.study} aria-label="Session strength comparison">
      <b role="status" className={report === null || (report && !result) ? s.caution : undefined}>
        {verdict}
      </b>
      <p>
        What if the bot skipped an entry only when both <Term k="sessionStrength" /> and the first active{" "}
        <Term k="orderBlock" /> pointed the other way?
      </p>
      <p className={s.sub}>
        Practice only · Delayed prices. Existing skips stay skipped. Missing or late readings cannot trigger a skip.
        This never changes the bot.
      </p>
      {report === null && (
        <button
          className={s.action}
          type="button"
          onClick={() => {
            set(undefined);
            retry((n) => n + 1);
          }}
        >
          Try again
        </button>
      )}
      {report && report.total > 0 && (
        <ShowNumbers>
          <p>
            Campaign {report.campaign} · completed days only. {report.covered} of {report.total} accepted entries could
            be checked. {report.total - report.covered} uncovered, including {report.late} late.
          </p>
          {result && report.covered > 0 && (
            <>
              <dl>
                <div className={s.row}>
                  <dt>Skipped by the rule</dt>
                  <dd>{report.skipped}</dd>
                </div>
                <div className={s.row}>
                  <dt>Losses avoided / wins missed</dt>
                  <dd>
                    {result.avoided} / {result.missed}
                  </dd>
                </div>
                <div className={s.row}>
                  <dt>Original net</dt>
                  <dd>{amount(result.control)}</dd>
                </div>
                <div className={s.row}>
                  <dt>Net with the rule</dt>
                  <dd>{amount(result.filtered)}</dd>
                </div>
                <div className={s.row}>
                  <dt>Difference after costs</dt>
                  <dd>{amount(result.change)}</dd>
                </div>
                <div className={s.row}>
                  <dt>No trades</dt>
                  <dd>{amount(0)}</dd>
                </div>
                <div className={s.row}>
                  <dt>Typical net from random skips</dt>
                  <dd>{result.random === null ? "—" : amount(result.random)}</dd>
                </div>
                <div className={s.row}>
                  <dt>Largest drop at daily closes · original</dt>
                  <dd>{amount(result.originalDrop)}</dd>
                </div>
                <div className={s.row}>
                  <dt>Largest drop · with rule</dt>
                  <dd>{amount(result.filteredDrop)}</dd>
                </div>
              </dl>
              <p>
                {result.random === null
                  ? "There were no alternative matched sets of skips."
                  : `The middle result of 99 draws, with ${result.alternatives} distinct alternatives. Each draw matched the market, method, direction and New York hour.`}
              </p>
              <p className={s.sub}>
                Both accounts use the same fill rules, fees and loss limits. Archived candles lack receipt times. This
                cannot establish a future advantage.
              </p>
              <ShowNumbers
                label={`Daily differences · ${result.days.length} days with entries`}
                hideLabel="Hide daily differences"
              >
                <dl>
                  {result.days.map((d) => (
                    <div key={d.day} className={s.row}>
                      <dt>{d.day} ET</dt>
                      <dd>{amount(d.difference)}</dd>
                    </div>
                  ))}
                </dl>
              </ShowNumbers>
            </>
          )}
        </ShowNumbers>
      )}
    </section>
  );
}
