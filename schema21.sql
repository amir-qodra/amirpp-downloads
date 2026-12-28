ALTER TABLE users ADD COLUMN owner INTEGER NOT NULL DEFAULT 0;
UPDATE users SET owner = 1, unlimited = 1, unlimited_expiry = '2099-12-31T23:59:59.000Z' WHERE username = 'amir';
