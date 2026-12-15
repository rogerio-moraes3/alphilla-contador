CREATE TABLE IF NOT EXISTS friend_scores (
 id TEXT NOT NULL, account TEXT NOT NULL, owner INTEGER NOT NULL, nickname TEXT NOT NULL,
 first TEXT NOT NULL, last TEXT NOT NULL, metric TEXT NOT NULL, goal INTEGER NOT NULL,
 score INTEGER, closed INTEGER NOT NULL DEFAULT 0, present INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(id,account), UNIQUE(id,nickname)
);
CREATE INDEX IF NOT EXISTS friends_by_account ON friend_scores(account,present,last);
CREATE UNIQUE INDEX IF NOT EXISTS friends_owner ON friend_scores(id) WHERE owner=1;
