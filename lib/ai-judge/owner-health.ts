/* Read only. Each row belongs to one frozen registration. A claim or a
   recovery probe is never an opinion. No prompts, reasons, IDs of people or
   trade rows leave the database. */
import { JUDGE_STUDIES, judgeConfigHash } from "./studies";
import { restUntil } from "@/lib/ai-free/health";

export const OWNER_HEALTH_SQL = `WITH registration AS (
  SELECT s.id, s.model, s.started_at, s.prompt_version, s.feature_version, r.seconds
  FROM jsonb_to_recordset($1::jsonb) AS r(id text, model text, prompt text, features text, hash text, seconds int)
  JOIN public.ai_judge_studies s ON s.id = r.id AND s.model = r.model AND s.config_hash = r.hash
    AND s.prompt_version = r.prompt AND s.feature_version = r.features
), events AS (
  SELECT r.id,
    max(c.occurred_at) FILTER (WHERE c.kind IN ('decision','invalid','error')
      OR (c.kind = 'probe' AND c.payload ? 'outcome')) AS attempted,
    count(*) FILTER (WHERE c.kind = 'invalid') AS invalids,
    count(*) FILTER (WHERE c.kind = 'error') AS errors,
    count(*) FILTER (WHERE c.kind = 'probe' AND c.payload ? 'outcome') AS recoveries
  FROM registration r LEFT JOIN public.ai_judge_calls c ON c.study_id = r.id
  GROUP BY r.id
), choices AS (
  SELECT r.id, d.decision_key,
    CASE WHEN count(c.event_key) = 1 THEN min(c.payload->'verdict'->>'decision') END AS vote,
    max(c.occurred_at) AS answered,
    max(CASE WHEN (c.payload->>'ms') ~ '^[0-9]{1,8}$' THEN (c.payload->>'ms')::int END) AS ms
  FROM registration r
  JOIN public.experiment_decisions d ON d.created_at >= r.started_at AND d.created_at <= now()
  JOIN public.experiments e ON e.id = d.experiment_id AND e.lineage = 'learner'
  LEFT JOIN public.ai_judge_calls c ON c.study_id = r.id AND c.decision_key = d.decision_key
    AND c.kind = 'decision' AND c.payload->>'model' = r.model
    AND c.payload->>'promptVersion' = r.prompt_version AND c.payload->>'featureVersion' = r.feature_version
    AND c.payload->'verdict'->>'decision' IN ('take','skip')
    AND c.occurred_at BETWEEN d.created_at AND d.created_at + make_interval(secs => r.seconds)
    AND c.created_at BETWEEN d.created_at AND d.created_at + make_interval(secs => r.seconds)
  GROUP BY r.id, d.decision_key
), pairs AS (
  SELECT c.id, count(*) AS eligible, count(c.vote) AS on_time,
    max(c.answered) FILTER (WHERE c.vote IS NOT NULL) AS last_valid,
    avg(c.ms) FILTER (WHERE c.vote IS NOT NULL) AS latency,
    count(c.ms) FILTER (WHERE c.vote IS NOT NULL) AS timed,
    count(o.net) AS paired,
    sum(CASE WHEN c.vote = 'skip' AND o.net IS NOT NULL THEN 0 ELSE o.net END) AS filtered,
    sum(o.net) AS unfiltered
  FROM choices c LEFT JOIN public.experiment_outcomes o ON o.decision_key = c.decision_key
    AND c.vote IS NOT NULL AND o.outcome_status = 'closed' AND o.standalone_qty > 0
  GROUP BY c.id
)
SELECT r.id, r.started_at, a.attempted, a.invalids, a.errors, a.recoveries, p.last_valid,
  coalesce(p.eligible, 0) AS eligible, coalesce(p.on_time, 0) AS on_time, p.latency,
  coalesce(p.timed, 0) AS timed, coalesce(p.paired, 0) AS paired, p.filtered, p.unfiltered,
  h.fail_at, h.fails, h.fail_code
FROM registration r JOIN events a ON a.id = r.id LEFT JOIN pairs p ON p.id = r.id
LEFT JOIN public.ai_model_health h ON h.model = r.model`;

export const registrations = JUDGE_STUDIES.map(c => ({ id: c.id, model: c.model, prompt: c.promptVersion,
  features: c.featureVersion, hash: judgeConfigHash(c), seconds: c.rules.freshnessSeconds }));

const causes: Record<string, string> = {
  "not-found": "Model unavailable", timeout: "Timed out", "rate-limited": "Rate limited",
  "rate-limited-day": "Rate limited", "rate-limited-week": "Rate limited",
  "rate-limited-hold": "Rate limited. Manual review required.",
  busy: "Service busy", network: "Connection failed", "bad-response": "Unreadable response",
};
const number = (v: unknown) => typeof v === "number" || typeof v === "string" && v.trim() ? Number(v) : NaN;
function count(v: unknown) {
  const n = number(v);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("Incomplete history");
  return n;
}
function time(v: unknown) {
  if (v == null) return null;
  const ms = new Date(v as Date | string).getTime();
  if (!Number.isFinite(ms)) throw new Error("Invalid time");
  return ms;
}
interface Db { query(sql: string, values: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

export async function ownerHealth(db: Db) {
  const { rows } = await db.query(OWNER_HEALTH_SQL, [JSON.stringify(registrations)]);
  return JUDGE_STUDIES.map(study => {
    const found = rows.filter(r => r.id === study.id);
    const identity = { id: study.id, label: study.label, model: study.model, prompt: study.promptVersion };
    if (found.length !== 1) return { ...identity, stats: null };
    const r = found[0];
    const failAt = time(r.fail_at), fails = r.fails == null ? null : count(r.fails);
    const code = typeof r.fail_code === "string" ? r.fail_code : null;
    const onTime = count(r.on_time), eligible = count(r.eligible), paired = count(r.paired), timed = count(r.timed);
    const ai = number(r.filtered), baseline = number(r.unfiltered), latency = number(r.latency);
    if (onTime > eligible || paired > onTime || timed > onTime || (paired && ![ai, baseline].every(Number.isFinite))) {
      throw new Error("Unreconciled history");
    }
    return { ...identity, stats: {
      started: time(r.started_at), attempted: time(r.attempted), lastValid: time(r.last_valid),
      cause: fails === 0 ? "No current failure recorded" : code && Object.hasOwn(causes, code) ? causes[code] : "Unknown",
      cooldown: fails ? restUntil({ okAt: null, failAt, code, fails }) : null,
      eligible, onTime, paired, invalid: count(r.invalids), errors: count(r.errors), recoveryResults: count(r.recoveries),
      latency: timed && Number.isFinite(latency) && latency >= 0 ? Math.round(latency) : null, timed,
      ai: paired ? ai : null, baseline: paired ? baseline : null,
    } };
  });
}

export type OwnerStudy = Awaited<ReturnType<typeof ownerHealth>>[number];
