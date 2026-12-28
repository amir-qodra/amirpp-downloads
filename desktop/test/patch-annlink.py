# -*- coding: utf-8 -*-
# زرار/أيقونة في شريط الإعلان تودّي على لينك الإعلان (اختياري من لوحة المالك)

# ---------- worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

w = w.replace("""      const live = ann && ann.text && (!ann.expiresAt || new Date(ann.expiresAt).getTime() > Date.now());
      return new Response(JSON.stringify(live ? { id: ann.id, text: ann.text, expiresAt: ann.expiresAt || null } : { text: '' }), {""",
"""      const live = ann && ann.text && (!ann.expiresAt || new Date(ann.expiresAt).getTime() > Date.now());
      return new Response(JSON.stringify(live ? { id: ann.id, text: ann.text, link: ann.link || '', expiresAt: ann.expiresAt || null } : { text: '' }), {""", 1)

w = w.replace("""    const text = String((body && body.text) || '').slice(0, 300).trim();
    const expiresAt = body && body.expiresAt ? String(body.expiresAt).slice(0, 30) : null;
    const payload = JSON.stringify({ id: crypto.randomUUID(), text, expiresAt, updatedAt: new Date().toISOString() });""",
"""    const text = String((body && body.text) || '').slice(0, 300).trim();
    const expiresAt = body && body.expiresAt ? String(body.expiresAt).slice(0, 30) : null;
    let link = String((body && body.link) || '').trim().slice(0, 500);
    if (link && !/^https?:\\/\\//i.test(link) && link.charAt(0) !== '/') link = 'https://' + link;
    if (link && !/^(https?:\\/\\/|\\/)/i.test(link)) link = '';
    const payload = JSON.stringify({ id: crypto.randomUUID(), text, link, expiresAt, updatedAt: new Date().toISOString() });""", 1)
open(p, 'w', encoding='utf-8').write(w)
print('worker announce link')

# ---------- HTML ----------
h = 'public/index.html'
s = open(h, encoding='utf-8').read()
old_bar = '''    <span id="announce-text" class="an-text"></span>
    <button id="announce-close" class="an-close" title="قفل الإعلان">×</button>'''
new_bar = '''    <span id="announce-text" class="an-text"></span>
    <a id="announce-link" class="an-link hidden" href="#" target="_blank" rel="noopener">شوف الإعلان ↗</a>
    <button id="announce-close" class="an-close" title="قفل الإعلان">×</button>'''
assert old_bar in s
s = s.replace(old_bar, new_bar, 1)

old_inp = '''        <label class="field">ينتهي في (اختياري)<input id="announce-expiry" type="date" dir="ltr"></label>
        <label class="field">معاينة<span class="tiny muted" id="announce-preview">—</span></label>'''
new_inp = '''        <label class="field">ينتهي في (اختياري)<input id="announce-expiry" type="date" dir="ltr"></label>
        <label class="field">لينك الإعلان (اختياري)<input id="announce-link-input" dir="ltr" placeholder="https://... أو /plans"></label>'''
assert old_inp in s
s = s.replace(old_inp, new_inp, 1)
open(h, 'w', encoding='utf-8').write(s)
print('html link input')

# ---------- CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.an-link{background:#3b1d00;color:#ffd76e;text-decoration:none;font-weight:900;font-size:12.5px;padding:6px 12px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.18)}
.an-link:hover{background:#0b1220;color:#fff}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css link')

# ---------- app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

j = j.replace("""      $('announce-text').textContent = r.text;
      bar.classList.remove('hidden');""",
"""      $('announce-text').textContent = r.text;
      const lnk = $('announce-link');
      if (lnk) {
        if (r.link) {
          lnk.href = r.link;
          lnk.classList.remove('hidden');
          if (r.link.charAt(0) === '/') lnk.removeAttribute('target');
          else lnk.setAttribute('target', '_blank');
        } else {
          lnk.classList.add('hidden');
        }
      }
      bar.classList.remove('hidden');""", 1)

j = j.replace("""        if ($('announce-expiry') && r.expiresAt) $('announce-expiry').value = String(r.expiresAt).slice(0, 10);""",
"""        if ($('announce-expiry') && r.expiresAt) $('announce-expiry').value = String(r.expiresAt).slice(0, 10);
        if ($('announce-link-input')) $('announce-link-input').value = r.link || '';""", 1)

j = j.replace("""        await api('/admin/announce', { method: 'POST', body: { text, expiresAt: ex ? ex + 'T23:59:59.000Z' : null } });""",
"""        const link = ($('announce-link-input') ? $('announce-link-input').value : '').trim();
        await api('/admin/announce', { method: 'POST', body: { text, link, expiresAt: ex ? ex + 'T23:59:59.000Z' : null } });""", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js link')

# ---------- نسخة 1.0.11 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.11'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.10',", "version: '1.0.11',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws = open('src/worker.js', encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.10';", "const APP_VERSION = '1.0.11';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.10';", "const LATEST_VERSION = 'v1.0.11';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws)
print('versions -> 1.0.11')
