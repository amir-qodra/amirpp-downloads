ALTER TABLE users ADD COLUMN daily_limit INTEGER NOT NULL DEFAULT 300;
ALTER TABLE users ADD COLUMN hourly_limit INTEGER NOT NULL DEFAULT 40;
ALTER TABLE users ADD COLUMN warmup_start TEXT;
ALTER TABLE users ADD COLUMN optin_only INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'safe';
ALTER TABLE users ADD COLUMN cooldown_until TEXT;
ALTER TABLE campaigns ADD COLUMN stopped_reason TEXT;
ALTER TABLE campaigns ADD COLUMN fail_streak INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS blocklist (
  user_id TEXT NOT NULL, contact_key TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, contact_key)
);
CREATE TABLE IF NOT EXISTS protection_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plog_user ON protection_log (user_id, id);
CREATE TABLE IF NOT EXISTS contact_touch (
  user_id TEXT NOT NULL, contact_key TEXT NOT NULL, last_sent_at TEXT NOT NULL,
  PRIMARY KEY (user_id, contact_key)
);
