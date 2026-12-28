-- PROPOSAL ONLY. Run as a dedicated owner with SELECT on the named objects.
-- No authority changes, no access for public clients to the private schema.
BEGIN;
CREATE FUNCTION public.aegis_health_v2() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
WITH control AS (
  SELECT c.mode,c.build,c.active_from,c.active_until,w.checked,w.incident IS NOT NULL AS incident,
    statement_timestamp() AS at
  FROM aegis_private.scheduler_control c CROSS JOIN aegis_private.scheduler_watch w
  WHERE c.singleton AND w.singleton AND c.mode IN ('paused','cloudflare')
), raw AS (
  SELECT h.slot,h.state,h.finished,a.build, h.stage,h.receipt IS NULL AS absent,
    count(*) FILTER(WHERE h.state IN ('committed','skipped')) OVER (PARTITION BY h.slot) AS writes,
    h.verified IS TRUE AND h.started>=h.slot AND h.finished>=h.started
    AND h.finished<=least(c.at,h.slot+interval '10 minutes')
    AND (h.receipt->>'source')::bigint>0 AND h.receipt->>'batch'='engine:'||(h.receipt->>'source')
    AND (h.receipt->>'tick')::bigint>0 AND h.receipt->>'forward'='true' AS matched,
    h.receipt->>'stopped'='true' AS stopped,
    h.receipt->>'lab'='ok' AND h.receipt->'components'='[]'::jsonb AS complete,
    (h.receipt->>'backlog')::bigint AS backlog,(h.receipt->>'dataAsOf')::bigint AS watermark,
    (h.receipt->>'before')::bigint AS previous,(h.receipt->>'requiredThrough')::bigint AS needed
  FROM aegis_private.scheduler_health h
  JOIN aegis_private.scheduler_attempt a ON a.id=h.id CROSS JOIN control c
  WHERE h.slot BETWEEN c.at-interval '28 days' AND c.at
), history AS (
  SELECT raw.*, CASE
    WHEN state='duplicate' THEN 'duplicate'
    WHEN state='replay' THEN 'replay'
    WHEN state='failed' THEN 'failed'
    WHEN state NOT IN ('committed','skipped') THEN 'unconfirmed'
    WHEN writes<>1 THEN 'failed'
    -- A holiday rest has no receipt. Calendar authorization is not available here.
    WHEN state='skipped' AND absent THEN 'unconfirmed'
    WHEN matched IS NOT TRUE THEN 'failed'
    WHEN stopped THEN 'rest'
    WHEN complete IS NOT TRUE OR watermark IS NULL OR needed IS NULL
      OR backlog IS NULL OR backlog<0 OR watermark<previous THEN 'failed'
    -- A flat watermark never counts as fresh in this conservative public report.
    WHEN backlog>0 OR watermark<needed OR watermark=previous THEN 'replay'
    WHEN state='committed' AND previous IS NOT NULL THEN 'verified'
    ELSE 'unconfirmed' END AS outcome
  FROM raw
), last_ok AS (
  SELECT h.* FROM history h JOIN control c ON h.build=c.build WHERE h.outcome='verified' ORDER BY h.slot DESC LIMIT 1
), observations AS (
  SELECT days, count(*) FILTER(WHERE outcome='verified') AS verified,
    count(*) FILTER(WHERE outcome='verified' AND finished>slot+interval '4 minutes') AS late,
    count(*) FILTER(WHERE outcome='failed') AS failed,
    count(*) FILTER(WHERE outcome='replay') AS replay,count(*) FILTER(WHERE outcome='duplicate') AS duplicates
  FROM (VALUES (7),(28)) p(days) CROSS JOIN control c
  LEFT JOIN history h ON h.slot>c.at-days*interval '1 day' GROUP BY days
)
SELECT jsonb_build_object(
  'asOf',floor(extract(epoch from c.at)), 'build',c.build,'paused',c.mode='paused',
  'window',CASE WHEN c.mode='cloudflare' THEN jsonb_build_object(
    'start',extract(epoch from c.active_from),'end',extract(epoch from c.active_until)) END,
  'watchSlot',extract(epoch from c.checked),'incident',c.incident,
  'verifiedSlot',extract(epoch from v.slot),'verifiedAt',extract(epoch from v.finished),
  'failedStage',(SELECT CASE WHEN outcome='failed'
     THEN CASE WHEN stage IN ('source','market','publish','learner','forward','delivery') THEN stage ELSE 'unknown' END END
     FROM history WHERE outcome IN ('failed','verified','replay','rest') ORDER BY slot DESC, finished DESC LIMIT 1),
  'observations',(SELECT jsonb_agg(to_jsonb(x) ORDER BY days) FROM observations x)
) FROM control c LEFT JOIN last_ok v ON true
$$;
REVOKE ALL ON FUNCTION public.aegis_health_v2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aegis_health_v2() TO anonymous, authenticated;
CREATE VIEW public.paper_health WITH (security_barrier=true) AS SELECT public.aegis_health_v2() AS summary;
REVOKE ALL ON public.paper_health FROM PUBLIC;
GRANT SELECT ON public.paper_health TO anonymous,authenticated;
COMMIT;
