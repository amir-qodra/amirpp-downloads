# ++Amir — الخطوة الجاية

آخر تحديث: ٢٧ ديسمبر ٢٠٢٦، ١١:١٢ م

## مستني قرار من أمير
1. **اختيار اللوجو** من ٣ نسخ في /downloads/amir-logo/ (v1 سطر واحد، v2 ++ مرفوع قبل الاسم، v3 ++ متراكب). بعد الاختيار:
   - `bash desktop/test/apply-logo.sh /downloads/amir-logo/icon-1024.png /downloads/amir-logo/vX-transparent.png`
   - استبدال الاسم في الشاشات لو أمير طلب صورة اللوجو بدل النص.
2. **تطبيق الأندرويد**: الملف الحالي stub ١٢ كيلو — مفيش toolchain.

## جاهز للتنفيذ (بعد قرار اللوجو)
- بناء v1.0.12: `bash desktop/test/build-101.sh` (نسخة 1.0.12) → `up-kv-101.sh` → `gh-101.sh` → `POST /api/admin/app-release`.
- التأكد من /dl + sha256.

## حالة السيرفر
- Worker: https://messenger-campaigns.ameer-71694.workers.dev (آخر نشر ٢٧/١٢ ١١:١١ م)
- D1 فيه حساب واحد: **Amir** (owner=1, admin, unlimited).
- الإصدار المعلن في /api/version: 1.0.11 (لازم يتحدّث لـ 1.0.12 بعد بناء الـ ZIP).

## نواقص معروفة
- التحديث التلقائي متأكد من الكود فقط.
- محاكاة سحب واتساب في المتصفح (public/wa-mock.html) لسه متجربتش.
- أي إرسال حقيقي موقوف لحد موافقة أمير الصريحة.

## خطة عنوان الموقع (بانتظار موافقة أمير)
- Pages project: amir-pp-sender  ->  https://amir-pp-sender.pages.dev
- pages-proxy/_worker.js = بروكسي للـWorker الحالي (messenger-campaigns.ameer-71694.workers.dev)
- نشر: npx wrangler pages deploy pages-proxy --project-name amir-pp-sender
- في الوركر: تحويل 302 للصفحات (Accept: text/html + GET) للعنوان الجديد، مع استثناء /api /dl /updates /sw.js /manifest.json /assets
- تحديث: public/app.js و index.html لينكات التحميل + package.json publish url لـ1.0.16

## 1.0.18 — وصل الحملة بالإرسال الحقيقي (بانتظار موافقة أمير على التجربة على رقمه)
الحالة المؤكدة (28 ديسمبر 3:45 ص): مفيش رسالة حقيقية خرجت من البرنامج ولا مرة.
- src/engine.js = محاكاة (MODE='simulation'، deliver() عشوائي، مفيش اتصال بفيسبوك).
- DO اسمه CAMPAIGN_RUNNER هو اللي بيمشي الحملة ويستخدم المحاكاة.
- desktop/main.js بيعمل GET /api/campaigns للعرض بس (سطر ~159)؛ channel:send موجود (سطر ~705) ومحدش بيناديه.
- public/app.js مفيهوش أي نداء لـ amirppDesktop.channelSend.
خطة الوصلة:
1. DO: بدل المحاكاة، يعلّم العنصر الحالي pending في campaign_log وينتظر تقرير من الديسكتوب (أو يوقف ويخلي الديسكتوب يسحب).
2. endpoints جديدة: POST /api/campaigns/:id/next (يرجع العنصر/دفعة + النص) و POST /api/campaigns/:id/progress (يحدّث sent/failed/cursor و status='done' في الآخر).
3. desktop: loop — كل ما فيه حملة running، اسحب دفعة → amirppDesktop.channelSend → ابعت progress → تهدئة 45–180 ثانية.
4. app.js: زرار تشغيل الحملة ينادي amirppDesktop.campaignStart({id}) لما يكون جوه البرنامج.
5. اختبار حقيقي: حملة بعميل واحد = 01027755536، وشوف الرسالة وصلت.
