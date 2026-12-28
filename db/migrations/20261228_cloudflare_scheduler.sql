-- Apply once as the schema owner, using a transaction-capable SQL client.
-- Installs inert in legacy mode. No LOGIN, credentials or schedule are created.
BEGIN;
CREATE ROLE aegis_scheduler NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE aegis_watchdog NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public, aegis_private TO aegis_scheduler, aegis_watchdog;
CREATE TABLE aegis_private.scheduler_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  mode text NOT NULL DEFAULT 'legacy' CHECK (mode IN ('legacy','paused','cloudflare')),
  build text CHECK (build ~ '^[0-9a-f]{40}$'),
  active_from timestamptz, active_until timestamptz,
  CHECK (mode <> 'cloudflare' OR (build IS NOT NULL AND active_from IS NOT NULL AND active_until IS NOT NULL
    AND isfinite(active_from) AND isfinite(active_until)
    AND active_until-active_from BETWEEN interval '10 minutes' AND interval '2 hours'))
);
INSERT INTO aegis_private.scheduler_control DEFAULT VALUES;
CREATE TABLE aegis_private.scheduler_attempt (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slot timestamptz NOT NULL, started timestamptz NOT NULL, finished timestamptz,
  build text NOT NULL CHECK (build ~ '^[0-9a-f]{40}$'),
  state text NOT NULL DEFAULT 'running'
    CHECK (state IN ('running','committed','skipped','failed','duplicate','replay','fenced')),
  stage text NOT NULL DEFAULT 'claim',
  receipt jsonb,
  CHECK ((state='running') = (finished IS NULL)),
  CHECK ((state='committed') = (receipt IS NOT NULL))
);
CREATE INDEX scheduler_recent ON aegis_private.scheduler_attempt(slot DESC);
-- The audit row and all its effects commit in the same transaction.
CREATE UNIQUE INDEX scheduler_single_commit ON aegis_private.scheduler_attempt(slot)
  WHERE state IN ('committed','skipped');
CREATE TABLE aegis_private.scheduler_watch (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  checked timestamptz, incident jsonb, last_notice timestamptz
);
INSERT INTO aegis_private.scheduler_watch DEFAULT VALUES;
REVOKE ALL ON aegis_private.scheduler_control, aegis_private.scheduler_attempt, aegis_private.scheduler_watch
  FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON aegis_private.scheduler_control, aegis_private.scheduler_attempt TO aegis_scheduler, aegis_watchdog;
GRANT INSERT, UPDATE (state,stage,finished,receipt) ON aegis_private.scheduler_attempt TO aegis_scheduler;
GRANT SELECT, UPDATE (checked,incident,last_notice) ON aegis_private.scheduler_watch TO aegis_watchdog;
CREATE TABLE aegis_private.scheduler_notice (
  id text PRIMARY KEY, incident_id text NOT NULL, due timestamptz NOT NULL UNIQUE,
  kind text NOT NULL CHECK(kind IN ('opened','reminder','recovered')), reason text NOT NULL,
  channel text NOT NULL CHECK(channel IN ('workers-logs','telegram')),
  emitted_at timestamptz, telegram_ack_at timestamptz,
  CHECK (telegram_ack_at IS NULL OR (channel='telegram' AND emitted_at IS NOT NULL))
);
REVOKE ALL ON aegis_private.scheduler_notice FROM PUBLIC, anonymous, authenticated;
GRANT SELECT, INSERT(id,incident_id,due,kind,reason,channel), UPDATE(emitted_at,telegram_ack_at)
  ON aegis_private.scheduler_notice TO aegis_watchdog;

ALTER TABLE public.experiment_runs DROP CONSTRAINT experiment_runs_trigger_check,
  ADD CONSTRAINT experiment_runs_trigger_check CHECK (trigger IN ('neon','github','manual','test','cloudflare'));

