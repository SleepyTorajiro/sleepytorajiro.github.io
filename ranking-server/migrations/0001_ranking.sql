-- One row per player per board. board is 'all' or a date in Japan such as '2026-12-24'.
-- score is the share of well-cooked grains in hundredths of a percent (9609 = 96.09%).
CREATE TABLE scores (
  board TEXT NOT NULL,
  player TEXT NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  tosses INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (board, player)
) WITHOUT ROWID;
CREATE INDEX scores_order ON scores (board, score DESC, tosses DESC, at);

-- How many players hold each result, so a rank is found without reading every row.
CREATE TABLE tally_score (board TEXT NOT NULL, score INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (board, score)) WITHOUT ROWID;
CREATE TABLE tally_tosses (board TEXT NOT NULL, score INTEGER NOT NULL, tosses INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (board, score, tosses)) WITHOUT ROWID;

-- When the player's last accepted game began. A game can be registered only once.
CREATE TABLE players (player TEXT PRIMARY KEY, last_start INTEGER NOT NULL) WITHOUT ROWID;

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
INSERT INTO settings VALUES ('signing_key', lower(hex(randomblob(32))));
