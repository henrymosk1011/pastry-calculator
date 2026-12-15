/* Each ingredient and pastry is one row. "data" is the record as JSON.
   "field_ts" remembers when each field last changed, so the newest change wins. */

CREATE TABLE ingredients (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  field_ts TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pastries (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  field_ts TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT 0
);

/* Photos are shrunk on the phone to under 300 KB before they get here. */
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

/* One row per device that typed the right PIN. Only a hash of the token is kept. */
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

/* Counts wrong PIN tries. After 5, the PIN screen is locked for 15 minutes. */
CREATE TABLE login_guard (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0
);

INSERT INTO login_guard (id, fails, locked_until) VALUES (1, 0, 0);
