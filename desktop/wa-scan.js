// منطق سحب محادثات واتساب ويب — ملف نقي (من غير electron) عشان يتجرب لوحده.
// الفكرة: قايمة محادثات واتساب "افتراضية" (بترندر اللي في الشاشة بس)، فبنلف
// وبنطلع لفوق شوية كل لفة ونجمع اللي بيظهر في Map بالمفتاح data-id.

const ROUND_SNIPPET = `(() => {
  const pane = document.querySelector('#pane-side') || document.querySelector('[data-testid="chat-list"]');
  if (!pane) return { ok: false, reason: 'no-pane' };
  let scroller = pane;
  if (scroller.scrollHeight <= scroller.clientHeight + 4) {
    const inner = [...pane.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 40);
    if (inner) scroller = inner;
  }
  const timeRe = /^(\\d{1,2}:\\d{2}|أمس|اليوم|الأحد|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{1,2}\\s+\\S+)/;
  const rows = [...pane.querySelectorAll('[role="listitem"]')].map((rowEl) => {
    const holder = rowEl.closest('[data-id]') || rowEl.querySelector('[data-id]');
    const id = holder ? String(holder.getAttribute('data-id') || '') : '';
    const titleEl = rowEl.querySelector('span[title]');
    const lines = String(rowEl.innerText || '').split('\\n').map((s) => s.trim()).filter(Boolean);
    let time = '';
    for (const l of lines) { if (timeRe.test(l)) { time = l; break; } }
    const unread = rowEl.querySelector('[data-icon="unread-count"], span[aria-label*="غير مقروء"]') ? 1 : 0;
    const rest = lines.filter((l) => l !== time && l !== (titleEl ? titleEl.getAttribute('title') : ''));
    return {
      id,
      name: (titleEl && titleEl.getAttribute('title')) || lines[0] || '',
      snippet: rest[0] || '',
      time,
      unread,
    };
  }).filter((r) => r.id);
  const before = scroller.scrollTop;
  const step = Math.max(scroller.clientHeight, 400) * 2;
  scroller.scrollTop = Math.max(0, before - step);
  const now = scroller.scrollTop;
  const atTop = now <= 2;
  return { ok: true, rows, atTop, stuck: before === now, scrollTop: now, scrollHeight: scroller.scrollHeight };
})()`;

// لفة "معلومات جهة الاتصال" — بتتنفذ على محادثة واحدة مفتوحة
const OPEN_CHAT_SNIPPET = (id) => `(() => {
  const pane = document.querySelector('#pane-side');
  if (!pane) return { ok: false, reason: 'no-pane' };
  const row = pane.querySelector('[data-id=' + JSON.stringify(${JSON.stringify(id)}) + ']') ||
              [...pane.querySelectorAll('[data-id]')].find((e) => e.getAttribute('data-id') === ${JSON.stringify(id)});
  if (!row) return { ok: false, reason: 'row-gone' };
  const clickable = row.querySelector('[role="listitem"]') || row;
  clickable.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  clickable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  clickable.click();
  return { ok: true };
})()`;

const READ_CHAT_SNIPPET = `(() => {
  const header = document.querySelector('#main header') || document.querySelector('header');
  const titleEl = header ? header.querySelector('span[title]') : null;
  const bubbles = document.querySelectorAll('#main div.message-in, #main div.message-out, #main [data-id^="true_"], #main [data-id^="false_"]');
  const sub = header ? (header.querySelector('span[title]') || {}).textContent : '';
  return {
    ok: !!header,
    title: titleEl ? titleEl.getAttribute('title') : (sub || '').trim(),
    msgCount: bubbles.length,
  };
})()`;

// فتح لوحة بيانات جهة الاتصال وقراءة الرقم منها (للأرقام المخفية @lid)
const CONTACT_PANEL_SNIPPET = `(() => {
  const header = document.querySelector('#main header') || document.querySelector('header');
  if (!header) return { ok: false, reason: 'no-header' };
  const btn = header.querySelector('[data-icon="info"], [title="بيانات جهة الاتصال"], [aria-label="بيانات جهة الاتصال"], [title="Contact info"]');
  if (!btn) return { ok: false, reason: 'no-info-btn' };
  (btn.closest('div[role="button"]') || btn).click();
  return { ok: true };
})()`;

const READ_PANEL_PHONE_SNIPPET = `(() => {
  const panel = document.querySelector('#app .two, div[role="dialog"], #main ~ div');
  const scope = panel || document.body;
  const txt = String(scope.innerText || '');
  const m = txt.match(/\\+?\\d[\\d\\s\\-()]{7,17}\\d/);
  const phone = m ? m[0].replace(/[^0-9]/g, '') : '';
  return { ok: !!phone, phone };
})()`;

