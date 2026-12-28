#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tabs colors+icons, announce owner delete-all, subscription tier / VIP UI + welcome. Idempotent."""
import io, os, re, sys

ROOT = '/workspace/mc'
def rd(p):
    return io.open(os.path.join(ROOT, p), encoding='utf-8').read()
def wr(p, s):
    io.open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s)

changed = []

# ---------------- index.html ----------------
h = rd('public/index.html')

old_tabs = '''    <button class="atab on" id="tab-gate" type="button">🚀 الحملات</button>
    <button class="atab" id="tab-acc" type="button">🔗 حسابات الإعلانات</button>
    <button class="atab" id="tab-new" type="button">＋ حملة جديدة</button>'''
new_tabs = '''    <button class="atab t-gate on" id="tab-gate" type="button"><span class="atab-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5c3.4 2 5.3 5.4 5.3 9.3 0 1.9-.4 3.3-.9 4.3l-4.4 2.9-4.4-2.9c-.5-1-.9-2.4-.9-4.3 0-3.9 1.9-7.3 5.3-9.3z"/><circle cx="12" cy="10" r="1.7"/><path d="M9.2 18.6 7.4 21.5M14.8 18.6l1.8 2.9"/></svg></span><span class="atab-tx">الحملات</span></button>
    <button class="atab t-acc" id="tab-acc" type="button"><span class="atab-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.2 13.2a4.6 4.6 0 0 0 6.9.5l1.9-1.9a4.6 4.6 0 0 0-6.5-6.5l-1 1"/><path d="M13.8 10.8a4.6 4.6 0 0 0-6.9-.5l-1.9 1.9a4.6 4.6 0 0 0 6.5 6.5l1-1"/></svg></span><span class="atab-tx">حسابات الإعلانات</span></button>
    <button class="atab t-new" id="tab-new" type="button"><span class="atab-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="atab-tx">حملة جديدة</span></button>'''
if old_tabs in h:
    h = h.replace(old_tabs, new_tabs); changed.append('tabs')

old_mode = '''      <span class="chip mode-chip"><span class="chip-label">الوضع</span><b>محاكاة</b></span>'''
new_mode = '''      <span class="chip sub-chip" id="chip-sub"><span class="chip-label">مشترك</span><b id="chip-sub-type">عادي</b></span>'''
if old_mode in h:
    h = h.replace(old_mode, new_mode); changed.append('sub-chip')

old_name = '''        <div class="acct-name" id="acct-name">—</div>'''
new_name = '''        <div class="acct-name"><span id="acct-name">—</span><span class="tier-badge hidden" id="acct-tier">VIP</span></div>'''
if old_name in h:
    h = h.replace(old_name, new_name); changed.append('acct-tier')

old_bar = '''    <a id="announce-link" class="an-link hidden" href="#" target="_blank" rel="noopener">شوف الإعلان ↗</a>
    <button id="announce-close" class="an-close" title="قفل الإعلان">×</button>'''
new_bar = '''    <a id="announce-link" class="an-link hidden" href="#" target="_blank" rel="noopener">شوف الإعلان ↗</a>
    <button id="announce-del-all" class="an-del hidden" type="button" title="يشيل الإعلان من عند كل المستخدمين">حذف الإعلان للكل</button>
    <button id="announce-close" class="an-close" title="قفل الإعلان — يشيله عندك انت بس">×</button>'''
if old_bar in h:
    h = h.replace(old_bar, new_bar); changed.append('announce-del-all')

old_wc = '''    <div class="wc-name" id="wc-name">—</div>'''
new_wc = '''    <div class="wc-name" id="wc-name">—</div>
    <div class="wc-tier hidden" id="wc-tier">VIP</div>
    <div class="wc-sub hidden" id="wc-sub"></div>'''
if old_wc in h:
    h = h.replace(old_wc, new_wc); changed.append('welcome-tier')

wr('public/index.html', h)

# ---------------- app.js ----------------
a = rd('public/app.js')

