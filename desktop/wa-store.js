// قراءة بيانات واتساب من داخل الصفحة (store) بدل الشاشة — نفس مبدأ whatsapp-web.js / WA-JS.
// الفكرة: واتساب ويب بيحمّل وحداته عن طريق webpack. بناخد دالة require بتاعته،
// وبنلم كل الوحدات اللي شكلها "مجموعة موديلات" (فيها models array)، ونحدد:
//   - المحادثات: عناصرها فيها id._serialized + unreadCount/t
//   - جهات الاتصال: عناصرها فيها isMyContact
//   - الجروبات: عناصرها فيها participants + id تنتهي بـ @g.us

const STORE_LIST_SNIPPET = `(async () => {
  // بنلم أي مفتاح في الـ window شكله webpack chunk (الأسماء بتتغير بين نسخ واتساب)
  const findReq = async () => {
    const names = new Set(['webpackChunkwhatsapp_web_client', 'webpackChunk_WAWebClient', 'webpackChunkWhatsappWebClient', 'webpackChunk_whatsapp_web', 'webpackChunk_N_E', 'webpackChunkapp']);
    try {
      for (const k of Object.keys(window)) {
        if (/^webpackchunk/i.test(k)) names.add(k);
        if (/^webpackJsonp/i.test(k)) names.add(k);
      }
    } catch (e) { /* ignore */ }
    const tryOne = (c) => new Promise((res) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; res(v); } };
      try {
        const ret = c.push([['wa-probe-' + Date.now() + '-' + Math.random()], {}, (x) => { finish(x); }]);
        if (ret && typeof ret.then === 'function') ret.then((x) => finish(x)).catch(() => finish(null));
      } catch (e) { return finish(null); }
      setTimeout(() => finish(null), 1200);
    });
    for (const n of names) {
      const c = window[n];
      if (!c || typeof c.push !== 'function') continue;
      const r = await tryOne(c);
      if (r && r.m) return r;
    }
    if (window.require && window.require.m) return window.require;
    if (typeof window.__webpack_require__ === 'function') return window.__webpack_require__;
    return null;
  };
  let req = null;
  for (let i = 0; !req && i < 20; i++) {
    req = await findReq();
    if (!req) await new Promise((r) => setTimeout(r, 700));
  }
  if (!req) {
    let keys = [];
    try { keys = Object.keys(window).filter((k) => /webpack|chunk|require/i.test(k)).slice(0, 20); } catch (e) { /* ignore */ }
    return { ok: false, reason: 'no-req', keys: keys };
  }
  const chatsColl = { v: null }, contactColl = { v: null }, groupColl = { v: null };
  const ids = Object.keys(req.m);
  for (let i = 0; i < ids.length; i++) {
    let ex = null;
    try { ex = req(ids[i]); } catch (e) { continue; }
    if (!ex || typeof ex !== 'object') continue;
    for (const k in ex) {
      let v;
      try { v = ex[k]; } catch (e) { continue; }
      if (!v || typeof v !== 'object' || !Array.isArray(v.models)) continue;
      const m0 = v.models[0];
      if (!m0) continue;
      const sid = m0.id && m0.id._serialized ? String(m0.id._serialized) : '';
      if (!chatsColl.v && sid && ('unreadCount' in m0 || 't' in m0 || 'archive' in m0 || 'isAutoMuted' in m0)) chatsColl.v = v;
      if (!contactColl.v && typeof m0.isMyContact !== 'undefined') contactColl.v = v;
      if (!groupColl.v && Array.isArray(m0.participants) && /@g\\.us$/.test(sid)) groupColl.v = v;
    }
    if (chatsColl.v && contactColl.v && groupColl.v) break;
  }
  if (!chatsColl.v) return { ok: false, reason: 'no-chat-collection' };

  const contacts = {};
  if (contactColl.v) {
    for (const c of contactColl.v.models) {
      const id = c.id && c.id._serialized ? String(c.id._serialized) : '';
      if (!id) continue;
      const phone = String(c.phoneNumber || (c.id && c.id.user) || '').replace(/\\D/g, '');
      contacts[id] = { name: c.name || c.pushname || c.verifiedName || '', isSaved: !!c.isMyContact, phone };
    }
  }
  const groups = {};
  if (groupColl.v) {
    for (const g of groupColl.v.models) {
      const id = g.id && g.id._serialized ? String(g.id._serialized) : '';
      if (!id) continue;
      groups[id] = {
        name: g.subject || g.name || '',
        participants: (g.participants || []).map((p) => String((p && p.id && p.id._serialized) || '')),
      };
    }
  }
  const out = [];
  for (const ch of chatsColl.v.models) {
    const id = ch.id && ch.id._serialized ? String(ch.id._serialized) : '';
    if (!id) continue;
    const isGroup = /@g\\.us$/.test(id);
    const contactId = ch.contact && ch.contact.id && ch.contact.id._serialized ? String(ch.contact.id._serialized) : '';
    const ct = (contactId && contacts[contactId]) || contacts[id] || null;
    out.push({
      id,
      name: ch.name || ch.formattedTitle || (ct && ct.name) || '',
      isGroup,
      isSaved: ct ? !!ct.isSaved : null,
      phone: ct ? ct.phone : (isGroup ? '' : String(id.split('@')[0]).replace(/\\D/g, '')),
      unread: ch.unreadCount || 0,
      t: ch.t || 0,
      msgCount: ch.msgs && ch.msgs.length ? ch.msgs.length : 0,
    });
  }
  return {
    ok: true, src: 'store', chats: out, contacts,
    contactCount: Object.keys(contacts).length,
    groupCount: Object.keys(groups).length,
    groups,
  };
})()`;


