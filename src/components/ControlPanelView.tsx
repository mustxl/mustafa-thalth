import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteAnnouncementFromFirestore,
  publishAnnouncementToFirestore,
  saveControlLinksToFirestore,
  signInControlAdmin,
  signOutControlAdmin,
} from '../firebase';
import {
  CONTROL_SLOTS_COUNT,
  isSafeImageDataUrl,
  sanitizeControlSlots,
  sanitizeHttpUrl,
  type ControlLinkSlot,
} from '../utils/controlLinks';
import {
  ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
  sanitizeAnnouncementMessage,
  type ChannelAnnouncement,
} from '../utils/announcements';
import { triggerLightHaptic } from '../utils/haptics';

interface ControlPanelViewProps {
  links: ControlLinkSlot[];
  announcements?: ChannelAnnouncement[];
  authToken: string | null;
  firebaseUser: User | null;
  onAuthenticated: (token: string) => void;
  onLogout: () => void;
  onLinksUpdated: (links: ControlLinkSlot[]) => void;
}

async function compressIconToDataUrl(file: File): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('يرجى اختيار صورة بصيغة PNG أو JPG أو WebP أو GIF.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ملف الصورة تالف أو غير مدعوم.'));
    image.src = rawDataUrl;
  });

  const targetSize = 128;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر معالجة الصورة.');
  }

  const scale = Math.max(targetSize / img.naturalWidth, targetSize / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const offsetX = (targetSize - drawW) / 2;
  const offsetY = (targetSize - drawH) / 2;

  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  const pngDataUrl = canvas.toDataURL('image/png');
  if (!isSafeImageDataUrl(pngDataUrl)) {
    throw new Error('حجم الأيقونة بعد المعالجة كبير جداً. يرجى اختيار صورة أصغر.');
  }
  return pngDataUrl;
}

function formatFirebaseErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/unauthorized-domain')) {
    return `يرجى إضافة نطاق الموقع الحالي (${window.location.hostname}) إلى Authorized domains في إعدادات Authentication داخل Firebase Console.`;
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'المتصفح منع نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل دخول المشرف قبل إكمالها.';
  }
  if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
    return 'هذا الحساب غير مخوّل بالتعديل. يرجى تسجيل الدخول بحساب المشرف المعتمد.';
  }
  return 'تعذر حفظ التغييرات في السحابة. تحقق من الاتصال وحاول مرة أخرى.';
}

