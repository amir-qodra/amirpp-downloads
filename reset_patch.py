p = '/workspace/mc/src/worker.js'
s = open(p).read()

def rep(a, b):
    global s
    assert a in s, 'MISSING: ' + a[:90]
    s = s.replace(a, b, 1)

# reset endpoints before login handler (public)
rep("""  if (path === '/api/login' && method === 'POST') {""",
"""  const rm = path.match(/^\\/api\\/reset\\/([a-f0-9]{32,64})$/);
  if (rm && method === 'GET') {
    const row = await env.DB.prepare('SELECT * FROM reset_tokens WHERE token = ?').bind(rm[1]).first();
    if (!row || row.used || new Date(row.expires_at).getTime() < Date.now()) return fail('اللينك انتهى أو مستخدم قبل كده', 410);
    const u = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(row.user_id).first();
    return json({ username: u ? u.username : '' });
  }

  if (rm && method === 'POST') {
    const body = await readBody(request);
    const password = String((body && body.password) || '');
    if (password.length < 6) return fail('كلمة السر لازم ٦ حروف على الأقل');
    const row = await env.DB.prepare('SELECT * FROM reset_tokens WHERE token = ?').bind(rm[1]).first();
    if (!row || row.used || new Date(row.expires_at).getTime() < Date.now()) return fail('اللينك انتهى أو مستخدم قبل كده', 410);
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(row.user_id).first();
    if (!target) return fail('المستخدم مش موجود', 404);
    const salt = randomHex(16);
    const hash = await pbkdf2(password, salt);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?').bind(hash, salt, target.id),
      env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE token = ?').bind(row.token),
    ]);
    await audit(env, target, 'password_reset_link_used', 'تغيير كلمة السر من لينك استعادة (كل الجلسات اتلغت)', request);
    return json({ ok: true });
  }

  if (path === '/api/login' && method === 'POST') {""")

# admin: generate reset link
rep("""  if (path === '/api/admin/audit' && method === 'GET') {""",
"""  if (path === '/api/admin/reset-link' && method === 'POST') {
    const body = await readBody(request);
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind((body && body.id) || '').first();
    if (!target) return fail('المستخدم مش موجود', 404);
    const token = randomHex(24);
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO reset_tokens (token, user_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)')
      .bind(token, target.id, expires, new Date().toISOString())
      .run();
    await audit(env, user, 'password_reset_link', 'لينك تغيير باسورد للمستخدم ' + target.username, request);
    return json({ link: '/reset?t=' + token, expires });
  }

  if (path === '/api/admin/audit' && method === 'GET') {""")

# admin users list: last purchase info
rep("""    const rows = await env.DB.prepare(
      'SELECT id, username, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, page_ref, blocked_reason, status, balance_expiry, unlimited, unlimited_expiry FROM users ORDER BY created_at ASC',
    ).all();
    return json({ users: (rows.results || []).map(publicUser) });""",
"""    const rows = await env.DB.prepare(
      'SELECT id, username, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, page_ref, blocked_reason, status, balance_expiry, unlimited, unlimited_expiry FROM users ORDER BY created_at ASC',
    ).all();
    const users = (rows.results || []).map(publicUser);
    const purchases = await env.DB.prepare(
      `SELECT user_id, MAX(created_at) AS last_at, COUNT(*) AS n FROM receipts WHERE status = 'approved' GROUP BY user_id`,
    ).all();
    const map = new Map((purchases.results || []).map((r) => [r.user_id, r]));
    for (const u of users) {
      const p = map.get(u.id);
      u.lastPurchase = p ? p.last_at : null;
      u.purchases = p ? p.n : 0;
    }
    return json({ users });""")

open(p, 'w').write(s)
print('reset flow patched')
