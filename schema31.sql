CREATE TABLE IF NOT EXISTS connect_states (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  created_at TEXT
);
ALTER TABLE ad_accounts ADD COLUMN token TEXT DEFAULT '';
