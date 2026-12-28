#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""3 mockups: topbar + sidebar redesign options."""
import io, os

OUT = '/workspace/mc/public/mockups'
os.makedirs(OUT, exist_ok=True)

ICONS = {
    'dash': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
    'rocket': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.6c3.3 2 5.2 5.3 5.2 9.1 0 1.9-.4 3.2-.9 4.2l-4.3 2.8-4.3-2.8c-.5-1-.9-2.3-.9-4.2 0-3.8 1.9-7.1 5.2-9.1z"/><circle cx="12" cy="10" r="1.6"/><path d="M9.3 18.4 7.6 21.2M14.7 18.4l1.7 2.8"/></svg>',
    'link': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.2 13.2a4.6 4.6 0 0 0 6.9.5l1.9-1.9a4.6 4.6 0 0 0-6.5-6.5l-1 1"/><path d="M13.8 10.8a4.6 4.6 0 0 0-6.9-.5l-1.9 1.9a4.6 4.6 0 0 0 6.5 6.5l1-1"/></svg>',
    'plus': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    'phone': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h3l1.5 4-2 1.4a11 11 0 0 0 5.6 5.6l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 5 5.7 2 2 0 0 1 7 3.5z"/></svg>',
    'gauge': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 18l4-5"/></svg>',
    'users': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 20a5.6 5.6 0 0 0-2-4.3"/></svg>',
    'wallet': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.2"/></svg>',
    'crown': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8z"/></svg>',
    'shield': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.5-7 9-4-1.5-7-4.6-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
    'list': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    'tag': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.5 13 21a2 2 0 0 1-2.8 0L3 13.8V3h10.8l6.7 6.7a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.4"/></svg>',
    'db': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/></svg>',
    'refresh': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a8 8 0 1 0-2.3 5.6"/><path d="M20 5.5v6h-6"/></svg>',
    'download': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v11"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 19.5h15"/></svg>',
    'bell': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5s1.5-1.5 1.5-5.5z"/><path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
    'logout': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14"/><path d="M17 8.5 20.5 12 17 15.5"/><path d="M10.5 12h10"/></svg>',
    'search': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/></svg>',
    'gear': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.4-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4z"/></svg>',
    'spark': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>',
}

def icon(name, cls='ic'):
    return '<span class="%s">%s</span>' % (cls, ICONS[name])

def nav_item(ic, label, active=False, badge=None, cls=''):
    b = '<span class="badge">%s</span>' % badge if badge else ''
    return '<a class="nav %s %s">%s<span class="lbl">%s</span>%s</a>' % ('active' if active else '', cls, icon(ic), label, b)

def group(title, items):
    return '<div class="grp"><div class="grp-t">%s</div>%s</div>' % (title, ''.join(items))

NAV_MAIN = [
    nav_item('dash', 'لوحة التحكم'),
    nav_item('rocket', 'الحملات', active=True),
    nav_item('link', 'حسابات الإعلانات'),
]
NAV_WORK = [
    nav_item('phone', 'الأرقام والقنوات'),
    nav_item('gauge', 'وتيرة الإرسال'),
    nav_item('users', 'سحب العملاء'),
    nav_item('list', 'سجل الحملات'),
]
NAV_OWNER = [
    nav_item('wallet', 'تأكيدات الدفع', badge='2'),
    nav_item('users', 'المستخدمين'),
    nav_item('refresh', 'الإصدار والتحديث'),
    nav_item('shield', 'الاستخدام الآمن'),
    nav_item('tag', 'الأسعار والخصومات'),
    nav_item('db', 'النسخ الاحتياطي'),
]

TOP_ACTIONS = '''
<div class="top-actions">
  <button class="icon-btn" title="تحديث">%(refresh)s</button>
  <button class="icon-btn" title="تحميل التطبيق">%(download)s</button>
  <button class="icon-btn bell" title="الإشعارات">%(bell)s<span class="dot"></span></button>
  <div class="acct">
    <span class="ava">A</span>
    <div class="acct-t"><b>Amir</b><span class="vip">VIP ++</span></div>
    <span class="caret">▾</span>
  </div>
</div>
''' % {'refresh': ICONS['refresh'], 'download': ICONS['download'], 'bell': ICONS['bell']}

