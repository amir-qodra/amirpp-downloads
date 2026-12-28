// بيبني صفحة محاكاة بنفس شكل DOM قايمة واتساب (قايمة افتراضية بترندر جزء بس)
// بتشغّل نفس كود السحب الموجود في desktop/wa-scan.js — للتجربة بدون حساب واتساب حقيقي.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
let src = fs.readFileSync(path.join(root, 'desktop/wa-scan.js'), 'utf8');
src = src.replace(/module\.exports\s*=\s*\{[\s\S]*?\};\s*$/, 'window.WAScan = { ROUND_SNIPPET, OPEN_CHAT_SNIPPET, READ_CHAT_SNIPPET, CONTACT_PANEL_SNIPPET, READ_PANEL_PHONE_SNIPPET, CLOSE_PANEL_SNIPPET, classify, normalizeRow, mergeRound, shouldStop, summarize, toNotes, toCsv };');

const TOTAL = 120;
const chats = [];
for (let i = 0; i < TOTAL; i++) {
  const kind = i < 90 ? 'c.us' : i < 105 ? 'lid' : i < 115 ? 'g.us' : 'broadcast';
  const phone = '2010' + String(10000000 + i * 37).slice(0, 8);
  const id = kind === 'c.us' ? phone + '@c.us' : kind === 'lid' ? '9' + String(100000000000 + i) + '@lid' : '1203630' + i + '@' + kind;
  chats.push({
    id,
    name: kind === 'g.us' ? 'جروب عيلة ' + i : kind === 'broadcast' ? 'بث ' + i : i % 3 === 0 ? '' : 'عميل ' + i,
    snippet: i % 4 === 0 ? 'أنت: تمام، هبعتلك التفاصيل' : 'عايز أعرف سعر الباقة',
    time: i % 5 === 0 ? 'أمس' : '10:' + String(10 + (i % 50)).padStart(2, '0'),
    unread: i % 7 === 0 ? 1 : 0,
  });
}

const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>محاكاة قايمة واتساب — اختبار السحب</title>
<style>
body{margin:0;font-family:system-ui,Segoe UI,Arial;background:#f4f6f9;display:flex;gap:14px;padding:14px}
#pane-side{width:360px;height:620px;overflow-y:auto;background:#fff;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.08);position:relative}
#spacer{position:relative}
.row{position:absolute;left:0;right:0;height:64px;display:flex;align-items:center;gap:10px;padding:0 12px;border-bottom:1px solid #eef1f5;box-sizing:border-box;cursor:pointer}
.row .av{width:42px;height:42px;border-radius:50%;background:#dfe7f1;flex:0 0 auto}
.row .nm{font-weight:700;font-size:14px;color:#0f172a}
.row .sn{font-size:12.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px}
.row .tm{font-size:11px;color:#94a3b8;margin-inline-start:auto}
#out{flex:1;background:#fff;border-radius:10px;padding:14px;box-shadow:0 6px 20px rgba(0,0,0,.08);max-height:620px;overflow:auto}
button{background:#0b7a3e;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-weight:800;cursor:pointer;font-size:14px}
pre{font-size:12px;white-space:pre-wrap;line-height:1.7;margin:8px 0 0}
h3{margin:0 0 8px}
</style></head>
<body>
<div id="pane-side"><div id="spacer"></div></div>
<div id="out">
  <h3>محاكاة قايمة واتساب — نفس كود السحب</h3>
  <p style="font-size:13px;color:#475569">القايمة فيها ${TOTAL} محادثة، والـ DOM بيرندر 18 عنصر بس في أي لحظة (زي واتساب الحقيقي). السحب لازم يلف ويلقط الكل.</p>
  <button id="go">ابدأ المحاكاة</button>
  <pre id="log">جاهز.</pre>
</div>
<script>${src}</script>
<script>
const DATA = ${JSON.stringify(chats)};
const ROW_H = 64, WIN = 18;
const pane = document.getElementById('pane-side');
const spacer = document.getElementById('spacer');
spacer.style.height = (DATA.length * ROW_H) + 'px';
function render() {
  const top = pane.scrollTop;
  const first = Math.max(0, Math.floor(top / ROW_H) - 1);
  const last = Math.min(DATA.length, first + WIN);
  [...pane.querySelectorAll('.row')].forEach((n) => n.remove());
  for (let i = first; i < last; i++) {
    const c = DATA[i];
    const d = document.createElement('div');
    d.className = 'row';
    d.setAttribute('role', 'listitem');
    d.setAttribute('data-id', c.id);
    d.style.top = (i * ROW_H) + 'px';
    const title = c.name || c.id.split('@')[0];
    d.innerHTML = '<div class="av"></div><div><div class="nm" title="' + title + '">' + title + '</div>'
      + '<div class="sn">' + c.snippet + '</div></div><div class="tm">' + c.time + '</div>'
      + (c.unread ? '<span data-icon="unread-count">1</span>' : '');
    pane.appendChild(d);
  }
}
pane.addEventListener('scroll', render);
render();

document.getElementById('go').addEventListener('click', async () => {
  const log = document.getElementById('log');
  const map = new Map();
  let rounds = 0, idle = 0, stuck = 0, atTop = false, stop = '';
  const t0 = Date.now();
  while (!stop) {
    const r = eval(WAScan.ROUND_SNIPPET);
    rounds++;
    const added = WAScan.mergeRound(map, r);
    atTop = !!r.atTop;
    idle = added ? 0 : idle + 1;
    stuck = r.stuck ? stuck + 1 : 0;
    stop = WAScan.shouldStop({ rounds, idleRounds: idle, stuckRounds: stuck, atTop, maxRounds: 400 });
    await new Promise((res) => setTimeout(res, 60));
  }
  const s = WAScan.summarize(map, { rounds, stop });
  const notes = WAScan.toNotes(map, {});
  log.textContent = 'النتيجة:\\n' + JSON.stringify(s, null, 2)
    + '\\n\\nملاحظات جاهزة للحملة: ' + notes.length
    + '\\nأول ٣: ' + JSON.stringify(notes.slice(0, 3), null, 1)
    + '\\n\\nالوقت: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' ثانية';
});
</script>
</body></html>`;

fs.writeFileSync(path.join(root, 'public/wa-mock.html'), html);
console.log('wrote public/wa-mock.html', html.length, 'bytes');
