CREATE TABLE IF NOT EXISTS inbox_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'facebook',
  direction TEXT NOT NULL DEFAULT 'in',
  sender_id TEXT,
  sender_name TEXT,
  text TEXT,
  ts INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  simulated INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_inbox_user ON inbox_messages(user_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_inbox_conv ON inbox_messages(user_id, conversation_id, ts);