CONTENT = '''
<main class="main">
  <div class="page-head">
    <div>
      <h1>الحملات</h1>
      <p>كل حملاتك في مكان واحد — تشغيل، إيقاف، ومتابعة النتائج.</p>
    </div>
    <div class="head-actions"><button class="btn-ghost">تصدير</button><button class="btn-main">+ حملة جديدة</button></div>
  </div>
  <div class="stats">
    <div class="stat"><span class="st-l">الرسايل المتبقية</span><b>غير محدود ∞</b><i class="up">VIP ++</i></div>
    <div class="stat"><span class="st-l">اتبعت النهاردة</span><b>1,240</b><i class="up">+12%</i></div>
    <div class="stat"><span class="st-l">نسبة الرد</span><b>38%</b><i class="up">+4%</i></div>
    <div class="stat"><span class="st-l">حملات شغالة</span><b>3</b><i class="mut">من 12</i></div>
  </div>
  <div class="card">
    <div class="card-h"><b>حملاتي</b><span class="pill">الكل</span></div>
    <div class="rows">
      <div class="row"><span class="ri f"></span><div class="rc"><b>عرض رمضان</b><small>فيسبوك · 1,200 عميل</small></div><span class="st on">شغالة</span><span class="prog"><i style="width:64%"></i></span><span class="num">64%</span></div>
      <div class="row"><span class="ri i"></span><div class="rc"><b>عرض الإنستجرام</b><small>انستجرام · 800 عميل</small></div><span class="st on">شغالة</span><span class="prog"><i style="width:31%"></i></span><span class="num">31%</span></div>
      <div class="row"><span class="ri w"></span><div class="rc"><b>متابعة العملاء</b><small>واتساب · 450 عميل</small></div><span class="st off">متوقفة</span><span class="prog"><i style="width:88%"></i></span><span class="num">88%</span></div>
    </div>
  </div>
</main>
'''

def page(title, css, extra_head='', body_cls=''):
    return '''<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%(title)s</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:"Segoe UI",system-ui,-apple-system,"Noto Kufi Arabic","Cairo",Tahoma,sans-serif;background:%(bg)s;color:%(fg)s;-webkit-font-smoothing:antialiased}
%(css)s
</style>%(extra)s</head>
<body class="%(cls)s">%(body)s</body></html>''' % {
        'title': title, 'css': css, 'extra': extra_head, 'cls': body_cls,
        'bg': '', 'fg': '', 'body': ''}