anchor = """    $('acct-name').textContent = name;"""
tier_js = """    $('acct-name').textContent = name;
    applyTier(u);"""
if 'function applyTier' not in a and anchor in a:
    a = a.replace(anchor, tier_js, 1)
    a = a.replace("  function renderHeader() {", """  function tierOf(u) {
    if (!u) return 'normal';
    if (u.owner || u.unlimited) return 'vip_plus';
    const t = String(u.tier || '').toLowerCase();
    if (t === 'vip_plus' || t === 'vip') return t;
    return 'normal';
  }
  function tierLabelOf(t) { return t === 'vip_plus' ? 'VIP ++' : (t === 'vip' ? 'VIP' : 'عادي'); }
  function applyTier(u) {
    const t = tierOf(u);
    const lbl = tierLabelOf(t);
    const chip = $('chip-sub-type');
    if (chip) chip.textContent = lbl;
    const chipWrap = $('chip-sub');
    if (chipWrap) { chipWrap.classList.toggle('vip', t === 'vip'); chipWrap.classList.toggle('vip-plus', t === 'vip_plus'); }
    document.body.classList.toggle('vip-mode', t !== 'normal');
    document.body.classList.toggle('vip-plus', t === 'vip_plus');
    const badge = $('acct-tier');
    if (badge) {
      badge.textContent = lbl;
      badge.classList.toggle('hidden', t === 'normal');
      badge.classList.toggle('plus', t === 'vip_plus');
    }
  }
  function renderHeader() {""", 1)
    changed.append('tier-js')

old_welcome = """    const n = $('wc-name');
    if (n) n.textContent = name || 'صاحبي';
    const center = m.querySelector('.welcome-center');"""
new_welcome = """    const n = $('wc-name');
    if (n) n.textContent = name || 'صاحبي';
    const center = m.querySelector('.welcome-center');
    const t = tierOf(u);
    const tEl = $('wc-tier');
    const sEl = $('wc-sub');
    if (tEl) {
      tEl.textContent = tierLabelOf(t);
      tEl.classList.toggle('hidden', t === 'normal');
      tEl.classList.toggle('plus', t === 'vip_plus');
    }
    if (sEl) {
      sEl.textContent = t === 'vip_plus'
        ? 'عضو VIP ++ — أعلى باقة، رسايل غير محدودة'
        : (t === 'vip' ? 'عضو VIP — أهلاً بيك في النسخة المميزة' : '');
      sEl.classList.toggle('hidden', t === 'normal');
    }
    if (center) { center.classList.toggle('vip', t !== 'normal'); center.classList.toggle('vip-plus', t === 'vip_plus'); }"""
if 'wc-tier' not in a and old_welcome in a:
    a = a.replace(old_welcome, new_welcome, 1); changed.append('welcome-tier-js')

old_ann = """      $('announce-close').onclick = () => {
        bar.classList.add('hidden');
        localStorage.setItem('mc_ann_seen', String(r.id));
      };"""
new_ann = """      $('announce-close').onclick = () => {
        bar.classList.add('hidden');
        localStorage.setItem('mc_ann_seen', String(r.id));
      };
      const delAll = $('announce-del-all');
      if (delAll) {
        const isOwner = !!(state.user && (state.user.owner || state.user.role === 'admin'));
        delAll.classList.toggle('hidden', !isOwner);
        delAll.onclick = async () => {
          if (!window.confirm('هتشيل الإعلان من عند كل المستخدمين. متأكد؟')) return;
          try {
            await api('/admin/announce', { method: 'POST', body: { text: '', link: '', expiresAt: '' } });
            bar.classList.add('hidden');
            localStorage.setItem('mc_ann_seen', String(r.id));
            toast('اتشال الإعلان من عند الكل', 'ok');
          } catch (e) {
            toast((e && e.message) || 'مش قادر أشيل الإعلان', 'err');
          }
        };
      }"""
if 'announce-del-all' not in a and old_ann in a:
    a = a.replace(old_ann, new_ann, 1); changed.append('announce-del-all-js')

