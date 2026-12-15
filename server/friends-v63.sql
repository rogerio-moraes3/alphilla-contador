-- Executar uma única vez na atualização de uma base V6.2.
-- Membros anteriores precisam confirmar antes do primeiro envio automático.
ALTER TABLE friend_scores ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE friend_scores ADD COLUMN joined INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN membership TEXT NOT NULL DEFAULT '';
ALTER TABLE friend_scores ADD COLUMN starts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN ends INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN finished INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN capacity INTEGER NOT NULL DEFAULT 10;
ALTER TABLE friend_scores ADD COLUMN mode TEXT NOT NULL DEFAULT 'best';
ALTER TABLE friend_scores ADD COLUMN rules INTEGER NOT NULL DEFAULT 1;
ALTER TABLE friend_scores ADD COLUMN accepted INTEGER NOT NULL DEFAULT 1;
ALTER TABLE friend_scores ADD COLUMN posted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE friend_scores ADD COLUMN previous_score INTEGER;
UPDATE friend_scores SET previous_score=score,starts=unixepoch(first||'T00:00:00-03:00')*1000, ends=unixepoch(last||'T00:00:00-03:00')*1000+86400000;
CREATE TABLE friend_results(
 id TEXT NOT NULL,account TEXT NOT NULL, nickname TEXT NOT NULL,score INTEGER NOT NULL,
 place INTEGER NOT NULL, winner INTEGER NOT NULL, finished INTEGER NOT NULL, PRIMARY KEY(id,account)
);
CREATE TRIGGER friend_finish AFTER UPDATE OF closed ON friend_scores
WHEN NEW.owner=1 AND NEW.closed=1 AND OLD.closed=0
BEGIN
 INSERT INTO friend_results(id,account,nickname,score,place,winner,finished)
 SELECT NEW.id,account,nickname,total,pos,
  (pos=1 AND total>0 AND (NEW.mode='best' OR total>=NEW.goal)),NEW.finished
 FROM (SELECT account,nickname,COALESCE(score,0) total,RANK() OVER(ORDER BY COALESCE(score,0) DESC) pos
 FROM friend_scores WHERE id=NEW.id AND present=1 AND accepted=NEW.rules);
END;
CREATE TRIGGER friend_win AFTER UPDATE OF revision ON friend_scores
WHEN NEW.revision>OLD.revision
BEGIN
 UPDATE friend_scores SET closed=1,finished=NEW.posted
 WHERE id=NEW.id AND owner=1 AND closed=0 AND mode='first' AND NEW.score>=goal;
END;
-- Preserva os resultados anteriores sem reabrir desafios ou inventar horário.
INSERT INTO friend_results(id,account,nickname,score,place,winner,finished)
SELECT id,account,nickname,total,pos,0,-1 FROM
 (SELECT m.id,m.account,m.nickname,COALESCE(m.score,0) total,
 RANK() OVER(PARTITION BY m.id ORDER BY COALESCE(m.score,0) DESC) pos
 FROM friend_scores m JOIN friend_scores c ON c.id=m.id AND c.owner=1
 WHERE c.closed=1 AND m.present=1);
