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
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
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

interface ControlPanelViewProps {
  links: ControlLinkSlot[];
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
  authToken,
  firebaseUser,
  onAuthenticated,
  onLogout,
  onLinksUpdated,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [draftLinks, setDraftLinks] = useState<ControlLinkSlot[]>(() =>
    sanitizeControlSlots(links)
  );
  const [isAuthorizingCloud, setIsAuthorizingCloud] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDraftLinks(sanitizeControlSlots(links));
  }, [links]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setLoginError('يرجى إدخال كلمة المرور أولاً.');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/control/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'كلمة المرور غير صحيحة.');
        return;
      }
      setPassword('');
      onAuthenticated(data.token);
    } catch {
      setLoginError('تعذر الاتصال بالخادم للتحقق من كلمة المرور.');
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
      setSaveMessage('تم الحفظ في قاعدة البيانات السحابية وستظهر الأيقونات الآن لجميع الطلاب فوراً.');
    } catch (err) {
      setSaveError(formatFirebaseErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  if (!authToken) {
    return (
      <div className="max-w-md mx-auto py-8 sm:py-12">
        <div className="glass-card rounded-2xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                قسم التحكم
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                أدخل كلمة المرور لفتح إعدادات الروابط والأيقونات
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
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
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="أدخل كلمة المرور"
                  className="w-full min-h-[46px] px-3.5 pl-11 rounded-xl glass-subtle border text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 flex items-center justify-center"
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
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="glass-card rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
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
          className="min-h-[40px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>قفل التحكم</span>
        </button>
      </div>

      {/* Firebase Cloud Admin Auth Status */}
      <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              firebaseUser
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'
            }`}
          >
            {firebaseUser ? <ShieldCheck className="w-5 h-5" /> : <Cloud className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              {firebaseUser
                ? `متصل بالحفظ السحابي (${firebaseUser.email ?? 'حساب المشرف'})`
                : 'توثيق حساب المشرف للنشر السحابي'}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              {firebaseUser
                ? 'أي تعديل تحفظه هنا سينعكس فوراً عند جميع الطلاب.'
                : 'سجّل الدخول بحساب Google المعتمد حتى يتم السماح بالكتابة في قاعدة البيانات للجميع.'}
            </p>
          </div>
        </div>

        {firebaseUser ? (
          <button
            type="button"
            onClick={() => void signOutControlAdmin()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            تبديل الحساب
          </button>
        ) : (
          <button
            type="button"
            disabled={isAuthorizingCloud}
            data-testid="control-google-signin-btn"
            onClick={() => void handleCloudSignIn()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isAuthorizingCloud ? 'جارٍ التوثيق...' : 'توثيق بحساب Google'}</span>
          </button>
        )}
      </div>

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
                      className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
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
                    className="w-full min-h-[42px] px-3 rounded-xl glass-subtle border text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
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
    </div>
  );
};
