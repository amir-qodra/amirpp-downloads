// قراءة بيانات واتساب من داخل الصفحة (store) بدل الشاشة — نفس مبدأ whatsapp-web.js / WA-JS.
// الفكرة: واتساب ويب بيحمّل وحداته عن طريق webpack. بناخد دالة require بتاعته،
// وبنلم كل الوحدات اللي شكلها "مجموعة موديلات" (فيها models array)، ونحدد:
//   - المحادثات: عناصرها فيها id._serialized + unreadCount/t
//   - جهات الاتصال: عناصرها فيها isMyContact
//   - الجروبات: عناصرها فيها participants + id تنتهي بـ @g.us

const STORE_LIST_SNIPPET = `(async () => {
  const names = ['webpackChunkwhatsapp_web_client', 'webpackChunk_WAWebClient', 'webpackChunkWhatsappWebClient', 'webpackChunk_whatsapp_web'];
  const findReq = () => {
    for (const n of names) {
      const c = window[n];
      if (!c || typeof c.push !== 'function') continue;
      let r = null;
      try { c.push([['wa-probe-' + Date.now() + '-' + Math.random()], {}, (x) => { r = x; }]); } catch (e) { continue; }
      if (r && r.m) return r;
    }
    if (typeof window.require === 'function' && window.require.m) return window.require;
    return null;
  };
  let req = findReq();
  for (let i = 0; !req && i < 12; i++) {
    await new Promise((r) => setTimeout(r, 500));
    req = findReq();
  }
  if (!req) return { ok: false, reason: 'no-req' };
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

module.exports = { STORE_LIST_SNIPPET, STORE_SEND_SNIPPET };
