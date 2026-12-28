CREATE TABLE IF NOT EXISTS wa_bridge (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pairing',
  info TEXT,
  created_at TEXT NOT NULL,
  last_seen TEXT
);
CREATE INDEX IF NOT EXISTS idx_wa_bridge_user ON wa_bridge(user_id);
CREATE INDEX IF NOT EXISTS idx_wa_bridge_sender ON wa_bridge(sender_id);

CREATE TABLE IF NOT EXISTS wa_queue (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  sender_id TEXT,
  contact_key TEXT,
  name TEXT,
  handle TEXT,
  body TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_wa_queue_pending ON wa_queue(sender_id, status, created_at);