# ---------------- Variant A: Glass dark ----------------
A_CSS = '''
:root{--sb:#0b1220;--sb2:#0f1a2e;--line:rgba(255,255,255,.08);--txt:#e8eefb;--mut:#8ea1c0;--acc:#3b82f6;--acc2:#22d3ee}
body{background:#f4f6fb;color:#0f172a}
.shell{display:flex;min-height:100vh}
.sb{width:252px;flex:0 0 252px;background:radial-gradient(120% 80% at 100% 0%,#16233c 0%,#0b1220 60%);color:var(--txt);display:flex;flex-direction:column;padding:16px 12px 14px;position:relative}
.sb:after{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:1px;background:linear-gradient(180deg,rgba(59,130,246,.5),transparent 60%)}
.brand{display:flex;align-items:center;gap:10px;padding:6px 8px 16px}
.logo{width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#22c55e,#0f9f4f);display:grid;place-items:center;color:#04140a;font-weight:900;font-size:19px;letter-spacing:-1px;box-shadow:0 8px 20px rgba(34,197,94,.28)}
.brand b{font-size:16px;letter-spacing:.2px}
.brand small{display:block;color:var(--mut);font-size:11px;font-weight:600;margin-top:2px}
.sb-scroll{flex:1;overflow:auto;padding-inline:2px}
.grp{margin:6px 0 14px}
.grp-t{font-size:10.5px;font-weight:800;letter-spacing:.7px;color:#64789a;padding:6px 12px;text-transform:uppercase}
.nav{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:11px;color:#c8d5ea;font-size:13px;font-weight:700;text-decoration:none;margin-bottom:2px;position:relative;transition:.15s}
.nav .ic{width:19px;height:19px;flex:0 0 19px;display:inline-flex;color:#7d92b4}
.nav .ic svg{width:19px;height:19px}
.nav:hover{background:rgba(255,255,255,.05);color:#fff}
.nav.active{background:linear-gradient(90deg,rgba(59,130,246,.22),rgba(34,211,238,.06));color:#fff;box-shadow:inset 0 0 0 1px rgba(96,165,250,.35)}
.nav.active .ic{color:#60a5fa}
.nav.active:before{content:"";position:absolute;inset-inline-end:-12px;top:8px;bottom:8px;width:3px;border-radius:3px;background:linear-gradient(180deg,#60a5fa,#22d3ee)}
.badge{margin-inline-start:auto;background:#ef4444;color:#fff;font-size:10.5px;font-weight:900;padding:1px 7px;border-radius:999px}
.sb-foot{border-top:1px solid var(--line);padding-top:10px;margin-top:6px}
.plan-card{display:flex;align-items:center;gap:10px;padding:11px;border-radius:13px;background:linear-gradient(135deg,rgba(168,85,247,.18),rgba(251,191,36,.12));border:1px solid rgba(168,85,247,.35);text-decoration:none;color:#f5e9ff;margin-bottom:8px}
.plan-card .ic{color:#fbbf24}
.plan-card b{display:block;font-size:12.5px}
.plan-card small{color:#c9b6e8;font-size:10.5px;font-weight:700}
.nav.out{color:#fca5a5}
.nav.out .ic{color:#f87171}
.nav.out:hover{background:rgba(239,68,68,.12)}
.top{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{height:64px;display:flex;align-items:center;gap:14px;padding:0 22px;background:rgba(255,255,255,.85);backdrop-filter:blur(14px);border-bottom:1px solid #e6ebf5;position:sticky;top:0;z-index:5}
.crumb{font-size:13px;color:#64748b;font-weight:700}
.crumb b{color:#0f172a}
.search{margin-inline-start:auto;display:flex;align-items:center;gap:8px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:11px;padding:8px 12px;color:#94a3b8;font-size:12.5px;font-weight:700;width:250px}
.search .ic svg{width:15px;height:15px}
.top-actions{display:flex;align-items:center;gap:8px}
.icon-btn{width:38px;height:38px;border-radius:11px;border:1px solid #e6ebf5;background:#fff;color:#475569;display:grid;place-items:center;cursor:pointer;position:relative;transition:.15s}
.icon-btn .ic svg{width:18px;height:18px}
.icon-btn:hover{color:#2563eb;border-color:#bfdbfe;background:#eff6ff}
.icon-btn.bell .dot{position:absolute;top:9px;right:10px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:2px solid #fff}
.acct{display:flex;align-items:center;gap:9px;padding:5px 10px 5px 6px;border:1px solid #e6ebf5;border-radius:13px;background:#fff;cursor:pointer}
.ava{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,#3b82f6,#22d3ee);color:#fff;display:grid;place-items:center;font-weight:900;font-size:14px}
.acct-t b{display:block;font-size:12.5px;line-height:1.2}
.vip{font-size:9.5px;font-weight:900;color:#4c1d95;background:linear-gradient(135deg,#e9d5ff,#fde68a);padding:1px 6px;border-radius:999px}
.caret{color:#94a3b8;font-size:11px}
.main{flex:1;padding:22px;overflow:auto}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;margin-bottom:16px}
.page-head h1{margin:0;font-size:23px;letter-spacing:-.3px}
.page-head p{margin:5px 0 0;color:#64748b;font-size:12.5px;font-weight:600}
.head-actions{display:flex;gap:8px}
.btn-ghost,.btn-main{border-radius:11px;padding:9px 15px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer;border:1px solid #e2e8f0;background:#fff;color:#334155}
.btn-main{background:linear-gradient(135deg,#2563eb,#1d4ed8);border:0;color:#fff;box-shadow:0 8px 18px rgba(37,99,235,.25)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px}
.stat{background:#fff;border:1px solid #e9eef7;border-radius:15px;padding:14px 15px;display:flex;flex-direction:column;gap:6px;box-shadow:0 1px 2px rgba(15,23,42,.03)}
.st-l{font-size:11.5px;color:#7b8aa3;font-weight:800}
.stat b{font-size:21px;letter-spacing:-.4px}
.stat i{font-style:normal;font-size:10.5px;font-weight:900;color:#059669;background:#ecfdf5;padding:2px 7px;border-radius:999px;width:max-content}
.stat i.mut{color:#64748b;background:#f1f5f9}
.card{background:#fff;border:1px solid #e9eef7;border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.03)}
.card-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #eef2f9}
.pill{font-size:11px;font-weight:800;color:#475569;background:#f1f5f9;padding:4px 10px;border-radius:999px}
.row{display:flex;align-items:center;gap:12px;padding:13px 16px;border-bottom:1px solid #f1f5f9}
.row:last-child{border-bottom:0}
.ri{width:34px;height:34px;border-radius:10px;flex:0 0 34px;background:#eff6ff}
.ri.i{background:linear-gradient(135deg,#fce7f3,#ede9fe)}
.ri.w{background:#ecfdf5}
.rc{flex:1;min-width:0}
.rc b{display:block;font-size:13px}
.rc small{color:#8a99b0;font-size:11.5px;font-weight:700}
.st{font-size:10.5px;font-weight:900;padding:3px 9px;border-radius:999px}
.st.on{color:#047857;background:#ecfdf5}
.st.off{color:#b45309;background:#fffbeb}
.prog{width:120px;height:6px;border-radius:99px;background:#eef2f9;overflow:hidden}
.prog i{display:block;height:100%;background:linear-gradient(90deg,#3b82f6,#22d3ee)}
.num{font-size:11.5px;font-weight:800;color:#64748b;width:34px;text-align:left}
'''

