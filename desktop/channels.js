// إدارة جلسات القنوات (فيسبوك / إنستجرام / واتساب) — جلسة محفوظة لكل حساب،
// مع تهدئة عشوائية، حد يومي، توقف تلقائي عند تحذير أو تسجيل خروج، وتسجيل كل خطوة.
// الملف ده منطق نقي (من غير electron) عشان يتجرب ويتقرأ لوحده.

const fs = require('fs');
const path = require('path');

const LOGIN_URL = {
  facebook: 'https://business.facebook.com/latest/business_home',
  instagram: 'https://business.facebook.com/latest/business_home',
  whatsapp: 'https://web.whatsapp.com/',
};

const HOME_URL = {
  facebook: 'https://business.facebook.com/latest/home',
  instagram: 'https://business.facebook.com/latest/home',
  whatsapp: 'https://web.whatsapp.com/',
};

// فحص الحالة من داخل الصفحة: داخل ولا محتاج دخول، واسم الحساب/الصفحة
const PROBE = {
  facebook: `(() => {
    try {
      const login = document.querySelector('input[name="pass"], input#email');
      const dbg = { url: location.href, title: (document.title || '').slice(0, 80), links: [], rows: 0, hook: 0, hookSample: [] };
      const hooked = Array.isArray(window.__amirPages) ? window.__amirPages : [];
      dbg.hook = hooked.length;
      dbg.hookSample = hooked.slice(0, 3).map((p) => p.name + ':' + p.id);
      if (login) return { ok: false, reason: 'not_connected', error: 'مفيش جلسة مسجلة', debug: dbg };
      const NAV = ['الحسابات', 'الصفحات الإخبارية', 'الصفحات', 'الإعدادات', 'المستخدمون', 'الأشخاص', 'الأدوار', 'مصادر البيانات', 'الحسابات الإعلانية', 'الكتالوجات', 'البكسل', 'التطبيقات', 'accounts', 'news pages', 'pages', 'settings', 'people', 'users', 'ad accounts', 'catalogs', 'pixel', 'apps', 'business settings', 'overview', 'نظرة عامة', 'الأمان', 'الفوترة', 'المدفوعات', 'طلبات الوصول'];
      const badName = (n) => {
        const t = String(n || '').trim().toLowerCase();
        if (!t || t.length < 2 || t.length > 70) return true;
        if (/^\d+$/.test(t)) return true;
        return NAV.some((x) => t === String(x).toLowerCase());
      };
      const pick = (href) => {
        const h = href || '';
        return (h.match(/\/pages\/[^/]+\/(\d{8,25})/) || [])[1]
          || (h.match(/profile\.php\?id=(\d{8,25})/) || [])[1]
          || (h.match(/asset_id=(\d{8,25})/) || [])[1]
          || (h.match(/page_id=(\d{8,25})/) || [])[1] || '';
      };
      const out = [];
      const seen = {};
      const push = (id, name, picture) => {
        const n = String(name || '').trim().slice(0, 80);
        if (!n || badName(n)) return;
        const key = id || n;
        if (seen[key]) return;
        seen[key] = 1;
        out.push({ id: id || '', name: n, picture: picture || '' });
      };
      for (const p of hooked) push(p.id, p.name, p.picture || '');
      const cleanName = (t) => String(t || '').split('\n').map((x) => x.trim()).filter((x) => x && !/^\d{6,}$/.test(x) && x.length > 1 && !badName(x))[0] || '';
      const all = [...document.querySelectorAll('a[href]')];
      dbg.links = all.slice(0, 25).map((a) => ({ t: (a.textContent || '').trim().slice(0, 40), h: (a.getAttribute('href') || '').slice(0, 90) }));
      for (const a of all) {
        const href = a.getAttribute('href') || '';
        if (!/pages|profile\.php|asset_id|page_id/.test(href)) continue;
        const id = pick(href);
        const holder = a.closest('div[role="listitem"], div[role="row"], li, tr') || a.parentElement || a;
        const img = a.querySelector('img') || holder.querySelector('img');
        let name = cleanName(a.textContent) || cleanName(a.getAttribute('aria-label')) || cleanName(img && img.getAttribute('alt'));
        if (!name) name = cleanName(holder.innerText);
        if (!name && id) name = 'صفحة ' + id;
        push(id, name, (img && img.src) || '');
        if (out.length >= 60) break;
      }
      dbg.rows = out.length;
      if (!out.length) {
        const html = document.documentElement ? document.documentElement.innerHTML : '';
        const re = /asset_id=(\d{8,20})/g;
        let m;
        while ((m = re.exec(html)) && out.length < 60) push(m[1], 'صفحة ' + m[1], '');
      }
      if (!out.length) {
        const body = (document.body && document.body.innerText || '').toLowerCase();
        const perm = /permission|صلاحي|not available|مش مسموح|access denied|مفيش وصول/.test(body);
        return { ok: false, reason: perm ? 'permissions' : 'read_failed', error: perm ? 'صلاحيات ناقصة' : 'مفيش صفحات في الصفحة', url: location.href, debug: dbg };
      }
      return { ok: true, pages: out, url: location.href, debug: dbg };
    } catch (e) { return { ok: false, reason: 'read_failed', error: String((e && e.message) || e) }; }
  })()`,
  instagram: `(() => {
    try {
      const login = document.querySelector('input[name="username"]');
      const handles = [...document.querySelectorAll('a[href^="/"]')]
        .map((a) => (a.getAttribute('href') || '').replace(/\\//g, ''))
        .filter((h) => /^[A-Za-z0-9._]{2,30}$/.test(h));
      return { loggedIn: !login, handles: [...new Set(handles)].slice(0, 5) };
    } catch (e) { return { loggedIn: false, handles: [] }; }
  })()`,
  whatsapp: `(() => {
    try {
      const pane = document.querySelector('#pane-side');
      const appEl = document.querySelector('#app');
      const qr = document.querySelector('canvas, [data-ref], [data-testid="qrcode"]');
      let wid = '';
      try { wid = localStorage.getItem('last-wid') || localStorage.getItem('last-wid-md') || ''; } catch (e) { wid = ''; }
      const phone = String(wid).split('@')[0].replace(/[^0-9]/g, '');
      const search = !!document.querySelector('[aria-label*="Search"], [data-testid="chat-list-search"], div[contenteditable="true"]');
      const loggedIn = !!(pane || wid || (appEl && search));
      // اسم الحساب من واجهة واتساب نفسها (مش بنطلبه من المستخدم)
      let name = '';
      try {
        const labels = [...document.querySelectorAll('[aria-label]')].map((el) => String(el.getAttribute('aria-label') || '').trim());
        const prof = labels.find((t) => t && t.length > 2 && t.length < 60 && /^(الملف الشخصي|الصورة الشخصية|الملف|Profile|Profile photo|My profile)/i.test(t));
        if (prof) name = prof.replace(/^(الملف الشخصي|الصورة الشخصية|الملف|Profile photo|Profile|My profile)\s*[:：]?\s*/i, '').trim();
        if (!name) {
          const t = document.querySelector('header span[title], [data-testid="conversation-info-header"] span[title]');
          if (t) name = String(t.getAttribute('title') || '').trim();
        }
      } catch (e) { /* ignore */ }
      return { loggedIn: loggedIn, needsQr: !loggedIn && !!qr, name: name.slice(0, 60), phone: phone, signals: { pane: !!pane, app: !!appEl, wid: wid ? wid.slice(0, 40) : '', search: search, qr: !!qr }, title: (document.title || '').slice(0, 60), url: location.href };
    } catch (e) { return { loggedIn: false, needsQr: false, signals: {} }; }
  })()`,
};

