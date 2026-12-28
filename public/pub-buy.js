(function(){
  var state = { loggedIn:false, packages:[], selected:null, image:'' };
  function el(id){return document.getElementById(id)}
  function money(n){return Number(n).toLocaleString('en-US')}
  function sortPkgs(list){
    return (list || []).slice().sort(function(a, b){
      var ca = Number(a.count) <= 0 ? Infinity : Number(a.count);
      var cb = Number(b.count) <= 0 ? Infinity : Number(b.count);
      return ca - cb;
    });
  }
  function show(id, cls, text){ var m=el('msg'); m.innerHTML = text ? '<div class="'+cls+'">'+text+'</div>' : ''; }

  function renderPkgs(){
    el('pkgs').innerHTML = state.packages.map(function(p){
      var unlimited = Number(p.count) <= 0;
      var title = unlimited ? '∞ لا نهائي' : money(p.count);
      var sub = unlimited ? 'رسالة — كل القنوات · اشتراك سنوي' : 'رسالة · اشتراك شهري';
      var price = '<div class="pkg-price">' + money(p.discountPrice || p.price) + ' ج.م' + (p.discountPrice ? '<s>' + money(p.price) + ' ج.م</s>' : '') + '</div>';
      var top = (Number(p.count) <= 0 || Number(p.count) >= 20000);
      var badge = top ? '<div class="premium-badge">★ باقة مميزة</div>' : '';
      return '<div class="pkg'+(top ? ' premium' : '')+'" data-id="'+p.id+'">'+badge+'<div class="pkg-count">'+title+'</div><div class="pkg-sub">'+sub+'</div>'+price+'</div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.pkg'), function(node){
      node.addEventListener('click', function(){
        var id = node.getAttribute('data-id');
        location.href = '/checkout?pkg=' + encodeURIComponent(id);
      });
    });
    el('pkg-select').innerHTML = state.packages.map(function(p){
      var unlimited = Number(p.count) <= 0;
      return '<option value="'+p.id+'">'+(unlimited ? 'لا نهائي (سنة)' : money(p.count)+' رسالة')+' — '+money(p.discountPrice || p.price)+' ج.م</option>';
    }).join('');
    var fromUrl = new URLSearchParams(location.search).get('pkg');
    var pick = state.packages.filter(function(p){ return p.id === fromUrl; })[0] || state.packages[0];
    if (pick) {
      state.selected = pick.id;
      el('pkg-select').value = pick.id;
      var node = document.querySelector('.pkg[data-id="'+pick.id+'"]');
      if (node) node.classList.add('sel');
    }
  }

  function applyPayment(s){
    el('ip-handle').textContent = s.instapay || '—';
    el('vf-handle').textContent = s.vodafone || '—';
    var btn = el('ip-btn');
    if (s.instapayLink) { btn.href = s.instapayLink; btn.style.display = 'inline-flex'; }
    var parts = [];
    if (s.instapay) parts.push('رقم: ' + s.instapay);
    if (s.instapayHandle) parts.push('العنوان: ' + s.instapayHandle);
    el('ip-alt').textContent = parts.length ? 'أو حوّل على: ' + parts.join(' · ') : '';
  }

  function ownerNotice(){
    var wrap = document.querySelector('.wrap');
    if (!wrap || document.getElementById('owner-note')) return;
    var d = document.createElement('div');
    d.id = 'owner-note';
    d.className = 'owner-card';
    d.style.cssText = 'display:block;background:linear-gradient(165deg,#0b1220 0%,#12281c 100%);border:2px solid #d9b95a;color:#fff;border-radius:18px;padding:18px 20px;margin:0 0 20px';
    d.innerHTML = '<div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">👑</div><div><b style="font-size:19px;display:block">مالك — غير محدود مدى الحياة</b><div style="font-size:13px;color:#cfe0d6;margin-top:3px">حسابك مالك البرنامج: مش محتاج تشتري باقة. الصفحة دي للمراجعة بس.</div></div></div>';
    var sub = wrap.querySelector('.sub');
    if (sub) sub.insertAdjacentElement('afterend', d);
    else { var h1 = wrap.querySelector('h1'); if (h1) h1.insertAdjacentElement('afterend', d); else wrap.insertBefore(d, wrap.firstChild); }
    var send = document.getElementById('send');
    if (send) { send.disabled = true; send.textContent = 'أنت المالك — الشراء مش مطلوب'; }
  }

  fetch('/api/me').then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(d){
    state.loggedIn = true;
    if (d && d.user && (d.user.owner || d.user.role === 'admin')) ownerNotice();
    el('nav-account').textContent = 'رجوع للبرنامج';
    el('nav-account').href = '/';
    return fetch('/api/shop').then(function(r){return r.json()}).then(function(s){
      state.packages = sortPkgs(s.packages);
      applyPayment(s);
    });
  }).catch(function(){
    el('auth-note').style.display = 'block';
    return fetch('/api/public-shop').then(function(r){return r.json()}).then(function(s){
      state.packages = sortPkgs(s.packages);
      applyPayment(s);
    });
  }).then(function(){ renderPkgs(); }).catch(function(){
    el('pkgs').innerHTML = '<div class="card">مش قادر أجيب الباقات دلوقتي. حدّث الصفحة.</div>';
  });

  function goUpload(){
    var drop = el('drop');
    if (drop) drop.scrollIntoView({behavior:'smooth', block:'center'});
    var f = el('file');
    if (f) setTimeout(function(){ f.click(); }, 400);
  }
  ['vf-btn', 'ip-confirm'].forEach(function(id){
    var b = el(id);
    if (b) b.addEventListener('click', goUpload);
  });

  el('pkg-select').addEventListener('change', function(){
    state.selected = el('pkg-select').value;
    Array.prototype.forEach.call(document.querySelectorAll('.pkg'), function(n){ n.classList.toggle('sel', n.getAttribute('data-id') === state.selected); });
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

  function readFile(f){
    if (!/^image\//.test(f.type)) { show('err','الملف لازم يكون صورة.'); return; }
    var fr = new FileReader();
    fr.onload = function(){
      state.image = String(fr.result || '');
      el('preview').innerHTML = '<img src="'+state.image+'" style="max-width:220px;border-radius:12px;border:1px solid #d6dbe6">';
      show('ok','الصورة اتقرت — دوس «أكدت التحويل» تحت.');
    };
    fr.readAsDataURL(f);
  }

  el('send').addEventListener('click', function(){
    if (!state.loggedIn) { show('note','سجّل دخول الأول عشان نربط التحويل بحسابك.'); return; }
    if (!state.image) { show('err','ارفع صورة التحويل الأول.'); return; }
    var btn = el('send'); btn.disabled = true;
    fetch('/api/purchase', { method:'POST', headers:{'content-type':'application/json'},
      body: JSON.stringify({ packageId: state.selected, image: state.image }) })
      .then(function(r){ return r.json().then(function(d){ if(!r.ok) throw new Error(d.error || 'حصل خطأ'); return d; }); })
      .then(function(d){
        show('ok','تم استلام طلبك — قيد المراجعة. المبلغ: ' + money(d.price) + ' ج.م' + (d.discount ? ' (خصم ٥٠٪)' : '') + '. هيتم التأكيد على حسابك قريب.');
        state.image = ''; el('preview').innerHTML = '';
      })
      .catch(function(e){ show('err', e.message || 'حصل خطأ'); })
      .then(function(){ btn.disabled = false; });
  });
})();