const CLOSE_PANEL_SNIPPET = `(() => {
  const btn = document.querySelector('[data-icon="x"], [data-icon="back"], [aria-label="إغلاق"], [title="إغلاق"]');
  if (btn) { (btn.closest('div[role="button"]') || btn).click(); return true; }
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
})()`;

function classify(id) {
  const raw = String(id || '');
  const at = raw.indexOf('@');
  const user = at > 0 ? raw.slice(0, at) : raw;
  const kind = at > 0 ? raw.slice(at + 1) : '';
  const digits = user.replace(/[^0-9]/g, '');
  if (kind === 'g.us') return { kind: 'group', phone: '', user };
  if (kind === 'broadcast' || kind === 'newsletter') return { kind: 'broadcast', phone: '', user };
  if (kind === 'c.us' || kind === 's.whatsapp.net') return { kind: 'phone', phone: digits, user };
  if (kind === 'lid') return { kind: 'hidden', phone: '', user };
  return { kind: kind || 'unknown', phone: digits.length >= 8 ? digits : '', user };
}

function normalizeRow(row) {
  const c = classify(row && row.id);
  const name = String((row && row.name) || '').trim();
  const phone = c.phone;
  const handle = phone || ('wa:' + c.user);
  return {
    convId: String(row.id || ''),
    kind: c.kind,
    name,
    phone,
    handle,
    snippet: String((row && row.snippet) || '').slice(0, 300),
    time: String((row && row.time) || ''),
    unread: Number((row && row.unread) || 0),
    // الرقم مخفي لو المحادثة @lid ومفيش رقم — بيتحل بعدين من بيانات جهة الاتصال
    hiddenNumber: c.kind === 'hidden' || (!phone && c.kind === 'phone'),
  };
}

function mergeRound(map, round) {
  let added = 0;
  const rows = (round && round.rows) || [];
  for (const r of rows) {
    if (!r || !r.id) continue;
    const n = normalizeRow(r);
    const prev = map.get(n.convId);
    if (!prev) {
      map.set(n.convId, n);
      added++;
    } else {
      // نحدّث الاسم/آخر رسالة لو الجولة دي جابت بيانات أحسن
      if (!prev.name && n.name) prev.name = n.name;
      if (!prev.snippet && n.snippet) prev.snippet = n.snippet;
      if (!prev.time && n.time) prev.time = n.time;
      if (n.phone && !prev.phone) { prev.phone = n.phone; prev.handle = n.phone; prev.hiddenNumber = false; }
    }
  }
  return added;
}

// شرط التوقف: وصلنا لأول القايمة ومفيش محادثات جديدة كذا لفة ورا بعض
function shouldStop(state) {
  const s = state || {};
  if (s.rounds >= (s.maxRounds || 400)) return 'max-rounds';
  if (s.atTop && s.idleRounds >= 3) return 'done';
  if (s.stuckRounds >= 8) return 'stuck';
  return '';
}

function summarize(map, extra) {
  const all = [...map.values()];
  const groups = all.filter((x) => x.kind === 'group').length;
  const broadcasts = all.filter((x) => x.kind === 'broadcast').length;
  const people = all.filter((x) => x.kind !== 'group' && x.kind !== 'broadcast');
  const withPhone = people.filter((x) => x.phone);
  return Object.assign({
    conversations: all.length,
    people: people.length,
    withPhone: withPhone.length,
    hidden: people.filter((x) => !x.phone).length,
    groups,
    broadcasts,
    phoneRatio: people.length ? Math.round((withPhone.length / people.length) * 100) : 0,
  }, extra || {});
}

function toNotes(map, opts) {
  const o = opts || {};
  const deep = o.deep || {};
  const out = [];
  for (const n of map.values()) {
    if (n.kind === 'group' || n.kind === 'broadcast') continue;
    const d = deep[n.convId] || {};
    const phone = n.phone || d.phone || '';
    if (!phone && !o.includeHidden) continue;
    out.push({
      name: n.name || phone || '',
      handle: phone || n.handle,
      phone,
      channel: 'whatsapp',
      lastMessage: n.snippet || '',
      lastAt: n.time || new Date().toISOString(),
      msgCount: Number(d.msgCount || 0),
      convId: n.convId,
      source: o.source || 'whatsapp_web_full',
    });
  }
  return out;
}

