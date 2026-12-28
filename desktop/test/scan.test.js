// اختبار منطق السحب بدون واتساب حقيقي: قايمة افتراضية + لفات ناقصة (زي القايمة اللي بترندر جزء بس)
const wa = require('../wa-scan');

let fail = 0;
const ok = (cond, name, extra) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  if (!cond) fail++;
};

// ١) تصنيف المحادثات
ok(wa.classify('201012345678@c.us').kind === 'phone', 'رقم عادي = phone');
ok(wa.classify('201012345678@c.us').phone === '201012345678', 'الرقم بيتقرأ صح');
ok(wa.classify('120363000000000000@g.us').kind === 'group', 'جروب = group');
ok(wa.classify('999999999999@lid').kind === 'hidden', '@lid = رقم مخفي');
ok(wa.classify('status@broadcast').kind === 'broadcast', 'بث = broadcast');

// ٢) لفات زي القايمة الافتراضية: كل لفة بترجع جزء، وفيه تكرار
const rounds = [
  { rows: [
    { id: '201000000001@c.us', name: 'أحمد', snippet: 'عايز سعر', time: '10:20', unread: 1 },
    { id: '201000000002@c.us', name: '', snippet: 'تمام', time: 'أمس' },
    { id: '120363000000000000@g.us', name: 'جروب العيلة', snippet: 'رسالة' },
  ], atTop: false, stuck: false },
  { rows: [
    { id: '201000000002@c.us', name: 'منى', snippet: 'تمام', time: 'أمس' },
    { id: '999999999999@lid', name: 'محمود', snippet: 'السلام عليكم', time: 'اليوم' },
  ], atTop: true, stuck: false },
  { rows: [ { id: '999999999999@lid', name: 'محمود', snippet: 'السلام عليكم', time: 'اليوم' } ], atTop: true, stuck: true },
  { rows: [ { id: '999999999999@lid', name: 'محمود', snippet: 'السلام عليكم', time: 'اليوم' } ], atTop: true, stuck: true },
  { rows: [ { id: '999999999999@lid', name: 'محمود', snippet: 'السلام عليكم', time: 'اليوم' } ], atTop: true, stuck: true },
];

const map = new Map();
let idle = 0, stuck = 0, stop = '', n = 0;
for (const r of rounds) {
  n++;
  const added = wa.mergeRound(map, r);
  idle = added ? 0 : idle + 1;
  stuck = r.stuck ? stuck + 1 : 0;
  stop = wa.shouldStop({ rounds: n, idleRounds: idle, stuckRounds: stuck, atTop: r.atTop, maxRounds: 400 });
}
ok(map.size === 4, 'المحادثات اتجمعت مرة واحدة لكل واحدة (مفيش تكرار)', 'size=' + map.size);
ok(stop === 'done', 'الوقف بيحصل بعد ٣ لفات من غير جديد عند أول القايمة', 'stop=' + stop);
ok(map.get('201000000002@c.us').name === 'منى', 'الاسم الفاضي بيتكمّل من لفة تانية');

const s = wa.summarize(map);
ok(s.people === 3, 'الأشخاص = ٣ (بدون الجروب)', JSON.stringify(s));
ok(s.withPhone === 2 && s.hidden === 1, 'رقمين ظاهرين وواحد مخفي');
ok(s.phoneRatio === 67, 'نسبة الأرقام الظاهرة ٦٧٪');

// ٣) التحويل لملاحظات + استبعاد المخفي افتراضيًا
const notes = wa.toNotes(map, {});
ok(notes.length === 2, 'ملاحظتين بس (المخفي مستبعد افتراضيًا)');
ok(notes.every((x) => x.phone && x.channel === 'whatsapp'), 'كل ملاحظة ليها رقم وقناة واتساب');
const withHidden = wa.toNotes(map, { deep: { '999999999999@lid': { phone: '201000000009', msgCount: 12 } }, includeHidden: true });
ok(withHidden.length === 3, 'لما نحل الرقم المخفي من بيانات جهة الاتصال يبقى ٣');
ok(withHidden.find((x) => x.phone === '201000000009').msgCount === 12, 'عدد الرسايل بيتحفظ');

// ٤) CSV
const csv = wa.toCsv(notes);
ok(csv.startsWith('\ufeff'), 'CSV فيه BOM عشان الإكسل يقرأ العربي');
ok(csv.split('\r\n').length === 3, 'CSV فيه صف عنوان + صفين');

// ٥) ٣٠٠ محادثة في ٢٠ لفة (اختبار حمل)
const big = new Map();
for (let i = 0; i < 20; i++) {
  const rows = [];
  for (let j = 0; j < 18; j++) {
    const k = i * 15 + j;
    rows.push({ id: '2010' + String(10000000 + k) + '@c.us', name: 'عميل ' + k, snippet: 'هاي', time: '10:00' });
  }
  wa.mergeRound(big, { rows });
}
const bs = wa.summarize(big);
ok(bs.conversations === 303, 'جمع ٣٠٣ محادثة من لفات متداخلة', JSON.stringify({ c: bs.conversations }));

console.log(fail ? '\n' + fail + ' FAILED' : '\nALL PASS');
process.exit(fail ? 1 : 0);
