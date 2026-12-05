import React, { useState } from 'react';
import { BookOpen, FlaskConical, ShieldCheck } from 'lucide-react';
import {
  formatStudentAuthError,
  signInWithAppleUser,
  signInWithGoogleUser,
} from '../firebase';
import { triggerLightHaptic } from '../utils/haptics';

export const AuthGateView: React.FC = () => {
  const [signingInProvider, setSigningInProvider] = useState<'google' | 'apple' | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  const handleSignIn = async (provider: 'google' | 'apple') => {
    setAuthError(null);
    setSigningInProvider(provider);
    triggerLightHaptic();
    try {
      if (provider === 'google') {
        await signInWithGoogleUser();
      } else {
        await signInWithAppleUser();
      }
      triggerLightHaptic();
    } catch (err) {
      setAuthError(formatStudentAuthError(err));
    } finally {
      setSigningInProvider(null);
    }
  };

  return (
    <div
      dir="rtl"
      data-testid="student-auth-gate"
      className="flex-1 min-h-dvh w-full flex flex-col justify-center px-4 py-6 sm:px-6 lg:px-10"
    >
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Visual Cover Showcase */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center gap-3">
          {!coverFailed ? (
            <div className="w-full max-w-[270px] sm:max-w-[300px] lg:max-w-full aspect-[3/4] rounded-xl overflow-hidden border border-white/75 dark:border-white/15 bg-white shadow-md">
              <img
                src="/assets/aistudio/image_dd4c1d1d.png"
                alt="غلاف ملزمة الكيمياء للصف الثالث المتوسط — الأستاذ مصطفى الأعرجي"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setCoverFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="w-full max-w-[270px] aspect-[3/4] rounded-xl glass-subtle flex flex-col items-center justify-center p-6 text-center gap-3">
              <div className="w-14 h-14 rounded-2xl theme-badge-soft flex items-center justify-center">
                <FlaskConical className="w-7 h-7" />
              </div>
              <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                ملزمة الكيمياء للصف الثالث المتوسط
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                إعداد وتصميم الأستاذ مصطفى الأعرجي
              </p>
            </div>
          )}
        </div>

        {/* Registration & Sign-In Card */}
        <section
          aria-label="التسجيل أو تسجيل الدخول إلى ملزمة الكيمياء للصف الثالث المتوسط"
          className="lg:col-span-7 glass-panel rounded-2xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs sm:text-sm font-bold theme-text-accent">
                التسجيل أو تسجيل الدخول
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 leading-snug text-balance">
                ملزمة الكيمياء للصف الثالث المتوسط
              </h1>
              <p className="font-display text-sm sm:text-base font-bold text-slate-700 dark:text-slate-200">
                إعداد وتصميم الأستاذ مصطفى الأعرجي
              </p>
            </div>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              سجّل دخولك عبر حساب Google أو حساب Apple لفتح صفحات الملزمة التفاعلية، متابعة أسئلتها الوزارية، واستخدام المختبر العلمي.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 theme-text-accent shrink-0" />
                <span>جميع فصول الملزمة</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 theme-text-accent shrink-0" />
                <span>المختبر التفاعلي</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 theme-text-accent shrink-0" />
                <span>دخول سريع وآمن</span>
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={signingInProvider !== null}
              data-testid="gate-google-signin"
              onClick={() => void handleSignIn('google')}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl glass-icon-btn text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center justify-center gap-3 transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.18-2.02H12z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 4.96-.9 6.61-2.43l-3.3-2.56c-.9.6-2.06.96-3.31.96-2.54 0-4.7-1.72-5.47-4.03H3.12v2.64C4.76 19.83 8.12 22 12 22z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.53 13.94A5.98 5.98 0 0 1 6.22 12c0-.67.11-1.32.31-1.94V7.42H3.12A9.97 9.97 0 0 0 2 12c0 1.61.39 3.14 1.12 4.58l3.41-2.64z"
                />
                <path
                  fill="#4285F4"
                  d="M12 6.03c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.02 14.7 2 12 2 8.12 2 4.76 4.17 3.12 7.42l3.41 2.64c.77-2.31 2.93-4.03 5.47-4.03z"
                />
              </svg>
              <span>
                {signingInProvider === 'google'
                  ? 'جارٍ تسجيل الدخول بحساب Google...'
                  : 'التسجيل أو الدخول بحساب Google'}
              </span>
            </button>

            <button
              type="button"
              disabled={signingInProvider !== null}
              data-testid="gate-apple-signin"
              onClick={() => void handleSignIn('apple')}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-sm sm:text-base font-bold flex items-center justify-center gap-3 shadow-sm transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
            >
              <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
              </svg>
              <span>
                {signingInProvider === 'apple'
                  ? 'جارٍ تسجيل الدخول بحساب Apple...'
                  : 'التسجيل أو الدخول بحساب Apple'}
              </span>
            </button>

            {authError && (
              <div
                role="alert"
                data-testid="gate-auth-error"
                className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-4 py-3 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200"
              >
                {authError}
              </div>
            )}
          </div>

          <p className="pt-3 border-t border-slate-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            جميع الحقوق محفوظة للأستاذ مصطفى الأعرجي © 2027
          </p>
        </section>
      </div>
    </div>
  );
};
