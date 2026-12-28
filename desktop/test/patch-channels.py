# -*- coding: utf-8 -*-
# اختيار القنوات: (١) فيسبوك (٢) فيسبوك + واتساب (٣) فيسبوك + انستجرام + واتساب
# الحملة بتتنفذ على كل قناة مختارة، وكل رسالة بتتحسب بتكلفة قناتها.

# ---------- schema ----------
open('schema23.sql', 'w', encoding='utf-8').write(
    "ALTER TABLE campaign_log ADD COLUMN channel TEXT;\n"
    "ALTER TABLE campaigns ADD COLUMN channels TEXT;\n"
)

# ---------- 1) الواجهة: الكروت ----------
p = 'public/app.js'
s = open(p, encoding='utf-8').read()

start = s.index('  function renderChannels() {')
end = s.index('\n  function ', start + 10)
old_fn = s[start:end]

new_fn = '''  const CHANNEL_SETS = [
    { id: 'fb', label: 'فيس بوك بس', list: ['facebook'], note: 'ماسنجر صفحة فيسبوك — كل رسالة = ١ من الرصيد' },
    { id: 'fb_wa', label: 'فيس بوك + واتساب', list: ['facebook', 'whatsapp_browser'], note: 'رسالة على ماسنجر + رسالة على واتساب لكل عميل — واتساب = ٢ من الرصيد' },
    { id: 'fb_ig_wa', label: 'فيس بوك + انستجرام + واتساب', list: ['facebook', 'instagram', 'whatsapp_browser'], note: 'تلات رسايل لكل عميل (واحدة على كل قناة) — واتساب = ٢ من الرصيد' },
  ];

  function currentChannelSet() {
    const st = (state.data && state.data.settings) || {};
    if (Array.isArray(st.channels) && st.channels.length) {
      const key = st.channels.slice().sort().join(',');
      const hit = CHANNEL_SETS.find((c) => c.list.slice().sort().join(',') === key);
      if (hit) return hit;
    }
    return CHANNEL_SETS[0];
  }

  function renderChannels() {
    const wrap = $('channel-list');
    if (!wrap) return;
    const picked = currentChannelSet();
    wrap.innerHTML = '';
    CHANNEL_SETS.forEach((c) => {
      const card = el('div', 'channel' + (c.id === picked.id ? ' picked' : ''));
      card.appendChild(el('div', 'channel-name', c.label));
      card.appendChild(el('div', 'tiny muted', c.note));
      const n = (state.data && state.data.contacts ? state.data.contacts.length : 0);
      const credits = c.list.reduce((a, x) => a + (x === 'facebook' || x === 'instagram' ? 1 : 2), 0);
      card.appendChild(el('div', 'channel-cost', n ? n + ' عميل × ' + credits + ' = ' + (n * credits) + ' من الرصيد' : 'كل عميل = ' + credits + ' من الرصيد'));
      card.addEventListener('click', () => {
        if (!state.data.settings) state.data.settings = {};
        state.data.settings.channels = c.list.slice();
        state.data.settings.channel = c.list[0];
        renderChannels();
        renderChannelsPill();
        scheduleSave();
        toast('القنوات: ' + c.label, 'ok');
      });
      wrap.appendChild(card);
    });
    renderChannelsPill();
  }

  function renderChannelsPill() {
    const pill = $('channel-current');
    if (!pill) return;
    const c = currentChannelSet();
    pill.textContent = c.label;
    pill.className = 'pill' + (c.id === 'fb' ? '' : ' green');
  }
'''
s = s[:start] + new_fn + s[end:]

# إرسال القنوات مع بدء الحملة
old_body = "          channel: (state.data.settings && state.data.settings.channel) || 'facebook',"
new_body = "          channel: ((state.data.settings && state.data.settings.channels) || ['facebook'])[0],\n          channels: (state.data.settings && state.data.settings.channels) || ['facebook'],"
assert old_body in s
s = s.replace(old_body, new_body, 1)

open(p, 'w', encoding='utf-8').write(s)
print('app.js channels patched')

# ---------- 2) worker: خطة متعددة القنوات ----------
p2 = 'src/worker.js'
w = open(p2, encoding='utf-8').read()

old_plan = """function buildPlan(contacts, texts, pageName) {
  const pool = texts.map((t) => String(t || '').trim()).filter(Boolean);
  if (!pool.length) return [];
  let deck = [];
  const plan = [];
  for (const c of contacts) {
    if (!deck.length) deck = shuffle(pool);
    const text = deck.pop();
    plan.push({ name: c.name || 'عميل', handle: c.handle || '', text: fill(text, c, pageName) });
  }
  return plan;
}"""
new_plan = """function buildPlan(contacts, texts, pageName, channels) {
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
}"""
assert old_plan in w
w = w.replace(old_plan, new_plan, 1)

