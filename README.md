# ملزمة الكيمياء الثالث المتوسط — الأستاذ مصطفى الأعرجي

تطبيق ويب تقدّمي (PWA) تفاعلي بواجهة عربية (`RTL`) مبني بـ React و Vite و Firebase، مع عارض صفحات ثلاثي الأبعاد، واختبارات نهاية كل صفحة، وقسم مسائل تفاعلي، ولوحة تحكم للمشرف، ومهيأ للنشر على **Vercel** من GitHub.

## التشغيل المحلي

```bash
npm install
npm run dev
```

## أوامر الفحص والبناء

- `npm run typecheck` — فحص أنواع TypeScript
- `npm run lint` — فحص قواعد Firestore و TypeScript
- `npm test` — تشغيل الاختبارات (37 اختباراً)
- `npm run build` — بناء نسخة الإنتاج (`dist/`)

## الخطوات اليدوية (Manual steps)

هذه الإعدادات تُضبط من خارج الكود في لوحات التحكم الخاصة بك:

### 1. متغيرات البيئة على Vercel
أضف المتغيرات التالية داخل **Vercel → Project → Settings → Environment Variables** (لا تضع القيم داخل الكود أو المستودع):
- `CONTROL_ADMIN_EMAIL` — البريد الإلكتروني المعتمد للمشرف في لوحة التحكم
- `CONTROL_PANEL_PASSWORD` — كلمة مرور دخول لوحة التحكم
- `CONTROL_SESSION_SECRET` — مفتاح سري عشوائي طويل لتوقيع جلسات المشرف (مطلوب في الإنتاج)
- `APP_URL` — (اختياري) رابط الموقع المنشور

### 2. إعداد Firebase Authentication و Authorized Domains
1. افتح **Firebase Console → Authentication → Settings → Authorized domains** وأضف نطاق موقعك على Vercel (مثل `mustafa-thalth.vercel.app`).
2. من **Authentication → Sign-in method** تأكد من تفعيل **Google** (و **Apple** إذا أردت تسجيل دخول أجهزة آبل).
3. اضبط اسم التطبيق المعروض للطلاب في **Firebase → Public-facing name** وفي **Google Cloud → Google Auth Platform → Branding**.
4. تأكد أن حالة شاشة موافقة OAuth هي **In production**.

### 3. قواعد Firestore
تأكد من نشر أحدث نسخة من `firestore.rules` على قاعدة البيانات عند أي تعديل مستقبلي.

### 4. النشر عبر GitHub → Vercel
بعد رفع التعديلات إلى فرع `main` على GitHub يقوم Vercel تلقائياً بتثبيت الحزم (`npm install`) وبناء مجلد `dist/` مع دوال الخادم تحت `/api`.
