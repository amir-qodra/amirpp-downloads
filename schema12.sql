CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT,
  handle TEXT,
  channel TEXT,
  last_message TEXT,
  last_at TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  source TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_user_handle ON notes(user_id, handle);
