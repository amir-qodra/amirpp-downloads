ALTER TABLE users ADD COLUMN ref_code TEXT;
ALTER TABLE users ADD COLUMN referred_by TEXT;
ALTER TABLE users ADD COLUMN ref_rewarded INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL,
  invitee_id TEXT,
  code TEXT,
  status TEXT NOT NULL DEFAULT 'signed_up',
  reward INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  rewarded_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_ref_code ON users(ref_code);
