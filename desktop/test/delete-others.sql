-- حذف كل الحسابات ما عدا المالك Amir وكل بياناتها
-- (نسخة احتياطية كاملة اتعملت قبل التنفيذ: /downloads/amirpp-backup-2026-12-27.json + amirpp-backup-full.sql)

DELETE FROM campaign_log WHERE campaign_id IN (SELECT id FROM campaigns WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir'));
DELETE FROM contact_touch WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM campaigns WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM receipts WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM notes WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM senders WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM wa_bridge WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM user_data WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM blocklist WHERE user_id <> (SELECT id FROM users WHERE username = 'Amir');
DELETE FROM users WHERE username <> 'Amir';
