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
      const title = (document.title || '').trim();
      const links = [...document.querySelectorAll('a[href*="profile.php?id="], a[href*="/pages/"]')]
        .map((a) => (a.textContent || '').trim()).filter((t) => t && t.length < 60);
      const ads = [...document.querySelectorAll('a[href*="act="], a[href*="/adaccount/"]')]
        .map((a) => ((a.getAttribute('href') || '').match(/act=(\d+)/) || [])[1] || (a.textContent || '').trim())
        .filter(Boolean);
      const biz = (document.querySelector('[aria-label*="Business"], [data-testid*="biz"]') || {}).textContent || '';
      return { loggedIn: !login && !!document.querySelector('[role="navigation"], [aria-label]'), title, biz: (biz || '').trim().slice(0, 80), pages: [...new Set(links)].slice(0, 30), adAccounts: [...new Set(ads)].slice(0, 20) };
    } catch (e) { return { loggedIn: false, title: '', pages: [] }; }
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
      const qr = document.querySelector('canvas, [data-ref], [data-testid="qrcode"]');
      return { loggedIn: !!pane, needsQr: !pane && !!qr };
    } catch (e) { return { loggedIn: false, needsQr: false }; }
  })()`,
};

// قراءة صفحات الحساب من أدوات الأعمال: اسم + ID + صورة
const PAGES_URL = {
  facebook: 'https://business.facebook.com/latest/settings/pages?nav_ref=pages_nav',
};

const PAGES_SCRIPT = {
  facebook: `(() => {
    try {
      const login = document.querySelector('input[name="pass"], input#email');
      if (login) return { ok: false, reason: 'not_connected', error: 'مفيش جلسة مسجلة' };
      const pick = (href) => {
        const h = href || '';
        return (h.match(/\\/pages\\/[^/]+\\/(\\d+)/) || [])[1]
          || (h.match(/profile\\.php\\?id=(\\d+)/) || [])[1]
          || (h.match(/asset_id=(\\d+)/) || [])[1]
          || (h.match(/\\/(\\d{10,20})/) || [])[1] || '';
      };
      const out = [];
      const seen = {};
      const push = (id, name, picture) => {
        const n = (name || '').trim().slice(0, 80);
        if (!n || n.length < 2) return;
        const key = id || n;
        if (seen[key]) return;
        seen[key] = 1;
        out.push({ id: id || '', name: n, picture: picture || '' });
      };
      const cleanName = (t) => String(t || '').split('\\n').map((x) => x.trim()).filter((x) => x && !/^\d{8,}$/.test(x) && x.length > 1)[0] || '';
      for (const a of [...document.querySelectorAll('a[href]')]) {
        const href = a.getAttribute('href') || '';
        if (!/pages|profile\.php|asset_id/.test(href)) continue;
        const id = pick(href);
        const holder = a.closest('div[role="listitem"], div[role="row"], li, tr, div') || a;
        const img = a.querySelector('img') || holder.querySelector('img');
        let name = cleanName(a.textContent) || cleanName(a.getAttribute('aria-label')) || cleanName(img && img.getAttribute('alt'));
        if (!name) {
          const row = a.closest('tr, [role="row"], div[role="listitem"]') || holder;
          name = cleanName(row && row.innerText);
        }
        if (!name && id) name = 'صفحة ' + id;
        push(id, name, (img && img.src) || '');
        if (out.length >= 40) break;
      }
      if (!out.length) {
        const html = document.documentElement ? document.documentElement.innerHTML : '';
        const re = /asset_id=(\\d{8,20})/g;
        let m;
        while ((m = re.exec(html)) && out.length < 40) push(m[1], 'صفحة ' + m[1], '');
      }
      if (!out.length) {
        const body = (document.body && document.body.innerText || '').toLowerCase();
        const perm = /permission|صلاحي|not available|مش مسموح|access denied|مفيش وصول/.test(body);
        return { ok: false, reason: perm ? 'permissions' : 'read_failed', error: perm ? 'صلاحيات ناقصة' : 'مفيش صفحات في الصفحة', url: location.href };
      }
      return { ok: true, pages: out, url: location.href };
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
