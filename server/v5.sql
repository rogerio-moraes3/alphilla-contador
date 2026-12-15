-- Banco exclusivo do Contador. Sem dados de uso ou de identificação pessoal.
CREATE TABLE IF NOT EXISTS installs (
 id TEXT PRIMARY KEY, session_hash TEXT UNIQUE NOT NULL, trial_end INTEGER NOT NULL,
 recovery TEXT UNIQUE, deadline INTEGER, selection TEXT, offer_until INTEGER
);
CREATE TABLE IF NOT EXISTS purchases (
 reference TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES installs(id),
 route TEXT NOT NULL, amount INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
 used_selection TEXT UNIQUE, base_ref TEXT REFERENCES purchases(reference), provider TEXT UNIQUE, state TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS by_install ON purchases(account,state);
CREATE UNIQUE INDEX IF NOT EXISTS single_pending ON purchases(account) WHERE state IN ('open','pending');
CREATE UNIQUE INDEX IF NOT EXISTS single_plan ON purchases(account,route) WHERE state='approved';
CREATE VIEW IF NOT EXISTS paid AS
 SELECT p.* FROM purchases p WHERE state='approved' AND
 (route!='BASIC_TO_PREMIUM' OR EXISTS(SELECT 1 FROM purchases b WHERE b.reference=p.base_ref
 AND b.account=p.account AND b.route='BASIC_DIRECT' AND b.state='approved'));
