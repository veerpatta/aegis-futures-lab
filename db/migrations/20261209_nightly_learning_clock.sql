-- Widen the allowed dispatch log routes in one statement.
ALTER TABLE public.engine_clock
  DROP CONSTRAINT engine_clock_route_check,
  ADD CONSTRAINT engine_clock_route_check CHECK (route IN ('engine', 'learn', 'review', 'nightly-learn'));
