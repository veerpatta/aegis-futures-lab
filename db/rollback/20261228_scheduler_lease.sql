BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE aegis_private.scheduler_control IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM aegis_private.scheduler_control WHERE singleton AND mode='paused')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('aegis_scheduler','aegis_watchdog') AND rolcanlogin) THEN
    RAISE EXCEPTION 'Pause the lease and disable logins before rollback';
  END IF;
END $$;
ALTER TABLE aegis_private.scheduler_control DROP CONSTRAINT scheduler_control_lease,
  ADD CONSTRAINT scheduler_control_check CHECK (mode <> 'cloudflare' OR
    (build IS NOT NULL AND active_from IS NOT NULL AND active_until IS NOT NULL
     AND isfinite(active_from) AND isfinite(active_until)
     AND active_until-active_from BETWEEN interval '10 minutes' AND interval '2 hours'));
COMMIT;