# القنوات المطلوبة + التكلفة
old_ch = """    const channel = CHANNELS.some((c) => c.id === body.channel) ? body.channel : user.channel || 'facebook';"""
new_ch = """    const wanted = (Array.isArray(body.channels) && body.channels.length ? body.channels : [body.channel])
      .filter((x) => CHANNELS.some((c) => c.id === x));
    const channels = wanted.length ? [...new Set(wanted)] : [CHANNELS.some((c) => c.id === user.channel) ? user.channel : 'facebook'];
    const channel = channels[0];"""
assert old_ch in w
w = w.replace(old_ch, new_ch, 1)

# بناء الخطة + التكلفة
old_cap = """    const mult = creditsFor(channel);
    const cap = Math.min(unlimited ? 100000 : Math.floor(remaining / mult), leftToday, leftHour);
    const targets = clean.slice(0, cap);
    if (!targets.length) return fail('مفيش عملاء مؤهلين للإرسال دلوقتي (قائمة المنع أو حد ٢٤ ساعة أو حدود الحساب)');
    const plan = buildPlan(targets, texts, user.page_name || user.username);"""
new_cap = """    const mult = channels.reduce((a, ch) => a + creditsFor(ch), 0);
    const capPerChannel = Math.min(unlimited ? 100000 : Math.floor(remaining / Math.max(1, mult)), leftToday, leftHour);
    const targets = clean.slice(0, capPerChannel);
    if (!targets.length) return fail('مفيش عملاء مؤهلين للإرسال دلوقتي (قائمة المنع أو حد ٢٤ ساعة أو حدود الحساب)');
    const plan = buildPlan(targets, texts, user.page_name || user.username, channels);"""
assert old_cap in w
w = w.replace(old_cap, new_cap, 1)

# حساب الرصيد المخصوم = مجموع تكلفة كل عنصر
old_ded = "      env.DB.prepare('UPDATE users SET remaining = MAX(0, remaining - ?) WHERE id = ?').bind(unlimited ? 0 : plan.length * mult, user.id),"
new_ded = "      env.DB.prepare('UPDATE users SET remaining = MAX(0, remaining - ?) WHERE id = ?').bind(unlimited ? 0 : plan.reduce((a, it) => a + creditsFor(it.channel), 0), user.id),"
assert old_ded in w
w = w.replace(old_ded, new_ded, 1)

# حفظ القنوات على الحملة
old_ins = """      env.DB.prepare('UPDATE campaigns SET channel = ?, senders = ? WHERE id = ?').bind(channel, JSON.stringify(senderIds), id),"""
new_ins = """      env.DB.prepare('UPDATE campaigns SET channel = ?, channels = ?, senders = ? WHERE id = ?').bind(channel, JSON.stringify(channels), JSON.stringify(senderIds), id),"""
assert old_ins in w
w = w.replace(old_ins, new_ins, 1)

# توزيع أرقام الواتساب بس على عناصر قناة واتساب
old_assign = """      if (senderIds.length) {
        plan.forEach((p, i) => { p.senderId = senderIds[i % senderIds.length]; });
      }"""
new_assign = """      if (senderIds.length) {
        let k = 0;
        plan.forEach((p) => {
          if (String(p.channel || '').startsWith('whatsapp')) {
            p.senderId = senderIds[k % senderIds.length];
            k++;
          }
        });
      }"""
assert old_assign in w
w = w.replace(old_assign, new_assign, 1)
open(p2, 'w', encoding='utf-8').write(w)
print('worker multi-channel patched')

# ---------- 3) runner: كل عنصر بقناته ----------
p3 = 'src/runner.js'
r = open(p3, encoding='utf-8').read()
r = r.replace("      if (String(c.channel || '').startsWith('whatsapp')) {",
              "      if (String(item.channel || c.channel || '').startsWith('whatsapp')) {", 1)
r = r.replace("        this.env.DB.prepare('INSERT INTO campaign_log (campaign_id, ts, name, status, note, sender_id) VALUES (?, ?, ?, ?, ?, ?)').bind(\n          campaignId,\n          now,\n          item.name,\n          result.status,\n          result.note || '',\n          item.senderId || null,\n        ),",
              "        this.env.DB.prepare('INSERT INTO campaign_log (campaign_id, ts, name, status, note, sender_id, channel) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(\n          campaignId,\n          now,\n          item.name,\n          result.status,\n          result.note || '',\n          item.senderId || null,\n          item.channel || c.channel || null,\n        ),", 1)
open(p3, 'w', encoding='utf-8').write(r)
print('runner patched')
