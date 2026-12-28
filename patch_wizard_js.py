import io

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

anchor = "  function bindProfile() {"
assert anchor in s, 'bindProfile anchor missing'

wiz_js = r'''  /* ---------- معالج إنشاء الإعلان (٤ خطوات) ---------- */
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
          if (ta) { ta.value = t.text; ta.focus(); }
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
      if (wizStep >= 4) { startFromWizard(); return; }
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

'''
s = s.replace(anchor, wiz_js + anchor, 1)

# نداء التهيئة بعد بناء الواجهة
anchor2 = "    bindProfile();"
assert anchor2 in s
s = s.replace(anchor2, "    bindProfile();\n    initWizard();\n    wizGo(1);", 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('app ok')
