import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import {
  PURCHASE_CODE_WHATSAPP_URL,
  formatCodeLockoutMessage,
  getCodeAttemptLockoutState,
  isValidAccessCodeFormat,
  normalizeAccessCode,
  recordFailedCodeAttempt,
  type CodeAttemptLockoutState,
} from '../utils/accessCodes';
import { triggerLightHaptic } from '../utils/haptics';

interface UnlockCodeModalProps {
  isOpen: boolean;
  lockedFeatureTitle: string | null;
  userUid?: string | null;
  onClose: () => void;
  onSubmitCode: (code: string) => Promise<string | null>;
}

export const UnlockCodeModal: React.FC<UnlockCodeModalProps> = ({
  isOpen,
  lockedFeatureTitle,
  userUid = null,
  onClose,
  onSubmitCode,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lockoutState, setLockoutState] = useState<CodeAttemptLockoutState>(() =>
    getCodeAttemptLockoutState(userUid)
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setLockoutState(getCodeAttemptLockoutState(userUid));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose, userUid]);

  useEffect(() => {
    if (!isOpen || !lockoutState.isLocked) return;
    const timer = window.setInterval(() => {
      setLockoutState(getCodeAttemptLockoutState(userUid));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, lockoutState.isLocked, userUid]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isCodeLocked = lockoutState.isLocked;
  const displayedError = isCodeLocked
    ? formatCodeLockoutMessage(lockoutState.remainingMs)
    : errorMsg;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const currentLock = getCodeAttemptLockoutState(userUid);
    if (currentLock.isLocked) {
      setLockoutState(currentLock);
      return;
    }
    const rawTrimmed = codeInput.trim();
    const normalized = normalizeAccessCode(codeInput);
    if (!rawTrimmed) {
      setErrorMsg('يرجى إدخال رمز تفعيل صحيح أولاً.');
      return;
    }
    if (!normalized || !isValidAccessCodeFormat(normalized)) {
      const nextLock = recordFailedCodeAttempt(userUid);
      setLockoutState(nextLock);
      if (!nextLock.isLocked) {
        const hint =
          nextLock.remainingAttempts === 1
            ? ' (محاولة أخيرة قبل الإيقاف لمدة 10 دقائق)'
            : ` (المتبقي: ${nextLock.remainingAttempts} محاولات)`;
        setErrorMsg(`يرجى إدخال رمز تفعيل صحيح أولاً.${hint}`);
      }
      return;
    }

    setIsSubmitting(true);
    triggerLightHaptic();
    try {
      const resultError = await onSubmitCode(normalized);
      const nextLock = getCodeAttemptLockoutState(userUid);
      setLockoutState(nextLock);
      if (resultError) {
        setErrorMsg(resultError);
      } else {
        setCodeInput('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-modal-title"
      data-testid="unlock-code-modal"
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md glass-panel rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl border border-white/75 dark:border-white/15">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="unlock-modal-title"
                className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                {lockedFeatureTitle || 'هذه الميزة مقفلة'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                دخلت بوضع التصفح المحدود (تخطي الكود)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="إغلاق"
            data-testid="unlock-modal-close-btn"
            className="min-h-[44px] min-w-[44px] rounded-xl glass-icon-btn text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
          لفتح قسم المسائل، وقسم الكلاميات، وتغيير الثيمات، وإشعارات المشرف، وتحميل الملزمة بدون إنترنت، أدخل كود التفعيل واضغط{' '}
          <strong>موافق</strong>، أو قم بشراء الكود مباشرة:
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="unlock-modal-code-input"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              <KeyRound className="w-3.5 h-3.5 theme-text-accent" />
              <span>إدخال الكود</span>
            </label>
            <input
              id="unlock-modal-code-input"
              data-testid="unlock-modal-code-input"
              type="text"
              dir="ltr"
              maxLength={64}
              disabled={isCodeLocked || isSubmitting}
              value={codeInput}
              onChange={(e) => {
                setCodeInput(normalizeAccessCode(e.target.value));
                setErrorMsg(null);
              }}
              placeholder="CHEM3-XXXXXX"
              className="w-full min-h-[46px] px-3.5 rounded-xl glass-subtle border font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--theme-focus)] disabled:opacity-60"
            />
          </div>

          {displayedError && (
            <div
              role="alert"
              data-testid="unlock-modal-error"
              className="rounded-xl bg-red-50/90 dark:bg-red-950/50 border border-red-300 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200 flex items-start gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isCodeLocked}
            data-testid="unlock-modal-submit-btn"
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl theme-btn-primary text-sm font-bold shadow-sm disabled:opacity-60 transition-transform active:scale-[0.98]"
          >
            {isSubmitting
              ? 'جارٍ التحقق من الكود...'
              : isCodeLocked
                ? 'انتظر 10 دقائق للمحاولة مجدداً'
                : 'موافق'}
          </button>
        </form>

        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="flex-1 h-px bg-slate-300/60 dark:bg-slate-700/60" />
          <span>أو</span>
          <span className="flex-1 h-px bg-slate-300/60 dark:bg-slate-700/60" />
        </div>

        <div className="rounded-xl glass-subtle p-3.5 flex flex-col gap-2.5">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              شراء الكود
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              اطلب كود التفعيل مباشرة عبر واتساب
            </p>
          </div>
          <a
            href={PURCHASE_CODE_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="unlock-modal-buy-link"
            aria-label="شراء كود الملزمة بسعر 3,000 دينار عبر واتساب"
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm text-center transition-transform active:scale-[0.97]"
          >
            <span aria-hidden="true" className="text-base leading-none">
              🛒
            </span>
            <span>شراء كود الملزمة بسعر 3,000 دينار</span>
          </a>
        </div>
      </div>
    </div>,
    document.body
  );
};
