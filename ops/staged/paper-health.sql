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
), history AS (
  SELECT h.slot,h.state,h.finished,a.build, h.stage,
    h.verified IS TRUE AND h.state='committed' AND h.started>=h.slot AND h.finished>=h.started
    AND h.finished<=least(c.at,h.slot+interval '10 minutes')
    AND h.receipt->>'forward'='true' AND h.receipt->>'lab'='ok'
    AND h.receipt->>'backlog'='0' AND h.receipt->'components'='[]'::jsonb
    AND (h.receipt->>'dataAsOf')::bigint>(h.receipt->>'before')::bigint
    AND (h.receipt->>'dataAsOf')::bigint>=(h.receipt->>'requiredThrough')::bigint AS ok
  FROM aegis_private.scheduler_health h
  JOIN aegis_private.scheduler_attempt a ON a.id=h.id CROSS JOIN control c
  WHERE h.slot BETWEEN c.at-interval '28 days' AND c.at
), last_ok AS (
  SELECT h.* FROM history h JOIN control c ON h.build=c.build WHERE h.ok ORDER BY h.slot DESC LIMIT 1
), observations AS (
  SELECT days, count(*) FILTER(WHERE ok) AS verified,
    count(*) FILTER(WHERE ok AND finished>slot+interval '4 minutes') AS late,
    count(*) FILTER(WHERE state='failed' OR (state='committed' AND ok IS NOT TRUE)) AS failed,
    count(*) FILTER(WHERE state='replay') AS replay,count(*) FILTER(WHERE state='duplicate') AS duplicates
  FROM (VALUES (7),(28)) p(days) CROSS JOIN control c
  LEFT JOIN history h ON h.slot>c.at-days*interval '1 day' GROUP BY days
)
SELECT jsonb_build_object(
  'asOf',floor(extract(epoch from c.at)), 'build',c.build,'paused',c.mode='paused',
  'window',CASE WHEN c.mode='cloudflare' THEN jsonb_build_object(
    'start',extract(epoch from c.active_from),'end',extract(epoch from c.active_until)) END,
  'watchSlot',extract(epoch from c.checked),'incident',c.incident,
  'verifiedSlot',extract(epoch from v.slot),'verifiedAt',extract(epoch from v.finished),
  'failedStage',(SELECT CASE WHEN state='failed' OR (state='committed' AND ok IS NOT TRUE)
     THEN CASE WHEN stage IN ('source','market','publish','learner','forward','delivery') THEN stage ELSE 'unknown' END END
     FROM history WHERE state IN ('failed','committed') ORDER BY slot DESC, finished DESC LIMIT 1),
  'observations',(SELECT jsonb_agg(to_jsonb(x) ORDER BY days) FROM observations x)
) FROM control c LEFT JOIN last_ok v ON true
$$;
REVOKE ALL ON FUNCTION public.aegis_health_v2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aegis_health_v2() TO anonymous, authenticated;
CREATE VIEW public.paper_health WITH (security_barrier=true) AS SELECT public.aegis_health_v2() AS summary;
REVOKE ALL ON public.paper_health FROM PUBLIC;
GRANT SELECT ON public.paper_health TO anonymous,authenticated;
COMMIT;