A_BODY = '''<div class="shell">
<aside class="sb">
  <div class="brand"><span class="logo">++</span><div><b>++Amir</b><small>حملات إعلانية</small></div></div>
  <div class="sb-scroll">
    %(g1)s%(g2)s%(g3)s
  </div>
  <div class="sb-foot">
    <a class="plan-card">%(spark)s<div><b>خطط الأسعار</b><small>VIP ++ · غير محدود</small></div></a>
    <a class="nav out">%(out)s<span class="lbl">خروج</span></a>
  </div>
</aside>
<div class="top">
  <div class="topbar">
    <div class="crumb">الرئيسية / <b>الحملات</b></div>
    <div class="search">%(search)s بحث سريع…</div>
    %(actions)s
  </div>
  %(content)s
</div>
</div>''' % {
    'g1': group('الرئيسية', NAV_MAIN),
    'g2': group('العمل', NAV_WORK),
    'g3': group('مالكي', NAV_OWNER),
    'spark': icon('spark'), 'out': icon('logout'), 'search': icon('search'),
    'actions': TOP_ACTIONS, 'content': CONTENT,
}

# ---------------- Variant B: Clean light (Notion/Linear light) ----------------
B_CSS = '''
:root{--ink:#0f172a;--mut:#64748b;--line:#e8edf6;--acc:#4f46e5}
body{background:#fbfcfe;color:var(--ink)}
.shell{display:flex;min-height:100vh}
.sb{width:258px;flex:0 0 258px;background:#fff;border-inline-start:1px solid var(--line);display:flex;flex-direction:column;padding:16px 12px 12px}
.brand{display:flex;align-items:center;gap:10px;padding:4px 8px 14px;border-bottom:1px solid #f1f5f9;margin-bottom:10px}
.logo{width:36px;height:36px;border-radius:11px;background:#0f172a;color:#fff;display:grid;place-items:center;font-weight:900;font-size:17px;letter-spacing:-1px}
.brand b{font-size:15px}
.brand small{display:block;color:var(--mut);font-size:11px;font-weight:700}
.sb-scroll{flex:1;overflow:auto}
.grp{margin:4px 0 12px}
.grp-t{font-size:10px;font-weight:900;letter-spacing:.9px;color:#94a3b8;padding:8px 10px 5px}
.nav{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:9px;color:#3f4d63;font-size:12.8px;font-weight:700;text-decoration:none;margin-bottom:1px;position:relative}
.nav .ic{width:18px;height:18px;color:#8b9ab1;display:inline-flex}
.nav .ic svg{width:18px;height:18px}
.nav:hover{background:#f4f7fc;color:#0f172a}
.nav.active{background:#eef2ff;color:#3730a3;font-weight:900}
.nav.active .ic{color:#4f46e5}
.nav.active:before{content:"";position:absolute;inset-inline-start:0;top:7px;bottom:7px;width:3px;border-radius:0 3px 3px 0;background:#4f46e5}
.badge{margin-inline-start:auto;background:#4f46e5;color:#fff;font-size:10px;font-weight:900;padding:1px 6px;border-radius:6px}
.sb-foot{border-top:1px solid #f1f5f9;padding-top:8px}
.nav.plans{background:#f8fafc;border:1px dashed #dbe3f0;border-radius:10px;color:#334155;margin-bottom:6px}
.nav.plans .ic{color:#4f46e5}
.nav.out{color:#b91c1c}
.nav.out .ic{color:#dc2626}
.top{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{height:60px;display:flex;align-items:center;gap:12px;padding:0 22px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.crumb{font-size:13px;color:#8a99b0;font-weight:700}
.crumb b{color:#0f172a}
.search{margin-inline-start:auto;display:flex;align-items:center;gap:8px;background:#f6f8fc;border:1px solid #eaeff7;border-radius:10px;padding:7px 11px;color:#9aa8bd;font-size:12.5px;font-weight:700;width:230px}
.search .ic svg{width:14px;height:14px}
.top-actions{display:flex;align-items:center;gap:6px}
.icon-btn{width:36px;height:36px;border-radius:9px;border:1px solid transparent;background:transparent;color:#5b6b82;display:grid;place-items:center;cursor:pointer;position:relative}
.icon-btn .ic svg{width:18px;height:18px}
.icon-btn:hover{background:#f2f5fb;color:#3730a3;border-color:#e6ecf7}
.icon-btn.bell .dot{position:absolute;top:8px;right:9px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:2px solid #fff}
.acct{display:flex;align-items:center;gap:8px;padding:4px 8px 4px 5px;border-radius:10px;cursor:pointer}
.acct:hover{background:#f4f7fc}
.ava{width:30px;height:30px;border-radius:9px;background:#111827;color:#fff;display:grid;place-items:center;font-weight:900;font-size:13px}
.acct-t b{display:block;font-size:12.5px;line-height:1.2}
.vip{font-size:9.5px;font-weight:900;color:#7c2d12;background:#ffedd5;padding:1px 6px;border-radius:5px}
.caret{color:#9aa8bd;font-size:11px}
.main{flex:1;padding:22px;overflow:auto}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:16px}
.page-head h1{margin:0;font-size:23px}
.page-head p{margin:5px 0 0;color:var(--mut);font-size:12.5px;font-weight:600}
.head-actions{display:flex;gap:8px}
.btn-ghost,.btn-main{border-radius:10px;padding:9px 15px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer;border:1px solid #e2e8f0;background:#fff;color:#334155}
.btn-main{background:#4f46e5;border:0;color:#fff}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px}
.stat{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px}
.st-l{font-size:11.5px;color:#8a99b0;font-weight:800}
.stat b{font-size:21px}
.stat i{font-style:normal;font-size:10.5px;font-weight:900;color:#4f46e5;background:#eef2ff;padding:2px 7px;border-radius:6px;width:max-content}
.stat i.mut{color:#64748b;background:#f1f5f9}
.card{background:#fff;border:1px solid var(--line);border-radius:14px}
.card-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #f1f5f9}
.pill{font-size:11px;font-weight:800;color:#475569;background:#f6f8fc;padding:4px 10px;border-radius:7px}
.row{display:flex;align-items:center;gap:12px;padding:13px 16px;border-bottom:1px solid #f4f7fb}
.row:last-child{border-bottom:0}
.ri{width:32px;height:32px;border-radius:9px;flex:0 0 32px;background:#eef2ff}
.ri.i{background:#fdf2f8}.ri.w{background:#ecfdf5}
.rc{flex:1}.rc b{display:block;font-size:13px}.rc small{color:#8a99b0;font-size:11.5px;font-weight:700}
.st{font-size:10.5px;font-weight:900;padding:3px 9px;border-radius:6px}
.st.on{color:#047857;background:#ecfdf5}.st.off{color:#b45309;background:#fffbeb}
.prog{width:120px;height:5px;border-radius:99px;background:#eef2f9;overflow:hidden}
.prog i{display:block;height:100%;background:#4f46e5}
.num{font-size:11.5px;font-weight:800;color:#64748b;width:34px;text-align:left}
'''
B_BODY = A_BODY.replace('class="plan-card"', 'class="nav plans"').replace('<div><b>خطط الأسعار</b><small>VIP ++ · غير محدود</small></div>', '<span class="lbl">خطط الأسعار</span>')

