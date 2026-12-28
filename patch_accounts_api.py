import io

# ================= worker =================
p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

# 1) القنوات مع قايمة الحملات
s = s.replace(
    "'SELECT id, name, status, total, sent, seen, reply, failed, interval_min, interval_max, cursor, created_at, updated_at, error FROM campaigns WHERE user_id = ? ORDER BY created_at DESC LIMIT 12'",
    "'SELECT id, name, status, total, sent, seen, reply, failed, interval_min, interval_max, cursor, channels, channel, created_at, updated_at, error FROM campaigns WHERE user_id = ? ORDER BY created_at DESC LIMIT 12'",
    1)

# 2) زرار تشغيل الحملة
s = s.replace("const cm = path.match(/^\\/api\\/campaigns\\/([^/]+)(\\/stop)?$/);",
              "const cm = path.match(/^\\/api\\/campaigns\\/([^/]+)(\\/stop|\\/start)?$/);", 1)

start_route = """    if (cm[2] === '/start' && method === 'POST') {
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
      await env.DB.prepare("UPDATE campaigns SET status = 'running', error = NULL, updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), id).run();
      await stub.fetch('https://do/start', { method: 'POST', body: JSON.stringify({ campaignId: id }) });
      await audit(env, user, 'campaign_started', 'تشغيل حملة: ' + row.name, request);
      return json({ ok: true, status: 'running' });
    }

"""
anchor = "    if (cm[2] === '/stop' && method === 'POST') {"
assert anchor in s
s = s.replace(anchor, start_route + anchor, 1)

# 3) حسابات الإعلانات
anchor2 = "  /* ----- كود الاسترجاع الذاتي ----- */"
assert anchor2 in s
acc = r'''  /* ----- حسابات الإعلانات ----- */

  if (path === '/api/accounts' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT channel, status, account_name, page_name, page_id, connected_at FROM ad_accounts WHERE user_id = ?').bind(user.id).all();
    return json({ accounts: rows.results || [] });
  }

  if (path === '/api/accounts/connect' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    const accountName = String((body && body.accountName) || '').trim().slice(0, 80);
    const pageName = String((body && body.pageName) || '').trim().slice(0, 80);
    const pageId = String((body && body.pageId) || '').trim().slice(0, 80);
    if (channel === 'facebook' && !pageName) return fail('اختار الصفحة اللي هتبعت منها');
    await env.DB.prepare(
      `INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, connected_at, updated_at)
       VALUES (?, ?, ?, 'connected', ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, channel) DO UPDATE SET status = 'connected', account_name = excluded.account_name,
         page_name = excluded.page_name, page_id = excluded.page_id, connected_at = excluded.connected_at, updated_at = excluded.updated_at`,
    ).bind(crypto.randomUUID(), user.id, channel, accountName, pageName, pageId, new Date().toISOString(), new Date().toISOString()).run();
    await audit(env, user, 'account_connected', 'ربط حساب ' + channel, request);
    return json({ ok: true });
  }

  if (path === '/api/accounts/disconnect' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    await env.DB.prepare("UPDATE ad_accounts SET status = 'disconnected', updated_at = ? WHERE user_id = ? AND channel = ?")
      .bind(new Date().toISOString(), user.id, channel).run();
    await audit(env, user, 'account_disconnected', 'فصل حساب ' + channel, request);
    return json({ ok: true });
  }

'''
s = s.replace(anchor2, acc + anchor2, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('worker ok')
