CREATE TABLE IF NOT EXISTS terms_acceptances (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  username TEXT,
  version TEXT,
  text_hash TEXT,
  accepted_at TEXT,
  ip TEXT,
  device_id TEXT
);
