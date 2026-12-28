(function(){
  var state = { loggedIn:false, packages:[], pkg:null, method:'instapay', image:'', receiptId:null, deadline:null, timer:null };
  function el(id){return document.getElementById(id)}
  function money(n){return Number(n).toLocaleString('en-US')}
  function show(cls, text){ var m=el('msg'); if(!m) return; m.innerHTML = text ? '<div class="'+cls+'">'+text+'</div>' : ''; }
  function periodText(p){ return (p && p.period === 'year') ? 'سنوي' : 'شهري'; }
  var WINDOW_MS = { instapay: 60*60*1000, vodafone: 24*60*60*1000 };
  var WINDOW_TXT = { instapay: 'ساعة واحدة', vodafone: '٢٤ ساعة' };
  var PKG_ID = new URLSearchParams(location.search).get('pkg') || '';

  function setMethod(m){
    state.method = m;
    el('method-hint').textContent = 'الطريقة: ' + (m === 'vodafone' ? 'فودافون كاش (تأكيد خلال ٢٤ ساعة)' : 'إنستا باي (تأكيد خلال ساعة)');
  }

  function renderSummary(){
    var p = state.pkg;
    if (!p) { el('sum-title').textContent = 'مفيش باقة مختارة'; return; }
    var unlimited = Number(p.count) <= 0;
    el('sum-title').textContent = unlimited ? '∞ لا نهائي' : money(p.count) + ' رسالة';
    el('sum-per').textContent = unlimited ? 'كل القنوات — اشتراك سنوي' : 'اشتراك شهري · يتجدد بنفسك بعد الشهر';
    var eff = (p.discountPrice != null) ? Number(p.discountPrice) : Number(p.price);
    el('sum-price').innerHTML = (p.discountPrice != null
      ? '<s style="color:#94a3b8;font-weight:600;font-size:15px">' + money(p.price) + ' ج.م</s> '
      : '') + money(eff) + ' ج.م';
  }

  function renderStatus(){
    var box = el('status-area');
    if (!state.receiptId || !state.deadline) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="card count-box">' +
      '<div class="count-title">مهلة تأكيد الدفع — ' + WINDOW_TXT[state.method] + '</div>' +
      '<div class="count-time" id="count-time">--:--</div>' +
      '<div class="count-sub" id="count-sub">طلبك وصل وهنأكده في أسرع وقت. سيب الصفحة مفتوحة لو حابب.</div>' +
      '<div class="count-bar"><i id="count-bar"></i></div></div>';
    tick();
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(tick, 1000);
  }

  function tick(){
    var t = el('count-time'); if (!t || !state.deadline) return;
    var left = state.deadline - Date.now();
    if (left <= 0) {
      t.textContent = 'انتهت المهلة';
      el('count-sub').textContent = 'المدة خلصت والطلب لسه تحت المراجعة — مش اتلغي. كلم المطور AMIR++ لو اتأخر.';
      var bar = el('count-bar'); if (bar) bar.style.width = '0%';
      clearInterval(state.timer);
      return;
    }
    var s = Math.floor(left/1000), h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60;
    t.textContent = (h>0 ? h + ':' + String(m).padStart(2,'0') : String(m)) + ':' + String(sec).padStart(2,'0');
    var total = WINDOW_MS[state.method] || 3600000;
    var bar = el('count-bar'); if (bar) bar.style.width = Math.max(0, Math.min(100, (left/total)*100)) + '%';
  }

  function showSuccess(){
    var box = document.getElementById('success');
    if (!box) return;
    box.classList.add('show');
    var card = document.getElementById('success-card');
    var colors = ['#22c063','#f0c96a','#6d28d9','#1b74ff','#e60000','#31e07a'];
    for (var i=0;i<14;i++){
      var d = document.createElement('i');
      d.className = 'confetti';
      d.style.left = (6 + Math.random()*88) + '%';
      d.style.top = '0px';
      d.style.background = colors[i % colors.length];
      d.style.animationDelay = (Math.random()*0.5) + 's';
      card.appendChild(d);
    }
  }

  function checkReceipts(){
    return fetch('/api/purchases').then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(d){
      var list = d.receipts || [];
      var latest = list[0];
      if (!latest) return;
      var seenKey = 'mc_seen_' + latest.id;
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem('mc_pending') || 'null'); } catch(e){ saved = null; }
      var decided = latest.decided_at ? Date.parse(latest.decided_at) : 0;
      var fresh = decided && (Date.now() - decided) < 24*60*60*1000;
      var mine = saved && saved.receiptId === latest.id;
      if (latest.status === 'approved' && !localStorage.getItem(seenKey) && (mine || fresh)) {
        localStorage.setItem(seenKey, '1');
        localStorage.removeItem('mc_pending');
        showSuccess();
        return;
      }
      if (latest.status === 'pending' && saved && saved.receiptId === latest.id) {
        state.receiptId = saved.receiptId;
        state.deadline = saved.deadline;
        state.method = saved.method || 'instapay';
        renderStatus();
      }
    }).catch(function(){});
  }

  // ---- بيانات الصفحة ----
  fetch('/api/me').then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(){
    state.loggedIn = true;
    el('nav-account').textContent = 'رجوع للبرنامج';
    el('nav-account').href = '/';
    return fetch('/api/shop').then(function(r){return r.json()});
  }).catch(function(){
    el('auth-note').style.display = 'block';
    el('login-cta').href = '/?next=' + encodeURIComponent('/checkout?pkg=' + PKG_ID);
    el('signup-cta').href = '/?signup=1&next=' + encodeURIComponent('/checkout?pkg=' + PKG_ID);
    return fetch('/api/public-shop').then(function(r){return r.json()});
  }).then(function(s){
    state.packages = (s && s.packages) || [];
    var ip = s || {};
    el('ip-handle').textContent = ip.instapay || ip.instapayHandle || '—';
    el('vf-handle').textContent = ip.vodafone || '—';
    var vfCard = el('vf-card');
    if (vfCard && !ip.vodafone) {
      vfCard.style.display = 'none';
      var vfNote = el('vf-note');
      if (vfNote) vfNote.textContent = 'فودافون كاش مش متاح دلوقتي — استخدم إنستا باي أو كلم المطور AMIR++.';
    }
    if (ip.instapayLink) { var b = el('ip-btn'); b.href = ip.instapayLink; b.style.display = 'inline-flex'; }
    var parts = [];
    if (ip.instapay) parts.push('رقم: ' + ip.instapay);
    if (ip.instapayHandle) parts.push('العنوان: ' + ip.instapayHandle);
    el('ip-alt').textContent = parts.length ? 'أو حوّل على: ' + parts.join(' · ') : '';
    state.pkg = state.packages.filter(function(p){ return p.id === PKG_ID; })[0] || state.packages[0] || null;
    renderSummary();
    if (state.loggedIn) checkReceipts();
  }).catch(function(){
    el('sum-title').textContent = 'مش قادر أجيب بيانات الباقة — حدّث الصفحة';
  });

  // ---- اختيار طريقة الدفع + رفع الصورة ----
  Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function(btn){
    btn.addEventListener('click', function(){
      setMethod(btn.getAttribute('data-method'));
      var drop = el('drop');
      if (drop) drop.scrollIntoView({behavior:'smooth', block:'center'});
      var f = el('file');
      if (f) setTimeout(function(){ f.click(); }, 350);
    });
  });

  var drop = el('drop'), file = el('file');
  drop.addEventListener('click', function(){ file.click(); });
  drop.addEventListener('dragover', function(e){ e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function(){ drop.classList.remove('over'); });
  drop.addEventListener('drop', function(e){
    e.preventDefault(); drop.classList.remove('over');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });
  file.addEventListener('change', function(){ if (file.files[0]) readFile(file.files[0]); });
  var MAX_UPLOAD = 620000;
  function isImage(f){
    if (/^image\//.test(f.type || '')) return true;
    return /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name || '');
  }
  function compressToLimit(f, maxBytes){
    return new Promise(function(resolve, reject){
      var fr = new FileReader();
      fr.onerror = function(){ reject(new Error('read')); };
      fr.onload = function(){
        var img = new Image();
        img.onload = function(){
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          var scale = Math.min(1, 1600 / Math.max(w, h));
          w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));
          var qs = [0.86, 0.72, 0.6, 0.48, 0.38, 0.3];
          var i = 0, out = '';
          function once(){
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            out = c.toDataURL('image/jpeg', qs[Math.min(i, qs.length - 1)]);
            if (out.length <= maxBytes || i >= 11) { resolve(out); return; }
            i++;
            if (i % qs.length === 0) { w = Math.max(320, Math.round(w * 0.78)); h = Math.max(320, Math.round(h * 0.78)); }
            once();
          }
          try { once(); } catch (e) { reject(e); }
        };
        img.onerror = function(){ reject(new Error('decode')); };
        img.src = String(fr.result || '');
      };
      fr.readAsDataURL(f);
    });
  }
  function readFile(f){
    if (!isImage(f)) { show('err','الملف لازم يكون صورة.'); return; }
    show('note','بنجهّز الصورة…');
    compressToLimit(f, MAX_UPLOAD).then(function(dataUrl){
      state.image = dataUrl;
      el('preview').innerHTML = '<img src="'+state.image+'" style="max-width:220px;border-radius:12px;border:1px solid #d6dbe6">';
      show('ok','الصورة اتقبلت — دوس «تأكيد الدفع».');
    }).catch(function(){
      var fr = new FileReader();
      fr.onload = function(){
        state.image = String(fr.result || '');
        el('preview').innerHTML = '<img src="'+state.image+'" style="max-width:220px;border-radius:12px;border:1px solid #d6dbe6">';
        show('ok','الصورة اتقبلت — دوس «تأكيد الدفع».');
      };
      fr.readAsDataURL(f);
    });
  }

  el('send').addEventListener('click', function(){
    if (!state.loggedIn) { show('note','سجّل دخول الأول عشان نربط التحويل بحسابك.'); return; }
    if (!state.image) { show('err','ارفع صورة التحويل الأول.'); return; }
    var payerEl = el('payer'), txnEl = el('txn-ref');
    var payer = payerEl ? String(payerEl.value || '').trim() : '';
    var txnRef = txnEl ? String(txnEl.value || '').trim() : '';
    if (payer.length < 5) { show('err','اكتب الرقم أو حساب إنستا باي اللي حوّلت منه.'); if (payerEl) payerEl.focus(); return; }
    if (txnRef.length < 3) { show('err','اكتب رقم العملية اللي في رسالة التحويل.'); if (txnEl) txnEl.focus(); return; }
    var btn = el('send'); btn.disabled = true;
    fetch('/api/purchase', { method:'POST', headers:{'content-type':'application/json'},
      body: JSON.stringify({ packageId: state.pkg ? state.pkg.id : PKG_ID, image: state.image, method: state.method, payer: payer, txnRef: txnRef }) })
      .then(function(r){ return r.json().then(function(d){ if(!r.ok) throw new Error(d.error || 'حصل خطأ'); return d; }); })
      .then(function(d){
        state.receiptId = d.receiptId;
        state.deadline = Date.now() + (WINDOW_MS[state.method] || 3600000);
        try { localStorage.setItem('mc_pending', JSON.stringify({ receiptId: d.receiptId, deadline: state.deadline, method: state.method })); } catch(e){}
        show('ok','تم استلام طلبك — قيد المراجعة. المبلغ: ' + money(d.price) + ' ج.م');
        state.image = ''; el('preview').innerHTML = '';
        renderStatus();
        var st = el('status-area'); if (st) st.scrollIntoView({behavior:'smooth', block:'center'});
      })
      .catch(function(e){ show('err', e.message || 'حصل خطأ'); })
      .then(function(){ btn.disabled = false; });
  });
})();
