import io

p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()
if '/api/connect/fail' not in s:
    anchor = "  if (path === '/api/accounts/connect' && method === 'POST') {"
    block = """  if (path === '/api/connect/fail' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    const cur = await env.DB.prepare('SELECT status FROM ad_accounts WHERE user_id = ? AND channel = ?').bind(user.id, channel).first();
    if (cur && cur.status === 'connected') return json({ ok: true, status: 'connected' });
    if (cur) {
      await env.DB.prepare("UPDATE ad_accounts SET status = 'failed', updated_at = ? WHERE user_id = ? AND channel = ?")
        .bind(new Date().toISOString(), user.id, channel).run();
    } else {
      await env.DB.prepare("INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, updated_at) VALUES (?, ?, ?, 'failed', '', '', '', ?)")
        .bind(crypto.randomUUID(), user.id, channel, new Date().toISOString()).run();
    }
    return json({ ok: true, status: 'failed' });
  }

"""
    assert anchor in s
    s = s.replace(anchor, block + anchor, 1)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('worker ok')

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

if 'async function cnMarkFailed' not in s:
    anchor = "  async function openConnect(ch) {"
    block = """  async function cnMarkFailed(ch) {
    if (!ch) return;
    try { await api('/connect/fail', { method: 'POST', body: { channel: ch } }); } catch (e) { /* ignore */ }
    renderAccounts();
  }

  let cnDeadline = 0;
  let cnDone = false;

"""
    assert anchor in s
    s = s.replace(anchor, block + anchor, 1)

s = s.replace("    stopCnPoll();\n    cnPoll = setInterval(cnCheckOnce, 3000);",
              "    stopCnPoll();\n    cnDeadline = Date.now() + 180000;\n    cnPoll = setInterval(() => {\n      if (Date.now() > cnDeadline) {\n        stopCnPoll();\n        const mm = $('modal-connect');\n        if (mm) mm.classList.add('hidden');\n        cnMarkFailed(cnChannel);\n        toast('الربط متمش — جرّب تاني', 'err');\n        return;\n      }\n      cnCheckOnce();\n    }, 3000);", 1)

s = s.replace("    if (back) back.onclick = () => { stopCnPoll(); m.classList.add('hidden'); };",
              "    if (back) back.onclick = () => { stopCnPoll(); m.classList.add('hidden'); if (!cnDone) cnMarkFailed(cnChannel); };", 1)

s = s.replace("      if (row) {\n        stopCnPoll();", "      if (row) {\n        stopCnPoll();\n        cnDone = true;", 1)
s = s.replace("        await api('/accounts/connect', { method: 'POST', body: { channel: cnChannel, pageName: name, accountName: name } });\n        stopCnPoll();",
              "        await api('/accounts/connect', { method: 'POST', body: { channel: cnChannel, pageName: name, accountName: name } });\n        stopCnPoll();\n        cnDone = true;", 1)
s = s.replace("    cnChannel = ch;\n    cnTabUrl = info.url || '';", "    cnChannel = ch;\n    cnDone = false;\n    cnTabUrl = info.url || '';", 1)

old_state = """      const connected = row && row.status === 'connected';
      if (connected) onCount++;"""
new_state = """      const connected = row && row.status === 'connected';
      const failed = !connected && row && row.status === 'failed';
      if (connected) onCount++;"""
assert old_state in s
s = s.replace(old_state, new_state, 1)

old_chip = """'<span class="ac-state ' + (connected ? 'on' : 'off') + '">' + (connected ? 'متصل' : 'مش متصل') + '</span></div></div>' +"""
new_chip = """'<span class="ac-state ' + (connected ? 'on' : failed ? 'bad' : 'off') + '">' + (connected ? 'متصل' : failed ? '✗ الربط متمش' : 'مش متصل') + '</span></div></div>' +"""
assert old_chip in s
s = s.replace(old_chip, new_chip, 1)

old_fail_row = """      const rowBox = document.createElement('div');
      rowBox.className = 'ac-row';
      if (!connected) {"""
new_fail_row = """      const rowBox = document.createElement('div');
      rowBox.className = 'ac-row';
      if (failed) {
        const msg = document.createElement('div');
        msg.className = 'ac-fail';
        msg.innerHTML = '<span class="ac-x">✗</span> الربط متمش — سجّل دخولك في التاب ووافق، وبعدها حاول تاني.';
        rowBox.appendChild(msg);
        const retry = document.createElement('button');
        retry.className = 'btn small primary';
        retry.type = 'button';
        retry.textContent = 'حاول تاني';
        retry.addEventListener('click', () => { openConnect(ch); });
        rowBox.appendChild(retry);
      }
      if (!connected && !failed) {"""
assert old_fail_row in s
s = s.replace(old_fail_row, new_fail_row, 1)

if "connect=error" not in s:
    anchor2 = "  (function initConnectModal() {"
    block2 = """  (function handleConnectReturn() {
    try {
      const q = new URLSearchParams(window.location.search);
      const st = q.get('connect');
      if (!st) return;
      const ch = q.get('channel') || '';
      if (st === 'ok') { renderAccounts(); toast('الربط تم ✅', 'ok'); }
      else { if (ch) cnMarkFailed(ch); toast('الربط متمش — جرّب تاني', 'err'); }
      q.delete('connect'); q.delete('channel'); q.delete('why');
      const qs = q.toString();
      history.replaceState(null, '', window.location.pathname + (qs ? ('?' + qs) : ''));
    } catch (e) { /* ignore */ }
  })();

"""
    assert anchor2 in s
    s = s.replace(anchor2, block2 + anchor2, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('app.js ok')

p = 'public/index.html'
h = io.open(p, encoding='utf-8').read()
if '.ac-state.bad' not in h:
    css = """  .ac-state.bad { background: #fee2e2; color: #b91c1c; }
  .ac-fail { flex: 1 1 100%; display: flex; align-items: center; gap: 6px; font-size: 12px; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 7px 10px; margin-bottom: 6px; }
  .ac-fail .ac-x { font-weight: 800; }
</style>"""
    h = h.replace('</style>', css, 1)
    io.open(p, 'w', encoding='utf-8').write(h)
    print('css ok')