// قراءة صفحات الحساب من أدوات الأعمال: اسم + ID + صورة
const PAGES_URL = {
  facebook: 'https://business.facebook.com/latest/settings/pages?nav_ref=pages_nav',
};

const PAGES_SCRIPT = {
  facebook: `(async () => {
    try {
      const login = document.querySelector('input[name="pass"], input#email');
      if (login) return { ok: false, reason: 'not_connected', error: 'مفيش جلسة مسجلة' };
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // أسماء مش صفحات: عناصر مينيو/أزرار/عناوين أقسام
      const BAD = /^(إنشاء منشور|إنشاء صفحة|إنشاء|نشر|عرض الكل|عرض المزيد|المزيد|شوف الكل|إظهار الكل|الحسابات|الصفحات الإخبارية|الصفحات|الإعدادات|المستخدمون|الأشخاص|الأدوار|مصادر البيانات|الحسابات الإعلانية|الكتالوجات|البكسل|التطبيقات|نظرة عامة|الأمان|الفوترة|المدفوعات|البريد الوارد|الرسائل|الرؤى|استكشاف|الرئيسية|الإشعارات|Followed Pages|Create|Create post|Create Page|See all|See more|Settings|People|Accounts|News Pages|Pages|Inbox|Messages|Insights|Explore|Home|Notifications)$/i;
      const badName = (n) => {
        const t = String(n || '').trim();
        if (!t || t.length < 2 || t.length > 80) return true;
        if (/^\d+$/.test(t)) return true;
        if (/^صفحة\s*\d+$/.test(t)) return false;
        return BAD.test(t);
      };
      const strictRe = /^(?:https?:\\/\\/(?:www\\.|m\\.|web\\.)?facebook\\.com)?\\/(\\d{8,25})\\/?(?:[?#]|$)/;
      const cleanName = (t) => String(t || '').split('\\n').map((x) => x.trim()).filter((x) => x && x.length > 1)[0] || '';
      // كل لينكات الصفحات الحقيقية (لينك الصفحة = /<id>) — مش عناصر المينيو
      const scanPages = () => {
        const out = [];
        const seen = {};
        for (const a of [...document.querySelectorAll('a[href]')]) {
          const sm = strictRe.exec(a.getAttribute('href') || '');
          if (!sm) continue;
          const nm = cleanName(a.textContent) || cleanName(a.getAttribute('aria-label'));
          if (badName(nm)) continue;
          const key = sm[1];
          if (seen[key]) continue;
          seen[key] = 1;
          out.push({ id: sm[1], name: nm.slice(0, 80), picture: '' });
        }
        return out;
      };
      const clickSeeAll = () => {
        const els = [...document.querySelectorAll('div[role="button"], a, span')]
          .filter((el) => /^(شوف الكل|عرض الكل|إظهار الكل|See all|Show all)$/i.test((el.innerText || '').trim()));
        for (const b of els.slice(0, 2)) { try { b.click(); } catch (e) { /* ignore */ } }
        return els.length;
      };
      // القايمة بترسم على مراحل — بنلف لتحت ونفتح «شوف الكل» لحد ما العدد يثبت
      // نحاول نفتح مبدل الصفحات في الهيدر الأول (لو موجود) وبعدها نقرا القايمة
      let clickedSwitcher = 0;
      try {
        const cands = [...document.querySelectorAll('div[role="button"], a[role="button"], [aria-label]')].filter((el) => {
          const t = ((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || '')).trim();
          if (!/مبدل|تبديل|الصفحات|الحساب|Switch|Pages|Account/i.test(t)) return false;
          try { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 20; } catch (e) { return false; }
        });
        for (const el of cands.slice(0, 2)) { try { el.click(); clickedSwitcher++; } catch (e) { /* ignore */ } }
        if (clickedSwitcher) await sleep(2500);
      } catch (e) { /* ignore */ }
      let out = scanPages();
      let stable = 0;
      for (let i = 0; i < 12; i++) {
        await sleep(400);
        if (i === 1 || i === 4 || i === 7) {
          try { window.scrollTo(0, document.body.scrollHeight); } catch (e) { /* ignore */ }
          clickSeeAll();
        }
        const now = scanPages();
        if (now.length > out.length) { out = now; stable = 0; continue; }
        if (now.length === out.length) stable++;
        if (out.length && stable >= 3) break;
      }
      if (out.length) return { ok: true, pages: out, url: location.href, via: 'pages', switcher: clickedSwitcher };
      // احتياطي ١: أي لينك صفحة حقيقي في الصفحة (Business Suite وغيره) — بدون asset_id لأنه مش صفحة
      const pick = (href) => {
        const h = String(href || '');
        return (h.match(/^https?:\\/\\/(?:www\\.|m\\.|web\\.)?facebook\\.com\\/(\\d{8,25})\\/?(?:[?#]|$)/) || [])[1]
          || (h.match(/\\/pages\\/[^/]+\\/(\\d{8,25})/) || [])[1]
          || (h.match(/profile\\.php\\?id=(\\d{8,25})/) || [])[1]
          || (h.match(/[?&]page_id=(\\d{8,25})/) || [])[1] || '';
      };
      const loose = [];
      const looseSeen = {};
      for (const a of [...document.querySelectorAll('a[href]')]) {
        const href = a.getAttribute('href') || '';
        const id = pick(href);
        if (!id) continue;
        const holder = a.closest('div[role="listitem"], div[role="row"], li, tr, div') || a;
        const img = a.querySelector('img') || holder.querySelector('img');
        let nm = cleanName(a.textContent) || cleanName(a.getAttribute('aria-label')) || cleanName(img && img.getAttribute('alt'));
        if (!nm) nm = cleanName(holder.innerText);
        if (badName(nm)) continue;
        if (looseSeen[id]) continue;
        looseSeen[id] = 1;
        loose.push({ id: id, name: nm.slice(0, 80), picture: (img && img.src) || '' });
        if (loose.length >= 60) break;
      }
      if (loose.length) return { ok: true, pages: loose, url: location.href, via: 'links' };
      // احتياطي ٢: اللي جمعه اعتراض GraphQL (pagehook.js)
      const hooked = Array.isArray(window.__amirPages) ? window.__amirPages : [];
      const viaHook = [];
      const hookSeen = {};
      for (const hp of hooked) {
        if (!hp) continue;
        const id = String(hp.id || '');
        const nm = String(hp.name || '').trim();
        if (!id || badName(nm) || hookSeen[id]) continue;
        hookSeen[id] = 1;
        viaHook.push({ id: id, name: nm.slice(0, 80), picture: String(hp.picture || '') });
        if (viaHook.length >= 60) break;
      }
      if (viaHook.length) return { ok: true, pages: viaHook, url: location.href, via: 'hook' };
      const body = (document.body && document.body.innerText || '').toLowerCase();
      const perm = /permission|صلاحي|not available|مش مسموح|access denied|مفيش وصول/.test(body);
      return { ok: false, reason: perm ? 'permissions' : 'read_failed', error: perm ? 'صلاحيات ناقصة' : 'مفيش صفحات في الصفحة', url: location.href };
    } catch (e) { return { ok: false, reason: 'read_failed', error: String((e && e.message) || e) }; }
  })()`,
};

