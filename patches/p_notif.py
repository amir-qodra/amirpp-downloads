# -*- coding: utf-8 -*-
import io, re, sys

# ---------- index.html ----------
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()

chip_old = '''      <div class="acct" id="acct-chip" role="button" tabindex="0" title="حسابي">
        <button type="button" class="avatar" id="acct-avatar" title="حسابي — اضغط لتعديل بياناتك">؟</button>
        <div class="acct-t"><b id="acct-name">—</b><span class="tier-badge hidden" id="acct-tier">VIP</span></div>
        <span class="caret">▾</span>
      </div>
'''
assert chip_old in s, 'chip not found'
s = s.replace(chip_old, '')

m = re.search(r'\n    <div class="acct-menu hidden" id="acct-menu">.*?\n    </div>\n  </header>', s, re.S)
assert m, 'menu not found'
menu_block = m.group(0)[1:-len('\n  </header>')]  # includes leading spaces
s = s[:m.start()] + '\n  </header>' + s[m.end():]

# rebuild chip markup for sidebar (with indent)
chip_new = '''  <div class="sb-acct" id="sb-acct">
      <div class="acct" id="acct-chip" role="button" tabindex="0" title="حسابي">
        <button type="button" class="avatar" id="acct-avatar" title="حسابي — اضغط لتعديل بياناتك">؟</button>
        <div class="acct-t"><b id="acct-name">—</b><span class="tier-badge hidden" id="acct-tier">VIP</span></div>
        <span class="caret">▾</span>
      </div>
''' + menu_block + '\n  </div>\n'

anchor = '''    <button id="sidebar-toggle" class="sb-toggle" title="طوي/فتح القائمة">☰</button>
  </div>
'''
assert anchor in s, 'sidebar brand anchor not found'
s = s.replace(anchor, anchor + chip_new, 1)

# bell -> notifications
bell_old = re.search(r'      <button class="icon-btn bell" id="btn-push".*?</button>\n', s, re.S)
assert bell_old, 'bell not found'
bell_new = '''      <button class="icon-btn bell" id="btn-notif" type="button" title="إشعارات الرسائل"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg><span class="nbadge hidden" id="notif-count">0</span></button>
'''
s = s[:bell_old.start()] + bell_new + s[bell_old.end():]

