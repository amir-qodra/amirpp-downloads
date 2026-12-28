import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

anchor = "  /* ---------- معالج إنشاء الإعلان (٤ خطوات) ---------- */"
assert anchor in s

js = r'''  /* ---------- بوابة الحملات + حسابات الإعلانات ---------- */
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
      if (!list.length) {
        box.innerHTML = '<div class="tiny muted">مفيش حملات لسه — دوس «＋ حملة جديدة» وابدأ أول إعلان.</div>';
        return;
      }
      box.innerHTML = '';
      list.forEach((c) => {
        const card = document.createElement('div');
        card.className = 'gate-card';
        const chans = String(c.channels || c.channel || 'facebook').split(',').map((x) => x.trim()).filter(Boolean);
        const icons = chans.map((ch) => {
          const m = CH_META[ch] || CH_META.facebook;
          return '<span class="gc-ico ' + m.cls + '">' + m.short + '</span>';
        }).join('');
        const statusTxt = c.status === 'running' ? 'شغالة' : c.status === 'stopped' ? 'موقوفة' : c.status === 'done' ? 'خلصت' : (c.status || '—');
        card.innerHTML = '<div class="gc-top"><div><div class="gc-name">' + String(c.name || 'حملة') + '</div>' +
          '<div class="gc-meta">' + statusTxt + ' · اتبعت ' + Number(c.sent || 0) + ' من ' + Number(c.total || 0) + '</div></div>' +
          '<span class="pill">' + statusTxt + '</span></div><div class="gc-icons">' + icons + '</div>';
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

  async function renderAccounts() {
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
      if (connected) onCount++;
      const card = document.createElement('div');
      card.className = 'acc-card';
      card.innerHTML = '<div class="ac-top"><span class="ac-ico ' + meta.cls + '" style="background:' +
        (ch === 'facebook' ? '#1877f2' : ch === 'instagram' ? 'linear-gradient(135deg,#f9ce34,#ee2a7b 55%,#6228d7)' : '#25d366') +
        '">' + meta.short + '</span><div><div class="ac-name">' + meta.label + '</div>' +
        '<span class="ac-state ' + (connected ? 'on' : 'off') + '">' + (connected ? 'متصل' : 'مش متصل') + '</span></div></div>' +
        (connected ? '<div class="tiny muted">' + (row.page_name ? ('الصفحة: ' + row.page_name) : (row.account_name || '')) + '</div>' : '');
      const rowBox = document.createElement('div');
      rowBox.className = 'ac-row';
      if (!connected) {
        if (ch === 'facebook') {
          const inp = document.createElement('input');
          inp.placeholder = 'اسم الصفحة';
          inp.className = 'acc-page';
          rowBox.appendChild(inp);
        }
        const b = document.createElement('button');
        b.className = 'btn small primary';
        b.type = 'button';
        b.textContent = 'ربط';
        b.addEventListener('click', async () => {
          const pageInp = rowBox.querySelector('.acc-page');
          try {
            await api('/accounts/connect', { method: 'POST', body: { channel: ch, pageName: pageInp ? pageInp.value.trim() : '', accountName: (state.user && state.user.username) || '' } });
            toast('اتربط ' + meta.label + ' ✅', 'ok');
            renderAccounts();
          } catch (e) { toast(e.message || 'مش قادر أربط', 'err'); }
        });
        rowBox.appendChild(b);
      } else {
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

'''
s = s.replace(anchor, js + anchor, 1)

anchor2 = "    bindProfile();\n    initWizard();"
assert anchor2 in s
s = s.replace(anchor2, "    bindProfile();\n    bindPanes();\n    showPane('gate');\n    initWizard();", 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('app ok')