// تحذيرات القنوات اللي بتوقف الإرسال فورًا
const WARN_RE = /(?:تحذير|محظور|مقفول|تم إيقاف|تم تعليق|سيتم إيقاف|حسابك|blocked|restricted|suspended|temporarily|unusual activity|verify your|تأكيد هويتك|سجّل الدخول|تسجيل الدخول)/i;

class Store {
  constructor(file) {
    this.file = file;
    this.data = {};
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch {
      this.data = {};
    }
  }
  get(key) {
    const cur = this.data[key] || {};
    const today = new Date().toISOString().slice(0, 10);
    if (cur.dayKey !== today) {
      cur.dayKey = today;
      cur.sentToday = 0;
      cur.stopped = false;
      cur.stopReason = '';
    }
    this.data[key] = cur;
    return cur;
  }
  set(key, patch) {
    const cur = Object.assign(this.get(key), patch || {});
    this.data[key] = cur;
    this.save();
    return cur;
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    } catch { /* ignore */ }
  }
}

// تهدئة عشوائية بين الرسايل
function nextDelayMs(cfg) {
  const min = Number((cfg && cfg.minSec) || 45);
  const max = Number((cfg && cfg.maxSec) || 180);
  const lo = Math.max(10, Math.min(min, max));
  const hi = Math.max(lo + 5, max);
  return Math.round((lo + Math.random() * (hi - lo)) * 1000);
}

function looksLikeWarning(text) {
  return WARN_RE.test(String(text || ''));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { LOGIN_URL, HOME_URL, PROBE, PAGES_URL, PAGES_SCRIPT, WARN_RE, Store, nextDelayMs, looksLikeWarning, sleep };
