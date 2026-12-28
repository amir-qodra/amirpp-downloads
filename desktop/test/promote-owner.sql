UPDATE users SET owner = 1, role = 'admin', unlimited = 1, unlimited_expiry = '2099-12-31T23:59:59.000Z',
  remaining = 999999, wa_daily_limit = COALESCE(NULLIF(wa_daily_limit, 0), 100)
WHERE username = 'Amir';

UPDATE receipts SET status = 'rejected', decided_at = '2026-12-27T21:10:00.000Z',
  note = 'ألغي — حساب المالك مش بيدفع'
WHERE username = 'Amir' AND status = 'pending';
