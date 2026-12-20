ALTER TABLE work_chain
 ADD COLUMN request_cap integer NOT NULL DEFAULT 16 CHECK(request_cap BETWEEN 1 AND 48),
 ADD COLUMN requests integer NOT NULL DEFAULT 0 CHECK(requests BETWEEN 0 AND request_cap),
 ADD COLUMN receipts jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN recoveries integer NOT NULL DEFAULT 0 CHECK(recoveries BETWEEN 0 AND 2),
 ADD COLUMN blocked boolean NOT NULL DEFAULT false;