function toCsv(notes) {
  const head = ['الاسم', 'الرقم', 'آخر رسالة', 'تاريخ آخر رسالة', 'عدد الرسايل', 'الحالة'];
  const lines = [head.join(',')];
  for (const n of notes || []) {
    const cells = [
      n.name || '',
      n.phone || n.handle || '',
      n.lastMessage || '',
      n.lastAt || '',
      n.msgCount ? String(n.msgCount) : '',
      n.status === 'replied' ? 'تم الرد' : 'مستني',
    ];
    lines.push(cells.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(','));
  }
  return '\ufeff' + lines.join('\r\n');
}


// هل الاسم محفوظ عند المستخدم؟ (اسم فيه حروف = محفوظ، أرقام بس = غير محفوظ)
function isSavedName(name, phone) {
  const n = String(name || '').trim();
  if (!n) return false;
  const nDigits = n.replace(/[^0-9]/g, '');
  if (!nDigits) return true;
  const pDigits = String(phone || '').replace(/[^0-9]/g, '');
  if (pDigits && nDigits === pDigits) return false;
  // اسم فيه حروف + أرقام (زي "أحمد 0100…") يعتبر محفوظ
  return /[A-Za-z\u0600-\u06FF]/.test(n);
}

// فتح لوحة معلومات المجموعة
const GROUP_INFO_SNIPPET = `(() => {
  const header = document.querySelector('#main header') || document.querySelector('header');
  if (!header) return { ok: false, reason: 'no-header' };
  const titleEl = header.querySelector('span[title]');
  const title = titleEl ? titleEl.getAttribute('title') : '';
  const btn = header.querySelector('[data-icon="info"], [title="معلومات المجموعة"], [title="Group info"], [aria-label="معلومات المجموعة"], [aria-label="Group info"]');
  if (btn) { (btn.closest('div[role="button"]') || btn).click(); return { ok: true, title }; }
  if (titleEl) { (titleEl.closest('div[role="button"]') || titleEl).click(); return { ok: true, title, viaTitle: true }; }
  return { ok: false, reason: 'no-info-btn', title };
})()`;

// قراءة أعضاء المجموعة من لوحة المعلومات (بتمرير لتحميل الباقي)
const READ_MEMBERS_SNIPPET = `(() => {
  const cands = [
    document.querySelector('[data-testid="group-info-drawer"]'),
    document.querySelector('div[role="dialog"]'),
    document.querySelector('#app .two'),
    document.querySelector('#app > div > div > div:nth-child(3)'),
    document.querySelector('#app > div > div > div:nth-child(2)')
  ].filter(Boolean);
  let panel = null;
  for (const c of cands) {
    const t = String(c.innerText || '');
    if (/الأعضاء|members|المشاركين|participants/i.test(t)) { panel = c; break; }
  }
  if (!panel) return { ok: false, reason: 'no-panel' };
  const rows = [...panel.querySelectorAll('[role="listitem"], [data-testid="cell-frame-container"]')];
  const out = [];
  for (const r of rows) {
    const t = r.querySelector('span[title]');
    const txt = String(r.innerText || '');
    const name = (t ? t.getAttribute('title') : (txt.split('\\n')[0] || '')).trim();
    const m = txt.match(/\\+?\\d[\\d\\s\\-()]{7,17}\\d/);
    const phone = m ? m[0].replace(/[^0-9]/g, '') : '';
    if (name) out.push({ name, phone });
  }
  const scroller = panel.querySelector('div[style*="overflow"]') || panel;
  const before = scroller.scrollTop;
  scroller.scrollTop = before + Math.max(scroller.clientHeight, 300);
  const atEnd = scroller.scrollTop === before;
  return { ok: true, rows: out, atEnd };
})()`;

function membersToNotes(members) {
  const out = [];
  const seen = new Set();
  for (const m of members || []) {
    const phone = String((m && m.phone) || '').replace(/[^0-9]/g, '');
    const name = String((m && m.name) || '').trim();
    const key = phone || ('g:' + name.toLowerCase());
    if (!name && !phone) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: name || phone,
      handle: phone || ('wa:' + name.toLowerCase().replace(/\s+/g, '-')),
      phone,
      channel: 'whatsapp',
      lastMessage: '',
      lastAt: new Date().toISOString(),
      source: 'whatsapp_group',
      group: String((m && m.group) || ''),
    });
  }
  return out;
}

module.exports = {
  ROUND_SNIPPET,
  OPEN_CHAT_SNIPPET,
  READ_CHAT_SNIPPET,
  CONTACT_PANEL_SNIPPET,
  READ_PANEL_PHONE_SNIPPET,
  CLOSE_PANEL_SNIPPET,
  classify,
  normalizeRow,
  mergeRound,
  shouldStop,
  summarize,
  toNotes,
  toCsv,
  isSavedName,
  GROUP_INFO_SNIPPET,
  READ_MEMBERS_SNIPPET,
  membersToNotes,
};