# ---------------- Variant C: Premium dark + gold ----------------
C_CSS = '''
:root{--sb:#0e1420;--gold:#f5b301;--purple:#a855f7}
body{background:#0b111c;color:#e8eefb}
.shell{display:flex;min-height:100vh}
.sb{width:256px;flex:0 0 256px;background:linear-gradient(180deg,#121a2a,#0b111c);display:flex;flex-direction:column;padding:16px 12px 12px;border-inline-start:1px solid rgba(245,179,1,.14)}
.brand{display:flex;align-items:center;gap:10px;padding:2px 8px 16px}
.logo{width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#22c55e,#0f9f4f);color:#04140a;display:grid;place-items:center;font-weight:900;font-size:19px;letter-spacing:-1px;box-shadow:0 8px 22px rgba(34,197,94,.3)}
.brand b{font-size:16px;background:linear-gradient(135deg,#fff,#cbd5e1);-webkit-background-clip:text;background-clip:text;color:transparent}
.brand small{display:block;color:#8b9ab1;font-size:11px;font-weight:700}
.sb-scroll{flex:1;overflow:auto}
.grp{margin:4px 0 14px}
.grp-t{font-size:10px;font-weight:900;letter-spacing:.9px;color:#6b7f9c;padding:7px 11px}
.nav{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:11px;color:#b6c4d8;font-size:12.8px;font-weight:700;text-decoration:none;margin-bottom:2px}
.nav .ic{width:18px;height:18px;color:#6f83a2;display:inline-flex}
.nav .ic svg{width:18px;height:18px}
.nav:hover{background:rgba(255,255,255,.05);color:#fff}
.nav.active{background:linear-gradient(135deg,rgba(245,179,1,.22),rgba(168,85,247,.16));color:#fff;box-shadow:inset 0 0 0 1px rgba(245,179,1,.4),0 6px 18px rgba(245,179,1,.12)}
.nav.active .ic{color:var(--gold)}
.badge{margin-inline-start:auto;background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff;font-size:10px;font-weight:900;padding:1px 7px;border-radius:999px}
.sb-foot{border-top:1px solid rgba(255,255,255,.07);padding-top:10px}
.plan-card{display:block;padding:13px;border-radius:14px;text-decoration:none;background:linear-gradient(135deg,rgba(168,85,247,.2),rgba(245,179,1,.14));border:1px solid rgba(245,179,1,.3);margin-bottom:8px}
.plan-card .top-l{display:flex;align-items:center;gap:8px;color:#ffe9a8;font-size:12.5px;font-weight:900}
.plan-card .top-l .ic{color:var(--gold)}
.plan-card small{display:block;margin-top:5px;color:#c3b0dd;font-size:10.5px;font-weight:700}
.plan-card .cta{margin-top:9px;display:inline-block;background:linear-gradient(135deg,#ffe08a,#f5b301);color:#3b2500;font-size:11px;font-weight:900;padding:5px 12px;border-radius:999px}
.nav.out{color:#fca5a5;margin-top:4px}
.nav.out .ic{color:#f87171}
.nav.out:hover{background:rgba(239,68,68,.12)}
.top{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{height:64px;display:flex;align-items:center;gap:12px;padding:0 22px;background:rgba(11,17,28,.86);backdrop-filter:blur(12px);border-bottom:1px solid rgba(255,255,255,.07);position:sticky;top:0;z-index:5}
.crumb{font-size:12.5px;color:#8b9ab1;font-weight:700}
.crumb b{color:#e8eefb}
.search{margin-inline-start:auto;display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);border-radius:11px;padding:7px 11px;color:#7d8ea6;font-size:12.5px;font-weight:700;width:230px}
.search .ic svg{width:14px;height:14px}
.top-actions{display:flex;align-items:center;gap:8px}
.icon-btn{width:37px;height:37px;border-radius:11px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.04);color:#a8b8cd;display:grid;place-items:center;cursor:pointer;position:relative}
.icon-btn .ic svg{width:18px;height:18px}
.icon-btn:hover{color:#ffe9a8;border-color:rgba(245,179,1,.45);background:rgba(245,179,1,.1)}
.icon-btn.bell .dot{position:absolute;top:9px;right:10px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:2px solid #0b111c}
.acct{display:flex;align-items:center;gap:9px;padding:4px 10px 4px 5px;border-radius:12px;border:1px solid rgba(245,179,1,.28);background:rgba(255,255,255,.04);cursor:pointer}
.ava{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,#a855f7,#f5b301);color:#1a1204;display:grid;place-items:center;font-weight:900;font-size:13px}
.acct-t b{display:block;font-size:12.5px;line-height:1.2}
.vip{font-size:9.5px;font-weight:900;color:#1a1204;background:linear-gradient(135deg,#ffe08a,#f5b301);padding:1px 6px;border-radius:999px}
.caret{color:#7d8ea6;font-size:11px}
.main{flex:1;padding:22px;overflow:auto}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:16px}
.page-head h1{margin:0;font-size:23px}
.page-head p{margin:5px 0 0;color:#8b9ab1;font-size:12.5px;font-weight:600}
.head-actions{display:flex;gap:8px}
.btn-ghost,.btn-main{border-radius:11px;padding:9px 15px;font:inherit;font-weight:800;font-size:12.5px;cursor:pointer;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#dbe6f5}
.btn-main{background:linear-gradient(135deg,#f5b301,#d99a00);border:0;color:#241703;box-shadow:0 8px 20px rgba(245,179,1,.22)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px}
.stat{background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08);border-radius:15px;padding:14px;display:flex;flex-direction:column;gap:6px}
.st-l{font-size:11.5px;color:#8b9ab1;font-weight:800}
.stat b{font-size:21px;color:#fff}
.stat i{font-style:normal;font-size:10.5px;font-weight:900;color:#ffe9a8;background:rgba(245,179,1,.14);padding:2px 7px;border-radius:999px;width:max-content}
.stat i.mut{color:#a8b8cd;background:rgba(255,255,255,.06)}
.card{background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08);border-radius:16px}
.card-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.07)}
.pill{font-size:11px;font-weight:800;color:#cbd5e1;background:rgba(255,255,255,.07);padding:4px 10px;border-radius:999px}
.row{display:flex;align-items:center;gap:12px;padding:13px 16px;border-bottom:1px solid rgba(255,255,255,.05)}
.row:last-child{border-bottom:0}
.ri{width:32px;height:32px;border-radius:9px;flex:0 0 32px;background:rgba(59,130,246,.2)}
.ri.i{background:rgba(168,85,247,.2)}.ri.w{background:rgba(34,197,94,.18)}
.rc{flex:1}.rc b{display:block;font-size:13px}.rc small{color:#8b9ab1;font-size:11.5px;font-weight:700}
.st{font-size:10.5px;font-weight:900;padding:3px 9px;border-radius:999px}
.st.on{color:#6ee7b7;background:rgba(16,185,129,.14)}.st.off{color:#fcd34d;background:rgba(245,158,11,.14)}
.prog{width:120px;height:6px;border-radius:99px;background:rgba(255,255,255,.09);overflow:hidden}
.prog i{display:block;height:100%;background:linear-gradient(90deg,#f5b301,#a855f7)}
.num{font-size:11.5px;font-weight:800;color:#a8b8cd;width:34px;text-align:left}
'''
C_BODY = A_BODY.replace(
    '<a class="plan-card">%(spark)s<div><b>خطط الأسعار</b><small>VIP ++ · غير محدود</small></div></a>',
    '<a class="plan-card"><div class="top-l">%(spark)s خطط الأسعار</div><small>VIP ++ · رسايل غير محدودة</small><span class="cta">اعرض الباقات</span></a>')

