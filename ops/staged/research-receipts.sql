-- Empty by design. No grants or permits. Separate owner review before deployment.
BEGIN;
CREATE TABLE aegis_private.research_permit (
 job text NOT NULL CHECK(job IN ('method','training','review','challenger','benchmark','digest')),
 slot bigint NOT NULL, expires bigint NOT NULL CHECK(expires>slot AND expires<=slot+600),
 build text NOT NULL CHECK(build ~ '^[a-f0-9]{40}$'), enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(job,slot)
);
CREATE TABLE aegis_private.research_receipt (
 job text NOT NULL, slot bigint NOT NULL, result_hash text NOT NULL CHECK(result_hash ~ '^[a-f0-9]{64}$'),
 n integer NOT NULL CHECK(n>=0), finished timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(job,slot), FOREIGN KEY(job,slot) REFERENCES aegis_private.research_permit(job,slot)
);
REVOKE ALL ON aegis_private.research_permit,aegis_private.research_receipt FROM PUBLIC;
COMMIT;
