#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Apply mockup A (glass dark sidebar + icon topbar + stat cards + campaign progress) to the real app."""
import io, re

ROOT = '/workspace/mc'
def rd(p): return io.open(ROOT + '/' + p, encoding='utf-8').read()
def wr(p, s): io.open(ROOT + '/' + p, 'w', encoding='utf-8').write(s)

SVG = {
 'dash': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
 'rocket': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.6c3.3 2 5.2 5.3 5.2 9.1 0 1.9-.4 3.2-.9 4.2l-4.3 2.8-4.3-2.8c-.5-1-.9-2.3-.9-4.2 0-3.8 1.9-7.1 5.2-9.1z"/><circle cx="12" cy="10" r="1.6"/><path d="M9.3 18.4 7.6 21.2M14.7 18.4l1.7 2.8"/></svg>',
 'link': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.2 13.2a4.6 4.6 0 0 0 6.9.5l1.9-1.9a4.6 4.6 0 0 0-6.5-6.5l-1 1"/><path d="M13.8 10.8a4.6 4.6 0 0 0-6.9-.5l-1.9 1.9a4.6 4.6 0 0 0 6.5 6.5l1-1"/></svg>',
 'plus': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
 'phone': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h3l1.5 4-2 1.4a11 11 0 0 0 5.6 5.6l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 5 5.7 2 2 0 0 1 7 3.5z"/></svg>',
 'gauge': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>',
 'users': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 20a5.6 5.6 0 0 0-2-4.3"/></svg>',
 'list': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
 'wallet': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.2"/></svg>',
 'shield': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.5-7 9-4-1.5-7-4.6-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
 'tag': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.5 13 21a2 2 0 0 1-2.8 0L3 13.8V3h10.8l6.7 6.7a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.4"/></svg>',
 'db': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/></svg>',
 'refresh': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a8 8 0 1 0-2.3 5.6"/><path d="M20 5.5v6h-6"/></svg>',
 'download': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v11"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 19.5h15"/></svg>',
 'bell': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
 'logout': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14"/><path d="M17 8.5 20.5 12 17 15.5"/><path d="M10.5 12h10"/></svg>',
 'search': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/></svg>',
 'spark': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>',
 'crown': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8z"/></svg>',
}
def si(name): return '<span class="si">' + SVG[name] + '</span>'

# ---------------- index.html ----------------
h = rd('public/index.html')

# topbar
start = h.index('  <header class="topbar">')
end = h.index('  </header>', start) + len('  </header>')
new_top = '''  <header class="topbar">
    <div class="crumb">الرئيسية / <b id="tb-crumb">الحملات</b></div>
    <div class="tb-search">%(search)s<span>بحث سريع…</span></div>
    <div class="top-actions">
      <button class="icon-btn" id="btn-refresh" type="button" title="تحديث البيانات من السيرفر">%(refresh)s</button>
      <a class="icon-btn" href="/download" title="تحميل التطبيق">%(download)s</a>
      <button class="icon-btn bell" id="btn-push" type="button" title="تشغيل الإشعارات">%(bell)s<span class="dot hidden"></span></button>
      <div class="acct" id="acct-chip" role="button" tabindex="0" title="حسابي">
        <button type="button" class="avatar" id="acct-avatar" title="حسابي — اضغط لتعديل بياناتك">؟</button>
        <div class="acct-t"><b id="acct-name">—</b><span class="tier-badge hidden" id="acct-tier">VIP</span></div>
        <span class="caret">▾</span>
      </div>
    </div>
    <div class="acct-menu hidden" id="acct-menu">
      <div class="am-info">
        <span class="chip"><span class="chip-label">الرسائل المتبقية</span><b id="chip-remaining">0</b></span>
        <span class="chip"><span class="chip-label">انتهاء الترخيص</span><b id="chip-expiry">—</b></span>
        <span class="chip" id="chip-balance-wrap"><span class="chip-label">صلاحية الرصيد</span><b id="chip-balance">—</b></span>
        <span class="chip sub-chip" id="chip-sub"><span class="chip-label">مشترك</span><b id="chip-sub-type">عادي</b></span>
      </div>
      <a class="am-item" href="/buy" target="_blank" rel="noopener"><span>شراء رسائل</span><span>💳</span></a>
      <button class="am-item" id="btn-password" type="button"><span>كلمة السر</span><span>🔒</span></button>
      <button class="am-item" id="btn-recovery" type="button"><span>كود الاسترجاع</span><span>🔑</span></button>
      <button class="am-item hidden" id="btn-admin" type="button"><span>لوحة الأدمن</span><span class="dot-badge hidden" id="admin-badge">0</span></button>
    </div>
  </header>''' % {'search': SVG['search'], 'refresh': SVG['refresh'], 'download': SVG['download'], 'bell': SVG['bell']}
