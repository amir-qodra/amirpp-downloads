-- دورة الاشتراك: خطة + بداية + انتهاء (تجديد يدوي فقط)
ALTER TABLE users ADD COLUMN plan_id TEXT;
ALTER TABLE users ADD COLUMN plan_started_at TEXT;
ALTER TABLE users ADD COLUMN plan_expires_at TEXT;
ALTER TABLE users ADD COLUMN plan_period TEXT;
