# -*- coding: utf-8 -*-
import io
# ---------- index.html ----------
p='public/index.html'; s=io.open(p,encoding='utf-8').read()
anchor='    <div class="tb-search">'
i=s.index(anchor)
end=s.index('</div>', i)+len('</div>')
chip='\n    <button class="plan-chip free" id="plan-chip" type="button" title="حالة الاشتراك — اضغط للترقية">مجاني</button>'
s=s[:end]+chip+s[end:]
io.open(p,'w',encoding='utf-8').write(s)
print('index plan chip ok')

# ---------- styles ----------
p='public/styles.css'; s=io.open(p,encoding='utf-8').read()
s+='''
/* ===== شارة حالة الاشتراك في وسط الشريط العلوي ===== */
.plan-chip{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:4px;border:1px solid #e6ebf5;background:#f8fafc;color:#334155;font:inherit;font-weight:900;font-size:12px;padding:6px 13px;border-radius:99px;cursor:pointer;white-space:nowrap;line-height:1}
.plan-chip:hover{background:#eef4ff;border-color:#bfdbfe;color:#1d4ed8}
.plan-chip.free{background:#f8fafc;color:#64748b}
.plan-chip.eco{background:#ecfdf5;border-color:#a7f3d0;color:#047857}
.plan-chip.premium{background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8}
.plan-chip.vip{background:linear-gradient(180deg,#fef9c3,#fde68a);border-color:#facc15;color:#854d0e}
.plan-chip.vipplus{background:linear-gradient(180deg,#312e81,#4c1d95);border-color:#6366f1;color:#fff;box-shadow:0 4px 14px rgba(79,70,229,.35)}
.plan-chip.owner{background:linear-gradient(180deg,#0f172a,#1e293b);border-color:#334155;color:#fde68a;box-shadow:0 4px 14px rgba(15,23,42,.25)}
@media(max-width:820px){.plan-chip{position:static;transform:none;margin-inline-start:6px;font-size:11px;padding:5px 10px}}
@media(max-width:560px){.plan-chip{display:none}}
/* كارت الباقة الحالية في صفحة الخطط */
.card.current{outline:2px solid #16a34a;outline-offset:2px;position:relative}
.card.current .cur-badge{position:absolute;top:10px;inset-inline-start:10px;background:#16a34a;color:#fff;font-size:10.5px;font-weight:900;padding:3px 8px;border-radius:99px}
.cur-note{display:block;text-align:center;font-size:11.5px;font-weight:900;color:#15803d;margin-top:8px}
'''
io.open(p,'w',encoding='utf-8').write(s)
print('styles plan chip ok')

# ---------- app.js ----------
p='public/app.js'; s=io.open(p,encoding='utf-8').read()
fn = '''
  function planChipOf(u) {
    if (!u) return { label: 'مجاني', key: 'free', planId: '' };
    if (u.owner) return { label: 'المالك', key: 'owner', crown: true, planId: '' };
    const t = String(u.tier || '').toLowerCase();
    const pid = String(u.planId || '');
    if (u.unlimited || t === 'vip_plus' || pid === 'p5') return { label: 'VIP ++', key: 'vipplus', planId: pid };
    if (t === 'vip') return { label: 'VIP', key: 'vip', planId: pid };
    if (pid === 'p1') return { label: 'اشتراك اقتصادي', key: 'eco', planId: pid };
    if (pid === 'p2' || pid === 'p3' || pid === 'p4') return { label: 'اشتراك ممتاز', key: 'premium', planId: pid };
    return { label: 'مجاني', key: 'free', planId: pid };
  }
'''
a="  const esc = (v) => String(v == null"
s=s.replace(a, fn+a, 1)

# hook into applyTier: after the acct-tier badge block
hook_anchor = """    const badge = $('acct-tier');"""
assert hook_anchor in s
add = """    const pchip = $('plan-chip');
    if (pchip) {
      const info = planChipOf(u);
      pchip.innerHTML = esc(info.label) + (info.crown ? CROWN_SVG : '');
      pchip.className = 'plan-chip ' + info.key;
      pchip.dataset.plan = info.planId || '';
      pchip.title = info.key === 'owner' ? 'حساب مالك — اضغط لعرض الباقات' : 'حالة الاشتراك — اضغط للترقية';
    }
"""
s=s.replace(hook_anchor, add+hook_anchor, 1)

# click wiring inside wireNotifs
wa = "    loadNotifs();\n    setInterval(() => {"
assert wa in s
click = """    const pc = $('plan-chip');
    if (pc) pc.addEventListener('click', () => {
      const u = state.user || {};
      if (u.owner) { location.href = '/plans'; return; }
      location.href = '/plans' + (u.planId ? '?cur=' + encodeURIComponent(u.planId) : '');
    });
"""
s=s.replace(wa, click+wa, 1)
io.open(p,'w',encoding='utf-8').write(s)
print('app.js plan chip ok')

# ---------- pub-plans.js ----------
p='public/pub-plans.js'; s=io.open(p,encoding='utf-8').read()
s=s.replace("var state = { owner:false, loggedIn:false, packages:[] };",
            "var state = { owner:false, loggedIn:false, packages:[], cur:(new URLSearchParams(location.search)).get('cur') || '' };",1)
s=s.replace("""    var action = state.owner""",
            """    var isCur = !!(state.cur && state.cur === p.id);
    var action = isCur
      ? '<div class="cur-note">✔ باقتك الحالية</div>'
      : (state.owner""",1)
s=s.replace("""      : '<a class="btn ' + (top ? 'vip' : 'primary') + ' block" href="/checkout?pkg=' + encodeURIComponent(p.id) + '">اشتري</a>';""",
            """      : '<a class="btn ' + (top ? 'vip' : 'primary') + ' block" href="/checkout?pkg=' + encodeURIComponent(p.id) + '">اشتري</a>');""",1)
s=s.replace("""    return '<div class="card' + (top ? ' premium' : '') + '">' + badge +""",
            """    return '<div class="card' + (top ? ' premium' : '') + (isCur ? ' current' : '') + '">' + (isCur ? '<div class="cur-badge">باقتك الحالية</div>' : '') + badge +""",1)
io.open(p,'w',encoding='utf-8').write(s)
print('pub-plans ok')
