(function(){
  var state = { owner:false, loggedIn:false, packages:[], cur:(new URLSearchParams(location.search)).get('cur') || '' };
  function el(id){return document.getElementById(id)}
  function money(n){return Number(n).toLocaleString('en-US')}
  function isPremium(p){ return Number(p.count) <= 0 || Number(p.count) >= 20000; }
  function sortPkgs(list){
    return (list || []).slice().sort(function(a, b){
      var ca = Number(a.count) <= 0 ? Infinity : Number(a.count);
      var cb = Number(b.count) <= 0 ? Infinity : Number(b.count);
      return ca - cb;
    });
  }

  function cardHtml(p){
    var unlimited = Number(p.count) <= 0;
    var top = isPremium(p);
    var title = unlimited ? '∞ لا نهائي' : money(p.count);
    var days = Number(p.days) || (unlimited ? 365 : 30);
    var sub = unlimited ? 'رسالة — كل القنوات · اشتراك سنوي' : ('رسالة · صلاحية ' + days + ' يوم');
    var pencil = state.owner ? '<button type="button" class="pe-pencil" data-i="' + state.packages.indexOf(p) + '" title="تعديل السعر">✏️</button>' : '';
    var price = '<div class="pkg-price">' + money(p.discountPrice || p.price) + ' ج.م' +
      (p.discountPrice ? '<s>' + money(p.price) + ' ج.م</s>' : '') +
      (unlimited ? '<span class="pkg-tag">سنوي</span>' : '') + pencil + '</div>';
    var badge = top ? '<div class="premium-badge">★ بريميوم</div>' : '';
    var idx = state.packages.indexOf(p);
    var isCur = !!(state.cur && state.cur === p.id);
    var editor = state.owner
      ? '<div class="pkg-edit">' +
          '<label>السعر <input type="number" class="pe-price" data-i="' + idx + '" value="' + Number(p.price || 0) + '"></label>' +
          '<label>المدة (يوم) <input type="number" class="pe-days" data-i="' + idx + '" value="' + (Number(p.days) || (unlimited ? 365 : 30)) + '"></label>' +
          '<button type="button" class="pe-save" data-i="' + idx + '">حفظ</button>' +
          '<span class="pe-st" data-i="' + idx + '"></span>' +
        '</div>'
      : '';
    var action = isCur
      ? '<div class="cur-note">✔ باقتك الحالية</div>'
      : (state.owner
      ? '<div class="owned">✔ متاح لك تلقائيًا — حساب مالك</div>'
      : '<a class="btn ' + (top ? 'vip' : 'primary') + ' block" href="/checkout?pkg=' + encodeURIComponent(p.id) + '">اشتري</a>');
    return '<div class="card' + (top ? ' premium' : '') + (isCur ? ' current' : '') + '">' + (isCur ? '<div class="cur-badge">باقتك الحالية</div>' : '') + badge +
      '<div class="pkg-count">' + title + '</div>' +
      '<div class="pkg-sub">' + sub + '</div>' + price +
      '<div class="pkg-actions">' + action + '</div>' + editor +
    '</div>';
  }

  function render(){
    var premium = state.packages.filter(isPremium);
    var normal = state.packages.filter(function(p){ return !isPremium(p); });
    el('pkgs').innerHTML = normal.map(cardHtml).join('') || '<div class="card">مفيش باقات صغيرة.</div>';
    el('pkgs-premium').innerHTML = premium.map(cardHtml).join('') || '';
    var cn = el('cnt-normal'), cp = el('cnt-premium');
    if (cn) cn.textContent = normal.length + ' باقة';
    if (cp) cp.textContent = premium.length ? premium.length + ' باقة مميزة' : '';
    if (!premium.length) {
      var head = el('pkgs-premium').previousElementSibling;
      if (head) head.style.display = 'none';
    }
    renderDiscountBox();
    wirePriceEditors();
    wirePencils();
    var oc = el('owner-card');
    if (oc && state.owner) oc.style.display = 'block';
    var cta = el('cta-buy');
    if (cta && state.owner) {
      cta.outerHTML = '<div class="owner-card" style="display:block"><div class="oc-top"><div class="crown">👑</div><div><b>مش محتاج تشتري</b><div class="oc-sub">حسابك مالك — الرسائل غير محدودة مدى الحياة على كل القنوات.</div></div></div></div>';
    }
    if (state.owner) {
      var b = el('banner'); if (b) b.style.display = 'none';
      var sub = document.querySelector('.sub');
      if (sub) sub.innerHTML = 'أنت داخل بحساب <b>المالك</b> — الباقات معروضة للمراجعة بس، ومش محتاج تشتري حاجة.';
    }
  }

  function renderDiscountBox(){
    var box = el('owner-discount');
    if (!box) return;
    if (!state.owner) { box.innerHTML = ''; return; }
    var d = state.discount || {};
    box.innerHTML = '<div class="disc-box">' +
      '<h3>العروض والخصومات</h3>' +
      '<p>الخصم بيتطبق على كل الباقات لما يكون مفعّل، والسعر النهائي هو اللي المستخدم بيشوفه ويدفعع. لو خلّيته مقفول، الأسعار الرسمية هي اللي بتظهر.</p>' +
      '<div class="disc-row">' +
        '<label>نسبة الخصم %<input type="number" id="disc-percent" min="0" max="90" value="' + (Number(d.percent) || 0) + '"></label>' +
        '<label>تاريخ الانتهاء<input type="date" id="disc-ends" value="' + String(d.endsAt || '').slice(0, 10) + '"></label>' +
        '<label style="flex-direction:row;align-items:center;gap:7px">مفعّل<input type="checkbox" id="disc-active"' + (d.active ? ' checked' : '') + '></label>' +
        '<button type="button" class="disc-save" id="disc-save">حفظ العرض</button>' +
        '<span class="disc-st" id="disc-st"></span>' +
      '</div></div>';
    var btn = el('disc-save');
    if (btn) btn.onclick = function(){
      var st = el('disc-st');
      btn.disabled = true;
      if (st) { st.textContent = 'جاري الحفظ…'; st.className = 'disc-st'; }
      fetch('/api/admin/price-discount', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          percent: Number(el('disc-percent') && el('disc-percent').value),
          endsAt: (el('disc-ends') && el('disc-ends').value) || '',
          active: !!(el('disc-active') && el('disc-active').checked),
        }),
      }).then(function(r){ return r.json(); }).then(function(res){
        btn.disabled = false;
        if (res && res.ok) {
          if (st) { st.textContent = '✔ اتحفظ'; st.className = 'disc-st ok'; }
          loadPlans().then(function(){ render(); });
        } else if (st) { st.textContent = (res && res.error) || 'مش قادر أحفظ'; st.className = 'disc-st err'; }
      }).catch(function(){ btn.disabled = false; if (st) { st.textContent = 'مش قادر أحفظ'; st.className = 'disc-st err'; } });
    };
  }

  function wirePencils(){
    var btns = document.querySelectorAll('.pe-pencil');
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function(ev){
        if (ev && ev.preventDefault) ev.preventDefault();
        var idx = Number(this.getAttribute('data-i'));
        var pkg = state.packages[idx];
        if (!pkg) return;
        var priceDiv = this.parentNode;
        var old = priceDiv.parentNode.querySelector('.pe-inline');
        if (old) { old.parentNode.removeChild(old); return; }
        var box = document.createElement('div');
        box.className = 'pe-inline';
        box.innerHTML = '<input type="number" class="pe-inline-input" value="' + Number(pkg.price || 0) + '">' +
          '<button type="button" class="pe-inline-save">حفظ</button>' +
          '<button type="button" class="pe-inline-cancel">إلغاء</button>' +
          '<span class="pe-st"></span>';
        priceDiv.parentNode.insertBefore(box, priceDiv.nextSibling);
        var inp = box.querySelector('.pe-inline-input');
        var st = box.querySelector('.pe-st');
        inp.focus();
        inp.select();
        box.querySelector('.pe-inline-cancel').onclick = function(){ box.parentNode.removeChild(box); };
        box.querySelector('.pe-inline-save').onclick = function(){
          var val = Number(inp.value);
          if (!(val > 0)) { st.textContent = 'السعر لازم أكبر من صفر'; st.className = 'pe-st err'; return; }
          st.textContent = 'جاري الحفظ…';
          st.className = 'pe-st';
          fetch('/api/admin/price-row', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ index: idx, count: pkg.count, price: val, days: Number(pkg.days) || undefined, label: pkg.label }),
          }).then(function(r){ return r.json(); }).then(function(d){
            if (d && d.ok) {
              st.textContent = '✔ اتحفظ';
              st.className = 'pe-st ok';
              state.packages = d.packages || state.packages;
              setTimeout(function(){ render(); }, 800);
            } else {
              st.textContent = (d && d.error) || 'مش قادر أحفظ';
              st.className = 'pe-st err';
            }
          }).catch(function(){ st.textContent = 'مش قادر أحفظ'; st.className = 'pe-st err'; });
        };
      };
    }
  }

  function wirePriceEditors(){
    var btns = document.querySelectorAll('.pe-save');
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function(){
        var idx = Number(this.getAttribute('data-i'));
        var pkg = state.packages[idx];
        if (!pkg) return;
        var priceEl = document.querySelector('.pe-price[data-i="' + idx + '"]');
        var daysEl = document.querySelector('.pe-days[data-i="' + idx + '"]');
        var st = document.querySelector('.pe-st[data-i="' + idx + '"]');
        var btn = this;
        btn.disabled = true;
        if (st) { st.textContent = 'جاري الحفظ…'; st.className = 'pe-st'; }
        fetch('/api/admin/price-row', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            index: idx,
            count: pkg.count,
            price: Number(priceEl && priceEl.value),
            days: Number(daysEl && daysEl.value),
            label: pkg.label,
          }),
        }).then(function(r){ return r.json(); }).then(function(d){
          btn.disabled = false;
          if (d && d.ok) {
            if (st) { st.textContent = '✔ اتحفظ'; st.className = 'pe-st ok'; }
            state.packages = d.packages || state.packages;
      state.discount = d.discount || { active: false, percent: 0, endsAt: '' };
            setTimeout(function(){ render(); }, 900);
          } else {
            if (st) { st.textContent = (d && d.error) || 'مش قادر أحفظ'; st.className = 'pe-st err'; }
          }
        }).catch(function(){
          btn.disabled = false;
          if (st) { st.textContent = 'مش قادر أحفظ'; st.className = 'pe-st err'; }
        });
      };
    }
  }

  function loadPlans(){
    return fetch('/api/plans').then(function(r){return r.json()}).then(function(d){
      state.packages = sortPkgs(d.packages);
      state.discount = d.discount || { active: false, percent: 0, endsAt: '' };
      var banner = el('banner');
      if (banner && d.discount && d.discount.active) {
        banner.style.display = 'flex';
        banner.textContent = '🎉 خصم ' + (Number(d.discount.percent) || 0) + '٪ على كل الباقات';
      } else if (banner) {
        banner.style.display = 'none';
      }
    });
  }

  function loadMe(){
    return fetch('/api/me').then(function(r){ if (!r.ok) throw 0; return r.json(); }).then(function(d){
      var u = d.user || {};
      state.loggedIn = true;
      state.owner = !!(u.owner || u.role === 'admin');
      var nav = document.getElementById('nav-account');
      if (nav) { nav.textContent = 'رجوع للبرنامج'; nav.href = '/'; }
    }).catch(function(){ state.loggedIn = false; state.owner = false; });
  }

  loadMe().then(loadPlans).then(render).catch(function(){
    el('pkgs').innerHTML = '<div class="card">مش قادر أجيب الأسعار دلوقتي. حدّث الصفحة.</div>';
  });
})();
