/* نسبة تحميل حقيقية لملفات البرنامج (ZIP / EXE / APK) */
(function () {
  var box, fill, pctEl, metaEl, nameEl, noteEl, ctrl = null, running = false, t0 = 0, got = 0, total = 0;

  function mb(b) { return (b / 1048576).toFixed(1); }
  function secs(s) {
    if (!isFinite(s) || s <= 0) return '';
    if (s < 60) return Math.ceil(s) + ' ثانية';
    var m = Math.floor(s / 60), r = Math.ceil(s % 60);
    return m + ' دقيقة' + (r ? ' و' + r + ' ثانية' : '');
  }

  function grab() {
    box = document.getElementById('dlprog');
    if (!box) return false;
    fill = box.querySelector('.dlp-fill');
    pctEl = box.querySelector('.dlp-pct');
    metaEl = box.querySelector('.dlp-meta');
    nameEl = box.querySelector('.dlp-name');
    noteEl = box.querySelector('.dlp-note');
    var c = box.querySelector('.dlp-cancel');
    if (c) c.addEventListener('click', function () { if (ctrl) { try { ctrl.abort(); } catch (e) {} } });
    return true;
  }

  function open(name) {
    if (!grab()) return;
    box.classList.remove('hidden');
    nameEl.textContent = name;
    pctEl.textContent = '0%';
    fill.style.width = '0%';
    metaEl.textContent = 'بيبدأ…';
    noteEl.textContent = '';
    noteEl.classList.add('hidden');
  }
  function close() { if (box) box.classList.add('hidden'); running = false; }

  function paint() {
    var elapsed = (Date.now() - t0) / 1000;
    var speed = elapsed > 0.3 ? got / elapsed : 0;
    var p = total ? Math.min(100, Math.round((got / total) * 1000) / 10) : null;
    if (p === null) {
      pctEl.textContent = mb(got) + ' ميجا';
      fill.style.width = '35%';
    } else {
      pctEl.textContent = (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%';
      fill.style.width = p + '%';
    }
    var parts = [];
    if (total) parts.push(mb(got) + ' من ' + mb(total) + ' ميجا');
    else parts.push(mb(got) + ' ميجا');
    if (speed > 0) parts.push(mb(speed) + ' ميجا/ث');
    if (total && speed > 0) parts.push('باقي ' + secs((total - got) / speed));
    metaEl.textContent = parts.join(' · ');
  }

  function done() {
    pctEl.textContent = '100%';
    fill.style.width = '100%';
    metaEl.textContent = mb(got) + ' ميجا · خلص التحميل';
    noteEl.textContent = 'لو المتصفح سأل: اختار «Keep / احتفظ». ولو ويندوز عرض تحذير: More info ثم Run anyway.';
    noteEl.classList.remove('hidden');
    running = false;
  }

  function fallback(url) {
    close();
    var a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }


  /* حفظ على الديسك أول بأول (بدل تجميع الملف في الرام) */
  function openSink(name) {
    if (!window.showSaveFilePicker) return Promise.resolve(null);
    try {
      return window.showSaveFilePicker({ suggestedName: name }).then(function (h) { return h.createWritable(); }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  function startStream(url, name) {
    if (running) return;
    if (!window.fetch || !window.ReadableStream || !window.AbortController) { fallback(url); return; }
    openSink(name).then(function (writable) {
      if (!writable) { startBuffered(url, name); return; }
      var ac = new AbortController();
      ctrl = ac; running = true; t0 = Date.now(); got = 0; total = 0;
      open(name);
      fetch(url, { signal: ac.signal, credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          if (r.url && r.url.indexOf(location.origin) !== 0) { running = false; try { writable.abort(); } catch (e) {} fallback(url); return null; }
          total = parseInt(r.headers.get('content-length') || r.headers.get('x-amirpp-size') || '0', 10) || 0;
          var reader = r.body.getReader();
          function pump() {
            return reader.read().then(function (res) {
              if (res.done) return writable.close();
              got += res.value.length;
              paint();
              return writable.write(res.value).then(pump);
            });
          }
          return pump().then(done);
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') {
            try { writable.abort(); } catch (e) {}
            if (box) { pctEl.textContent = 'اتلغى'; metaEl.textContent = 'التحميل اتوقف'; noteEl.classList.add('hidden'); }
            running = false;
            return;
          }
          try { writable.abort(); } catch (e) {}
          running = false;
          startBuffered(url, name);
        });
    });
  }

  function startBuffered(url, name) {
    if (running) return;
    if (!window.fetch || !window.ReadableStream || !window.AbortController) { fallback(url); return; }
    var ac = new AbortController();
    ctrl = ac;
    running = true;
    t0 = Date.now(); got = 0; total = 0;
    open(name);
    fetch(url, { signal: ac.signal, credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        if (r.url && r.url.indexOf(location.origin) !== 0) { running = false; fallback(url); return null; }
        total = parseInt(r.headers.get('content-length') || r.headers.get('x-amirpp-size') || '0', 10) || 0;
        var reader = r.body.getReader();
        var chunks = [];
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) return chunks;
            chunks.push(res.value);
            got += res.value.length;
            paint();
            return pump();
          });
        }
        return pump().then(function (all) {
          var blob = new Blob(all, { type: 'application/octet-stream' });
          var u = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = u; a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(u); }, 120000);
          done();
        });
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') {
          if (box) {
            pctEl.textContent = 'اتلغى';
            metaEl.textContent = 'التحميل اتوقف';
            noteEl.classList.add('hidden');
          }
          running = false;
          return;
        }
        running = false;
        fallback(url);
      });
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="/dl/"]') : null;
    if (!a) return;
    if (!document.getElementById('dlprog')) return;
    if (a.getAttribute('data-noprogress') === '1') return;
    e.preventDefault();
    var name = a.getAttribute('download') || a.getAttribute('href').split('/').pop() || 'download';
    startBuffered(a.getAttribute('href'), name);
  }, true);
})();

/* ---------- اللغة (عربي / English) ---------- */
(function () {
  function apply(lang) {
    var ar = lang !== 'en';
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    var nodes = document.querySelectorAll('[data-ar]');
    for (var i = 0; i < nodes.length; i++) {
      var v = nodes[i].getAttribute(ar ? 'data-ar' : 'data-en');
      if (v) nodes[i].textContent = v;
    }
    var ba = document.getElementById('lang-ar'), be = document.getElementById('lang-en');
    if (ba) ba.classList.toggle('on', ar);
    if (be) be.classList.toggle('on', !ar);
    try { localStorage.setItem('amirpp_dl_lang', ar ? 'ar' : 'en'); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#lang-ar, #lang-en') : null;
    if (!b) return;
    apply(b.id === 'lang-en' ? 'en' : 'ar');
  });
  var saved = 'ar';
  try { saved = localStorage.getItem('amirpp_dl_lang') || 'ar'; } catch (e) { saved = 'ar'; }
  if (saved === 'en') apply('en');
})();

/* ---------- فتح/قفل الخطوات ---------- */
document.addEventListener('click', function (e) {
  var b = e.target && e.target.closest ? e.target.closest('.js-steps') : null;
  if (!b) return;
  var card = b.closest('.plat');
  if (!card) return;
  var st = card.querySelector('.psteps');
  if (!st) return;
  st.classList.toggle('hidden');
});