COMPACT = '''
html,body{height:100vh;overflow:hidden}
.shell{height:100vh}
.sb{overflow:hidden}
.sb-scroll{overflow-y:auto;overflow-x:hidden;scrollbar-width:thin}
.sb-scroll::-webkit-scrollbar{width:6px}
.sb-scroll::-webkit-scrollbar-thumb{background:rgba(120,140,170,.35);border-radius:99px}
.topbar{overflow:hidden}
.search .ic{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;flex:0 0 15px}
.search .ic svg{width:15px;height:15px}
.icon-btn .ic,.nav .ic,.plan-card .ic{display:inline-flex;align-items:center;justify-content:center}
.icon-btn .ic svg{width:18px;height:18px}
.nav{padding-top:6.5px;padding-bottom:6.5px;font-size:12.6px}
.grp-t{padding:5px 10px}
.sb-foot .nav{padding-top:8px;padding-bottom:8px}
.grp{margin:2px 0 10px}
.main{overflow-y:auto}
.topbar{padding:0 16px;gap:10px}
.crumb{flex:0 0 auto}
.search{flex:0 1 200px;min-width:110px}
.top-actions{flex:0 0 auto}
.acct{flex:0 0 auto}
'''

variants = [
    ('a-glass.html', 'A · زجاجي حديث', A_CSS, A_BODY),
    ('b-clean.html', 'B · نضيف فاتح', B_CSS, B_BODY),
    ('c-premium.html', 'C · داكن فخم', C_CSS, C_BODY),
]
for fn, title, css, body in variants:
    css = css + COMPACT
    html = '''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>%(t)s</title><style>
*{box-sizing:border-box}html,body{margin:0;height:100%%}
body{font-family:"Segoe UI",system-ui,-apple-system,"Noto Kufi Arabic",Tahoma,sans-serif;-webkit-font-smoothing:antialiased}
%(c)s
</style></head><body>%(b)s</body></html>''' % {'t': title, 'c': css, 'b': body}
    io.open(os.path.join(OUT, fn), 'w', encoding='utf-8').write(html)
    print('wrote', fn, len(html))
