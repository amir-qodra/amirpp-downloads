import io

p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

bad = "    if (safeRefused) await audit(env, user, 'wa_safe_refused', 'حملة واتساب بدون الاستخدام الآمن (' + plan.length + ' رسالة)', request);\n"
if bad in s:
    s = s.replace(bad, "", 1)
    print('removed stray safeRefused line')
else:
    print('stray line not found')

# بيانات المستخدم: إيميل + صورة
if 'email: u.email' not in s:
    s = s.replace("    hasRecovery: !!u.recovery_hash,", "    hasRecovery: !!u.recovery_hash,\n    email: u.email || '',\n    avatar: u.avatar || '',", 1)

anchor = "  if (path === '/api/password' && method === 'POST') {"
assert anchor in s, 'password anchor missing'

block = r'''  /* ----- حسابي: البيانات + الصورة ----- */

  if (path === '/api/profile' && method === 'POST') {
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const fullName = String(body.fullName || '').trim().slice(0, 60);
    const phone = String(body.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const email = String(body.email || '').trim().slice(0, 120);
    if (email && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email)) return fail('الإيميل مش صحيح');
    if (phone && phone.replace(/[^0-9]/g, '').length < 8) return fail('رقم التواصل مش صحيح');
    await env.DB.prepare('UPDATE users SET full_name = ?, phone = ?, email = ? WHERE id = ?')
      .bind(fullName, phone || null, email || null, user.id).run();
    await audit(env, user, 'profile_updated', 'تعديل بيانات الحساب', request);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ user: publicUser(fresh) });
  }

  if (path === '/api/profile/avatar' && method === 'POST') {
    const body = await readBody(request);
    const image = String((body && body.image) || '');
    if (!image) return fail('مفيش صورة');
    if (image.length > 900000) return fail('الصورة كبيرة — اختار صورة أصغر');
    const bad = badImageReason(image);
    if (bad) return fail(bad);
    await env.DB.prepare('UPDATE users SET avatar = ? WHERE id = ?').bind(image, user.id).run();
    await audit(env, user, 'avatar_updated', 'تغيير الصورة الشخصية', request);
    return json({ ok: true });
  }

  if (path === '/api/profile/avatar' && method === 'DELETE') {
    await env.DB.prepare('UPDATE users SET avatar = NULL WHERE id = ?').bind(user.id).run();
    return json({ ok: true });
  }

'''
s = s.replace(anchor, block + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('worker ok')
