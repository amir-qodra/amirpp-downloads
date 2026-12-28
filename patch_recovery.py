import io

p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

# 1) فلاج وجود كود الاسترجاع في بيانات المستخدم
if 'hasRecovery' not in s:
    s = s.replace("    owner: !!u.owner,", "    owner: !!u.owner,\n    hasRecovery: !!u.recovery_hash,", 1)

anchor = "  if (path === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });"
assert anchor in s, 'anchor missing'

block = r'''  /* ----- كود الاسترجاع الذاتي ----- */

  if (path === '/api/recovery/status' && method === 'GET') {
    if (!user) return fail('سجّل دخول الأول', 401);
    return json({ has: !!user.recovery_hash, setAt: user.recovery_set_at || '' });
  }

  if (path === '/api/recovery/set' && method === 'POST') {
    if (!user) return fail('سجّل دخول الأول', 401);
    const body = await readBody(request);
    const code = String((body && body.code) || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,12}$/.test(code)) return fail('الكود لازم من ٦ لـ١٢ حرف/رقم إنجليزي (بدون مسافات)');
    if (/^(\d)\1+$/.test(code)) return fail('الكود ضعيف — متكررش نفس الرقم');
    const salt = randomHex(16);
    const h = await pbkdf2(code, salt);
    await env.DB.prepare('UPDATE users SET recovery_hash = ?, recovery_salt = ?, recovery_set_at = ? WHERE id = ?')
      .bind(h, salt, new Date().toISOString(), user.id).run();
    await audit(env, user, 'recovery_set', 'تحديد/تغيير كود الاسترجاع', request);
    return json({ ok: true });
  }

  if (path === '/api/recovery/use' && method === 'POST') {
    const ipLimit = await rateLimit(env, 'recover:ip:' + clientIp(request), 10, 900, 900);
    if (!ipLimit.allowed) return fail('محاولات كتير. استنى ' + Math.ceil(ipLimit.retryAfterSec / 60) + ' دقيقة وحاول تاني', 429);
    const body = await readBody(request);
    const username = String((body && body.username) || '').trim();
    const code = String((body && body.code) || '').trim().toUpperCase();
    const password = String((body && body.password) || '');
    if (!username || !code) return fail('اكتب اسم المستخدم وكود الاسترجاع');
    if (password.length < 6) return fail('كلمة السر الجديدة لازم ٦ حروف على الأقل');
    const uLimit = await rateLimit(env, 'recover:user:' + username.toLowerCase(), 8, 900, 900);
    if (!uLimit.allowed) return fail('محاولات كتير على الحساب ده. استنى ' + Math.ceil(uLimit.retryAfterSec / 60) + ' دقيقة', 429);
    const ident = username.toLowerCase();
    const digits = ident.replace(/[^0-9]/g, '');
    const cands = [];
    const seen = new Set();
    for (const probe of [username, ident]) {
      if (!probe) continue;
      const r = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(probe).first();
      if (r && !seen.has(r.id)) { seen.add(r.id); cands.push(r); }
    }
    if (digits) {
      const rp = await env.DB.prepare("SELECT * FROM users WHERE phone IS NOT NULL AND phone <> '' AND phone = ?").bind(digits).first();
      if (rp && !seen.has(rp.id)) { seen.add(rp.id); cands.push(rp); }
    }
    let row = null;
    for (const c of cands) {
      if (!c.recovery_hash || !c.recovery_salt) continue;
      const h = await pbkdf2(code, c.recovery_salt);
      if (safeEqual(h, c.recovery_hash)) { row = c; break; }
    }
    if (!row) {
      await audit(env, cands[0] || null, 'recovery_failed', 'كود استرجاع غلط: ' + username.slice(0, 40), request);
      return fail('الكود غلط، أو الحساب ده مفيهوش كود استرجاع متسجل', 401);
    }
    if (!row.active) return fail('الحساب موقوف. كلم الأدمن.', 403);
    const salt = randomHex(16);
    const ph = await pbkdf2(password, salt);
    await env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?')
      .bind(ph, salt, row.id).run();
    await audit(env, row, 'recovery_reset', 'تغيير كلمة السر بكود الاسترجاع', request);
    return json({ ok: true, username: row.username });
  }

'''

s = s.replace(anchor, block + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('worker patched')
