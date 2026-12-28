# -*- coding: utf-8 -*-
# اختيار القنوات: ٣ كروت multi-select بأيقونات التطبيقات الحقيقية
p = 'public/app.js'
s = open(p, encoding='utf-8').read()

start = s.index('  const CHANNEL_SETS = [')
end = s.index('  function renderChannelsPill() {')
new_block = '''  const CHANNEL_DEFS = [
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
          if (c.id === 'whatsapp_browser' && !confirm('واتساب من المتصفح: المسار ده مخالف لشروط واتساب وممكن يتقفل عليه الرقم. تحب تختاره برضه؟')) return;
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
  }

'''
s = s[:start] + new_block + s[end:]

# شيل دالة renderChannelsPill القديمة (لو لسه موجودة) واستبدلها بتحديث الـpill
old_pill_start = s.index('  function renderChannelsPill() {')
old_pill_end = s.index('\n  function ', old_pill_start + 10)
s = s[:old_pill_start] + '''  function renderChannelsPill() {
    const pill = $('channel-current');
    if (!pill) return;
    const list = selectedChannels();
    const names = list.map((id) => (CHANNEL_DEFS.find((c) => c.id === id) || {}).label).filter(Boolean);
    pill.textContent = names.join(' + ') || 'فيسبوك';
    pill.className = 'pill' + (list.length > 1 ? ' green' : '');
  }
''' + s[old_pill_end:]

open(p, 'w', encoding='utf-8').write(s)
print('channel picker rewritten')

# CSS للكروت
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.ch-card{display:flex;align-items:center;gap:12px;padding:12px 14px;border:2px solid #e3e9f2;border-radius:14px;background:#fff;cursor:pointer;transition:border-color .15s,box-shadow .15s,background .15s;margin-bottom:10px}
.ch-card:hover{border-color:#bcd0ee}
.ch-card.on{border-color:#12b76a;background:#f3fbf6;box-shadow:0 6px 18px rgba(18,183,106,.14)}
.ch-icon{width:40px;height:40px;flex:0 0 40px}
.ch-icon svg{width:40px;height:40px;display:block}
.ch-meta{flex:1;min-width:0}
.ch-name{font-weight:900;font-size:15px;color:#0f172a}
.ch-sub{font-size:12px;color:#64748b;margin-top:2px}
.ch-tick{width:24px;height:24px;border-radius:50%;border:2px solid #d6dee9;color:#fff;display:grid;place-items:center;font-size:14px;font-weight:900;flex:0 0 24px}
.ch-card.on .ch-tick{background:#12b76a;border-color:#12b76a}
.ch-sum{margin-top:2px}
@media(max-width:600px){.ch-card{padding:10px 12px}.ch-icon,.ch-icon svg{width:34px;height:34px}}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css added')
