/* Amir++ Sender Campaigns — واجهة البرنامج (المرحلة ١: محاكاة، بدون أي اتصال بفيسبوك)
   الإرسال نفسه بيتم على السيرفر (CampaignRunner)؛ الواجهة بتراقب وتعرض النتيجة. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const DEMO_CONTACTS = [
    'أحمد محمد', 'منة علي', 'محمود السيد', 'سارة إبراهيم', 'خالد عبد الله', 'نور حسن',
    'يوسف فتحي', 'هبة مصطفى', 'عمرو صلاح', 'دعاء رجب', 'كريم عادل', 'إيمان سمير',
    'طارق منير', 'ريم وليد', 'حسام الدين', 'أمنية جمال', 'شريف عاطف', 'ملك أشرف',
    'بلال رمضان', 'فاطمة الزهراء', 'زياد نبيل', 'أسماء مجدي', 'عمر هشام', 'سلمى فاروق',
  ];
  const EMOJIS = ['😊', '✅', '🔥', '🎉', '💙', '📍', '⏰', '🎁', '💪', '🙏', '✨', '📞'];
  const AR = '٠١٢٣٤٥٦٧٨٩', FA = '۰۱۲۳۴۵۶۷۸۹', HI = '०१२३४५६७८९';

  const state = {
    user: null,
    data: null,
    stats: { sent: 0, seen: 0, reply: 0, failed: 0 },
    log: [],
    campaign: null,
    pollTimer: null,
    saveTimer: null,
    adminUsers: [],
    receipts: [],
    shop: { packages: [], instapay: '', whatsapp: '' },
    receiptImage: null,
    receiptPackage: null,
  };

  /* ---------------- helpers ---------------- */

  function normalizeDigits(v) {
    let out = '';
    for (const ch of String(v == null ? '' : v)) {
      let i = AR.indexOf(ch);
      if (i >= 0) { out += i; continue; }
      i = FA.indexOf(ch);
      if (i >= 0) { out += i; continue; }
      i = HI.indexOf(ch);
      if (i >= 0) { out += i; continue; }
      out += ch;
    }
    return out;
  }
  const num = (v) => parseInt(normalizeDigits(v).replace(/[^\d-]/g, ''), 10);

  let offlineShown = false;
  function showOffline() {
    if (offlineShown) return;
    offlineShown = true;
    const m = $('offline-modal');
    if (m) m.classList.remove('hidden');
    if ($('offline-status')) $('offline-status').textContent = 'مفيش اتصال — دوس تحديث';
  }
  function hideOffline() {
    offlineShown = false;
    const m = $('offline-modal');
    if (m) m.classList.add('hidden');
  }
  async function pingServer() {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 6000);
      const r = await fetch('/api/health', { credentials: 'same-origin', signal: c.signal });
      clearTimeout(t);
      return r.ok;
    } catch { return false; }
  }

  /* ---------------- حفظ بيانات الدخول على الجهاز (autofill) ---------------- */
  const PROFILE_KEY = 'amirpp.profile';
  const REMEMBER_KEY = 'amirpp.remember';
  function savedProfile() {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') || null; } catch { return null; }
  }
  function saveProfile(p) {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify({
        username: String(p.username || '').trim(),
        name: String(p.name || '').trim(),
        phone: String(p.phone || '').trim(),
        at: Date.now(),
      }));
    } catch { /* ignore */ }
  }
  function clearProfile() {
    try { localStorage.removeItem(PROFILE_KEY); localStorage.removeItem(REMEMBER_KEY); } catch { /* ignore */ }
  }
  function applyLoginAutofill() {
    const p = savedProfile();
    // لو مفيش بيانات محفوظة عندنا: نمسح أي اسم مستخدم المتصفح حاطه لوحده (اسم قديم غلط)
    if (!p && $('login-user')) $('login-user').value = '';
    if (p && p.username && $('login-user')) $('login-user').value = p.username;
    if (p) {
      if ($('signup-name') && !$('signup-name').value && p.name) $('signup-name').value = p.name;
      if ($('signup-phone') && !$('signup-phone').value && p.phone) $('signup-phone').value = p.phone;
    }
    if ($('login-remember')) {
      let saved = null;
      try { saved = localStorage.getItem(REMEMBER_KEY); } catch { /* ignore */ }
      $('login-remember').checked = saved === null ? true : saved === '1';
    }
  }

  async function api(path, opts = {}) {
    let res;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      let tok = '';
      try { tok = localStorage.getItem('amirpp_token') || ''; } catch (e) { tok = ''; }
      try { if (tok && window.amirppDesktop && window.amirppDesktop.setAuth) window.amirppDesktop.setAuth({ token: tok }); } catch (e) { /* ignore */ }
      res = await fetch('/api' + path, {
        credentials: 'same-origin',
        headers: Object.assign(opts.body ? { 'content-type': 'application/json' } : {}, tok ? { authorization: 'Bearer ' + tok } : {}),
        ...opts,
        signal: ctl.signal,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      clearTimeout(timer);
    } catch (e) {
      showOffline();
      throw new Error('مفيش اتصال بالسيرفر');
    }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'خطأ في الاتصال بالسيرفر');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function toast(msg, kind) {
    const t = $('toast');
    if (!t) return;
    const item = document.createElement('div');
    item.className = 'toast-item ' + (kind || '');
    item.textContent = msg;
    t.appendChild(item);
    t.classList.remove('hidden');
    setTimeout(() => { item.classList.add('out'); setTimeout(() => item.remove(), 260); }, 3200);
  }

  const timeStr = (iso) => new Date(iso || Date.now()).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return d ? `${d}/${m}/${y}` : iso;
  };
  const statusLabel = { sent: 'اتبعتت', seen: 'اتشافت', reply: 'رد', failed: 'فشلت', test: 'تجريبي' };
  const orderLabel = { pending: 'منتظر التأكيد', approved: 'مؤكد', rejected: 'مرفوض' };

  const sortPkgs = (list) => (list || []).slice().sort((a, b) => {
    const ca = Number(a.count) <= 0 ? Infinity : Number(a.count);
    const cb = Number(b.count) <= 0 ? Infinity : Number(b.count);
    return ca - cb;
  });

  const newId = () => 's' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const blankScenario = (name) => ({
    id: newId(), name: name || 'حملة جديد', text: '', spins: ['', ''], image: '', customImages: [], videoName: '',
    createdAt: new Date().toISOString(),
  });

  function ensureData(data) {
    const d = data && typeof data === 'object' ? data : {};
    if (!Array.isArray(d.scenarios) || !d.scenarios.length) {
      const s = blankScenario('حملة ١');
      d.scenarios = [s];
      d.currentId = s.id;
    }
    if (!d.currentId || !d.scenarios.some((s) => s.id === d.currentId)) d.currentId = d.scenarios[0].id;
    if (!Array.isArray(d.contacts)) d.contacts = DEMO_CONTACTS.map((n, i) => ({ id: 'c' + i, name: n, handle: '' }));
    d.settings = d.settings || { intervalMin: 8, intervalMax: 20 };
    if (!d.settings.intervalMin) d.settings.intervalMin = 8;
    if (!d.settings.intervalMax) d.settings.intervalMax = 20;
    if (!d.settings.channel) d.settings.channel = 'facebook';
    return d;
  }
  const currentScenario = () => state.data.scenarios.find((s) => s.id === state.data.currentId) || state.data.scenarios[0];

  function scheduleSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveNow, 1200);
  }
  async function saveNow() {
    if (!state.user || !state.data) return;
    try {
      await api('/state', { method: 'PUT', body: { state: state.data } });
    } catch (e) {
      if (e.status === 401) return showLogin();
      toast('مش قادر أحفظ: ' + e.message, 'err');
    }
  }

  /* ---------------- views ---------------- */

  const hideAll = (ids) => ids.forEach((v) => { const n = $(v); if (n) n.classList.add('hidden'); });
  const showLogin = () => { document.body.classList.remove('authed'); hideAll(['view-app', 'view-admin', 'view-shop', 'view-balance']); $('view-login').classList.remove('hidden'); applyLoginAutofill(); };
  const syncDownloadBtn = () => { const b = $('btn-download-top'); if (!b) return; const inApp = !$('view-app').classList.contains('hidden') || !$('view-admin').classList.contains('hidden'); b.classList.toggle('hidden', inApp); };
  const showApp = () => { document.body.classList.add('authed'); hideAll(['view-login', 'view-admin', 'view-shop', 'view-plans', 'view-balance']); $('view-app').classList.remove('hidden'); syncDownloadBtn(); };
  const showAdmin = () => { document.body.classList.add('authed'); hideAll(['view-login', 'view-app', 'view-shop', 'view-plans', 'view-balance']); $('view-admin').classList.remove('hidden'); };
  const showReset = () => { document.body.classList.remove('authed'); hideAll(['view-login', 'view-app', 'view-admin', 'view-shop', 'view-plans']); $('view-reset').classList.remove('hidden'); };
  const showBalance = async () => {
    hideAll(['view-login','view-app','view-admin','view-shop','view-plans']);
    $('view-balance').classList.remove('hidden');
    const u = state.user || {};
    $('balance-line').textContent = (u.owner ? 'رسائل غير محدودة مدى الحياة — حساب المالك' : (u.unlimited ? 'رصيد لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US') + ' رسالة متبقية'));
    $('balance-expiry').textContent = u.unlimited ? ('لحد ' + String(u.unlimitedExpiry || '').slice(0, 10)) : (u.balanceExpiry ? ('صلاحية الرصيد لحد ' + String(u.balanceExpiry).slice(0, 10)) : 'مفيش تاريخ صلاحية محدد');
    try {
      const [log, shop] = await Promise.all([api('/log').catch(() => ({ log: [] })), api('/shop').catch(() => null)]);
      const box = $('balance-log');
      box.innerHTML = '';
      (log.log || []).slice(0, 15).forEach((l) => box.appendChild(el('div', null, timeStr(l.ts) + ' — ' + l.name + ' · ' + l.status)));
      if (!(log.log || []).length) box.textContent = 'مفيش استخدام لسه.';
      const wrap = $('balance-plans');
      wrap.innerHTML = '';
      if (shop) sortPkgs(shop.packages).forEach((p) => {
        const card = el('div', 'pkg' + (p.unlimited ? ' pkg-unlimited' : ''));
        card.appendChild(el('div', 'pkg-count', p.unlimited ? '∞' : Number(p.count).toLocaleString('en-US')));
        card.appendChild(el('div', 'pkg-lbl', p.unlimited ? 'رسالة — كل القنوات (سنة)' : 'رسالة'));
        const pr = el('div', 'pkg-price');
        if (p.discountPrice) { pr.appendChild(el('span', 'pkg-old', Number(p.price).toLocaleString('en-US') + ' ج.م')); pr.appendChild(document.createTextNode(' ' + Number(p.discountPrice).toLocaleString('en-US') + ' ج.م')); }
        else pr.textContent = Number(p.price).toLocaleString('en-US') + ' ج.م';
        card.appendChild(pr);
        card.addEventListener('click', () => { openPlansModal(); });
        wrap.appendChild(card);
      });
      if (shop && shop.discount && shop.discount.blockedReason && !shop.discount.usedBefore) {
        const msg = shop.discount.blockedReason === 'no_page' ? 'عشان تاخد خصم ٥٠٪ اربط صفحة الفيسبوك الأول' : 'عشان تاخد خصم ٥٠٪ ضيف رقم الواتساب اللي هتبعت منه';
        $('balance-expiry').textContent += ' · ' + msg;
      }
    } catch { /* ignore */ }
  };
  // صفحات البيع بقت بره البرنامج (صفحات عامة): /plans و /buy
  async function openPlansModal() {
    const m = $('modal-plans');
    const box = $('mp-list');
    if (!m || !box) { location.href = '/buy'; return; }
    const cancel = $('mp-cancel');
    if (cancel) cancel.onclick = () => m.classList.add('hidden');
    m.onclick = (ev) => { if (ev.target === m) m.classList.add('hidden'); };
    box.innerHTML = '<div class="tiny muted">بجيب الباقات…</div>';
    m.classList.remove('hidden');
    let plans = [];
    try { const r = await api('/plans'); plans = (r && (r.plans || r.packages)) || []; } catch (e) { plans = []; }
    if (!Array.isArray(plans) || !plans.length) { box.innerHTML = '<div class="tiny muted">مش قادر أجيب الباقات دلوقتي.</div>'; return; }
    const planName = (p) => String(p.label || p.name || p.title || 'باقة');
    box.innerHTML = '';
    plans.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pp-item';
      const price = (p.discountPrice || p.price) != null ? (Number(p.discountPrice || p.price).toLocaleString('en-US') + ' ج.م') : '';
      const days = p.days ? (p.days + ' يوم') : (Number(p.count) === 0 ? 'سنة' : '');
      b.innerHTML = '<span class="pp-ph">★</span><span><b>' + esc(planName(p)) + '</b><small>' + [price, days].filter(Boolean).join(' · ') + '</small></span>';
      b.addEventListener('click', () => {
        const cur = planChipOf(state.user || {});
        const curId = String(cur.planId || '');
        const sameId = curId && String(p.id) === curId;
        if (sameId) { toast('انت على الباقة دي بالفعل', 'ok'); return; }
        // خطوة ترقية الاشتراك: من الباقة الحالية للباقة المختارة + الفرق
        const curPlan = (plans || []).filter((x) => String(x.id) === curId)[0] || {};
        const curPrice = Number(curPlan.discountPrice || curPlan.price || 0);
        const newPrice = Number(p.discountPrice || p.price || 0);
        const diff = newPrice - curPrice;
        box.innerHTML = '';
        const head = document.createElement('div');
        head.innerHTML = '<div class="tiny muted" style="margin-bottom:6px">ترقية الاشتراك</div>' +
          '<div style="font-weight:900;font-size:15px;color:#0f172a;margin-bottom:6px">من ' + esc(cur.label) + ' إلى ' + esc(planName(p)) + '</div>' +
          '<div class="tiny" style="color:#334155;line-height:1.9">السعر الجديد: <b>' + newPrice.toLocaleString('en-US') + ' ج.م</b>' +
          (curPrice && diff > 0 ? ('<br>الفرق اللي هتدفعه: <b style="color:#b45309">' + diff.toLocaleString('en-US') + ' ج.م</b>') : '') + '</div>';
        box.appendChild(head);
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'btn primary lg';
        go.textContent = 'افتح الدفع';
        go.onclick = () => {
          m.classList.add('hidden');
          if (typeof window.__openPay === 'function') { window.__openPay(p.id); return; }
          const sel = $('pay-package');
          if (sel) { sel.value = p.id; try { sel.dispatchEvent(new Event('change')); } catch (e) { /* ignore */ } }
          const pm = $('modal-pay');
          if (pm) pm.classList.remove('hidden');
        };
        box.appendChild(go);
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'btn ghost lg';
        back.textContent = 'العودة للباقات';
        back.onclick = () => openPlansModal();
        box.appendChild(back);
      });
      box.appendChild(b);
    });
  }
  window.__openPlans = openPlansModal;
  const showShop = () => { openPlansModal(); };
  const showPlans = () => { openPlansModal(); };

  function tierOf(u) {
    if (!u) return 'normal';
    if (u.owner || u.unlimited) return 'vip_plus';
    const t = String(u.tier || '').toLowerCase();
    if (t === 'vip_plus' || t === 'vip') return t;
    return 'normal';
  }
  const CROWN_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" style="vertical-align:-2px;margin-inline-start:3px" fill="currentColor" aria-hidden="true"><path d="M3 8.2l3.6 2.6L12 4.6l5.4 6.2L21 8.2l-1.7 9.3H4.7L3 8.2zm2.6 11h12.8v1.6H5.6v-1.6z"/></svg>';
  function isOwner(u) { return !!(u && u.owner); }
  function tierLabelOf(t, u) {
    if (isOwner(u)) return 'المالك';
    return t === 'vip_plus' ? 'VIP ++' : (t === 'vip' ? 'VIP' : 'عادي');
  }
  function applyTier(u) {
    const t = tierOf(u);
    const own = isOwner(u);
    const lbl = tierLabelOf(t, u);
    const chip = $('chip-sub-type');
    if (chip) { if (own) chip.innerHTML = '<span class="pc-ico">' + PC_ICONS.crown + '</span><span class="pc-lbl">المالك</span>'; else chip.textContent = lbl; }
    const chipLbl = document.querySelector('#chip-sub .chip-label');
    if (chipLbl) { chipLbl.textContent = own ? '' : 'مشترك'; chipLbl.classList.toggle('hidden', own); }
    const chipWrap = $('chip-sub');
    if (chipWrap) { chipWrap.classList.toggle('vip', t === 'vip'); chipWrap.classList.toggle('vip-plus', t === 'vip_plus'); }
    document.body.classList.toggle('vip-mode', t !== 'normal');
    document.body.classList.toggle('vip-plus', t === 'vip_plus');
    const pchip = $('plan-chip');
    if (pchip) {
      const info = planChipOf(u);
      pchip.innerHTML = (info.ico && PC_ICONS[info.ico] ? '<span class="pc-ico">' + PC_ICONS[info.ico] + '</span>' : '') + '<span class="pc-lbl">' + esc(info.label) + '</span>';
      pchip.className = 'plan-chip ' + info.key;
      try { document.body.dataset.tier = info.key; } catch (e) { /* ignore */ }
      pchip.dataset.plan = info.planId || '';
      pchip.title = info.key === 'owner' ? 'حساب مالك — اضغط لعرض الباقات' : 'حالة الاشتراك — اضغط للترقية';
    }
    setTimeout(() => { try { loadNotifs(); } catch (e) {} }, 300);
    const badge = $('acct-tier');
    if (badge) {
      const pi = planChipOf(u);
      if (pi.crown) badge.innerHTML = 'المالك' + CROWN_SVG; else badge.textContent = pi.label;
      badge.classList.toggle('hidden', pi.key === 'free');
      badge.classList.toggle('plus', pi.key === 'vipplus');
    }
    try {
      const setT = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
      setT('gs-remaining', (u.owner || u.unlimited) ? 'غير محدود ∞' : Number(u.remaining || 0).toLocaleString('en-US'));
      const st = state.stats || {};
      setT('gs-sent', Number(st.sent || 0).toLocaleString('en-US'));
      setT('gs-reply', Number(st.reply || 0).toLocaleString('en-US'));
    } catch { /* ignore */ }
    try { wireAnnDel(); } catch { /* ignore */ }
  }
  function renderHeader() {
    const u = state.user;
    const name = u.pageName || u.username;
    $('acct-name').textContent = name;
    applyTier(u);
    setAvatarInto($('acct-avatar'), u, name);
    $('pv-name').textContent = name;
    $('pv-avatar').textContent = name.trim().charAt(0) || '؟';
    $('chip-remaining').textContent = u.owner ? 'غير محدود ∞' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'));
    if (u.owner) {
      const ex = $('chip-expiry'); if (ex) ex.textContent = 'مدى الحياة';
      const bl = $('chip-balance'); if (bl) bl.textContent = 'غير محدود';
      const bw = $('chip-balance-wrap'); if (bw) bw.classList.add('hidden');
      const banner = $('plan-banner'); if (banner) banner.classList.add('hidden');
      document.querySelectorAll('a[href="/buy"], a[href^="/buy?"]').forEach((el2) => el2.classList.add('hidden'));
      document.body.classList.add('owner-mode');
      const nm = $('acct-name');
      if (nm && !document.getElementById('owner-badge')) {
        const b = document.createElement('span');
        b.id = 'owner-badge';
        b.className = 'pill gold';
        b.textContent = 'مالك';
        nm.appendChild(b);
      }
    }
    const bal = u.unlimited ? u.unlimitedExpiry : u.balanceExpiry;
    const balEl = $('chip-balance');
    if (bal) {
      const days = Math.ceil((new Date(bal).getTime() - Date.now()) / 86400000);
      balEl.textContent = dateStr(bal) + (days <= 7 ? ' (باقي ' + Math.max(0, days) + ' يوم)' : '');
      $('chip-balance-wrap').classList.toggle('mode-chip', days <= 7);
    } else balEl.textContent = '—';
    $('chip-expiry').textContent = u.owner ? 'مدى الحياة' : dateStr(u.expiry);
    $('btn-admin').classList.toggle('hidden', u.role !== 'admin');
    const wm = $('wm');
    wm.textContent = 'Amir++ Sender · ' + u.username + ' · ' + new Date().toLocaleDateString('ar-EG-u-nu-latn');
    wm.classList.remove('hidden');
    if ($('shop-balance')) $('shop-balance').textContent = Number(u.remaining || 0).toLocaleString('en-US') + ' رسالة';
    // الاشتراك الشهري: تجديد يدوي بس
    const planBanner = $('plan-banner');
    if (planBanner) {
      const exp = u.planExpiresAt ? new Date(u.planExpiresAt).getTime() : 0;
      const expired = exp && exp < Date.now();
      planBanner.classList.toggle('hidden', !expired);
      if (expired) {
        planBanner.innerHTML = '<div style="font-weight:900;font-size:16px">بالرجاء التجديد لانتهاء باقتك</div>' +
          '<div style="font-size:12px;opacity:.85;margin-top:3px">اشتراكك انتهى يوم ' + dateStr(u.planExpiresAt) + ' — الرصيد المتبقي اتصفّر والرسايل المستنية اتلغت والحملات الشغالة اتوقفت.</div>' +
          '<button type="button" onclick="document.querySelector(\'#modal-plans\')||0;window.__openPlans&&window.__openPlans()" style="display:inline-block;margin-top:8px;background:#dc2626;color:#fff;padding:7px 18px;border-radius:9px;border:0;cursor:pointer;font-weight:800">جدّد الآن</button>';
      }
      const renew = $('plan-renew');
      if (renew && u.planId) renew.href = '/buy?pkg=' + encodeURIComponent(u.planId);
    }
    renderCountdown(u);
  }


  /* عدّاد تنازلي في آخر ٣ أيام — حساب على المتصفح بس، مفيش أي طلب للسيرفر */
  let cdTimer = null;
  function renderCountdown(u) {
    const old = document.getElementById('renew-cd');
    if (old) old.remove();
    if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
    if (!u || u.owner || !u.planExpiresAt) return;
    const exp = new Date(u.planExpiresAt).getTime();
    const paint = () => {
      const el0 = document.getElementById('renew-cd');
      const diff = exp - Date.now();
      if (!(diff > 0) || diff > 3 * 86400000) { if (el0) el0.remove(); return; }
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const level = 'red';
      const bg = level === 'red' ? '#fee2e2' : (level === 'orange' ? '#ffedd5' : '#fef3c7');
      const bd = level === 'red' ? '#dc2626' : (level === 'orange' ? '#ea580c' : '#d97706');
      const fg = level === 'red' ? '#991b1b' : (level === 'orange' ? '#9a3412' : '#92400e');
      const txt = days > 0 ? ('باقي ' + days + ' يوم و ' + hours + ' ساعة و ' + mins + ' دقيقة') : ('باقي ' + hours + ' ساعة و ' + mins + ' دقيقة');
      let box = document.getElementById('renew-cd');
      if (!box) {
        box = document.createElement('div');
        box.id = 'renew-cd';
        const host = document.querySelector('.topbar') || document.body;
        if (host === document.body) box.style.position = 'fixed';
        if (host !== document.body) host.parentNode.insertBefore(box, host.nextSibling); else document.body.appendChild(box);
      }
      box.style.cssText = 'display:flex;align-items:center;gap:10px;justify-content:center;padding:9px 14px;margin:8px 12px;' +
        'border:1.5px solid ' + bd + ';background:' + bg + ';color:' + fg + ';border-radius:12px;font-weight:800;font-size:14px;z-index:60';
      box.innerHTML = '<span>⏳ ' + txt + ' على انتهاء باقتك</span>' +
        '<button type="button" onclick="window.__openPlans&&window.__openPlans()" style="background:' + bd + ';color:#fff;padding:6px 14px;border-radius:9px;border:0;cursor:pointer;font-weight:800">جدّد / اختار باقة</button>';
    };
    paint();
    cdTimer = setInterval(paint, 60000);
  }

  /* ---------------- scenario + messages ---------------- */

  function renderScenarioSelect() {
    const sel = $('scenario-select');
    sel.innerHTML = '';
    state.data.scenarios.forEach((s) => {
      const o = el('option', null, s.name || 'بدون اسم');
      o.value = s.id;
      if (s.id === state.data.currentId) o.selected = true;
      sel.appendChild(o);
    });
  }

  function renderForm() {
    const s = currentScenario();
    $('scenario-name').value = s.name || '';
    $('msg-text').value = s.text || '';
    $('interval-min').value = state.data.settings.intervalMin;
    $('interval-max').value = state.data.settings.intervalMax;
    renderScenarioSelect();
    renderSpins();
    renderImage();
    renderCustomImages();
    renderVideo();
    renderPreview();
  }

  function renderSpins() {
    const s = currentScenario();
    const wrap = $('spin-list');
    wrap.innerHTML = '';
    (s.spins || []).forEach((text, i) => {
      const row = el('div', 'spin-row');
      const ta = el('textarea');
      ta.value = text;
      ta.placeholder = 'نسخة ' + (i + 2) + ' من الرسالة — لازم تختلف في كلماتها عن الباقي…';
      ta.addEventListener('input', () => { s.spins[i] = ta.value; updatePoolCount(); scheduleSave(); });
      const rm = el('button', 'icon-btn', '✕');
      rm.title = 'حذف الرسالة';
      rm.addEventListener('click', () => { s.spins.splice(i, 1); renderSpins(); updatePoolCount(); renderPreview(); scheduleSave(); });
      row.append(ta, rm);
      wrap.appendChild(row);
    });
    if (!(s.spins || []).length) wrap.appendChild(el('p', 'tiny muted', 'محتاج 3 نسخ من الرسالة على الأقل — الحملة مش هتتحفظ من غيرهم.'));
    updatePoolCount();
  }

  function updatePoolCount() {
    const s = currentScenario();
    const n = [s.text || '', ...(s.spins || [])].filter((t) => String(t).trim()).length;
    $('pool-count').textContent = n + ' رسالة';
  }

  function renderImage() {
    const s = currentScenario();
    const box = $('image-preview');
    box.innerHTML = '';
    if (!s.image) return box.classList.add('hidden');
    box.classList.remove('hidden');
    const img = el('img'); img.src = s.image;
    const meta = el('div', 'meta', s.image.startsWith('data:') ? 'صورة مرفوعة من الجهاز' : s.image);
    const rm = el('button', 'icon-btn', '✕');
    rm.addEventListener('click', () => { s.image = ''; $('image-url').value = ''; renderImage(); renderPreview(); scheduleSave(); });
    box.append(img, meta, rm);
  }

  function renderCustomImages() {
    const s = currentScenario();
    const wrap = $('custom-images');
    wrap.innerHTML = '';
    (s.customImages || []).forEach((src, i) => {
      const tile = el('div', 'custom-tile');
      const img = el('img'); img.src = src;
      const rm = el('button', 'rm', '✕');
      rm.addEventListener('click', (ev) => { ev.stopPropagation(); s.customImages.splice(i, 1); renderCustomImages(); renderPreview(); scheduleSave(); });
      tile.append(img, rm);
      wrap.appendChild(tile);
    });
    const add = el('div', 'custom-tile', '+');
    add.addEventListener('click', () => $('custom-image-file').click());
    wrap.appendChild(add);
  }

  function renderVideo() {
    const s = currentScenario();
    const box = $('video-preview');
    box.innerHTML = '';
    if (!s.videoName) return box.classList.add('hidden');
    box.classList.remove('hidden');
    const rm = el('button', 'icon-btn', '✕');
    rm.addEventListener('click', () => { s.videoName = ''; renderVideo(); scheduleSave(); });
    box.append(el('div', 'meta', 'فيديو: ' + s.videoName), rm);
  }

  function renderPreview() {
    const s = currentScenario();
    const contact = (state.data.contacts || [])[0] || { name: 'عميل' };
    const msg = window.MessengerEngine.composeMessage(contact, s, 0, state.user.pageName || state.user.username);
    $('pv-text').textContent = msg.text || 'اكتب رسالتك وهتظهر هنا زي ما العميل هيشوفها.';
    const imgBox = $('pv-img');
    imgBox.innerHTML = '';
    if (msg.image) {
      const im = el('img'); im.src = msg.image; imgBox.appendChild(im); imgBox.classList.remove('hidden');
    } else imgBox.classList.add('hidden');
  }

  function renderContacts() {
    const list = state.data.contacts || [];
    $('contacts-count').textContent = list.length + ' عميل';
    const wrap = $('contacts-list');
    wrap.innerHTML = '';
    list.forEach((c) => {
      const chip = el('span', 'contact-chip');
      chip.append(el('span', 'dot'), el('span', null, c.name + (c.handle ? ' · ' + c.handle : '')));
      wrap.appendChild(chip);
    });
    if (!list.length) wrap.appendChild(el('p', 'tiny muted', 'مفيش عملاء. استورد قايمة أو اضغط «قايمة تجريبية».'));
    updateCostHint();
  }

  /* ---------------- stats + log ---------------- */

  function renderStats() {
    const c = state.campaign && state.campaign.status === 'running' ? state.campaign : null;
    const cards = [
      { label: 'اتبعتت', cls: 's-sent', value: state.stats.sent + (c ? c.sent : 0) },
      { label: 'اتشافت', cls: 's-seen', value: state.stats.seen + (c ? c.seen : 0) },
      { label: 'ردود', cls: 's-reply', value: state.stats.reply + (c ? c.reply : 0) },
      { label: 'فشلت', cls: 's-failed', value: state.stats.failed + (c ? c.failed : 0) },
      { label: 'إجمالي متراكم', cls: 's-total', value: state.stats.sent + state.stats.seen + state.stats.reply + state.stats.failed },
    ];
    const wrap = $('stats-cards');
    wrap.innerHTML = '';
    cards.forEach((k) => {
      const d = el('div', 'stat ' + k.cls);
      d.appendChild(el('div', 'num', Number(k.value || 0).toLocaleString('en-US')));
      d.appendChild(el('div', 'lbl', k.label));
      wrap.appendChild(d);
    });
  }

  function renderLog() {
    const filter = ($('log-filter').value || '').trim();
    const body = $('log-body');
    body.innerHTML = '';
    const rows = state.log.filter((r) => !filter || String(r.name || '').includes(filter));
    rows.slice().reverse().slice(0, 300).forEach((r) => {
      const tr = el('tr');
      tr.appendChild(el('td', 'muted', timeStr(r.ts)));
      tr.appendChild(el('td', null, r.name || '—'));
      const td = el('td');
      td.appendChild(el('span', 'status st-' + (r.status || 'sent'), statusLabel[r.status] || r.status || '—'));
      tr.appendChild(td);
      tr.appendChild(el('td', 'muted', r.note || '—'));
      body.appendChild(tr);
    });
    $('log-empty').classList.toggle('hidden', rows.length > 0);
  }

  async function refreshLog() {
    try {
      const res = await api('/log');
      state.log = res.log || [];
      renderLog();
    } catch { /* ignore */ }
  }

  /* ---------------- channels ---------------- */

  const CHANNEL_DEFS = [
    {
      id: 'facebook',
      label: 'فيسبوك',
      sub: 'ماسنجر — كل رسالة = ١',
      svg: '<svg viewBox="0 0 48 48" class="ch-ico"><circle cx="24" cy="24" r="22" fill="#1877F2"/><path d="M27.5 25.5h3.4l.6-4h-4v-2.3c0-1.1.3-1.9 2-1.9h1.9v-3.5c-.4 0-1.5-.1-2.8-.1-2.8 0-4.7 1.7-4.7 4.8v2.9h-3.2v4h3.2V36h4.1z" fill="#fff"/></svg>',
    },
    {
      id: 'instagram',
      label: 'انستجرام',
      sub: 'رسايل خاصة — كل رسالة = ١',
      svg: '<svg viewBox="0 0 48 48" class="ch-ico"><defs><linearGradient id="chIg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FEDA75"/><stop offset=".5" stop-color="#D62976"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient></defs><rect x="2" y="2" width="44" height="44" rx="12" fill="url(#chIg)"/><rect x="12" y="12" width="24" height="24" rx="7" fill="none" stroke="#fff" stroke-width="3"/><circle cx="24" cy="24" r="6" fill="none" stroke="#fff" stroke-width="3"/><circle cx="32.5" cy="15.5" r="1.8" fill="#fff"/></svg>',
    },
    {
      id: 'whatsapp_browser',
      label: 'واتساب',
      sub: 'من المتصفح — كل رسالة = ٢',
      svg: '<svg viewBox="0 0 48 48" class="ch-ico"><circle cx="24" cy="24" r="22" fill="#25D366"/><path d="M33 27.5c-.5-.3-3-1.5-3.5-1.7-.5-.2-.8-.3-1.2.3-.3.5-1.3 1.7-1.6 2-.3.3-.6.3-1.1.1-1.5-.7-2.6-1.3-3.6-2.9-.3-.5 0-.7.2-1 .2-.2.5-.6.7-.9.2-.3.3-.5.5-.8.2-.3.1-.6 0-.9-.1-.3-1.1-2.7-1.5-3.7-.4-.9-.8-.8-1.1-.8h-1c-.3 0-.9.1-1.3.6-.5.5-1.7 1.7-1.7 4s1.7 4.6 2 4.9c.3.3 3.4 5.2 8.2 7.3 3 1.3 4.2 1.4 5.7 1.2.9-.1 2.8-1.1 3.2-2.2.4-1.1.4-2 .3-2.2-.1-.2-.4-.3-.9-.5z" fill="#fff"/></svg>',
    },
  ];

  function selectedChannels() {
    const st = (state.data && state.data.settings) || {};
    let list = Array.isArray(st.channels) ? st.channels.filter((x) => CHANNEL_DEFS.some((c) => c.id === x)) : [];
    if (!list.length) list = ['facebook'];
    return list;
  }

  function channelsCost(list) {
    return list.reduce((a, x) => a + (x === 'whatsapp_browser' ? 2 : 1), 0);
  }

  function renderChannels() {
    const wrap = $('channel-list');
    if (!wrap) return;
    const picked = selectedChannels();
    wrap.innerHTML = '';
    CHANNEL_DEFS.forEach((c) => {
      const on = picked.indexOf(c.id) >= 0;
      const card = el('div', 'ch-card' + (on ? ' on' : ''));
      card.setAttribute('role', 'button');
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
      const icon = el('div', 'ch-icon');
      icon.innerHTML = c.svg;
      const meta = el('div', 'ch-meta');
      meta.appendChild(el('div', 'ch-name', c.label));
      meta.appendChild(el('div', 'ch-sub', c.sub));
      const tick = el('div', 'ch-tick', on ? '✓' : '');
      card.append(icon, meta, tick);
      card.addEventListener('click', () => {
        if (!state.data.settings) state.data.settings = {};
        let list = selectedChannels().slice();
        if (on) {
          if (list.length === 1) { toast('لازم تختار قناة واحدة على الأقل', 'err'); return; }
          list = list.filter((x) => x !== c.id);
        } else {
          list.push(c.id);
        }
        state.data.settings.channels = list;
        state.data.settings.channel = list[0];
        renderChannels();
        scheduleSave();
      });
      wrap.appendChild(card);
    });
    const n = (state.data && state.data.contacts ? state.data.contacts.length : 0);
    const per = channelsCost(picked);
    const sum = el('p', 'tiny muted ch-sum', (n ? 'هيتبعت ' + n + ' عميل × ' + picked.length + ' قناة = ' + (n * picked.length) + ' رسالة · ' + (n * per) + ' من الرصيد' : 'كل عميل = ' + per + ' من الرصيد'));
    wrap.appendChild(sum);
    renderChannelsPill();
    renderWaWarning();
  }

  function safeSettings() {
    const st = (state.data && state.data.settings) || {};
    return (st.safe && typeof st.safe === 'object') ? st.safe : { enabled: false, dailyLimit: 50, intervalSec: 60 };
  }

  function renderWaWarning() {
    const box = $('wa-warning');
    if (!box) return;
    const list = selectedChannels();
    const hasWa = list.indexOf('whatsapp_browser') >= 0;
    box.classList.toggle('hidden', !hasWa);
    const safe = safeSettings();
    const st = $('safe-state');
    const btn = $('btn-safe-mode');
    const limit = (state.user && state.user.waDailyLimit) || 100;
    if ($('my-wa-limit') && document.activeElement !== $('my-wa-limit')) $('my-wa-limit').value = limit;
    if ($('my-wa-interval') && document.activeElement !== $('my-wa-interval')) $('my-wa-interval').value = (state.user && state.user.waIntervalSec) || 60;
    const done = (state.user && state.user.waCampaignsDone) || 0;
    if (st) {
      st.textContent = (safe.enabled ? 'الاستخدام الآمن مفعّل: ' : 'الاستخدام الآمن مش مفعّل — ') +
        'حدك اليومي ' + limit + ' رسالة واتساب' +
        (safe.enabled ? ' · ' + (safe.intervalSec || 60) + ' ثانية بين كل رسالة' : ' — الحملة هتشتغل على مسؤوليتك') +
        (done ? ' · كمّلت ' + done + ' حملة (الحد بيزيد ٥٠٪ بعد كل حملة)' : ' · الحد بيزيد ٥٠٪ تلقائيًا بعد أول حملة تخلص');
      st.className = 'tiny ' + (safe.enabled ? '' : 'danger-text');
    }
    if (btn) btn.textContent = safe.enabled ? 'إلغاء الاستخدام الآمن' : 'تفعيل الاستخدام الآمن';
  }

  function toggleSafeMode() {
    if (!state.data.settings) state.data.settings = {};
    const cur = safeSettings();
    if (cur.enabled) {
      state.data.settings.safe = { enabled: false, dailyLimit: cur.dailyLimit || 50, intervalSec: cur.intervalSec || 60 };
      toast('الاستخدام الآمن اتلغى — الإرسال على مسؤوليتك', 'err');
    } else {
      state.data.settings.safe = { enabled: true, dailyLimit: 50, intervalSec: 60 };
      if ($('interval-min')) $('interval-min').value = '60';
      if ($('interval-max')) $('interval-max').value = '75';
      toast('الاستخدام الآمن اتفعّل: ٥٠ رسالة/يوم و٦٠ ثانية بين الرسايل', 'ok');
    }
    renderWaWarning();
    scheduleSave();
  }

  function renderChannelsPill() {
    const pill = $('channel-current');
    if (!pill) return;
    const list = selectedChannels();
    const names = list.map((id) => (CHANNEL_DEFS.find((c) => c.id === id) || {}).label).filter(Boolean);
    pill.textContent = names.join(' + ') || 'فيسبوك';
    pill.className = 'pill' + (list.length > 1 ? ' green' : '');
  }

  function updateCostHint() {
    const list = state.shop.channels || [];
    const id = (state.data && state.data.settings && state.data.settings.channel) || 'facebook';
    const ch = list.find((c) => c.id === id);
    const n = Math.min((state.data.contacts || []).length, Number(state.user.remaining || 0));
    const hint = $('send-hint');
    if (!hint) return;
    const credits = (ch && ch.credits) || 1;
    const parts = [n + ' رسالة', credits > 1 ? '× ' + credits + ' = ' + (n * credits) + ' من الرصيد' : '= ' + n + ' من الرصيد'];
    if (ch && ch.costPerMessage) parts.push('(' + (n * ch.costPerMessage).toFixed(2) + ' ج.م على ميتا)');
    hint.textContent = parts.join(' ');
  }

  /* ---------------- campaign ---------------- */

  function intervalValues() {
    const lo = num($('interval-min').value);
    const hi = num($('interval-max').value);
    return { lo, hi };
  }

  function openWarning() {
    const s = currentScenario();
    const contacts = state.data.contacts || [];
    const texts = [s.text || '', ...(s.spins || [])].map((t) => String(t || '').trim()).filter(Boolean);
    if (!contacts.length) return toast('مفيش عملاء في القايمة', 'err');
    if (!texts.length) return toast('اكتب نص الرسالة الأول', 'err');
    if (texts.length < 3) return toast('لازم 3 رسايل على الأقل — اكتب 3 نسخ مختلفة قبل ما تبدأ', 'err');
    if (new Set(texts.map((t) => t.replace(/\s+/g, ' ').toLowerCase())).size !== texts.length) return toast('في نسختين متطابقتين — كل نسخة لازم تختلف في كلماتها', 'err');
    if (!state.user.owner && Number(state.user.remaining || 0) <= 0) return toast('رصيد الرسائل خلص. اشتر باقة', 'err');
    const { lo, hi } = intervalValues();
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return toast('اكتب أقل وأكتر مدة بالثواني', 'err');
    if (lo < 1 || hi < 1) return toast('المدة لازم ثانية واحدة على الأقل', 'err');
    if (lo > hi) return toast('أقل مدة لازم تكون أصغر من أكتر مدة', 'err');
    const modal = $('modal-warning');
    modal.querySelector('.warn-list').innerHTML = modal.querySelector('.warn-list').innerHTML
      .replace(/\{min\}/g, lo).replace(/\{max\}/g, hi);
    modal.classList.remove('hidden');
  }

  async function startCampaign() {
    $('modal-warning').classList.add('hidden');
    const chans = (state.data.settings && state.data.settings.channels) || ['facebook'];
    const hasWa = chans.indexOf('whatsapp_browser') >= 0;
    const safe = safeSettings();
    if (hasWa && !safe.enabled) {
      const ok = confirm('الاستخدام الآمن مش مفعّل.\n\nفي حال استخدام الرسايل في اعلان وتساب بشكل مبالغ فيه لليوم الواحد قد يتم حظر حسابك.\n\nلو كملت من غير ما تفعّله، انت المسؤول عن أي حظر.\n\nعايز تكمل على مسؤوليتك؟');
      if (!ok) { toast('تمام — فعّل «الاستخدام الآمن» الأول', 'ok'); return; }
    }
    const s = currentScenario();
    const { lo, hi } = intervalValues();
    const texts = [s.text || '', ...(s.spins || [])].filter((t) => String(t).trim());
    // لو القناة واتساب: لازم جسر الإرسال يشتغل الأول — ولو مش قادرين نرفض البدء
    if (hasWa) {
      const desk = window.amirppDesktop;
      if (!desk || typeof desk.bridgeStart !== 'function') { toast('افتح البرنامج من نسخة الويندوز عشان تشتغل واتساب', 'err'); return; }
      const senders = (state.data && state.data.senders) || [];
      const sn = senders.find((x) => x.active) || senders[0] || null;
      try {
        const tk = await api('/bridge/token', { method: 'POST', body: { senderId: sn ? sn.id : '' } });
        if (tk && tk.senderId && !sn) { try { await loadSenders(); } catch (e) { /* ignore */ } }
        const out = await desk.bridgeStart({ senderId: tk.senderId, token: tk.token });
        if (!out || !out.ok) throw new Error((out && out.error) || 'مش قادر أشغّل جسر واتساب');
      } catch (e) {
        toast('اربط واتساب الأول: ' + (e.message || ''), 'err');
        return;
      }
    }
    try {
      const res = await api('/campaigns', {
        method: 'POST',
        body: {
          name: s.name,
          messages: texts,
          contacts: state.data.contacts,
          intervalMin: lo,
          intervalMax: hi,
          channel: ((state.data.settings && state.data.settings.channels) || ['facebook'])[0],
          channels: (state.data.settings && state.data.settings.channels) || ['facebook'],
          safe: hasWa ? { enabled: !!safe.enabled, dailyLimit: safe.dailyLimit || 50, intervalSec: safe.intervalSec || 60 } : null,
        },
      });
      state.user = res.user;
      state.campaign = { id: res.campaignId, status: 'running', total: res.total, sent: 0, seen: 0, reply: 0, failed: 0, cursor: 0 };
      renderHeader();
      renderContacts();
      renderStats();
      showMonitor();
      pollCampaign(res.campaignId);
      toast('الحملة بدأت على السيرفر', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function showMonitor() {
    $('monitor').classList.remove('hidden');
    $('btn-stop').classList.remove('hidden');
    $('btn-send').disabled = true;
    updateMonitor();
  }

  function updateMonitor() {
    const c = state.campaign;
    if (!c) return;
    const done = c.sent + c.failed;
    $('monitor-status').textContent = c.status === 'running' ? 'جاري الإرسال…'
      : c.status === 'awaiting_desktop' ? 'مستنية البرنامج يبدأ الإرسال…'
      : c.status === 'done' ? 'خلصت الحملة'
      : c.status === 'failed' ? 'الحملة وقفت بخطأ'
      : c.status === 'stopped' ? 'الحملة اتوقفت' : 'الحملة اتوقفت';
    $('monitor-count').textContent = done + ' / ' + c.total;
    $('monitor-bar').style.width = c.total ? Math.round((done / c.total) * 100) + '%' : '0%';
    $('run-status').textContent = c.status === 'running' ? 'حملة شغالة' : '';
    if (state.perSender && state.perSender.length) {
      const box = $('monitor-senders');
      box.innerHTML = '';
      state.perSender.forEach((p) => {
        const sn = (state.senders || []).find((x) => x.id === p.sender_id);
        box.appendChild(el('div', 'tiny muted', (sn ? sn.phone : 'بدون رقم') + ': اتبعت ' + p.sent + ' · فشل ' + p.failed));
      });
      box.classList.remove('hidden');
    }
  }

  function pollCampaign(id) {
    clearInterval(state.pollTimer);
    const tick = async () => {
      try {
        const res = await api('/campaigns/' + id);
        $('net-banner').classList.add('hidden');
        state.campaign = { ...res.campaign, plan: undefined };
        state.perSender = res.perSender || [];
        if (res.user) {
          state.user = res.user;
          renderHeader();
        }
        state.log = (state.log || []).length ? state.log : [];
        updateMonitor();
        if (res.log) {
          state.log = res.log;
          renderLog();
        }
        if (res.campaign.status !== 'running') {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
          $('btn-send').disabled = false;
          $('btn-stop').classList.add('hidden');
          const st = await api('/state');
          state.stats = st.stats || state.stats;
          renderStats();
          refreshCampaignButtons();
          await refreshLog();
          updateMonitor();
          toast(res.campaign.status === 'done' ? 'الحملة خلصت' : 'الحملة اتوقفت', res.campaign.status === 'done' ? 'ok' : 'err');
        }
      } catch (e) {
        if (e.status === 401) return showLogin();
        $('net-banner').classList.remove('hidden');
      }
    };
    tick();
    state.pollTimer = setInterval(tick, 2000);
  }

  async function pauseCampaign() {
    if (!state.campaign) return;
    try {
      await api('/campaigns/' + state.campaign.id + '/pause', { method: 'POST' });
      toast('اتوقفت مؤقتًا — تقدر تكمل من نفس النقطة', 'ok');
      refreshCampaignButtons();
    } catch (e) { toast(e.message, 'err'); }
  }

  async function resumeCampaign() {
    if (!state.campaign) return;
    try {
      await api('/campaigns/' + state.campaign.id + '/resume', { method: 'POST' });
      toast('رجعت تكمل من نفس النقطة', 'ok');
      refreshCampaignButtons();
    } catch (e) { toast(e.message, 'err'); }
  }

  function refreshCampaignButtons() {
    const st = (state.campaign && state.campaign.status) || '';
    const bStop = $('btn-stop');
    const bPause = $('btn-pause');
    const bResume = $('btn-continue');
    const running = st === 'running' || st === 'awaiting_desktop';
    const paused = st === 'paused';
    if (bStop) bStop.classList.toggle('hidden', !(running || paused));
    if (bPause) bPause.classList.toggle('hidden', !running);
    if (bResume) bResume.classList.toggle('hidden', !paused);
  }

  async function stopCampaign() {
    if (!state.campaign) return;
    try {
      const res = await api('/campaigns/' + state.campaign.id + '/stop', { method: 'POST' });
      if (res.user) { state.user = res.user; renderHeader(); }
      toast('اتوقفت، ورجع ' + res.refunded + ' رسالة للرصيد', 'ok');
      refreshCampaignButtons();
    } catch (e) {
      toast(e.message, 'err');
    }
  }


  /* ---------------- ملاحظات: عملاء مستنيين رد ---------------- */

  async function loadInvite() {
    if (!$('invite-code')) return;
    try {
      const r = await api('/referral');
      $('invite-card').classList.toggle('hidden', !r.enabled);
      const icEl = $('invite-code'); if (icEl) { if ('value' in icEl && icEl.tagName === 'INPUT') icEl.value = r.code || ''; else icEl.textContent = r.code || '—'; }
      $('invite-link').value = r.link || '';
      $('invite-reward').textContent = '+' + Number(r.reward || 500).toLocaleString('en-US') + ' رسالة لكل صديق يشتري';
      $('invite-stats').textContent = 'سجلوا: ' + r.signups + ' · اشتروا: ' + r.purchases + ' · كسبت: ' + Number(r.creditsEarned || 0).toLocaleString('en-US') + ' رسالة';
    } catch { /* ignore */ }
  }

  async function renderLoginPlans() {
    const wrap = $('login-plans');
    if (!wrap) return;
    try {
      const res = await api('/plans');
      wrap.innerHTML = '';
      const banner = $('login-discount');
      if (banner) {
        if (res.discount && res.discount.active) {
          banner.textContent = '🎉 خصم ٥٠٪ على أول عملية شراء' + (res.discount.endsAt ? ' — لحد ' + String(res.discount.endsAt).slice(0, 10) : '');
          banner.classList.remove('hidden');
        } else banner.classList.add('hidden');
      }
      sortPkgs(res.packages).forEach((p) => {
        const card = el('div', 'pkg' + (p.unlimited ? ' pkg-unlimited' : ''));
        card.appendChild(el('div', 'pkg-count', p.unlimited ? '∞' : Number(p.count).toLocaleString('en-US')));
        card.appendChild(el('div', 'pkg-lbl', p.unlimited ? 'رسالة — كل القنوات (سنة)' : 'رسالة'));
        const pr = el('div', 'pkg-price');
        if (p.discountPrice) {
          pr.appendChild(el('span', 'pkg-old', Number(p.price).toLocaleString('en-US') + ' ج.م'));
          pr.appendChild(document.createTextNode(' ' + Number(p.discountPrice).toLocaleString('en-US') + ' ج.م'));
        } else pr.textContent = Number(p.price).toLocaleString('en-US') + ' ج.م';
        card.appendChild(pr);
        if (p.discountPrice) card.appendChild(el('div', 'tiny', 'أول شراء — خصم ٥٠٪'));
        card.style.cursor = 'pointer';
        card.addEventListener('click', () => { openPlansModal(); });
        wrap.appendChild(card);
      });
    } catch { /* ignore */ }
  }

  async function loadDiscount() {
    try {
      const res = await api('/admin/discount');
      if (!$('disc-enabled')) return;
      $('disc-enabled').value = res.discount && res.discount.enabled ? '1' : '0';
      $('disc-ends').value = (res.discount && res.discount.endsAt ? String(res.discount.endsAt).slice(0, 10) : '');
      $('disc-max').value = Number((res.discount && res.discount.maxUsers) || 0);
      $('disc-used').value = Number((res.discount && res.discount.usedCount) || 0);
      $('disc-users').textContent = (res.users || []).length ? 'استخدموه: ' + res.users.map((u) => u.full_name || u.username).join(' · ') : 'لسه محدش استخدمه';
    } catch { /* ignore */ }
  }

  /* ---------------- سحب عملاء واتساب (كامل) ---------------- */

  function waDesktop() {
    return window.amirppDesktop && typeof window.amirppDesktop.scrapeWhatsApp === 'function' ? window.amirppDesktop : null;
  }

  function setWaState() {
    const pill = $('wa-state');
    if (!pill) return;
    const d = waDesktop();
    pill.textContent = d ? 'جاهز — نسخة الويندوز' : 'من نسخة الويندوز بس';
    pill.className = 'pill' + (d ? ' green' : '');
  }

  function renderWaStats(p) {
    const box = $('wa-stats');
    if (!box || !p || !p.conversations) return;
    box.textContent = 'محادثات: ' + p.conversations + ' · أشخاص: ' + (p.people || 0) + ' · أرقام ظاهرة: ' + (p.withPhone || 0) + ' (' + (p.phoneRatio || 0) + '%) · مخفية: ' + (p.hidden || 0) + ' · جروبات: ' + (p.groups || 0);
  }

  function renderWaProgress(p) {
    if (!p) return;
    const bar = $('wa-bar-fill');
    const st = $('wa-status');
    if (!bar || !st) return;
    let pct = 8 + (p.rounds || 0) * 2;
    if (p.phase === 'wait-login') pct = 3;
    if (p.phase === 'deep' && p.total) pct = 30 + Math.round(((p.done || 0) / p.total) * 55);
    if (p.phase === 'import') pct = 88 + Math.round(((p.done || 0) / Math.max(1, p.total || 1)) * 10);
    if (p.phase === 'done') pct = 100;
    bar.style.width = Math.max(2, Math.min(100, pct)) + '%';
    if (p.phase === 'wait-login') st.textContent = 'مستني واتساب يفتح — امسح كود QR لو ظهر';
    else if (p.phase === 'list') st.textContent = 'بيلف على القايمة — ' + (p.conversations || 0) + ' محادثة، ' + (p.withPhone || 0) + ' رقم ظاهر';
    else if (p.phase === 'deep' && p.groups) st.textContent = 'بيقرأ أعضاء الجروبات — ' + (p.done || 0) + ' / ' + (p.total || 0) + ' (' + (p.withPhone || 0) + ' رقم)';
    else if (p.phase === 'deep') st.textContent = 'بيقرأ المحادثات — ' + (p.done || 0) + ' / ' + (p.total || 0);
    else if (p.phase === 'import') st.textContent = 'بيحفظ في حسابك — ' + (p.done || 0) + ' / ' + (p.total || 0);
    else if (p.phase === 'done') st.textContent = 'خلص السحب — اتضاف ' + (p.added || 0) + ' عميل';
    renderWaStats(p);
  }

  function currentWaMode() {
    const el2 = document.querySelector('input[name="wa-src"]:checked');
    return el2 ? el2.value : 'all';
  }

  function selectedGroupIds() {
    return [...document.querySelectorAll('#wa-groups-list input[type="checkbox"]:checked')].map((x) => x.value);
  }

  function renderGroups(list) {
    const box = $('wa-groups-list');
    if (!box) return;
    box.innerHTML = '';
    if (!list || !list.length) { box.innerHTML = '<div class="tiny muted">مفيش جروبات ظاهرة في واتساب.</div>'; return; }
    list.forEach((g) => {
      const lab = el('label');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.value = g.id;
      cb.checked = true;
      lab.append(cb, el('span', '', g.name));
      box.appendChild(lab);
    });
  }

  async function loadWaGroups() {
    const d = waDesktop();
    const st = $('wa-groups-state');
    if (!d) { toast('ده بيشتغل من نسخة الويندوز بس', 'err'); return; }
    if (st) st.textContent = 'بيقرأ القايمة…';
    try {
      const senderId = (state.senders && state.senders[0] && state.senders[0].id) || 'default';
      const res = await d.scrapeWhatsApp({ mode: 'list-groups', senderId });
      if (!res || !res.ok) { if (st) st.textContent = (res && res.error) || 'مش قادر أقرأ الجروبات'; return; }
      renderGroups(res.groups || []);
      if (st) st.textContent = (res.groups || []).length + ' جروب — اختار اللي عايزه';
    } catch (e) {
      if (st) st.textContent = 'خطأ: ' + e.message;
    }
  }

  async function runWaScan(opts) {
    const d = waDesktop();
    if (!d) { toast('السحب الكامل بيشتغل من نسخة الويندوز بس — نزّل البرنامج وافتحه', 'err'); return; }
    const prog = $('wa-progress');
    if (prog) prog.classList.remove('hidden');
    const bar = $('wa-bar-fill');
    if (bar) bar.style.width = '2%';
    const st = $('wa-status');
    if (st) st.textContent = 'بيفتح واتساب…';
    let off = null;
    if (typeof d.onScrapeProgress === 'function') off = d.onScrapeProgress(renderWaProgress);
    try {
      const senderId = (state.senders && state.senders[0] && state.senders[0].id) || 'default';
      const mode = (opts && opts.mode) || currentWaMode();
      const groupIds = mode === 'groups' ? selectedGroupIds() : [];
      if (mode === 'groups' && !groupIds.length) { toast('اختار جروب واحد على الأقل', 'err'); return; }
      const res = await d.scrapeWhatsApp({ deep: !!(opts && opts.deep), mode, groupIds, senderId });
      if (!res || !res.ok) {
        const msg = (res && res.error) || 'السحب وقف';
        toast(msg, 'err');
        if (st) st.textContent = msg;
      } else {
        if (st) st.textContent = 'خلص — اتضاف ' + (res.added || 0) + ' عميل';
        if (bar) bar.style.width = '100%';
        renderWaStats(res.stats);
        await loadNotes();
        toast('السحب خلص — ' + (res.stats ? res.stats.withPhone : 0) + ' رقم اتسجل', 'ok');
      }
    } catch (e) {
      toast('مش قادر أسحب: ' + e.message, 'err');
    } finally {
      if (off) off();
      setTimeout(() => { if (prog) prog.classList.add('hidden'); }, 8000);
    }
  }

  async function useWaInCampaign() {
    let list = [];
    try {
      const res = await api('/notes');
      list = res.notes || [];
    } catch { toast('مش قادر أجيب العملاء', 'err'); return; }
    const nums = list.filter((n) => n.channel === 'whatsapp' && String(n.phone || '').replace(/[^0-9]/g, '').length >= 8);
    if (!nums.length) { toast('مفيش أرقام واتساب محفوظة — اعمل سحب الأول', 'err'); return; }
    const cur = state.data.contacts || [];
    const have = new Set(cur.map((c) => String(c.handle || '').replace(/[^0-9]/g, '')));
    let added = 0;
    nums.forEach((n) => {
      const phone = String(n.phone || '').replace(/[^0-9]/g, '');
      if (!phone || have.has(phone)) return;
      have.add(phone);
      cur.push({ name: n.name || phone, handle: phone });
      added++;
    });
    state.data.contacts = cur;
    renderContacts();
    scheduleSave();
    toast(added ? 'اتضاف ' + added + ' عميل للحملة' : 'كل الأرقام موجودة في القايمة خلاص', added ? 'ok' : 'err');
  }

  function exportClientsCsv() {
    window.location.href = '/api/notes/export';
  }

  async function loadNotes() {
    try {
      const res = await api('/notes');
      state.notes = res.notes || [];
      renderNotes(res.open || 0);
    } catch { /* ignore */ }
  }

  function renderNotes(openCount) {
    const list = state.notes || [];
    const n = Number(openCount || 0);
    $('notes-count').textContent = n;
    const u = state.user || {};
    $('welcome-title').textContent = 'أهلًا ' + (u.fullName || u.username || '') + ' 👋';
    $('welcome-sub').textContent = n ? 'عندك ' + n + ' عميل بعت ومستني رد.' : 'مفيش رسايل جديدة مستنية رد.';
    const wrap = $('notes-list');
    wrap.innerHTML = '';
    $('notes-actions').classList.toggle('hidden', !list.length);
    if (!list.length) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    const chTxt = { facebook: 'فيسبوك', instagram: 'انستجرام', whatsapp: 'واتساب' };
    list.slice(0, 12).forEach((x) => {
      const row = el('div', 'note' + (x.status === 'replied' ? ' done' : ''));
      const main = el('div', 'note-main');
      main.appendChild(el('div', 'note-name', (x.name || 'بدون اسم') + ' · ' + x.handle));
      main.appendChild(el('div', 'tiny muted', (chTxt[x.channel] || x.channel || '') + ' · ' + String(x.last_at || '').slice(0, 16) + ' · ' + (x.last_message || '')));
      const acts = el('div', 'row-actions');
      if (x.status !== 'replied') {
        const ok = el('button', 'btn small ghost', 'تم الرد');
        ok.addEventListener('click', async () => {
          try { await api('/notes', { method: 'PATCH', body: { id: x.id, status: 'replied' } }); await loadNotes(); } catch (e) { toast(e.message, 'err'); }
        });
        acts.appendChild(ok);
      }
      const del = el('button', 'btn small danger-ghost', 'مسح');
      del.addEventListener('click', async () => {
        try { await api('/notes', { method: 'DELETE', body: { id: x.id } }); await loadNotes(); } catch (e) { toast(e.message, 'err'); }
      });
      acts.appendChild(del);
      row.append(main, acts);
      wrap.appendChild(row);
    });
  }

  function exportNotes() {
    const list = state.notes || [];
    if (!list.length) return toast('مفيش ملاحظات', 'err');
    const head = ['الاسم', 'رقم التواصل', 'القناة', 'آخر رسالة', 'التاريخ', 'الحالة'];
    const lines = [head.join(',')];
    list.forEach((x) => {
      const cells = [x.name || '', x.handle || '', x.channel || '', x.last_message || '', String(x.last_at || '').slice(0, 16), x.status === 'replied' ? 'تم الرد' : 'مستني'];
      lines.push(cells.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(','));
    });
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'notes.csv';
    a.click();
  }

  /* ---------------- whatsapp senders ---------------- */

  async function loadSenders() {
    try {
      const res = await api('/senders');
      state.senders = res.senders || [];
      renderSenders();
    } catch { /* ignore */ }
  }

  function renderSenders() {
    const list = state.senders || [];
    $('senders-count').textContent = list.length + ' رقم';
    const wrap = $('senders-list');
    wrap.innerHTML = '';
    if (!list.length) {
      wrap.appendChild(el('p', 'tiny muted', 'مفيش أرقام مضافة. الحملة على واتساب هتشتغل من غير توزيع لحد ما تضيف رقم.'));
      return;
    }
    const statusTxt = { safe: 'آمن', risk: 'في خطر', stopped: 'موقوف' };
    list.forEach((sn) => {
      const row = el('div', 'sender');
      const info = el('div', 'sender-info');
      info.appendChild(el('div', 'sender-phone', sn.phone + (sn.label ? ' — ' + sn.label : '')));
      info.appendChild(el('div', 'tiny muted', 'حد يومي ' + sn.daily_limit + ' · بالساعة ' + sn.hourly_limit + (sn.cooldown_until ? ' · تهدئة لحد ' + String(sn.cooldown_until).slice(0, 16) : '')));
      info.appendChild(el('span', 'badge ' + (sn.status === 'safe' ? 'on' : 'off'), statusTxt[sn.status] || sn.status));
      const sel = el('label', 'tiny muted sender-pick');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      const chosen = senderSel();
      cb.checked = chosen.length ? chosen.indexOf(sn.id) >= 0 : !!sn.active;
      cb.addEventListener('change', () => {
        const cur = senderSel().length ? senderSel() : list.filter((x) => x.active).map((x) => x.id);
        const next = cb.checked ? Array.from(new Set(cur.concat([sn.id]))) : cur.filter((x) => x !== sn.id);
        setSenderSel(next);
        toast(cb.checked ? 'الرقم هيتستخدم في الحملات الجديدة' : 'الرقم اتشال من الحملات الجديدة', 'ok');
      });
      sel.appendChild(cb);
      sel.appendChild(document.createTextNode(' يستخدم في الحملة'));
      const actions = el('div', 'row-actions');
      const tog = el('button', 'btn small ghost', sn.active ? 'إيقاف' : 'تشغيل');
      tog.addEventListener('click', async () => {
        try { await api('/senders', { method: 'PATCH', body: { id: sn.id, active: !sn.active } }); await loadSenders(); } catch (e) { toast(e.message, 'err'); }
      });
      const safe = el('button', 'btn small ghost', 'تصفير الحالة');
      safe.addEventListener('click', async () => {
        try { await api('/senders', { method: 'PATCH', body: { id: sn.id, status: 'safe' } }); await loadSenders(); } catch (e) { toast(e.message, 'err'); }
      });
      const wa = el('button', 'btn small primary', 'ربط واتساب');
      wa.addEventListener('click', async () => {
        if (!window.amirppDesktop || !window.amirppDesktop.bridgeStart) {
          toast('افتح البرنامج من نسخة الويندوز عشان تربط واتساب', 'err');
          return;
        }
        try {
          const res = await api('/bridge/token', { method: 'POST', body: { senderId: sn.id } });
          const out = await window.amirppDesktop.bridgeStart({ senderId: sn.id, token: res.token });
          if (out && out.ok) toast('اتفتح واتساب ويب — امسح الكود من موبايلك', 'ok');
          else toast((out && out.error) || 'مش قادر أفتح واتساب', 'err');
        } catch (e) { toast(e.message, 'err'); }
      });
      const test = el('button', 'btn small ghost', 'إرسال تجريبي');
      test.addEventListener('click', async () => {
        const num = prompt('اكتب رقم واتساب تجرب عليه (بكود الدولة، مثال 201012345678):', '');
        if (!num) return;
        try {
          // نشغّل الجسر الأول لو مش شغال — عشان التجربة تنجح من أول مرة
          if (window.amirppDesktop && typeof window.amirppDesktop.bridgeStart === 'function') {
            try {
              const tk = await api('/bridge/token', { method: 'POST', body: { senderId: sn.id } });
              await window.amirppDesktop.bridgeStart({ senderId: tk.senderId, token: tk.token });
            } catch (e) { /* ignore */ }
          }
          const r = await api('/bridge/test', { method: 'POST', body: { handle: String(num).replace(/[^0-9]/g, '') } });
          toast('الرسالة اتحطت في الطابور — لو البرنامج مفتوح ومربوط هتوصل خلال ثواني', 'ok');
          for (let i = 0; i < 20; i++) {
            await new Promise((r2) => setTimeout(r2, 3000));
            const st = await api('/bridge/test/status?id=' + encodeURIComponent(r.id));
            if (st.status === 'sent') { toast('وصلت فعلًا ✅', 'ok'); return; }
            if (st.status === 'failed') { toast('فشلت: ' + (st.note || 'من غير سبب'), 'err'); return; }
          }
          toast('لسه pending — البرنامج مش ساحب الرسالة. اتأكد إنه مفتوح والجسر شغال', 'err');
        } catch (e) { toast(e.message, 'err'); }
      });
      const del = el('button', 'btn small danger-ghost', 'حذف');
      del.addEventListener('click', async () => {
        try { await api('/senders', { method: 'DELETE', body: { id: sn.id } }); await loadSenders(); } catch (e) { toast(e.message, 'err'); }
      });
      actions.append(sel, wa, test, tog, safe, del);
      row.append(info, actions);
      wrap.appendChild(row);
    });
  }

  /* ---------------- page binding ---------------- */

  function renderPage() {
    const ref = state.user.pageRef || '';
    $('page-pill').textContent = ref ? 'مربوطة' : 'مش مربوطة';
    $('page-pill').className = 'pill ' + (ref ? 'green' : '');
    if (ref) $('page-ref').value = ref;
    const box = $('page-blocked');
    if (state.user.blockedReason === 'reuse') {
      box.textContent = 'الحساب محظور: الصفحة دي استفادت من التجربة المجانية قبل كده — لازم اشتراك أو شراء ليميت. كلم المطور AMIR++.';
      box.classList.remove('hidden');
    } else box.classList.add('hidden');
  }

  /* ---------------- protection ---------------- */

  const guardLabel = { safe: 'آمن', risk: 'في خطر', stopped: 'موقوف' };

  async function loadProtection() {
    try {
      const p = await api('/protection');
      state.guard = p;
      const pill = $('guard-status');
      pill.textContent = guardLabel[p.status] || p.status;
      pill.className = 'pill ' + (p.status === 'safe' ? 'green' : 'warn');
      $('guard-day').textContent = p.usedToday + '/' + p.effectiveDaily;
      $('guard-hour').textContent = p.usedHour + '/' + p.hourlyLimit;
      $('guard-warm').textContent = p.warmupStart ? 'يوم ' + Math.max(1, Math.floor((Date.now() - new Date(p.warmupStart).getTime()) / 86400000) + 1) : 'مقفول';
      $('guard-blocked').textContent = (p.blocklist || []).length;
      $('guard-optin').checked = !!p.optinOnly;
      const cd = $('guard-cooldown');
      if (p.cooldownUntil) {
        cd.textContent = 'الحساب في تهدئة لحد ' + new Date(p.cooldownUntil).toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        cd.classList.remove('hidden');
      } else cd.classList.add('hidden');
      const log = $('guard-log');
      log.innerHTML = '';
      (p.log || []).slice(0, 4).forEach((l) => log.appendChild(el('div', null, timeStr(l.created_at) + ' — ' + l.detail)));
      if (!(p.log || []).length) log.appendChild(el('div', null, 'مفيش أحداث حماية.'));
    } catch { /* ignore */ }
  }

  /* ---------------- shop ---------------- */

  async function loadShop() {
    if (!$('shop-packages')) return;
    try {
      const res = await api('/shop');
      state.shop = res;
      renderPackages();
      renderPlans();
      renderMyOrders();
    } catch (e) {
      $('shop-error').textContent = e.message;
      $('shop-error').classList.remove('hidden');
    }
  }

  function renderPackages() {
    const wrap = $('shop-packages');
    if (!wrap) return;
    wrap.innerHTML = '';
    (state.shop.packages || []).forEach((p) => {
      const card = el('div', 'pkg' + (state.receiptPackage === p.id ? ' picked' : ''));
      card.appendChild(el('div', 'pkg-count', p.unlimited ? '∞' : Number(p.count).toLocaleString('en-US')));
      card.appendChild(el('div', 'pkg-lbl', p.unlimited ? 'لا نهائي — كل القنوات (سنة)' : 'رسالة'));
      const pr = el('div', 'pkg-price');
      if (p.discountPrice) {
        pr.appendChild(el('span', 'pkg-old', Number(p.price).toLocaleString('en-US') + ' ج.م'));
        pr.appendChild(document.createTextNode(' ' + Number(p.discountPrice).toLocaleString('en-US') + ' ج.م'));
      } else pr.textContent = Number(p.price).toLocaleString('en-US') + ' ج.م';
      card.appendChild(pr);
      card.addEventListener('click', () => { state.receiptPackage = p.id; renderPackages(); });
      wrap.appendChild(card);
    });
    if (!(state.shop.packages || []).length) wrap.appendChild(el('p', 'tiny muted', 'الأدمن لسه مضبطش الباقات.'));
    $('instapay-handle').textContent = state.shop.instapay || 'لسه مش متظبط — كلم المطور AMIR++';
    const il = $('btn-insta-link');
    if (il) {
      if (state.shop.instapayLink) { il.href = state.shop.instapayLink; il.classList.remove('hidden'); }
      else il.classList.add('hidden');
      const alt = $('instapay-alt');
      if (alt) {
        const parts = [];
        if (state.shop.instapay) parts.push('رقم: ' + state.shop.instapay);
        if (state.shop.instapayHandle) parts.push('العنوان: ' + state.shop.instapayHandle);
        alt.textContent = parts.length ? 'أو حوّل على: ' + parts.join(' · ') : '';
      }
    }
    const vq = $('vodafone-qr-slot');
    if (vq && state.shop.vodafoneQr) { vq.innerHTML = '<a href="' + state.shop.vodafoneQr + '" target="_blank" rel="noopener"><img class="pay-qr" src="' + state.shop.vodafoneQr + '"></a>'; vq.classList.remove('hidden'); }
    const vf = $('vodafone-handle');
    if (vf) vf.textContent = state.shop.vodafone || 'لسه مش متظبط';
  }

  function renderPlans() {
    const wrap = $('plans-grid');
    if (!wrap) return;
    wrap.innerHTML = '';
    const banner = $('plans-discount');
    if (banner) {
      const d = state.shop && state.shop.discount;
      if (d && d.active) {
        banner.textContent = '🎉 خصم ٥٠٪ على أول عملية شراء' + (d.endsAt ? ' — لحد ' + String(d.endsAt).slice(0, 10) : '');
        banner.classList.remove('hidden');
      } else banner.classList.add('hidden');
    }
    (state.shop.packages || []).forEach((p) => {
      const card = el('div', 'pkg' + (p.unlimited ? ' pkg-unlimited' : ''));
      card.appendChild(el('div', 'pkg-count', p.unlimited ? '∞' : Number(p.count).toLocaleString('en-US')));
      card.appendChild(el('div', 'pkg-lbl', p.unlimited ? 'رسالة — كل القنوات' : 'رسالة'));
      const priceRow = el('div', 'pkg-price');
      if (p.discountPrice) {
        priceRow.appendChild(el('span', 'pkg-old', Number(p.price).toLocaleString('en-US') + ' ج.م'));
        priceRow.appendChild(document.createTextNode(' ' + Number(p.discountPrice).toLocaleString('en-US') + ' ج.م' + (p.unlimited ? ' / سنة' : '')));
      } else {
        priceRow.textContent = Number(p.price).toLocaleString('en-US') + ' ج.م' + (p.unlimited ? ' / سنة' : '');
      }
      card.appendChild(priceRow);
      if (p.discountPrice) card.appendChild(el('div', 'tiny', 'أول شراء — خصم ٥٠٪'));
      if (p.unlimited) card.appendChild(el('div', 'tiny muted', 'شاملة فيسبوك + انستجرام + واتساب'));
      const buyBtn = el('button', 'btn primary small block', p.discountPrice ? 'اشتري العرض بخصم ٥٠٪' : 'اشتري الآن');
      buyBtn.addEventListener('click', async () => {
        state.receiptPackage = p.id;
        showShop();
        await loadShop();
      });
      card.appendChild(buyBtn);
      wrap.appendChild(card);
    });
  }

  async function renderMyOrders() {
    try {
      const res = await api('/purchases');
      const body = $('my-orders');
      body.innerHTML = '';
      (res.receipts || []).forEach((r) => {
        const tr = el('tr');
        tr.appendChild(el('td', 'muted', timeStr(r.created_at)));
        tr.appendChild(el('td', null, r.package_label + ' (' + Number(r.count).toLocaleString('en-US') + ')'));
        tr.appendChild(el('td', null, Number(r.price).toLocaleString('en-US') + ' ج.م'));
        const td = el('td');
        td.appendChild(el('span', 'status st-' + (r.status === 'approved' ? 'sent' : r.status === 'rejected' ? 'failed' : 'test'), orderLabel[r.status] || r.status));
        tr.appendChild(td);
        body.appendChild(tr);
      });
      if (!(res.receipts || []).length) {
        const tr = el('tr');
        const td = el('td', 'muted', 'مفيش طلبات لسه');
        td.colSpan = 4;
        tr.appendChild(td);
        body.appendChild(tr);
      }
    } catch { /* ignore */ }
  }

  async function compressImage(file, maxSide = 1400, quality = 0.72) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  async function submitPurchase() {
    const err = $('shop-error');
    err.classList.add('hidden');
    if (!state.receiptPackage) return (err.textContent = 'اختار الباقة الأول', err.classList.remove('hidden'));
    if (!state.receiptImage) return (err.textContent = 'ارفع صورة التحويل', err.classList.remove('hidden'));
    try {
      await api('/purchase', { method: 'POST', body: { packageId: state.receiptPackage, image: state.receiptImage } });
      state.receiptImage = null;
      state.receiptPackage = null;
      $('receipt-preview').classList.add('hidden');
      $('receipt-name').textContent = 'مفيش صورة مختارة';
      renderPackages();
      await renderMyOrders();
      toast('الطلب وصل — هيتراجع ويتأكد', 'ok');
    } catch (e) {
      err.textContent = e.message;
      err.classList.remove('hidden');
    }
  }

  /* ---------------- admin ---------------- */

  async function loadAdmin() {
    try {
      const [users, receipts, settings, prot, aud] = await Promise.all([api('/admin/users'), api('/admin/receipts'), api('/admin/settings'), api('/admin/protection').catch(() => ({ log: [], users: [] })), api('/admin/audit').catch(() => ({ audit: [] }))]);
      const awrap = $('admin-audit');
      awrap.innerHTML = '';
      (aud.audit || []).slice(0, 40).forEach((l) => {
        awrap.appendChild(el('div', 'tiny muted', timeStr(l.created_at) + ' · ' + (l.username || 'زائر') + ' · ' + l.action + ' · ' + (l.detail || '') + (l.ip ? ' · ' + l.ip : '')));
      });
      if (!(aud.audit || []).length) awrap.appendChild(el('div', 'tiny muted', 'مفيش أحداث لسه.'));
      const pwrap = $('admin-protection');
      pwrap.innerHTML = '';
      (prot.users || []).forEach((u) => {
        const row = el('div', 'row between wrap');
        row.appendChild(el('div', null, u.username + ' — ' + (guardLabel[u.status] || u.status || 'آمن') + (u.cooldown_until ? ' (تهدئة لحد ' + String(u.cooldown_until).slice(0, 16) + ')' : '')));
        if (u.status && u.status !== 'safe') {
          const b = el('button', 'btn small ghost', 'رفع الإيقاف');
          b.addEventListener('click', async () => {
            try { await api('/admin/protection/reset', { method: 'POST', body: { username: u.username } }); await loadAdmin(); toast('اترفع', 'ok'); } catch (e) { toast(e.message, 'err'); }
          });
          row.appendChild(b);
        }
        pwrap.appendChild(row);
      });
      (prot.log || []).slice(0, 8).forEach((l) => pwrap.appendChild(el('div', 'tiny muted', timeStr(l.created_at) + ' — ' + l.username + ': ' + l.detail)));
      state.adminUsers = users.users;
      state.receipts = receipts.receipts;
      loadPayers();
      api('/admin/announce').then(() => {}).catch(() => {});
      api('/announce').then((r) => {
        if (!r) return;
        if ($('announce-input')) $('announce-input').value = r.text || '';
        if ($('announce-expiry') && r.expiresAt) $('announce-expiry').value = String(r.expiresAt).slice(0, 10);
        if ($('announce-link-input')) $('announce-link-input').value = r.link || '';
        if ($('announce-state')) $('announce-state').textContent = r.text ? 'شغال' : 'مقفول';
      }).catch(() => {});
      api('/admin/settings').then((r) => {
        if (!r) return;
        const list = (r.packages || []).map((pk) => pk.count + ',' + pk.price).join('\n');
        if ($('prices-input')) $('prices-input').value = list;
        if ($('prices-pill')) $('prices-pill').textContent = (r.packages || []).length + ' باقة';
      }).catch(() => {});
      api('/admin/overview').then((r) => {
        if (!r) return;
        if ($('os-users')) $('os-users').textContent = Number(r.users || 0).toLocaleString('en-US');
        if ($('os-sent')) $('os-sent').textContent = Number(r.messages || 0).toLocaleString('en-US');
        if ($('os-revenue')) $('os-revenue').textContent = Number(r.revenue || 0).toLocaleString('en-US') + ' ج.م';
        if ($('os-active')) $('os-active').textContent = Number(r.activeCampaigns || 0).toLocaleString('en-US');
        if ($('os-pending')) $('os-pending').textContent = Number(r.pending || 0).toLocaleString('en-US');
      }).catch(() => {});
      api('/admin/wa-safe').then((r) => {
        if (!r || !r.safe) return;
        if ($('wa-safe-daily')) $('wa-safe-daily').value = r.safe.dailyLimit;
        if ($('wa-safe-interval')) $('wa-safe-interval').value = r.safe.intervalSec;
        if ($('wa-safe-pill')) $('wa-safe-pill').textContent = r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
      }).catch(() => {});
      api('/admin/app-release').then((r) => {
        if (!r) return;
        const rel = r.release || {};
        if ($('rel-version')) $('rel-version').value = rel.version || '';
        if ($('rel-notes')) $('rel-notes').value = rel.notes || '';
        if ($('rel-force')) $('rel-force').checked = !!rel.force;
        if ($('rel-current')) $('rel-current').textContent = 'الحالي: ' + (r.current || '—');
      }).catch(() => {});
      renderUsers();
      renderReceipts();
      renderSettings(settings);
      const pending = state.receipts.filter((r) => r.status === 'pending').length;
      const badge = $('admin-badge');
      badge.textContent = pending;
      badge.classList.toggle('hidden', pending === 0);
      $('pending-count').textContent = pending + ' منتظر';
    } catch (e) {
      $('admin-error').textContent = e.message;
      $('admin-error').classList.remove('hidden');
    }
  }

  function renderReceipts() {
    const wrap = $('admin-receipts');
    wrap.innerHTML = '';
    const list = state.receipts || [];
    const pending = list.filter((r) => r.status === 'pending').length;
    const chip = $('receipts-new');
    if (chip) {
      chip.textContent = pending + ' جديد';
      chip.classList.toggle('hidden', !pending);
    }
    if (!list.length) return wrap.appendChild(el('p', 'tiny muted', 'مفيش تحويلات لسه.'));

    const methodTxt = { instapay: 'إنستا باي', vodafone: 'فودافون كاش' };
    const table = el('table', 'table receipts-table');
    const thead = el('thead');
    const hr = el('tr');
    ['المستخدم', 'الباقة', 'المبلغ', 'الوسيلة', 'حوّل من', 'رقم العملية', 'الوقت', 'الحالة', 'الإجراءات'].forEach((h) => hr.appendChild(el('th', null, h)));
    thead.appendChild(hr);
    const tbody = el('tbody');
    const order = { pending: 0, approved: 1, rejected: 2 };
    list.slice().sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || String(b.created_at).localeCompare(String(a.created_at))).forEach((r) => {
      const tr = el('tr', r.status === 'pending' ? 'row-pending' : '');
      tr.dataset.rid = r.id;
      tr.appendChild(el('td', 'cell-user', r.username || '—'));
      tr.appendChild(el('td', null, r.package_label || ('— ' + Number(r.count || 0).toLocaleString('en-US') + ' رسالة')));
      tr.appendChild(el('td', 'cell-money', Number(r.price || 0).toLocaleString('en-US') + ' ج.م'));
      tr.appendChild(el('td', null, methodTxt[r.method] || '—'));
      tr.appendChild(el('td', 'cell-ltr', r.payer || '—'));
      tr.appendChild(el('td', 'cell-ltr', r.txn_ref || '—'));
      tr.appendChild(el('td', 'cell-time', timeStr(r.created_at)));
      const stCls = r.status === 'approved' ? 'sent' : r.status === 'rejected' ? 'failed' : 'test';
      tr.appendChild(el('td', null, '')).appendChild(el('span', 'status st-' + stCls, orderLabel[r.status] || r.status));
      const acts = el('td', 'cell-acts');
      if (r.status === 'pending') {
        const ok = el('button', 'btn small primary', 'أكّد');
        ok.addEventListener('click', () => decideReceipt(r, 'approve'));
        const no = el('button', 'btn small danger-ghost', 'ارفض');
        no.addEventListener('click', () => decideReceipt(r, 'reject'));
        acts.append(ok, no);
      }
      const img = el('button', 'btn small ghost', 'الصورة');
      img.addEventListener('click', () => {
        $('modal-image-src').src = '/api/admin/receipts/' + r.id + '/image';
        $('modal-image').classList.remove('hidden');
      });
      acts.appendChild(img);
      tr.appendChild(acts);
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
  }

  async function decideReceipt(r, action) {
    try {
      await api('/admin/receipts', { method: 'POST', body: { id: r.id, action } });
      await loadAdmin();
      toast(action === 'approve' ? 'اتأكد والرصيد اتحمّل' : 'الطلب اترفض', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function renderSettings(s) {
    $('set-instapay').value = s.instapay || '';
    $('set-whatsapp').value = s.whatsapp || '';
    if ($('set-vodafone')) $('set-vodafone').value = s.vodafone || '';
    $('set-packages').value = (s.packages || []).map((p) => p.count + ',' + p.price).join('\n');
    state.shop = { ...state.shop, ...s };
  }

  async function saveSettings() {
    const err = $('settings-error');
    err.classList.add('hidden');
    const packages = ($('set-packages').value || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const [c, p] = line.split(',');
        const count = num(c);
        const price = num(p);
        return { id: 'p' + count, count, price, label: Number(count).toLocaleString('en-US') + ' رسالة' };
      })
      .filter((p) => p.count > 0);
    try {
      const res = await api('/admin/settings', {
        method: 'PUT',
        body: { instapay: $('set-instapay').value, whatsapp: normalizeDigits($('set-whatsapp').value), vodafone: normalizeDigits($('set-vodafone') ? $('set-vodafone').value : ''), packages },
      });
      renderSettings(res);
      toast('الإعدادات اتحفظت', 'ok');
    } catch (e) {
      err.textContent = e.message;
      err.classList.remove('hidden');
    }
  }

  function renderUsers() {
    const body = $('users-body');
    body.innerHTML = '';
    state.adminUsers.forEach((u) => {
      const tr = el('tr');
      const nameCell = el('td');
      nameCell.appendChild(el('b', null, u.username));
      if (u.role === 'admin') {
        const b = el('span', 'badge admin', 'أدمن');
        b.style.marginInlineStart = '6px';
        nameCell.appendChild(b);
      }
      tr.appendChild(nameCell);
      tr.appendChild(el('td', null, u.fullName || '—'));
      tr.appendChild(el('td', null, u.phone || '—'));
      const chLabel = { facebook: 'ماسنجر', instagram: 'انستجرام', whatsapp_cloud: 'واتساب رسمي', whatsapp_browser: 'واتساب متصفح' };
      tr.appendChild(el('td', 'muted', chLabel[u.channel] || 'ماسنجر'));
      tr.appendChild(el('td', 'muted', u.pageRef || '—'));
      tr.appendChild(el('td', null, u.owner ? 'غير محدود ∞ (مالك)' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'))));
      const waCell = el('td');
      const waBtn = el('button', 'btn tiny-btn', (u.wa_daily_limit || 100) + ' / يوم');
      waBtn.title = 'اضغط لتعديل حد واتساب اليومي';
      waBtn.addEventListener('click', async () => {
        const v = prompt('حد رسايل واتساب اليومي لـ ' + u.username, String(u.wa_daily_limit || 100));
        if (v === null) return;
        try {
          await api('/admin/users', { method: 'PATCH', body: { id: u.id, waDailyLimit: Number(v) } });
          toast('اتحفظ الحد', 'ok');
          await loadAdmin();
        } catch (e) { toast(e.message, 'err'); }
      });
      waCell.appendChild(waBtn);
      tr.appendChild(waCell);
      tr.appendChild(el('td', 'muted', dateStr(u.unlimited ? u.unlimitedExpiry : u.balanceExpiry)));
      tr.appendChild(el('td', 'muted', u.lastPurchase ? timeStr(u.lastPurchase) : '—'));
      tr.appendChild(el('td', null, dateStr(u.expiry)));
      const st = el('td');
      st.appendChild(el('span', 'badge ' + (u.active ? 'on' : 'off'), u.active ? 'شغال' : 'موقوف'));
      if (u.blockedReason === 'reuse' || u.status === 'blocked') {
        const b = el('span', 'badge off', 'محظور: إعادة استخدام');
        b.style.marginInlineStart = '6px';
        st.appendChild(b);
      }
      tr.appendChild(st);
      const actions = el('td');
      const box = el('div', 'row-actions');
      const edit = el('button', 'btn small ghost', 'تعديل');
      edit.addEventListener('click', () => openUserModal(u));
      const toggle = el('button', 'btn small ghost', u.active ? 'إيقاف' : 'تشغيل');
      toggle.addEventListener('click', async () => {
        try { await api('/admin/users', { method: 'PATCH', body: { id: u.id, active: !u.active } }); await loadAdmin(); } catch (e) { toast(e.message, 'err'); }
      });
      if (u.blockedReason === 'reuse' || u.status === 'blocked') {
        const un = el('button', 'btn small primary', 'فك الحظر');
        un.addEventListener('click', async () => {
          try { await api('/admin/unblock', { method: 'POST', body: { username: u.username, releasePage: true } }); await loadAdmin(); toast('اتفك الحظر', 'ok'); } catch (e) { toast(e.message, 'err'); }
        });
        box.append(un);
      }
      const rl = el('button', 'btn small ghost', 'لينك الباسورد');
      rl.addEventListener('click', async () => {
        try {
          const res = await api('/admin/reset-link', { method: 'POST', body: { id: u.id } });
          $('reset-link-value').value = location.origin + res.link;
          $('reset-link-expiry').textContent = 'ينتهي: ' + new Date(res.expires).toLocaleString('ar-EG-u-nu-latn');
          $('modal-resetlink').classList.remove('hidden');
        } catch (e) { toast(e.message, 'err'); }
      });
      box.append(rl);
      const del = el('button', 'btn small danger-ghost', 'حذف');
      del.addEventListener('click', () => openDeleteUser(u));
      box.append(edit, toggle, del);
      actions.appendChild(box);
      tr.appendChild(actions);
      body.appendChild(tr);
    });
  }

  let pendingDelUser = null;
  function openDeleteUser(u) {
    pendingDelUser = u;
    const sub = $('deluser-sub');
    if (sub) sub.textContent = 'هيتحذف حساب «' + u.username + '» وكل بياناته (الرسايل والسجل والإيصالات) — مفيش رجوع بعد التأكيد.';
    const ta = $('deluser-reason');
    if (ta) { ta.value = ''; }
    const er = $('deluser-err');
    if (er) er.classList.add('hidden');
    $('modal-deluser').classList.remove('hidden');
    setTimeout(() => { if (ta) ta.focus(); }, 60);
  }

  function openUserModal(user) {
    $('user-modal-title').textContent = user ? 'تعديل مستخدم' : 'مستخدم جديد';
    $('user-id').value = user ? user.id : '';
    $('user-username').value = user ? user.username : '';
    $('user-username').disabled = !!user;
    $('user-password').value = '';
    $('user-password').placeholder = user ? 'اتركها فاضية لو مش عايز تغيّرها' : '٦ حروف على الأقل';
    $('user-fullname').value = user ? user.fullName || '' : '';
    $('user-phone').value = user ? user.phone || '' : '';
    $('user-channel').value = user ? user.channel || 'facebook' : 'facebook';
    $('user-page').value = user ? user.pageName || '' : '';
    $('user-remaining').value = user ? user.remaining : 1000;
    $('user-expiry').value = user && user.expiry ? user.expiry : '';
    $('user-role').value = user ? user.role : 'user';
    $('user-error').classList.add('hidden');
    $('modal-user').classList.remove('hidden');
  }

  async function saveUser() {
    const id = $('user-id').value;
    const body = {
      username: $('user-username').value.trim(),
      password: $('user-password').value,
      pageName: $('user-page').value.trim(),
      fullName: $('user-fullname').value.trim(),
      phone: normalizeDigits($('user-phone').value),
      channel: $('user-channel').value,
      remaining: num($('user-remaining').value),
      expiry: $('user-expiry').value,
      role: $('user-role').value,
    };
    try {
      if (id) {
        if (!body.password) delete body.password;
        await api('/admin/users', { method: 'PATCH', body: { id, ...body } });
      } else await api('/admin/users', { method: 'POST', body });
      $('modal-user').classList.add('hidden');
      await loadAdmin();
      toast('تم الحفظ', 'ok');
    } catch (e) {
      $('user-error').textContent = e.message;
      $('user-error').classList.remove('hidden');
    }
  }

  /* ---------------- wiring ---------------- */

  function bind() {
    $('login-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = $('login-submit');
      btn.disabled = true;
      $('login-error').classList.add('hidden');
      try {
        const remember = $('login-remember') ? $('login-remember').checked : true;
        const username = $('login-user').value.trim();
        const res = await api('/login', { method: 'POST', body: { username, password: $('login-pass').value, remember } });
        state.user = res.user;
        try { localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0'); } catch { /* ignore */ }
        saveProfile({ username, name: res.user.fullName || '', phone: res.user.phone || '' });
        await enterApp();
        showWelcome(res.user);
      } catch (e) {
        $('login-error').textContent = e.message;
        $('login-error').classList.remove('hidden');
      } finally { btn.disabled = false; }
    });

    const wm = $('modal-welcome');
    if (wm) wm.addEventListener('click', (e) => { if (e.target === wm) hideWelcome(); });

    $('go-signup').addEventListener('click', (e) => {
      e.preventDefault();
      applyLoginAutofill();
      $('login-form').classList.add('hidden');
      $('signup-form').classList.remove('hidden');
      $('login-switch').classList.add('hidden');
    });
    if ($('login-forget')) $('login-forget').addEventListener('click', (e) => {
      e.preventDefault();
      clearProfile();
      ['login-user', 'login-pass', 'signup-name', 'signup-phone'].forEach((id) => { if ($(id)) $(id).value = ''; });
      if ($('login-hello')) $('login-hello').classList.add('hidden');
      if ($('login-remember')) $('login-remember').checked = true;
      toast('اتمسحت بيانات الدخول المحفوظة من الجهاز ده', 'ok');
    });
    if ($('login-remember')) $('login-remember').addEventListener('change', () => {
      try { localStorage.setItem(REMEMBER_KEY, $('login-remember').checked ? '1' : '0'); } catch { /* ignore */ }
    });
    $('go-login').addEventListener('click', (e) => {
      e.preventDefault();
      $('signup-form').classList.add('hidden');
      $('login-form').classList.remove('hidden');
      $('login-switch').classList.remove('hidden');
    });
    $('signup-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = $('signup-submit');
      btn.disabled = true;
      $('signup-error').classList.add('hidden');
      try {
        const res = await api('/signup', {
          method: 'POST',
          body: {
            fullName: $('signup-name').value.trim(),
            phone: normalizeDigits($('signup-phone').value),
            password: $('signup-pass').value,
            refCode: ($('signup-ref') ? ($('signup-ref').value || '').trim() : ''),
            acceptTerms: $('signup-terms').checked,
            termsVersion: state.termsVersion || '',
            deviceId: (window.amirppDesktop && window.amirppDesktop.deviceId) || '',
          },
        });
        state.user = res.user;
        saveProfile({ username: res.user.username || '', name: res.user.fullName || '', phone: res.user.phone || '' });
        await enterApp();
        showWelcome(res.user);
        toast('أهلا بيك — اتحطلك ' + res.free + ' رسالة مجانية', 'ok');
      } catch (e) {
        $('signup-error').textContent = e.message;
        $('signup-error').classList.remove('hidden');
      } finally { btn.disabled = false; }
    });

    const discSave = $('disc-save');
    if (discSave) discSave.addEventListener('click', async () => {
      try {
        const res = await api('/admin/discount', { method: 'PUT', body: {
          enabled: $('disc-enabled').value === '1',
          endsAt: $('disc-ends').value || '',
          maxUsers: parseInt($('disc-max').value, 10) || 0,
        } });
        toast(res.active ? 'العرض شغال' : 'العرض مقفول', 'ok');
        await loadDiscount();
      } catch (e) { toast(e.message, 'err'); }
    });
    const balChip = $('chip-remaining');
    if (balChip) { balChip.style.cursor = 'pointer'; balChip.addEventListener('click', showBalance); }
    const balBack = $('balance-back');
    if (balBack) balBack.addEventListener('click', () => { $('view-balance').classList.add('hidden'); showApp(); });
    const balBuy = $('balance-buy');
    if (balBuy) balBuy.addEventListener('click', () => { openPlansModal(); });
    const offBtn = $('offline-retry');
    if (offBtn) offBtn.addEventListener('click', async () => {
      const st = $('offline-status');
      if (st) st.textContent = 'بيحاول يتصل…';
      const ok = await pingServer();
      if (ok) { hideOffline(); if (state.user) { try { await enterApp(); } catch { /* ignore */ } } }
      else if (st) st.textContent = 'لسه مفيش اتصال — جرب تاني';
    });
    window.addEventListener('online', async () => { if (await pingServer()) hideOffline(); });
    window.addEventListener('offline', showOffline);

    const colBtn = $('btn-collect');
    if (colBtn) colBtn.addEventListener('click', async () => {
      if (!window.amirppDesktop || !window.amirppDesktop.collectNow) { toast('السحب التلقائي بيشتغل من تطبيق الويندوز', 'err'); return; }
      toast('بيسحب من المحادثات…', 'ok');
      try { const r = await window.amirppDesktop.collectNow(); toast('اتضاف ' + ((r && r.added) || 0) + ' عميل', 'ok'); await loadNotes(); } catch (e) { toast('مش قادر يسحب دلوقتي', 'err'); }
    });
    const relSave = $('rel-save');
    if (relSave) relSave.addEventListener('click', async () => {
      const version = ($('rel-version').value || '').trim();
      if (!/^\d+\.\d+\.\d+$/.test(version)) { toast('اكتب رقم إصدار زي 1.0.3', 'err'); return; }
      relSave.disabled = true;
      try {
        await api('/admin/app-release', { method: 'POST', body: { version, force: $('rel-force').checked, notes: $('rel-notes').value } });
        $('rel-status').textContent = 'اتحفظ — النسخة ' + version + ($('rel-force').checked ? ' (إجباري)' : '');
        toast('اتحفظ الإصدار', 'ok');
      } catch (e) { toast(e.message, 'err'); }
      relSave.disabled = false;
    });
    const anSave = $('announce-save');
    const anPayload = (text) => ({
      text,
      link: ($('announce-link-input') ? $('announce-link-input').value : '').trim(),
      expiresAt: $('announce-expiry') && $('announce-expiry').value ? $('announce-expiry').value + 'T23:59:59.000Z' : null,
      icon: ($('announce-icon') && $('announce-icon').value) || '📣',
      color: ($('announce-color') && $('announce-color').value) || '#1d4ed8',
      iconColor: ($('announce-icon-color') && $('announce-icon-color').value) || '#fbbf24',
      active: !!($('announce-active') && $('announce-active').checked),
    });
    if (anSave) anSave.addEventListener('click', async () => {
      const text = ($('announce-input').value || '').trim();
      const st = $('announce-status');
      anSave.disabled = true;
      if (st) { st.textContent = 'بيتحفظ…'; st.classList.remove('ok', 'err'); }
      try {
        await api('/admin/announce', { method: 'POST', body: anPayload(text) });
        if (st) { st.textContent = 'تم الحفظ ✓'; st.classList.add('ok'); }
        if ($('announce-state')) $('announce-state').textContent = text ? 'شغال' : 'مقفول';
        toast(text ? 'الإعلان ظهر لكل المستخدمين' : 'الإعلان اتمسح', 'ok');
        localStorage.removeItem('mc_ann_seen');
        loadAnnounce();
      } catch (e) {
        if (st) { st.textContent = 'لم يتم الحفظ: ' + (e.message || 'خطأ'); st.classList.add('err'); }
      } finally { anSave.disabled = false; }
    });
    const anDel = $('announce-delete');
    if (anDel) anDel.addEventListener('click', async () => {
      if (!confirm('تحذف الإعلان من عند كل المستخدمين؟')) return;
      const st = $('announce-status');
      try {
        await api('/admin/announce', { method: 'POST', body: anPayload('') });
        if ($('announce-input')) $('announce-input').value = '';
        if (st) { st.textContent = 'الإعلان اتمسح'; st.classList.add('ok'); }
        if ($('announce-state')) $('announce-state').textContent = 'مقفول';
        localStorage.removeItem('mc_ann_seen');
        loadAnnounce();
      } catch (e) { if (st) { st.textContent = 'لم يتم الحذف: ' + (e.message || 'خطأ'); st.classList.add('err'); } }
    });
    const payersUse = $('payers-use');
    if (payersUse) payersUse.addEventListener('click', usePayersInCampaign);
    initPricesEditor();
    loadAbuse();
    const backupNow = $('backup-now');
    if (backupNow) backupNow.addEventListener('click', () => {
      $('backup-status').textContent = 'بينزّل…';
      window.location.href = '/api/admin/backup';
    });
    const myWaSave = $('my-wa-save');
    if (myWaSave) myWaSave.addEventListener('click', async () => {
      const dailyLimit = Number($('my-wa-limit').value) || 100;
      const intervalSec = Number($('my-wa-interval').value) || 60;
      try {
        let r = await api('/wa-settings', { method: 'POST', body: { dailyLimit, intervalSec } });
        if (r && r.needsAck) {
          if (!confirm(r.message)) { toast('اتلغى — الإعدادات زي ما هي', 'ok'); return; }
          r = await api('/wa-settings', { method: 'POST', body: { dailyLimit, intervalSec, ack: true } });
        }
        state.user.waDailyLimit = r.dailyLimit;
        state.user.waIntervalSec = r.intervalSec;
        $('my-wa-status').textContent = 'اتحفظ: ' + r.dailyLimit + '/يوم · ' + r.intervalSec + 'ث' + (r.risky ? ' ⚠️ أقل من الآمن' : '');
        renderWaWarning();
        toast('اتحفظت إعدادات واتساب', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });
    const safeBtn = $('btn-safe-mode');
    if (safeBtn) safeBtn.addEventListener('click', toggleSafeMode);
    const waSafeSave = $('wa-safe-save');
    if (waSafeSave) waSafeSave.addEventListener('click', async () => {
      waSafeSave.disabled = true;
      try {
        const r = await api('/admin/wa-safe', { method: 'POST', body: { dailyLimit: Number($('wa-safe-daily').value), intervalSec: Number($('wa-safe-interval').value) } });
        $('wa-safe-status').textContent = 'اتحفظ: ' + r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
        $('wa-safe-pill').textContent = r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
        toast('اتحفظت حدود واتساب', 'ok');
      } catch (e) { toast(e.message, 'err'); }
      waSafeSave.disabled = false;
    });
    const updCheck = $('btn-check-update');
    if (updCheck) updCheck.addEventListener('click', async () => {
      const txt = $('upd-check-txt');
      const original = txt ? txt.textContent : '';
      if (window.__updRunning) {
        const mm = $('modal-update');
        if (mm) mm.classList.remove('hidden');
        toast('التحديث شغال بالفعل — بنكمّل من مكانه', 'ok');
        updCheck.classList.remove('busy');
        return;
      }
      updCheck.classList.add('busy');
      if (txt) txt.textContent = 'بيفحص…';
      let local = '';
      try { if (window.amirppDesktop && window.amirppDesktop.appVersion) local = (await window.amirppDesktop.appVersion()).version || ''; } catch (e) { /* ignore */ }
      try {
        const r = await fetch('/api/version?t=' + Date.now(), { cache: 'no-store' });
        const j = await r.json();
        const newer = (function (a, b) {
          const pa = String(a || '0').split('.').map(Number);
          const pb = String(b || '0').split('.').map(Number);
          for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; }
          return false;
        })(j && j.version, local);
        if (newer) {
          updCheck.classList.add('new');
          if (txt) txt.textContent = 'فيه نسخة جديدة ' + j.version + ' — حدّث';
          toast('فيه نسخة جديدة ' + j.version + ' (اللي عندك ' + (local || '—') + ')', 'ok');
          showUpdateModal({ version: j.version, notes: j.notes, force: !!j.mandatory });
          const m = $('modal-update');
          if (m) m.dataset.version = j.version;
          // يبدأ التحديث فورًا من غير خطوة زيادة
          const goBtn = $('upd-now');
          if (goBtn && window.amirppDesktop && window.amirppDesktop.applyUpdate) setTimeout(() => { try { goBtn.click(); } catch (e) { /* ignore */ } }, 300);
        } else {
          updCheck.classList.add('ok');
          if (txt) txt.textContent = 'انت على أحدث نسخة' + (local ? ' ' + local : '');
          toast('انت على أحدث نسخة' + (local ? ' (' + local + ')' : ''), 'ok');
        }
        setTimeout(() => { updCheck.classList.remove('ok', 'new'); if (txt) txt.textContent = original; }, 6000);
      } catch (e) {
        toast('مش قادر أوصل للسيرفر دلوقتي', 'err');
        if (txt) txt.textContent = original;
      }
      updCheck.classList.remove('busy');
    });
    const refreshBtn = $('btn-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshAll);
    const doUpd = $('upd-now');
    if (doUpd) doUpd.addEventListener('click', async () => {
      if (!window.amirppDesktop || !window.amirppDesktop.applyUpdate) {
        toast('التحديث بيشتغل من نسخة الويندوز — نزّل النسخة الجديدة من صفحة التحميل', 'err');
        return;
      }
      // قفل في الواجهة: مفيش نداء تاني وهو شغال
      if (window.__updRunning) { setUpdateProgress(updLast.pct || 0, 'التحديث شغال بالفعل…'); return; }
      window.__updRunning = true;
      doUpd.disabled = true;
      doUpd.textContent = 'بينزّل…';
      $('upd-later').classList.add('hidden');
      setUpdateProgress(8, 'بيبدأ التحميل…');
      try {
        const r = await window.amirppDesktop.applyUpdate();
        window.__updRunning = false;
        if (r && (r.joined || r.mode === 'asar')) { if (r.joined) return; }
        if (!r || !r.ok) {
          setUpdateProgress(0, 'التحديث ماقدرش يكمل: ' + ((r && r.error) || 'خطأ غير معروف'));
          doUpd.disabled = false;
          doUpd.textContent = 'حدّث دلوقتي';
          $('upd-later').classList.remove('hidden');
        }
      } catch (e) {
        setUpdateProgress(0, 'مش قادر أحدّث: ' + e.message);
        doUpd.disabled = false;
        doUpd.textContent = 'حدّث دلوقتي';
        $('upd-later').classList.remove('hidden');
      }
    });
    // تفاصيل التحديث: الحجم + إنه في الخلفية + تحذير لو هيوقف الحملات
    (async function updDetails() {
      try {
        const r = await fetch('/api/latest', { cache: 'no-store' });
        const j = await r.json();
        const box = $('upd-info');
        if (!box) return;
        const asarMB = (j.asar && j.asar.size) ? Math.max(1, Math.round(j.asar.size / 1048576)) : 0;
        const mb = asarMB || j.sizeMB || Math.round((j.size || 0) / 1048576);
        updTotal = (j.asar && j.asar.size) ? Number(j.asar.size) : (Number(j.size || 0) || 0);
        box.innerHTML = 'حجم التحديث: <b>' + mb + ' ميجا</b>' + (asarMB ? ' (تحديث الكود بس — مش الملف الكامل)' : '') + '<br>' +
          (j.stopsCampaigns
            ? '<span style="color:#b91c1c;font-weight:800">تنبيه: التحديث ده هيوقف الحملات الشغالة — خلّصها الأول أو ابدأه بعد ما تخلص.</span>'
            : 'بينزل في هدوء في الخلفية، ومش بيوقف شغلك — كمّل عادي وهو بينزّل.') +
          (j.mandatory ? '<br><span style="color:#b91c1c;font-weight:800">التحديث إجباري: لازم تحدّث عشان البرنامج يكمّل.</span>' : '');
        const m = $('modal-update');
        if (m && j.mandatory) { m.dataset.forced = '1'; const lt = $('upd-later'); if (lt) lt.style.display = 'none'; }
      } catch (e) { /* ignore */ }
    })();

    const updLater = $('upd-later');
    if (updLater) updLater.addEventListener('click', () => {
      const m = $('modal-update');
      if (m && m.dataset.forced === '1') { toast('التحديث إجباري — لازم تحدّث الأول', 'err'); return; }
      try { if (m && m.dataset.version) localStorage.setItem('amirpp.skipver', m.dataset.version); } catch (e) { /* ignore */ }
      if (window.amirppDesktop && window.amirppDesktop.logEvent) { try { window.amirppDesktop.logEvent({ ch: 'update', kind: 'skip', note: 'تخطى النسخة ' + ((m && m.dataset.version) || '') }); } catch (e) { /* ignore */ } }
      if (m) m.classList.add('hidden');
    });
    if (window.amirppDesktop && window.amirppDesktop.onUpdateStatus) {
      window.amirppDesktop.onUpdateStatus((st) => {
        if (!st) return;
        if (st.phase === 'available') showUpdateModal(st);
        else if (st.phase === 'download') { setUpdateStep('download'); setUpdateProgress(typeof st.pct === 'number' ? st.pct : 0, 'بينزّل النسخة الجديدة…', { done: st.transferred, total: st.total, bps: st.bps, eta: st.eta }); }
        else if (st.phase === 'verify') { setUpdateStep('verify'); setUpdateProgress(100, 'بيتحقق من الملف…'); }
        else if (st.phase === 'extract') { setUpdateStep('install'); setUpdateProgress(60, 'بيفك الضغط…'); }
        else if (st.phase === 'apply') { setUpdateStep('install'); setUpdateProgress(85, 'بيستبدل الملفات…'); }
        else if (st.phase === 'restart') { setUpdateStep('restart'); setUpdateProgress(100, 'البرنامج هيفتح تاني لوحده…'); }
        else if (st.phase === 'error') { setUpdateProgress(0, 'التحديث ماقدرش يكمل: ' + (st.error || '')); }
      });
    }
    if (window.amirppDesktop && window.amirppDesktop.onChannelConnected) {
      window.amirppDesktop.onChannelConnected(async (ev) => {
        try {
          if (!ev || !ev.channel) return;
          const nm = String(ev.name || ev.handle || '').trim();
          const nmEl = $('cn-name');
          if (nmEl && nm && !String(nmEl.value || '').trim()) nmEl.value = nm;
          await api('/accounts/connect', { method: 'POST', body: { channel: ev.channel, pageName: nm || 'حسابي', accountName: nm || 'حسابي', phone: String(ev.handle || '').replace(/[^0-9]/g, '') } });
          // واتساب: الربط لازم يشغّل الجسر على طول، وإلا الحملة هتفضل فاكرة إنه مش مربوط
          if (ev.channel === 'whatsapp' && window.amirppDesktop && typeof window.amirppDesktop.bridgeStart === 'function') {
            try {
              const tk = await api('/bridge/token', { method: 'POST', body: { senderId: '', phone: String(ev.handle || '').replace(/[^0-9]/g, '') } });
              const bo = await window.amirppDesktop.bridgeStart({ senderId: tk.senderId, token: tk.token });
              if (!bo || !bo.ok) console.warn('bridge start failed', bo);
            } catch (e) { /* ignore */ }
          }
          stopCnPoll();
          cnDone = true;
          const mm = $('modal-connect');
          if (mm) mm.classList.add('hidden');
          renderAccounts();
          toast('اتربط ' + ((CH_META[ev.channel] && CH_META[ev.channel].label) || '') + ' ✅ ' + nm, 'ok');
        } catch (e) { /* ignore */ }
      });
    }
    if (window.amirppDesktop && window.amirppDesktop.onGatewayClosed) {
      window.amirppDesktop.onGatewayClosed(() => {
        ['modal-connect', 'modal-page-pick'].forEach((id) => { const el = $(id); if (el) el.classList.add('hidden'); });
        try { renderAccounts(); } catch (e) { /* ignore */ }
        try {
          if (window.amirppDesktop && window.amirppDesktop.channelStatus) {
            window.amirppDesktop.channelStatus({ channel: 'facebook', senderId: 'main', reload: false })
              .then((st) => { if (st && st.status === 'connected') toast('الجلسة متصلة ✅', 'ok'); })
              .catch(() => {});
          }
        } catch (e) { /* ignore */ }
        toast('رجعت للبرنامج', 'ok');
      });
    }
    if (window.amirppDesktop && window.amirppDesktop.appVersion) {
      window.amirppDesktop.appVersion().then(async (v) => {
        const local = (v && v.version) || '';
        const elv = $('upd-local');
        if (elv && v) elv.textContent = local || '—';
        // فحص إضافي عند الفتح: لو السيرفر عليه نسخة أحدث من اللي عندك، نافذة التحديث تظهر
        try {
          const r = await fetch('/api/version?t=' + Date.now(), { cache: 'no-store' });
          const j = await r.json();
          const newer = (function (a, b) {
            const pa = String(a || '0').split('.').map(Number);
            const pb = String(b || '0').split('.').map(Number);
            for (let i = 0; i < 3; i++) {
              if ((pa[i] || 0) > (pb[i] || 0)) return true;
              if ((pa[i] || 0) < (pb[i] || 0)) return false;
            }
            return false;
          })(j && j.version, local);
          const skipped = (function () { try { return localStorage.getItem('amirpp.skipver') || ''; } catch (e) { return ''; } })();
          if (newer && j.version !== skipped) {
            showUpdateModal({ version: j.version, notes: j.notes, force: !!j.mandatory });
            const m = $('modal-update');
            if (m) m.dataset.version = j.version;
          }
        } catch (e) { /* ignore */ }
      }).catch(() => {});
    }
    if (new URLSearchParams(location.search).get('welcome') === 'preview') {
      setTimeout(() => { try { showWelcome(state.user); } catch { /* ignore */ } }, 700);
    }
    if (new URLSearchParams(location.search).get('update') === 'preview') {
      setTimeout(() => {
        fetch('/api/version?t=' + Date.now(), { cache: 'no-store' })
          .then((r) => r.json())
          .then((v) => showUpdateModal({ version: v.version, notes: v.notes, force: v.force }))
          .catch(() => showUpdateModal({ version: '1.0.2', notes: '', force: false }));
      }, 600);
    }
    initSidebar();
    loadAnnounce();
    setWaState();
    watchNewPayments();
    const waFast = $('wa-scan-fast');
    if (waFast) waFast.addEventListener('click', () => runWaScan({ deep: false }));
    const waDeep = $('wa-scan-deep');
    if (waDeep) waDeep.addEventListener('click', () => {
      const ok = confirm('السحب الكامل بيفتح كل محادثة عشان يقرأ عدد الرسايل ويطلّع الأرقام المخفية.\n\nتنبيه: فتح المحادثة بيعلمها «مقروءة» عندك، وممكن تظهر علامة قراءة للعميل لو مفعّلة عنده.\n\nالعملية بطيئة (حوالي ٢ ثانية لكل محادثة). نكمل؟');
      if (ok) runWaScan({ deep: true });
    });
    const waExp = $('wa-export');
    if (waExp) waExp.addEventListener('click', exportClientsCsv);
    const waUse = $('wa-use');
    if (waUse) waUse.addEventListener('click', useWaInCampaign);
    const waSrc = $('wa-src');
    if (waSrc) {
      const syncChips = () => {
        [...waSrc.querySelectorAll('.wa-chip')].forEach((c) => c.classList.toggle('on', !!c.querySelector('input:checked')));
        const gb = $('wa-groups-box');
        if (gb) gb.classList.toggle('hidden', currentWaMode() !== 'groups');
      };
      waSrc.addEventListener('change', syncChips);
      syncChips();
    }

    const diagOpen = $('diag-open');
    if (diagOpen) diagOpen.addEventListener('click', async () => {
      const box = $('diag-text');
      const sum = $('diag-summary');
      const pth = $('diag-path');
      if (box) box.textContent = 'بيقرأ…';
      $('modal-diag').classList.remove('hidden');
      const d = window.amirppDesktop;
      if (!d || typeof d.diagLog !== 'function') {
        if (box) box.textContent = 'شاشة التشخيص بتشتغل من نسخة الويندوز بس.';
        if (sum) sum.textContent = '';
        return;
      }
      try {
        const r = await d.diagLog();
        if (!r || !r.ok) {
          if (box) box.textContent = (r && r.error) || 'مش قادر أقرأ اللوج';
          return;
        }
        if (box) box.textContent = r.text || '(فاضي)';
        const st = r.status || {};
        const fb = st.facebook || {};
        const wa = st.whatsapp || {};
        if (sum) {
          sum.textContent = 'فيسبوك: ' + (fb.ok ? 'رجّع ' + fb.pagesFound + ' صفحة' : 'مفيش صفحات — ' + (fb.lastLine || '')) +
            ' · واتساب: ' + (wa.loggedIn ? 'الجلسة مقروءة' : 'الجلسة مش مقروءة') +
            (wa.note ? ' (' + wa.note + ')' : '');
        }
        if (pth) pth.textContent = 'ملف اللوج: ' + (r.logPath || '—') + ' · عدد السطور: ' + (r.lines || 0);
      } catch (e) {
        if (box) box.textContent = 'خطأ: ' + e.message;
      }
    });
    const diagCopy = $('diag-copy');
    if (diagCopy) diagCopy.addEventListener('click', async () => {
      const v = $('diag-text').textContent || '';
      try { await navigator.clipboard.writeText(v); toast('اتنسخ', 'ok'); } catch { toast('انسخه يدويًا', 'err'); }
    });
    const diagSave = $('diag-save');
    if (diagSave) diagSave.addEventListener('click', async () => {
      const d = window.amirppDesktop;
      if (!d || typeof d.diagSave !== 'function') { toast('بيشتغل من نسخة الويندوز بس', 'err'); return; }
      try {
        const r = await d.diagSave();
        if (r && r.ok) toast('اتحفظ: ' + r.path, 'ok');
        else if (r && !r.canceled) toast((r && r.error) || 'مش قادر أحفظ', 'err');
      } catch (e) { toast(e.message, 'err'); }
    });
    const diagClose = $('diag-close');
    if (diagClose) diagClose.addEventListener('click', () => $('modal-diag').classList.add('hidden'));

    const waGroupsLoad = $('wa-groups-load');
    if (waGroupsLoad) waGroupsLoad.addEventListener('click', loadWaGroups);
    // سحب وإفلات الصور والفيديو
    const dz = $('drop-overlay');
    let dragDepth = 0;
    const showDz = () => dz && dz.classList.remove('hidden');
    const hideDz = () => dz && dz.classList.add('hidden');
    window.addEventListener('dragenter', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { dragDepth++; showDz(); } });
    window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); showDz(); } });
    window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) hideDz(); });
    window.addEventListener('drop', async (e) => {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      dragDepth = 0;
      hideDz();
      const files = [...e.dataTransfer.files];
      const img = files.find((f) => f.type.startsWith('image/'));
      const vid = files.find((f) => f.type.startsWith('video/'));
      try {
        if (img && $('image-file')) {
          const dt = new DataTransfer(); dt.items.add(img);
          $('image-file').files = dt.files;
          $('image-file').dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (vid && $('video-file')) {
          const dt = new DataTransfer(); dt.items.add(vid);
          $('video-file').files = dt.files;
          $('video-file').dispatchEvent(new Event('change', { bubbles: true }));
        }
        toast('اترفع: ' + files.map((f) => f.name).slice(0, 3).join(' · '), 'ok');
      } catch (err) { toast('مش قادر أقرا الملف', 'err'); }
    });

    const pushBtn = $('btn-push');
    if (pushBtn) pushBtn.addEventListener('click', async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        toast('الإشعارات مش مدعومة على المتصفح ده. على الآيفون لازم تثبت البرنامج على الشاشة الرئيسية الأول', 'err');
        return;
      }
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { toast('الإشعارات مرفوضة — فعّلها من إعدادات المتصفح', 'err'); return; }
        const reg = await navigator.serviceWorker.ready;
        const keyRes = await api('/push/key');
        if (!keyRes.key) { toast('الإشعارات مش متظبطة على السيرفر', 'err'); return; }
        const raw = atob(keyRes.key.replace(/-/g, '+').replace(/_/g, '/'));
        const arr = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr });
        await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
        toast('الإشعارات اتشغلت', 'ok');
      } catch (e) { toast('مش قادر أشغل الإشعارات: ' + e.message, 'err'); }
    });
    const invCopyCode = $('invite-copy-code');
    if (invCopyCode) invCopyCode.addEventListener('click', () => {
      const c = ($('invite-code') && ($('invite-code').textContent || $('invite-code').value)) || '';
      if (!c) return;
      try { navigator.clipboard.writeText(c.trim()); toast('اتنسخ الكود ✅', 'ok'); } catch (e) { toast('مش قادر أنسخ — انسخه بإيدك', 'err'); }
    });
    const invCopy = $('invite-copy');
    if (invCopy) invCopy.addEventListener('click', async () => {
      const v = $('invite-link').value;
      try { await navigator.clipboard.writeText(v); toast('اتنسخ', 'ok'); } catch { toast('انسخه يدويًا', 'err'); }
    });
    const nExp = $('btn-notes-export');
    if (nExp) nExp.addEventListener('click', exportNotes);
    const nBtn = $('btn-notes');
    if (nBtn) nBtn.addEventListener('click', () => { $('notes-list').classList.toggle('hidden'); });
    const nAdd = $('btn-notes-add');
    if (nAdd) nAdd.addEventListener('click', async () => {
      const name = prompt('اسم العميل');
      if (name === null) return;
      const handle = prompt('رقم التواصل');
      if (!handle) return;
      const ch = prompt('القناة: facebook / whatsapp / instagram', 'facebook') || 'facebook';
      try { await api('/notes', { method: 'POST', body: { name, handle, channel: ch } }); await loadNotes(); toast('اتضافت', 'ok'); } catch (e) { toast(e.message, 'err'); }
    });
    bindProfile();
    bindPanes();
    showPane('gate');
    initWizard();
    wizGo(1);
    $('forgot-link').addEventListener('click', (e) => { e.preventDefault(); $('modal-forgot').classList.remove('hidden'); });
    $('forgot-close').addEventListener('click', () => $('modal-forgot').classList.add('hidden'));

    /* ----- استرجاع الحساب بكود ----- */
    const recSave = $('rec-save');
    if (recSave) recSave.addEventListener('click', async () => {
      const err = $('rec-error'), ok = $('rec-ok');
      err.classList.add('hidden'); ok.classList.add('hidden');
      const username = ($('rec-user').value || '').trim();
      const code = ($('rec-code').value || '').trim();
      const p1 = $('rec-pass').value || '';
      const p2 = $('rec-pass2').value || '';
      if (!username || !code) { err.textContent = 'اكتب اسم المستخدم وكود الاسترجاع'; err.classList.remove('hidden'); return; }
      if (p1.length < 6) { err.textContent = 'كلمة السر الجديدة لازم ٦ حروف على الأقل'; err.classList.remove('hidden'); return; }
      if (p1 !== p2) { err.textContent = 'كلمتين السر مش متطابقين'; err.classList.remove('hidden'); return; }
      recSave.disabled = true;
      try {
        const res = await api('/recovery/use', { method: 'POST', body: { username, code, password: p1 } });
        ok.textContent = 'تم ✅ كلمة السر اتغيرت — سجّل دخول بالباسورد الجديدة.';
        ok.classList.remove('hidden');
        if ($('login-user')) $('login-user').value = res.username || username;
        if ($('login-pass')) $('login-pass').value = '';
        $('rec-pass').value = ''; $('rec-pass2').value = ''; $('rec-code').value = '';
        setTimeout(() => {
          $('modal-forgot').classList.add('hidden');
          $('login-form').classList.remove('hidden');
          $('signup-form').classList.add('hidden');
          if ($('login-switch')) $('login-switch').classList.remove('hidden');
          if ($('login-pass')) $('login-pass').focus();
        }, 1600);
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { recSave.disabled = false; }
    });

    /* ----- تحديد كود الاسترجاع من داخل الحساب ----- */
    const recBtn = $('btn-recovery');
    if (recBtn) recBtn.addEventListener('click', async () => {
      $('rc-error').classList.add('hidden');
      $('rc-code').value = '';
      $('modal-recovery').classList.remove('hidden');
      const st = $('rc-status');
      st.textContent = 'جاري التحقق…';
      try {
        const r = await api('/recovery/status');
        st.textContent = r.has ? ('عندك كود استرجاع متسجل' + (r.setAt ? ' من ' + timeStr(r.setAt) : '') + ' — تقدر تغيّره.') : 'مفيش كود استرجاع متسجل لحد الآن.';
      } catch { st.textContent = 'مش قادر أجيب الحالة دلوقتي.'; }
    });
    const rcCancel = $('rc-cancel');
    if (rcCancel) rcCancel.addEventListener('click', () => $('modal-recovery').classList.add('hidden'));
    const rcSave = $('rc-save');
    if (rcSave) rcSave.addEventListener('click', async () => {
      const err = $('rc-error');
      err.classList.add('hidden');
      const code = ($('rc-code').value || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6,12}$/.test(code)) { err.textContent = 'الكود لازم من ٦ لـ١٢ حرف/رقم إنجليزي'; err.classList.remove('hidden'); return; }
      rcSave.disabled = true;
      try {
        await api('/recovery/set', { method: 'POST', body: { code } });
        $('modal-recovery').classList.add('hidden');
        toast('تم حفظ كود الاسترجاع ✅', 'ok');
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { rcSave.disabled = false; }
    });

    $('deluser-cancel').addEventListener('click', () => { $('modal-deluser').classList.add('hidden'); pendingDelUser = null; });
    $('deluser-confirm').addEventListener('click', async () => {
      const err = $('deluser-err');
      err.classList.add('hidden');
      const reason = ($('deluser-reason').value || '').trim();
      if (reason.length < 3) { err.textContent = 'اكتب سبب الحذف الأول (٣ حروف على الأقل)'; err.classList.remove('hidden'); return; }
      if (!pendingDelUser) return;
      const btn = $('deluser-confirm');
      btn.disabled = true;
      try {
        await api('/admin/users', { method: 'DELETE', body: { id: pendingDelUser.id, reason } });
        $('modal-deluser').classList.add('hidden');
        pendingDelUser = null;
        await loadAdmin();
        toast('اتحذف — والسبب اتسجل', 'ok');
      } catch (e2) {
        err.textContent = e2.message || 'مش عارف أحذف';
        err.classList.remove('hidden');
      } finally { btn.disabled = false; }
    });
    $('reset-link-close').addEventListener('click', () => $('modal-resetlink').classList.add('hidden'));
    $('reset-link-copy').addEventListener('click', async () => {
      const v = $('reset-link-value');
      v.select();
      try { await navigator.clipboard.writeText(v.value); toast('اتنسخ', 'ok'); } catch { toast('انسخه يدويًا', 'err'); }
    });
    $('reset-save').addEventListener('click', async () => {
      const err = $('reset-error');
      err.classList.add('hidden');
      if ($('reset-pass').value.length < 6) { err.textContent = 'كلمة السر لازم ٦ حروف على الأقل'; err.classList.remove('hidden'); return; }
      if ($('reset-pass').value !== $('reset-pass2').value) { err.textContent = 'كلمتين السر مش متطابقين'; err.classList.remove('hidden'); return; }
      try {
        await api('/reset/' + state.resetToken, { method: 'POST', body: { password: $('reset-pass').value } });
        toast('كلمة السر اتغيرت — سجّل دخول', 'ok');
        history.replaceState({}, '', '/');
        showLogin();
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      }
    });

    $('terms-link').addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        const t = await api('/terms');
        state.termsVersion = t.version;
        const box = $('modal-terms');
        let body = box.querySelector('.terms-body');
        if (!body) { body = el('div', 'terms-body tiny'); box.querySelector('.modal').appendChild(body); }
        body.textContent = t.text;
      } catch { /* ignore */ }
      $('modal-terms').classList.remove('hidden');
    });
    const cl = $('copyright-link');
    if (cl) cl.addEventListener('click', (e) => { e.preventDefault(); $('modal-terms').classList.remove('hidden'); });
    $('terms-close').addEventListener('click', () => $('modal-terms').classList.add('hidden'));
    $('btn-logout').addEventListener('click', askLogout);
    $('btn-logout-2').addEventListener('click', askLogout);
    if ($('logout-cancel')) $('logout-cancel').addEventListener('click', () => $('modal-logout').classList.add('hidden'));
    if ($('logout-confirm')) $('logout-confirm').addEventListener('click', async () => {
      $('modal-logout').classList.add('hidden');
      await logout();
    });
    $('btn-admin').addEventListener('click', async () => { showAdmin(); await loadAdmin(); await loadDiscount(); });
    $('btn-back-app').addEventListener('click', () => showApp());
    const shopBack = $('btn-shop-back'); if (shopBack) shopBack.addEventListener('click', () => showApp());
    const plansBack = $('btn-plans-back'); if (plansBack) plansBack.addEventListener('click', () => showApp());

    $('scenario-name').addEventListener('input', (e) => { currentScenario().name = e.target.value; renderScenarioSelect(); scheduleSave(); });
    $('scenario-select').addEventListener('change', (e) => { state.data.currentId = e.target.value; renderForm(); scheduleSave(); });
    $('btn-add-scenario').addEventListener('click', () => {
      const s = blankScenario('حملة ' + (state.data.scenarios.length + 1));
      state.data.scenarios.push(s);
      state.data.currentId = s.id;
      renderForm();
      scheduleSave();
    });
    $('btn-save-scenario').addEventListener('click', async () => { await saveNow(); toast('اتحفظ', 'ok'); });
    $('btn-delete-scenario').addEventListener('click', () => {
      if (state.data.scenarios.length <= 1) return toast('لازم يفضل حملة واحد على الأقل', 'err');
      const s = currentScenario();
      if (!confirm('حذف الحملة «' + s.name + '»؟')) return;
      state.data.scenarios = state.data.scenarios.filter((x) => x.id !== s.id);
      state.data.currentId = state.data.scenarios[0].id;
      renderForm();
      scheduleSave();
    });

    $('msg-text').addEventListener('input', (e) => { currentScenario().text = e.target.value; updatePoolCount(); renderPreview(); scheduleSave(); });
    EMOJIS.forEach((emo) => {
      const b = el('button', null, emo);
      b.type = 'button';
      b.addEventListener('click', () => {
        const ta = $('msg-text');
        const pos = ta.selectionStart || ta.value.length;
        ta.value = ta.value.slice(0, pos) + emo + ta.value.slice(pos);
        currentScenario().text = ta.value;
        ta.focus();
        ta.selectionStart = ta.selectionEnd = pos + emo.length;
        updatePoolCount();
        renderPreview();
        scheduleSave();
      });
      $('emoji-bar').appendChild(b);
    });
    $('btn-clear-emoji').addEventListener('click', () => {
      const ta = $('msg-text');
      ta.value = ta.value.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
      currentScenario().text = ta.value;
      updatePoolCount();
      renderPreview();
      scheduleSave();
    });
    $('btn-add-spin').addEventListener('click', () => {
      const s = currentScenario();
      s.spins = s.spins || [];
      s.spins.push('');
      renderSpins();
      scheduleSave();
    });

    ['interval-min', 'interval-max'].forEach((id) => {
      $(id).addEventListener('input', () => {
        state.data.settings.intervalMin = num($('interval-min').value) || state.data.settings.intervalMin;
        state.data.settings.intervalMax = num($('interval-max').value) || state.data.settings.intervalMax;
        scheduleSave();
      });
    });

    $('btn-apply-image-url').addEventListener('click', () => {
      const url = $('image-url').value.trim();
      if (!url) return;
      currentScenario().image = url;
      renderImage(); renderPreview(); scheduleSave();
    });
    $('btn-upload-image').addEventListener('click', () => $('image-file').click());
    $('image-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      currentScenario().image = await compressImage(f, 900, 0.8);
      renderImage(); renderPreview(); scheduleSave();
      e.target.value = '';
    });
    $('btn-add-custom-image').addEventListener('click', () => $('custom-image-file').click());
    $('custom-image-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const s = currentScenario();
      s.customImages = s.customImages || [];
      s.customImages.push(await compressImage(f, 700, 0.8));
      renderCustomImages(); renderPreview(); scheduleSave();
      e.target.value = '';
    });
    $('btn-upload-video').addEventListener('click', () => $('video-file').click());
    $('video-file').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) toast('الفيديو كبير (أقصى ٨ ميجا في المرحلة دي)', 'err');
      currentScenario().videoName = f.name;
      renderVideo(); scheduleSave(); e.target.value = '';
    });

    $('btn-demo').addEventListener('click', () => {
      state.data.contacts = DEMO_CONTACTS.map((n, i) => ({ id: 'c' + i, name: n, handle: '' }));
      renderContacts(); renderPreview(); scheduleSave();
    });
    $('btn-clear-contacts').addEventListener('click', () => { state.data.contacts = []; renderContacts(); scheduleSave(); });
    $('btn-import').addEventListener('click', () => { $('import-text').value = ''; $('modal-import').classList.remove('hidden'); });
    $('import-cancel').addEventListener('click', () => $('modal-import').classList.add('hidden'));
    $('import-save').addEventListener('click', () => {
      const lines = ($('import-text').value || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const parsed = lines.map((line, i) => {
        const [name, handle] = line.split(',').map((p) => (p || '').trim());
        return { id: 'c' + Date.now() + i, name: name || 'عميل ' + (i + 1), handle: normalizeDigits(handle || '') };
      });
      state.data.contacts = (state.data.contacts || []).concat(parsed);
      renderContacts(); scheduleSave();
      $('modal-import').classList.add('hidden');
      toast('اتضاف ' + parsed.length + ' عميل', 'ok');
    });

    $('btn-send').addEventListener('click', openWarning);
    $('warn-cancel').addEventListener('click', () => $('modal-warning').classList.add('hidden'));
    $('warn-continue').addEventListener('click', startCampaign);
    $('btn-stop').addEventListener('click', () => { const m = $('modal-stop'); if (m) m.classList.remove('hidden'); else stopCampaign(); });
    if ($('btn-pause')) $('btn-pause').addEventListener('click', pauseCampaign);
    if ($('btn-continue')) $('btn-continue').addEventListener('click', resumeCampaign);
    const rs = $('btn-resume');
    if (rs) rs.addEventListener('click', () => {
      if (!state.campaign || !state.campaign.id) return;
      const m = $('modal-start');
      if (!m) return;
      $('start-pass').value = '';
      $('start-error').classList.add('hidden');
      m.classList.remove('hidden');
      setTimeout(() => $('start-pass').focus(), 120);
    });
    const sc = $('start-cancel');
    if (sc) sc.addEventListener('click', () => $('modal-start').classList.add('hidden'));
    const sg = $('start-go');
    if (sg) sg.addEventListener('click', async () => {
      if (!state.campaign || !state.campaign.id) return;
      const pass = $('start-pass').value || '';
      const err = $('start-error');
      err.classList.add('hidden');
      if (!pass) { err.textContent = 'اكتب كلمة السر'; err.classList.remove('hidden'); return; }
      sg.disabled = true;
      try {
        await api('/campaigns/' + state.campaign.id + '/start', { method: 'POST', body: { password: pass } });
        if (window.amirppDesktop && window.amirppDesktop.campaignKick) {
          try { await window.amirppDesktop.campaignKick({ id: state.campaign.id }); } catch (e) { /* البرنامج مش مفتوح */ }
        }
        $('modal-start').classList.add('hidden');
        toast('الحملة اشتغلت ▶', 'ok');
        pollCampaign(state.campaign.id);
      } catch (e) {
        err.textContent = e.message || 'مش قادر أشغّل الحملة';
        err.classList.remove('hidden');
      } finally { sg.disabled = false; }
    });
    const stc = $('stop-cancel');
    if (stc) stc.addEventListener('click', () => $('modal-stop').classList.add('hidden'));
    const stg = $('stop-go');
    if (stg) stg.addEventListener('click', async () => {
      $('modal-stop').classList.add('hidden');
      await stopCampaign();
    });
    $('btn-test').addEventListener('click', () => {
      if (!String(currentScenario().text || '').trim()) return toast('اكتب نص الرسالة الأول', 'err');
      $('modal-test').classList.remove('hidden');
    });
    $('test-cancel').addEventListener('click', () => $('modal-test').classList.add('hidden'));
    $('test-send').addEventListener('click', () => {
      const target = ($('test-target').value || '').trim() || 'تجربة';
      const s = currentScenario();
      state.log.push({ ts: new Date().toISOString(), name: target, status: 'test', note: (s.text || '').slice(0, 60) });
      renderLog();
      $('modal-test').classList.add('hidden');
      $('test-target').value = '';
      toast('اتعمل إرسال تجريبي (محاكاة)', 'ok');
    });

    $('log-filter').addEventListener('input', renderLog);
    $('btn-export').addEventListener('click', () => {
      const rows = [['Amir++ Sender Campaigns — تصدير خاص بحساب: ' + (state.user ? state.user.username : '') + ' — ' + new Date().toISOString()], ['الوقت', 'العميل', 'الحالة', 'ملاحظة']].concat(
        state.log.map((r) => [timeStr(r.ts), r.name, statusLabel[r.status] || r.status, r.note || '']),
      );
      const csv = '\ufeff' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'amirpp-campaign-log.csv';
      a.click();
      URL.revokeObjectURL(url);
    });

    // shop
    $('sender-add').addEventListener('click', async () => {
      const phone = normalizeDigits(($('sender-phone').value || '').trim());
      if (!phone) return toast('اكتب رقم الواتساب', 'err');
      try {
        await api('/senders', { method: 'POST', body: { phone, label: ($('sender-label').value || '').trim() } });
        $('sender-phone').value = '';
        $('sender-label').value = '';
        await loadSenders();
        toast('الرقم اتضاف', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });

    $('page-connect').addEventListener('click', async () => {
      const ref = ($('page-ref').value || '').trim();
      if (!ref) return toast('اكتب آي دي الصفحة الأول', 'err');
      try {
        const res = await api('/page/connect', { method: 'POST', body: { pageRef: ref } });
        state.user = res.user;
        renderHeader();
        renderPage();
        toast('الصفحة اتربطت', 'ok');
      } catch (e) {
        toast(e.message, 'err');
        try { const me = await api('/me'); state.user = me.user; renderPage(); } catch { /* ignore */ }
      }
    });

    $('guard-optin').addEventListener('change', async (e) => {
      try { await api('/protection/optin', { method: 'POST', body: { optinOnly: e.target.checked } }); toast('اتحفظ', 'ok'); } catch (err) { toast(err.message, 'err'); }
    });
    $('guard-block-add').addEventListener('click', async () => {
      const v = ($('guard-block-input').value || '').trim();
      if (!v) return;
      try {
        await api('/protection/block', { method: 'POST', body: { contact: v } });
        $('guard-block-input').value = '';
        await loadProtection();
        toast('اتضاف لقائمة المنع', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });

    const rpBtn = $('btn-receipt-pick');
    if (rpBtn) rpBtn.addEventListener('click', () => { const rf = $('receipt-file'); if (rf) rf.click(); });
    const rpFile = $('receipt-file');
    if (rpFile) rpFile.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      state.receiptImage = await compressImage(f, 1400, 0.72);
      $('receipt-name').textContent = f.name;
      const box = $('receipt-preview');
      box.innerHTML = '';
      const img = el('img');
      img.src = state.receiptImage;
      box.appendChild(img);
      box.appendChild(el('div', 'meta', 'جاهزة للإرسال'));
      box.classList.remove('hidden');
      e.target.value = '';
    });
    const rpSend = $('btn-receipt-send');
    if (rpSend) rpSend.addEventListener('click', submitPurchase);

    // مودال تأكيد الدفع
    const setPayMethod = (m) => {
      state.payMethod = m === 'vodafone' ? 'vodafone' : 'instapay';
      ['instapay', 'vodafone'].forEach((k) => {
        const b = $('pay-m-' + k);
        if (b) b.classList.toggle('picked', state.payMethod === k);
      });
      const shop = state.shop || {};
      const box = $('pay-details');
      const link = $('pay-open-link');
      if (!box) return;
      if (state.payMethod === 'instapay') {
        const parts = [];
        if (shop.instapay) parts.push('الرقم: <b dir="ltr">' + esc(shop.instapay) + '</b>');
        if (shop.instapayHandle) parts.push('العنوان: <b dir="ltr">' + esc(shop.instapayHandle) + '</b>');
        box.innerHTML = parts.length
          ? ('حوّل على: ' + parts.join(' · ') + '<br><span class="tiny muted">إنستا باي — التأكيد خلال ساعة</span>')
          : '<span class="tiny">رقم إنستا باي لسه مش متظبط — كلم المطور AMIR++</span>';
        if (link) {
          if (shop.instapayLink) { link.href = shop.instapayLink; link.classList.remove('hidden'); }
          else link.classList.add('hidden');
        }
      } else {
        box.innerHTML = shop.vodafone
          ? ('حوّل على رقم فودافون كاش: <b dir="ltr">' + esc(shop.vodafone) + '</b><br><span class="tiny muted">فودافون كاش — التأكيد خلال ٢٤ ساعة</span>')
          : '<span class="tiny">رقم فودافون كاش لسه مش متظبط — كلم المطور AMIR++</span>';
        if (link) link.classList.add('hidden');
      }
    };
    const openPay = async (pkgId) => {
      const sel = $('pay-package');
      if (sel) sel.innerHTML = '<option value="">بجيب الباقات…</option>';
      let shop = state.shop || {};
      let pkgs = shop.packages || [];
      if (!pkgs.length) {
        try { shop = await api('/shop'); state.shop = shop; pkgs = shop.packages || []; } catch (e) { /* ignore */ }
      }
      if (sel) {
        sel.innerHTML = '';
        pkgs.forEach((p) => {
          const o = document.createElement('option');
          o.value = p.id;
          o.textContent = (Number(p.count) === 0 ? 'لا نهائي — سنة' : Number(p.count).toLocaleString('en-US') + ' رسالة') + ' — ' + Number(p.discountPrice || p.price).toLocaleString('en-US') + ' ج.م';
          sel.appendChild(o);
        });
        if (pkgId && pkgs.some((p) => p.id === pkgId)) sel.value = pkgId;
        else if (state.receiptPackage && pkgs.some((p) => p.id === state.receiptPackage)) sel.value = state.receiptPackage;
        if (!pkgs.length) sel.innerHTML = '<option value="">مفيش باقات متاحة دلوقتي</option>';
      }
      $('pay-status').textContent = '';
      $('pay-preview').innerHTML = '';
      $('pay-preview').classList.add('hidden');
      const payer = $('pay-payer'); if (payer) payer.value = '';
      const txn = $('pay-txn'); if (txn) txn.value = '';
      const send = $('pay-send'); if (send) { send.disabled = false; send.textContent = 'تأكيد الدفع'; }
      state.payFile = null;
      setPayMethod(state.payMethod || 'instapay');
      $('modal-pay').classList.remove('hidden');
    };
    window.__openPay = openPay;
    ['instapay', 'vodafone'].forEach((k) => {
      const b = $('pay-m-' + k);
      if (b) b.addEventListener('click', () => setPayMethod(k));
    });
    const pc = $('pay-close'); if (pc) pc.addEventListener('click', () => $('modal-pay').classList.add('hidden'));
    const drop = $('pay-drop');
    const fileInput = $('pay-file');
    if (drop && fileInput) {
      drop.addEventListener('click', () => fileInput.click());
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); drop.classList.remove('over');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) readPayFile(f);
      });
      fileInput.addEventListener('change', () => { if (fileInput.files[0]) readPayFile(fileInput.files[0]); });
    }
    function isImageFile(f) {
      if (/^image\//.test(f.type || '')) return true;
      return /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name || '');
    }
    function compressToLimit(f, maxBytes) {
      return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onerror = () => reject(new Error('read'));
        fr.onload = () => {
          const img = new Image();
          img.onload = () => {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            const scale = Math.min(1, 1600 / Math.max(w, h));
            w = Math.max(1, Math.round(w * scale));
            h = Math.max(1, Math.round(h * scale));
            const qs = [0.86, 0.72, 0.6, 0.48, 0.38, 0.3];
            let i = 0;
            const once = () => {
              const c = document.createElement('canvas');
              c.width = w; c.height = h;
              const ctx = c.getContext('2d');
              ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              const out = c.toDataURL('image/jpeg', qs[Math.min(i, qs.length - 1)]);
              if (out.length <= maxBytes || i >= 11) { resolve(out); return; }
              i++;
              if (i % qs.length === 0) { w = Math.max(320, Math.round(w * 0.78)); h = Math.max(320, Math.round(h * 0.78)); }
              once();
            };
            try { once(); } catch (e) { reject(e); }
          };
          img.onerror = () => reject(new Error('decode'));
          img.src = String(fr.result || '');
        };
        fr.readAsDataURL(f);
      });
    }
    function readPayFile(f) {
      if (!isImageFile(f)) { $('pay-status').textContent = 'الملف لازم يكون صورة'; return; }
      $('pay-status').textContent = 'بنجهّز الصورة…';
      compressToLimit(f, 620000).then((dataUrl) => {
        state.payFile = dataUrl;
        $('pay-preview').innerHTML = '<img src="' + dataUrl + '" style="max-width:100%;border-radius:10px">';
        $('pay-preview').classList.remove('hidden');
        $('pay-status').textContent = 'الصورة جاهزة — دوس «تأكيد الدفع»';
      }).catch(() => {
        const r = new FileReader();
        r.onload = () => {
          state.payFile = r.result;
          $('pay-preview').innerHTML = '<img src="' + r.result + '" style="max-width:100%;border-radius:10px">';
          $('pay-preview').classList.remove('hidden');
          $('pay-status').textContent = 'الصورة جاهزة — دوس «تأكيد الدفع»';
        };
        r.readAsDataURL(f);
      });
    }
    const ps = $('pay-send');
    if (ps) ps.addEventListener('click', async () => {
      const status = $('pay-status');
      const pkgId = $('pay-package') ? $('pay-package').value : '';
      const payer = ($('pay-payer') ? $('pay-payer').value : '').trim();
      const txnRef = ($('pay-txn') ? $('pay-txn').value : '').trim();
      if (!pkgId) { status.textContent = 'اختار الباقة الأول'; return; }
      if (!state.payFile) { status.textContent = 'ارفع صورة التحويل الأول'; return; }
      if (payer.length < 5) { status.textContent = 'اكتب الرقم أو حساب إنستا باي اللي حوّلت منه'; return; }
      if (txnRef.length < 3) { status.textContent = 'اكتب رقم العملية اللي في رسالة التحويل'; return; }
      ps.disabled = true;
      status.textContent = 'بنسجل الطلب…';
      try {
        const res = await api('/purchase', { method: 'POST', body: { packageId: pkgId, image: state.payFile, method: state.payMethod || 'instapay', payer, txnRef } });
        status.textContent = 'تم استلام طلبك — المبلغ ' + Number(res.price || 0).toLocaleString('en-US') + ' ج.م. الطلب قيد المراجعة، والاشتراك هيتفعل والرصيد هيتحمل أول ما التحويل يتأكد.';
        $('pay-preview').innerHTML = '';
        $('pay-preview').classList.add('hidden');
        state.payFile = null;
        state.receiptPackage = null;
        ps.textContent = 'الطلب اتسجل ✓';
        toast('الطلب اتبعت — قيد المراجعة', 'ok');
      } catch (e) {
        status.textContent = e.message;
        ps.disabled = false;
      }
    });

    // admin
    $('btn-new-user').addEventListener('click', () => openUserModal(null));
    $('user-cancel').addEventListener('click', () => $('modal-user').classList.add('hidden'));
    $('user-save').addEventListener('click', saveUser);
    $('btn-save-settings').addEventListener('click', saveSettings);
    $('modal-image-close').addEventListener('click', () => $('modal-image').classList.add('hidden'));

    // password
    $('btn-password').addEventListener('click', () => {
      $('pw-current').value = '';
      $('pw-next').value = '';
      $('pw-error').classList.add('hidden');
      $('modal-password').classList.remove('hidden');
    });
    $('pw-cancel').addEventListener('click', () => $('modal-password').classList.add('hidden'));
    $('pw-save').addEventListener('click', async () => {
      try {
        await api('/password', { method: 'POST', body: { current: $('pw-current').value, next: $('pw-next').value } });
        $('modal-password').classList.add('hidden');
        toast('كلمة السر اتغيرت', 'ok');
      } catch (e) {
        $('pw-error').textContent = e.message;
        $('pw-error').classList.remove('hidden');
      }
    });
  }

  function setAvatarInto(el, u, name) {
    if (!el) return;
    const nm = String(name || (u && u.username) || '').trim();
    if (u && u.avatar) el.innerHTML = '<img alt="" src="' + u.avatar + '">';
    else el.textContent = nm.charAt(0) || '؟';
  }

  function openProfile() {
    const u = state.user || {};
    const name = u.pageName || u.username || '';
    $('prof-name').value = u.fullName || '';
    $('prof-phone').value = u.phone || '';
    $('prof-email').value = u.email || '';
    $('prof-user').textContent = 'اسم المستخدم: ' + (u.username || '—');
    setAvatarInto($('prof-avatar'), u, name);
    $('prof-remove').classList.toggle('hidden', !u.avatar);
    $('prof-error').classList.add('hidden');
    $('prof-ok').classList.add('hidden');
    $('modal-profile').classList.remove('hidden');
  }

  /* ---------- بوابة الحملات + حسابات الإعلانات ---------- */
  const BRAND_PATHS = {
    facebook: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
    instagram: 'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm7.846-10.405a1.441 1.441 0 01-2.88 0 1.44 1.44 0 012.88 0z',
    whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z',
  };

  function brandIcon(ch, cls) {
    const d = BRAND_PATHS[ch];
    if (!d) return '';
    const extra = cls ? (' ' + cls) : '';
    if (ch === 'facebook') {
      return '<svg viewBox="0 0 24 24" class="bi' + extra + '" aria-hidden="true"><path fill="#1877F2" d="' + d + '"/></svg>';
    }
    if (ch === 'whatsapp') {
      return '<svg viewBox="0 0 24 24" class="bi' + extra + '" aria-hidden="true"><path fill="#25D366" d="' + d + '"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" class="bi' + extra + '" aria-hidden="true"><defs><linearGradient id="biIg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FEDA75"/><stop offset=".3" stop-color="#FA7E1E"/><stop offset=".6" stop-color="#D62976"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient></defs><path fill="url(#biIg)" d="' + d + '"/></svg>';
  }

  const CH_META = {
    facebook: { label: 'فيسبوك', short: 'f', cls: 'fb' },
    instagram: { label: 'انستجرام', short: 'IG', cls: 'ig' },
    whatsapp: { label: 'واتساب', short: 'WA', cls: 'wa' },
  };

  function appLayout() {
    const v = document.getElementById('view-app');
    return v ? v.querySelector('main.layout') : null;
  }

  function showPane(which) {
    const gate = document.getElementById('pane-gateway');
    const acc = document.getElementById('pane-accounts');
    const layout = appLayout();
    const setTab = (id) => document.querySelectorAll('#app-tabs .atab').forEach((b) => b.classList.toggle('on', b.id === id));
    if (gate) gate.classList.toggle('hidden', which !== 'gate');
    if (acc) acc.classList.toggle('hidden', which !== 'acc');
    if (layout) layout.classList.toggle('hidden', which !== 'form');
    if (which === 'gate') { setTab('tab-gate'); renderGateway(); }
    if (which === 'acc') { setTab('tab-acc'); renderAccounts(); }
    if (which === 'form') { setTab('tab-new'); if (typeof wizGo === 'function') wizGo(1); }
  }

  async function renderGateway() {
    const box = document.getElementById('gate-list');
    if (!box) return;
    box.innerHTML = '<div class="tiny muted">جاري التحميل…</div>';
    try {
      const res = await api('/campaigns');
      const list = res.campaigns || [];
      try {
        const u = state.user || {};
        const st = state.stats || {};
        const setT = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
        setT('gs-remaining', (u.owner || u.unlimited) ? 'غير محدود ∞' : Number(u.remaining || 0).toLocaleString('en-US'));
        setT('gs-sent', Number(st.sent || 0).toLocaleString('en-US'));
        setT('gs-reply', Number(st.reply || 0).toLocaleString('en-US'));
        setT('gs-running', String(list.filter((c) => c.status === 'running').length));
      } catch { /* ignore */ }
      if (!list.length) {
        box.innerHTML = '<div class="tiny muted">مفيش حملات لسه — دوس «＋ حملة جديدة» وابدأ أول إعلان.</div>';
        return;
      }
      box.innerHTML = '';
      list.forEach((c) => {
        const card = document.createElement('div');
        card.className = 'gate-card';
        const chans = String(c.channels || c.channel || 'facebook').split(',').map((x) => x.trim()).filter(Boolean);
        const icons = chans.map((ch) => '<span class="gc-ico">' + brandIcon(ch) + '</span>').join('');
        const statusTxt = c.status === 'running' ? 'شغالة' : c.status === 'stopped' ? 'موقوفة' : c.status === 'done' ? 'خلصت' : (c.status || '—');
        const tot = Number(c.total || 0);
        const sent = Number(c.sent || 0);
        const pct = tot > 0 ? Math.min(100, Math.round((sent / tot) * 100)) : 0;
        card.innerHTML = '<div class="gc-top"><div><div class="gc-name">' + String(c.name || 'حملة') + '</div>' +
          '<div class="gc-meta">' + statusTxt + ' · اتبعت ' + sent + ' من ' + tot + '</div></div>' +
          '<span class="pill">' + statusTxt + '</span></div><div class="gc-icons">' + icons + '</div>' +
          '<div class="gc-prog"><span class="gc-bar"><i style="width:' + pct + '%"></i></span><span class="gc-pct">' + pct + '%</span></div>';
        card.addEventListener('click', () => openCampaignFromGate(c.id));
        box.appendChild(card);
      });
    } catch (e) {
      box.innerHTML = '<div class="tiny muted">' + (e.message || 'مش قادر أجيب الحملات') + '</div>';
    }
  }

  async function openCampaignFromGate(id) {
    try {
      await pollCampaign(id);
      showPane('form');
      const mon = document.getElementById('monitor');
      if (mon) mon.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) { toast(e.message || 'مش قادر أفتح الحملة', 'err'); }
  }

  // مراقبة مستمرة لحالة الجلسات: البطاقة تتحدث أول ما الجلسة تتصل
  let statusTimer = null;
  function startStatusWatch() {
    if (statusTimer) return;
    statusTimer = setInterval(async () => {
      const box = document.getElementById('acc-grid');
      if (!box || !box.offsetParent) return;
      try { await patchDesktopStatuses(box); } catch (e) { /* ignore */ }
    }, 4000);
  }

  async function patchDesktopStatuses(box) {
    const d = window.amirppDesktop;
    if (!d || typeof d.channelStatus !== 'function' || !box) return;
    const cards = Array.prototype.slice.call(box.querySelectorAll('.acc-card'));
    for (const card of cards) {
      const ch = card.dataset.channel;
      if (!ch) continue;
      try {
        const r = await d.channelStatus({ channel: ch, senderId: 'main', reload: false });
        const st = card.querySelector('.ac-state');
        if (!st || !r || !r.ok) continue;
        if (r.pages && r.pages.length) {
          const mapped = r.pages.map((n, i) => ({ id: 'desk-' + i + '-' + String(n).replace(/\s+/g, '-').slice(0, 20), name: String(n).slice(0, 80) }));
          try { await api('/connect/pages', { method: 'POST', body: { channel: ch, pages: mapped } }); } catch (e) { /* ignore */ }
        }
        if (r.status === 'connected') {
          st.className = 'ac-state on';
          st.textContent = 'متصل' + (r.name || r.handle ? ' — ' + (r.name || r.handle) : '');
        } else if (r.status === 'needs_qr') {
          st.className = 'ac-state bad';
          st.textContent = 'محتاج QR';
        } else {
          st.className = 'ac-state off';
          st.textContent = 'مش متصل';
        }
      } catch (e) { /* ignore */ }
    }
  }

  async function renderAccounts() {
    startStatusWatch();
    const box = document.getElementById('acc-grid');
    if (!box) return;
    box.innerHTML = '<div class="tiny muted">جاري التحميل…</div>';
    let rows = [];
    try { const r = await api('/accounts'); rows = r.accounts || []; } catch { rows = []; }
    const byCh = {};
    rows.forEach((r) => { byCh[r.channel] = r; });
    box.innerHTML = '';
    let onCount = 0;
    Object.keys(CH_META).forEach((ch) => {
      const meta = CH_META[ch];
      const row = byCh[ch];
      const connected = row && row.status === 'connected';
      const failed = !connected && row && row.status === 'failed';
      const needsPage = !connected && row && row.status === 'needs_page';
      if (connected) onCount++;
      const card = document.createElement('div');
      card.className = 'acc-card';
      card.dataset.channel = ch;
      card.innerHTML = '<div class="ac-top"><span class="ac-ico">' + brandIcon(ch) + '</span><div><div class="ac-name">' + meta.label + '</div>' +
        '<span class="ac-state ' + (connected ? 'on' : failed ? 'bad' : needsPage ? 'bad' : 'off') + '">' + (connected ? 'متصل' : failed ? '✗ الربط متمش' : needsPage ? '⚠ ناقص اختيار الصفحة' : 'مش متصل') + '</span></div></div>' +
        (connected ? '<div class="tiny muted">' + (ch === 'facebook'
          ? ('الحساب: ' + (row.account_name || 'حساب شخصي') + (row.page_name ? (' · الصفحة: <b>' + row.page_name + '</b>') : ''))
          : (row.page_name ? ('الصفحة: ' + row.page_name) : (row.account_name || ''))) + '</div>' : '');
      const rowBox = document.createElement('div');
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
      if (needsPage) {
        const b = document.createElement('button');
        b.className = 'btn small primary';
        b.type = 'button';
        b.textContent = 'اختار الصفحة';
        b.addEventListener('click', () => { openPagePicker(); });
        rowBox.appendChild(b);
      }
      if (!connected && !failed && !needsPage) {
        const b = document.createElement('button');
        b.className = 'btn small primary';
        b.type = 'button';
        b.textContent = 'ربط';
        b.addEventListener('click', () => { openConnect(ch); });
        rowBox.appendChild(b);
      } else {
        if (ch === 'facebook') {
          const chg = document.createElement('button');
          chg.className = 'btn small ghost';
          chg.type = 'button';
          chg.textContent = 'تغيير الصفحة';
          chg.addEventListener('click', () => { openPagePicker(); });
          rowBox.appendChild(chg);
        }
        const b = document.createElement('button');
        b.className = 'btn small ghost';
        b.type = 'button';
        b.textContent = 'فصل';
        b.addEventListener('click', async () => {
          try {
            await api('/accounts/disconnect', { method: 'POST', body: { channel: ch } });
            toast('اتفصل ' + meta.label, 'ok');
            renderAccounts();
          } catch (e) { toast(e.message || 'مش قادر أفصل', 'err'); }
        });
        rowBox.appendChild(b);
      }
      card.appendChild(rowBox);
      box.appendChild(card);
    });
    const cnt = document.getElementById('acc-count');
    if (cnt) cnt.textContent = onCount + ' متصل';
  }

  function bindPanes() {
    const g = document.getElementById('tab-gate'); if (g) g.addEventListener('click', () => showPane('gate'));
    const a = document.getElementById('tab-acc'); if (a) a.addEventListener('click', () => showPane('acc'));
    const n = document.getElementById('tab-new'); if (n) n.addEventListener('click', () => showPane('form'));
    const gn = document.getElementById('gate-new'); if (gn) gn.addEventListener('click', () => showPane('form'));
  }

  /* ---------- معالج إنشاء الإعلان (٤ خطوات) ---------- */
  const WIZ_TEMPLATES = [
    { label: '👋 عرض عام', text: 'أهلاً {الاسم} 👋\nعندنا عرض جديد النهاردة، ويسعدنا نخدمك.\nلو تحب تعرف التفاصيل اكتب لنا هنا.' },
    { label: '🔥 خصم', text: 'أهلاً {الاسم} 🔥\nخصم خاص لمدة محدودة على خدماتنا.\nمتاح لحد آخر الشهر — اكتب لنا ونبعتلك التفاصيل.' },
    { label: '🎁 هدية', text: 'أهلاً {الاسم} 🎁\nعندنا هدية صغيرة ليك بمناسبة إطلاق خدمتنا الجديدة.\nتحب نوصلهالك إزاي؟' },
    { label: '📣 متابعة', text: 'أهلاً {الاسم} 👋\nكنا كلّمناك قبل كده عن خدمتنا، حبيت أطمن عليك.\nلو عندك أي سؤال أنا موجود.' },
    { label: '📅 موعد', text: 'أهلاً {الاسم} 📅\nحابين نأكد معاد الحجز معاك.\nقول لنا اليوم اللي يناسبك.' },
  ];

  let wizStep = 1;
  let wizReady = false;

  function cardOf(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    return el.closest('.card');
  }

  function initWizard() {
    const wiz = document.getElementById('wiz');
    if (!wiz || wizReady) return;
    wizReady = true;

    const s1 = document.getElementById('wiz-slot-1');
    const s2 = document.getElementById('wiz-slot-2');
    const s3 = document.getElementById('wiz-slot-3');
    const s4 = document.getElementById('wiz-slot-4');
    const adv = document.getElementById('wiz-slot-adv');

    const msgCard = cardOf('msg-text');
    const mediaCard = cardOf('image-url');
    const chanCard = cardOf('channel-list');
    const contCard = cardOf('contacts-list');
    const sendCard = cardOf('btn-send');
    const nameCard = cardOf('scenario-name');
    const intervalCard = cardOf('interval-min');
    const senderCard = cardOf('sender-add');
    const pageCard = cardOf('page-connect');
    const guardCard = cardOf('guard-block-add');

    if (msgCard && s1) s1.appendChild(msgCard);
    if (mediaCard && s1) s1.appendChild(mediaCard);
    if (chanCard && s2) s2.appendChild(chanCard);
    if (contCard && s3) s3.appendChild(contCard);
    if (sendCard && s4) s4.appendChild(sendCard);
    [nameCard, intervalCard, senderCard, pageCard, guardCard].forEach((c) => { if (c && adv) adv.appendChild(c); });

    const testBtn = document.getElementById('btn-test');
    if (testBtn && adv && testBtn.parentElement) adv.appendChild(testBtn.parentElement);

    const tplRow = document.getElementById('tpl-row');
    if (tplRow) {
      WIZ_TEMPLATES.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tpl';
        b.textContent = t.label;
        b.addEventListener('click', () => {
          const ta = document.getElementById('msg-text');
          if (ta) { ta.value = t.text; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus(); }
        });
        tplRow.appendChild(b);
      });
    }

    const payBtn = document.getElementById('wiz-payers');
    if (payBtn) payBtn.addEventListener('click', async () => {
      const out = document.getElementById('wiz-payers-msg');
      payBtn.disabled = true;
      try {
        const r = await api('/admin/payers');
        const list = (r.payers || []).filter((p) => (p.phone || '').trim());
        if (!list.length) { if (out) out.textContent = 'مفيش دافعين مسجلين بأرقام لحد الآن.'; return; }
        const lines = list.map((p) => (p.name || 'عميل') + ',' + p.phone).join('\n');
        const ta = document.getElementById('contacts-input');
        if (ta) { ta.value = (ta.value ? ta.value.trim() + '\n' : '') + lines; }
        if (out) out.textContent = 'اتضاف ' + list.length + ' عميل من الدافعين — دوس «استيراد قايمة».';
      } catch (e) {
        if (out) out.textContent = e.message || 'مش قادر أجيب الدافعين';
      } finally { payBtn.disabled = false; }
    });

    const nextBtn = document.getElementById('wiz-next');
    const prevBtn = document.getElementById('wiz-prev');
    if (nextBtn) nextBtn.addEventListener('click', () => {
      if (!wizCheck(wizStep)) return;
      if (wizStep >= 4) { if (showAppChoice('start')) return; startFromWizard(); return; }
      wizGo(wizStep + 1);
    });
    if (prevBtn) prevBtn.addEventListener('click', () => { if (wizStep > 1) wizGo(wizStep - 1); });
  }

  function wizContactsCount() {
    const t = document.getElementById('contacts-count');
    const n = t ? parseInt(String(t.textContent).replace(/[^0-9٠-٩]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), 10) : 0;
    return isNaN(n) ? 0 : n;
  }

  function wizChannels() {
    const sel = document.querySelectorAll('#channel-list .chan.on, #channel-list .chan.selected, #channel-list .channel-card.on, #channel-list .channel-card.selected');
    if (sel.length) return Array.from(sel).map((x) => String(x.textContent || '').trim().slice(0, 24));
    const cur = document.getElementById('channel-current');
    return cur ? [String(cur.textContent || '').trim()] : [];
  }

  function wizCheck(step) {
    if (step === 1) {
      const ta = document.getElementById('msg-text');
      if (!ta || !String(ta.value || '').trim()) { toast('اكتب نص الإعلان الأول ✍️', 'err'); if (ta) ta.focus(); return false; }
    }
    if (step === 3) {
      if (wizContactsCount() < 1) { toast('ضيف عميل واحد على الأقل في الخطوة ٣', 'err'); return false; }
    }
    return true;
  }

  function wizGo(n) {
    wizStep = n;
    document.querySelectorAll('#wiz .wpane').forEach((p) => p.classList.toggle('hidden', Number(p.getAttribute('data-pane')) !== n));
    document.querySelectorAll('#wiz-steps .wstep').forEach((sp) => {
      const k = Number(sp.getAttribute('data-step'));
      sp.classList.toggle('on', k === n);
      sp.classList.toggle('done', k < n);
    });
    const pos = document.getElementById('wiz-pos');
    if (pos) pos.textContent = 'خطوة ' + n + ' من ٤';
    const nextBtn = document.getElementById('wiz-next');
    if (nextBtn) nextBtn.textContent = n === 4 ? 'ابدأ الإعلان ▶' : 'التالي';
    const prevBtn = document.getElementById('wiz-prev');
    if (prevBtn) prevBtn.style.visibility = n === 1 ? 'hidden' : 'visible';
    if (n === 4) renderWizSummary();
    const wiz = document.getElementById('wiz');
    if (wiz) wiz.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderWizSummary() {
    const box = document.getElementById('wiz-summary');
    if (!box) return;
    const nameEl = document.getElementById('scenario-name');
    const ta = document.getElementById('msg-text');
    const chans = wizChannels();
    const cnt = wizContactsCount();
    const msg = String((ta && ta.value) || '').trim();
    box.innerHTML = '';
    const rows = [
      ['اسم الإعلان', (nameEl && nameEl.value.trim()) || 'بدون اسم'],
      ['القنوات', chans.length ? chans.join(' + ') : '—'],
      ['العملاء', cnt + ' عميل'],
      ['نص الرسالة', msg ? 'جاهز (' + msg.length + ' حرف)' : 'فاضي'],
    ];
    rows.forEach(([k, v]) => {
      const d = document.createElement('div');
      d.className = 'srow';
      d.innerHTML = '<span>' + k + '</span><b>' + String(v).replace(/[<>&]/g, '') + '</b>';
      box.appendChild(d);
    });
    if (msg) {
      const m = document.createElement('div');
      m.className = 'smsg';
      m.textContent = msg.slice(0, 400);
      box.appendChild(m);
    }
  }

  function startFromWizard() {
    const btn = document.getElementById('btn-send');
    if (!btn) return;
    if (!wizCheck(1) || !wizCheck(3)) return;
    btn.click();
  }

  function bindProfile() {
    const av = $('acct-avatar');
    if (av) av.addEventListener('click', openProfile);
    const close = $('prof-close');
    if (close) close.addEventListener('click', () => $('modal-profile').classList.add('hidden'));
    const save = $('prof-save');
    if (save) save.addEventListener('click', async () => {
      const err = $('prof-error'), ok = $('prof-ok');
      err.classList.add('hidden'); ok.classList.add('hidden');
      save.disabled = true;
      try {
        const res = await api('/profile', { method: 'POST', body: {
          fullName: $('prof-name').value,
          phone: $('prof-phone').value,
          email: $('prof-email').value,
        } });
        state.user = res.user;
        renderHeader();
        ok.textContent = 'تم حفظ البيانات ✅';
        ok.classList.remove('hidden');
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { save.disabled = false; }
    });
    const pick = $('prof-pick'), file = $('prof-file');
    if (pick && file) {
      pick.addEventListener('click', () => file.click());
      file.addEventListener('change', () => {
        const f = file.files && file.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          const img = new Image();
          img.onload = async () => {
            const max = 320;
            const r = Math.min(max / img.width, max / img.height, 1);
            const cv = document.createElement('canvas');
            cv.width = Math.round(img.width * r);
            cv.height = Math.round(img.height * r);
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            const data = cv.toDataURL('image/jpeg', 0.82);
            try {
              await api('/profile/avatar', { method: 'POST', body: { image: data } });
              state.user.avatar = data;
              setAvatarInto($('prof-avatar'), state.user, state.user.username);
              setAvatarInto($('acct-avatar'), state.user, state.user.pageName || state.user.username);
              $('prof-remove').classList.remove('hidden');
              const ok = $('prof-ok'); ok.textContent = 'الصورة اتغيرت ✅'; ok.classList.remove('hidden');
            } catch (e) {
              const err = $('prof-error'); err.textContent = e.message; err.classList.remove('hidden');
            }
          };
          img.src = rd.result;
        };
        rd.readAsDataURL(f);
      });
    }
    const rm = $('prof-remove');
    if (rm) rm.addEventListener('click', async () => {
      try {
        await api('/profile/avatar', { method: 'DELETE' });
        state.user.avatar = '';
        setAvatarInto($('prof-avatar'), state.user, state.user.username);
        setAvatarInto($('acct-avatar'), state.user, state.user.pageName || state.user.username);
        rm.classList.add('hidden');
      } catch (e) { /* ignore */ }
    });
    const pp = $('prof-pass');
    if (pp) pp.addEventListener('click', () => { $('modal-profile').classList.add('hidden'); $('btn-password').click(); });
    const pr = $('prof-recovery');
    if (pr) pr.addEventListener('click', () => { $('modal-profile').classList.add('hidden'); $('btn-recovery').click(); });
  }

  function askLogout() { $('modal-logout').classList.remove('hidden'); }

  async function logout() {
    try { await api('/logout', { method: 'POST' }); } catch { /* ignore */ }
    clearInterval(state.pollTimer);
    state.user = null;
    state.data = null;
    showLogin();
  }

  function showUpdateModal(info) {
    const m = $('modal-update');
    if (!m) return;
    $('upd-ver').textContent = (info && info.version) || '—';
    $('upd-notes').textContent = (info && info.notes) || '';
    $('upd-progress').classList.add('hidden');
    const now = $('upd-now');
    now.disabled = false;
    now.textContent = 'حدّث دلوقتي';
    const later = $('upd-later');
    const forced = !!(info && info.force);
    later.classList.toggle('hidden', forced);
    later.textContent = forced ? 'تخطي' : 'تخطي';
    const safe = m.querySelector('.upd-safe');
    if (safe) safe.textContent = forced
      ? 'التحديث ده إجباري — لازم تحدّث الأول قبل ما تستخدم البرنامج. بياناتك محفوظة على السيرفر.'
      : 'بياناتك (الحساب والرصيد والرسايل والإعدادات) مش هتتأثر — كلها محفوظة على السيرفر.';
    m.dataset.forced = forced ? '1' : '';
    const pr = $('upd-progress');
    if (pr) pr.classList.add('hidden');
    const lv = $('upd-live');
    if (lv) lv.textContent = '';
    setUpdateStep('download');
    m.classList.remove('hidden');
    if (!m.dataset.keys) {
      m.dataset.keys = '1';
      document.addEventListener('keydown', (ev) => {
        const open = !$('modal-update').classList.contains('hidden');
        if (!open) return;
        if (ev.key === 'Escape') {
          if ($('modal-update').dataset.forced === '1') { toast('التحديث إجباري — لازم تحدّث الأول', 'err'); return; }
          $('modal-update').classList.add('hidden');
        } else if (ev.key === 'Enter') {
          const b = $('upd-now');
          if (b && !b.disabled) b.click();
        }
      });
    }
  }

  let updTotal = 0;
  let updLast = { t: 0, pct: 0, speed: 0, done: 0 };
  function fmtMB(b) { return (b / 1048576).toFixed(1) + ' ميجا'; }
  function setUpdateProgress(pct, text, meta) {
    const box = $('upd-progress');
    if (box) box.classList.remove('hidden');
    const m = meta || {};
    const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
    const bar = $('upd-bar');
    if (bar) bar.style.width = p + '%';
    const ph = $('upd-phase');
    if (ph) ph.textContent = text || '';
    const now = Date.now();
    // الأرقام الحقيقية من حدث التحميل (بايتات + سرعة)، ولو مش موجودة نحسبها من النسبة
    const totalB = Number(m.total) > 0 ? Number(m.total) : (updTotal || 0);
    const doneB = Number(m.done) >= 0 && m.done !== undefined ? Number(m.done) : (totalB ? Math.round(totalB * p / 100) : 0);
    let bps = Number(m.bps) || 0;
    if (!bps && updLast.t && doneB > updLast.done && now > updLast.t) {
      const dt = (now - updLast.t) / 1000;
      if (dt > 0.3) bps = (doneB - updLast.done) / dt;
    }
    if (bps > 0) updLast.speed = bps;
    updLast.t = now; updLast.pct = p; updLast.done = doneB;
    const info = $('upd-live');
    if (info) {
      const sp = updLast.speed ? (updLast.speed / 1048576).toFixed(1) + ' ميجا/ث' : '';
      let eta = Number(m.eta);
      if (!Number.isFinite(eta) && updLast.speed > 0 && totalB > doneB) eta = Math.round((totalB - doneB) / updLast.speed);
      const etaTxt = (Number.isFinite(eta) && eta >= 0) ? ('باقي ' + eta + ' ثانية') : '';
      info.innerHTML = '<b>' + p + '%</b>'
        + (totalB ? (' · ' + fmtMB(doneB) + ' من ' + fmtMB(totalB)) : '')
        + (sp ? (' · ' + sp) : '')
        + (etaTxt ? (' · ' + etaTxt) : '');
    }
  }
  function setUpdateStep(step) {
    const order = ['download', 'verify', 'install', 'restart'];
    const labels = { download: 'تنزيل', verify: 'تحقق', install: 'تثبيت', restart: 'إعادة تشغيل' };
    const box = $('upd-steps');
    if (!box) return;
    const idx = order.indexOf(step);
    box.innerHTML = order.map((k, i) => '<div class="upd-step' + (i <= idx ? ' on' : '') + '"><span class="dot"></span>' + labels[k] + '</div>').join('');
  }

  async function loadAnnounce() {
    try {
      const r = await api('/announce');
      const bar = $('announce-bar');
      if (!bar) return;
      const seen = localStorage.getItem('mc_ann_seen') || '';
      if (!r || !r.text || seen === String(r.id)) { bar.classList.add('hidden'); return; }
      $('announce-text').textContent = r.text;
      try {
        bar.style.background = r.color || '#1d4ed8';
        const ic = $('announce-icon-el') || bar.querySelector('.ann-icon');
        if (ic) { ic.textContent = r.icon || '📣'; ic.style.color = r.iconColor || '#fbbf24'; }
      } catch (e) { /* ignore */ }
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
      bar.classList.remove('hidden');
      $('announce-close').onclick = () => {
        bar.classList.add('hidden');
        localStorage.setItem('mc_ann_seen', String(r.id));
      };
      window.__annId = String(r.id);
      wireAnnDel();
    } catch { /* ignore */ }
  }

  async function loadPayers() {
    try {
      const r = await api('/admin/payers');
      state.payers = r.payers || [];
      const wrap = $('payers-table');
      if (!wrap) return;
      wrap.innerHTML = '';
      if ($('payers-count')) $('payers-count').textContent = state.payers.length + ' حساب دافع';
      if (!state.payers.length) { wrap.appendChild(el('p', 'tiny muted', 'مفيش مدفوعات مؤكدة لسه.')); return; }
      const table = el('table', 'payers-table');
      const thead = el('thead');
      const hr = el('tr');
      ['المستخدم', 'رقم التواصل', 'الباقات', 'إجمالي المدفوع', 'عدد الدفعات', 'آخر دفعة'].forEach((h) => hr.appendChild(el('th', null, h)));
      thead.appendChild(hr);
      const tbody = el('tbody');
      state.payers.forEach((p) => {
        const tr = el('tr');
        tr.appendChild(el('td', 'cell-user', p.username + (p.fullName ? ' — ' + p.fullName : '')));
        tr.appendChild(el('td', 'cell-ltr', p.phone || '—'));
        tr.appendChild(el('td', null, (p.packages || '').split(',').slice(0, 2).join(' · ')));
        tr.appendChild(el('td', null, Number(p.total || 0).toLocaleString('en-US') + ' ج.م'));
        tr.appendChild(el('td', null, String(p.payments || 0)));
        tr.appendChild(el('td', 'tiny muted', String(p.last_at || '').slice(0, 16)));
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      wrap.appendChild(table);
    } catch { /* ignore */ }
  }

  function usePayersInCampaign() {
    const list = (state.payers || []).filter((p) => String(p.phone || '').replace(/[^0-9]/g, '').length >= 8);
    if (!list.length) { toast('مفيش أرقام تواصل محفوظة للدافعين', 'err'); return; }
    const cur = state.data.contacts || [];
    const have = new Set(cur.map((c) => String(c.handle || '').replace(/[^0-9]/g, '')));
    let added = 0;
    list.forEach((p) => {
      const phone = String(p.phone).replace(/[^0-9]/g, '');
      if (!phone || have.has(phone)) return;
      have.add(phone);
      cur.push({ name: p.fullName || p.username, handle: phone });
      added++;
    });
    state.data.contacts = cur;
    renderContacts();
    scheduleSave();
    showApp();
    toast(added ? 'اتضاف ' + added + ' دافع لقايمة الحملة' : 'كلهم موجودين في القايمة خلاص', added ? 'ok' : 'err');
    setTimeout(() => { const c = findCardByTitle('العملاء'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);
  }

  function findCardByTitle(title) {
    const cards = [...document.querySelectorAll('.card, section')];
    for (const c of cards) {
      const h = c.querySelector('h2, h3');
      if (h && (h.textContent || '').indexOf(title) === 0) return c;
    }
    for (const c of cards) {
      const h = c.querySelector('h2, h3');
      if (h && (h.textContent || '').indexOf(title) >= 0) return c;
    }
    return null;
  }

  function goToSection(title, needAdmin) {
    if (needAdmin) {
      const ownerOnly = String(title || '').indexOf('تأكيدات الدفع') >= 0;
      const allowed = state.user && (ownerOnly ? !!state.user.owner : (state.user.role === 'admin' || state.user.owner));
      if (allowed) {
        showAdmin();
        // لازم نجيب بيانات الأدمن قبل ما نعرض القسم — وإلا الجدول يطلع فاضي
        Promise.resolve(loadAdmin()).catch(() => {}).then(() => {
          const card = findCardByTitle(title);
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      } else {
        toast('القسم ده للمالك بس', 'err');
      }
      return;
    }
    showApp();
    setTimeout(() => {
      const card = findCardByTitle(title);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else toast('مش لاقي القسم ده', 'err');
    }, 250);
  }

  let sbBound = false;
  function initSidebar() {
    const sb = $('sidebar');
    if (!sb) return;
    document.querySelectorAll('[data-owner="1"]').forEach((n) => n.classList.toggle('hidden', !(state.user && state.user.owner)));
    const isOwnerNow = !!(state.user && (state.user.owner || state.user.role === 'admin'));
    const og = $('sb-owner-group');
    if (og) og.classList.toggle('hidden', !isOwnerNow);
    if (sbBound) return;
    sbBound = true;
    const collapsed = localStorage.getItem('mc_sb') === '1';
    if (collapsed) { sb.classList.add('collapsed'); document.body.classList.add('sb-collapsed'); }
    const toggleSb = () => {
      const now = sb.classList.toggle('collapsed');
      document.body.classList.toggle('sb-collapsed', now);
      try { localStorage.setItem('mc_sb', now ? '1' : '0'); } catch (e) { /* ignore */ }
      const tgBtn = $('sidebar-toggle');
      if (tgBtn) tgBtn.textContent = now ? '»' : '☰';
    };
    const tg = $('sidebar-toggle');
    if (tg) tg.addEventListener('click', toggleSb);
    const menuBtn = $('btn-menu');
    if (menuBtn) menuBtn.addEventListener('click', toggleSb);
    if (collapsed) { const tgBtn = $('sidebar-toggle'); if (tgBtn) tgBtn.textContent = '»'; }
    const isOwner = !!(state.user && (state.user.owner || state.user.role === 'admin'));
    const ownerGroup = $('sb-owner-group');
    if (ownerGroup) ownerGroup.classList.toggle('hidden', !isOwner);
    sb.querySelectorAll('.sb-item').forEach((item) => {
      if (item.id === 'btn-logout') return;
      item.addEventListener('click', () => {
        const tab = item.getAttribute('data-tab');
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
        if (act === 'refresh') { refreshAll(); return; }
        if (act === 'update') {
          if (window.amirppDesktop && window.amirppDesktop.checkUpdate) window.amirppDesktop.checkUpdate();
          else toast('التحديث بيشتغل من نسخة الويندوز', 'err');
          return;
        }
        goToSection(item.getAttribute('data-goto'), item.getAttribute('data-admin') === '1');
      });
    });
  }

  let lastPendingSeen = null;
  const paySeen = new Set();
  function payMethodLabel(m) { return m === 'vodafone' ? 'فودافون كاش' : m === 'instapay' ? 'إنستا باي' : '—'; }
  function payNotifyOpen(r) {
    showAdmin();
    const nav = document.querySelector('[data-goto="تأكيدات الدفع"]');
    if (nav) nav.click();
  }
  const PAY_REMIND_MS = 5 * 60 * 1000;
  const payRemind = new Map();
  window.__payAlertCount = 0;
  function payAlert(item, title) {
    window.__payAlertCount = (window.__payAlertCount || 0) + 1;
    const line = (item.username || '') + ' — ' + (item.package_label || '') + ' — ' + Number(item.price || 0).toLocaleString('en-US') + ' ج.م';
    toast(title + ': ' + line, 'ok');
    if (window.amirppDesktop && window.amirppDesktop.notify) window.amirppDesktop.notify(title, line);
    try {
      if (window.amirppDesktop && window.amirppDesktop.deskLog) {
        window.amirppDesktop.deskLog({ channel: 'facebook', action: 'pay-notify', detail: (item.username || '') + ' · ' + (item.package_label || '') + ' · ' + Number(item.price || 0) + ' ج.م · ' + title });
      }
    } catch (e) { /* ignore */ }
  }
  function showPayNotify(r) {
    const box = $('pay-notify');
    if (!box) return;
    if (box.querySelector('[data-id="' + r.id + '"]')) return;
    const card = el('div', 'pn-card');
    card.dataset.id = r.id;
    const head = el('div', 'pn-head');
    head.appendChild(el('span', 'pn-title', 'طلب دفع جديد'));
    head.appendChild(el('span', 'pn-time', timeStr(r.created_at)));
    card.appendChild(head);
    const rows = el('div', 'pn-rows');
    [
      ['العميل', r.username || '—'],
      ['الباقة', r.package_label || ('— ' + Number(r.count || 0).toLocaleString('en-US') + ' رسالة')],
      ['المبلغ', Number(r.price || 0).toLocaleString('en-US') + ' ج.م'],
      ['الطريقة', payMethodLabel(r.method)],
      ['حوّل من', r.payer || '—'],
      ['رقم العملية', r.txn_ref || '—'],
    ].forEach((pair) => {
      const row = el('div', 'pn-row' + (pair[0] === 'المبلغ' ? ' pn-row-amount' : ''));
      row.appendChild(el('span', 'pn-k', pair[0]));
      row.appendChild(el('span', 'pn-v', pair[1]));
      rows.appendChild(row);
    });
    card.appendChild(rows);
    const acts = el('div', 'pn-acts');
    const decide = async (action, btn) => {
      btn.disabled = true;
      const label = btn.textContent;
      btn.textContent = 'لحظة…';
      try {
        await api('/admin/receipts', { method: 'POST', body: { id: r.id, action } });
        card.remove();
        toast(action === 'approve' ? ('اتأكد والرصيد اتحمّل — ' + (r.username || '')) : ('الطلب اترفض — ' + (r.username || '')), 'ok');
        try { await loadAdmin(); } catch (e) { /* ignore */ }
        pollPayments(false);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = label;
        toast(e.message, 'err');
      }
    };
    const ok = el('button', 'btn small pn-btn pn-ok', 'موافقة');
    ok.addEventListener('click', () => decide('approve', ok));
    const no = el('button', 'btn small pn-btn pn-no', 'رفض');
    no.addEventListener('click', () => decide('reject', no));
    const view = el('button', 'btn small pn-btn pn-view', 'تفاصيل');
    view.addEventListener('click', () => { card.remove(); payNotifyOpen(r); });
    acts.appendChild(ok);
    acts.appendChild(no);
    acts.appendChild(view);
    card.appendChild(acts);
    box.appendChild(card);
    box.classList.remove('hidden');
  }
  async function pollPayments(first) {
    if (!state.user || !state.user.owner) return;
    try {
      const r = await api('/admin/receipts');
      const list = r.receipts || [];
      state.receipts = list;
      const pendingList = list.filter((x) => x.status === 'pending');
      const pending = pendingList.length;
      const badge = $('admin-badge');
      if (badge) { badge.textContent = pending; badge.classList.toggle('hidden', pending === 0); }
      if ($('os-pending')) $('os-pending').textContent = pending;
      const sbadge = $('sb-pending');
      if (sbadge) { sbadge.textContent = pending; sbadge.classList.toggle('hidden', pending === 0); }
      const chip = $('receipts-new');
      if (chip) { chip.textContent = pending + ' جديد'; chip.classList.toggle('hidden', !pending); }
      state.payPending = pendingList;
      try { renderNotifs(); } catch (e) { /* ignore */ }
      const stillPending = new Set(pendingList.map((x) => x.id));
      Array.from(payRemind.keys()).forEach((id) => {
        if (!stillPending.has(id)) {
          payRemind.delete(id);
          const card = $('pay-notify') ? $('pay-notify').querySelector('[data-id="' + id + '"]') : null;
          if (card) card.remove();
        }
      });
      pendingList.forEach((item) => {
        if (!state.user.owner) return;
        const fresh = (Date.now() - new Date(item.created_at).getTime()) < 30 * 60 * 1000;
        if (!paySeen.has(item.id)) {
          paySeen.add(item.id);
          if (first && !fresh) return;
          showPayNotify(item);
          payRemind.set(item.id, Date.now());
          payAlert(item, 'طلب دفع جديد');
          return;
        }
        const last = payRemind.get(item.id) || 0;
        if (Date.now() - last >= PAY_REMIND_MS) {
          payRemind.set(item.id, Date.now());
          showPayNotify(item);
          const card = $('pay-notify') ? $('pay-notify').querySelector('[data-id="' + item.id + '"]') : null;
          if (card) { card.classList.remove('pn-pulse'); void card.offsetWidth; card.classList.add('pn-pulse'); }
          payAlert(item, 'طلب دفع لسه مستني قرارك');
        }
      });
      if (!state.user.owner && lastPendingSeen !== null && pending > lastPendingSeen) {
        toast('وصلك تحويل جديد — ' + pending + ' قيد المراجعة', 'ok');
      }
      lastPendingSeen = pending;
    } catch (e) { /* ignore */ }
  }
  let payWatchStarted = false;
  let payWatchTries = 0;
  function watchNewPayments() {
    if (!state.user || !state.user.owner) {
      if (!payWatchStarted && payWatchTries < 60) {
        payWatchTries++;
        setTimeout(watchNewPayments, 2000);
      }
      return;
    }
    if (payWatchStarted) return;
    payWatchStarted = true;
    pollPayments(true);
    setInterval(() => { if (document.visibilityState === 'visible') pollPayments(false); }, 15000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pollPayments(false); });
  }
  window.__watchPay = watchNewPayments;

  async function refreshAll() {
    const btn = $('btn-refresh');
    if (btn) { btn.disabled = true; btn.textContent = 'بيحدّث…'; }
    try {
      if (typeof saveNow === 'function') { try { await saveNow(); } catch { /* ignore */ } }
      await enterApp();
      toast('اتحدّث من السيرفر', 'ok');
    } catch (e) {
      toast('مش قادر أحدّث: ' + e.message, 'err');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '⟳ تحديث'; }
    }
  }

  let welcomeTimer = null;
  function hideWelcome() {
    const m = $('modal-welcome');
    if (!m) return;
    m.classList.add('fading');
    setTimeout(() => { m.classList.add('hidden'); m.classList.remove('fading'); }, 260);
    if (welcomeTimer) { clearTimeout(welcomeTimer); welcomeTimer = null; }
  }
  function showWelcome(u) {
    const m = $('modal-welcome');
    if (!m) return;
    const name = String((u && (u.fullName || u.name || u.username)) || '').trim();
    const n = $('wc-name');
    if (n) n.textContent = name || 'صاحبي';
    const center = m.querySelector('.welcome-center');
    const t = tierOf(u);
    const tEl = $('wc-tier');
    const sEl = $('wc-sub');
    if (tEl) {
      if (isOwner(u)) tEl.innerHTML = 'المالك' + CROWN_SVG; else tEl.textContent = tierLabelOf(t, u);
      tEl.classList.toggle('hidden', t === 'normal');
      tEl.classList.toggle('plus', t === 'vip_plus');
    }
    if (sEl) {
      sEl.textContent = isOwner(u)
        ? 'صاحب البرنامج — كل الصلاحيات مفتوحة'
        : (t === 'vip_plus'
          ? 'عضو VIP ++ — أعلى باقة، رسايل غير محدودة'
          : (t === 'vip' ? 'عضو VIP — أهلاً بيك في النسخة المميزة' : ''));
      sEl.classList.toggle('hidden', t === 'normal');
    }
    if (center) { center.classList.toggle('vip', t !== 'normal'); center.classList.toggle('vip-plus', t === 'vip_plus'); }
    m.classList.remove('hidden', 'fading');
    if (center) { center.classList.remove('anim'); void center.offsetWidth; center.classList.add('anim'); }
    if (welcomeTimer) clearTimeout(welcomeTimer);
    welcomeTimer = setTimeout(hideWelcome, 3000);
  }

  async function enterApp() {
    const [res, logRes, shopRes] = await Promise.all([api('/state'), api('/log').catch(() => ({ log: [] })), api('/shop').catch(() => null)]);
    if (shopRes) state.shop = shopRes;
    state.data = ensureData(res.state);
    state.stats = res.stats || { sent: 0, seen: 0, reply: 0, failed: 0 };
    state.log = logRes.log || [];
    showApp();
    loadNotes();
    loadInvite();
    renderHeader();
    initSidebar();
    renderForm();
    renderContacts();
    renderStats();
    renderLog();
    renderChannels();
    renderPage();
    loadSenders();
    loadProtection();
    if (state.user.role === 'admin') {
      api('/admin/receipts').then((r) => {
        const pending = (r.receipts || []).filter((x) => x.status === 'pending').length;
        const badge = $('admin-badge');
        badge.textContent = pending;
        badge.classList.toggle('hidden', pending === 0);
        badge.classList.add('owner-badge-red');
      }).catch(() => {});
    }
  }


  // زرار المالك: حذف الإعلان من عند كل المستخدمين
  function wireAnnDel() {
    const delAll = $('announce-del-all');
    if (!delAll) return;
    const isOwner = !!(state.user && (state.user.owner || state.user.role === 'admin'));
    delAll.classList.toggle('hidden', !isOwner);
    if (!isOwner) return;
    delAll.onclick = async () => {
      if (!window.confirm('هتشيل الإعلان من عند كل المستخدمين. متأكد؟')) return;
      try {
        await api('/admin/announce', { method: 'POST', body: { text: '', link: '', expiresAt: '' } });
        $('announce-bar').classList.add('hidden');
        toast('اتشال الإعلان من عند الكل', 'ok');
      } catch (e) {
        toast((e && e.message) || 'مش قادر أشيل الإعلان', 'err');
      }
    };
  }

  // ---------- منبثقة فتح/تحميل البرنامج على شاشة الدخول ----------
  function inAppMode() {
    try {
      if (window.amirppDesktop) return true;
      if (navigator.standalone === true) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches && /Android/i.test(navigator.userAgent || '') && !/Chrome\//.test(navigator.userAgent || '')) return true;
      if (/AmirPP|Electron/i.test(navigator.userAgent || '')) return true;
    } catch (e) { /* ignore */ }
    return false;
  }
  if (inAppMode()) { try { document.documentElement.classList.add('in-app'); } catch (e) { /* ignore */ } }

  // بترجع true لو المنبثقة اتفتحت فعلًا، وfalse لو إحنا جوه البرنامج (مفيش داعي نطلب منه يفتحه)
  let cnChannel = '';
  let cnPages = [];
  let cnPoll = null;
  let cnTabUrl = '';

  function openTab(url) {
    try {
      if (window.amirppDesktop && typeof window.amirppDesktop.openExternal === 'function') {
        window.amirppDesktop.openExternal(url);
        return;
      }
    } catch (e) { /* ignore */ }
    // ممنوع فتح أي تاب من المتصفح — الربط من البرنامج بس
    if (typeof showAppGate === 'function' && typeof cnChannel === 'string' && cnChannel) { showAppGate(cnChannel); return; }
    toast('الربط بيتم من جوه برنامج Amir++ Sender', 'err');
  }

  function stopCnPoll() { if (cnPoll) { clearInterval(cnPoll); cnPoll = null; } }


  // شاشة إجبارية في المتصفح: الربط بيتم من البرنامج بس
  function showAppGate(ch) {
    let g = document.getElementById('app-gate');
    if (g) g.remove();
    g = document.createElement('div');
    g.id = 'app-gate';
    g.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.72);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
    const label = (CH_META[ch] && CH_META[ch].label) || 'القناة';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || window.innerWidth < 700;
    g.innerHTML =
      '<div style="background:#fff;border-radius:18px;max-width:420px;width:100%;padding:22px;text-align:center;font-family:inherit">' +
        '<div style="font-size:34px">🔒</div>' +
        '<h3 style="margin:8px 0 6px;font-size:18px;font-weight:900">الربط بيتم من برنامج Amir++ Sender</h3>' +
        '<p style="margin:0 0 14px;font-size:13px;line-height:1.7;color:#475569">' + (isMobile
          ? ('ربط ' + label + ' وقراءة الصفحات وحسابات الإعلانات والإرسال — كل ده بيتم من برنامج الكمبيوتر (Amir++ Sender)، ومش ممكن يتم من المتصفح على الموبايل.')
          : ('ربط ' + label + ' وقراءة الصفحات وحسابات الإعلانات والإرسال — كل ده بيتم جوه البرنامج، مش من المتصفح. افتح البرنامج واربط من هناك.')) + '</p>' +
        (isMobile ? '' : '<button id="ag-open" style="width:100%;padding:12px;border:0;border-radius:11px;background:#2563eb;color:#fff;font-weight:800;font-size:15px;margin-bottom:8px;cursor:pointer">افتح البرنامج</button>') +
        '<button id="ag-dl" style="width:100%;padding:12px;border:1.5px solid #cbd5e1;border-radius:11px;background:#f8fafc;color:#0f172a;font-weight:800;font-size:15px;margin-bottom:8px;cursor:pointer">حمّل البرنامج</button>' +
        '<button id="ag-back" style="width:100%;padding:10px;border:0;border-radius:11px;background:transparent;color:#64748b;font-weight:700;font-size:14px;cursor:pointer">العودة</button>' +
      '</div>';
    document.body.appendChild(g);
    const agOpen = document.getElementById('ag-open');
    if (agOpen) agOpen.onclick = () => { try { location.href = 'amirpp://connect/' + ch; } catch (e) { /* ignore */ } };
    document.getElementById('ag-dl').onclick = () => { location.href = '/dl/latest/Amir-Sender-Setup.exe'; };
    document.getElementById('ag-back').onclick = () => g.remove();
  }

  async function cnCheckOnce() {
    if (!cnChannel) return false;
    try {
      const r = await api('/accounts');
      const row = (r.accounts || []).find((x) => x.channel === cnChannel && x.status === 'connected');
      if (row) {
        stopCnPoll();
        cnDone = true;
        const m = $('modal-connect');
        if (m) m.classList.add('hidden');
        renderAccounts();
        toast('اتربط ' + ((CH_META[cnChannel] && CH_META[cnChannel].label) || '') + ' ✅ ' + (row.page_name || row.account_name || ''), 'ok');
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  async function cnMarkFailed(ch) {
    if (!ch) return;
    try { await api('/connect/fail', { method: 'POST', body: { channel: ch } }); } catch (e) { /* ignore */ }
    renderAccounts();
  }

  let cnDeadline = 0;
  let cnDone = false;

  let ppChannel = 'facebook';

  function withTimeout(pr, ms, onTimeout) {
    return new Promise((resolve) => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; resolve(onTimeout); } }, ms);
      Promise.resolve(pr).then((v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } })
        .catch(() => { if (!done) { done = true; clearTimeout(t); resolve(onTimeout); } });
    });
  }

  async function openPagePicker() {
    const m = $('modal-page-pick');
    const box = $('pp-list');
    if (!m || !box) return;
    const ppCancel = $('pp-cancel');
    if (ppCancel) ppCancel.onclick = () => m.classList.add('hidden');
    m.onclick = (ev) => { if (ev.target === m) m.classList.add('hidden'); };
    box.innerHTML = '<div class="tiny muted">بجيب صفحاتك…</div>';
    m.classList.remove('hidden');

    const desk = (window.amirppDesktop && (typeof window.amirppDesktop.pagesScan === 'function' || typeof window.amirppDesktop.channelStatus === 'function')) ? window.amirppDesktop : null;
    let status = 'web';
    let livePages = [];
    let probeErr = '';
    const T = 60000; // قراءة الصفحات بقت من أكتر من مصدر — بتاخد وقت أطول

    if (desk) {
      box.innerHTML = '<div class="tiny muted">بقرا صفحاتك من كل المصادر… (المملوكة + اللي أنت مدير فيها — ممكن تاخد ٢٠ ثانية)</div>';
      let sc = null;
      if (typeof desk.pagesScan === 'function') {
        sc = await withTimeout(desk.pagesScan({ channel: 'facebook' }), T, { ok: false, reason: 'timeout', error: 'القراءة خدت وقت طويل' });
        if (sc && sc.ok) {
          status = 'connected';
          livePages = (sc.pages || []).map((x) => (typeof x === 'string' ? { name: x } : x));
        } else {
          status = (sc && sc.reason) || 'read_failed';
          probeErr = (sc && sc.error) || '';
        }
      } else {
        const st = await withTimeout(desk.channelStatus({ channel: 'facebook', senderId: 'main', reload: false }), T, { ok: false, status: 'error', error: 'القراءة خدت وقت طويل' });
        if (st && st.ok === false) { probeErr = st.error || ''; status = st.status === 'off' ? 'off' : 'read_failed'; }
        else if (st && st.status) { status = st.status; livePages = st.pages || []; }
        else status = 'read_failed';
      }
      if (probeErr && desk.deskLog) { try { await withTimeout(desk.deskLog({ channel: 'facebook', action: 'pages-fail', detail: String(probeErr).slice(0, 200) }), 5000, null); } catch (e) { /* ignore */ } }
    }

    if (livePages.length) {
      try {
        const mapped = livePages.map((x, i) => {
          const o = (typeof x === 'string') ? { name: x } : x;
          return { id: String(o.id || ('desk-' + i + '-' + String(o.name || '').replace(/\s+/g, '-').slice(0, 20))).slice(0, 40), name: String(o.name || '').slice(0, 80), picture: String(o.picture || ''), ig: o.ig || null };
        });
        await withTimeout(api('/connect/pages', { method: 'POST', body: { channel: 'facebook', pages: mapped } }), 12000, null);
      } catch (e) { /* ignore */ }
      box.innerHTML = '';
      const list = livePages.map((x) => (typeof x === 'string' ? { name: x } : x));
      list.forEach((pg) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pp-item';
        const nm = String(pg.name || '').trim();
        const looksNumeric = /^\d{6,}$/.test(nm) || /^صفحة\s*\d+$/.test(nm);
        const title = (nm && !looksNumeric) ? nm : 'صفحة بدون اسم';
        b.innerHTML = (pg.picture ? '<img class="pp-img" src="' + String(pg.picture).replace(/"/g, '') + '" alt="">' : '<span class="pp-ph">f</span>') +
          '<span class="pp-txt"><b>' + title + '</b><small dir="ltr">' + String(pg.id || '') + '</small></span>';
        b.addEventListener('click', async () => {
          try {
            await api('/connect/pick-page', { method: 'POST', body: { pageId: pg.id, pageName: pg.name } });
            m.classList.add('hidden');
            renderAccounts();
            toast('اتربطت صفحة ' + pg.name + ' ✅', 'ok');
          } catch (e) { toast(e.message || 'مش قادر أختار', 'err'); }
        });
        box.appendChild(b);
      });
      return;
    }

    // مفيش قائمة: نقول السبب الحقيقي + إدخال يدوي دايمًا
    const reasonTxt = status === 'off'
      ? 'جلسة فيسبوك مش متصلة — اضغط «ربط» واعمل دخول الأول.'
      : status === 'needs_qr'
        ? 'محتاج تسكان كود واتساب الأول.'
        : status === 'permissions'
          ? 'الجلسة متصلة بس مفيش صلاحية قراءة الصفحات — افتح أدوات الأعمال في البوابة واقبل الصلاحيات.'
          : status === 'timeout'
            ? 'قراءة الصفحات خدت وقت طويل ومكملتش.'
            : status === 'connected'
              ? 'الجلسة متصلة ✅ بس مفيش صفحات ظهرت للحساب ده.'
              : 'قراءة الصفحات فشلت.';
    box.innerHTML = '<div class="tiny" style="color:#b91c1c;font-weight:800">' + reasonTxt +
      (probeErr ? ' <span class="muted">(' + String(probeErr).replace(/[<>&]/g, '').slice(0, 120) + ')</span>' : '') + '</div>';
    const inp = document.createElement('input');
    inp.id = 'pp-manual';
    inp.placeholder = 'اسم الصفحة أو ID';
    inp.className = 'input';
    box.appendChild(inp);
    const b = document.createElement('button');
    b.className = 'btn primary lg';
    b.textContent = 'اربط الصفحة';
    b.onclick = async () => {
      const v = (inp.value || '').trim();
      if (!v) return;
      try { await api('/connect/pick-page', { method: 'POST', body: { pageId: v, pageName: v } }); m.classList.add('hidden'); renderAccounts(); toast('اتربطت الصفحة ✅', 'ok'); }
      catch (e) { toast(e.message || 'مش قادر أربط', 'err'); }
    };
    box.appendChild(b);
    const retry = document.createElement('button');
    retry.className = 'btn ghost lg';
    retry.textContent = 'جرّب تقرا الصفحات تاني';
    retry.onclick = () => openPagePicker();
    box.appendChild(retry);
    if (desk) {
      const go = document.createElement('button');
      go.className = 'btn ghost lg';
      go.textContent = 'افتح البوابة';
      go.onclick = () => { const mm = $('modal-page-pick'); if (mm) mm.classList.add('hidden'); openConnect('facebook'); };
      box.appendChild(go);
    }
  }

  async function runChannelTest() {
    const d = window.amirppDesktop;
    if (!d || typeof d.testSend !== 'function') { toast('اختبار الإرسال شغال جوه البرنامج بس', 'err'); return; }
    const toEl = $('cn-test-to');
    const to = toEl ? toEl.value : '';
    const btn = $('cn-test');
    const hint = $('cn-hint');
    if (btn) { btn.disabled = true; btn.textContent = 'بيبعت…'; }
    if (hint) hint.textContent = 'بنبعت رسالة تجريبية ونتأكد إنها ظهرت…';
    try {
      const r = await d.testSend({ channel: cnChannel, to: to, text: 'رسالة تجريبية من Amir++ Sender ✅' });
      const ok = !!(r && r.ok);
      if (hint) {
        hint.textContent = ok
          ? (cnChannel === 'whatsapp' ? ('تم الإرسال والرسالة ظهرت في المحادثة (' + (r.tick || '') + ')') : 'الصفحة جاهزة للإرسال ومربع الكتابة شغال')
          : ('الاختبار مافحش: ' + ((r && r.error) || 'سبب غير معروف'));
      }
      toast(ok ? 'الإرسال شغال' : 'الإرسال مش شغال', ok ? 'ok' : 'err');
    } catch (e) {
      if (hint) hint.textContent = 'الاختبار فشل: ' + (e.message || e);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'أرسل رسالة تجريبية'; }
    }
  }

  async function openConnect(ch) {
    const meta = CH_META[ch] || { label: ch };
    // بنفتح التاب فورًا جوه ضغطة المستخدم (قبل أي await) عشان المتصفح ميعتبرهوش popup محجوب
    // مفيش فتح أي تاب أو نافذة من المتصفح — الربط من البرنامج بس (شاشة إجبارية)
    let preWin = null;
    let deskOpened = false;
    try {
      const d = window.amirppDesktop;
      // نافذة بوابة واحدة بس: لو البرنامج فيه بوابة، منفتحش نافذة تسجيل دخول منفصلة كمان
      if (d && typeof d.gatewayOpen === 'function') {
        const r = await d.gatewayOpen({ channel: ch });
        deskOpened = !!(r && r.ok);
      } else if (d && typeof d.channelConnect === 'function') {
        const r = await d.channelConnect({ channel: ch, senderId: 'main' });
        deskOpened = !!(r && r.ok);
      }
    } catch (e) { deskOpened = false; }
    let info = null;
    try { info = await api('/connect/start', { method: 'POST', body: { channel: ch } }); }
    catch (e) {
      if (preWin && !preWin.closed) { try { preWin.close(); } catch (err) { /* ignore */ } }
      toast(e.message || 'مش قادر أبدأ الربط', 'err');
      return;
    }
    cnChannel = ch;
    cnDone = false;
    cnTabUrl = info.url || '';
    let opened = false;
    // جوه البرنامج: الربط لازم يفتح نافذة جلسة داخل البرنامج نفسه (مش متصفح خارجي)
    const desk = window.amirppDesktop && (typeof window.amirppDesktop.gatewayOpen === 'function' || typeof window.amirppDesktop.channelConnect === 'function') ? window.amirppDesktop : null;
    if (desk) {
      try {
        if (typeof desk.gatewayOpen === 'function') { if (!deskOpened) await desk.gatewayOpen({ channel: ch }); }
        else await desk.channelConnect({ channel: ch, senderId: 'main' });
        opened = true;
        if (cnPoll) { clearInterval(cnPoll); cnPoll = null; }
        cnPoll = setInterval(async () => {
          try {
            const st = await desk.channelStatus({ channel: ch, senderId: 'main' });
            // نعبّي خانة الاسم من الجلسة نفسها أول ما نعرفها
            if (st && (st.name || st.handle || st.account)) {
              const nmEl = $('cn-name');
              const auto = String(st.name || st.handle || st.account || '').trim();
              if (nmEl && auto && !String(nmEl.value || '').trim()) nmEl.value = auto;
            }
            if (st && st.status === 'connected') {
              stopCnPoll();
              const nm2 = st.name || (st.pages && st.pages[0]) || (st.handles && st.handles[0]) || st.account || '';
              try { await api('/accounts/connect', { method: 'POST', body: { channel: ch, pageName: nm2 || 'حسابي', accountName: nm2 || 'حسابي' } }); } catch (e) { /* ignore */ }
              cnDone = true;
              const mm = $('modal-connect');
              if (mm) mm.classList.add('hidden');
              renderAccounts();
              toast('اتربط ' + meta.label + ' ✅ ' + (nm2 || ''), 'ok');
            }
          } catch (e) { /* ignore */ }
        }, 3000);
      } catch (e) { opened = false; }
    }
    try {
      if (!desk && window.amirppDesktop && typeof window.amirppDesktop.openExternal === 'function') {
        window.amirppDesktop.openExternal(cnTabUrl);
        opened = true;
      } else if (!desk && preWin && !preWin.closed) {
        preWin.location.href = cnTabUrl;
        opened = true;
      }
    } catch (e) { opened = false; }
    if (!opened && !desk) { showAppGate(ch); return; }
    const m = $('modal-connect');
    if (!m) return;
    const testBtn = $('cn-test');
    if (testBtn && !testBtn.dataset.wired) { testBtn.dataset.wired = '1'; testBtn.addEventListener('click', runChannelTest); }
    if ($('cn-title')) $('cn-title').textContent = 'ربط ' + meta.label;
    if ($('cn-sub') && desk) {
      $('cn-sub').textContent = ch === 'whatsapp'
        ? 'فتحنا بوابة واتساب جوه البرنامج — امسح الكود من موبايلك (واتساب ← الأجهزة المرتبطة ← ربط جهاز)، والجلسة بتتحفظ جوه البرنامج.'
        : 'فتحنا بوابة صغيرة جوه البرنامج — سجّل دخولك فيها، اختار الصفحة وحساب الإعلانات، والجلسة بتتحفظ جوه البرنامج (مش في المتصفح).';
    } else if ($('cn-sub')) {
      $('cn-sub').textContent = ch === 'whatsapp'
        ? 'فتحنا تاب واتساب ويب — امسح الكود من موبايلك (واتساب ← الأجهزة المرتبطة ← ربط جهاز).'
        : ch === 'instagram' && info.mode !== 'oauth'
          ? 'فتحنا تاب إنستجرام الرسمي — سجّل دخولك فيه بنفسك (الباسورد مابيعديش علينا ومش بيتخزن)، وبعدها اكتب @اسم_الحساب هنا واضغط «أكد الربط».'
          : info.mode === 'oauth'
            ? 'فتحنا تاب فيسبوك — سجّل دخولك ووافق على الصلاحيات، والحساب بيتسجل لوحده.'
            : 'فتحنا تاب ' + meta.label + ' — سجّل دخولك فيه، وبعدها اكتب اسم الصفحة/الحساب هنا واضغط «أكد الربط».';
    }
    const field = $('cn-field');
    if (field) field.classList.toggle('hidden', info.mode === 'oauth');
    if ($('cn-label')) $('cn-label').textContent = ch === 'facebook' ? 'اسم الصفحة' : (ch === 'instagram' ? '@اسم حساب إنستجرام' : 'اسم الحساب / الرقم');
    const nm = $('cn-name');
    if (nm) nm.value = '';
    cnPages = [];
    try {
      const pr = await api('/connect/pages?channel=' + encodeURIComponent(ch));
      cnPages = (ch === 'facebook' || ch === 'instagram') ? ((pr && ((pr.pages || []).concat(pr.igs || []))) || []) : [];
      if (nm) { nm.removeAttribute('list'); }
      if (nm && ch === 'whatsapp') { nm.placeholder = 'اسم الحساب أو الرقم (بيتقرا لوحده من واتساب)'; }
      if (nm && cnPages.length) {
        let dl = document.getElementById('cn-pages');
        if (!dl) { dl = document.createElement('datalist'); dl.id = 'cn-pages'; document.body.appendChild(dl); }
        dl.innerHTML = cnPages.map((x) => '<option value="' + String(x.name || '').replace(/"/g, '&quot;') + '"></option>').join('');
        nm.setAttribute('list', 'cn-pages');
        nm.placeholder = 'اكتب أول حرفين واختار من القايمة';
      }
    } catch (e) { cnPages = []; }
    if ($('cn-hint')) {
      $('cn-hint').innerHTML = '';
      if (!opened) {
        const a = document.createElement('a');
        a.href = cnTabUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = 'لو التاب مفتحش، اضغط هنا لفتح صفحة ' + meta.label;
        $('cn-hint').appendChild(a);
      } else {
        $('cn-hint').textContent = info.mode === 'oauth' ? 'مستني موافقة فيسبوك…' : 'مستني التأكيد…';
      }
    }
    m.classList.remove('hidden');
    stopCnPoll();
    cnDeadline = Date.now() + 180000;
    cnPoll = setInterval(() => {
      if (Date.now() > cnDeadline) {
        stopCnPoll();
        const mm = $('modal-connect');
        if (mm) mm.classList.add('hidden');
        cnMarkFailed(cnChannel);
        toast('الربط متمش — جرّب تاني', 'err');
        return;
      }
      cnCheckOnce();
    }, 3000);
  }

  (function handleConnectReturn() {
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

  async function loadAbuse() {
    const box = $('abuse-list');
    if (!box) return;
    let data = null;
    try { data = await api('/admin/abuse'); } catch (e) { box.innerHTML = '<div class="tiny muted">مش قادر أجيب السجل</div>'; return; }
    const flags = (data && data.flags) || [];
    if ($('abuse-count')) $('abuse-count').textContent = String(flags.filter((f) => f.status === 'open').length);
    if (!flags.length) { box.innerHTML = '<div class="tiny muted">مفيش حاجة مشبوهة لحد الآن ✅</div>'; return; }
    box.innerHTML = '';
    flags.slice(0, 50).forEach((f) => {
      const row = document.createElement('div');
      row.className = 'abuse-row';
      row.innerHTML = '<span class="ab-user">' + String(f.username || f.user_id || '—') + '</span>' +
        '<span class="ab-detail">' + String(f.detail || f.kind || '') + ' · ' + String(f.created_at || '').slice(0, 16) + (f.status !== 'open' ? ' · ' + f.status : '') + '</span>';
      if (f.status === 'open' && f.user_id) {
        const b = document.createElement('button');
        b.className = 'btn small danger-ghost';
        b.textContent = 'بلوك';
        b.onclick = async () => {
          if (!confirm('تحظر الحساب ده؟')) return;
          try { await api('/admin/abuse/block', { method: 'POST', body: { userId: f.user_id, reason: f.detail } }); loadAbuse(); toast('اتحظر', 'ok'); } catch (e) { toast(e.message, 'err'); }
        };
        const d = document.createElement('button');
        d.className = 'btn small ghost';
        d.textContent = 'تجاهل';
        d.onclick = async () => { try { await api('/admin/abuse/dismiss', { method: 'POST', body: { id: f.id } }); loadAbuse(); } catch (e) { toast(e.message, 'err'); } };
        row.appendChild(b); row.appendChild(d);
      }
      box.appendChild(row);
    });
  }

  async function initPricesEditor() {
    const box = $('prices-rows');
    if (!box) return;
    const setSt = (el, ok, msg) => {
      if (!el) return;
      el.textContent = msg;
      el.classList.toggle('ok', ok);
      el.classList.toggle('err', !ok);
    };
    let data = null;
    try { data = await api('/admin/settings'); } catch (e) { box.innerHTML = '<div class="tiny muted">مش قادر أجيب الأسعار</div>'; return; }
    const pkgs = Array.isArray(data.packages) ? data.packages : [];
    box.innerHTML = '';
    pkgs.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'prow';
      row.innerHTML = '<label class="field">البند<input class="p-label" value="' + String(p.label || '').replace(/"/g, '&quot;') + '"></label>' +
        '<label class="field">عدد الرسايل<input class="p-count" type="number" min="0" dir="ltr" value="' + Number(p.count || 0) + '"></label>' +
        '<label class="field">السعر (جنيه)<input class="p-price" type="number" min="1" dir="ltr" value="' + Number(p.price || 0) + '"></label>' +
        '<div><button class="btn small primary p-save" type="button">حفظ</button><div class="st"></div></div>';
      box.appendChild(row);
      row.querySelector('.p-save').addEventListener('click', async () => {
        const btn = row.querySelector('.p-save');
        const st = row.querySelector('.st');
        btn.disabled = true;
        setSt(st, true, 'بيتحفظ…');
        try {
          await api('/admin/price-row', { method: 'POST', body: {
            index: i,
            label: row.querySelector('.p-label').value,
            count: Number(row.querySelector('.p-count').value) || 0,
            price: Number(row.querySelector('.p-price').value) || 0,
          } });
          setSt(st, true, 'تم الحفظ ✓');
        } catch (e) {
          setSt(st, false, 'لم يتم الحفظ: ' + (e.message || 'خطأ'));
        } finally { btn.disabled = false; }
      });
    });
    const d = data.discount || {};
    if ($('disc-percent')) $('disc-percent').value = Number(d.percent || 0);
    if ($('disc-ends')) $('disc-ends').value = String(d.endsAt || '').slice(0, 10);
    if ($('disc-active')) $('disc-active').checked = !!d.active;
    const ds = $('disc-save');
    if (ds) ds.addEventListener('click', async () => {
      const st = $('disc-status');
      ds.disabled = true;
      setSt(st, true, 'بيتحفظ…');
      try {
        await api('/admin/price-discount', { method: 'POST', body: {
          percent: Number($('disc-percent').value) || 0,
          endsAt: $('disc-ends').value || '',
          active: !!($('disc-active') && $('disc-active').checked),
        } });
        setSt(st, true, 'تم الحفظ ✓');
      } catch (e) { setSt(st, false, 'لم يتم الحفظ: ' + (e.message || 'خطأ')); }
      finally { ds.disabled = false; }
    });
  }

  (function initMobileSidebar() {
    const sb = document.getElementById('sidebar');
    const btn = document.getElementById('btn-menu');
    if (!sb || !btn) return;
    const ov = document.createElement('div');
    ov.className = 'sb-overlay';
    document.body.appendChild(ov);
    const close = () => { sb.classList.remove('open'); ov.classList.remove('on'); };
    btn.addEventListener('click', () => {
      const open = !sb.classList.contains('open');
      sb.classList.toggle('open', open);
      ov.classList.toggle('on', open);
    });
    ov.addEventListener('click', close);
    sb.querySelectorAll('.sb-item').forEach((a) => a.addEventListener('click', close));
  })();

  (function initConnectModal() {
    const m = $('modal-connect');
    if (!m) return;
    const back = $('cn-back');
    if (back) back.onclick = () => { stopCnPoll(); m.classList.add('hidden'); if (!cnDone) cnMarkFailed(cnChannel); };
    const reopen = $('cn-reopen');
    if (reopen) reopen.onclick = () => { if (cnTabUrl) openTab(cnTabUrl); };
    const ok = $('cn-confirm');
    if (ok) ok.onclick = async () => {
      const nm = $('cn-name');
      let name = String((nm && nm.value) || '').trim();
      if (!name) {
        // نقرا الاسم من الجلسة نفسها بدل ما نطلب من المستخدم يكتبه
        try {
          const d2 = window.amirppDesktop;
          const st2 = (d2 && typeof d2.channelStatus === 'function') ? await d2.channelStatus({ channel: cnChannel, senderId: 'main' }) : null;
          name = String((st2 && (st2.name || st2.handle || st2.account)) || '').trim();
          if (name && nm) nm.value = name;
        } catch (e) { /* ignore */ }
      }
      if (!name) { toast(cnChannel === 'facebook' ? 'اكتب اسم الصفحة الأول' : 'اكتب اسم الحساب أو الرقم الأول', 'err'); return; }
      const hit = (cnPages || []).find((x) => String(x.name || '').trim() === name);
      ok.disabled = true;
      try {
        if (hit && hit.id && cnChannel !== 'whatsapp') {
          await api('/connect/pick-page', { method: 'POST', body: { pageId: hit.id } });
        } else {
          await api('/accounts/connect', { method: 'POST', body: { channel: cnChannel, pageName: name, accountName: name } });
        }
        stopCnPoll();
        cnDone = true;
        m.classList.add('hidden');
        renderAccounts();
        toast('اتربط ' + ((CH_META[cnChannel] && CH_META[cnChannel].label) || '') + ' ✅', 'ok');
      } catch (e) { toast(e.message || 'مش قادر أربط', 'err'); }
      finally { ok.disabled = false; }
    };
    window.addEventListener('focus', () => { if (cnChannel && cnPoll) cnCheckOnce(); });
  })();

  function showAppChoice(reason) {
    if (inAppMode()) return false;
    const m = $('modal-app-choice');
    if (!m) return false;
    const copy = {
      start: ['افتح البرنامج عشان تبدأ الإعلان', 'الإرسال الفعلي بيتم من برنامج الويندوز على جهازك — افتح البرنامج، أو نزّله الأول لو مش مثبت.'],
      connect: ['افتح البرنامج عشان تربط حساب القناة', 'ربط فيسبوك / انستجرام / واتساب بيتم من جوه البرنامج على جهازك.'],
      download: ['افتح البرنامج على جهازك', 'تقدر تفتح النسخة المثبتة عندك على طول، أو تنزّلها لو لسه مفيش.'],
    };
    const c = copy[reason] || copy.download;
    if ($('ac-title')) $('ac-title').textContent = c[0];
    if ($('ac-sub')) $('ac-sub').textContent = c[1];
    const hint = $('ac-hint');
    if (hint) hint.textContent = '';
    m.classList.remove('hidden');
    const close = () => { m.classList.add('hidden'); };
    const back = $('ac-back');
    if (back) back.onclick = close;
    const openBtn = $('ac-open');
    if (openBtn) openBtn.onclick = () => {
      if (hint) hint.textContent = 'بنجهز البرنامج…';
      let opened = false;
      const onBlur = () => { opened = true; };
      window.addEventListener('blur', onBlur, { once: true });
      try { window.location.href = 'amirpp://open'; } catch { /* ignore */ }
      setTimeout(() => {
        window.removeEventListener('blur', onBlur);
        if (opened) { if (hint) hint.textContent = 'اتفتح البرنامج على جهازك ✅'; setTimeout(close, 900); return; }
        if (hint) hint.innerHTML = 'البرنامج مش مثبت على الجهاز ده — <a href="/download">نزّله من هنا</a> وبعدين اضغط «فتح البرنامج».';
      }, 1800);
    };
    return true;
  }

  // أي زرار تحميل برنامج بيفتح منبثقة فتح/تحميل (مش تحميل مباشر)
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href="/download"]') : null;
    if (!a) return;
    if (a.closest('#modal-app-choice')) return;
    if (showAppChoice('download')) e.preventDefault();
  }, true);

  // منيو الحساب من الشريط العلوي
  (function initAcctMenu() {
    const chip = $('acct-chip');
    const menu = $('acct-menu');
    if (!chip || !menu) return;
    const toggle = (e) => {
      if (e && e.target && e.target.closest && e.target.closest('#acct-avatar')) return;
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

  function paintSplashLogo() {
    try {
      const el = document.getElementById('splash-logo');
      if (!el) return;
      const prof = JSON.parse(localStorage.getItem('amirpp.profile') || 'null') || {};
      if (prof && prof.avatar) {
        el.style.background = 'transparent';
        el.innerHTML = '<img src="' + prof.avatar + '" style="width:64px;height:64px;border-radius:50%;object-fit:cover" alt="">';
      }
    } catch (e) { /* ignore */ }
  }
  paintSplashLogo();

  // طلب إذن الإشعارات تلقائيًا أول تشغيل
  (function autoAskNotifications() {
    try {
      if (!('Notification' in window)) return;
      if (Notification.permission === 'granted') return;
      if (Notification.permission === 'denied') {
        if (localStorage.getItem('amirpp.notifAsked') !== 'denied') {
          localStorage.setItem('amirpp.notifAsked', 'denied');
          setTimeout(() => toast('الإشعارات مقفولة من ويندوز — افتح إعدادات الإشعارات وفعّل Amir++ Sender عشان توصلك', 'err'), 2500);
        }
        return;
      }
      localStorage.setItem('amirpp.notifAsked', '1');
      Notification.requestPermission().catch(() => {});
    } catch (e) { /* ignore */ }
  })();

  async function boot() {
    try {
      await bootInner();
    } catch (e) {
      document.title = 'ERR:' + ((e && e.message) || e);
    } finally {
      const sp = document.getElementById('boot-splash');
      if (sp) sp.remove();
    }
  }

  async function bootInner() {
    bind();
    const params = new URLSearchParams(location.search);
    const refParam = (params.get('ref') || '').trim().toUpperCase();
    if (location.pathname === '/reset' && params.get('t')) {
      state.resetToken = params.get('t');
      showReset();
      try {
        const info = await api('/reset/' + state.resetToken);
        $('reset-user').textContent = 'الحساب: ' + info.username;
      } catch (e) {
        $('reset-error').textContent = e.message;
        $('reset-error').classList.remove('hidden');
        $('reset-save').disabled = true;
      }
      return;
    }
    let me = null;
    try {
      me = await api('/me');
    } catch {
      showLogin();
      if (refParam && $('signup-ref')) {
        $('signup-ref').value = refParam;
        if ($('go-signup')) $('go-signup').click();
      }
      return;
    }
    state.user = me.user;
    try {
      await enterApp();
    } catch (e) {
      showApp();
      if (window.__errs) window.__errs.push('enterApp:' + ((e && e.message) || e));
    }
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  }

  /* ===== إشعارات الرسائل الجاية من القنوات المربوطة ===== */

  const PC_ICONS = {
    crown: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7.6l3.9 2.8L12 3.9l5.1 6.5L21 7.6l-1.9 10.1H4.9L3 7.6zm2.9 12h12.2v1.7H5.9v-1.7z"/></svg>',
    gem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h10l4 5.5-9 11.5L3 9l4-5.5z"/><path d="M3 9h18M9.5 3.5 8 9l4 11.5L16 9l-1.5-5.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 4.5C10.5 4.5 4.5 9.6 4.5 16c0 1.9.9 3.5.9 3.5S8.4 11 20 4.5z"/><path d="M5.4 19.5C8 15 12 11.6 17 9.5"/></svg>',
  };
  function planChipOf(u) {
    if (!u) return { label: 'مجاني', key: 'free', planId: '', ico: '' };
    if (u.owner) return { label: 'المالك', key: 'owner', ico: 'crown', planId: '' };
    const t = String(u.tier || '').toLowerCase();
    const pid = String(u.planId || '');
    if (u.unlimited || t === 'vip_plus' || pid === 'p5') return { label: 'VIP ++', key: 'vipplus', ico: 'gem', planId: pid };
    if (t === 'vip') return { label: 'VIP', key: 'vip', ico: 'gem', planId: pid };
    if (pid === 'p1') return { label: 'اقتصادي', key: 'eco', ico: 'leaf', planId: pid };
    if (pid === 'p2' || pid === 'p3' || pid === 'p4') return { label: 'ممتاز', key: 'premium', ico: 'shield', planId: pid };
    return { label: 'مجاني', key: 'free', planId: pid, ico: '' };
  }
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

  function payNotifItem(r) {
    const method = r.method === 'vodafone' ? 'فودافون كاش' : r.method === 'instapay' ? 'إنستا باي' : '—';
    return '<button class="np-item unread np-pay" data-pay="' + esc(r.id) + '" type="button">' +
      '<span class="np-ico np-ico-pay">💳</span>' +
      '<span class="np-main"><span class="np-top"><span class="np-name">طلب دفع — ' + esc(r.username || 'عميل') + '</span><span class="np-time">' + relTime(new Date(r.created_at).getTime()) + '</span></span>' +
      '<span class="np-txt">' + esc((r.package_label || '') + ' · ' + Number(r.price || 0).toLocaleString('en-US') + ' ج.م · ' + method + (r.txn_ref ? ' · عملية ' + r.txn_ref : '')) + '</span></span>' +
      '<span class="np-dot"></span></button>';
  }

  function renderNotifs() {
    const list = $('notif-list');
    const badge = $('notif-count');
    if (!list) return;
    const payList = (state.payPending || []);
    const unread = NOTIFS.filter((m) => m.direction === 'in' && !m.read).length + payList.length;
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);
    }
    const bell = $('btn-notif');
    if (bell) bell.classList.toggle('has-unread', unread > 0);
    if (!NOTIFS.length && !payList.length) {
      list.innerHTML = '<div class="np-empty">مفيش رسايل جديدة.<br>أول ما حد يبعتلك رسالة على فيسبوك أو إنستجرام أو واتساب هتلاقيها هنا.</div>';
      return;
    }
    list.innerHTML = payList.map(payNotifItem).join('') + NOTIFS.map((m) => {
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
      if (el.getAttribute('data-pay')) { el.addEventListener('click', () => openPayRequest(el.getAttribute('data-pay'))); return; }
      el.addEventListener('click', () => openConv(el.getAttribute('data-cid')));
    });
  }

  async function openPayRequest(id) {
    toggleNotif(false);
    try {
      showAdmin();
      await loadAdmin();
      const nav = document.querySelector('[data-goto="تأكيدات الدفع"]');
      if (nav) nav.click();
      setTimeout(() => {
        const row = document.querySelector('#admin-receipts tr[data-rid="' + id + '"]');
        if (row) {
          row.scrollIntoView({ block: 'center', behavior: 'smooth' });
          row.classList.add('row-flash');
          setTimeout(() => row.classList.remove('row-flash'), 4000);
        }
      }, 500);
    } catch (e) { /* ignore */ }
  }
  window.__openPayRequest = openPayRequest;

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
    const pc = $('plan-chip');
    if (pc) pc.addEventListener('click', () => {
      const u = state.user || {};
      if (u.owner) { location.href = '/plans'; return; }
      location.href = '/plans' + (u.planId ? '?cur=' + encodeURIComponent(u.planId) : '');
    });
    loadNotifs();
    setInterval(() => { if (document.body.classList.contains('authed') && document.visibilityState === 'visible') loadNotifs(); }, 60000);
  }

  document.addEventListener('DOMContentLoaded', () => { setTimeout(wireNotifs, 400); });

  document.addEventListener('DOMContentLoaded', () => { renderLoginPlans(); boot(); });
})();