h = h[:start] + new_top + h[end:]

# sidebar
s_start = h.index('<aside id="sidebar" class="sidebar">')
s_end = h.index('</aside>', s_start) + len('</aside>')
new_sb = '''<aside id="sidebar" class="sidebar">
  <div class="sb-brand">
    <img src="/logo-badge.png" alt="++Amir" class="sb-logo">
    <div><b>++Amir</b><small>حملات إعلانية</small></div>
    <button id="sidebar-toggle" class="sb-toggle" title="طوي/فتح القائمة">☰</button>
  </div>
  <div class="sb-body">
    <div class="sb-group">
      <div class="sb-head">الرئيسية</div>
      <a class="sb-item" data-tab="gate">%(i_rocket)s<span>الحملات</span></a>
      <a class="sb-item" data-tab="acc">%(i_link)s<span>حسابات الإعلانات</span></a>
      <a class="sb-item" data-tab="new">%(i_plus)s<span>حملة جديدة</span></a>
    </div>
    <div class="sb-group">
      <div class="sb-head">العمل</div>
      <a class="sb-item" data-goto="قناة الإرسال">%(i_phone)s<span>الأرقام والقنوات</span></a>
      <a class="sb-item" data-goto="إعدادات الإرسال">%(i_gauge)s<span>وتيرة الإرسال</span></a>
      <a class="sb-item" data-goto="سحب عملاء واتساب">%(i_users)s<span>سحب العملاء</span></a>
      <a class="sb-item" data-goto="الحساب">%(i_crown)s<span>الحساب</span></a>
    </div>
    <div class="sb-group" id="sb-owner-group">
      <div class="sb-head">مالكي</div>
      <a class="sb-item" data-goto="تأكيدات الدفع" data-admin="1">%(i_wallet)s<span>تأكيدات الدفع</span><span class="sb-badge hidden" id="sb-pending">0</span></a>
      <a class="sb-item" data-goto="المستخدمين" data-admin="1">%(i_users)s<span>المستخدمين</span></a>
      <a class="sb-item" data-goto="إصدار البرنامج والتحديث" data-admin="1">%(i_refresh)s<span>الإصدار والتحديث</span></a>
      <a class="sb-item" data-goto="حدود واتساب الآمنة" data-admin="1">%(i_shield)s<span>الاستخدام الآمن</span></a>
      <a class="sb-item" data-goto="سجل التدقيق" data-admin="1">%(i_list)s<span>سجل التدقيق</span></a>
      <a class="sb-item" data-goto="الأسعار والخصومات" data-admin="1">%(i_tag)s<span>الأسعار والخصومات</span></a>
      <a class="sb-item" data-goto="النسخ الاحتياطي" data-admin="1">%(i_db)s<span>النسخ الاحتياطي</span></a>
    </div>
  </div>
  <div class="sb-foot">
    <a class="plan-card" href="/plans" target="_blank" rel="noopener">%(i_spark)s<div><b>خطط الأسعار</b><small>VIP ++ · غير محدود</small></div></a>
    <a class="sb-item out" id="btn-logout">%(i_logout)s<span>خروج</span></a>
  </div>
</aside>''' % {
    'i_rocket': si('rocket'), 'i_link': si('link'), 'i_plus': si('plus'), 'i_phone': si('phone'),
    'i_gauge': si('gauge'), 'i_users': si('users'), 'i_crown': si('crown'), 'i_wallet': si('wallet'),
    'i_refresh': si('refresh'), 'i_shield': si('shield'), 'i_list': si('list'), 'i_tag': si('tag'),
    'i_db': si('db'), 'i_spark': si('spark'), 'i_logout': si('logout'),
}
h = h[:s_start] + new_sb + h[s_end:]
wr('public/index.html', h)

# ---------------- app.js ----------------
a = rd('public/app.js')

