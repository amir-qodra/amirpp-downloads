CREATE TABLE IF NOT EXISTS ad_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected',
  account_name TEXT NOT NULL DEFAULT '',
  page_name TEXT NOT NULL DEFAULT '',
  page_id TEXT NOT NULL DEFAULT '',
  connected_at TEXT,
  updated_at TEXT,
  UNIQUE(user_id, channel)
);
