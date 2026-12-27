CREATE TABLE worker_sample (
 instance uuid PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 cpu double precision NOT NULL,
 rss bigint NOT NULL,
 heap bigint NOT NULL,
 lag double precision,
 capacity integer NOT NULL,
 active integer NOT NULL
);