wr('public/app.js', a)

# ---------------- styles.css ----------------
c = rd('public/styles.css')
if 'atab-ico' not in c:
    c += """

/* ---------- تبويبات بأيقونات وألوان ---------- */
.app-tabs{display:flex;gap:10px;flex-wrap:wrap}
.atab{display:inline-flex;align-items:center;gap:9px;font:inherit;font-weight:900;font-size:13.5px;padding:7px 15px 7px 8px;border-radius:14px;border:1.5px solid var(--line);background:#fff;color:#334155;cursor:pointer;transition:transform .16s,box-shadow .16s,background .16s}
.atab-ico{width:27px;height:27px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;box-shadow:0 2px 6px rgba(15,23,42,.14)}
.atab-ico svg{width:16px;height:16px}
.atab.t-gate{color:#1d4ed8;border-color:#c7d7fe;background:#eff4ff}
.atab.t-gate .atab-ico{background:linear-gradient(135deg,#3b82f6,#1d4ed8)}
.atab.t-acc{color:#6d28d9;border-color:#ddd0fe;background:#f6f1ff}
.atab.t-acc .atab-ico{background:linear-gradient(135deg,#a855f7,#6d28d9)}
.atab.t-new{color:#047857;border-color:#bbf7d0;background:#ecfdf5}
.atab.t-new .atab-ico{background:linear-gradient(135deg,#22c55e,#047857)}
.atab:hover{transform:translateY(-1px);box-shadow:0 7px 16px rgba(15,23,42,.10)}
.atab.on{color:#fff;border-color:transparent}
.atab.on .atab-ico{background:rgba(255,255,255,.24);box-shadow:none}
.atab.on.t-gate{background:linear-gradient(135deg,#2563eb,#1e3a8a);box-shadow:0 8px 18px rgba(37,99,235,.30)}
.atab.on.t-acc{background:linear-gradient(135deg,#7c3aed,#4c1d95);box-shadow:0 8px 18px rgba(124,58,237,.30)}
.atab.on.t-new{background:linear-gradient(135deg,#12b76a,#065f46);box-shadow:0 8px 18px rgba(18,183,106,.30)}

/* ---------- شارة الاشتراك ---------- */
.sub-chip b{color:#0f766e}
.sub-chip.vip b{color:#a16207}
.sub-chip.vip-plus b{color:#6d28d9}
.tier-badge{display:inline-flex;align-items:center;margin-inline-start:7px;padding:1.5px 9px;border-radius:999px;font-size:11px;font-weight:900;letter-spacing:.4px;color:#3b2500;background:linear-gradient(135deg,#ffe08a,#ffb020);box-shadow:0 2px 8px rgba(255,176,32,.45);vertical-align:middle}
.tier-badge.plus{color:#fff;background:linear-gradient(135deg,#7c3aed,#a855f7 45%,#fbbf24);box-shadow:0 2px 10px rgba(124,58,237,.45)}
.acct-name{display:flex;align-items:center}
body.vip-mode .topbar{box-shadow:inset 0 3px 0 0 #f5b301,0 6px 22px rgba(15,23,42,.08)}
body.vip-plus .topbar{box-shadow:inset 0 3px 0 0 #7c3aed,inset 0 6px 0 0 #fbbf24,0 6px 22px rgba(124,58,237,.18)}

/* ---------- شريط الإعلان: حذف للكل ---------- */
.an-del{background:rgba(59,29,0,.14);border:1.5px solid rgba(59,29,0,.35);color:#3b1d00;font:inherit;font-weight:900;font-size:12px;padding:5px 11px;border-radius:999px;cursor:pointer;white-space:nowrap}
.an-del:hover{background:#3b1d00;color:#ffd76e}
.announce-bar .an-close{margin-inline-start:2px}

/* ---------- ترحيب VIP ---------- */
.welcome-center.vip .wc-circle{stroke:#f5b301;fill:rgba(245,179,1,.10);filter:drop-shadow(0 0 20px rgba(245,179,1,.55))}
.welcome-center.vip .wc-check{stroke:#ffd76e;filter:drop-shadow(0 0 14px rgba(245,179,1,.6))}
.welcome-center.vip .wc-ring{stroke:#fbbf24}
.welcome-center.vip-plus .wc-circle{stroke:#a855f7;fill:rgba(168,85,247,.12);filter:drop-shadow(0 0 22px rgba(168,85,247,.55))}
.welcome-center.vip-plus .wc-check{stroke:#fbbf24;filter:drop-shadow(0 0 14px rgba(251,191,36,.65))}
.wc-tier{margin-top:-10px;padding:4px 16px;border-radius:999px;font-size:17px;font-weight:900;letter-spacing:.6px;color:#3b2500;background:linear-gradient(135deg,#ffe08a,#ffb020);box-shadow:0 6px 22px rgba(255,176,32,.5);animation:wcName .5s ease .7s both}
.wc-tier.plus{color:#fff;background:linear-gradient(135deg,#7c3aed,#a855f7 45%,#fbbf24);box-shadow:0 6px 26px rgba(124,58,237,.55)}
.wc-sub{font-size:15px;font-weight:800;color:#ffe9a8;text-shadow:0 2px 12px rgba(0,0,0,.4);animation:wcName .5s ease .85s both}
@media (max-width:520px){.wc-tier{font-size:14px}.wc-sub{font-size:12.5px}}
"""
    wr('public/styles.css', c); changed.append('css')

