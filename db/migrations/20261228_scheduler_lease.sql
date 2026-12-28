-- Apply only on top of the original canary, drained, while both roles are NOLOGIN.
-- Only widen the existing duration constraint. Writer fences and receipts stay intact.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE aegis_private.scheduler_control IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM aegis_private.scheduler_control WHERE singleton AND mode='paused')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('aegis_scheduler','aegis_watchdog') AND rolcanlogin)
     OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='aegis_private.scheduler_control'::regclass
       AND conname='scheduler_control_check' AND contype='c'
       AND pg_get_constraintdef(oid) LIKE '%02:00:00%') THEN
    RAISE EXCEPTION 'Expected a paused two-hour canary and disabled logins';
  END IF;
END $$;
ALTER TABLE aegis_private.scheduler_control DROP CONSTRAINT scheduler_control_check,
  ADD CONSTRAINT scheduler_control_lease CHECK (mode <> 'cloudflare' OR
    (build IS NOT NULL AND active_from IS NOT NULL AND active_until IS NOT NULL
     AND isfinite(active_from) AND isfinite(active_until)
     AND active_until-active_from BETWEEN interval '10 minutes' AND interval '24 hours'));
COMMIT;