# account menu toggle
if 'acct-menu' not in a:
    hook = '''  // منيو الحساب من الشريط العلوي
  (function initAcctMenu() {
    const chip = $('acct-chip');
    const menu = $('acct-menu');
    if (!chip || !menu) return;
    const toggle = (e) => {
      if (e) e.stopPropagation();
      menu.classList.toggle('hidden');
    };
    chip.addEventListener('click', toggle);
    chip.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') toggle(e); });
    document.addEventListener('click', (e) => {
      if (!menu.classList.contains('hidden') && !menu.contains(e.target) && !chip.contains(e.target)) menu.classList.add('hidden');
    });
    menu.querySelectorAll('.am-item').forEach((it) => it.addEventListener('click', () => menu.classList.add('hidden')));
  })();

'''
    a = a.replace('  async function boot() {', hook + '  async function boot() {', 1)

# sidebar tab items
old_tabs = """        const act = item.getAttribute('data-action');
        if (act === 'refresh') { refreshAll(); return; }"""
new_tabs = """        const tab = item.getAttribute('data-tab');
        if (tab) {
          const btn = document.getElementById('tab-' + tab);
          if (btn) btn.click();
          sb.querySelectorAll('.sb-item').forEach((x) => x.classList.remove('active'));
          item.classList.add('active');
          const c = $('tb-crumb');
          if (c) c.textContent = item.textContent.trim();
          return;
        }
        const act = item.getAttribute('data-action');
        if (act === 'refresh') { refreshAll(); return; }"""
if 'data-tab' not in a:
    a = a.replace(old_tabs, new_tabs, 1)

# gateway progress bar
old_gc = """        card.innerHTML = '<div class="gc-top"><div><div class="gc-name">' + String(c.name || 'حملة') + '</div>' +
          '<div class="gc-meta">' + statusTxt + ' · اتبعت ' + Number(c.sent || 0) + ' من ' + Number(c.total || 0) + '</div></div>' +
          '<span class="pill">' + statusTxt + '</span></div><div class="gc-icons">' + icons + '</div>';"""
new_gc = """        const tot = Number(c.total || 0);
        const sent = Number(c.sent || 0);
        const pct = tot > 0 ? Math.min(100, Math.round((sent / tot) * 100)) : 0;
        card.innerHTML = '<div class="gc-top"><div><div class="gc-name">' + String(c.name || 'حملة') + '</div>' +
          '<div class="gc-meta">' + statusTxt + ' · اتبعت ' + sent + ' من ' + tot + '</div></div>' +
          '<span class="pill">' + statusTxt + '</span></div><div class="gc-icons">' + icons + '</div>' +
          '<div class="gc-prog"><span class="gc-bar"><i style="width:' + pct + '%"></i></span><span class="gc-pct">' + pct + '%</span></div>';"""
if 'gc-prog' not in a:
    a = a.replace(old_gc, new_gc, 1)
wr('public/app.js', a)

