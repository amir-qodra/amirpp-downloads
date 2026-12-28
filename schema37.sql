CREATE TABLE IF NOT EXISTS desk_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  sender_id TEXT,
  action TEXT,
  detail TEXT,
  at TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_desk_log_user ON desk_log(user_id, created_at DESC);
