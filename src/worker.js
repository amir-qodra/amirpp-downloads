// Amir++ Sender — API worker (auth, users, campaigns, purchases) + static assets.
// Execution of a campaign happens server-side in the CampaignRunner Durable Object (src/runner.js).
// The message "delivery" itself is still a simulation: src/engine.js.

const SESSION_COOKIE = 'mc_session';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SESSION_SECONDS_LONG = 365 * 24 * 60 * 60; // «حفظ تسجيل الدخول» مفعّل
const SESSION_SECONDS_SHORT = 12 * 60 * 60; // من غير «حفظ تسجيل الدخول»
const PBKDF2_ROUNDS = 100000;

// ===== مكافآت الدعوات (كل الأرقام هنا عشان تتغير في مكان واحد) =====
// القيم الحالية المنشورة: الجديد +300، الداعي +500 على التسجيل، +500 لما المدعو يدفع.
// التعديل المطلوب من أمير (لسه مش مؤكد): الجديد +200، الداعي +100 على التسجيل، +500 لما يدفع.
const REF_INVITEE_GIFT = 200;   // هدية الحساب الجديد اللي سجل بكود
const REF_INVITER_SIGNUP = 100; // مكافأة صاحب الكود لما حد يسجل بكوده
const REF_INVITER_PAID = 500;   // مكافأة صاحب الكود لما المدعو يدفع/يشترك (مرة واحدة)

const enc = new TextEncoder();

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}
const fail = (message, status = 400) => json({ error: message }, status);

function bytesToHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}
function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function randomHex(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return bytesToHex(b);
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function pbkdf2(password, saltHex, rounds = PBKDF2_ROUNDS) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: rounds, hash: 'SHA-256' },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}
async function hmac(secret, payload) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

async function sessionSecret(env) {
  const row = await env.DB.prepare("SELECT value FROM config WHERE key = 'session_secret'").first();
  if (row && row.value) return row.value;
  const fresh = randomHex(32);
  await env.DB.prepare("INSERT OR IGNORE INTO config (key, value) VALUES ('session_secret', ?)").bind(fresh).run();
  const again = await env.DB.prepare("SELECT value FROM config WHERE key = 'session_secret'").first();
  return (again && again.value) || fresh;
}

function tierFor(u) {
  if (!u) return 'normal';
  if (u.owner || u.unlimited) return 'vip_plus';
  const t = String(u.tier || '').toLowerCase();
  if (t === 'vip_plus' || t === 'vip') return t;
  return 'normal';
}

// انتهاء الاشتراك: بيتحقق في كل استخدام (مش cron). بيصفّر الرصيد، بيوقف الحملات،
// وبيحوّل الحساب لحالة "منتهي" لحد التجديد. آمن يتكرر (idempotent).
async function enforceExpiry(env, user) {
  if (!user || user.owner) return user;
  const now = Date.now();
  const planEnd = user.plan_expires_at ? new Date(user.plan_expires_at).getTime() : 0;
  const balEnd = user.balance_expiry ? new Date(user.balance_expiry).getTime() : 0;
  const planExpired = planEnd && planEnd < now;
  const balExpired = balEnd && balEnd < now;
  if (!planExpired && !balExpired) return user;
  const zeroed = Number(user.remaining || 0) === 0 && !user.unlimited;
  if (zeroed && user.status === 'expired') return user;
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE users SET remaining = 0, unlimited = 0, status = 'expired',
       expired_at = COALESCE(expired_at, ?) WHERE id = ? AND owner = 0`,
  ).bind(nowIso, user.id).run();
  await env.DB.prepare(
    "UPDATE campaigns SET status = 'stopped', stopped_reason = 'plan_expired', updated_at = ? WHERE user_id = ? AND status IN ('running','paused')",
  ).bind(nowIso, user.id).run();
  const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return fresh || user;
}

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    pageName: u.page_name,
    fullName: u.full_name || '',
    phone: u.phone || '',
    channel: u.channel || 'facebook',
    pageRef: u.page_ref || '',
    blockedReason: u.blocked_reason || '',
    status: u.status || 'safe',
    balanceExpiry: u.balance_expiry || null,
    unlimited: !!u.unlimited || !!u.owner,
    unlimitedExpiry: u.unlimited_expiry || null,
    owner: !!u.owner,
    tier: tierFor(u),
    hasRecovery: !!u.recovery_hash,
    email: u.email || '',
    avatar: u.avatar || '',
    waDailyLimit: waLimitFor(u),
    waCampaignsDone: Number(u.wa_campaigns_done || 0),
    waIntervalSec: Number(u.wa_interval_sec || 0) || null,
    remaining: u.remaining,
    expiry: u.license_expiry,
    planId: u.plan_id || null,
    planPeriod: u.plan_period || null,
    planStartedAt: u.plan_started_at || null,
    planExpiresAt: u.plan_expires_at || null,
    planExpired: !!(u.plan_expires_at && new Date(u.plan_expires_at).getTime() < Date.now()) || (u.status === 'expired' && !u.owner),
    expiredAt: u.expired_at || null,
    active: !!u.active,
    createdAt: u.created_at,
  };
}

async function readSession(request, env) {
  const cookies = parseCookies(request.headers.get('cookie'));
  let raw = cookies[SESSION_COOKIE];
  if (!raw) {
    // fallback: توكن طويل الأمد في الهيدر (لو الكوكي اتشالت لأي سبب)
    const auth = request.headers.get('authorization') || '';
    if (auth.startsWith('Bearer ')) raw = auth.slice(7).trim();
  }
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const secret = await sessionSecret(env);
  const expected = await hmac(secret, payload);
  if (!safeEqual(expected, sig)) return null;
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  } catch {
    return null;
  }
  if (!data || !data.u || !data.e || Date.now() > data.e) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(data.u).first();
  if (!user || !user.active) return null;
  if ((data.v || 0) !== (user.session_version || 1)) return null;
  return user;
}

async function makeSessionCookie(user, env, remember = true) {
  const secret = await sessionSecret(env);
  const ttl = remember ? SESSION_SECONDS_LONG : SESSION_SECONDS_SHORT;
  const payload = b64url(enc.encode(JSON.stringify({ u: user.id, e: Date.now() + ttl * 1000, v: user.session_version || 1 })));
  const sig = await hmac(secret, payload);
  return `${SESSION_COOKIE}=${payload}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ttl}`;
}
const clearCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

const clientIp = (request) => request.headers.get('cf-connecting-ip') || '0.0.0.0';

async function audit(env, user, action, detail, request) {
  try {
    await env.DB.prepare('INSERT INTO audit_log (user_id, username, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(user ? user.id : null, user ? user.username : '', action, String(detail || '').slice(0, 300), clientIp(request), new Date().toISOString())
      .run();
  } catch {
    /* السجل مينفعش يوقف الطلب */
  }
}

async function rateLimit(env, key, limit, windowSec, lockSec) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT * FROM rate_limits WHERE key = ?').bind(key).first();
  if (row && row.locked_until && new Date(row.locked_until).getTime() > now) {
    return { allowed: false, retryAfterSec: Math.ceil((new Date(row.locked_until).getTime() - now) / 1000) };
  }
  const inWindow = row && now - new Date(row.window_start).getTime() < windowSec * 1000;
  const count = (inWindow ? row.count : 0) + 1;
  const start = inWindow ? row.window_start : new Date().toISOString();
  const lockedUntil = count > limit ? new Date(now + lockSec * 1000).toISOString() : null;
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, window_start, locked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start, locked_until = excluded.locked_until`,
  ).bind(key, count, start, lockedUntil).run();
  if (lockedUntil) return { allowed: false, retryAfterSec: lockSec };
  return { allowed: true };
}

function badImageReason(dataUrl) {
  const m = /^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return 'الصورة لازم تكون PNG أو JPG أو WEBP';
  const bytes = m[3];
  if (bytes.length < 100) return 'الملف صغير جدًا أو تالف';
  const head = bytes.slice(0, 16);
  if (!head.startsWith('iVBORw0KG') && !head.startsWith('/9j/') && !head.startsWith('UklGR')) {
    return 'محتوى الملف مش صورة معروفة';
  }
  return null;
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function makeRefCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  for (const b of bytes) out += abc[b % abc.length];
  return out;
}

async function ensureRefCode(env, user) {
  if (user && user.ref_code) return user.ref_code;
  for (let i = 0; i < 5; i++) {
    const code = makeRefCode();
    const taken = await env.DB.prepare('SELECT id FROM users WHERE ref_code = ?').bind(code).first();
    if (taken) continue;
    await env.DB.prepare('UPDATE users SET ref_code = ? WHERE id = ?').bind(code, user.id).run();
    return code;
  }
  return null;
}

const validUsername = (u) => typeof u === 'string' && /^[a-zA-Z0-9._-]{3,32}$/.test(u);
const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

const CHANNELS = [
  { id: 'facebook', label: 'ماسنجر (صفحة فيسبوك)', costPerMessage: 0, credits: 1, note: 'الأساس — كل رسالة = ١ من الرصيد' },
  { id: 'instagram', label: 'انستجرام (DM لحساب بيزنس)', costPerMessage: 0, credits: 1, note: 'كل رسالة = ١ من الرصيد' },
  { id: 'whatsapp_cloud', label: 'واتساب رسمي (Cloud API)', costPerMessage: 3.45, credits: 2, note: 'كل رسالة = ٢ من الرصيد · 3.45 ج.م للرسالة التسويقية لمصر' },
  { id: 'whatsapp_browser', label: 'واتساب من المتصفح', costPerMessage: 0, credits: 2, note: 'كل رسالة = ٢ من الرصيد · مجاني بس فيه خطر قفل الرقم' },
];
const WA_SAFE_DEFAULT = { dailyLimit: 100, intervalSec: 60 };
const WA_START_LIMIT = 100;
const WA_GROWTH = 1.5;
function waLimitFor(user) {
  const v = parseInt(user && user.wa_daily_limit, 10);
  return Number.isFinite(v) && v > 0 ? v : WA_START_LIMIT;
}
function waIntervalFor(user, serverInterval) {
  const v = parseInt(user && user.wa_interval_sec, 10);
  if (Number.isFinite(v) && v >= 10) return v;
  return serverInterval || WA_SAFE_DEFAULT.intervalSec;
}
async function getWaSafe(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'wa_safe'").first();
    if (row && row.value) {
      const j = JSON.parse(row.value);
      return {
        dailyLimit: Math.max(5, Math.min(1000, parseInt(j.dailyLimit, 10) || WA_SAFE_DEFAULT.dailyLimit)),
        intervalSec: Math.max(10, Math.min(3600, parseInt(j.intervalSec, 10) || WA_SAFE_DEFAULT.intervalSec)),
      };
    }
  } catch (e) { /* ignore */ }
  return { ...WA_SAFE_DEFAULT };
}
const creditsFor = (channel) => {
  const c = CHANNELS.find((x) => x.id === channel);
  return c ? c.credits : 1;
};
const BALANCE_DAYS = 365;

function discountState(settings) {
  const d = (settings && settings.discount) || {};
  const endsOk = !d.endsAt || new Date(d.endsAt).getTime() > Date.now();
  const pct = Math.min(90, Math.max(0, Number(d.percent) || 0));
  return { active: !!d.active && pct > 0 && endsOk, percent: pct, endsAt: d.endsAt || '' };
}

function finalPriceOf(pkg, disc) {
  const base = Number((pkg && pkg.price) || 0);
  if (!disc || !disc.active) return base;
  return Math.max(1, Math.round((base * (100 - disc.percent)) / 100));
}


const DEFAULT_SETTINGS = {
  instapayLink: '',
  instapayHandle: '',
  discount: { enabled: false, endsAt: '', maxUsers: 0, usedCount: 0 },
  instapay: '',
  whatsapp: '201027755536',
  vodafone: '',
  packages: [
    { id: 'punlimited', count: 0, price: 4900, label: 'لا نهائي — سنة', unlimited: true, period: 'year' },
    { id: 'p1000', count: 1000, price: 250, label: '١٠٠٠ رسالة / شهر', period: 'month' },
    { id: 'p2200', count: 2200, price: 500, label: '٢٢٠٠ رسالة / شهر', period: 'month' },
    { id: 'p10000', count: 10000, price: 800, label: '١٠٠٠٠ رسالة / شهر', period: 'month' },
    { id: 'p20000', count: 20000, price: 1200, label: '٢٠٠٠٠ رسالة / شهر', period: 'month' },
  ],
};
const FREE_MESSAGES = 200;

async function discountEligible(env, user) {
  if (!user) return { ok: false, reason: 'no_user' };
  if (Number(user.first_discount_used || 0)) return { ok: false, reason: 'used' };
  if (!user.page_ref) return { ok: false, reason: 'no_page' };
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM senders WHERE user_id = ? AND active = 1').bind(user.id).first();
  if (!n || !n.n) return { ok: false, reason: 'no_whatsapp' };
  // الخصم مرة واحدة لكل صفحة
  const pageUse = await env.DB.prepare("SELECT user_id FROM discount_uses WHERE kind = 'page' AND ref = ?").bind(String(user.page_ref)).first();
  if (pageUse) return { ok: false, reason: 'page_used' };
  // ومرة واحدة لكل رقم واتساب
  const sRows = await env.DB.prepare('SELECT phone FROM senders WHERE user_id = ? AND active = 1').bind(user.id).all();
  for (const r of (sRows.results || [])) {
    const ph = String(r.phone || '').trim();
    if (!ph) continue;
    const u = await env.DB.prepare("SELECT user_id FROM discount_uses WHERE kind = 'wa' AND ref = ?").bind(ph).first();
    if (u) return { ok: false, reason: 'wa_used', phone: ph };
  }
  // ومرة واحدة لكل بصمة جهاز/شبكة (IP + معرّف الجهاز)
  const fp = String((user.signup_device || '') + '|' + (user.signup_ip || '')).trim();
  if (fp !== '|') {
    const du = await env.DB.prepare("SELECT user_id FROM discount_uses WHERE kind = 'device' AND ref = ?").bind(fp).first();
    if (du && du.user_id !== user.id) return { ok: false, reason: 'device_used' };
  }
  return { ok: true };
}

async function flagAbuse(env, kind, ref, user, detail, severity = 1) {
  try {
    await env.DB.prepare('INSERT INTO abuse_flags (id, kind, ref, user_id, username, detail, severity, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), kind, String(ref || ''), (user && user.id) || '', (user && user.username) || '', String(detail || '').slice(0, 200), severity, 'open', new Date().toISOString())
      .run();
  } catch (e) { /* ignore */ }
}

async function recordDiscountUses(env, user) {
  const nowIso = new Date().toISOString();
  const rows = [];
  if (user.page_ref) rows.push(env.DB.prepare("INSERT OR IGNORE INTO discount_uses (id, kind, ref, user_id, created_at) VALUES (?, 'page', ?, ?, ?)").bind(crypto.randomUUID(), String(user.page_ref), user.id, nowIso));
  const sRows = await env.DB.prepare('SELECT phone FROM senders WHERE user_id = ? AND active = 1').bind(user.id).all();
  for (const r of (sRows.results || [])) {
    const ph = String(r.phone || '').trim();
    if (ph) rows.push(env.DB.prepare("INSERT OR IGNORE INTO discount_uses (id, kind, ref, user_id, created_at) VALUES (?, 'wa', ?, ?, ?)").bind(crypto.randomUUID(), ph, user.id, nowIso));
  }
  const fp = String((user.signup_device || '') + '|' + (user.signup_ip || '')).trim();
  if (fp !== '|') rows.push(env.DB.prepare("INSERT OR IGNORE INTO discount_uses (id, kind, ref, user_id, created_at) VALUES (?, 'device', ?, ?, ?)").bind(crypto.randomUUID(), fp, user.id, nowIso));
  if (rows.length) await env.DB.batch(rows);
}

function discountActive(settings) {
  const d = (settings && settings.discount) || {};
  if (!d.enabled) return false;
  if (d.endsAt && new Date(d.endsAt).getTime() < Date.now()) return false;
  if (Number(d.maxUsers) > 0 && Number(d.usedCount || 0) >= Number(d.maxUsers)) return false;
  return true;
}

async function getSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows.results || []) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

/* ---------- protection ---------- */

const WARMUP_START_LIMIT = 25;
const WARMUP_STEP = 25;
const OPTOUT_WORDS = ['بلاش', 'الغاء', 'إلغاء', 'الغى', 'stop', 'unsubscribe', 'كفاية'];

function effectiveDailyLimit(user) {
  if (user && user.owner) return 1000000;
  const base = Number(user.daily_limit || 300);
  if (!user.warmup_start) return base;
  const days = Math.max(0, Math.floor((Date.now() - new Date(user.warmup_start).getTime()) / 86400000));
  return Math.min(base, WARMUP_START_LIMIT + days * WARMUP_STEP);
}

async function usageCounts(env, userId) {
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const q = `SELECT COUNT(*) AS n FROM campaign_log l JOIN campaigns c ON c.id = l.campaign_id
     WHERE c.user_id = ? AND l.ts >= ? AND l.status IN ('sent','seen','reply')`;
  const day = await env.DB.prepare(q).bind(userId, dayAgo).first();
  const hour = await env.DB.prepare(q).bind(userId, hourAgo).first();
  return { day: day ? day.n : 0, hour: hour ? hour.n : 0 };
}

async function logProtection(env, userId, kind, detail) {
  await env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)')
    .bind(userId, kind, detail || '', new Date().toISOString())
    .run();
}

const inCooldown = (user) => !!(user.cooldown_until && new Date(user.cooldown_until).getTime() > Date.now());

function isOptOut(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t || t.length > 40) return false;
  return OPTOUT_WORDS.some((w) => t.includes(w));
}

/* ---------- campaign plan ---------- */

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fill(text, contact, pageName) {
  return String(text || '')
    .replace(/\{الاسم\}|\{name\}/g, (contact && contact.name) || 'عميلنا العزيز')
    .replace(/\{الصفحة\}|\{page\}/g, pageName || '');
}

/** كل عميل بياخد رسالة مختلفة؛ مفيش رسالة بتتكرر قبل ما كل الرسايل تخلص (deck rotation). */
function buildPlan(contacts, texts, pageName, channels) {
  const pool = texts.map((t) => String(t || '').trim()).filter(Boolean);
  if (!pool.length) return [];
  const list = Array.isArray(channels) && channels.length ? channels : ['facebook'];
  const plan = [];
  for (const ch of list) {
    let deck = [];
    for (const c of contacts) {
      if (!deck.length) deck = shuffle(pool);
      const text = deck.pop();
      plan.push({ name: c.name || 'عميل', handle: c.handle || '', text: fill(text, c, pageName), channel: ch });
    }
  }
  return plan;
}

async function pushCampaignLog(env, campaignId, name, status, note) {
  await env.DB.prepare('INSERT INTO campaign_log (campaign_id, ts, name, status, note) VALUES (?, ?, ?, ?, ?)')
    .bind(campaignId, new Date().toISOString(), name, status, note || '')
    .run();
}


/* ---------- اتفاقية الاستخدام (إقرار قانوني) ---------- */
const TERMS_VERSION = '1.0';
const TERMS_TEXT = `اتفاقية الاستخدام وإخلاء المسؤولية — Amir++ Sender (إصدار 1.0)

1) طبيعة الخدمة
البرنامج أداة إرسال فقط. هو لا ينشئ محتوى الرسائل ولا يختار قوائم المستقبلين نيابة عنك. أنت تكتب المحتوى وتحدد القوائم والقنوات والأوقات.

2) مسؤولية المحتوى
أي إعلان أو رسالة تُرسل من حسابك أو من أرقامك أو صفحاتك هي مسؤوليتك الكاملة وحدك. لا يتحمل المطور «AMIR++» أي مسؤولية مدنية أو جنائية عن أي رسالة يرسلها المستخدم أو عن نتائجها.

3) الرسائل المزعجة والمخالفات
أي رسائل مزعجة أو عشوائية أو مخالفة للقانون أو لشروط ميتا أو واتساب أو أي منصة أخرى هي مسؤولية المستخدم وحده، ويلتزم المستخدم بإيقاف أي إرسال فورًا عند أي اعتراض أو طلب إلغاء من أي مستقبل.

4) الموافقة المسبقة (Opt-in)
المستخدم يقر بأنه حصل على موافقة صريحة من كل شخص يرسل له، وأنه يحتفظ بما يثبت هذه الموافقة، ويلتزم بالقوانين المصرية والدولية، بما فيها قوانين مكافحة الرسائل المزعجة وحماية البيانات والقواعد المنطبقة من GDPR حيث تنطبق.

5) الإقرار والتوقيع
التسجيل وفتح الحساب يُعد بمثابة توقيع وإقرار قانوني من المستخدم بتحمّله كامل المسؤولية القانونية عن استخدامه للبرنامج.

6) التعويض
المستخدم يعوّض المطور «AMIR++» عن أي مطالبات أو خسائر أو أضرار أو أتعاب قانونية تنشأ عن استخدامه للبرنامج أو مخالفته لهذه الاتفاقية.

7) حسابات المنصات
المطور غير مسؤول عن أي إيقاف أو تقييد أو حظر لحسابات المستخدم أو أرقامه أو صفحاته على ميتا أو واتساب أو أي منصة أخرى، ولا عن أي فقدان بيانات أو رصيد ناتج عن ذلك.

8) حق الإيقاف
للمطور حق إيقاف أو تعليق أو حذف أي حساب يخالف هذه الاتفاقية أو يستخدم البرنامج في إرسال مزعج، دون التزام برد أي مبلغ مدفوع.

9) حدود الخدمة
البرنامج يُقدَّم «كما هو». المطور لا يضمن وصول كل رسالة أو استمرار عمل أي منصة خارجية، وحدود الإرسال والحماية (التسخين، الحدود اليومية والساعية، قوائم المنع) جزء من الخدمة ولا يجوز التحايل عليها.

10) القانون الحاكم
تخضع هذه الاتفاقية للقانون المصري، والمحاكم المصرية هي المختصة بأي نزاع ينشأ عنها.

11) النسخة
هذه نسخة الاتفاقية رقم 1.0. أي تعديل عليها يُنشر برقم إصدار جديد، ويُطلب إقرار جديد عند التسجيل أو عند التعديل الجوهري.
`;