# ---------------- styles.css ----------------
c = rd('public/styles.css')
if 'sb-brand' not in c:
    c += '''

/* ===== التصميم الجديد: شريط علوي أيقونات + قائمة جانبية داكنة ===== */
body{padding-right:236px}
body.sb-collapsed{padding-right:52px}
.sidebar{width:236px;background:radial-gradient(120% 80% at 100% 0%,#16233c 0%,#0b1220 60%);padding:14px 12px 12px;display:flex;flex-direction:column}
.sidebar.collapsed{width:52px}
.sb-brand{display:flex;align-items:center;gap:10px;padding:2px 4px 14px;border-bottom:1px solid rgba(255,255,255,.07);margin-bottom:8px}
.sb-logo{width:34px;height:34px;border-radius:10px;flex:0 0 auto}
.sb-brand b{display:block;font-size:14.5px;color:#fff;line-height:1.2}
.sb-brand small{display:block;color:#8ea1c0;font-size:10.5px;font-weight:700}
.sb-brand .sb-toggle{margin:0;margin-inline-start:auto;background:rgba(255,255,255,.08);color:#cfe0ff;width:28px;height:28px;border-radius:8px;font-size:13px;line-height:1}
.sb-body{flex:1;overflow-y:auto;overflow-x:hidden}
.sb-head{font-size:10.5px;letter-spacing:.6px;color:#64789a;margin:12px 8px 6px;font-weight:900}
.sb-item{display:flex;align-items:center;justify-content:flex-start;gap:10px;padding:8px 10px;border-radius:10px;font-size:12.8px;font-weight:700;color:#c8d5ea}
.sb-item .si{width:18px;height:18px;flex:0 0 18px;display:inline-flex;color:#7d92b4}
.sb-item .si svg{width:18px;height:18px}
.sb-item:hover{background:rgba(255,255,255,.06);color:#fff}
.sb-item.active{background:linear-gradient(90deg,rgba(59,130,246,.22),rgba(34,211,238,.06));color:#fff;box-shadow:inset 0 0 0 1px rgba(96,165,250,.35)}
.sb-item.active .si{color:#60a5fa}
.sb-item.out{color:#fca5a5}
.sb-item.out .si{color:#f87171}
.sb-item.out:hover{background:rgba(239,68,68,.12)}
.sb-foot{border-top:1px solid rgba(255,255,255,.07);padding-top:10px;margin-top:6px}
.plan-card{display:flex;align-items:center;gap:10px;padding:11px;border-radius:13px;background:linear-gradient(135deg,rgba(168,85,247,.18),rgba(251,191,36,.12));border:1px solid rgba(168,85,247,.35);text-decoration:none;color:#f5e9ff;margin-bottom:8px}
.plan-card .si{width:18px;height:18px;color:#fbbf24;display:inline-flex}
.plan-card .si svg{width:18px;height:18px}
.plan-card b{display:block;font-size:12.5px}
.plan-card small{color:#c9b6e8;font-size:10.5px;font-weight:700}
.sb-badge{margin-inline-start:auto}
/* الشريط العلوي */
.topbar{padding:0 18px;height:62px;gap:10px;flex-wrap:nowrap;background:rgba(255,255,255,.92);backdrop-filter:blur(12px);position:relative}
.topbar .brand{display:none}
.crumb{font-size:12.5px;color:#64748b;font-weight:700;white-space:nowrap}
.crumb b{color:#0f172a}
.tb-search{margin-inline-start:auto;display:flex;align-items:center;gap:8px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:11px;padding:7px 11px;color:#94a3b8;font-size:12px;font-weight:700;width:210px;flex:0 1 210px;min-width:0}
.tb-search svg{width:14px;height:14px;flex:0 0 14px}
.top-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.icon-btn{width:38px;height:38px;border-radius:11px;border:1px solid #e6ebf5;background:#fff;color:#475569;display:grid;place-items:center;cursor:pointer;text-decoration:none;position:relative;padding:0}
.icon-btn svg{width:18px;height:18px}
.icon-btn:hover{color:#2563eb;border-color:#bfdbfe;background:#eff6ff}
.icon-btn.bell .dot{position:absolute;top:9px;right:10px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:2px solid #fff}
.acct{display:flex;align-items:center;gap:8px;padding:4px 9px 4px 5px;border:1px solid #e6ebf5;border-radius:12px;background:#fff;cursor:pointer;flex:0 0 auto}
.acct-t b{display:block;font-size:12.5px;line-height:1.2}
.acct .caret{color:#94a3b8;font-size:11px}
.acct-menu{position:absolute;top:58px;left:16px;z-index:80;background:#fff;border:1px solid #e6ebf5;border-radius:14px;box-shadow:0 18px 40px rgba(15,23,42,.14);padding:10px;min-width:260px}
.am-info{display:flex;flex-wrap:wrap;gap:6px;padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid #eef2f9}
.am-info .chip{font-size:11px;padding:4px 9px}
.am-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:right;padding:9px 10px;border-radius:9px;border:0;background:none;font:inherit;font-weight:700;font-size:12.8px;color:#334155;cursor:pointer;text-decoration:none}
.am-item:hover{background:#f4f7fc;color:#1d4ed8}
/* كروت الإحصائيات */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.stat{border-radius:15px;border:1px solid #e9eef7;border-top:1px solid #e9eef7;padding:14px 15px;display:flex;flex-direction:column-reverse;gap:6px;box-shadow:0 1px 2px rgba(15,23,42,.03)}
.stat .num{font-size:21px;font-weight:900;text-align:right}
.stat .lbl{font-size:11.5px;color:#7b8aa3;font-weight:800}
/* شريط تقدم الحملة */
.gc-prog{display:flex;align-items:center;gap:9px;margin-top:10px}
.gc-bar{flex:1;height:6px;border-radius:99px;background:#eef2f9;overflow:hidden;display:block}
.gc-bar i{display:block;height:100%;background:linear-gradient(90deg,#3b82f6,#22d3ee)}
.gc-pct{font-size:11px;font-weight:800;color:#64748b;min-width:32px;text-align:left}
@media(max-width:900px){body{padding-right:52px}.sidebar{width:52px}.tb-search{display:none}}
'''
    wr('public/styles.css', c)
print('patched')