export const ControlPanelView: React.FC<ControlPanelViewProps> = ({
  links,
  announcements = [],
  authToken,
  firebaseUser,
  onAuthenticated,
  onLogout,
  onLinksUpdated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isGoogleAdminVerified, setIsGoogleAdminVerified] = useState(false);

  const [draftLinks, setDraftLinks] = useState<ControlLinkSlot[]>(() =>
    sanitizeControlSlots(links)
  );
  const [isAuthorizingCloud, setIsAuthorizingCloud] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [announcementText, setAnnouncementText] = useState('');
  const [isSendingAnnouncement, setIsSendingAnnouncement] = useState(false);
  const [announcementSuccess, setAnnouncementSuccess] = useState<string | null>(null);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);

  useEffect(() => {
    setDraftLinks(sanitizeControlSlots(links));
  }, [links]);

  useEffect(() => {
    let cancelled = false;
    if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
      setIsGoogleAdminVerified(false);
      return;
    }
    const verifyCloudAdmin = async () => {
      try {
        const res = await fetch('/api/control/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify-admin-email',
            email: firebaseUser.email,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authorized?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (res.ok && data.authorized) {
          setIsGoogleAdminVerified(true);
        } else {
          setIsGoogleAdminVerified(false);
          setSaveError(
            data.error || 'هذا الحساب غير مخوّل للدخول إلى قسم التحكم. تم تسجيل الخروج تلقائياً.'
          );
          await signOutControlAdmin();
        }
      } catch {
        if (!cancelled) {
          setIsGoogleAdminVerified(false);
        }
      }
    };
    void verifyCloudAdmin();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setLoginError('يرجى إدخال البريد الإلكتروني وكلمة المرور معاً.');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/control/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
        return;
      }
      setPassword('');
      triggerLightHaptic();
      onAuthenticated(data.token);
    } catch {
      setLoginError('تعذر الاتصال بالخادم للتحقق من بيانات المشرف.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleCloudSignIn = async () => {
    setSaveError(null);
    setSaveMessage(null);
    setIsAuthorizingCloud(true);
    try {
      await signInControlAdmin();
    } catch (err) {
      setSaveError(formatFirebaseErrorMessage(err));
    } finally {
      setIsAuthorizingCloud(false);
    }
  };

  const handleUrlChange = (idx: number, nextUrl: string) => {
    setSaveMessage(null);
    setSaveError(null);
    setDraftLinks((prev) =>
      prev.map((slot, i) => (i === idx ? { ...slot, url: nextUrl } : slot))
    );
  };

  const handleIconFileSelected = async (idx: number, file: File | null) => {
    if (!file) return;
    setSaveMessage(null);
    setSaveError(null);

    try {
      const iconDataUrl = await compressIconToDataUrl(file);
      setDraftLinks((prev) =>
        prev.map((slot, i) => (i === idx ? { ...slot, iconDataUrl } : slot))
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    }
  };

  const handleClearSlot = (idx: number) => {
    setSaveMessage(null);
    setSaveError(null);
    setDraftLinks((prev) =>
      prev.map((slot, i) => (i === idx ? { ...slot, url: '', iconDataUrl: '' } : slot))
    );
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setSaveMessage(null);
    setSaveError(null);

    const validated: ControlLinkSlot[] = [];
    for (let i = 0; i < CONTROL_SLOTS_COUNT; i++) {
      const slot = draftLinks[i] ?? { id: i + 1, url: '', iconDataUrl: '' };
      const cleanUrl = sanitizeHttpUrl(slot.url);
      if (cleanUrl === null) {
        setSaveError(
          `الرابط في الخانة ${i + 1} غير صالح. يرجى كتابة رابط صحيح يبدأ بـ https:// أو تركه فارغاً.`
        );
        return;
      }
      if (!isSafeImageDataUrl(slot.iconDataUrl)) {
        setSaveError(`صورة الأيقونة في الخانة ${i + 1} غير صالحة.`);
        return;
      }
      validated.push({
        id: i + 1,
        url: cleanUrl,
        iconDataUrl: slot.iconDataUrl,
      });
    }

    setIsSaving(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        activeUser = await signInControlAdmin();
      }
      const saved = await saveControlLinksToFirestore(validated, activeUser);
      setDraftLinks(saved);
      onLinksUpdated(saved);
      triggerLightHaptic();
      setSaveMessage('تم الحفظ في قاعدة البيانات السحابية وستظهر الأيقونات الآن لجميع الطلاب فوراً.');
    } catch (err) {
      setSaveError(formatFirebaseErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAnnouncementSuccess(null);
    setAnnouncementError(null);

    const clean = sanitizeAnnouncementMessage(announcementText);
    if (!clean) {
      setAnnouncementError('يرجى كتابة نص الإشعار أولاً قبل الضغط على إرسال.');
      return;
    }

    setIsSendingAnnouncement(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        activeUser = await signInControlAdmin();
      }
      await publishAnnouncementToFirestore(clean, activeUser);
      setAnnouncementText('');
      triggerLightHaptic();
      setAnnouncementSuccess(
        'تم إرسال الإشعار بنجاح، وسيظهر إشعار جديد في قسم الملزمة لجميع من يمتلك الرابط.'
      );
    } catch (err) {
      setAnnouncementError(formatFirebaseErrorMessage(err));
    } finally {
      setIsSendingAnnouncement(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!authToken) return;
    setAnnouncementSuccess(null);
    setAnnouncementError(null);
    setDeletingAnnouncementId(id);
    try {
      await deleteAnnouncementFromFirestore(id);
    } catch (err) {
      setAnnouncementError(formatFirebaseErrorMessage(err));
    } finally {
      setDeletingAnnouncementId(null);
    }
  };

  const aboutSection = (
    <section
      aria-label="من نحن"
      data-testid="control-about-us"
      className="glass-panel rounded-2xl p-5 sm:p-6 space-y-3"
    >
      <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
        من نحن
      </h2>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        منصة تعليمية ذكية من إعداد وتصميم الأستاذ مصطفى الأعرجي، صُممت خصيصاً لدعم طلاب الصف الثالث المتوسط في مادة الكيمياء وتسهيل مراجعتهم للامتحانات الشهرية والوزارية.
      </p>
      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        لطلب تصميم تطبيقات تعليمية مشابهة: تواصل معنا عبر الحسابات المدرجة في قسم الملزمة.
      </p>
      <p className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
        حقوق النشر: جميع الحقوق محفوظة © 2027.
      </p>
    </section>
  );

  if (!authToken) {
    return (
      <div className="max-w-md mx-auto py-6 sm:py-10 space-y-5">
        <div className="glass-panel rounded-2xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                قسم التحكم
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                خاص بالمشرف — أدخل البريد الإلكتروني وكلمة المرور للمتابعة
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="control-email-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                البريد الإلكتروني للمشرف
              </label>
              <div className="relative">
                <input
                  id="control-email-input"
                  data-testid="control-email-input"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="name@example.com"
                  className="w-full min-h-[46px] px-3.5 pl-11 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="control-password-input"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  id="control-password-input"
                  data-testid="control-password-input"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="أدخل كلمة المرور"
                  className="w-full min-h-[46px] px-3.5 pl-12 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 flex items-center justify-center"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200"
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              data-testid="control-login-submit"
              className="w-full min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{isLoggingIn ? 'جارٍ التحقق...' : 'دخول إلى التحكم'}</span>
            </button>
          </form>
        </div>

        {aboutSection}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            إعدادات قسم التحكم
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            أضف حتى 4 روابط مع أيقونة مخصصة لتُحفظ سحابياً وتظهر أعلى الملزمة لكل من يفتح الرابط
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>قفل التحكم</span>
        </button>
      </div>

      {/* Firebase Cloud Admin Auth Status */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              firebaseUser && isGoogleAdminVerified
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'
            }`}
          >
            {firebaseUser && isGoogleAdminVerified ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Cloud className="w-5 h-5" />
            )}
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              {firebaseUser && isGoogleAdminVerified
                ? `متصل بالحفظ السحابي (${firebaseUser.email ?? 'حساب المشرف'})`
                : 'إكمال المصادقة بحساب المشرف المعتمد'}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              {firebaseUser && isGoogleAdminVerified
                ? 'أي تعديل أو إشعار تنشره هنا سينعكس فوراً عند جميع الطلاب.'
                : 'يلزم توثيق حساب Google المعتمد للمشرف لفتح أدوات التعديل وإرسال الإشعارات.'}
            </p>
          </div>
        </div>

        {firebaseUser && isGoogleAdminVerified ? (
          <button
            type="button"
            onClick={() => void signOutControlAdmin()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            تبديل الحساب
          </button>
        ) : (
          <button
            type="button"
            disabled={isAuthorizingCloud}
            data-testid="control-google-signin-btn"
            onClick={() => void handleCloudSignIn()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isAuthorizingCloud ? 'جارٍ التوثيق...' : 'توثيق بحساب Google'}</span>
          </button>
        )}
      </div>

      {(!firebaseUser || !isGoogleAdminVerified) ? (
        <div className="space-y-4">
          {saveError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-3 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
            >
              {saveError}
            </div>
          )}
          {aboutSection}
        </div>
      ) : (
        <>
          <form onSubmit={handleSaveAll} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {draftLinks.map((slot, idx) => {
            const hasContent = Boolean(slot.url.trim() || slot.iconDataUrl);
            return (
              <div
                key={slot.id}
                data-testid={`control-slot-${slot.id}`}
                className="glass-card rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    المربع {slot.id}
                  </span>
                  {hasContent && (
                    <button
                      type="button"
                      onClick={() => handleClearSlot(idx)}
                      className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>مسح</span>
                    </button>
                  )}
                </div>

                {/* Preview + Image Upload */}
                <div className="flex items-center gap-3">
                  <div className="w-14 h-12 rounded-xl glass-subtle border border-white/70 dark:border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                    {slot.iconDataUrl ? (
                      <img
                        src={slot.iconDataUrl}
                        alt={`معاينة أيقونة ${slot.id}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Link2 className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <label className="flex-1 min-h-[44px] px-3 py-2 rounded-xl glass-icon-btn text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer flex items-center justify-center gap-2 transition-transform active:scale-[0.98]">
                    <ImagePlus className="w-4 h-4 shrink-0" />
                    <span>{slot.iconDataUrl ? 'تغيير صورة الأيقونة' : 'رفع صورة الأيقونة'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      data-testid={`control-slot-file-${slot.id}`}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handleIconFileSelected(idx, file);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* URL Input */}
                <div className="space-y-1">
                  <label
                    htmlFor={`control-url-${slot.id}`}
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    الرابط (URL)
                  </label>
                  <input
                    id={`control-url-${slot.id}`}
                    data-testid={`control-slot-url-${slot.id}`}
                    type="text"
                    dir="ltr"
                    value={slot.url}
                    onChange={(e) => handleUrlChange(idx, e.target.value)}
                    placeholder="https://t.me/..."
                    className="w-full min-h-[44px] px-3 rounded-xl glass-subtle border text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {saveError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-3 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
          >
            {saveError}
          </div>
        )}

        {saveMessage && (
          <div
            role="status"
            className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSaving}
          data-testid="control-save-btn"
          className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'جارٍ الحفظ والنشر...' : 'حفظ ونشر للجميع'}</span>
        </button>
      </form>

      {/* Broadcast Notifications Composer Section */}
      <section
        aria-label="إرسال إشعارات قناة الملزمة"
        className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              إرسال إشعارات للطلاب
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              اكتب الإشعار واضغط إرسال ليظهر عدّاد الإشعارات بجانب شعار الدردشة في قسم الملزمة لجميع الطلاب
            </p>
          </div>
        </div>

        <form onSubmit={handleSendAnnouncement} className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="control-announcement-input"
                className="text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                نص الإشعار
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {announcementText.length} / {ANNOUNCEMENT_MESSAGE_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="control-announcement-input"
              data-testid="control-announcement-input"
              rows={4}
              maxLength={ANNOUNCEMENT_MESSAGE_MAX_LENGTH}
              value={announcementText}
              onChange={(e) => {
                setAnnouncementText(e.target.value);
                setAnnouncementError(null);
                setAnnouncementSuccess(null);
              }}
              placeholder="اكتب التبليغ أو الإشعار هنا (مثال: تم إضافة ملخص الفصل الرابع أو موعد الامتحان غداً)..."
              className="w-full p-3.5 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
            />
          </div>

          {announcementError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
            >
              {announcementError}
            </div>
          )}

          {announcementSuccess && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{announcementSuccess}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSendingAnnouncement}
            data-testid="control-announcement-send"
            className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{isSendingAnnouncement ? 'جارٍ الإرسال...' : 'إرسال الإشعار'}</span>
          </button>
        </form>

        {announcements.length > 0 && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              الإشعارات المرسلة ({announcements.length})
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {[...announcements].reverse().map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl glass-subtle p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                      {item.message}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.createdAtMs
                        ? new Intl.DateTimeFormat('ar-IQ', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(item.createdAtMs))
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingAnnouncementId === item.id}
                    onClick={() => void handleDeleteAnnouncement(item.id)}
                    aria-label="حذف الإشعار"
                    className="min-h-[44px] min-w-[44px] rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {aboutSection}
    </>
      )}
    </div>
  );
};
