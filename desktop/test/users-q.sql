SELECT u.username, u.role, COALESCE(u.owner,0) AS owner, u.remaining, u.plan_id, u.plan_expires_at, u.created_at,
  (SELECT COUNT(*) FROM campaigns c WHERE c.user_id = u.id) AS camps,
  (SELECT COUNT(*) FROM receipts r WHERE r.user_id = u.id AND r.status = 'approved') AS paid
FROM users u ORDER BY u.created_at;