panel = '''
<div class="notif-panel hidden" id="notif-panel">
  <div class="np-head"><b>إشعارات الرسائل</b><button id="notif-read-all" type="button">تعليم الكل كمقروء</button></div>
  <div class="np-list" id="notif-list"></div>
  <div class="np-foot"><button class="np-push" id="btn-push" type="button">تشغيل إشعارات النظام</button><span class="np-hint">بتوصل من القنوات المربوطة</span></div>
</div>

<div class="modal-backdrop hidden" id="modal-conv">
  <div class="modal conv-modal">
    <div class="cm-head"><span class="ac-ico" id="conv-ico"></span><div><b id="conv-name">—</b><small id="conv-ch">—</small></div><button class="cm-x" id="conv-close" type="button" title="قفل">×</button></div>
    <div class="cm-body" id="conv-body"></div>
    <div class="cm-reply"><input id="conv-input" placeholder="اكتب رد…"><button id="conv-send" type="button">إرسال</button></div>
    <div class="cm-note">الرد بيتسجل هنا لحد ما يتم تفعيل الإرسال الحقيقي على القناة.</div>
  </div>
</div>
'''
tab_anchor = '  <div class="app-tabs" id="app-tabs">'
assert tab_anchor in s
s = s.replace(tab_anchor, panel + '\n' + tab_anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('index.html ok')

# ---------- styles.css ----------
p = 'public/styles.css'
s = io.open(p, encoding='utf-8').read()
css = '''
/* ===== شيب الحساب في القائمة الجانبية (يمين، فوق «الرئيسية») ===== */
.sb-acct{position:relative;padding:0 0 10px;margin-bottom:6px;border-bottom:1px solid rgba(255,255,255,.07)}
.sb-acct .acct{width:100%;justify-content:flex-start;gap:9px;background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.13);padding:7px 9px}
.sb-acct .acct:hover{background:rgba(255,255,255,.12)}
.sb-acct .acct-t b{color:#fff;font-size:13px;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sb-acct .acct .caret{color:#8ea1c0;margin-inline-start:auto}
.sb-acct .acct-menu{position:absolute;top:calc(100% + 4px);left:0;right:0;width:100%;min-width:0;z-index:96}
.sidebar.collapsed .sb-acct .acct-t,.sidebar.collapsed .sb-acct .caret{display:none}
.sidebar.collapsed .sb-acct .acct{justify-content:center;padding:5px}
.sidebar.collapsed .sb-acct .acct-menu{right:calc(100% + 8px);left:auto;width:230px}
@media(max-width:900px){
  .sidebar:not(.open) .sb-acct .acct-t,.sidebar:not(.open) .sb-acct .caret{display:none}
  .sidebar:not(.open) .sb-acct .acct{justify-content:center;padding:5px}
}

/* ===== إشعارات الرسائل ===== */
.nbadge{position:absolute;top:-5px;left:-5px;min-width:17px;height:17px;border-radius:9px;background:#ef4444;color:#fff;font-size:10.5px;font-weight:900;display:grid;place-items:center;padding:0 4px;border:2px solid #fff;line-height:1}
.notif-panel{position:fixed;top:60px;left:16px;width:370px;max-width:calc(100vw - 20px);max-height:min(70vh,540px);z-index:97;background:#fff;border:1px solid #e6ebf5;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,.18);display:flex;flex-direction:column;overflow:hidden}
.np-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid #eef2f9}
.np-head b{font-size:13.5px;color:#0f172a}
.np-head button{border:0;background:none;color:#2563eb;font:inherit;font-size:11.5px;font-weight:800;cursor:pointer}
.np-list{overflow-y:auto;flex:1;min-height:60px}
.np-item{display:flex;gap:10px;padding:11px 14px;border:0;border-bottom:1px solid #f4f7fc;cursor:pointer;text-align:right;width:100%;background:none;font:inherit}
.np-item:hover{background:#f8fbff}
.np-item.unread{background:#f2f8ff}
.np-ico{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:0 0 34px;background:#eef4ff}
.np-ico svg{width:18px;height:18px}
.np-main{flex:1;min-width:0}
.np-top{display:flex;align-items:center;gap:6px;justify-content:space-between}
.np-name{font-weight:900;font-size:12.8px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.np-time{font-size:10.5px;color:#94a3b8;font-weight:700;flex:0 0 auto}
.np-txt{font-size:12px;color:#5b6b83;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.55}
.np-dot{width:7px;height:7px;border-radius:50%;background:#2563eb;flex:0 0 7px;margin-top:6px}
.np-empty{padding:28px 16px;text-align:center;color:#94a3b8;font-size:12.5px;font-weight:700;line-height:1.7}
.np-foot{border-top:1px solid #eef2f9;padding:9px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;background:#fbfcff}
.np-push{border:1px solid #e6ebf5;background:#fff;border-radius:9px;padding:6px 10px;font:inherit;font-size:11.5px;font-weight:800;color:#475569;cursor:pointer}
.np-hint{font-size:10.5px;color:#94a3b8;font-weight:700}
/* مودال المحادثة */
.conv-modal{width:min(520px,94vw);display:flex;flex-direction:column;max-height:82vh;padding:0;overflow:hidden}
.cm-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #eef2f9}
.cm-head .ac-ico{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#eef4ff;flex:0 0 34px}
.cm-head .ac-ico svg{width:18px;height:18px}
.cm-head b{font-size:13.5px;color:#0f172a}
.cm-head small{display:block;color:#94a3b8;font-size:11px;font-weight:700}
.cm-x{margin-inline-start:auto;border:0;background:#f1f5f9;width:28px;height:28px;border-radius:8px;font-size:16px;color:#64748b;cursor:pointer}
.cm-body{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f8fafc;min-height:120px}
.cm-msg{max-width:78%;padding:8px 11px;border-radius:13px;font-size:12.6px;line-height:1.6;background:#fff;border:1px solid #e9eef7;align-self:flex-start;color:#1e293b}
.cm-msg.out{background:#1d4ed8;color:#fff;border-color:#1d4ed8;align-self:flex-end}
.cm-msg time{display:block;font-size:9.5px;opacity:.65;margin-top:3px}
.cm-reply{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #eef2f9}
.cm-reply input{flex:1;border:1px solid #e6ebf5;border-radius:10px;padding:9px 11px;font:inherit;font-size:12.5px}
.cm-reply button{border:0;background:#1d4ed8;color:#fff;border-radius:10px;padding:0 16px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer}
.cm-note{padding:0 14px 11px;color:#94a3b8;font-size:10.5px;font-weight:700}
'''
io.open(p, 'a', encoding='utf-8').write(css)
print('styles.css ok')

# ---------- app.js ----------
p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()
js = r'''
  /* ===== إشعارات الرسائل الجاية من القنوات المربوطة ===== */
  const CH_LABEL = { facebook: 'فيسبوك ماسنجر', instagram: 'إنستجرام', whatsapp: 'واتساب' };
  let NOTIFS = [];
  let NOTIF_OPEN = false;

  function relTime(ts) {
    const diff = Math.max(0, Date.now() - Number(ts || 0));
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'الآن';
    if (m < 60) return 'من ' + m + ' د';
    const h = Math.floor(m / 60);
    if (h < 24) return 'من ' + h + ' س';
    const d = Math.floor(h / 24);
    if (d < 7) return 'من ' + d + ' يوم';
    return new Date(Number(ts)).toLocaleDateString('ar-EG-u-nu-latn');
  }

  function renderNotifs() {
    const list = $('notif-list');
    const badge = $('notif-count');
    if (!list) return;
    const unread = NOTIFS.filter((m) => m.direction === 'in' && !m.read).length;
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
    const bell = $('btn-notif');
    if (bell) bell.classList.toggle('has-unread', unread > 0);
    if (!NOTIFS.length) {
      list.innerHTML = '<div class="np-empty">مفيش رسايل جديدة.<br>أول ما حد يبعتلك رسالة على فيسبوك أو إنستجرام أو واتساب هتلاقيها هنا.</div>';
      return;
    }
    list.innerHTML = NOTIFS.map((m) => {
      const ch = CH_LABEL[m.channel] ? m.channel : 'facebook';
      const isUnread = m.direction === 'in' && !m.read;
      return '<button class="np-item' + (isUnread ? ' unread' : '') + '" data-cid="' + esc(m.conversation_id) + '" type="button">' +
        '<span class="np-ico">' + brandIcon(ch) + '</span>' +
        '<span class="np-main"><span class="np-top"><span class="np-name">' + esc(m.sender_name || 'مرسل') + '</span><span class="np-time">' + relTime(m.ts) + '</span></span>' +
        '<span class="np-txt">' + esc(m.text || '') + '</span></span>' +
        (isUnread ? '<span class="np-dot"></span>' : '') +
        '</button>';
    }).join('');
    list.querySelectorAll('.np-item').forEach((el) => {
      el.addEventListener('click', () => openConv(el.getAttribute('data-cid')));
    });
  }

  async function loadNotifs() {
    if (!document.body.classList.contains('authed')) return;
    try {
      const r = await api('/inbox');
      NOTIFS = (r && r.items) || [];
      renderNotifs();
    } catch (e) { /* صامت */ }
  }

  function toggleNotif(force) {
    const panel = $('notif-panel');
    if (!panel) return;
    NOTIF_OPEN = typeof force === 'boolean' ? force : !NOTIF_OPEN;
    panel.classList.toggle('hidden', !NOTIF_OPEN);
    if (NOTIF_OPEN) { loadNotifs(); }
  }

  async function openConv(cid) {
    toggleNotif(false);
    const res = await api('/inbox/thread?conversationId=' + encodeURIComponent(cid)).catch(() => null);
    const msgs = (res && res.messages) || [];
    const last = msgs[msgs.length - 1] || {};
    const ch = CH_LABEL[last.channel] ? last.channel : 'facebook';
    $('conv-ico').innerHTML = brandIcon(ch);
    $('conv-name').textContent = last.sender_name || 'محادثة';
    $('conv-ch').textContent = CH_LABEL[ch];
    $('conv-body').innerHTML = msgs.map((m) =>
      '<div class="cm-msg' + (m.direction === 'out' ? ' out' : '') + '">' + esc(m.text || '') +
      '<time>' + new Date(Number(m.ts)).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) + '</time></div>'
    ).join('') || '<div class="np-empty">مفيش رسايل في المحادثة دي.</div>';
    $('conv-body').scrollTop = $('conv-body').scrollHeight;
    $('modal-conv').classList.remove('hidden');
    $('modal-conv').dataset.cid = cid;
    loadNotifs();
  }

  async function sendConvReply() {
    const inp = $('conv-input');
    const text = (inp.value || '').trim();
    if (!text) return;
    const cid = $('modal-conv').dataset.cid || '';
    const r = await api('/inbox/reply', { method: 'POST', body: { conversationId: cid, text } }).catch(() => null);
    if (!r || !r.ok) { toast('الرد ماتسجلش', 'err'); return; }
    inp.value = '';
    const body = $('conv-body');
    const div = document.createElement('div');
    div.className = 'cm-msg out';
    div.innerHTML = esc(text) + '<time>' + new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) + '</time>';
    body.appendChild(div);
    body.scrollTop = body.scrollHeight;
    toast('الرد اتسجل (محاكاة لحد تفعيل الإرسال)', 'ok');
  }

  function wireNotifs() {
    const bell = $('btn-notif');
    if (bell) bell.addEventListener('click', (e) => { e.stopPropagation(); toggleNotif(); });
    const all = $('notif-read-all');
    if (all) all.addEventListener('click', async () => {
      await api('/inbox/read', { method: 'POST', body: { all: true } }).catch(() => null);
      loadNotifs();
    });
    const cc = $('conv-close');
    if (cc) cc.addEventListener('click', () => $('modal-conv').classList.add('hidden'));
    const cs = $('conv-send');
    if (cs) cs.addEventListener('click', sendConvReply);
    const ci = $('conv-input');
    if (ci) ci.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendConvReply(); });
    document.addEventListener('click', (e) => {
      if (!NOTIF_OPEN) return;
      if (e.target.closest && (e.target.closest('#notif-panel') || e.target.closest('#btn-notif'))) return;
      toggleNotif(false);
    });
    loadNotifs();
    setInterval(() => { if (document.body.classList.contains('authed')) loadNotifs(); }, 30000);
  }

  document.addEventListener('DOMContentLoaded', () => { setTimeout(wireNotifs, 400); });
'''
anchor = "  document.addEventListener('DOMContentLoaded', () => { renderLoginPlans(); boot(); });"
assert anchor in s, 'app.js anchor missing'
s = s.replace(anchor, js + '\n' + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('app.js ok')
