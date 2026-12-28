"use client";

import { useEffect, useRef, useState } from "react";
import type { OwnerStudy } from "@/lib/ai-judge/owner-health";
import { getNeon } from "@/lib/neon/client";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useZone } from "@/components/providers/ZoneProvider";
import { stampIn } from "@/lib/time/zones";
import { money } from "@/lib/format";
import page from "@/components/ui/page.module.css";
import s from "./ai.module.css";

interface Snapshot { configured: boolean; inference: "off"; studies: OwnerStudy[] }

function valid(r: Snapshot): boolean {
  const count = (x: number) => Number.isSafeInteger(x) && x >= 0;
  return r?.inference === "off" && typeof r.configured === "boolean" && Array.isArray(r.studies)
    && r.studies.length > 0 && r.studies.every(study => {
      if (!study || ![study.id, study.label, study.model, study.prompt].every(t => typeof t === "string")) return false;
      const a = study.stats;
      if (a === null) return true;
      return !!a && [a.eligible, a.onTime, a.paired, a.invalid, a.errors, a.recoveryResults, a.timed].every(count)
        && a.paired <= a.onTime && a.onTime <= a.eligible && a.timed <= a.onTime
        && [a.ai, a.baseline, a.started, a.attempted, a.lastValid, a.latency, a.cooldown].every(t => t === null || Number.isFinite(t))
        && typeof a.cause === "string";
    });
}

export function OwnerHealth({ userId }: { userId: string }) {
  const { zone } = useZone();
  const { mask } = usePrivacy();
  const [result, setResult] = useState<Snapshot | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "refused" | "unknown">("idle");
  const epoch = useRef(0);
  useEffect(() => {
    const clear = () => { epoch.current++; setResult(null); setState("unknown"); };
    window.addEventListener("offline", clear);
    return () => { epoch.current++; window.removeEventListener("offline", clear); };
  }, []);

  async function load() {
    const version = ++epoch.current;
    setResult(null);
    setState("loading");
    try {
      const { data, error } = await getNeon().auth.getSession();
      const current = data.session;
      if (error || !current?.access_token || current.user?.id !== userId || current.user?.is_anonymous || !navigator.onLine) throw Error();
      const response = await fetch("/api/ai/owner", { headers: { Authorization: `Bearer ${current.access_token}` }, cache: "no-store" });
      if (epoch.current !== version) return;
      if (response.status === 401 || response.status === 403) { setState("refused"); return; }
      if (!response.ok) throw Error();
      const body = await response.json() as Snapshot;
      if (!valid(body)) throw Error();
      if (epoch.current === version) { setResult(body); setState("ready"); }
    } catch {
      if (epoch.current === version) setState("unknown");
    }
  }
  const date = (ms: number | null) => ms === null ? "Unknown" : stampIn(ms / 1000, zone);
  return <div className={s.history}>
    <button type="button" disabled={state === "loading"} onClick={() => void load()}>Read stored checks</button>
    <p role="status" className={page.note}>{state === "refused" ? "Only the owner can view these checks."
      : state === "unknown" ? "Stored checks unavailable. Try again when connected."
      : state === "loading" ? "Checking stored results…"
      : result ? `Trial configuration ${result.configured ? "present" : "absent"}. Inference off. No provider contacted.`
      : "This reads past results without asking a model."}</p>
    {result?.studies.map(study => {
      const a = study.stats;
      return <section key={study.id} className={s.study}>
        <h3 className={page.cardTitle}>{study.label}</h3>
        <p className={page.note}>{study.id} · Historical evaluation only</p>
        {!a ? <p className={page.note}>Registration unverified. No comparison shown.</p> : <>
          <p>{a.started === null ? "Study not started" : `Study from ${date(a.started)}`} · {a.cause}</p>
          <p>Last recorded attempt · {date(a.attempted)}<br />Last valid opinion · {date(a.lastValid)}
            <br />{a.cooldown === null ? "No rest deadline confirmed" : `Rest deadline · ${date(a.cooldown)}`}</p>
          <p>{a.eligible ? `${a.onTime} of ${a.eligible} eligible decisions answered within two hours. ${a.eligible - a.onTime} missing.` : "No eligible decisions."}
            {" "}{a.invalid} invalid replies · {a.errors} errors · {a.recoveryResults} availability results.</p>
          <p>Average response time · {a.latency === null ? "Unknown" : `${a.latency.toLocaleString("en-US")} ms from ${a.timed} timed answers`}</p>
          <p>{a.paired && a.ai !== null && a.baseline !== null
            ? `For ${a.paired} matched, finished ideas after costs, the filter gave ${mask(money(a.ai))} and taking every idea gave ${mask(money(a.baseline))}.`
            : "No finished comparison confirmed."}</p>
        </>}
      </section>;
    })}
    {result && <p className={page.note}>Current availability is unknown. Stored configuration cannot show that a model is useful. One simulated contract per matched idea. Missed answers are excluded. Availability checks and errors do not measure accuracy. No new attempt is scheduled here.</p>}
  </div>;
}
