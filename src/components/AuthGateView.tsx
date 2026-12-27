import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  formatStudentAuthError,
  signInWithAppleUser,
  signInWithGoogleUser,
} from '../firebase';
import {
  PURCHASE_CODE_WHATSAPP_URL,
  captureAccessCodeFromUrl,
  formatCodeLockoutMessage,
  getCodeAttemptLockoutState,
  isValidAccessCodeFormat,
  normalizeAccessCode,
  recordFailedCodeAttempt,
  setPendingSessionCode,
  type CodeAttemptLockoutState,
} from '../utils/accessCodes';
import { triggerLightHaptic } from '../utils/haptics';

interface AuthGateViewProps {
  pendingCode?: string | null;
  onPendingCodeChange?: (nextCode: string | null) => void;
  signedInUser?: User | null;
  accessErrorMessage?: string | null;
  isVerifyingAccess?: boolean;
  onVerifyWithCode?: (codeOverride?: string | null) => void;
  onSkipCode?: () => void;
  onSignOutUser?: () => Promise<void> | void;
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  pendingCode: controlledPendingCode,
  onPendingCodeChange,
  signedInUser = null,
  accessErrorMessage = null,
  isVerifyingAccess = false,
  onVerifyWithCode,
  onSkipCode,
  onSignOutUser,
}) => {
  const [signingInProvider, setSigningInProvider] = useState<'google' | 'apple' | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const isMountedRef = useRef(true);
  const [localCodeInput, setLocalCodeInput] = useState<string>(() => {
    if (controlledPendingCode) return controlledPendingCode;
    return captureAccessCodeFromUrl() ?? '';
  });
  const [lockoutState, setLockoutState] = useState<CodeAttemptLockoutState>(() =>
    getCodeAttemptLockoutState(signedInUser?.uid)
  );

  useEffect(() => {
    isMountedRef.current = true;
    const img = coverImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setCoverLoaded(true);
    }
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof controlledPendingCode === 'string') {
      setLocalCodeInput(controlledPendingCode);
    } else if (controlledPendingCode === null) {
      setLocalCodeInput('');
    }
  }, [controlledPendingCode]);

  useEffect(() => {
    setLockoutState(getCodeAttemptLockoutState(signedInUser?.uid));
  }, [signedInUser?.uid, accessErrorMessage]);

  useEffect(() => {
    if (!lockoutState.isLocked) return;
    const timer = window.setInterval(() => {
      const next = getCodeAttemptLockoutState(signedInUser?.uid);
      setLockoutState(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutState.isLocked, signedInUser?.uid]);

  const normalizedCode = normalizeAccessCode(localCodeInput);
  const hasReadyValidCode = Boolean(normalizedCode && isValidAccessCodeFormat(normalizedCode));

  const handleCodeInputChange = (rawValue: string) => {
    const cleaned = normalizeAccessCode(rawValue);
    setLocalCodeInput(cleaned);
    setAuthError(null);
    if (cleaned && isValidAccessCodeFormat(cleaned)) {
      setPendingSessionCode(cleaned);
      onPendingCodeChange?.(cleaned);
    } else {
      setPendingSessionCode(null);
      onPendingCodeChange?.(null);
    }
  };

  const handleSignIn = async (provider: 'google' | 'apple') => {
    if (signingInProvider !== null) return;
    setAuthError(null);
    if (hasReadyValidCode) {
      setPendingSessionCode(normalizedCode);
      onPendingCodeChange?.(normalizedCode);
    }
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
      if (isMountedRef.current) {
        setAuthError(formatStudentAuthError(err));
      }
    } finally {
      if (isMountedRef.current) {
        setSigningInProvider(null);
      }
    }
  };

  const handleVerifySignedIn = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const currentLock = getCodeAttemptLockoutState(signedInUser?.uid);
    if (currentLock.isLocked) {
      setLockoutState(currentLock);
      return;
    }
    if (localCodeInput.trim().length > 0 && !hasReadyValidCode) {
      const nextLock = recordFailedCodeAttempt(signedInUser?.uid);
      setLockoutState(nextLock);
      if (nextLock.isLocked) {
        setAuthError(null);
      } else {
        const hint =
          nextLock.remainingAttempts === 1
            ? ' (محاولة أخيرة قبل الإيقاف لمدة 10 دقائق)'
            : ` (المتبقي: ${nextLock.remainingAttempts} محاولات)`;
        setAuthError(`يرجى إدخال رمز تفعيل صحيح قبل المتابعة.${hint}`);
      }
      return;
    }
    triggerLightHaptic();
    const nextCode = hasReadyValidCode ? normalizedCode : null;
    setPendingSessionCode(nextCode);
    onPendingCodeChange?.(nextCode);
    onVerifyWithCode?.(nextCode);
  };

  const handleSignOutClick = async () => {
    if (isSigningOut) return;
    setAuthError(null);
    setIsSigningOut(true);
    triggerLightHaptic();
    try {
      await onSignOutUser?.();
    } finally {
      if (isMountedRef.current) {
        setIsSigningOut(false);
      }
    }
  };

  const isCodeLocked = lockoutState.isLocked;
  const isBenignCodePrompt =
    !isCodeLocked &&
    !authError &&
    Boolean(accessErrorMessage?.startsWith('يرجى إدخال رمز التفعيل'));
  const displayedError = isCodeLocked
    ? formatCodeLockoutMessage(lockoutState.remainingMs)
    : authError || accessErrorMessage;

  const codeInputEl = (
    <div className="space-y-1.5">
      <label
        htmlFor="gate-activation-code-input"
        className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100"
      >
        <KeyRound className="w-3.5 h-3.5 theme-text-accent shrink-0" />
        <span>
          {signedInUser ? 'لديك كود تفعيل؟' : 'رمز التفعيل (اختياري لمن دخل بدون رابط)'}
        </span>
      </label>
      <input
        id="gate-activation-code-input"
        data-testid="gate-activation-code-input"
        type="text"
        dir="ltr"
        maxLength={64}
        disabled={isCodeLocked}
        value={localCodeInput}
        onChange={(e) => handleCodeInputChange(e.target.value)}
        placeholder="CHEM3-XXXXXX"
        className="w-full min-h-[46px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-900/70 border border-slate-200/90 dark:border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] font-mono text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)] disabled:opacity-60"
      />
    </div>
  );

  const errorBannerEl = displayedError ? (
    <div
      role="alert"
      data-testid="gate-auth-error"
      className={
        isBenignCodePrompt
          ? 'rounded-xl bg-sky-50/90 dark:bg-sky-950/50 border border-sky-200/90 dark:border-sky-800/70 px-3 py-2 text-[11.5px] sm:text-xs font-semibold text-sky-900 dark:text-sky-100 flex items-start gap-2'
          : 'rounded-2xl bg-red-50/92 dark:bg-red-950/65 border border-red-300 dark:border-red-800 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200 flex items-start gap-2'
      }
    >
      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
      <span>{displayedError}</span>
    </div>
  ) : null;

  return (
    <div
      dir="rtl"
      data-testid="student-auth-gate"
      className="relative flex-1 min-h-dvh w-full overflow-hidden flex items-center justify-center px-3.5 py-4 sm:px-6 sm:py-8 bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950"
    >
      {/* Full-Screen WebP Cover Background */}
      {!coverFailed && (
        <img
          ref={coverImgRef}
          src="/cover.webp"
          alt="غلاف ملزمة الكيمياء للصف الثالث المتوسط — الأستاذ مصطفى الأعرجي"
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setCoverLoaded(true)}
          onError={() => setCoverFailed(true)}
          className={`pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-[50%_22%] transition-opacity duration-500 ${
            coverLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Atmospheric Frosted Veil Over Cover */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-slate-950/25 via-indigo-950/20 to-slate-950/55 dark:from-slate-950/50 dark:via-indigo-950/45 dark:to-slate-950/75 backdrop-blur-[3px]"
      />

      {/* Centered iPhone Liquid Glass Card */}
      <section
        aria-label={
          signedInUser
            ? 'تفعيل الدخول إلى ملزمة الكيمياء للصف الثالث المتوسط'
            : 'التسجيل أو تسجيل الدخول إلى ملزمة الكيمياء للصف الثالث المتوسط'
        }
        className="relative z-10 w-full max-w-md rounded-[26px] p-4 sm:p-6 flex flex-col gap-3.5 sm:gap-4 border border-white/80 dark:border-white/22 bg-[linear-gradient(145deg,rgba(255,255,255,0.78)_0%,rgba(244,241,255,0.62)_52%,rgba(235,246,255,0.72)_100%)] dark:bg-[linear-gradient(145deg,rgba(24,20,56,0.78)_0%,rgba(14,14,36,0.68)_52%,rgba(28,20,54,0.76)_100%)] backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_2px_1.5px_rgba(255,255,255,0.94),inset_0_-1.5px_2px_rgba(129,140,248,0.22),0_24px_60px_-14px_rgba(15,23,42,0.5)] dark:shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.24),inset_0_-1.5px_2px_rgba(139,92,246,0.2),0_26px_64px_-12px_rgba(2,6,23,0.78)]"
      >
        {/* Specular Top Edge Highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-7 top-0 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-white/95 to-transparent dark:via-white/55"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11.5px] sm:text-xs font-bold theme-text-accent">
              {signedInUser ? 'مرحباً بك' : 'التسجيل أو تسجيل الدخول'}
            </p>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-snug text-balance">
              ملزمة الكيمياء للصف الثالث المتوسط
            </h1>
            <p className="font-display text-xs font-bold text-slate-600 dark:text-slate-300">
              إعداد وتصميم الأستاذ مصطفى الأعرجي
            </p>
          </div>
          <div
            aria-hidden="true"
            className="w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center border border-white/80 dark:border-white/20 bg-white/70 dark:bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
          >
            <FlaskConical className="w-5 h-5 theme-text-accent" />
          </div>
        </div>

        {/* Captured Link Code Ready Badge */}
        {hasReadyValidCode && (
          <div
            data-testid="gate-code-ready-badge"
            className="rounded-2xl bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/40 px-3.5 py-2 flex items-start gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-100"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p>
                رمز التفعيل جاهز (<span dir="ltr" className="font-mono font-extrabold">{normalizedCode}</span>)
              </p>
              <p className="text-[11px] font-medium text-emerald-900/90 dark:text-emerald-200/90">
                سيُربط هذا الرمز بحسابك وهذا الجهاز ولا يمكن مشاركته.
              </p>
            </div>
          </div>
        )}

        {signedInUser ? (
          <div className="space-y-3">
            {/* Compact Signed-In Account Bar with Inline Switch */}
            <div className="rounded-2xl bg-white/65 dark:bg-slate-900/55 border border-white/80 dark:border-white/15 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0 flex flex-col">
                <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                  الحساب الحالي
                </span>
                <span
                  dir="ltr"
                  className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate text-right"
                >
                  {signedInUser.email || signedInUser.displayName || signedInUser.uid}
                </span>
              </div>
              <button
                type="button"
                disabled={isSigningOut}
                data-testid="gate-signout-switch-btn"
                onClick={() => void handleSignOutClick()}
                className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-xl bg-white/85 hover:bg-white dark:bg-slate-800/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-white/15 text-[11px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 disabled:opacity-60 transition-transform active:scale-[0.96]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isSigningOut ? 'خروج...' : 'تبديل'}</span>
              </button>
            </div>

            {/* Primary Highlighted Action: Enter Without Code (Browse Booklet) */}
            {onSkipCode && (
              <button
                type="button"
                disabled={isVerifyingAccess || isSigningOut}
                data-testid="gate-skip-code-btn"
                onClick={() => {
                  triggerLightHaptic();
                  setAuthError(null);
                  onSkipCode();
                }}
                className="w-full min-h-[54px] px-4 py-2.5 rounded-2xl bg-gradient-to-l from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-[0_10px_24px_-8px_rgba(79,70,229,0.6)] border border-white/25 flex items-center justify-center gap-2.5 disabled:opacity-60 transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-indigo-400"
              >
                <BookOpen className="w-5 h-5 shrink-0" />
                <span className="flex flex-col items-start leading-tight text-right">
                  <span className="text-sm sm:text-[15px] font-extrabold">
                    الدخول بدون كود (تصفح الملزمة)
                  </span>
                  <span className="text-[11px] font-medium text-indigo-100">
                    قراءة جميع صفحات الملزمة مجاناً
                  </span>
                </span>
              </button>
            )}

            <div className="flex items-center gap-2.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span className="flex-1 h-px bg-slate-900/12 dark:bg-white/15" />
              <span>أو فعّل الكود لفتح كل المميزات</span>
              <span className="flex-1 h-px bg-slate-900/12 dark:bg-white/15" />
            </div>

            {/* Grouped Activation Code Form */}
            <form
              onSubmit={handleVerifySignedIn}
              className="rounded-2xl bg-white/50 dark:bg-slate-900/45 border border-white/75 dark:border-white/15 p-3 space-y-2.5"
            >
              {codeInputEl}
              {errorBannerEl}
              <button
                type="submit"
                disabled={isVerifyingAccess || isCodeLocked}
                data-testid="gate-verify-code-btn"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl theme-btn-primary text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 transition-transform active:scale-[0.98]"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isVerifyingAccess
                    ? 'جارٍ التحقق من الرمز...'
                    : isCodeLocked
                      ? 'انتظر 10 دقائق للمحاولة مجدداً'
                      : 'تفعيل وفتح كل المميزات'}
                </span>
              </button>
            </form>

            {/* Secondary Compact Purchase Link */}
            <a
              href={PURCHASE_CODE_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="gate-buy-code-link"
              aria-label="شراء كود الملزمة بسعر 3,000 دينار عبر واتساب"
              className="w-full min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600/95 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 text-center shadow-xs transition-transform active:scale-[0.98]"
            >
              <span aria-hidden="true">🛒</span>
              <span>شراء كود الملزمة بسعر 3,000 دينار</span>
            </a>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200/95 leading-relaxed">
              سجّل دخولك عبر حساب Google أو Apple لفتح صفحات الملزمة التفاعلية، متابعة أسئلتها الوزارية، واستخدام قسم المسائل.
            </p>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/15 px-2.5 py-1">
                <BookOpen className="w-3 h-3 theme-text-accent shrink-0" />
                <span>جميع الفصول</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/15 px-2.5 py-1">
                <FlaskConical className="w-3 h-3 theme-text-accent shrink-0" />
                <span>المسائل التفاعلية</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/15 px-2.5 py-1">
                <ShieldCheck className="w-3 h-3 theme-text-accent shrink-0" />
                <span>دخول سريع وآمن</span>
              </span>
            </div>

            {codeInputEl}

            <div className="space-y-2.5 pt-0.5">
              <button
                type="button"
                disabled={signingInProvider !== null}
                data-testid="gate-google-signin"
                onClick={() => void handleSignIn('google')}
                className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-white/88 hover:bg-white dark:bg-slate-900/75 dark:hover:bg-slate-800/85 border border-white/90 dark:border-white/20 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),0_8px_20px_-6px_rgba(15,23,42,0.18)] text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center justify-center gap-3 transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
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
                className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-slate-950/92 hover:bg-slate-900 dark:bg-white/95 dark:hover:bg-white border border-white/25 dark:border-white/80 text-white dark:text-slate-950 text-sm sm:text-base font-bold flex items-center justify-center gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-6px_rgba(15,23,42,0.35)] transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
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
            </div>

            {errorBannerEl}
          </div>
        )}

        <p className="pt-2 border-t border-slate-900/10 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 text-center">
          جميع الحقوق محفوظة للأستاذ مصطفى الأعرجي © 2027
        </p>
      </section>
    </div>
  );
};

