import re

p = '/workspace/mc/src/worker.js'
s = open(p).read()
orig = s

def rep(a, b):
    global s
    assert a in s, 'MISSING: ' + a[:80]
    s = s.replace(a, b, 1)

# helpers
rep("async function readBody(request) {", """const clientIp = (request) => request.headers.get('cf-connecting-ip') || '0.0.0.0';

async function audit(env, user, action, detail, request) {
  try {
    await env.DB.prepare('INSERT INTO audit_log (user_id, username, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(user ? user.id : null, user ? user.username : '', action, String(detail || '').slice(0, 300), clientIp(request), new Date().toISOString())
      .run();
  } catch {
    /* السجل مينفعش يوقف الطلب */
  }
}

async function rateLimit(env, key, limit, windowSec, lockSec) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT * FROM rate_limits WHERE key = ?').bind(key).first();
  if (row && row.locked_until && new Date(row.locked_until).getTime() > now) {
    return { allowed: false, retryAfterSec: Math.ceil((new Date(row.locked_until).getTime() - now) / 1000) };
  }
  const inWindow = row && now - new Date(row.window_start).getTime() < windowSec * 1000;
  const count = (inWindow ? row.count : 0) + 1;
  const start = inWindow ? row.window_start : new Date().toISOString();
  const lockedUntil = count > limit ? new Date(now + lockSec * 1000).toISOString() : null;
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, window_start, locked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start, locked_until = excluded.locked_until`,
  ).bind(key, count, start, lockedUntil).run();
  if (lockedUntil) return { allowed: false, retryAfterSec: lockSec };
  return { allowed: true };
}

function badImageReason(dataUrl) {
  const m = /^data:(image\\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return 'الصورة لازم تكون PNG أو JPG أو WEBP';
  const bytes = m[3];
  if (bytes.length < 100) return 'الملف صغير جدًا أو تالف';
  const head = bytes.slice(0, 8);
  if (!head.startsWith('iVBORw0KG') && !head.startsWith('/9j/') && !head.startsWith('UklGR')) {
    return 'محتوى الملف مش صورة معروفة';
  }
  return null;
}

async function readBody(request) {""")

# session version check
rep("""  if (!data || !data.u || !data.e || Date.now() > data.e) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(data.u).first();
  if (!user || !user.active) return null;
  return user;""",
"""  if (!data || !data.u || !data.e || Date.now() > data.e) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(data.u).first();
  if (!user || !user.active) return null;
  if ((data.v || 0) !== (user.session_version || 1)) return null;
  return user;""")

rep("""  const payload = b64url(enc.encode(JSON.stringify({ u: user.id, e: Date.now() + SESSION_SECONDS * 1000 })));""",
"""  const payload = b64url(enc.encode(JSON.stringify({ u: user.id, e: Date.now() + SESSION_SECONDS * 1000, v: user.session_version || 1 })));""")

# login rate limits
rep("""    if (!body || !body.username || !body.password) return fail('اكتب اسم المستخدم وكلمة السر');""",
"""    if (!body || !body.username || !body.password) return fail('اكتب اسم المستخدم وكلمة السر');
    const ipLimit = await rateLimit(env, 'login:ip:' + clientIp(request), 12, 600, 900);
    if (!ipLimit.allowed) return fail('محاولات دخول كتير من نفس الشبكة. استنى ' + Math.ceil(ipLimit.retryAfterSec / 60) + ' دقيقة', 429);
    const userLimit = await rateLimit(env, 'login:user:' + String(body.username).trim().toLowerCase(), 6, 600, 900);
    if (!userLimit.allowed) return fail('محاولات كتير على الحساب ده. استنى ' + Math.ceil(userLimit.retryAfterSec / 60) + ' دقيقة', 429);""")

rep("""    if (!row) return fail('اسم المستخدم أو كلمة السر غلط', 401);
    if (!row.active) return fail('الحساب موقوف. كلم الأدمن.', 403);
    const hash = await pbkdf2(String(body.password), row.salt);
    if (!safeEqual(hash, row.pass_hash)) return fail('اسم المستخدم أو كلمة السر غلط', 401);
    const cookie = await makeSessionCookie(row, env);
    return json({ user: publicUser(row) }, 200, { 'set-cookie': cookie });""",
"""    if (!row) {
      await audit(env, null, 'login_failed', 'مستخدم غير موجود: ' + String(body.username).slice(0, 40), request);
      return fail('اسم المستخدم أو كلمة السر غلط', 401);
    }
    if (!row.active) return fail('الحساب موقوف. كلم الأدمن.', 403);
    const hash = await pbkdf2(String(body.password), row.salt);
    if (!safeEqual(hash, row.pass_hash)) {
      await audit(env, row, 'login_failed', 'كلمة سر غلط', request);
      return fail('اسم المستخدم أو كلمة السر غلط', 401);
    }
    const cookie = await makeSessionCookie(row, env);
    await audit(env, row, 'login', 'دخول ناجح', request);
    return json({ user: publicUser(row) }, 200, { 'set-cookie': cookie });""")

# signup limit
rep("""  if (path === '/api/signup' && method === 'POST') {
    const body = await readBody(request);""",
"""  if (path === '/api/signup' && method === 'POST') {
    const ipLimit = await rateLimit(env, 'signup:ip:' + clientIp(request), 5, 3600, 3600);
    if (!ipLimit.allowed) return fail('تسجيل حسابات كتير من نفس الشبكة. جرّب بعد شوية', 429);
    const body = await readBody(request);""")