-- FOR SHARE orders handoff with the last in-flight commit. A transaction lock
-- works with transaction-mode pooling and disappears on backend disconnect.
CREATE FUNCTION aegis_private.claim_slot(attempt bigint) RETURNS text LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ctrl aegis_private.scheduler_control; a aegis_private.scheduler_attempt;
BEGIN
  SELECT * INTO STRICT ctrl FROM aegis_private.scheduler_control WHERE singleton FOR SHARE;
  SELECT * INTO STRICT a FROM aegis_private.scheduler_attempt WHERE id=attempt AND state='running' FOR UPDATE;
  IF session_user <> 'aegis_scheduler' OR ctrl.mode <> 'cloudflare' OR a.build <> ctrl.build
    OR a.slot < ctrl.active_from OR a.slot + interval '10 minutes' > ctrl.active_until
    OR clock_timestamp() >= ctrl.active_until THEN RETURN 'fenced'; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('aegis:paper-scheduler',0)) THEN RETURN 'busy'; END IF;
  IF EXISTS (SELECT FROM aegis_private.scheduler_attempt WHERE slot=a.slot AND state IN ('committed','skipped'))
    THEN RETURN 'duplicate'; END IF;
  IF clock_timestamp() < a.slot OR clock_timestamp() >= a.slot + interval '10 minutes' OR
     EXISTS (SELECT FROM aegis_private.scheduler_attempt WHERE slot>a.slot AND state IN ('committed','skipped'))
    THEN RETURN 'replay'; END IF;
  PERFORM set_config('aegis.scheduler_tx', pg_current_xact_id()::text, true);
  RETURN 'claimed';