function termsHash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return 'v1:' + (h >>> 0).toString(16);
}


/* ---------- إشعارات الويب (Web Push) ---------- */

async function getVapid(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM config WHERE key = 'vapid'").first();
    return row ? JSON.parse(row.value) : null;
  } catch { return null; }
}

function b64urlFromBytes(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(str) {
  const pad = str + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function vapidAuthHeader(vapid, endpoint) {
  const aud = new URL(endpoint).origin;
  const header = { typ: 'JWT', alg: 'ES256' };
  const payload = { aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: vapid.subject || 'mailto:admin@example.com' };
  const enc = (o) => b64urlFromBytes(new TextEncoder().encode(JSON.stringify(o)));
  const signingInput = enc(header) + '.' + enc(payload);
  const key = await crypto.subtle.importKey('pkcs8', bytesFromB64url(vapid.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput));
  const jwt = signingInput + '.' + b64urlFromBytes(sig);
  return 'vapid t=' + jwt + ', k=' + vapid.publicKey;
}

async function sendPush(env, userId, title, body) {
  const vapid = await getVapid(env);
  if (!vapid) return { ok: false, sent: 0, note: 'مفيش مفاتيح إشعارات' };
  const rows = await env.DB.prepare('SELECT * FROM push_subs WHERE user_id = ?').bind(userId).all();
  let sent = 0;
  const dead = [];
  const statuses = [];
  for (const sub of rows.results || []) {
    try {
      const auth = await vapidAuthHeader(vapid, sub.endpoint);
      const res = await fetch(sub.endpoint, {
        method: 'POST',
        headers: { authorization: auth, ttl: '120', urgency: 'normal' },
      });
      statuses.push(res.status);
      if (res.status === 201 || res.status === 200) sent++;
      else if (res.status === 404 || res.status === 410) dead.push(sub.id);
    } catch { /* ignore */ }
  }
  for (const id of dead) await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(id).run();
  return { ok: true, sent, dead: dead.length, statuses };
}

/* ---------- api ---------- */

/* ---------- جسر واتساب من المتصفح ---------- */

async function bridgeByToken(env, request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const row = await env.DB.prepare('SELECT * FROM wa_bridge WHERE token = ?').bind(token).first();
  return row || null;
}

async function handleApi(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  if (path === '/api/plans' && method === 'GET') {
    const settings = await getSettings(env);
    const disc = discountState(settings);
    return json({
      packages: (settings.packages || []).map((p) => ({
        ...p,
        discountPrice: disc.active ? finalPriceOf(p, disc) : null,
      })),
      discount: disc,
      free: FREE_MESSAGES,
    });
  }

  if (path === '/api/public-shop' && method === 'GET') {
    const settings = await getSettings(env);
    const disc0 = discountState(settings);
    const active = disc0.active;
    return json({
      packages: (settings.packages || []).map((p) => ({ ...p, discountPrice: disc0.active ? finalPriceOf(p, disc0) : null })),
      instapay: settings.instapay || '',
      instapayLink: settings.instapayLink || '',
      instapayHandle: settings.instapayHandle || '',
      vodafone: settings.vodafone || '',
      discount: { active, percent: 50, endsAt: (settings.discount && settings.discount.endsAt) || '' },
      free: FREE_MESSAGES,
    });
  }

  if (path === '/api/terms' && method === 'GET') {
    return json({ version: TERMS_VERSION, text: TERMS_TEXT });
  }

  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, ts: Date.now() });
  }

  if (path === '/api/signup' && method === 'POST') {
    const ipLimit = await rateLimit(env, 'signup:ip:' + clientIp(request), 5, 3600, 3600);
    if (!ipLimit.allowed) return fail('تسجيل حسابات كتير من نفس الشبكة. جرّب بعد شوية', 429);
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').replace(/[^0-9]/g, '');
    const password = String(body.password || '');
    if (fullName.length < 3) return fail('اكتب اسمك بالكامل');
    if (phone.length < 10 || phone.length > 15) return fail('اكتب رقم موبايل صحيح');
    if (password.length < 6) return fail('كلمة السر لازم ٦ حروف على الأقل');
    if (!body.acceptTerms) return fail('لازم توافق على اتفاقية الاستخدام الأول');
    if (String(body.termsVersion || '') !== TERMS_VERSION) return fail('اتفاقية الاستخدام اتحدثت — افتحها ووافق تاني');
    const dupe = await env.DB.prepare('SELECT id FROM users WHERE phone = ? OR username = ?').bind(phone, phone).first();
    if (dupe) return fail('الرقم ده متسجل قبل كده', 409);
    const id = crypto.randomUUID();
    const salt = randomHex(16);
    const hash = await pbkdf2(password, salt);
    await env.DB.prepare(
      `INSERT INTO terms_acceptances (id, user_id, username, version, text_hash, accepted_at, ip, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), id, phone, TERMS_VERSION, termsHash(TERMS_TEXT), new Date().toISOString(), clientIp(request), String(body.deviceId || '').slice(0, 64))
      .run();
    await audit(env, { id, username: phone }, 'terms_signed', 'إقرار قانوني موقّع — نسخة ' + TERMS_VERSION + ' · IP ' + clientIp(request), request);
    await env.DB.prepare(
      `INSERT INTO users (id, username, pass_hash, salt, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, signup_device, signup_ip)
       VALUES (?, ?, ?, ?, 'user', ?, ?, NULL, 1, ?, ?, ?, 'facebook', ?, ?)`,
    )
      .bind(id, phone, hash, salt, fullName, FREE_MESSAGES, new Date().toISOString(), fullName, phone, String(body.deviceId || '').slice(0, 64), clientIp(request))
      .run();
    await ensureRefCode(env, { id, ref_code: null });
    // كشف الاستغلال: حسابات كتير من نفس الشبكة/الجهاز
    try {
      const ip = clientIp(request);
      const dayAgo = new Date(Date.now() - 86400000).toISOString();
      const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE signup_ip = ? AND created_at > ?').bind(ip, dayAgo).first();
      const dev = String(body.deviceId || '').slice(0, 64);
      const devCnt = dev ? await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE signup_device = ? AND created_at > ?').bind(dev, dayAgo).first() : { n: 0 };
      if ((cnt && cnt.n >= 3) || (devCnt && devCnt.n >= 3)) {
        await flagAbuse(env, 'multi_signup', ip, { id, username: phone }, 'حسابات من نفس الشبكة/الجهاز في ٢٤ ساعة: ' + (cnt ? cnt.n : 0) + ' IP / ' + (devCnt ? devCnt.n : 0) + ' جهاز', (cnt && cnt.n >= 6) ? 3 : 2);
      }
    } catch (e) { /* ignore */ }
    const refCode = String(body.refCode || '').trim().toUpperCase();
    if (refCode) {
      const inviter = await env.DB.prepare('SELECT id, username FROM users WHERE ref_code = ?').bind(refCode).first();
      if (inviter && inviter.id !== id) {
        const nowIso = new Date().toISOString();
        const INVITER_REWARD = REF_INVITER_SIGNUP;
        const INVITEE_REWARD = REF_INVITEE_GIFT;
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET referred_by = ?, remaining = COALESCE(remaining, 0) + ?, ref_rewarded = 1 WHERE id = ?')
            .bind(inviter.id, INVITEE_REWARD, id),
          env.DB.prepare('UPDATE users SET remaining = COALESCE(remaining, 0) + ? WHERE id = ?')
            .bind(INVITER_REWARD, inviter.id),
          env.DB.prepare("INSERT INTO referrals (id, inviter_id, invitee_id, code, status, reward, rewarded_at, created_at) VALUES (?, ?, ?, ?, 'rewarded', ?, ?, ?)")
            .bind(crypto.randomUUID(), inviter.id, id, refCode, INVITER_REWARD, nowIso, nowIso),
        ]);
        await audit(env, { id, username: phone }, 'referral_signup', 'دعوة بكود ' + refCode + ' من ' + inviter.username + ' — +' + INVITEE_REWARD + ' للجديد و+' + INVITER_REWARD + ' للداعي', request);
      }
    }
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
    const cookie = await makeSessionCookie(row, env);
    return json({ user: publicUser(row), free: FREE_MESSAGES, token: cookie.split(';')[0].split('=').slice(1).join('=') }, 200, { 'set-cookie': cookie });
  }

  const resetMatch = path.match(/^\/api\/reset\/([a-f0-9]{32,64})$/);
  if (resetMatch && method === 'GET') {
    const row = await env.DB.prepare('SELECT * FROM reset_tokens WHERE token = ?').bind(resetMatch[1]).first();
    if (!row || row.used || new Date(row.expires_at).getTime() < Date.now()) return fail('اللينك انتهى أو مستخدم قبل كده', 410);
    const u = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(row.user_id).first();
    return json({ username: u ? u.username : '' });
  }

  if (resetMatch && method === 'POST') {
    const body = await readBody(request);
    const password = String((body && body.password) || '');
    if (password.length < 6) return fail('كلمة السر لازم ٦ حروف على الأقل');
    const row = await env.DB.prepare('SELECT * FROM reset_tokens WHERE token = ?').bind(resetMatch[1]).first();
    if (!row || row.used || new Date(row.expires_at).getTime() < Date.now()) return fail('اللينك انتهى أو مستخدم قبل كده', 410);
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(row.user_id).first();
    if (!target) return fail('المستخدم مش موجود', 404);
    const salt = randomHex(16);
    const hash = await pbkdf2(password, salt);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?').bind(hash, salt, target.id),
      env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE token = ?').bind(row.token),
    ]);
    await audit(env, target, 'password_reset_link_used', 'تغيير كلمة السر من لينك استعادة (كل الجلسات اتلغت)', request);
    return json({ ok: true });
  }

  if (path === '/api/login' && method === 'POST') {
    const body = await readBody(request);
    if (!body || !body.username || !body.password) return fail('اكتب اسم المستخدم وكلمة السر');
    const ipLimit = await rateLimit(env, 'login:ip:' + clientIp(request), 12, 600, 900);
    if (!ipLimit.allowed) {
      await audit(env, null, 'rate_limited', 'دخول من IP محظور مؤقتًا', request);
      return fail('محاولات دخول كتير من نفس الشبكة. استنى ' + Math.ceil(ipLimit.retryAfterSec / 60) + ' دقيقة', 429);
    }
    const userLimit = await rateLimit(env, 'login:user:' + String(body.username).trim().toLowerCase(), 6, 600, 900);
    if (!userLimit.allowed) return fail('محاولات كتير على الحساب ده. استنى ' + Math.ceil(userLimit.retryAfterSec / 60) + ' دقيقة', 429);
    const ident = String(body.username).trim().toLowerCase();
    const identRaw = String(body.username).trim();
    const identDigits = ident.replace(/[^0-9]/g, '');
    // بنجيب كل الحسابات اللي ممكن تطابق الاسم: زي ما اتكتب بالحرف، وبالحروف الصغيرة، وبالرقم
    const candidates = [];
    const seen = new Set();
    for (const probe of [identRaw, ident]) {
      if (!probe) continue;
      const r = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(probe).first();
      if (r && !seen.has(r.id)) { seen.add(r.id); candidates.push(r); }
    }
    if (identDigits) {
      const rp = await env.DB.prepare('SELECT * FROM users WHERE phone IS NOT NULL AND phone <> \'\' AND phone = ?').bind(identDigits).first();
      if (rp && !seen.has(rp.id)) { seen.add(rp.id); candidates.push(rp); }
    }
    if (!candidates.length) {
      await audit(env, null, 'login_failed', 'مستخدم غير موجود: ' + String(body.username).slice(0, 40), request);
      return fail('اسم المستخدم أو كلمة السر غلط', 401);
    }
    let row = null;
    for (const cand of candidates) {
      const h = await pbkdf2(String(body.password), cand.salt);
      if (safeEqual(h, cand.pass_hash)) { row = cand; break; }
    }
    if (!row) {
      await audit(env, candidates[0], 'login_failed', 'كلمة سر غلط', request);
      return fail('اسم المستخدم أو كلمة السر غلط', 401);
    }
    if (!row.active) return fail('الحساب موقوف. كلم الأدمن.', 403);
    const remember = body.remember !== false;
    const cookie = await makeSessionCookie(row, env, remember);
    await audit(env, row, 'login', 'دخول ناجح' + (remember ? ' (حفظ تسجيل الدخول)' : ' (من غير حفظ)'), request);
    return json({ user: publicUser(row) }, 200, { 'set-cookie': cookie });
  }

  if (path === '/api/recovery/use' && method === 'POST') {
    const ipLimit = await rateLimit(env, 'recover:ip:' + clientIp(request), 10, 900, 900);
    if (!ipLimit.allowed) return fail('محاولات كتير. استنى ' + Math.ceil(ipLimit.retryAfterSec / 60) + ' دقيقة وحاول تاني', 429);
    const body = await readBody(request);
    const username = String((body && body.username) || '').trim();
    const code = String((body && body.code) || '').trim().toUpperCase();
    const password = String((body && body.password) || '');
    if (!username || !code) return fail('اكتب اسم المستخدم وكود الاسترجاع');
    if (password.length < 6) return fail('كلمة السر الجديدة لازم ٦ حروف على الأقل');
    const uLimit = await rateLimit(env, 'recover:user:' + username.toLowerCase(), 8, 900, 900);
    if (!uLimit.allowed) return fail('محاولات كتير على الحساب ده. استنى ' + Math.ceil(uLimit.retryAfterSec / 60) + ' دقيقة', 429);
    const ident = username.toLowerCase();
    const digits = ident.replace(/[^0-9]/g, '');
    const cands = [];
    const seen = new Set();
    for (const probe of [username, ident]) {
      if (!probe) continue;
      const r = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(probe).first();
      if (r && !seen.has(r.id)) { seen.add(r.id); cands.push(r); }
    }
    if (digits) {
      const rp = await env.DB.prepare("SELECT * FROM users WHERE phone IS NOT NULL AND phone <> '' AND phone = ?").bind(digits).first();
      if (rp && !seen.has(rp.id)) { seen.add(rp.id); cands.push(rp); }
    }
    let row = null;
    for (const c of cands) {
      if (!c.recovery_hash || !c.recovery_salt) continue;
      const h = await pbkdf2(code, c.recovery_salt);
      if (safeEqual(h, c.recovery_hash)) { row = c; break; }
    }
    if (!row) {
      await audit(env, cands[0] || null, 'recovery_failed', 'كود استرجاع غلط: ' + username.slice(0, 40), request);
      return fail('الكود غلط، أو الحساب ده مفيهوش كود استرجاع متسجل', 401);
    }
    if (!row.active) return fail('الحساب موقوف. كلم الأدمن.', 403);
    const salt = randomHex(16);
    const ph = await pbkdf2(password, salt);
    await env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?')
      .bind(ph, salt, row.id).run();
    await audit(env, row, 'recovery_reset', 'تغيير كلمة السر بكود الاسترجاع', request);
    return json({ ok: true, username: row.username });
  }

  if (path === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });

  /* ----- bridge (واتساب من المتصفح — البرنامج على جهاز المستخدم) ----- */

  if (path === '/api/bridge/next' && method === 'GET') {
    const b = await bridgeByToken(env, request);
    if (!b) return fail('توكن غير صالح', 401);
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE wa_bridge SET last_seen = ?, status = CASE WHEN status = 'pairing' THEN 'ready' ELSE status END WHERE token = ?").bind(now, b.token).run();
    if (b.status === 'blocked' || b.status === 'stopped') return json({ status: b.status, item: null });
    // ١) شغل الرقم المربوط نفسه  ٢) لو مفيش، أي شغل للمستخدم على رقم متاح (بنتبنّاه)
    let row = await env.DB.prepare(
      "SELECT * FROM wa_queue WHERE sender_id = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1",
    ).bind(b.sender_id).first();
    let adopted = 0;
    if (!row) {
      row = await env.DB.prepare(
        `SELECT q.* FROM wa_queue q JOIN senders s ON s.id = q.sender_id
         WHERE q.user_id = ? AND q.status = 'pending' AND s.active = 1
         ORDER BY q.created_at ASC LIMIT 1`,
      ).bind(b.user_id).first();
      if (row && row.sender_id !== b.sender_id) {
        await env.DB.prepare('UPDATE wa_bridge SET sender_id = ? WHERE token = ?').bind(row.sender_id, b.token).run();
        adopted = 1;
      }
    }
    if (!row) return json({ status: b.status, item: null, senderId: b.sender_id });
    await env.DB.prepare("UPDATE wa_queue SET status = 'claimed', claimed_at = ? WHERE id = ? AND status = 'pending'").bind(now, row.id).run();
    return json({ status: 'ready', adopted: adopted, item: { id: row.id, name: row.name, handle: row.handle, text: row.body } });
  }

  if (path === '/api/bridge/report' && method === 'POST') {
    const b = await bridgeByToken(env, request);
    if (!b) return fail('توكن غير صالح', 401);
    const body = await readBody(request);
    const id = String((body && body.id) || '');
    const status = body && ['sent', 'failed', 'skipped'].includes(body.status) ? body.status : 'failed';
    const row = await env.DB.prepare('SELECT * FROM wa_queue WHERE id = ? AND sender_id = ?').bind(id, b.sender_id).first();
    if (!row) return fail('الرسالة مش موجودة', 404);
    await env.DB.prepare('UPDATE wa_queue SET status = ?, note = ?, done_at = ? WHERE id = ?')
      .bind(status, String((body && body.note) || '').slice(0, 200), new Date().toISOString(), id)
      .run();
    return json({ ok: true, status });
  }

  if (path === '/api/bridge/state' && method === 'POST') {
    const b = await bridgeByToken(env, request);
    if (!b) return fail('توكن غير صالح', 401);
    const body = await readBody(request);
    const status = body && ['pairing', 'ready', 'blocked', 'stopped'].includes(body.status) ? body.status : 'pairing';
    const now = new Date().toISOString();
    await env.DB.prepare('UPDATE wa_bridge SET status = ?, info = ?, last_seen = ? WHERE token = ?')
      .bind(status, String((body && body.info) || '').slice(0, 300), now, b.token)
      .run();
    if (status === 'blocked') {
      await env.DB.batch([
        env.DB.prepare("UPDATE campaigns SET status = 'stopped', stopped_reason = 'whatsapp_warning', updated_at = ? WHERE user_id = ? AND status = 'running'").bind(now, b.user_id),
        env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').bind(
          b.user_id, 'whatsapp_warning', 'واتساب بعت تحذير على الرقم — الإرسال اتوقف فورًا', now,
        ),
        env.DB.prepare("UPDATE users SET status = 'risk', cooldown_until = ? WHERE id = ?").bind(new Date(Date.now() + 86400000).toISOString(), b.user_id),
      ]);
    }
    return json({ ok: true, status });
  }

  let user = await readSession(request, env);
  if (user) user = await enforceExpiry(env, user);
  if (path === '/api/me' && method === 'GET') {
    if (!user) {
    try { await audit(env, null, 'unauth_401', 'طلب بدون جلسة: ' + path, request); } catch (e) { /* ignore */ }
    return fail('مش مسجل دخول', 401);
  }
    return json({ user: publicUser(user) });
  }
  if (!user) return fail('مش مسجل دخول', 401);

  if (path === '/api/state' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, value FROM user_data WHERE user_id = ?').bind(user.id).all();
    const out = { state: null, stats: null };
    for (const r of rows.results || []) {
      try {
        if (r.key === 'state') out.state = JSON.parse(r.value);
        if (r.key === 'stats') out.stats = JSON.parse(r.value);
      } catch {
        /* ignore */
      }
    }
    return json(out);
  }

  if (path === '/api/state' && method === 'PUT') {
    const body = await readBody(request);
    if (!body || typeof body.state !== 'object' || body.state === null) return fail('بيانات غير صحيحة');
    const value = JSON.stringify(body.state);
    if (value.length > 1_500_000) return fail('البيانات أكبر من المسموح');
    await env.DB.prepare(
      `INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, 'state', ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
      .bind(user.id, value, new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  /* ----- حسابات الإعلانات ----- */

  if (path === '/api/accounts' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT channel, status, account_name, page_name, page_id, connected_at FROM ad_accounts WHERE user_id = ?').bind(user.id).all();
    return json({ accounts: rows.results || [] });
  }

  if (path === '/api/connect/start' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    const origin = new URL(request.url).origin;
    const appId = String(env.META_APP_ID || '').trim();
    const state = crypto.randomUUID().replace(/-/g, '');
    await env.DB.prepare('INSERT OR REPLACE INTO connect_states (state, user_id, channel, created_at) VALUES (?, ?, ?, ?)')
      .bind(state, user.id, channel, new Date().toISOString()).run();
    let url = '';
    let mode = 'login';
    if (channel === 'whatsapp') {
      mode = 'qr';
      url = 'https://web.whatsapp.com/';
    } else if (appId) {
      mode = 'oauth';
      const scope = channel === 'instagram'
        ? 'instagram_basic,instagram_manage_messages,pages_show_list,pages_manage_metadata,business_management'
        : 'pages_show_list,pages_messaging,pages_manage_metadata,pages_read_engagement';
      url = 'https://www.facebook.com/v19.0/dialog/oauth?client_id=' + encodeURIComponent(appId) +
        '&redirect_uri=' + encodeURIComponent(origin + '/api/connect/callback') +
        '&state=' + encodeURIComponent(state) + '&response_type=code&scope=' + encodeURIComponent(scope);
    } else {
      mode = 'login';
      url = channel === 'facebook' ? 'https://www.facebook.com/login.php' : 'https://www.instagram.com/accounts/login/';
    }
    return json({ url, mode, state, hasKeys: !!appId });
  }

  if (path === '/api/connect/callback' && method === 'GET') {
    const uu = new URL(request.url);
    const origin = uu.origin;
    const code = uu.searchParams.get('code') || '';
    const state = uu.searchParams.get('state') || '';
    const st = state ? await env.DB.prepare('SELECT * FROM connect_states WHERE state = ?').bind(state).first() : null;
    if (!st) return Response.redirect(origin + '/?connect=error&why=state', 302);
    const appId = String(env.META_APP_ID || '').trim();
    const appSecret = String(env.META_APP_SECRET || '').trim();
    if (!code || !appId || !appSecret) return Response.redirect(origin + '/?connect=error&why=keys', 302);
    try {
      const tokRes = await fetch('https://graph.facebook.com/v19.0/oauth/access_token?client_id=' + encodeURIComponent(appId) +
        '&redirect_uri=' + encodeURIComponent(origin + '/api/connect/callback') +
        '&client_secret=' + encodeURIComponent(appSecret) + '&code=' + encodeURIComponent(code));
      const tok = await tokRes.json();
      if (!tok || !tok.access_token) return Response.redirect(origin + '/?connect=error&why=token', 302);
      let pageName = '';
      let pageId = '';
      let pagesList = [];
      try {
        const pagesRes = await fetch('https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}&limit=100&access_token=' + encodeURIComponent(tok.access_token));
        const pages = await pagesRes.json();
        if (pages && pages.data && pages.data.length) {
          pagesList = pages.data.map((pg) => ({
            id: String(pg.id || ''),
            name: String(pg.name || ''),
            picture: (pg.picture && pg.picture.data && pg.picture.data.url) || '',
            token: String(pg.access_token || ''),
            ig: pg.instagram_business_account ? {
              id: String(pg.instagram_business_account.id || ''),
              username: String(pg.instagram_business_account.username || ''),
              picture: String(pg.instagram_business_account.profile_picture_url || ''),
            } : null,
          }));
        }
      } catch (e) { /* ignore */ }
      if (pagesList.length) {
        await env.DB.prepare("INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, 'fb_pages', ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
          .bind(st.user_id, JSON.stringify(pagesList), new Date().toISOString()).run();
      }
      const owner = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(st.user_id).first();
      const st2 = pagesList.length ? 'needs_page' : 'connected';
      await env.DB.prepare(
        `INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, connected_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, channel) DO UPDATE SET status = excluded.status, account_name = excluded.account_name,
           page_name = excluded.page_name, page_id = excluded.page_id, connected_at = excluded.connected_at, updated_at = excluded.updated_at`,
      ).bind(crypto.randomUUID(), st.user_id, st.channel, st2, pageName || 'حساب شخصي', pageName, pageId, new Date().toISOString(), new Date().toISOString()).run();
      await audit(env, owner, 'account_connected', 'ربط رسمي (OAuth) ' + st.channel, request);
      await env.DB.prepare('DELETE FROM connect_states WHERE state = ?').bind(state).run();
      return Response.redirect(origin + '/?connect=ok&channel=' + encodeURIComponent(st.channel), 302);
    } catch (e) {
      return Response.redirect(origin + '/?connect=error&why=ex', 302);
    }
  }

  if (path === '/api/connect/fail' && method === 'POST') {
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

  if (path === '/api/connect/pages' && method === 'GET') {
    let list = [];
    try {
      const row = await env.DB.prepare("SELECT value FROM user_data WHERE user_id = ? AND key = 'fb_pages'").bind(user.id).first();
      if (row && row.value) list = JSON.parse(row.value);
    } catch (e) { list = []; }
    const ch = String(url.searchParams.get('channel') || 'facebook');
    const acc = await env.DB.prepare('SELECT status, page_id, page_name, account_name FROM ad_accounts WHERE user_id = ? AND channel = ?').bind(user.id, ch).first();
    // قايمة الصفحات بتاعة فيسبوك بس — واتساب بياخد رقم/اسم الحساب من جلسته، مش صفحات
    const pages = ch === 'facebook' ? (list || []).map((x) => ({
      id: x.id,
      name: x.name,
      picture: x.picture || '',
      ig: x.ig || null,
    })) : [];
    const igs = ch === 'instagram' ? (list || []).filter((x) => x.ig && x.ig.id).map((x) => ({ id: x.ig.id, name: '@' + x.ig.username, picture: x.ig.picture || '', pageId: x.id })) : [];
    return json({ pages, igs, account: acc || null });
  }

  if (path === '/api/connect/pages' && method === 'POST') {
    // تطبيق الديسكتوب بيقرا صفحات الحساب من الجلسة المفتوحة ويرفعها هنا
    const body = await readBody(request);
    const channel = String((body && body.channel) || 'facebook');
    const list = Array.isArray(body && body.pages) ? body.pages : [];
    const clean = list.map((x) => ({
      id: String((x && x.id) || '').slice(0, 40),
      name: String((x && x.name) || '').slice(0, 80),
      picture: String((x && x.picture) || ''),
      ig: (x && x.ig) || null,
    })).filter((x) => x.id || x.name);
    if (!clean.length) return fail('مفيش صفحات في القايمة');
    await env.DB.prepare("INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, 'fb_pages', ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(user.id, JSON.stringify(clean), new Date().toISOString()).run();
    const cur = await env.DB.prepare('SELECT status, page_name FROM ad_accounts WHERE user_id = ? AND channel = ?').bind(user.id, channel).first();
    if (!cur || cur.status !== 'connected') {
      await env.DB.prepare(
        "INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, updated_at) VALUES (?, ?, ?, 'needs_page', '', '', '', ?) ON CONFLICT(user_id, channel) DO UPDATE SET status = 'needs_page', updated_at = excluded.updated_at"
      ).bind(crypto.randomUUID(), user.id, channel, new Date().toISOString()).run();
    }
    return json({ ok: true, count: clean.length });
  }

  if (path === '/api/connect/pick-page' && method === 'POST') {
    const body = await readBody(request);
    const pageId = String((body && body.pageId) || '').trim();
    if (!pageId) return fail('اختار الصفحة الأول');
    let list = [];
    try {
      const row = await env.DB.prepare("SELECT value FROM user_data WHERE user_id = ? AND key = 'fb_pages'").bind(user.id).first();
      if (row && row.value) list = JSON.parse(row.value);
    } catch (e) { list = []; }
    const pg = (list || []).find((x) => String(x.id) === pageId);
    const pageName = pg ? String(pg.name || '') : String((body && body.pageName) || '').trim().slice(0, 80);
    if (!pageName) return fail('الصفحة مش موجودة في قايمة حسابك');
    const nowIso = new Date().toISOString();
    const acc = await env.DB.prepare('SELECT account_name FROM ad_accounts WHERE user_id = ? AND channel = ?').bind(user.id, 'facebook').first();
    const accName = (acc && acc.account_name) || 'حساب شخصي';
    await env.DB.prepare(
      `INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, connected_at, updated_at)
       VALUES (?, ?, 'facebook', 'connected', ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, channel) DO UPDATE SET status = 'connected', account_name = excluded.account_name,
         page_name = excluded.page_name, page_id = excluded.page_id, connected_at = excluded.connected_at, updated_at = excluded.updated_at`,
    ).bind(crypto.randomUUID(), user.id, accName, pageName, pageId, nowIso, nowIso).run();
    const prevPage = user.page_ref || '';
    await env.DB.prepare('UPDATE users SET page_ref = ? WHERE id = ?').bind(pageId, user.id).run();
    if (prevPage && prevPage !== pageId) {
      await audit(env, user, 'page_changed', 'غيّر الصفحة من ' + prevPage + ' إلى ' + pageName + ' (' + pageId + ')', request);
    }
    await audit(env, user, 'page_selected', 'اختار صفحة فيسبوك: ' + pageName + ' (' + pageId + ')', request);
    return json({ ok: true, page: { id: pageId, name: pageName } });
  }

  if (path === '/api/accounts/connect' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    const accountName = String((body && body.accountName) || '').trim().slice(0, 80);
    const pageName = String((body && body.pageName) || '').trim().slice(0, 80);
    const pageId = String((body && body.pageId) || '').trim().slice(0, 80);
    if (channel === 'facebook' && !pageName) return fail('اختار الصفحة اللي هتبعت منها');
    await env.DB.prepare(
      `INSERT INTO ad_accounts (id, user_id, channel, status, account_name, page_name, page_id, connected_at, updated_at)
       VALUES (?, ?, ?, 'connected', ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, channel) DO UPDATE SET status = 'connected', account_name = excluded.account_name,
         page_name = excluded.page_name, page_id = excluded.page_id, connected_at = excluded.connected_at, updated_at = excluded.updated_at`,
    ).bind(crypto.randomUUID(), user.id, channel, accountName, pageName, pageId, new Date().toISOString(), new Date().toISOString()).run();
    // واتساب: الربط لازم يخلي فيه رقم مضاف، وإلا الحملة مش هتلاقي جسر تشغله
    if (channel === 'whatsapp') {
      const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM senders WHERE user_id = ?').bind(user.id).first();
      if (!cnt || !Number(cnt.n)) {
        const phone = String((body && body.phone) || '').replace(/[^0-9]/g, '');
        await env.DB.prepare(
          `INSERT INTO senders (id, user_id, label, phone, channel, status, daily_limit, hourly_limit, warmup_start, active, created_at)
           VALUES (?, ?, ?, ?, 'whatsapp_browser', 'safe', 100, 20, ?, 1, ?)`,
        ).bind(crypto.randomUUID(), user.id, accountName || 'واتساب', phone, new Date().toISOString().slice(0, 10), new Date().toISOString()).run();
        await audit(env, user, 'sender_auto', 'رقم واتساب اتضاف تلقائيًا بعد الربط', request);
      }
    }
    await audit(env, user, 'account_connected', 'ربط حساب ' + channel, request);
    return json({ ok: true });
  }

  if (path === '/api/accounts/disconnect' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').trim();
    await env.DB.prepare("UPDATE ad_accounts SET status = 'disconnected', updated_at = ? WHERE user_id = ? AND channel = ?")
      .bind(new Date().toISOString(), user.id, channel).run();
    await audit(env, user, 'account_disconnected', 'فصل حساب ' + channel, request);
    return json({ ok: true });
  }

  /* ----- كود الاسترجاع الذاتي ----- */

  if (path === '/api/recovery/status' && method === 'GET') {
    if (!user) return fail('سجّل دخول الأول', 401);
    return json({ has: !!user.recovery_hash, setAt: user.recovery_set_at || '' });
  }

  if (path === '/api/recovery/set' && method === 'POST') {
    if (!user) return fail('سجّل دخول الأول', 401);
    const body = await readBody(request);
    const code = String((body && body.code) || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,12}$/.test(code)) return fail('الكود لازم من ٦ لـ١٢ حرف/رقم إنجليزي (بدون مسافات)');
    if (/^(\d)\1+$/.test(code)) return fail('الكود ضعيف — متكررش نفس الرقم');
    const salt = randomHex(16);
    const h = await pbkdf2(code, salt);
    await env.DB.prepare('UPDATE users SET recovery_hash = ?, recovery_salt = ?, recovery_set_at = ? WHERE id = ?')
      .bind(h, salt, new Date().toISOString(), user.id).run();
    await audit(env, user, 'recovery_set', 'تحديد/تغيير كود الاسترجاع', request);
    return json({ ok: true });
  }


  /* ----- حسابي: البيانات + الصورة ----- */

  if (path === '/api/profile' && method === 'POST') {
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const fullName = String(body.fullName || '').trim().slice(0, 60);
    const phone = String(body.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const email = String(body.email || '').trim().slice(0, 120);
    if (email && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email)) return fail('الإيميل مش صحيح');
    if (phone && phone.replace(/[^0-9]/g, '').length < 8) return fail('رقم التواصل مش صحيح');
    await env.DB.prepare('UPDATE users SET full_name = ?, phone = ?, email = ? WHERE id = ?')
      .bind(fullName, phone || null, email || null, user.id).run();
    await audit(env, user, 'profile_updated', 'تعديل بيانات الحساب', request);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ user: publicUser(fresh) });
  }

  if (path === '/api/profile/avatar' && method === 'POST') {
    const body = await readBody(request);
    const image = String((body && body.image) || '');
    if (!image) return fail('مفيش صورة');
    if (image.length > 900000) return fail('الصورة كبيرة — اختار صورة أصغر');
    const bad = badImageReason(image);
    if (bad) return fail(bad);
    await env.DB.prepare('UPDATE users SET avatar = ? WHERE id = ?').bind(image, user.id).run();
    await audit(env, user, 'avatar_updated', 'تغيير الصورة الشخصية', request);
    return json({ ok: true });
  }

  if (path === '/api/profile/avatar' && method === 'DELETE') {
    await env.DB.prepare('UPDATE users SET avatar = NULL WHERE id = ?').bind(user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/password' && method === 'POST') {
    const body = await readBody(request);
    if (!body || !body.current || !body.next) return fail('اكتب كلمة السر الحالية والجديدة');
    if (String(body.next).length < 6) return fail('كلمة السر الجديدة لازم ٦ حروف على الأقل');
    const hash = await pbkdf2(String(body.current), user.salt);
    if (!safeEqual(hash, user.pass_hash)) return fail('كلمة السر الحالية غلط', 401);
    const salt = randomHex(16);
    const next = await pbkdf2(String(body.next), salt);
    await env.DB.prepare('UPDATE users SET pass_hash = ?, salt = ?, session_version = session_version + 1 WHERE id = ?').bind(next, salt, user.id).run();
    await audit(env, user, 'password_changed', 'تغيير كلمة السر (كل الجلسات القديمة اتلغت)', request);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    const cookie = await makeSessionCookie(fresh, env);
    return json({ ok: true }, 200, { 'set-cookie': cookie });
  }

  /* ----- campaigns ----- */

  if (path === '/api/campaigns' && method === 'POST') {
    if (!user.owner && user.plan_expires_at && new Date(user.plan_expires_at).getTime() < Date.now()) {
      return fail('الاشتراك انتهى — الرصيد اتصفّر والحملات اتوقفت. جدّد من صفحة الباقات عشان تكمّل', 402);
    }
    const lim = await rateLimit(env, 'campaign:' + user.id, 30, 3600, 900);
    if (!lim.allowed) return fail('حملات كتير في وقت قصير. استنى شوية', 429);
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const texts = Array.isArray(body.messages) ? body.messages : [];
    const contacts = Array.isArray(body.contacts) ? body.contacts.slice(0, 5000) : [];
    if (!contacts.length) return fail('مفيش عملاء في القايمة');
    if (!texts.some((t) => String(t || '').trim())) return fail('اكتب نص الرسالة الأول');
    const cleanTexts = texts.map((t) => String(t || '').trim()).filter(Boolean);
    if (cleanTexts.length < 3) return fail('لازم 3 رسايل على الأقل في الحملة — اكتب 3 نسخ مختلفة');
    const norm = cleanTexts.map((t) => t.replace(/\s+/g, ' ').toLowerCase());
    if (new Set(norm).size !== norm.length) return fail('الرسايل لازم تكون مختلفة عن بعضها — في نسخة مكررة حرفيًا');
    if (norm.length === 3) {
      const ws = norm.map((t) => new Set(t.split(' ')));
      for (let i = 0; i < ws.length; i++) {
        for (let j = i + 1; j < ws.length; j++) {
          let inter = 0;
          ws[i].forEach((w) => { if (ws[j].has(w)) inter++; });
          const union = ws[i].size + ws[j].size - inter;
          if (union > 0 && inter / union > 0.85) return fail('الرسايل التلاتة متشابهة جدًا — غيّر كلمات في كل نسخة');
        }
      }
    }
    const wanted = (Array.isArray(body.channels) && body.channels.length ? body.channels : [body.channel])
      .filter((x) => CHANNELS.some((c) => c.id === x));
    const channels = wanted.length ? [...new Set(wanted)] : [CHANNELS.some((c) => c.id === user.channel) ? user.channel : 'facebook'];
    const channel = channels[0];
    let intervalMin = parseInt(body.intervalMin, 10);
    let intervalMax = parseInt(body.intervalMax, 10);
    if (!Number.isFinite(intervalMin) || !Number.isFinite(intervalMax)) return fail('اكتب أقل وأكتر مدة بين الرسايل بالثواني');
    if (intervalMin < 1 || intervalMax < 1) return fail('المدة لازم ثانية واحدة على الأقل');
    if (intervalMin > 3600 || intervalMax > 3600) return fail('أقصى مدة ساعة واحدة');
    if (intervalMin > intervalMax) return fail('أقل مدة لازم تكون أصغر من أكتر مدة');
    const remaining = Number(user.remaining || 0);
    if (!user.owner && remaining <= 0) return fail('رصيد الرسائل خلص. اشتر باقة الأول');
    if (user.status === 'blocked') return fail('الصفحة دي استفادت من التجربة المجانية قبل كده — لازم اشتراك أو شراء ليميت', 403);
    if (!user.page_ref) return fail('اربط صفحتك الأول من «الصفحة المرتبطة» قبل الإرسال');
    if (!user.owner && inCooldown(user)) return fail('الحساب في فترة تهدئة لحد ' + String(user.cooldown_until).slice(0, 16) + '. مينفعش تبعت دلوقتي', 429);
    const usage = await usageCounts(env, user.id);
    const dailyCap = effectiveDailyLimit(user);
    const hourCap = Number(user.hourly_limit || 40);
    const leftToday = Math.max(0, dailyCap - usage.day);
    const leftHour = Math.max(0, hourCap - usage.hour);
    if (!leftToday) return fail('وصلت للحد اليومي (' + dailyCap + ' رسالة). جرّب بكره', 429);
    if (!leftHour) return fail('وصلت للحد بالساعة (' + hourCap + ' رسالة). استنى شوية', 429);

    const blockedRows = await env.DB.prepare('SELECT contact_key FROM blocklist WHERE user_id = ?').bind(user.id).all();
    const blocked = new Set((blockedRows.results || []).map((r) => r.contact_key));
    const touchRows = await env.DB.prepare('SELECT contact_key, last_sent_at FROM contact_touch WHERE user_id = ?').bind(user.id).all();
    const touched = new Map((touchRows.results || []).map((r) => [r.contact_key, r.last_sent_at]));
    const dayMs = 24 * 3600 * 1000;
    const clean = contacts.filter((c) => {
      const key = String(c.handle || c.name || '').trim();
      if (blocked.has(key)) return false;
      const last = touched.get(key);
      if (last && Date.now() - new Date(last).getTime() < dayMs) return false;
      return true;
    });

    if (user.status === 'expired') {
      return fail('اشتراكك انتهى — الرصيد المتبقي اتصفّر والحملات الشغالة اتوقفت. جدّد من صفحة الباقات عشان تكمّل', 402);
    }
    const unlimited = !!user.owner || (!!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now());
    if (!unlimited && user.balance_expiry && new Date(user.balance_expiry).getTime() < Date.now()) {
      return fail('رصيدك انتهت صلاحيته يوم ' + String(user.balance_expiry).slice(0, 10) + '. اشتر باقة جديدة', 402);
    }
    // الوضع الآمن لواتساب: حد يومي + مدة بين الرسايل
    const hasWa = channels.some((ch) => String(ch).startsWith('whatsapp'));
    const safeServer = await getWaSafe(env);
    let safe = null;
    let safeRefused = 0;
    if (hasWa) {
      const req = body.safe || {};
      if (req.enabled) {
        safe = {
          dailyLimit: waLimitFor(user),
          intervalSec: waIntervalFor(user, safeServer.intervalSec),
        };
      } else {
        safeRefused = 1;
      }
    }
    let waSentToday = 0;
    if (hasWa) {
      const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const r = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM campaign_log l JOIN campaigns c ON c.id = l.campaign_id WHERE c.user_id = ? AND l.ts >= ? AND l.channel LIKE 'whatsapp%' AND l.status IN ('sent','seen','reply')",
      ).bind(user.id, dayAgo).first();
      waSentToday = r ? Number(r.n) : 0;
    }
    const mult = channels.reduce((a, ch) => a + creditsFor(ch), 0);
    const capPerChannel = Math.min(unlimited ? 100000 : Math.floor(remaining / Math.max(1, mult)), leftToday, leftHour);
    const targets = clean.slice(0, capPerChannel);
    if (!targets.length) return fail('مفيش عملاء مؤهلين للإرسال دلوقتي (قائمة المنع أو حد ٢٤ ساعة أو حدود الحساب)');
    let plan = buildPlan(targets, texts, user.page_name || user.username, channels);
    if (hasWa && safe) {
      const room = Math.max(0, safe.dailyLimit - waSentToday);
      let kept = 0;
      plan = plan.filter((it) => {
        if (!String(it.channel || '').startsWith('whatsapp')) return true;
        if (kept >= room) return false;
        kept++;
        return true;
      });
      if (!plan.length) return fail('حد واتساب الآمن اليومي (' + safe.dailyLimit + ' رسالة) خلص النهاردة — كمّل بكره أو زوّد الحد من لوحة المالك');
      // الوتيرة الآمنة: مدة بين الرسايل مش أقل من الحد
      if (intervalMin < safe.intervalSec) intervalMin = safe.intervalSec;
      if (intervalMax < intervalMin + 10) intervalMax = intervalMin + 10;
    }

    // توزيع العملاء على أرقام الواتساب المتاحة (لو القناة واتساب)
    let senderIds = [];
    if (String(channel).startsWith('whatsapp')) {
      const picked = Array.isArray(body.senderIds) ? body.senderIds.map((x) => String(x || '')).filter(Boolean) : [];
      if (picked.length) {
        const placeholders = picked.map(() => '?').join(',');
        const sRows = await env.DB.prepare(
          "SELECT id FROM senders WHERE user_id = ? AND active = 1 AND status != 'stopped' AND id IN (" + placeholders + ") ORDER BY created_at ASC",
        ).bind(user.id, ...picked).all();
        senderIds = (sRows.results || []).map((r) => r.id);
        if (!senderIds.length) return fail('الأرقام اللي اخترتها مش متاحة — اختار رقم تاني');
      } else {
        const sRows = await env.DB.prepare(
          "SELECT id FROM senders WHERE user_id = ? AND active = 1 AND status != 'stopped' ORDER BY created_at ASC",
        ).bind(user.id).all();
        senderIds = (sRows.results || []).map((r) => r.id);
      }
      if (senderIds.length) {
        let k = 0;
        plan.forEach((p) => {
          if (String(p.channel || '').startsWith('whatsapp')) {
            p.senderId = senderIds[k % senderIds.length];
            k++;
          }
        });
      }
    }
    if (!plan.length) return fail('مفيش رسايل صالحة');

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO campaigns (id, user_id, name, status, total, sent, seen, reply, failed, interval_min, interval_max, plan, cursor, created_at, updated_at)
         VALUES (?, ?, ?, 'running', ?, 0, 0, 0, 0, ?, ?, ?, 0, ?, ?)`,
      ).bind(id, user.id, String(body.name || 'حملة').slice(0, 80), plan.length, intervalMin, intervalMax, JSON.stringify(plan), now, now),
      env.DB.prepare('UPDATE campaigns SET channel = ?, channels = ?, senders = ?, safe_mode = ?, safe_refused = ? WHERE id = ?').bind(channel, JSON.stringify(channels), JSON.stringify(senderIds), safe ? 1 : 0, safeRefused, id),
      env.DB.prepare('UPDATE users SET remaining = MAX(0, remaining - ?) WHERE id = ?').bind(unlimited ? 0 : plan.reduce((a, it) => a + creditsFor(it.channel), 0), user.id),
    ]);

    const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
    await stub.fetch('https://do/start', { method: 'POST', body: JSON.stringify({ campaignId: id }) });

    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ campaignId: id, total: plan.length, user: publicUser(fresh) });
  }

  if (path === '/api/campaigns' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, name, status, total, sent, seen, reply, failed, interval_min, interval_max, cursor, channels, channel, created_at, updated_at, error FROM campaigns WHERE user_id = ? ORDER BY created_at DESC LIMIT 12',
    ).bind(user.id).all();
    return json({ campaigns: rows.results || [] });
  }

  const cm = path.match(/^\/api\/campaigns\/([^/]+)(\/stop|\/start|\/pause|\/resume|\/next|\/progress)?$/);
  if (cm) {
    const id = cm[1];
    const row = await env.DB.prepare('SELECT * FROM campaigns WHERE id = ? AND user_id = ?').bind(id, user.id).first();
    if (!row) return fail('الحملة مش موجودة', 404);

    if (cm[2] === '/start' && method === 'POST') {
      const sLimit = await rateLimit(env, 'start:' + user.id, 6, 600, 600);
      if (!sLimit.allowed) return fail('محاولات كتير لكلمة السر. استنى ' + Math.ceil(sLimit.retryAfterSec / 60) + ' دقيقة', 429);
      const sBody = await readBody(request);
      const sPass = String((sBody && sBody.password) || '');
      if (!sPass) return fail('اكتب كلمة السر عشان تشغّل الحملة');
      const sHash = await pbkdf2(sPass, user.salt);
      if (!safeEqual(sHash, user.pass_hash)) {
        await audit(env, user, 'campaign_start_denied', 'كلمة سر غلط قبل تشغيل: ' + row.name, request);
        return fail('كلمة السر غلط', 401);
      }
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
      await env.DB.prepare("UPDATE campaigns SET status = 'running', error = NULL, updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), id).run();
      await stub.fetch('https://do/start', { method: 'POST', body: JSON.stringify({ campaignId: id }) });
      await audit(env, user, 'campaign_started', 'تشغيل حملة: ' + row.name, request);
      return json({ ok: true, status: 'running' });
    }

    if (cm[2] === '/pause' && method === 'POST') {
      // إيقاف مؤقت: بنوقف التشغيل وبنسيب المؤشر مكانه — الاستكمال بيكمل من نفس النقطة
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
      await stub.fetch('https://do/stop', { method: 'POST', body: JSON.stringify({ campaignId: id }) });
      await env.DB.prepare("UPDATE campaigns SET status = 'paused', stopped_reason = 'user_pause', updated_at = ? WHERE id = ? AND status IN ('running','awaiting_desktop')")
        .bind(new Date().toISOString(), id).run();
      await audit(env, user, 'campaign_paused', 'إيقاف مؤقت: ' + row.name, request);
      const fresh0 = await env.DB.prepare('SELECT status, cursor, sent, failed, total FROM campaigns WHERE id = ?').bind(id).first();
      return json({ ok: true, status: 'paused', campaign: fresh0 });
    }

    if (cm[2] === '/resume' && method === 'POST') {
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
      await env.DB.prepare("UPDATE campaigns SET status = 'running', stopped_reason = NULL, error = NULL, updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), id).run();
      await stub.fetch('https://do/start', { method: 'POST', body: JSON.stringify({ campaignId: id }) });
      await audit(env, user, 'campaign_resumed', 'استكمال حملة: ' + row.name, request);
      const fresh1 = await env.DB.prepare('SELECT status, cursor, sent, failed, total FROM campaigns WHERE id = ?').bind(id).first();
      return json({ ok: true, status: 'running', campaign: fresh1 });
    }

    if (cm[2] === '/stop' && method === 'POST') {
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));
      await stub.fetch('https://do/stop', { method: 'POST', body: JSON.stringify({ campaignId: id }) });
      await env.DB.prepare("UPDATE campaigns SET status = 'stopped', stopped_reason = 'user_stop', updated_at = ? WHERE id = ? AND status IN ('running','paused','awaiting_desktop')")
        .bind(new Date().toISOString(), id).run();
      await audit(env, user, 'campaign_stopped', 'إيقاف نهائي: ' + row.name, request);
      const c = await env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(id).first();
      const unsent = Math.max(0, c.total - c.sent - c.failed);
      const refundMult = creditsFor(c.channel || 'facebook');
      const unlimitedNow = !!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now();
      if (unsent > 0 && !unlimitedNow) {
        await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(unsent * refundMult, user.id).run();
      }
      const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
      return json({ ok: true, refunded: unsent, user: publicUser(fresh) });
    }

    // حماية: حملة معلّقة على البرنامج من غير أي نبضة لمدة ٥ دقايق → تتقفل وترجّع الرصيد
    if (row.status === 'awaiting_desktop') {
      const upd = new Date(row.updated_at || row.created_at || 0).getTime();
      if (upd && Date.now() - upd > 5 * 60 * 1000) {
        const unsent0 = Math.max(0, Number(row.total || 0) - Number(row.sent || 0) - Number(row.failed || 0));
        const mult0 = creditsFor(row.channel || 'facebook');
        const unl0 = !!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now();
        await env.DB.prepare("UPDATE campaigns SET status = 'stopped', stopped_reason = 'no_bridge', updated_at = ? WHERE id = ?")
          .bind(new Date().toISOString(), id).run();
        if (unsent0 > 0 && !unl0) {
          await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(unsent0 * mult0, user.id).run();
        }
        return json({ done: true, status: 'stopped', stoppedReason: 'no_bridge', refunded: unl0 ? 0 : unsent0 });
      }
    }

    // البرنامج بيسحب الشغل من هنا (الإرسال الحقيقي بيحصل عنده، السيرفر مش بيحاكي)
    if (cm[2] === '/next' && method === 'POST') {
      if (!['running', 'awaiting_desktop'].includes(row.status)) return json({ done: true, status: row.status });
      let plan = [];
      try { plan = JSON.parse(row.plan || '[]'); } catch { plan = []; }
      if (row.cursor >= plan.length) return json({ done: true, status: row.status });
      const it = plan[row.cursor] || {};
      return json({
        done: false,
        index: row.cursor,
        total: row.total,
        item: { name: it.name || '', handle: it.handle || '', text: it.text || '', channel: it.channel || row.channel || 'facebook' },
      });
    }

    // تقرير نتيجة كل رسالة من البرنامج — العدادات بقت حقيقية
    if (cm[2] === '/progress' && method === 'POST') {
      const pb = await readBody(request);
      const idx = Number(pb && pb.index);
      if (!Number.isFinite(idx) || idx < 0) return fail('بيانات ناقصة');
      const ok = !!(pb && pb.ok);
      const note = String((pb && pb.error) || '').slice(0, 200);
      let plan = [];
      try { plan = JSON.parse(row.plan || '[]'); } catch { plan = []; }
      const it = plan[idx] || {};
      const now = new Date().toISOString();
      await env.DB.prepare(
        'INSERT INTO campaign_log (campaign_id, ts, name, status, note, sender_id) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(id, now, it.name || '', ok ? 'sent' : 'failed', ok ? 'إرسال حقيقي من البرنامج' : note, it.senderId || null).run();
      await env.DB.prepare(
        `UPDATE campaigns SET cursor = MAX(cursor, ?), sent = sent + ?, failed = failed + ?, updated_at = ? WHERE id = ?`,
      ).bind(idx + 1, ok ? 1 : 0, ok ? 0 : 1, now, id).run();
      const after = await env.DB.prepare('SELECT status, cursor, total, sent, failed FROM campaigns WHERE id = ?').bind(id).first();
      if (after && after.cursor >= after.total) {
        await env.DB.prepare("UPDATE campaigns SET status = 'done', updated_at = ? WHERE id = ?").bind(now, id).run();
      }
      return json({ ok: true, campaign: after });
    }

    if (method === 'GET') {
      const logs = await env.DB.prepare(
        'SELECT ts, name, status, note, sender_id FROM campaign_log WHERE campaign_id = ? ORDER BY id DESC LIMIT 120',
      ).bind(id).all();
      const perSender = await env.DB.prepare(
        `SELECT sender_id, COUNT(*) AS total,
                SUM(CASE WHEN status IN ('sent','seen','reply') THEN 1 ELSE 0 END) AS sent,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM campaign_log WHERE campaign_id = ? GROUP BY sender_id`,
      ).bind(id).all();
      const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
      return json({ campaign: { ...row, plan: undefined }, log: (logs.results || []).reverse(), perSender: perSender.results || [], user: publicUser(fresh) });
    }
  }

  if (path === '/api/log' && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT l.ts, l.name, l.status, l.note FROM campaign_log l
       JOIN campaigns c ON c.id = l.campaign_id WHERE c.user_id = ? ORDER BY l.id DESC LIMIT 200`,
    ).bind(user.id).all();
    return json({ log: (rows.results || []).reverse() });
  }

  if (path === '/api/bridge/token' && method === 'POST') {
    const body = await readBody(request);
    const wantId = String((body && body.senderId) || '');
    let sender = wantId ? await env.DB.prepare('SELECT * FROM senders WHERE id = ? AND user_id = ?').bind(wantId, user.id).first() : null;
    if (!sender) sender = await env.DB.prepare('SELECT * FROM senders WHERE user_id = ? ORDER BY created_at ASC LIMIT 1').bind(user.id).first();
    if (!sender) {
      // مفيش رقم مضاف خالص: بنضيف واحد من الرقم اللي جاي من نافذة واتساب (أو فاضي) بدل ما نرفض
      const phone = String((body && body.phone) || '').replace(/[^0-9]/g, '');
      const nid = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO senders (id, user_id, label, phone, channel, status, daily_limit, hourly_limit, warmup_start, active, created_at)
         VALUES (?, ?, ?, ?, 'whatsapp_browser', 'safe', 100, 20, ?, 1, ?)`,
      ).bind(nid, user.id, 'واتساب', phone, new Date().toISOString().slice(0, 10), new Date().toISOString()).run();
      sender = await env.DB.prepare('SELECT * FROM senders WHERE id = ?').bind(nid).first();
      await audit(env, user, 'sender_auto', 'رقم واتساب اتضاف تلقائيًا وقت تشغيل الجسر', request);
    }
    const senderId = sender.id;
    const token = randomHex(32);
    const now = new Date().toISOString();
    await env.DB.prepare('DELETE FROM wa_bridge WHERE sender_id = ?').bind(senderId).run();
    await env.DB.prepare('INSERT INTO wa_bridge (token, user_id, sender_id, status, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(token, user.id, senderId, 'pairing', now)
      .run();
    await audit(env, user, 'wa_bridge_token', 'ربط واتساب من المتصفح للرقم ' + (sender.phone || senderId), request);
    return json({ token, senderId, phone: sender.phone || '' });
  }

  // إرسال تجريبي حقيقي: بيتحط في نفس الطابور اللي البرنامج بيقرا منه
  if (path === '/api/bridge/test' && method === 'POST') {
    const body = await readBody(request);
    const phone = String((body && body.handle) || '').replace(/[^0-9]/g, '');
    if (phone.length < 8) return fail('اكتب رقم واتساب صحيح');
    const text = String((body && body.text) || 'رسالة تجربة من Amir++ Sender').slice(0, 500);
    const s0 = await env.DB.prepare('SELECT * FROM senders WHERE user_id = ? AND active = 1 ORDER BY created_at ASC LIMIT 1').bind(user.id).first();
    if (!s0) return fail('ضيف رقم واتساب الأول من صفحة الأرقام');
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO wa_queue (id, campaign_id, user_id, sender_id, contact_key, name, handle, body, status, created_at)
       VALUES (?, 'test', ?, ?, ?, 'تجربة', ?, ?, 'pending', ?)`,
    ).bind(id, user.id, s0.id, phone, phone, text, now).run();
    await audit(env, user, 'bridge_test', 'إرسال تجريبي حقيقي إلى ' + phone, request);
    return json({ ok: true, id, senderId: s0.id });
  }

  if (path === '/api/bridge/test/status' && method === 'GET') {
    const id = new URL(request.url).searchParams.get('id') || '';
    const row = await env.DB.prepare('SELECT status, note, claimed_at, done_at FROM wa_queue WHERE id = ? AND user_id = ?').bind(id, user.id).first();
    if (!row) return fail('الرسالة مش موجودة', 404);
    return json({ status: row.status, note: row.note || '', claimed: !!row.claimed_at, done: !!row.done_at });
  }

  if (path === '/api/bridge/status' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT b.sender_id, b.status, b.last_seen, s.phone, s.label FROM wa_bridge b LEFT JOIN senders s ON s.id = b.sender_id WHERE b.user_id = ?',
    ).bind(user.id).all();
    return json({ bridges: rows.results || [] });
  }

  /* ----- ملاحظات: عملاء مستنيين رد ----- */

  if (path === '/api/wa-settings' && method === 'POST') {
    const body = await readBody(request);
    const safeSrv = await getWaSafe(env);
    const dailyLimit = Math.max(10, Math.min(5000, parseInt(body && body.dailyLimit, 10) || waLimitFor(user)));
    const intervalSec = Math.max(10, Math.min(3600, parseInt(body && body.intervalSec, 10) || waIntervalFor(user, safeSrv.intervalSec)));
    const risky = intervalSec < safeSrv.intervalSec;
    if (risky && !body.ack) {
      return json({ ok: false, needsAck: true, risky: true, safeInterval: safeSrv.intervalSec, message: 'المدة اللي اخترتها أقل من المدة الآمنة (' + safeSrv.intervalSec + ' ثانية). الإرسال السريع بيزوّد خطر حظر رقم الواتساب. لو مصمم، أكّد إنك مكمّل على مسؤوليتك.' });
    }
    await env.DB.prepare('UPDATE users SET wa_daily_limit = ?, wa_interval_sec = ? WHERE id = ?').bind(dailyLimit, intervalSec, user.id).run();
    if (risky) await audit(env, user, 'wa_risky_interval', 'مدة ' + intervalSec + 'ث أقل من الآمن ' + safeSrv.intervalSec + 'ث', request);
    return json({ ok: true, dailyLimit, intervalSec, risky, safeInterval: safeSrv.intervalSec });
  }

  if (path === '/api/notes' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM notes WHERE user_id = ? ORDER BY last_at DESC LIMIT 2000').bind(user.id).all();
    const list = rows.results || [];
    return json({ notes: list, open: list.filter((n) => n.status === 'open').length });
  }

  if (path === '/api/notes' && method === 'POST') {
    const body = await readBody(request);
    const rawHandle = String((body && body.handle) || '').trim();
    const digits = rawHandle.replace(/[^0-9+]/g, '');
    const handle = /^[0-9+]{6,}$/.test(digits) && digits.length >= 6 ? digits : rawHandle.toLowerCase();
    if (handle.length < 4) return fail('مفيش اسم أو رقم للعميل');
    const now = new Date().toISOString();
    const name = String((body && body.name) || '').slice(0, 80);
    const channel = String((body && body.channel) || 'facebook').slice(0, 20);
    const lastMessage = String((body && body.lastMessage) || '').slice(0, 400);
    const lastAt = String((body && body.lastAt) || now).slice(0, 30);
    const phone = String((body && body.phone) || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const existing = await env.DB.prepare('SELECT id FROM notes WHERE user_id = ? AND handle = ?').bind(user.id, handle).first();
    if (existing) {
      await env.DB.prepare("UPDATE notes SET name = COALESCE(NULLIF(?, ''), name), last_message = ?, last_at = ?, channel = ?, phone = COALESCE(NULLIF(?, ''), phone), status = 'open' WHERE id = ?")
        .bind(name, lastMessage, lastAt, channel, phone, existing.id)
        .run();
      return json({ ok: true, id: existing.id, updated: true });
    }
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO notes (id, user_id, name, handle, phone, channel, last_message, last_at, status, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)")
      .bind(id, user.id, name, handle, phone, channel, lastMessage, lastAt, String((body && body.source) || 'manual').slice(0, 40), now)
      .run();
    return json({ ok: true, id });
  }

  if (path === '/api/notes' && method === 'PATCH') {
    const body = await readBody(request);
    const status = body && body.status === 'replied' ? 'replied' : 'open';
    await env.DB.prepare('UPDATE notes SET status = ? WHERE id = ? AND user_id = ?').bind(status, String((body && body.id) || ''), user.id).run();
    return json({ ok: true, status });
  }

  if (path === '/api/notes' && method === 'DELETE') {
    const body = await readBody(request);
    await env.DB.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').bind(String((body && body.id) || ''), user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/notes/import' && method === 'POST') {
    const body = await readBody(request);
    const items = Array.isArray(body && body.notes) ? body.notes.slice(0, 2000) : [];
    const now = new Date().toISOString();
    let added = 0;
    let updated = 0;
    for (const n of items) {
      const rawH = String(n.handle || n.phone || '').trim();
      const dg = rawH.replace(/[^0-9+]/g, '');
      const handle = dg.length >= 6 && /^[0-9+]+$/.test(dg) ? dg : rawH.toLowerCase();
      if (handle.length < 4) continue;
      const msgCount = Number.isFinite(Number(n.msgCount)) ? Number(n.msgCount) : null;
      const convId = String(n.convId || '').slice(0, 120);
      const ex = await env.DB.prepare('SELECT id FROM notes WHERE user_id = ? AND handle = ?').bind(user.id, handle).first();
      if (ex) {
        await env.DB.prepare(
          "UPDATE notes SET name = COALESCE(NULLIF(?, ''), name), last_message = ?, last_at = ?, phone = COALESCE(NULLIF(?, ''), phone), msg_count = COALESCE(?, msg_count), conv_id = COALESCE(NULLIF(?, ''), conv_id), scraped_at = ? WHERE id = ?",
        ).bind(
          String(n.name || '').slice(0, 80),
          String(n.lastMessage || '').slice(0, 400),
          String(n.lastAt || now).slice(0, 30),
          String(n.phone || '').replace(/[^0-9+]/g, '').slice(0, 20),
          msgCount,
          convId,
          now,
          ex.id,
        ).run();
        updated++;
        continue;
      }
      await env.DB.prepare("INSERT INTO notes (id, user_id, name, handle, phone, channel, last_message, last_at, status, source, created_at, msg_count, conv_id, scraped_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), user.id, String(n.name || '').slice(0, 80), handle, String(n.phone || '').replace(/[^0-9+]/g, '').slice(0, 20), String(n.channel || 'facebook').slice(0, 20), String(n.lastMessage || '').slice(0, 400), String(n.lastAt || now).slice(0, 30), String(n.source || 'import').slice(0, 40), now, msgCount, convId, now)
        .run();
      added++;
    }
    return json({ ok: true, added, updated });
  }

  if (path === '/api/notes/export' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM notes WHERE user_id = ? ORDER BY last_at DESC LIMIT 20000').bind(user.id).all();
    const list = rows.results || [];
    const head = ['الاسم', 'الرقم', 'القناة', 'آخر رسالة', 'تاريخ آخر رسالة', 'عدد الرسايل', 'الحالة'];
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.map(esc).join(',')];
    for (const n of list) {
      lines.push([
        n.name || '',
        n.phone || n.handle || '',
        n.channel === 'whatsapp' ? 'واتساب' : n.channel === 'instagram' ? 'انستجرام' : n.channel === 'facebook' ? 'فيسبوك' : (n.channel || ''),
        n.last_message || '',
        String(n.last_at || '').slice(0, 16),
        n.msg_count == null ? '' : n.msg_count,
        n.status === 'replied' ? 'تم الرد' : 'مستني',
      ].map(esc).join(','));
    }
    return new Response('\ufeff' + lines.join('\r\n'), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="amirpp-clients.csv"',
        'cache-control': 'no-store',
      },
    });
  }

  /* ----- senders (أرقام واتساب) ----- */

  /* ===== إشعارات الرسائل (الرسايل الجاية من القنوات المربوطة) ===== */
  if (path === '/api/inbox' && method === 'GET') {
    const rows = await env.DB.prepare(
      "SELECT id, conversation_id, channel, direction, sender_id, sender_name, text, ts, read FROM inbox_messages WHERE user_id = ? ORDER BY ts DESC LIMIT 60"
    ).bind(user.id).all();
    const items = rows.results || [];
    const unread = items.filter((m) => m.direction === 'in' && !m.read).length;
    return json({ items, unread });
  }

  if (path === '/api/inbox/thread' && method === 'GET') {
    const cid = url.searchParams.get('conversationId') || '';
    if (!cid) return fail('محادثة غير محددة');
    const rows = await env.DB.prepare(
      'SELECT * FROM inbox_messages WHERE user_id = ? AND conversation_id = ? ORDER BY ts ASC LIMIT 200'
    ).bind(user.id, cid).all();
    await env.DB.prepare("UPDATE inbox_messages SET read = 1 WHERE user_id = ? AND conversation_id = ? AND direction = 'in'").bind(user.id, cid).run();
    return json({ messages: rows.results || [] });
  }

  if (path === '/api/inbox/read' && method === 'POST') {
    const body = await readBody(request);
    if (body && body.all) {
      await env.DB.prepare("UPDATE inbox_messages SET read = 1 WHERE user_id = ? AND direction = 'in'").bind(user.id).run();
    } else {
      const id = String((body && body.id) || '');
      if (id) await env.DB.prepare('UPDATE inbox_messages SET read = 1 WHERE user_id = ? AND id = ?').bind(user.id, id).run();
    }
    return json({ ok: true });
  }

  if (path === '/api/inbox/reply' && method === 'POST') {
    const body = await readBody(request);
    const cid = String((body && body.conversationId) || '');
    const text = String((body && body.text) || '').trim();
    if (!cid || !text) return fail('مفيش نص للرد');
    const last = await env.DB.prepare(
      'SELECT channel, sender_id, sender_name FROM inbox_messages WHERE user_id = ? AND conversation_id = ? ORDER BY ts DESC LIMIT 1'
    ).bind(user.id, cid).first();
    const id = crypto.randomUUID();
    const ts = Date.now();
    await env.DB.prepare(
      "INSERT INTO inbox_messages (id, user_id, conversation_id, channel, direction, sender_id, sender_name, text, ts, read, simulated, created_at) VALUES (?, ?, ?, ?, 'out', ?, ?, ?, ?, 1, 1, ?)"
    ).bind(id, user.id, cid, (last && last.channel) || 'facebook', (last && last.sender_id) || null, (last && last.sender_name) || null, text, ts, ts).run();
    return json({ ok: true, id, simulated: true });
  }

  if (path === '/api/inbox/in' && method === 'POST') {
    const body = await readBody(request);
    const text = String((body && body.text) || '').trim();
    if (!text) return fail('مفيش نص');
    const chans = ['facebook', 'instagram', 'whatsapp'];
    const channel = chans.includes(String(body && body.channel)) ? String(body.channel) : 'facebook';
    const senderId = String((body && body.senderId) || '');
    const cid = channel + ':' + (senderId || crypto.randomUUID());
    const id = crypto.randomUUID();
    const ts = Number(body && body.ts) || Date.now();
    await env.DB.prepare(
      "INSERT INTO inbox_messages (id, user_id, conversation_id, channel, direction, sender_id, sender_name, text, ts, read, simulated, created_at) VALUES (?, ?, ?, ?, 'in', ?, ?, ?, ?, 0, ?, ?)"
    ).bind(id, user.id, cid, channel, senderId || null, String((body && body.senderName) || 'مرسل'), text, ts, body && body.simulated === false ? 0 : 1, Date.now()).run();
    return json({ ok: true, id, conversationId: cid });
  }

  /* ===== سجل جلسات القنوات من تطبيق الديسكتوب ===== */
  if (path === '/api/desk/log' && method === 'POST') {
    const body = await readBody(request);
    const channel = String((body && body.channel) || '').slice(0, 20);
    if (!['facebook', 'instagram', 'whatsapp'].includes(channel)) return fail('قناة غير معروفة');
    await env.DB.prepare(
      'INSERT INTO desk_log (id, user_id, channel, sender_id, action, detail, at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), user.id, channel, String((body && body.senderId) || '').slice(0, 60), String((body && body.action) || '').slice(0, 40), String((body && body.detail) || '').slice(0, 400), String((body && body.at) || new Date().toISOString()), Date.now()).run();
    return json({ ok: true });
  }

  if (path === '/api/desk/log' && method === 'GET') {
    const isStaff = user.role === 'admin' || !!user.owner;
    const rows = isStaff
      ? await env.DB.prepare('SELECT * FROM desk_log ORDER BY created_at DESC LIMIT 200').all()
      : await env.DB.prepare('SELECT * FROM desk_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(user.id).all();
    return json({ log: rows.results || [] });
  }

  if (path === '/api/senders' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM senders WHERE user_id = ? ORDER BY created_at ASC').bind(user.id).all();
    return json({ senders: rows.results || [] });
  }

  if (path === '/api/senders' && method === 'POST') {
    const body = await readBody(request);
    const phone = String((body && body.phone) || '').replace(/[^0-9]/g, '');
    if (phone.length < 8) return fail('اكتب رقم واتساب صحيح');
    const exists = await env.DB.prepare('SELECT id FROM senders WHERE user_id = ? AND phone = ?').bind(user.id, phone).first();
    if (exists) return fail('الرقم ده مضاف قبل كده');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO senders (id, user_id, label, phone, channel, status, daily_limit, hourly_limit, warmup_start, active, created_at)
       VALUES (?, ?, ?, ?, ?, 'safe', ?, ?, ?, 1, ?)`,
    )
      .bind(
        id, user.id, String((body && body.label) || '').slice(0, 60), phone,
        CHANNELS.some((c) => c.id === (body && body.channel)) ? body.channel : 'whatsapp_browser',
        Math.max(1, parseInt(body && body.dailyLimit, 10) || 100),
        Math.max(1, parseInt(body && body.hourlyLimit, 10) || 20),
        new Date().toISOString().slice(0, 10), new Date().toISOString(),
      )
      .run();
    const row = await env.DB.prepare('SELECT * FROM senders WHERE id = ?').bind(id).first();
    return json({ sender: row });
  }

  if (path === '/api/senders' && method === 'PATCH') {
    const body = await readBody(request);
    if (!body || !body.id) return fail('رقم غير محدد');
    const target = await env.DB.prepare('SELECT * FROM senders WHERE id = ? AND user_id = ?').bind(body.id, user.id).first();
    if (!target) return fail('الرقم مش موجود', 404);
    const sets = [];
    const values = [];
    if (body.active !== undefined) { sets.push('active = ?'); values.push(body.active ? 1 : 0); }
    if (body.label !== undefined) { sets.push('label = ?'); values.push(String(body.label).slice(0, 60)); }
    if (body.dailyLimit !== undefined) { sets.push('daily_limit = ?'); values.push(Math.max(1, parseInt(body.dailyLimit, 10) || 100)); }
    if (body.hourlyLimit !== undefined) { sets.push('hourly_limit = ?'); values.push(Math.max(1, parseInt(body.hourlyLimit, 10) || 20)); }
    if (body.status !== undefined) {
      sets.push('status = ?');
      values.push(String(body.status));
      if (body.status === 'safe') { sets.push('cooldown_until = NULL'); }
    }
    if (!sets.length) return fail('مفيش تعديل');
    values.push(target.id);
    await env.DB.prepare(`UPDATE senders SET ${sets.join(', ')} WHERE id = ?`).bind(...values).run();
    const row = await env.DB.prepare('SELECT * FROM senders WHERE id = ?').bind(target.id).first();
    return json({ sender: row });
  }

  if (path === '/api/senders' && method === 'DELETE') {
    const body = await readBody(request);
    await env.DB.prepare('DELETE FROM senders WHERE id = ? AND user_id = ?').bind(body && body.id, user.id).run();
    return json({ ok: true });
  }

  /* ----- page binding (منع إعادة استخدام التجربة المجانية) ----- */

  if (path === '/api/page/connect' && method === 'POST') {
    const lim = await rateLimit(env, 'page:' + user.id, 15, 3600, 1800);
    if (!lim.allowed) return fail('محاولات ربط كتير. استنى شوية', 429);
    const body = await readBody(request);
    const ref = String((body && body.pageRef) || '').trim().toLowerCase().replace(/\s+/g, '');
    if (ref.length < 3) return fail('اكتب آي دي الصفحة/الحساب (مثال: page ID أو رقم واتساب)');
    const now = new Date().toISOString();
    if (user.page_ref && user.page_ref !== ref) {
      return fail('صفحتك مربوطة خلاص بـ' + user.page_ref + '. تغيير الصفحة محتاج موافقة الأدمن', 403);
    }
    const existing = await env.DB.prepare('SELECT * FROM page_links WHERE page_ref = ?').bind(ref).first();
    if (existing && existing.user_id !== user.id) {
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET status = 'blocked', blocked_reason = 'reuse', page_ref = ? WHERE id = ?").bind(ref, user.id),
        env.DB.prepare('INSERT INTO page_link_log (page_ref, user_id, action, created_at) VALUES (?, ?, ?, ?)').bind(ref, user.id, 'blocked_reuse', now),
        env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').bind(user.id, 'page_reuse', 'محاولة ربط صفحة مستخدمة قبل كده: ' + ref, now),
      ]);
      await audit(env, user, 'page_reuse_blocked', 'محاولة ربط صفحة مستخدمة: ' + ref, request);
      return fail('الصفحة دي استفادت من التجربة المجانية قبل كده — لازم اشتراك أو شراء ليميت', 403);
    }
    if (!existing) {
      await env.DB.prepare('INSERT OR IGNORE INTO page_links (page_ref, user_id, created_at) VALUES (?, ?, ?)').bind(ref, user.id, now).run();
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET page_ref = ?, status = 'safe', blocked_reason = NULL WHERE id = ?").bind(ref, user.id),
      env.DB.prepare('INSERT INTO page_link_log (page_ref, user_id, action, created_at) VALUES (?, ?, ?, ?)').bind(ref, user.id, 'connect', now),
    ]);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ user: publicUser(fresh) });
  }

  if (path === '/api/page/log' && method === 'GET') {
    if (user.role !== 'admin' && !user.owner) return fail('الصفحة دي للأدمن بس', 403);
    const rows = await env.DB.prepare('SELECT page_ref, user_id, action, created_at FROM page_link_log ORDER BY id DESC LIMIT 100').all();
    return json({ log: rows.results || [] });
  }

  /* ----- heartbeat / الترخيص والأجهزة ----- */

  if (path === '/api/desktop/heartbeat' && method === 'POST') {
    const body = await readBody(request);
    const deviceId = String((body && body.deviceId) || '').slice(0, 64);
    if (!deviceId) return fail('deviceId مطلوب');
    const now = new Date().toISOString();
    const known = await env.DB.prepare('SELECT * FROM devices WHERE id = ?').bind(deviceId).first();
    if (known && known.user_id !== user.id) return json({ licensed: false, reason: 'الجهاز مربوط بحساب تاني' }, 403);
    if (!known) {
      const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE user_id = ?').bind(user.id).first();
      if ((count ? count.n : 0) >= 2) {
        await audit(env, user, 'device_limit', 'محاولة تسجيل جهاز تالت', request);
        return json({ licensed: false, reason: 'الحد الأقصى جهازين للحساب. اطلب من المطور AMIR++ يفتح جهاز جديد' }, 403);
      }
      await env.DB.prepare('INSERT INTO devices (id, user_id, platform, user_agent, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(deviceId, user.id, String((body && body.platform) || '').slice(0, 30), (request.headers.get('user-agent') || '').slice(0, 200), now, now)
        .run();
    } else {
      await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').bind(now, deviceId).run();
    }
    const licensed = user.active && user.status !== 'blocked';
    return json({ licensed, reason: licensed ? '' : 'الحساب موقوف أو محظور', user: publicUser(user), serverTime: now });
  }

  if (path === '/api/devices' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT id, platform, last_seen FROM devices WHERE user_id = ? ORDER BY last_seen DESC').bind(user.id).all();
    return json({ devices: rows.results || [], max: 2 });
  }

  /* ----- protection ----- */

  if (path === '/api/protection' && method === 'GET') {
    const usage = await usageCounts(env, user.id);
    const blockedRows = await env.DB.prepare('SELECT contact_key, reason, created_at FROM blocklist WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(user.id).all();
    const logRows = await env.DB.prepare('SELECT kind, detail, created_at FROM protection_log WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(user.id).all();
    return json({
      status: user.status || 'safe',
      cooldownUntil: user.cooldown_until || null,
      dailyLimit: Number(user.daily_limit || 300),
      effectiveDaily: effectiveDailyLimit(user),
      hourlyLimit: Number(user.hourly_limit || 40),
      usedToday: usage.day,
      usedHour: usage.hour,
      optinOnly: !!user.optin_only,
      warmupStart: user.warmup_start || null,
      blocklist: blockedRows.results || [],
      log: logRows.results || [],
    });
  }

  if (path === '/api/protection/block' && method === 'POST') {
    const body = await readBody(request);
    const key = String((body && body.contact) || '').trim();
    if (!key) return fail('اكتب اسم أو رقم العميل');
    await env.DB.prepare('INSERT OR REPLACE INTO blocklist (user_id, contact_key, reason, created_at) VALUES (?, ?, ?, ?)')
      .bind(user.id, key, String((body && body.reason) || 'منع يدوي'), new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path === '/api/protection/block' && method === 'DELETE') {
    const body = await readBody(request);
    const key = String((body && body.contact) || '').trim();
    if (!key) return fail('اكتب اسم أو رقم العميل');
    await env.DB.prepare('DELETE FROM blocklist WHERE user_id = ? AND contact_key = ?').bind(user.id, key).run();
    return json({ ok: true });
  }

  if (path === '/api/protection/optin' && method === 'POST') {
    const body = await readBody(request);
    await env.DB.prepare('UPDATE users SET optin_only = ? WHERE id = ?').bind(body && body.optinOnly ? 1 : 0, user.id).run();
    return json({ ok: true });
  }

  /* ----- shop / purchases ----- */

  if (path === '/api/referral' && method === 'GET') {
    const code = await ensureRefCode(env, user);
    const rows = await env.DB.prepare('SELECT status, reward FROM referrals WHERE inviter_id = ?').bind(user.id).all();
    const list = rows.results || [];
    const settings = await getSettings(env);
    const origin = new URL(request.url).origin;
    return json({
      enabled: !(settings.referralsEnabled === false),
      code,
      link: origin + '/?ref=' + code,
      signups: list.length,
      purchases: list.filter((r) => r.status === 'purchased').length,
      creditsEarned: list.reduce((a, r) => a + Number(r.reward || 0), 0),
      reward: 500,
    });
  }

  if (path === '/api/push/key' && method === 'GET') {
    const v = await getVapid(env);
    return json({ key: v ? v.publicKey : null, enabled: !!v });
  }

  if (path === '/api/push/subscribe' && method === 'POST') {
    const body = await readBody(request);
    const sub = body && body.subscription;
    if (!sub || !sub.endpoint) return fail('اشتراك غير صالح');
    await env.DB.prepare(
      'INSERT INTO push_subs (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id',
    )
      .bind(crypto.randomUUID(), user.id, String(sub.endpoint).slice(0, 500), String((sub.keys && sub.keys.p256dh) || '').slice(0, 200), String((sub.keys && sub.keys.auth) || '').slice(0, 100), new Date().toISOString())
      .run();
    await audit(env, user, 'push_subscribe', 'تشغيل إشعارات الجهاز', request);
    return json({ ok: true });
  }

  if (path === '/api/push/test' && method === 'POST') {
    const r = await sendPush(env, user.id, 'Amir++ Sender', 'إشعار تجربة — الإشعارات شغالة');
    return json(r);
  }

  if (path === '/api/shop' && method === 'GET') {
    const settings = await getSettings(env);
    const elig = await discountEligible(env, user);
    const discS = discountState(settings);
    const active = discS.active;
    const packages = (settings.packages || []).map((p) => ({
      ...p,
      discountPrice: discS.active ? finalPriceOf(p, discS) : null,
    }));
    return json({
      packages,
      instapay: settings.instapay,
      instapayLink: settings.instapayLink || '',
      instapayHandle: settings.instapayHandle || '',
      whatsapp: settings.whatsapp,
      vodafone: settings.vodafone || '',
      channels: CHANNELS,
      channel: user.channel || 'facebook',
      discount: {
        active,
        endsAt: (settings.discount && settings.discount.endsAt) || '',
        percent: 50,
        usedBefore: !!Number(user.first_discount_used || 0),
        blockedReason: elig.ok ? '' : elig.reason,
      },
    });
  }

  if (path === '/api/purchase' && method === 'POST') {
    const lim = await rateLimit(env, 'purchase:' + user.id, 6, 3600, 1800);
    if (!lim.allowed) return fail('طلبات شراء كتير. استنى شوية', 429);
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const settings = await getSettings(env);
    const pkg = (settings.packages || []).find((p) => p.id === body.packageId);
    if (!pkg) return fail('الباقة مش موجودة');
    const disc = discountState(settings);
    const useDiscount = disc.active;
    const finalPrice = finalPriceOf(pkg, disc);
    const image = String(body.image || '');
    if (!image) return fail('ارفع صورة التحويل الأول');
    if (image.length > 900_000) return fail('الصورة كبيرة. جرّب صورة أصغر');
    const imgErr = badImageReason(image);
    if (imgErr) return fail(imgErr);
    const method = body.method === 'vodafone' ? 'vodafone' : body.method === 'instapay' ? 'instapay' : null;
    const payer = String(body.payer || '').replace(/[<>]/g, '').trim().slice(0, 60);
    const txnRef = String(body.txnRef || '').replace(/[<>]/g, '').trim().slice(0, 40);
    if (payer.length < 5) return fail('اكتب الرقم أو الحساب اللي حوّلت منه');
    if (txnRef.length < 3) return fail('اكتب رقم العملية اللي في رسالة التحويل');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO receipts (id, user_id, username, package_id, package_label, count, price, image, status, created_at, method, payer, txn_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    )
      .bind(id, user.id, user.username, pkg.id, (pkg.label || pkg.count + ' رسالة') + (useDiscount ? ' (خصم ' + disc.percent + '٪)' : ''), pkg.count, finalPrice, image, new Date().toISOString(), method, payer, txnRef)
      .run();
    if (useDiscount) {
      await recordDiscountUses(env, user);
      await env.DB.prepare('UPDATE users SET first_discount_used = 1 WHERE id = ?').bind(user.id).run();
      const d = settings.discount || {};
      d.usedCount = Number(d.usedCount || 0) + 1;
      await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .bind('discount', JSON.stringify(d))
        .run();
    }
    await audit(env, user, 'purchase_request', pkg.label + ' — ' + finalPrice + ' ج.م' + (useDiscount ? ' (خصم أول شراء)' : ''), request);
    try {
      const owners = await env.DB.prepare('SELECT id FROM users WHERE owner = 1').all();
      const line = (user.username || '') + ' — ' + (pkg.label || '') + ' — ' + finalPrice + ' ج.م';
      for (const o of owners.results || []) {
        await sendPush(env, o.id, 'طلب دفع جديد', line);
      }
    } catch (e) { /* ignore */ }
    return json({ receiptId: id, price: finalPrice, discount: useDiscount });
  }

  if (path === '/api/purchases' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, package_label, count, price, status, created_at, decided_at, note FROM receipts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
    ).bind(user.id).all();
    return json({ receipts: rows.results || [] });
  }

  /* ----- admin ----- */

  if (path.startsWith('/api/admin/')) {
    const isStaff = user.role === 'admin' || !!user.owner;
    if (!isStaff) return fail('الصفحة دي للأدمن بس', 403);
  }

  if ((path === '/api/admin/receipts' || path.startsWith('/api/admin/receipts/')) && !user.owner) {
    return fail('تأكيدات الدفع للمالك بس', 403);
  }

  if (path === '/api/admin/users' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, username, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, page_ref, blocked_reason, status, balance_expiry, unlimited, unlimited_expiry, owner, wa_daily_limit, wa_campaigns_done FROM users ORDER BY created_at ASC',
    ).all();
    const users = (rows.results || []).map(publicUser);
    const purchases = await env.DB.prepare(
      `SELECT user_id, MAX(created_at) AS last_at, COUNT(*) AS n FROM receipts WHERE status = 'approved' GROUP BY user_id`,
    ).all();
    const map = new Map((purchases.results || []).map((r) => [r.user_id, r]));
    for (const u of users) {
      const p = map.get(u.id);
      u.lastPurchase = p ? p.last_at : null;
      u.purchases = p ? p.n : 0;
    }
    return json({ users });
  }

  if (path === '/api/admin/users' && method === 'POST') {
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!validUsername(username)) return fail('اسم المستخدم لازم ٣-٣٢ حرف إنجليزي/رقم (بدون مسافات)');
    if (password.length < 6) return fail('كلمة السر لازم ٦ حروف على الأقل');
    const exists = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
    if (exists) return fail('اسم المستخدم موجود بالفعل');
    const remaining = Math.max(0, parseInt(body.remaining, 10) || 0);
    const expiry = validDate(body.expiry) ? body.expiry : null;
    const role = body.role === 'admin' ? 'admin' : 'user';
    const id = crypto.randomUUID();
    const salt = randomHex(16);
    const hash = await pbkdf2(password, salt);
    await env.DB.prepare(
      `INSERT INTO users (id, username, pass_hash, salt, role, page_name, remaining, license_expiry, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    )
      .bind(id, username, hash, salt, role, String(body.pageName || '').slice(0, 80), remaining, expiry, new Date().toISOString())
      .run();
    await env.DB.prepare('UPDATE users SET full_name = ?, phone = ?, channel = ? WHERE id = ?')
      .bind(String(body.fullName || '').slice(0, 80), String(body.phone || '').replace(/[^0-9]/g, '') || null, CHANNELS.some((c) => c.id === body.channel) ? body.channel : 'facebook', id)
      .run();
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
    return json({ user: publicUser(row) });
  }

  if (path === '/api/admin/users' && method === 'PATCH') {
    const body = await readBody(request);
    if (!body || !body.id) return fail('مستخدم غير محدد');
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(body.id).first();
    if (!target) return fail('المستخدم مش موجود', 404);
    if (target.id === user.id && body.active === false) return fail('مش هينفع توقف حسابك انت');
    const sets = [];
    const values = [];
    if (body.pageName !== undefined) {
      sets.push('page_name = ?');
      values.push(String(body.pageName).slice(0, 80));
    }
    if (body.remaining !== undefined) {
      sets.push('remaining = ?');
      values.push(Math.max(0, parseInt(body.remaining, 10) || 0));
    }
    if (body.addRemaining !== undefined) {
      sets.push('remaining = remaining + ?');
      values.push(Math.max(0, parseInt(body.addRemaining, 10) || 0));
    }
    if (body.expiry !== undefined) {
      sets.push('license_expiry = ?');
      values.push(validDate(body.expiry) ? body.expiry : null);
    }
    if (body.active !== undefined) {
      sets.push('active = ?');
      values.push(body.active ? 1 : 0);
      if (body.active === false) sets.push('session_version = session_version + 1');
    }
    if (body.waDailyLimit !== undefined) {
      sets.push('wa_daily_limit = ?');
      values.push(Math.max(10, Math.min(100000, parseInt(body.waDailyLimit, 10) || WA_START_LIMIT)));
    }
    if (body.tier !== undefined) {
      const t = String(body.tier);
      sets.push('tier = ?');
      values.push(t === 'vip' || t === 'vip_plus' ? t : 'normal');
    }
    if (body.role !== undefined) {
      sets.push('role = ?');
      values.push(body.role === 'admin' ? 'admin' : 'user');
    }
    if (body.channel !== undefined && CHANNELS.some((c) => c.id === body.channel)) {
      sets.push('channel = ?');
      values.push(body.channel);
    }
    if (body.fullName !== undefined) {
      sets.push('full_name = ?');
      values.push(String(body.fullName).slice(0, 80));
    }
    if (body.phone !== undefined) {
      sets.push('phone = ?');
      values.push(String(body.phone).replace(/[^0-9]/g, '') || null);
    }
    if (body.dailyLimit !== undefined) {
      sets.push('daily_limit = ?');
      values.push(Math.max(1, parseInt(body.dailyLimit, 10) || 300));
    }
    if (body.hourlyLimit !== undefined) {
      sets.push('hourly_limit = ?');
      values.push(Math.max(1, parseInt(body.hourlyLimit, 10) || 40));
    }
    if (body.warmupStart !== undefined) {
      sets.push('warmup_start = ?');
      values.push(body.warmupStart || null);
    }
    if (body.optinOnly !== undefined) {
      sets.push('optin_only = ?');
      values.push(body.optinOnly ? 1 : 0);
    }
    if (body.status !== undefined) {
      sets.push('status = ?');
      values.push(String(body.status));
    }
    if (body.blockedReason !== undefined) {
      sets.push('blocked_reason = ?');
      values.push(body.blockedReason || null);
    }
    if (body.password) {
      if (String(body.password).length < 6) return fail('كلمة السر لازم ٦ حروف على الأقل');
      const salt = randomHex(16);
      const hash = await pbkdf2(String(body.password), salt);
      sets.push('pass_hash = ?', 'salt = ?', 'session_version = session_version + 1');
      values.push(hash, salt);
    }
    if (!sets.length) return fail('مفيش أي تعديل');
    values.push(target.id);
    await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...values).run();
    await audit(env, user, 'admin_user_update', 'تعديل: ' + target.username, request);
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(target.id).first();
    return json({ user: publicUser(row) });
  }

  if (path === '/api/admin/users' && method === 'DELETE') {
    const body = await readBody(request);
    if (!body || !body.id) return fail('مستخدم غير محدد');
    if (body.id === user.id) return fail('مش هينفع تحذف حسابك انت');
    const reason = String(body.reason || '').trim();
    if (reason.length < 3) return fail('لازم تكتب سبب الحذف');
    const delTarget = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(body.id).first();
    if (!delTarget) return fail('المستخدم مش موجود');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM user_data WHERE user_id = ?').bind(body.id),
      env.DB.prepare('DELETE FROM receipts WHERE user_id = ?').bind(body.id),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(body.id),
    ]);
    await audit(env, user, 'admin_user_delete', 'حذف مستخدم ' + delTarget.username + ' (id=' + body.id + ') — السبب: ' + reason, request);
    return json({ ok: true });
  }

  if (path === '/api/admin/backup' && method === 'GET') {
    const tables = ['users', 'campaigns', 'campaign_log', 'receipts', 'settings', 'notes', 'senders', 'wa_bridge', 'audit', 'blocklist'];
    const dump = { takenAt: new Date().toISOString(), version: APP_VERSION, tables: {} };
    for (const t of tables) {
      try {
        const rows = await env.DB.prepare('SELECT * FROM ' + t + ' LIMIT 5000').all();
        dump.tables[t] = rows.results || [];
      } catch (e) {
        dump.tables[t] = [];
      }
    }
    await audit(env, user, 'backup', 'تنزيل نسخة احتياطية', request);
    return new Response(JSON.stringify(dump), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="amirpp-backup-' + new Date().toISOString().slice(0, 10) + '.json"',
        'cache-control': 'no-store',
      },
    });
  }

  if (path === '/api/admin/announce' && method === 'POST') {
    const body = await readBody(request);
    const text = String((body && body.text) || '').slice(0, 300).trim();
    const expiresAt = body && body.expiresAt ? String(body.expiresAt).slice(0, 30) : null;
    let link = String((body && body.link) || '').trim().slice(0, 500);
    if (link && !/^https?:\/\//i.test(link) && link.charAt(0) !== '/') link = 'https://' + link;
    if (link && !/^(https?:\/\/|\/)/i.test(link)) link = '';
    const color = String((body && body.color) || '#1d4ed8').slice(0, 20);
    const iconColor = String((body && body.iconColor) || '#fbbf24').slice(0, 20);
    const icon = String((body && body.icon) || '📣').slice(0, 8);
    const active = body && body.active === false ? false : true;
    const payload = JSON.stringify({ id: crypto.randomUUID(), text, link, expiresAt, color, iconColor, icon, active, updatedAt: new Date().toISOString() });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'announce'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'announce'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('announce', ?)").bind(payload).run();
    await audit(env, user, 'announce', text ? 'إعلان جديد للمستخدمين' : 'مسح الإعلان', request);
    return json({ ok: true, announce: JSON.parse(payload) });
  }

  if (path === '/api/admin/payers' && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT r.user_id, r.username, MAX(r.created_at) AS last_at, SUM(r.price) AS total, COUNT(*) AS payments,
              GROUP_CONCAT(DISTINCT r.package_label) AS packages
       FROM receipts r WHERE r.status = 'approved' GROUP BY r.user_id ORDER BY last_at DESC LIMIT 500`,
    ).all();
    const list = rows.results || [];
    for (const it of list) {
      const u = await env.DB.prepare('SELECT phone, full_name, page_name FROM users WHERE id = ?').bind(it.user_id).first();
      it.phone = (u && u.phone) || '';
      it.fullName = (u && u.full_name) || '';
      it.pageName = (u && u.page_name) || '';
    }
    return json({ payers: list });
  }

  if (path === '/api/admin/overview' && method === 'GET') {
    const u = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    const sent = await env.DB.prepare("SELECT COUNT(*) AS n FROM campaign_log WHERE status IN ('sent','seen','reply')").first();
    const rev = await env.DB.prepare("SELECT COALESCE(SUM(price),0) AS s FROM receipts WHERE status = 'approved'").first();
    const act = await env.DB.prepare("SELECT COUNT(*) AS n FROM campaigns WHERE status = 'running'").first();
    const pen = await env.DB.prepare("SELECT COUNT(*) AS n FROM receipts WHERE status = 'pending'").first();
    return json({
      users: u ? Number(u.n) : 0,
      messages: sent ? Number(sent.n) : 0,
      revenue: rev ? Number(rev.s) : 0,
      activeCampaigns: act ? Number(act.n) : 0,
      pending: pen ? Number(pen.n) : 0,
    });
  }

  if (path === '/api/admin/wa-safe' && method === 'GET') {
    return json({ safe: await getWaSafe(env), defaults: WA_SAFE_DEFAULT, startLimit: WA_START_LIMIT, growth: WA_GROWTH });
  }

  if (path === '/api/admin/wa-safe' && method === 'POST') {
    const body = await readBody(request);
    const dailyLimit = Math.max(5, Math.min(1000, parseInt(body && body.dailyLimit, 10) || WA_SAFE_DEFAULT.dailyLimit));
    const intervalSec = Math.max(10, Math.min(3600, parseInt(body && body.intervalSec, 10) || WA_SAFE_DEFAULT.intervalSec));
    const payload = JSON.stringify({ dailyLimit, intervalSec });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'wa_safe'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'wa_safe'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('wa_safe', ?)").bind(payload).run();
    await audit(env, user, 'wa_safe', 'حدود واتساب الآمنة: ' + dailyLimit + '/يوم · ' + intervalSec + 'ث', request);
    return json({ ok: true, safe: { dailyLimit, intervalSec } });
  }

  if (path === '/api/admin/app-release' && method === 'GET') {
    return json({ release: await getRelease(env), current: APP_VERSION });
  }

  if (path === '/api/admin/app-release' && method === 'POST') {
    const body = await readBody(request);
    const version = String((body && body.version) || '').trim();
    if (!/^\d+\.\d+\.\d+$/.test(version)) return fail('رقم الإصدار لازم يكون زي 1.0.3');
    const payload = JSON.stringify({ version, force: body.force ? 1 : 0, notes: String((body && body.notes) || '').slice(0, 500) });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'app_release'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'app_release'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('app_release', ?)").bind(payload).run();
    await audit(env, user, 'app_release', 'إصدار البرنامج: ' + version + (body.force ? ' (إجباري)' : ''), request);
    return json({ ok: true, release: JSON.parse(payload) });
  }

  if (path === '/api/admin/receipts' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, user_id, username, package_label, count, price, status, created_at, decided_at, note, method, payer, txn_ref FROM receipts ORDER BY created_at DESC LIMIT 120',
    ).all();
    return json({ receipts: rows.results || [] });
  }

  const rm = path.match(/^\/api\/admin\/receipts\/([^/]+)(\/image)?$/);
  if (rm && method === 'GET' && rm[2] === '/image') {
    const row = await env.DB.prepare('SELECT image FROM receipts WHERE id = ?').bind(rm[1]).first();
    if (!row || !row.image) return fail('مفيش صورة', 404);
    const [meta, b64] = row.image.split(',');
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    const bin = atob(b64 || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, { headers: { 'content-type': mime, 'cache-control': 'private, max-age=60' } });
  }

  if (path === '/api/admin/receipts' && method === 'POST') {
    const body = await readBody(request);
    if (!body || !body.id) return fail('طلب غير محدد');
    const row = await env.DB.prepare('SELECT * FROM receipts WHERE id = ?').bind(body.id).first();
    if (!row) return fail('الطلب مش موجود', 404);
    if (row.status !== 'pending') return fail('الطلب اتحسم قبل كده');
    const action = body.action === 'approve' ? 'approved' : 'rejected';
    await env.DB.prepare('UPDATE receipts SET status = ?, decided_at = ?, note = ? WHERE id = ?')
      .bind(action, new Date().toISOString(), String(body.note || '').slice(0, 200), row.id)
      .run();
    if (action === 'approved') {
      const settings2 = await getSettings(env);
      const pkgRow = (settings2.packages || []).find((p) => p.id === row.package_id) || {};
      const period = (pkgRow.period === 'year' || row.count === 0) ? 'year' : 'month';
      const days = Number(pkgRow.days) || (period === 'year' ? 365 : 30);
      const planEnd = new Date(Date.now() + days * 86400000).toISOString();
      // ملاحظة: مبنضبطش remaining هنا — الباقة بتتضاف مرة واحدة تحت (وإلا كانت بتتحسب مرتين)
      await env.DB.prepare('UPDATE users SET plan_id = ?, plan_period = ?, plan_started_at = ?, plan_expires_at = ? WHERE id = ?')
        .bind(String(row.package_id || ''), period, new Date().toISOString(), planEnd, row.user_id).run();
      const balDays = Number(pkgRow.days) || BALANCE_DAYS;
      const expiry = new Date(Date.now() + balDays * 86400000).toISOString();
      if (row.count === 0) {
        await env.DB.prepare('UPDATE users SET unlimited = 1, unlimited_expiry = ?, balance_expiry = ? WHERE id = ?')
          .bind(expiry, expiry, row.user_id)
          .run();
      } else {
        await env.DB.prepare(
          `UPDATE users SET remaining = remaining + ?,
             balance_expiry = CASE WHEN balance_expiry IS NULL OR balance_expiry < ? THEN ? ELSE balance_expiry END
           WHERE id = ?`,
        ).bind(row.count, expiry, expiry, row.user_id).run();
      }
      const wantTier = Number(row.count) === 0 ? 'vip_plus' : (Number(row.count) >= 10000 ? 'vip' : null);
      if (wantTier) {
        await env.DB.prepare("UPDATE users SET tier = CASE WHEN tier = 'vip_plus' THEN 'vip_plus' ELSE ? END WHERE id = ?")
          .bind(wantTier, row.user_id)
          .run();
      }
    }
    if (action === 'approved') {
      const invitee = await env.DB.prepare('SELECT id, referred_by, ref_paid FROM users WHERE id = ?').bind(row.user_id).first();
      if (invitee && invitee.referred_by && !Number(invitee.ref_paid || 0)) {
        const REWARD = REF_INVITER_PAID;
        const nowIso = new Date().toISOString();
        const expiry = new Date(Date.now() + BALANCE_DAYS * 86400000).toISOString();
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET remaining = remaining + ?, balance_expiry = CASE WHEN balance_expiry IS NULL OR balance_expiry < ? THEN ? ELSE balance_expiry END WHERE id = ?')
            .bind(REWARD, expiry, expiry, invitee.referred_by),
          env.DB.prepare('UPDATE users SET ref_paid = 1 WHERE id = ?').bind(invitee.id),
          env.DB.prepare("UPDATE referrals SET status = 'purchased', reward = reward + ?, rewarded_at = ? WHERE invitee_id = ?").bind(REWARD, nowIso, invitee.id),
          env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)')
            .bind(invitee.referred_by, 'referral_reward', 'مكافأة دعوة: +' + REWARD + ' رسالة (صديقك اشترى)', nowIso),
        ]);
        await audit(env, user, 'referral_reward', 'مكافأة دعوة +' + REWARD + ' لصاحب الدعوة بعد شراء ' + row.username, request);
      }
    }
    await audit(env, user, 'receipt_' + action, row.username + ' — ' + row.count + ' رسالة', request);
    return json({ ok: true, status: action });
  }

  if (path === '/api/admin/abuse' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM abuse_flags ORDER BY created_at DESC LIMIT 200').all();
    return json({ flags: rows.results || [] });
  }

  if (path === '/api/admin/abuse/block' && method === 'POST') {
    const body = await readBody(request);
    const uid = String((body && body.userId) || '');
    if (!uid) return fail('مستخدم غير محدد');
    await env.DB.prepare("UPDATE users SET active = 0, status = 'blocked', blocked_reason = ? WHERE id = ?").bind(String((body && body.reason) || 'استغلال متكرر'), uid).run();
    await env.DB.prepare("UPDATE abuse_flags SET status = 'blocked' WHERE user_id = ?").bind(uid).run();
    await audit(env, user, 'abuse_block', 'بلوك مستخدم ' + uid, request);
    return json({ ok: true });
  }

  if (path === '/api/admin/abuse/dismiss' && method === 'POST') {
    const body = await readBody(request);
    const id = String((body && body.id) || '');
    if (!id) return fail('بند غير محدد');
    await env.DB.prepare("UPDATE abuse_flags SET status = 'dismissed' WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }

  if (path === '/api/admin/unblock' && method === 'POST') {
    const body = await readBody(request);
    const target = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(String((body && body.username) || '')).first();
    if (!target) return fail('المستخدم مش موجود', 404);
    if (body.releasePage && target.page_ref) {
      await env.DB.prepare('DELETE FROM page_links WHERE page_ref = ? AND user_id = ?').bind(target.page_ref, target.id).run();
    }
    await env.DB.prepare("UPDATE users SET status = 'safe', blocked_reason = NULL, cooldown_until = NULL WHERE id = ?").bind(target.id).run();
    await logProtection(env, target.id, 'unblock', 'الأدمن فك الحظر');
    return json({ ok: true });
  }

  if (path === '/api/admin/reset-link' && method === 'POST') {
    const body = await readBody(request);
    const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind((body && body.id) || '').first();
    if (!target) return fail('المستخدم مش موجود', 404);
    const token = randomHex(24);
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO reset_tokens (token, user_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)')
      .bind(token, target.id, expires, new Date().toISOString())
      .run();
    await audit(env, user, 'password_reset_link', 'لينك تغيير باسورد للمستخدم ' + target.username, request);
    return json({ link: '/reset?t=' + token, expires });
  }

  if (path === '/api/admin/audit' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT username, action, detail, ip, created_at FROM audit_log ORDER BY id DESC LIMIT 200',
    ).all();
    return json({ audit: rows.results || [] });
  }

  if (path === '/api/admin/protection' && method === 'GET') {
    const logRows = await env.DB.prepare(
      `SELECT p.kind, p.detail, p.created_at, u.username FROM protection_log p
       JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`,
    ).all();
    const usersRows = await env.DB.prepare(
      'SELECT username, status, cooldown_until, daily_limit, hourly_limit, warmup_start FROM users ORDER BY created_at ASC',
    ).all();
    return json({ log: logRows.results || [], users: usersRows.results || [] });
  }

  if (path === '/api/admin/protection/reset' && method === 'POST') {
    const body = await readBody(request);
    const target = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(String((body && body.username) || '')).first();
    if (!target) return fail('المستخدم مش موجود', 404);
    await env.DB.prepare("UPDATE users SET status = 'safe', cooldown_until = NULL WHERE id = ?").bind(target.id).run();
    await logProtection(env, target.id, 'reset', 'الأدمن رفع الإيقاف/التهدئة');
    return json({ ok: true });
  }

  if (path === '/api/admin/referrals' && method === 'GET') {
    const settings = await getSettings(env);
    const rows = await env.DB.prepare(
      `SELECT r.*, i.username AS inviter_name, e.username AS invitee_name
       FROM referrals r LEFT JOIN users i ON i.id = r.inviter_id LEFT JOIN users e ON e.id = r.invitee_id
       ORDER BY r.created_at DESC LIMIT 300`,
    ).all();
    return json({ enabled: !(settings.referralsEnabled === false), referrals: rows.results || [] });
  }

  if (path === '/api/admin/referrals' && method === 'PUT') {
    const body = await readBody(request);
    const settings = await getSettings(env);
    const enabled = body && body.enabled !== undefined ? !!body.enabled : !(settings.referralsEnabled === false);
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .bind('referralsEnabled', JSON.stringify(enabled))
      .run();
    await audit(env, user, 'referrals_toggle', enabled ? 'نظام الدعوات مفتوح' : 'نظام الدعوات مقفول', request);
    return json({ enabled });
  }

  if (path === '/api/admin/discount' && method === 'GET') {
    const settings = await getSettings(env);
    const rows = await env.DB.prepare('SELECT username, full_name, phone, first_discount_used FROM users WHERE first_discount_used = 1 ORDER BY created_at DESC LIMIT 200').all();
    return json({ discount: settings.discount || {}, active: discountActive(settings), users: rows.results || [] });
  }

  if (path === '/api/admin/discount' && method === 'PUT') {
    const body = await readBody(request);
    const cur = (await getSettings(env)).discount || {};
    const next = {
      enabled: body && body.enabled !== undefined ? !!body.enabled : !!cur.enabled,
      endsAt: body && body.endsAt !== undefined ? String(body.endsAt).slice(0, 30) : cur.endsAt || '',
      maxUsers: body && body.maxUsers !== undefined ? Math.max(0, parseInt(body.maxUsers, 10) || 0) : Number(cur.maxUsers || 0),
      usedCount: Number(cur.usedCount || 0),
    };
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .bind('discount', JSON.stringify(next))
      .run();
    await audit(env, user, 'discount_update', JSON.stringify(next), request);
    return json({ discount: next, active: discountActive({ discount: next }) });
  }

  if (path === '/api/admin/settings' && method === 'GET') {
    return json(await getSettings(env));
  }

  if (path === '/api/admin/price-row' && method === 'POST') {
    const body = await readBody(request);
    const idx = parseInt(body && body.index, 10);
    if (!Number.isFinite(idx) || idx < 0) return fail('بند غير معروف');
    const settings = await getSettings(env);
    const list = Array.isArray(settings.packages) ? settings.packages.slice() : [];
    if (idx >= list.length) return fail('البند ده مش موجود');
    const count = Math.max(0, parseInt(body.count, 10) || 0);
    const price = Math.max(0, parseInt(body.price, 10) || 0);
    if (price <= 0) return fail('السعر لازم يكون أكبر من صفر');
    list[idx] = {
      id: String(list[idx].id || 'p' + (idx + 1)),
      count,
      price,
      label: String(body.label || (count ? count + ' رسالة' : 'لا نهائي')).slice(0, 40),
      unlimited: count === 0,
      days: Math.max(1, parseInt(body.days, 10) || Number(list[idx].days) || (count === 0 ? 365 : 30)),
    };
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('packages', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(JSON.stringify(list)).run();
    await audit(env, user, 'prices_updated', 'تعديل بند سعر #' + (idx + 1) + ' → ' + price, request);
    return json({ ok: true, packages: list });
  }

  if (path === '/api/admin/price-discount' && method === 'POST') {
    const body = await readBody(request);
    const percent = Math.min(90, Math.max(0, parseInt(body && body.percent, 10) || 0));
    const active = !!(body && body.active);
    const endsAt = String((body && body.endsAt) || '').slice(0, 32);
    const val = JSON.stringify({ active, percent, endsAt });
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('discount', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(val).run();
    await audit(env, user, 'discount_updated', 'خصم ' + percent + '% — ' + (active ? 'مفعّل' : 'مقفول'), request);
    return json({ ok: true, discount: { active, percent, endsAt } });
  }

  if (path === '/api/admin/settings' && method === 'PUT') {
    const body = await readBody(request);
    if (!body) return fail('بيانات غير صحيحة');
    const entries = {};
    if (typeof body.instapay === 'string') entries.instapay = body.instapay.trim();
    if (typeof body.whatsapp === 'string') entries.whatsapp = body.whatsapp.replace(/[^0-9]/g, '');
    if (typeof body.vodafone === 'string') entries.vodafone = body.vodafone.replace(/[^0-9]/g, '');
    if (Array.isArray(body.packages)) {
      entries.packages = body.packages
        .map((p, i) => ({
          id: String(p.id || 'p' + (i + 1)),
          count: Math.max(0, parseInt(p.count, 10) || 0),
          price: Math.max(0, parseInt(p.price, 10) || 0),
          label: String(p.label || (p.count ? p.count + ' رسالة' : 'لا نهائي')).slice(0, 40),
          unlimited: p.count === 0 || p.count === '0' || !!p.unlimited,
        }))
        .filter((p) => p.count > 0 || p.unlimited);
    }
    for (const [k, v] of Object.entries(entries)) {
      await env.DB.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
        .bind(k, JSON.stringify(v))
        .run();
    }
    return json(await getSettings(env));
  }

  return fail('مش موجود', 404);
}

const DEFAULT_DOWNLOAD = 'https://github.com/amir-qodra/amirpp-downloads/releases/download/v1.0.0/AmirPP-Campaigns-Setup.exe';
const DEFAULT_APK = 'https://github.com/amir-qodra/amirpp-downloads/releases/download/v1.0.0/AmirPP-Remote.apk';
const DEFAULT_PORTABLE = 'https://github.com/amir-qodra/amirpp-downloads/releases/download/v1.0.0/AmirPP-Campaigns-Portable.zip';

const APP_VERSION = '1.0.59';
const APP_RELEASED_AT = '2026-12-28T06:45:00Z';
const LATEST_VERSION = 'v1.0.59';
async function getRelease(env) {
  const def = { version: APP_VERSION, force: 0, notes: 'نسخة ' + APP_VERSION + ': نافذة واتساب بتحمّل الصفحة وتستنى التحميل قبل أي قراءة أو إرسال، heartbeat للجسر، إيقاف مؤقت واستكمال للحملة، وصفحات فيسبوك من كل المصادر مع كليك المبدل.' };
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'app_release'").first();
    if (row && row.value) {
      const j = JSON.parse(row.value);
      if (j && j.version) return { version: String(j.version), force: j.force ? 1 : 0, notes: String(j.notes || '') };
    }
  } catch (e) { /* ignore */ }
  return def;
}
const FALLBACK_VERSION = { setup: '1.0.59', apk: 'v1.0.0', portable: '1.0.59' };
const DL_FILES = {
  'Amir-Sender-Setup-1.0.59.exe': 'setup',
  'Amir-Sender-Setup-1.0.58.exe': 'setup',
  'Amir-Sender-Setup-1.0.57.exe': 'setup',
  'Amir-Sender-Setup-1.0.56.exe': 'setup',
  'Amir-Sender-Setup-1.0.55.exe': 'setup',
  'Amir-Sender-Setup-1.0.54.exe': 'setup',
  'Amir-Sender-Setup-1.0.53.exe': 'setup',
  'Amir-Sender-Setup-1.0.52.exe': 'setup',
  'Amir-Sender-Setup-1.0.51.exe': 'setup',
  'Amir-Sender-Setup-1.0.50.exe': 'setup',
  'Amir-Sender-Setup-1.0.49.exe': 'setup',
  'Amir-Sender-Setup-1.0.48.exe': 'setup',
  'Amir-Sender-Setup-1.0.47.exe': 'setup',
  'Amir-Sender-Setup-1.0.46.exe': 'setup',
  'Amir-Sender-Setup-1.0.45.exe': 'setup',
  'Amir-Sender-Setup-1.0.44.exe': 'setup',
  'Amir-Sender-Setup-1.0.43.exe': 'setup',
  'Amir-Sender-Setup-1.0.42.exe': 'setup',
  'Amir-Sender-Setup-1.0.41.exe': 'setup',
  'Amir-Sender-Setup-1.0.40.exe': 'setup',
  'Amir-Sender-Setup-1.0.39.exe': 'setup',
  'Amir-Sender-Setup-1.0.37.exe': 'setup',
  'Amir-Sender-Setup-1.0.36.exe': 'setup',
  'Amir-Sender-Setup-1.0.35.exe': 'setup',
  'Amir-Sender-Setup-1.0.34.exe': 'setup',
  'Amir-Sender-Setup-1.0.33.exe': 'setup',
  'Amir-Sender-Setup-1.0.31.exe': 'setup',
  'Amir-Sender-Setup-1.0.30.exe': 'setup',
  'Amir-Sender-Setup-1.0.27.exe': 'setup',
  'Amir-Sender-Setup-1.0.26.exe': 'setup',
  'Amir-Sender-Setup-1.0.25.exe': 'setup',
  'Amir-Sender-Setup-1.0.24.exe': 'setup',
  'Amir-Sender-Setup-1.0.23.exe': 'setup',
  'Amir-Sender-Setup-1.0.22.exe': 'setup',
  'Amir-Sender-Setup-1.0.21.exe': 'setup',
  'Amir-Sender-Setup-1.0.19.exe': 'setup',
  'Amir-Sender-Setup-1.0.18.exe': 'setup',
  'Amir-Sender-Setup-1.0.17.exe': 'setup',
  'Amir-Sender-Setup-1.0.16.exe': 'setup',
  'Amir-Sender-Setup-1.0.15.exe': 'setup',
  'Amir-Sender-Setup-1.0.14.exe': 'setup',
  'Amir-Sender-Setup.exe': 'setup',
  'Amir-Sender-Portable.zip': 'portable',
  'AmirPP-Campaigns-Portable.zip': 'portable',
  'AmirPP-Remote.apk': 'apk',
};

function ghUrl(ver, fileName) {
  return 'https://github.com/amir-qodra/amirpp-downloads/releases/download/' + ver + '/' + fileName;
}

async function proxyFromGithub(ver, fileName, request) {
  const upstream = await fetch(ghUrl(ver, fileName), { redirect: 'follow', headers: { 'user-agent': 'amirpp-download' } });
  if (!upstream.ok || !upstream.body) return new Response('الملف مش متاح دلوقتي', { status: 502, headers: { 'cache-control': 'no-store' } });
  const headers = new Headers();
  headers.set('content-type', 'application/octet-stream');
  headers.set('content-disposition', 'attachment; filename="' + fileName + '"');
  headers.set('cache-control', 'public, max-age=3600');
  const len = upstream.headers.get('content-length');
  if (len) { headers.set('content-length', len); headers.set('x-amirpp-size', len); }
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: 200, headers });
}

// /dl/<file>  |  /dl/latest/<file>  |  /dl/v1.0.0/<file>
// الملفات متخزنة في KV بتاعنا وبتتقدّم من الدومين ده مباشرة، من غير أي تحويل.
async function handleStableDownload(env, url, request) {
  const segs = url.pathname.replace(/^\/dl\//, '').split('/').filter(Boolean);
  let ver = LATEST_VERSION;
  const fileName = segs[segs.length - 1] || '';
  if (segs.length >= 2) {
    const head = segs[0];
    if (head === 'latest') ver = LATEST_VERSION;
    else if (/^v\d+\.\d+\.\d+$/.test(head)) ver = head;
  }
  // تحديث الكود بس: app.asar (ميجا قليلة)
  if (fileName === 'app.asar') {
    let man = null;
    let blob = null;
    try { man = await env.DL.get(ver + '/asar-manifest', 'json'); } catch (e) { man = null; }
    try { blob = await env.DL.get(ver + '/asar', 'arrayBuffer'); } catch (e) { blob = null; }
    if (!blob && ver !== LATEST_VERSION) {
      try { blob = await env.DL.get(LATEST_VERSION + '/asar', 'arrayBuffer'); } catch (e) { blob = null; }
      try { man = await env.DL.get(LATEST_VERSION + '/asar-manifest', 'json'); } catch (e) { man = null; }
    }
    if (!blob) return new Response('asar مش موجود', { status: 404, headers: { 'cache-control': 'no-store' } });
    const total = blob.byteLength;
    const range = request.headers.get('range') || '';
    const m = range.match(/bytes=(\d+)-(\d*)/);
    const baseHeaders = {
      'content-type': 'application/octet-stream',
      'cache-control': 'no-store',
      'accept-ranges': 'bytes',
      'x-amirpp-sha256': (man && man.sha256) || '',
    };
    if (m) {
      const start = parseInt(m[1], 10);
      const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
      if (start >= total || start > end) return new Response('range غير صالح', { status: 416, headers: { ...baseHeaders, 'content-range': 'bytes */' + total } });
      const part = blob.slice(start, end + 1);
      return new Response(request.method === 'HEAD' ? null : part, { status: 206, headers: { ...baseHeaders, 'content-length': String(part.byteLength), 'content-range': 'bytes ' + start + '-' + end + '/' + total } });
    }
    return new Response(request.method === 'HEAD' ? null : blob, { status: 200, headers: { ...baseHeaders, 'content-length': String(total) } });
  }
  // blockmap للتحديث التفاضلي: electron-updater بيطلبه جنب الملف
  if (fileName.endsWith('.blockmap')) {
    const baseName = fileName.slice(0, -'.blockmap'.length);
    const baseSlug = DL_FILES[baseName];
    if (baseSlug) {
      let bm = null;
      try { bm = await env.DL.get(ver + '/blockmap-' + baseSlug, 'arrayBuffer'); } catch (e) { bm = null; }
      if (!bm && ver !== LATEST_VERSION) {
        try { bm = await env.DL.get(LATEST_VERSION + '/blockmap-' + baseSlug, 'arrayBuffer'); } catch (e) { bm = null; }
      }
      if (!bm) return new Response('blockmap مش موجود', { status: 404, headers: { 'cache-control': 'no-store' } });
      return new Response(bm, { status: 200, headers: { 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=3600', 'content-length': String(bm.byteLength) } });
    }
  }
  if (!DL_FILES[fileName] && fileName !== 'app.asar') return new Response('الملف مش موجود', { status: 404, headers: { 'cache-control': 'no-store' } });
  const slug = DL_FILES[fileName];

  let manifest = null;
  try {
    manifest = await env.DL.get(ver + '/' + slug + '/manifest', 'json');
  } catch (e) {
    manifest = null;
  }
  if (!manifest || !manifest.parts) {
    const r1 = await proxyFromGithub(ver, fileName, request);
    if (r1.status === 200) return r1;
    const fb = FALLBACK_VERSION[slug];
    if (fb && fb !== ver) return proxyFromGithub(fb, fileName, request);
    return r1;
  }

  const headers = new Headers();
  headers.set('content-type', 'application/octet-stream');
  headers.set('content-disposition', 'attachment; filename="' + (manifest.name || fileName) + '"');
  headers.set('content-length', String(manifest.size));
  headers.set('cache-control', 'public, max-age=86400');
  headers.set('accept-ranges', 'none');
  headers.set('x-amirpp-version', ver);
  headers.set('x-amirpp-size', String(manifest.size));
  if (manifest.sha256) headers.set('x-amirpp-sha256', manifest.sha256);
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });

  let i = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (i >= manifest.parts) {
        controller.close();
        return;
      }
      let buf = null;
      try {
        buf = await env.DL.get(ver + '/' + slug + '/' + i, 'arrayBuffer');
      } catch (e) {
        buf = null;
      }
      if (!buf) {
        controller.error(new Error('part ' + i + ' missing'));
        return;
      }
      i++;
      controller.enqueue(new Uint8Array(buf));
    },
  });
  return new Response(stream, { status: 200, headers });
}

async function handleDownload(env, url) {
  let target = DEFAULT_DOWNLOAD;
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'download_url'").first();
    if (row && row.value) target = JSON.parse(row.value);
  } catch {
    /* ignore */
  }
  if (url.pathname.endsWith('.exe')) return Response.redirect(url.origin + '/dl/latest/Amir-Sender-Setup.exe', 302);
  if (url.pathname.endsWith('.zip')) {
    return Response.redirect(url.origin + '/dl/latest/Amir-Sender-Portable.zip', 302);
    /* eslint-disable no-unreachable */
    let zip = DEFAULT_PORTABLE;
    try {
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'download_zip_url'").first();
      if (row && row.value) zip = JSON.parse(row.value);
    } catch { /* ignore */ }
    return Response.redirect(zip, 302);
  }
  if (url.pathname.endsWith('.apk')) {
    let apk = DEFAULT_APK;
    try {
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'download_apk_url'").first();
      if (row && row.value) apk = JSON.parse(row.value);
    } catch { /* ignore */ }
    return Response.redirect(apk, 302);
  }
  let szSetup = 0, szPortable = 0, szApk = 0;
  try { const m = await env.DL.get(LATEST_VERSION + '/setup/manifest', 'json'); if (m && m.size) szSetup = m.size; } catch (e) { szSetup = 0; }
  try { const m = await env.DL.get(LATEST_VERSION + '/portable/manifest', 'json'); if (m && m.size) szPortable = m.size; } catch (e) { szPortable = 0; }
  try { szApk = parseInt(await env.DL.get('apk-size'), 10) || 0; } catch (e) { szApk = 0; }
  if (!szApk) {
    try {
      const h = await fetch(DEFAULT_APK, { method: 'HEAD', redirect: 'follow' });
      const cl = h.headers.get('content-length');
      if (cl) { szApk = parseInt(cl, 10) || 0; if (szApk) await env.DL.put('apk-size', String(szApk)); }
    } catch (e) { szApk = 0; }
  }
  const mbTxt = (b) => (b && b >= 1048576 ? (b / 1048576).toFixed(1) : '');
  const withSize = (base, b, unit) => { const x = mbTxt(b); return x ? base + ' — ' + x + ' ' + unit : base; };
  const winAr = withSize('تحميل النسخة المحمولة (ZIP)', szPortable, 'ميجا');
  const winEn = withSize('Download portable (ZIP)', szPortable, 'MB');
  const setAr = withSize('أو نزّل المثبّت (.exe)', szSetup, 'ميجا');
  const setEn = withSize('Or get the installer (.exe)', szSetup, 'MB');
  const apkAr = withSize('تحميل للأندرويد (APK)', szApk, 'ميجا');
  const apkEn = withSize('Download for Android (APK)', szApk, 'MB');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>AMIR-pp-sender</title>
<style>
*{box-sizing:border-box}
body{font-family:system-ui,Tahoma,sans-serif;background:radial-gradient(1200px 600px at 50% -10%,#16233c 0%,#0b1220 55%,#080d16 100%);color:#e7ecf5;margin:0;min-height:100vh;padding-bottom:120px}
.topbar{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;position:sticky;top:0;background:rgba(8,13,22,.86);border-bottom:1px solid #1d2939;backdrop-filter:blur(10px);z-index:20}
.back{color:#e7ecf5;text-decoration:none;font-weight:700;font-size:14px;background:#12a150;padding:8px 14px;border-radius:10px}
.lang{display:flex;gap:6px}
.lang button{background:#121a2b;border:1px solid #24324a;color:#9fb0c9;font-weight:800;font-size:12.5px;padding:7px 12px;border-radius:9px;cursor:pointer}
.lang button.on{background:#1b74ff;border-color:#1b74ff;color:#fff}
.wrap{max-width:720px;margin:0 auto;padding:26px 16px 10px}
.hero{text-align:center;margin-bottom:22px}
.logo{direction:ltr;width:62px;height:62px;border-radius:16px;background:#0b1220;border:1px solid #24324a;color:#31e07a;display:grid;place-items:center;font-weight:900;margin:0 auto 12px;font-family:ui-monospace,monospace;font-size:18px;box-shadow:0 10px 30px rgba(49,224,122,.14)}
h1{font-size:24px;margin:0 0 6px}
.sub{color:#9fb0c9;font-size:14px;margin:0 0 14px}
.meta{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.pill{background:#121a2b;border:1px solid #24324a;color:#cfe0ff;font-size:12.5px;font-weight:700;padding:6px 12px;border-radius:999px}
.plat{background:linear-gradient(180deg,#121a2b,#0f1726);border:1px solid #24324a;border-radius:18px;padding:16px;margin-bottom:14px;box-shadow:0 12px 34px rgba(0,0,0,.32)}
.plat.off{opacity:.62}
.phead{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.pico{width:44px;height:44px;border-radius:12px;background:#0b1220;border:1px solid #24324a;display:grid;place-items:center;font-size:20px;flex:0 0 44px}
.pmeta{flex:1;min-width:0}
.pname{font-size:16px;font-weight:800;margin-bottom:3px}
.pdesc{font-size:12.5px;color:#9fb0c9;line-height:1.6}
.btn{display:block;text-align:center;text-decoration:none;font-weight:800;font-size:15px;padding:15px 18px;border-radius:13px;border:0;cursor:pointer;width:100%;font-family:inherit}
.btn.main{background:linear-gradient(180deg,#12a150,#0b7a3e);color:#fff;box-shadow:0 10px 26px rgba(18,161,80,.28)}
.btn.blue{background:linear-gradient(180deg,#1b74ff,#0866ff);color:#fff;box-shadow:0 10px 26px rgba(27,116,255,.26)}
.btn.ghost{background:#182338;color:#cfe0ff;border:1px solid #2c3d5a}
.btn.off{background:#1a2233;color:#66748c;cursor:not-allowed;border:1px dashed #33455f}
.alt{display:block;text-align:center;margin-top:9px;font-size:12.5px;color:#8fb4ff;text-decoration:none;font-weight:700}
.ptoggle{margin-top:10px;width:100%;background:transparent;border:1px solid #2c3d5a;color:#cfe0ff;font-weight:700;font-size:12.5px;padding:9px;border-radius:10px;cursor:pointer;font-family:inherit}
.psteps{margin-top:10px;background:#0d1524;border:1px solid #1d2939;border-radius:12px;padding:12px 14px}
.psteps.hidden{display:none}
.psteps ol{margin:0;padding-inline-start:20px;color:#cfe0ff;font-size:13px;line-height:2}
.psteps b{color:#fff}
.psteps p{margin:8px 0 0;color:#ffd166;font-size:12px;line-height:1.8}
.note{margin:18px 0 6px;background:#121a2b;border:1px solid #24324a;border-inline-start:4px solid #31e07a;border-radius:12px;padding:13px 15px;font-size:13px;color:#cfe0ff;line-height:1.9}
#dlprog{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;width:min(430px,calc(100% - 24px));background:#121a2b;border:1px solid #24324a;border-radius:14px;padding:14px 16px;box-shadow:0 14px 40px rgba(0,0,0,.55);z-index:50}
#dlprog.hidden{display:none}
#dlprog .dlp-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
#dlprog .dlp-name{flex:1;font-size:12.5px;color:#cfe0ff;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;text-align:right}
#dlprog .dlp-pct{font-size:20px;font-weight:900;color:#31e07a;font-variant-numeric:tabular-nums;min-width:62px;text-align:left}
#dlprog .dlp-bar{height:9px;border-radius:6px;background:#1b2740;overflow:hidden}
#dlprog .dlp-fill{display:block;height:100%;width:0;background:linear-gradient(90deg,#0b7a3e,#31e07a);transition:width .18s linear}
#dlprog .dlp-meta{font-size:11.5px;color:#9fb0c9;margin-top:7px;font-variant-numeric:tabular-nums}
#dlprog .dlp-note{font-size:11.5px;color:#ffd166;margin-top:6px;line-height:1.7}
#dlprog .dlp-note.hidden{display:none}
#dlprog .dlp-cancel{margin-inline-start:auto;background:#1f2a3a;border:1px solid #33455f;color:#cfe0ff;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:8px;cursor:pointer}
@media(max-width:600px){h1{font-size:20px}.wrap{padding:18px 12px 10px}.plat{padding:13px;border-radius:15px}.btn{font-size:14px;padding:14px}}
</style></head>
<body>
<div class="topbar">
  <a class="back" href="/">← <span data-ar="رجوع للبرنامج" data-en="Back to app">رجوع للبرنامج</span></a>
  <div class="lang"><button id="lang-ar" class="on" type="button">ع</button><button id="lang-en" type="button">EN</button></div>
</div>
<div class="wrap">
  <div class="hero">
    <div class="logo">A++</div>
    <h1>Amir++ Sender</h1>
    <p class="sub" data-ar="إرسال جماعي على ماسنجر وواتساب وانستجرام — من جهازك" data-en="Bulk sending for Messenger, WhatsApp and Instagram — from your own device">إرسال جماعي على ماسنجر وواتساب وانستجرام — من جهازك</p>
    <div class="meta">
      <span class="pill" data-ar="الإصدار ${APP_VERSION}" data-en="Version ${APP_VERSION}">الإصدار ${APP_VERSION}</span>
      <span class="pill" data-ar="التحميل مباشر من سيرفرنا" data-en="Direct download from our server">التحميل مباشر من سيرفرنا</span>
    </div>
  </div>

  <div class="plat" id="p-win">
    <div class="phead"><div class="pico">🖥️</div><div class="pmeta">
      <div class="pname" data-ar="ويندوز — الأسهل (ZIP)" data-en="Windows — easiest (ZIP)">ويندوز — الأسهل (ZIP)</div>
      <div class="pdesc" data-ar="مش محتاج تثبيت: فك الضغط وشغّل البرنامج على طول." data-en="No installation: unzip and run it right away.">مش محتاج تثبيت: فك الضغط وشغّل البرنامج على طول.</div>
    </div></div>
    <a class="btn main" href="/dl/latest/Amir-Sender-Portable.zip" data-ar="${winAr}" data-en="${winEn}">${winAr}</a>
    <a class="alt" href="/dl/latest/Amir-Sender-Setup.exe" data-ar="${setAr}" data-en="${setEn}">${setAr}</a>
    <button class="ptoggle js-steps" type="button" data-ar="إزاي أفتحه؟ (خطوات)" data-en="How to open it (steps)">إزاي أفتحه؟ (خطوات)</button>
    <div class="psteps hidden">
      <ol>
        <li data-ar="نزّل ملف الـ ZIP من الزرار الأخضر." data-en="Download the ZIP file with the green button.">نزّل ملف الـ ZIP من الزرار الأخضر.</li>
        <li data-ar="كليك يمين على الملف ← «Extract All / استخراج الكل»." data-en="Right-click the file → Extract All.">كليك يمين على الملف ← «Extract All / استخراج الكل».</li>
        <li data-ar="هتلاقي البرنامج جوه الفولدر على طول — دوس دبل كليك على AmirPP.exe." data-en="The app is directly inside that folder — double-click AmirPP.exe.">هتلاقي البرنامج جوه الفولدر على طول — دوس دبل كليك على AmirPP.exe.</li>
        <li data-ar="سجّل دخول باسم المستخدم وكلمة السر بتاعتك." data-en="Sign in with your username and password.">سجّل دخول باسم المستخدم وكلمة السر بتاعتك.</li>
      </ol>
      <p data-ar="لو كروم قال «isn’t commonly downloaded»: اضغط السهم جمب اسم الملف ← Keep. ولو ويندوز عرض «Windows protected your PC»: More info ← Run anyway." data-en="If Chrome says “isn’t commonly downloaded”: click the arrow next to the file → Keep. If Windows shows “Windows protected your PC”: More info → Run anyway.">لو كروم قال «isn’t commonly downloaded»: اضغط السهم جمب اسم الملف ← Keep. ولو ويندوز عرض «Windows protected your PC»: More info ← Run anyway.</p>
    </div>
  </div>

  <div class="plat" id="p-and">
    <div class="phead"><div class="pico">🤖</div><div class="pmeta">
      <div class="pname" data-ar="أندرويد (APK)" data-en="Android (APK)">أندرويد (APK)</div>
      <div class="pdesc" data-ar="متابعة الحملات والردود من الموبايل." data-en="Follow your campaigns and replies from your phone.">متابعة الحملات والردود من الموبايل.</div>
    </div></div>
    <a class="btn blue" href="/dl/AmirPP-Remote.apk" data-ar="${apkAr}" data-en="${apkEn}">${apkAr}</a>
    <button class="ptoggle js-steps" type="button" data-ar="إزاي أثبّته؟ (خطوات)" data-en="How to install it (steps)">إزاي أثبّته؟ (خطوات)</button>
    <div class="psteps hidden">
      <ol>
        <li data-ar="نزّل ملف الـ APK." data-en="Download the APK.">نزّل ملف الـ APK.</li>
        <li data-ar="لو المتصفح أو الجهاز سأل: اسمح بالتثبيت من مصدر غير معروف." data-en="If asked, allow installing from this source.">لو المتصفح أو الجهاز سأل: اسمح بالتثبيت من مصدر غير معروف.</li>
        <li data-ar="افتح الملف ← تثبيت ← سجّل دخول بنفس الحساب." data-en="Open the file → Install → sign in with the same account.">افتح الملف ← تثبيت ← سجّل دخول بنفس الحساب.</li>
      </ol>
    </div>
  </div>

  <div class="plat" id="p-ios">
    <div class="phead"><div class="pico">🍏</div><div class="pmeta">
      <div class="pname" data-ar="آيفون / آيباد" data-en="iPhone / iPad">آيفون / آيباد</div>
      <div class="pdesc" data-ar="بيتثبّت من Safari على الشاشة الرئيسية — من غير App Store." data-en="Install it from Safari to your home screen — no App Store needed.">بيتثبّت من Safari على الشاشة الرئيسية — من غير App Store.</div>
    </div></div>
    <button class="btn ghost js-steps" type="button" data-ar="طريقة التثبيت (خطوات)" data-en="How to install (steps)">طريقة التثبيت (خطوات)</button>
    <div class="psteps hidden">
      <ol>
        <li data-ar="افتح اللينك ده من متصفح Safari بالظبط — كروم مش هيعرف يثبّته." data-en="Open this link in Safari specifically — Chrome can’t install it.">افتح اللينك ده من متصفح Safari بالظبط — كروم مش هيعرف يثبّته.</li>
        <li data-ar="دوس زرار المشاركة (المربع اللي فيه سهم لفوق)." data-en="Tap the Share button (square with an arrow).">دوس زرار المشاركة (المربع اللي فيه سهم لفوق).</li>
        <li data-ar="اختار «إضافة إلى الشاشة الرئيسية» ← «إضافة»." data-en="Choose “Add to Home Screen” → “Add”.">اختار «إضافة إلى الشاشة الرئيسية» ← «إضافة».</li>
        <li data-ar="افتح البرنامج من الأيقونة الجديدة." data-en="Open the app from the new icon.">افتح البرنامج من الأيقونة الجديدة.</li>
      </ol>
      <p data-ar="الإشعارات على الآيفون بتشتغل بعد التثبيت على الشاشة الرئيسية (iOS 16.4 أو أحدث)." data-en="Notifications on iPhone work after installing to the home screen (iOS 16.4+).">الإشعارات على الآيفون بتشتغل بعد التثبيت على الشاشة الرئيسية (iOS 16.4 أو أحدث).</p>
    </div>
  </div>

  <div class="plat off" id="p-mac">
    <div class="phead"><div class="pico">💻</div><div class="pmeta">
      <div class="pname" data-ar="ماك (macOS)" data-en="Mac (macOS)">ماك (macOS)</div>
      <div class="pdesc" data-ar="النسخة دي لسه بتتبني — هتظهر هنا أول ما تجهز." data-en="This build is still in progress — it will show up here when ready.">النسخة دي لسه بتتبني — هتظهر هنا أول ما تجهز.</div>
    </div></div>
    <button class="btn off" type="button" disabled data-ar="قريبًا" data-en="Coming soon">قريبًا</button>
  </div>

  <p class="note" data-ar="أول حملة لازم تتعمل من الكمبيوتر، وبعد كده تقدر تشغّل الحملات من الموبايل بشرط الكمبيوتر مفتوح." data-en="The first campaign must be created on the computer. After that you can run campaigns from your phone as long as the computer is on.">أول حملة لازم تتعمل من الكمبيوتر، وبعد كده تقدر تشغّل الحملات من الموبايل بشرط الكمبيوتر مفتوح.</p>
</div>
<div id="dlprog" class="hidden"><div class="dlp-top"><span class="dlp-pct">0%</span><span class="dlp-name"></span><button class="dlp-cancel" type="button" data-ar="إلغاء" data-en="Cancel">إلغاء</button></div><div class="dlp-bar"><i class="dlp-fill"></i></div><div class="dlp-meta"></div><div class="dlp-note hidden"></div></div>
<script src="/pub-dl.js?v=3"></script>
</body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

export { CampaignRunner } from './runner.js';

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'geolocation=(), microphone=(), camera=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
};

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/announce') {
      let ann = null;
      try {
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'announce'").first();
        if (row && row.value) ann = JSON.parse(row.value);
      } catch (e) { ann = null; }
      const live = ann && ann.text && ann.active !== false && (!ann.expiresAt || new Date(ann.expiresAt).getTime() > Date.now());
      return new Response(JSON.stringify(live ? { id: ann.id, text: ann.text, link: ann.link || '', expiresAt: ann.expiresAt || null, color: ann.color || '#1d4ed8', iconColor: ann.iconColor || '#fbbf24', icon: ann.icon || '📣' } : { text: '' }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname === '/api/latest') {
      const rel = await getRelease(env);
      let asarMan = null;
      try { asarMan = await env.DL.get(LATEST_VERSION + '/asar-manifest', 'json'); } catch (e) { asarMan = null; }
      return new Response(JSON.stringify({
        version: rel.version,
        url: '/dl/latest/Amir-Sender-Setup.exe',
        notes: rel.notes,
        mandatory: !!rel.force,
        size: 80771244,
        sizeMB: Math.round(80771244 / 1048576),
        stopsCampaigns: false,
        asar: asarMan ? { url: '/dl/latest/app.asar', size: asarMan.size, sizeMB: Math.max(1, Math.round(asarMan.size / 1048576)), sha256: asarMan.sha256 } : null,
        releasedAt: APP_RELEASED_AT,
      }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (url.pathname === '/api/version') {
      const rel = await getRelease(env);
      let asarV = null;
      try { asarV = await env.DL.get(LATEST_VERSION + '/asar-manifest', 'json'); } catch (e) { asarV = null; }
      const body = JSON.stringify({
        version: rel.version,
        force: !!rel.force,
        url: '/dl/Amir-Sender-Setup-' + String(LATEST_VERSION).replace(/^v/, '') + '.exe',
        archive: '/dl/' + (String(rel.version || '').startsWith('v') ? rel.version : 'v' + rel.version) + '/Amir-Sender-Portable.zip',
        notes: rel.notes,
        asar: asarV ? { url: '/dl/latest/app.asar', size: asarV.size, sha256: asarV.sha256 } : null,
        releasedAt: APP_RELEASED_AT,
      });
      return new Response(body, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname === '/updates/latest.yml') {
      const ver = String(LATEST_VERSION).replace(/^v/, '');
      const fname = 'Amir-Sender-Setup-' + ver + '.exe';
      const yml = [
        'version: ' + ver,
        'files:',
        '  - url: ' + fname,
        '    sha512: 2q/Erk8fX2jXQ+WpW9GawT76JFX93pL1Up3nBXwYMrYUtnhmIGz0nCEU9721d7p3mcC7oPHFYFmg7Sdj+0z0Lg==',
        '    size: 80771244',
        '    blockMapSize: 85960',
        'path: ' + fname,
        'sha512: 2q/Erk8fX2jXQ+WpW9GawT76JFX93pL1Up3nBXwYMrYUtnhmIGz0nCEU9721d7p3mcC7oPHFYFmg7Sdj+0z0Lg==',
        "releaseDate: '2026-12-28T09:38:00.000Z'",
        '',
      ].join('\n');
      return new Response(yml, { headers: { 'content-type': 'text/yaml; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (url.pathname.startsWith('/updates/')) {
      const f = url.pathname.slice('/updates/'.length);
      return Response.redirect(new URL('/dl/' + f, url).toString(), 302);
    }
    if (url.pathname.startsWith('/dl/')) {
      return handleStableDownload(env, url, request);
    }
    if (url.pathname === '/download' || url.pathname.startsWith('/download/')) {
      return handleDownload(env, url);
    }
    if (url.pathname === '/terms') {
      const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>اتفاقية الاستخدام — Amir++ Sender</title>
<style>body{font-family:system-ui,Tahoma,sans-serif;background:#0b0f17;color:#e8ecf3;margin:0;padding:28px;line-height:1.9}
.wrap{max-width:760px;margin:0 auto}h1{font-size:22px}pre{white-space:pre-wrap;font-family:inherit;font-size:15px;color:#cfd6e4}
a{color:#5b9cff}</style></head><body><div class="wrap"><p style="margin:0 0 12px"><a href="/" style="background:#12a150;color:#fff;text-decoration:none;font-weight:800;font-size:13px;padding:8px 14px;border-radius:9px;display:inline-block">← رجوع للبرنامج</a></p><h1>اتفاقية الاستخدام وإخلاء المسؤولية</h1>
<pre>${TERMS_TEXT.replace(/</g, '&lt;')}</pre><p><a href="/">رجوع للبرنامج</a></p></div></body></html>`;
      return withSecurityHeaders(new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }));
    }
    if (url.pathname === '/plans' || url.pathname === '/buy' || url.pathname === '/checkout') {
      const target = new URL(url.pathname, url);
      let res = await env.ASSETS.fetch(new Request(target, request));
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('location'), url), request));
      }
      const headers = new Headers(res.headers);
      headers.set('cache-control', 'no-store, max-age=0');
      headers.set('cdn-cache-control', 'no-store');
      return withSecurityHeaders(new Response(await res.arrayBuffer(), { status: res.status === 200 ? 200 : res.status, headers }));
    }
    if (url.pathname === '/reset') {
      return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL('/', url), request)));
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        return withSecurityHeaders(await handleApi(request, env, url));
      } catch (err) {
        return withSecurityHeaders(fail('حصل خطأ في السيرفر', 500));
      }
    }
    const assetRes = await env.ASSETS.fetch(request);
    const ctype = assetRes.headers.get('content-type') || '';
    // ملفات التطبيق الحساسة: ممنوع الكاش عشان أي متصفح يجيب النسخة الجديدة
    const noStorePath = ['/app.js', '/sw.js', '/pub-plans.js', '/pub-buy.js', '/pub-checkout.js', '/pub-dl.js', '/styles.css', '/manifest.json'].includes(url.pathname);
    if (noStorePath) {
      const body = await assetRes.arrayBuffer();
      const headers = new Headers(assetRes.headers);
      headers.set('cache-control', 'no-store, max-age=0, must-revalidate');
      headers.set('cdn-cache-control', 'no-store');
      headers.set('pragma', 'no-cache');
      return withSecurityHeaders(new Response(body, { status: assetRes.status, headers }));
    }
    if (ctype.includes('text/html')) {
      const body = await assetRes.arrayBuffer();
      const headers = new Headers(assetRes.headers);
      headers.set('cache-control', 'no-store, max-age=0');
      headers.set('cdn-cache-control', 'no-store');
      return withSecurityHeaders(new Response(body, { status: assetRes.status, headers }));
    }
    return withSecurityHeaders(assetRes);
  },
};
