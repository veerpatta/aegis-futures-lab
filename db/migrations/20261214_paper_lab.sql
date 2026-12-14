-- Additive. No changes to learner, account, prices, or order tables.
-- The existing engine role owns the private schema. Run once in one transaction.
CREATE SCHEMA IF NOT EXISTS aegis_private;

CREATE TABLE aegis_private.lab_registrations (
  version text PRIMARY KEY,
  registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  code_sha text NOT NULL
);

CREATE TABLE aegis_private.lab_observations (
  version text NOT NULL REFERENCES aegis_private.lab_registrations(version),
  symbol text NOT NULL CHECK (symbol IN ('MES','MNQ')),
  cutoff bigint NOT NULL CHECK (cutoff % 300 = 0),
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reading jsonb NOT NULL,
  PRIMARY KEY(version,symbol,cutoff),
  CHECK (saved_at BETWEEN to_timestamp(cutoff) AND to_timestamp(cutoff + 1200)),
  CHECK (reading->>'symbol' = symbol AND (reading->>'through')::bigint = cutoff)
);

-- Optional owner-supplied classified contract counts and contemporaneous book.
-- One vendor and one immutable observation per contract and five-minute bucket.
CREATE TABLE aegis_private.lab_order_flow (
  symbol text NOT NULL CHECK(symbol IN ('MES','MNQ')),
  bar_time bigint NOT NULL CHECK(bar_time%300=0),
  vendor text NOT NULL CHECK(length(vendor) BETWEEN 1 AND 48),
  buy_qty bigint NOT NULL CHECK(buy_qty>=0),
  sell_qty bigint NOT NULL CHECK(sell_qty>=0),
  bid_qty bigint NOT NULL CHECK(bid_qty>=0),
  ask_qty bigint NOT NULL CHECK(ask_qty>=0),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(symbol,bar_time),
  CHECK (received_at BETWEEN to_timestamp(bar_time+300) AND to_timestamp(bar_time+1500))
);

CREATE FUNCTION aegis_private.lab_guard() RETURNS trigger LANGUAGE plpgsql AS E'
BEGIN
 IF TG_OP <> ''INSERT'' THEN
  RAISE EXCEPTION ''Paper lab evidence is write-once''\073
 END IF\073
 IF TG_TABLE_NAME = ''lab_registrations'' THEN
  NEW.registered_at := clock_timestamp()\073
 ELSIF TG_TABLE_NAME = ''lab_order_flow'' THEN
  NEW.received_at := clock_timestamp()\073
 ELSE
  NEW.saved_at := clock_timestamp()\073
  IF to_timestamp(NEW.cutoff) < (SELECT registered_at FROM aegis_private.lab_registrations WHERE version=NEW.version) THEN
   RAISE EXCEPTION ''Reading predates registration''\073
  END IF\073
 END IF\073
 RETURN NEW\073
END ';

CREATE TRIGGER lab_registration_guard BEFORE INSERT OR UPDATE OR DELETE ON aegis_private.lab_registrations FOR EACH ROW EXECUTE FUNCTION aegis_private.lab_guard();
CREATE TRIGGER lab_observation_guard BEFORE INSERT OR UPDATE OR DELETE ON aegis_private.lab_observations FOR EACH ROW EXECUTE FUNCTION aegis_private.lab_guard();
CREATE TRIGGER lab_order_flow_guard BEFORE INSERT OR UPDATE OR DELETE ON aegis_private.lab_order_flow FOR EACH ROW EXECUTE FUNCTION aegis_private.lab_guard();
CREATE TRIGGER keep_lab_registrations BEFORE TRUNCATE ON aegis_private.lab_registrations FOR EACH STATEMENT EXECUTE FUNCTION aegis_private.lab_guard();
CREATE TRIGGER keep_lab_observations BEFORE TRUNCATE ON aegis_private.lab_observations FOR EACH STATEMENT EXECUTE FUNCTION aegis_private.lab_guard();
CREATE TRIGGER keep_lab_order_flow BEFORE TRUNCATE ON aegis_private.lab_order_flow FOR EACH STATEMENT EXECUTE FUNCTION aegis_private.lab_guard();
REVOKE ALL ON aegis_private.lab_registrations,aegis_private.lab_observations,aegis_private.lab_order_flow FROM PUBLIC,anonymous,authenticated;

-- Only public-market statistics and already public paper results are shared.
CREATE TABLE public.session_lab (
 version text PRIMARY KEY,
 published_at timestamptz NOT NULL DEFAULT now(),
 report jsonb NOT NULL CHECK(report->>'version'=version)
);
ALTER TABLE public.session_lab ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_lab FROM PUBLIC,anonymous,authenticated;
CREATE POLICY session_lab_read ON public.session_lab FOR SELECT TO anonymous,authenticated USING (true);
GRANT SELECT ON public.session_lab TO anonymous,authenticated;
