// Amir++ Sender Campaigns — محاكاة التسليم على السيرفر.
// نقطة الاستبدال الوحيدة: لما نيجي للتنفيذ الحقيقي (جلسة متصفح / API الصفحة) بنغيّر الدالة دي بس.

export async function deliver(contact, message) {
  // مفيش أي اتصال بفيسبوك هنا. نتيجة عشوائية واقعية للمحاكاة.
  if (!message || !String(message.text || '').trim()) return { status: 'failed', note: 'نص فاضي' };
  const roll = Math.random();
  if (roll < 0.04) return { status: 'failed', note: 'تعذر التسليم (محاكاة)' };
  return { status: 'failed', note: 'الإرسال الحقيقي بيتم من البرنامج — المحاكاة اتقفلت' };
}

export const MODE = 'desktop'; // الإرسال الحقيقي بقى من البرنامج (desktop/main.js) — مفيش محاكاة