# password change
rep("""    await env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?').bind(next, salt, user.id).run();
    return json({ ok: true });""",
"""    await env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?').bind(next, salt, user.id).run();
    await audit(env, user, 'password_changed', 'تغيير كلمة السر (كل الجلسات القديمة اتلغت)', request);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    const cookie = await makeSessionCookie(fresh, env);
    return json({ ok: true }, 200, { 'set-cookie': cookie });""")

# page connect
rep("""  if (path === '/api/page/connect' && method === 'POST') {
    const body = await readBody(request);""",
"""  if (path === '/api/page/connect' && method === 'POST') {
    const lim = await rateLimit(env, 'page:' + user.id, 15, 3600, 1800);
    if (!lim.allowed) return fail('محاولات ربط كتير. استنى شوية', 429);
    const body = await readBody(request);""")

rep("""      return fail('الصفحة دي استفادت من التجربة المجانية قبل كده — لازم اشتراك أو شراء ليميت', 403);""",
"""      await audit(env, user, 'page_reuse_blocked', 'محاولة ربط صفحة مستخدمة: ' + ref, request);
      return fail('الصفحة دي استفادت من التجربة المجانية قبل كده — لازم اشتراك أو شراء ليميت', 403);""")

# page log admin only
rep("""  if (path === '/api/page/log' && method === 'GET') {""",
"""  if (path === '/api/page/log' && method === 'GET') {
    if (user.role !== 'admin') return fail('الصفحة دي للأدمن بس', 403);""")

# purchase
rep("""  if (path === '/api/purchase' && method === 'POST') {
    const body = await readBody(request);""",
"""  if (path === '/api/purchase' && method === 'POST') {
    const lim = await rateLimit(env, 'purchase:' + user.id, 6, 3600, 1800);
    if (!lim.allowed) return fail('طلبات شراء كتير. استنى شوية', 429);
    const body = await readBody(request);""")

rep("""    const image = String(body.image || '');
    if (!image.startsWith('data:image/')) return fail('ارفع صورة التحويل الأول');
    if (image.length > 900_000) return fail('الصورة كبيرة. جرّب صورة أصغر');""",
"""    const image = String(body.image || '');
    if (!image) return fail('ارفع صورة التحويل الأول');
    if (image.length > 900_000) return fail('الصورة كبيرة. جرّب صورة أصغر');
    const imgErr = badImageReason(image);
    if (imgErr) return fail(imgErr);""")

rep("""    return json({ receiptId: id });""",
"""    await audit(env, user, 'purchase_request', pkg.label + ' — ' + pkg.price + ' ج.م', request);
    return json({ receiptId: id });""")

# campaigns rate limit
rep("""  if (path === '/api/campaigns' && method === 'POST') {
    const body = await readBody(request);""",
"""  if (path === '/api/campaigns' && method === 'POST') {
    const lim = await rateLimit(env, 'campaign:' + user.id, 30, 3600, 900);
    if (!lim.allowed) return fail('حملات كتير في وقت قصير. استنى شوية', 429);
    const body = await readBody(request);""")

# admin patch: session bump + audit
rep("""    if (body.active !== undefined) {
      sets.push('active = ?');
      values.push(body.active ? 1 : 0);
    }""",
"""    if (body.active !== undefined) {
      sets.push('active = ?');
      values.push(body.active ? 1 : 0);
      if (body.active === false) sets.push('session_version = session_version + 1');
    }""")

rep("""      sets.push('pass_hash = ?', 'salt = ?');
      values.push(hash, salt);""",
"""      sets.push('pass_hash = ?', 'salt = ?', 'session_version = session_version + 1');
      values.push(hash, salt);""")

rep("""    await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...values).run();
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(target.id).first();
    return json({ user: publicUser(row) });""",
"""    await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...values).run();
    await audit(env, user, 'admin_user_update', 'تعديل: ' + target.username, request);
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(target.id).first();
    return json({ user: publicUser(row) });""")

rep("""      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(body.id),
    ]);
    return json({ ok: true });""",
"""      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(body.id),
    ]);
    await audit(env, user, 'admin_user_delete', 'حذف مستخدم id=' + body.id, request);
    return json({ ok: true });""")

rep("""    if (action === 'approved') {
      await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(row.count, row.user_id).run();
    }
    return json({ ok: true, status: action });""",
"""    if (action === 'approved') {
      await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(row.count, row.user_id).run();
    }
    await audit(env, user, 'receipt_' + action, row.username + ' — ' + row.count + ' رسالة', request);
    return json({ ok: true, status: action });""")

# admin audit endpoint
rep("""  if (path === '/api/admin/protection' && method === 'GET') {""",
"""  if (path === '/api/admin/audit' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT username, action, detail, ip, created_at FROM audit_log ORDER BY id DESC LIMIT 200',
    ).all();
    return json({ audit: rows.results || [] });
  }

  if (path === '/api/admin/protection' && method === 'GET') {""")

# security headers
rep("""export default {
  async fetch(request, env) {
    const url = new URL(request.url);""",
"""const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'geolocation=(), microphone=(), camera=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
};

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);""")

rep("""      try {
        return await handleApi(request, env, url);
      } catch (err) {
        return fail('حصل خطأ في السيرفر: ' + (err && err.message ? err.message : 'unknown'), 500);
      }
    }
    return env.ASSETS.fetch(request);""",
"""      try {
        return withSecurityHeaders(await handleApi(request, env, url));
      } catch (err) {
        return withSecurityHeaders(fail('حصل خطأ في السيرفر', 500));
      }
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));""")

open(p, 'w').write(s)
print('security patch applied, size', len(orig), '->', len(s))
