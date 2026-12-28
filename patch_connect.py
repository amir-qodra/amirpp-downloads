import io, re, os

# ---------- 1) worker routes ----------
p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

# temp test routes (login-temp / inapp-test) - serve app html with session cookie
old_temp_start = "  if (path === '/mockups/login-temp') {"
i = s.find(old_temp_start)
if i != -1:
    j = s.find("  }\n", i) + len("  }\n")
    new_temp = """  if (path === '/mockups/login-temp' || path === '/mockups/inapp-test') {
    const uu = new URL(request.url);
    const row = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind('01000000098').first();
    if (!row) return fail('no temp user', 404);
    const cookie = await makeSessionCookie(row, env, true);
    const shellRes = await env.ASSETS.fetch(new Request(new URL('/?v=19e', uu), request));
    let html = await shellRes.text();
    const inject = path === '/mockups/inapp-test' ? '<script>window.amirppDesktop={version:"test"};</script>' : '';
    html = html.replace('<script src="app.js', inject + '<script src="app.js');
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': cookie } });
  }
"""
    s = s[:i] + new_temp + s[j:]

if '/api/connect/start' not in s:
    anchor = "  if (path === '/api/accounts/connect' && method === 'POST') {"
    block = """  if (path === '/api/connect/start' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    const origin = new URL(request.url).origin;
    const appId = String(env.META_APP_ID || '').trim();
    const state = crypto.randomUUID().replace(/-/g, '');
    await env.DB.prepare('INSERT OR REPLACE INTO connect_states (state, user_id, channel, created_at) VALUES (?, ?, ?, ?)')
      .bind(state, user.id, channel, new Date().toISOString()).run();
    let url = '';
    let mode = 'login';
    if (channel === 'whatsapp') {
      mode = 'qr';
      url = 'https://web.whatsapp.com/';
    } else if (appId) {
      mode = 'oauth';
      const scope = channel === 'instagram'
        ? 'instagram_basic,instagram_manage_messages,pages_show_list,pages_manage_metadata,business_management'
        : 'pages_show_list,pages_messaging,pages_manage_metadata,pages_read_engagement';
      url = 'https://www.facebook.com/v19.0/dialog/oauth?client_id=' + encodeURIComponent(appId) +
        '&redirect_uri=' + encodeURIComponent(origin + '/api/connect/callback') +
        '&state=' + encodeURIComponent(state) + '&response_type=code&scope=' + encodeURIComponent(scope);
    } else {
      mode = 'login';
      url = channel === 'facebook' ? 'https://www.facebook.com/login.php' : 'https://www.instagram.com/accounts/login/';
    }
    return json({ url, mode, state, hasKeys: !!appId });
  }

  if (path === '/api/connect/callback' && method === 'GET') {
    const uu = new URL(request.url);
    const origin = uu.origin;
    const code = uu.searchParams.get('code') || '';
    const state = uu.searchParams.get('state') || '';
    const st = state ? await env.DB.prepare('SELECT * FROM connect_states WHERE state = ?').bind(state).first() : null;
    if (!st) return Response.redirect(origin + '/?connect=error&why=state', 302);
    const appId = String(env.META_APP_ID || '').trim();
    const appSecret = String(env.META_APP_SECRET || '').trim();
    if (!code || !appId || !appSecret) return Response.redirect(origin + '/?connect=error&why=keys', 302);
    try {
      const tokRes = await fetch('https://graph.facebook.com/v19.0/oauth/access_token?client_id=' + encodeURIComponent(appId) +
        '&redirect_uri=' + encodeURIComponent(origin + '/api/connect/callback') +
        '&client_secret=' + encodeURIComponent(appSecret) + '&code=' + encodeURIComponent(code));
      const tok = await tokRes.json();
      if (!tok || !tok.access_token) return Response.redirect(origin + '/?connect=error&why=token', 302);
      let pageName = '';
      let pageId = '';
      try {
        const pagesRes = await fetch('https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token&access_token=' + encodeURIComponent(tok.access_token));
        const pages = await pagesRes.json();
        if (pages && pages.data && pages.data.length) { pageName = pages.data[0].name || ''; pageId = pages.data[0].id || ''; }
      } catch (e) { /* ignore */ }
      const owner = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(st.user_id).first();
      await env.DB.prepare(
        `INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, connected_at, updated_at)
         VALUES (?, ?, ?, 'connected', ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, channel) DO UPDATE SET status = 'connected', account_name = excluded.account_name,
           page_name = excluded.page_name, page_id = excluded.page_id, connected_at = excluded.connected_at, updated_at = excluded.updated_at`,
      ).bind(crypto.randomUUID(), st.user_id, st.channel, pageName || 'حساب فيسبوك', pageName, pageId, new Date().toISOString(), new Date().toISOString()).run();
      await audit(env, owner, 'account_connected', 'ربط رسمي (OAuth) ' + st.channel, request);
      await env.DB.prepare('DELETE FROM connect_states WHERE state = ?').bind(state).run();
      return Response.redirect(origin + '/?connect=ok&channel=' + encodeURIComponent(st.channel), 302);
    } catch (e) {
      return Response.redirect(origin + '/?connect=error&why=ex', 302);
    }
  }

"""
    assert anchor in s
    s = s.replace(anchor, block + anchor, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('worker patched')

# ---------- 2) schema ----------
io.open('schema31.sql', 'w', encoding='utf-8').write(
"""CREATE TABLE IF NOT EXISTS connect_states (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  created_at TEXT
);
ALTER TABLE ad_accounts ADD COLUMN token TEXT DEFAULT '';
""")
print('schema31 written')
