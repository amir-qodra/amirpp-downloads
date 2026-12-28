CREATE TABLE IF NOT EXISTS senders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'whatsapp_browser', status TEXT NOT NULL DEFAULT 'safe',
  daily_limit INTEGER NOT NULL DEFAULT 100, hourly_limit INTEGER NOT NULL DEFAULT 20,
  warmup_start TEXT, cooldown_until TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_senders_user ON senders (user_id, channel);
ALTER TABLE campaign_log ADD COLUMN sender_id TEXT;