// خطة بديلة: قراءة المحادثات/جهات الاتصال/الجروبات من IndexedDB بتاع واتساب (model-storage)
const IDB_LIST_SNIPPET = `(async () => {
  const openDB = () => new Promise((res, rej) => {
    let rq;
    try { rq = indexedDB.open('model-storage'); } catch (e) { return rej(e); }
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error('open-fail'));
    rq.onblocked = () => rej(new Error('blocked'));
  });
  const getAll = (db, store) => new Promise((res) => {
    try {
      if (!db.objectStoreNames.contains(store)) return res([]);
      const tx = db.transaction(store, 'readonly');
      const rq = tx.objectStore(store).getAll();
      rq.onsuccess = () => res(rq.result || []);
      rq.onerror = () => res([]);
    } catch (e) { res([]); }
  });
  let db = null;
  for (let i = 0; i < 15 && !db; i++) {
    try { db = await openDB(); } catch (e) { await new Promise((r) => setTimeout(r, 600)); }
  }
  if (!db) return { ok: false, reason: 'no-idb' };
  const stores = Array.from(db.objectStoreNames || []);
  const chatsRaw = await getAll(db, 'chat');
  const contactsRaw = await getAll(db, 'contact');
  const groupsRaw = await getAll(db, 'group-metadata');
  const sid = (x) => (x && x.id && (x.id._serialized || (x.id.user ? (x.id.user + '@' + (x.id.server || 'c.us')) : ''))) || '';
  const contacts = {};
  for (const c of contactsRaw) {
    const id = sid(c) || String(c.id || '');
    if (!id) continue;
    const phone = String(c.phoneNumber || (c.id && c.id.user) || id.split('@')[0] || '').replace(/\\D/g, '');
    contacts[id] = { name: c.name || c.pushname || c.verifiedName || c.shortName || '', isSaved: !!c.isMyContact, phone: phone };
  }
  const groups = {};
  for (const g of groupsRaw) {
    const id = sid(g) || String(g.id || '');
    if (!id) continue;
    const parts = Array.isArray(g.participants) ? g.participants : [];
    groups[id] = {
      name: g.subject || g.name || '',
      participants: parts.map((x) => String((x && x.id && (x.id._serialized || x.id.user)) || x || '')),
    };
  }
  const out = [];
  for (const c of chatsRaw) {
    const id = sid(c) || String(c.id || '');
    if (!id) continue;
    const isGroup = /@g\\.us$/.test(id);
    const ct = contacts[id] || null;
    out.push({
      id: id,
      name: c.name || c.formattedTitle || (ct && ct.name) || '',
      isGroup: isGroup,
      isSaved: ct ? !!ct.isSaved : null,
      phone: isGroup ? '' : String((ct && ct.phone) || id.split('@')[0] || '').replace(/\\D/g, ''),
      unread: c.unreadCount || 0,
      t: c.t || 0,
      msgCount: 0,
    });
  }
  return {
    ok: out.length > 0, src: 'idb', chats: out, contacts: contacts,
    contactCount: Object.keys(contacts).length,
    groupCount: Object.keys(groups).length,
    groups: groups,
    stores: stores.slice(0, 20),
    reason: out.length ? '' : 'idb-empty',
  };
})()`;

// إرسال رسالة من داخل واتساب نفسه (دالة الإرسال الداخلية) بدل الضغط على الشاشة
const STORE_SEND_SNIPPET = (chatId, text) => `(async () => {
  const chunk = window.webpackChunkwhatsapp_web_client || window.webpackChunk_WAWebClient || window.webpackChunkWhatsappWebClient;
  if (!chunk) return { ok: false, reason: 'no-chunk' };
  let req = null;
  try { chunk.push([['wa-send-' + Date.now()], {}, (r) => { req = r; }]); } catch (e) { return { ok: false, reason: 'push-fail' }; }
  if (!req || !req.m) return { ok: false, reason: 'no-req' };
  let chat = null, sendFn = null;
  const ids = Object.keys(req.m);
  for (let i = 0; i < ids.length; i++) {
    let ex = null;
    try { ex = req(ids[i]); } catch (e) { continue; }
    if (!ex || typeof ex !== 'object') continue;
    for (const k in ex) {
      let v;
      try { v = ex[k]; } catch (e) { continue; }
      if (!v) continue;
      if (!chat && Array.isArray(v.models)) {
        const hit = v.models.find((m) => m && m.id && String(m.id._serialized) === ${JSON.stringify(chatId)});
        if (hit) chat = hit;
      }
      if (!sendFn && typeof v.sendMessage === 'function') sendFn = v.sendMessage.bind(v);
      if (!sendFn && v.default && typeof v.default.sendMessage === 'function') sendFn = v.default.sendMessage.bind(v.default);
    }
    if (chat && sendFn) break;
  }
  if (!chat) return { ok: false, reason: 'chat-not-found' };
  if (!sendFn) return { ok: false, reason: 'no-send-fn' };
  try {
    const r = await sendFn(chat.id, ${JSON.stringify(text)}, {});
    return { ok: true, id: (r && r.id && r.id._serialized) || '' };
  } catch (e) {
    return { ok: false, reason: String((e && e.message) || e) };
  }
})()`;

module.exports = { STORE_LIST_SNIPPET, STORE_SEND_SNIPPET, IDB_LIST_SNIPPET };