END $$;
REVOKE ALL ON FUNCTION aegis_private.claim_slot(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis_private.claim_slot(bigint) TO aegis_scheduler;

-- A dispatch of an older revision cannot opt itself into the new writer.
-- Require the isolated login *and* a claim in this transaction. Use a fresh
-- login with no role memberships. Remove the old privileged job secret before
-- cutover. Administrators with DDL rights can always remove database guards.
CREATE FUNCTION aegis_private.guard_scheduler() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE owner_mode text; starts timestamptz; expires timestamptz;
BEGIN
  SELECT mode,active_from,active_until INTO STRICT owner_mode,starts,expires FROM aegis_private.scheduler_control WHERE singleton FOR SHARE;
  IF (owner_mode='legacy' AND session_user <> 'aegis_scheduler') OR
    (owner_mode='cloudflare' AND session_user='aegis_scheduler'
     AND clock_timestamp() >= starts AND clock_timestamp() < expires
     AND current_setting('aegis.scheduler_tx',true) = pg_current_xact_id()::text) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Aegis paper scheduler writer fenced';
END $$;
REVOKE ALL ON FUNCTION aegis_private.guard_scheduler() FROM PUBLIC;
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['public.engine_runs','public.signals','public.zones','public.signal_excursion',
    'public.shadow_signals','public.context_daily','public.experiment_source_batches','public.experiment_source_ideas',
    'public.ai_shadow_snapshots','public.ai_shadow_bars','public.ai_shadow_bar_revisions',
    'public.tm_filter_studies','public.tm_filter_calls','public.tm_filter_looks','public.session_lab',
    'aegis_private.lab_observations','aegis_private.lab_registrations'] LOOP
    EXECUTE format('CREATE TRIGGER scheduler_guard BEFORE INSERT OR UPDATE OR DELETE ON %s FOR EACH STATEMENT EXECUTE FUNCTION aegis_private.guard_scheduler()', tab::regclass);
  END LOOP;
END $$;
CREATE TRIGGER scheduler_guard BEFORE INSERT OR UPDATE ON public.bars_5m FOR EACH ROW
  WHEN (NEW.source='yahoo') EXECUTE FUNCTION aegis_private.guard_scheduler();
CREATE TRIGGER scheduler_guard BEFORE INSERT OR UPDATE ON public.research_observations FOR EACH ROW
  WHEN (NEW.source='yahoo' AND NEW.recovery_id IS NULL) EXECUTE FUNCTION aegis_private.guard_scheduler();
CREATE TRIGGER scheduler_guard BEFORE INSERT ON public.bot_policy FOR EACH ROW
  WHEN (NEW.actor='breaker') EXECUTE FUNCTION aegis_private.guard_scheduler();
CREATE TRIGGER scheduler_guard BEFORE INSERT OR UPDATE ON public.learned_stats FOR EACH ROW
  WHEN (NEW.stat_key='daily_funnel') EXECUTE FUNCTION aegis_private.guard_scheduler();
CREATE TRIGGER scheduler_guard BEFORE INSERT ON public.experiment_runs FOR EACH ROW
  WHEN (NEW.job='tick') EXECUTE FUNCTION aegis_private.guard_scheduler();
CREATE TRIGGER scheduler_guard BEFORE UPDATE ON public.experiment_account FOR EACH STATEMENT
  EXECUTE FUNCTION aegis_private.guard_scheduler();

-- Narrow grants. Policies never give more than the matching SQL grants.
DO $$
DECLARE tab text; perms text; seq text;
BEGIN
  FOR tab, perms IN SELECT * FROM (VALUES
    ('bars_5m','SELECT,INSERT,UPDATE'),('signals','SELECT,INSERT,UPDATE'),('zones','SELECT,INSERT,UPDATE,DELETE'),
    ('learned_stats','SELECT,INSERT,UPDATE'),('signal_excursion','SELECT,INSERT,UPDATE'),
    ('context_daily','SELECT,INSERT,UPDATE'),('shadow_signals','SELECT,INSERT,UPDATE'),
    ('bot_policy','SELECT,INSERT'),('engine_runs','SELECT,INSERT'),('model_registry','SELECT'),
    ('research_observations','SELECT,INSERT,UPDATE'),('ai_shadow_studies','SELECT'),
    ('ai_shadow_snapshots','SELECT,INSERT'),('ai_shadow_bars','SELECT,INSERT'),('ai_shadow_bar_revisions','SELECT,INSERT'),
    ('experiment_source_batches','SELECT,INSERT'),('experiment_source_ideas','SELECT,INSERT'),
    ('experiments','SELECT,UPDATE'),('experiment_runs','SELECT,INSERT,UPDATE'),('experiment_account','SELECT,UPDATE'),
    ('experiment_changes','SELECT,INSERT'),('experiment_pointer','SELECT,UPDATE'),('experiment_model_versions','SELECT,UPDATE'),
    ('experiment_decisions','SELECT,INSERT'),('experiment_positions','SELECT,INSERT,UPDATE'),
    ('experiment_outcomes','SELECT,INSERT,UPDATE'),('experiment_fills','SELECT,INSERT'),
    ('experiment_shadow_scores','SELECT,INSERT'),('experiment_equity','SELECT,INSERT'),
    ('experiment_evaluations','SELECT'),('experiment_datasets','SELECT'),
    ('tm_filter_studies','SELECT,INSERT'),('tm_filter_calls','SELECT,INSERT'),('tm_filter_looks','SELECT,INSERT'),
    ('session_lab','SELECT,INSERT,UPDATE')) AS g(t,p) LOOP
    EXECUTE format('GRANT %s ON public.%I TO aegis_scheduler', perms, tab);
    EXECUTE format('CREATE POLICY scheduler_job ON public.%I TO aegis_scheduler USING (true) WITH CHECK (true)',tab);
    IF perms LIKE '%INSERT%' THEN
      FOR seq IN SELECT pg_get_serial_sequence(format('public.%I',tab),column_name)
        FROM information_schema.columns WHERE table_schema='public' AND table_name=tab AND column_name='id'
      LOOP
        IF seq IS NOT NULL THEN EXECUTE format('GRANT USAGE ON SEQUENCE %s TO aegis_scheduler',seq::regclass); END IF;
      END LOOP;
    END IF;
  END LOOP;
END $$;
GRANT SELECT ON public.experiment_overview, public.experiment_trades, aegis_private.lab_order_flow TO aegis_scheduler;
GRANT SELECT,INSERT ON aegis_private.lab_registrations,aegis_private.lab_observations TO aegis_scheduler;

-- The former Neon /tick was also the only in-app command consumer. Expose
-- just the locked command, never the command table, identity or auth tables.
-- The private capability lives for this transaction only and is consumed
-- before commit. RLS restricts the four campaign registration INSERT grants.
CREATE TABLE aegis_private.scheduler_owner_lock (
  tx xid8 PRIMARY KEY, command_id text UNIQUE NOT NULL, start_id text, authorized boolean NOT NULL
);
REVOKE ALL ON aegis_private.scheduler_owner_lock FROM PUBLIC, anonymous, authenticated, aegis_scheduler, aegis_watchdog;

CREATE FUNCTION aegis_private.scheduler_owner_next(attempt bigint)
RETURNS TABLE(id text,action text,reason text,expected_experiment_id text,authorized boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE cmd public.admin_control_commands; exp public.experiments; ok boolean; target text;
BEGIN
  IF session_user <> 'aegis_scheduler' OR current_setting('aegis.scheduler_tx',true) IS DISTINCT FROM pg_current_xact_id()::text
      OR NOT EXISTS (SELECT FROM aegis_private.scheduler_attempt a JOIN aegis_private.scheduler_control c ON c.singleton
        WHERE a.id=attempt AND a.state='running' AND c.mode='cloudflare' AND a.build=c.build
        AND a.slot>=c.active_from AND clock_timestamp()<least(c.active_until,a.slot+interval '10 minutes'))
    THEN RAISE EXCEPTION 'No active claim'; END IF;
  SELECT q.* INTO cmd FROM public.admin_control_commands q WHERE q.status='pending' ORDER BY q.created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM neon_auth."user" u JOIN private_research.aegis_owner o ON o.user_id=u.id::text
    WHERE o.singleton AND o.user_id=cmd.owner_id AND u.role='admin' AND NOT COALESCE(u.banned,false) FOR SHARE OF u;
  ok := FOUND;
  IF ok AND cmd.action='start' THEN
    SELECT e.* INTO exp FROM public.experiments e WHERE e.lineage='learner'
      ORDER BY (e.status IN ('active','paused')) DESC,e.campaign DESC LIMIT 1;
    IF cmd.expected_experiment_id IS NOT DISTINCT FROM exp.id AND (exp.id IS NULL OR exp.status IN ('locked','stopped'))
      AND NOT EXISTS (SELECT FROM public.experiment_positions p JOIN public.experiments e ON e.id=p.experiment_id
        WHERE e.lineage='learner' AND p.status IN ('open','pending_fill')) THEN
      target := 'learner-' || (coalesce(exp.campaign,0)+1);
    END IF;
  END IF;
  INSERT INTO aegis_private.scheduler_owner_lock VALUES(pg_current_xact_id(),cmd.id,target,ok);
  RETURN QUERY SELECT cmd.id,cmd.action,CASE WHEN ok THEN cmd.reason END,cmd.expected_experiment_id,ok;
END $$;
CREATE FUNCTION aegis_private.scheduler_can_start(target text) RETURNS boolean LANGUAGE sql VOLATILE
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT session_user='aegis_scheduler' AND EXISTS (SELECT FROM aegis_private.scheduler_owner_lock
    WHERE tx=pg_current_xact_id() AND authorized AND start_id=target)
$$;
CREATE FUNCTION aegis_private.scheduler_owner_audit(key text) RETURNS boolean LANGUAGE sql VOLATILE
SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT session_user='aegis_scheduler' AND EXISTS (SELECT FROM aegis_private.scheduler_owner_lock
    WHERE tx=pg_current_xact_id() AND authorized AND 'owner-command:'||command_id=key)
$$;
REVOKE ALL ON FUNCTION aegis_private.scheduler_owner_audit(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis_private.scheduler_owner_audit(text) TO aegis_scheduler;
CREATE POLICY scheduler_owner_audit ON public.experiment_changes AS RESTRICTIVE FOR INSERT TO aegis_scheduler
  WITH CHECK (actor <> 'owner' OR aegis_private.scheduler_owner_audit(event_key));
CREATE FUNCTION aegis_private.scheduler_owner_finish(command text, outcome text, message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE ok boolean;
BEGIN
  DELETE FROM aegis_private.scheduler_owner_lock WHERE tx=pg_current_xact_id() AND command_id=command RETURNING authorized INTO STRICT ok;
  IF session_user <> 'aegis_scheduler' OR NOT EXISTS
    (SELECT FROM aegis_private.scheduler_control WHERE singleton AND mode='cloudflare' AND active_until>clock_timestamp())
    OR (outcome='applied' AND (NOT ok OR NOT EXISTS
     (SELECT FROM public.experiment_changes WHERE event_key='owner-command:'||command AND actor='owner')))
    THEN RAISE EXCEPTION 'Unverified owner result'; END IF;
  UPDATE public.admin_control_commands SET status=outcome, completed_at=clock_timestamp(),result=message
    WHERE id=command AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner command changed'; END IF;
END $$;
REVOKE ALL ON FUNCTION aegis_private.scheduler_owner_next(bigint), aegis_private.scheduler_can_start(text),
  aegis_private.scheduler_owner_finish(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis_private.scheduler_owner_next(bigint), aegis_private.scheduler_can_start(text),
  aegis_private.scheduler_owner_finish(text,text,text) TO aegis_scheduler;
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['experiments','experiment_account','experiment_model_versions','experiment_pointer'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=format('public.%I',tab)::regclass)
      THEN RAISE EXCEPTION 'Registration requires row security'; END IF;
    EXECUTE format('CREATE POLICY scheduler_registration ON public.%I AS RESTRICTIVE FOR INSERT TO aegis_scheduler
      WITH CHECK (aegis_private.scheduler_can_start(%I))',tab,CASE WHEN tab='experiments' THEN 'id' ELSE 'experiment_id' END);
  END LOOP;
END $$;
GRANT INSERT(id,lineage,campaign,mode,status,capital,risk,prereg,prereg_hash,data_label,seed,started_at,execution_clock,execution_version,simulation_from)
  ON public.experiments TO aegis_scheduler;
GRANT INSERT(experiment_id,equity,peak,day_start_equity) ON public.experiment_account TO aegis_scheduler;
GRANT INSERT(id,experiment_id,kind,spec,spec_hash,week_key,registered_at,artifact,artifact_hash,status,status_reason)
  ON public.experiment_model_versions TO aegis_scheduler;
GRANT INSERT(experiment_id,model_version_id,change_id,updated_at) ON public.experiment_pointer TO aegis_scheduler;

-- The monitor sees only paper health metadata and can update only its own incident.
CREATE VIEW aegis_private.scheduler_health WITH (security_barrier=true) AS
  SELECT a.id, a.slot, a.started, a.finished, a.state, a.stage, a.receipt,
     (e.status='ok' AND e.source='cloudflare' AND b.id='engine:'||e.id AND b.source_sha=a.build
      AND t.job='tick' AND t.trigger='cloudflare' AND t.scheduled_at=a.slot AND t.code_sha=a.build
      AND t.finished_at IS NOT NULL AND (
        (t.status='ok' AND t.counts->>'publication'=b.id AND coalesce(a.receipt->>'stopped','false')='false'
          AND (t.counts->>'dataAsOf')::bigint=(a.receipt->>'dataAsOf')::bigint)
        OR (t.status='skipped' AND t.message='Campaign stopped; no virtual positions remain.'
          AND a.receipt->>'stopped'='true'))) AS verified
  FROM aegis_private.scheduler_attempt a
  LEFT JOIN public.engine_runs e ON e.id=(a.receipt->>'source')::bigint
  LEFT JOIN public.experiment_source_batches b ON b.id=a.receipt->>'batch'
  LEFT JOIN public.experiment_runs t ON t.id=(a.receipt->>'tick')::bigint;
CREATE VIEW aegis_private.scheduler_streams WITH (security_barrier=true) AS
  SELECT CASE WHEN tier='A' THEN 'A' ELSE 'B:'||split_part(dedupe_key,':',2)||':'||symbol END AS stream,
    max(signal_ts) AS newest FROM public.signals GROUP BY 1;
CREATE VIEW aegis_private.scheduler_summary WITH (security_barrier=true) AS
  SELECT (SELECT min(ran_at) FROM public.engine_runs) AS first_run,
    -- Match experiment_health without inheriting its security_invoker requirement.
    -- The monitor receives a count and no access to individual positions.
    (SELECT coalesce(max(n),0) FROM (
      SELECT count(*) AS n FROM public.experiment_positions p JOIN public.experiments e ON e.id=p.experiment_id
      WHERE e.lineage='learner' AND e.status IN ('active','paused','locked')
        AND p.status='pending_fill' AND p.updated_at<now()-interval '60 minutes' GROUP BY e.id
    ) AS counts) AS stuck;
GRANT SELECT ON aegis_private.scheduler_health, aegis_private.scheduler_streams, aegis_private.scheduler_summary TO aegis_watchdog;
COMMIT;