# ---------------- worker.js ----------------
w = rd('src/worker.js')

if 'function tierFor' not in w:
    w = w.replace("function publicUser(u) {", """function tierFor(u) {
  if (!u) return 'normal';
  if (u.owner || u.unlimited) return 'vip_plus';
  const t = String(u.tier || '').toLowerCase();
  if (t === 'vip_plus' || t === 'vip') return t;
  return 'normal';
}

function publicUser(u) {""", 1)
    w = w.replace("""    owner: !!u.owner,""", """    owner: !!u.owner,
    tier: tierFor(u),""", 1)
    changed.append('worker-tier')

# receipt approve -> tier
if "UPDATE users SET tier = CASE" not in w:
    old_tail = """        ).bind(row.count, expiry, expiry, row.user_id).run();
      }"""
    new_tail = """        ).bind(row.count, expiry, expiry, row.user_id).run();
      }
      const wantTier = Number(row.count) === 0 ? 'vip_plus' : (Number(row.count) >= 10000 ? 'vip' : null);
      if (wantTier) {
        await env.DB.prepare("UPDATE users SET tier = CASE WHEN tier = 'vip_plus' THEN 'vip_plus' ELSE ? END WHERE id = ?")
          .bind(wantTier, row.user_id)
          .run();
      }"""
    if old_tail in w:
        w = w.replace(old_tail, new_tail, 1); changed.append('receipt-tier')

# admin patch tier
if "body.tier !== undefined" not in w:
    old_role = """    if (body.role !== undefined) {
      sets.push('role = ?');"""
    new_role = """    if (body.tier !== undefined) {
      const t = String(body.tier);
      sets.push('tier = ?');
      values.push(t === 'vip' || t === 'vip_plus' ? t : 'normal');
    }
    if (body.role !== undefined) {
      sets.push('role = ?');"""
    if old_role in w:
        w = w.replace(old_role, new_role, 1); changed.append('admin-tier')

w = w.replace("const APP_VERSION = '1.0.12';", "const APP_VERSION = '1.0.13';")
w = w.replace("const LATEST_VERSION = 'v1.0.12';", "const LATEST_VERSION = 'v1.0.13';")
wr('src/worker.js', w)

# ---------------- schema ----------------
io.open(os.path.join(ROOT, 'schema30.sql'), 'w', encoding='utf-8').write(
    "ALTER TABLE users ADD COLUMN tier TEXT DEFAULT 'normal';\n")

print('changed:', changed)
