import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  CloudDownload,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  clearOfflineMalzamaCache,
  computeDownloadPercent,
  downloadMalzamaForOffline,
  getMalzamaOfflineUrls,
  getOfflineMalzamaStatus,
  isCacheStorageSupported,
} from '../utils/offlineMalzama';
import { triggerLightHaptic } from '../utils/haptics';

interface OfflineDownloadButtonProps {
  isLimitedAccess: boolean;
  onRequestUnlock?: (featureTitle: string) => void;
  variant?: 'toolbar' | 'rail';
}

type OfflinePhase = 'idle' | 'downloading' | 'ready' | 'error';

export const OfflineDownloadButton: React.FC<OfflineDownloadButtonProps> = ({
  isLimitedAccess,
  onRequestUnlock,
  variant = 'toolbar',
}) => {
  const [phase, setPhase] = useState<OfflinePhase>('idle');
  const [cachedCount, setCachedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(() => getMalzamaOfflineUrls().length);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showManageModal, setShowManageModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const checkCacheStatus = useCallback(async () => {
    if (isLimitedAccess || !isCacheStorageSupported()) return;
    try {
      const status = await getOfflineMalzamaStatus();
      if (!isMountedRef.current) return;
      setCachedCount(status.cachedCount);
      setTotalCount(status.totalCount);
      setPhase(status.isComplete ? 'ready' : 'idle');
    } catch {
      // Ignore transient cache inspection failures
    }
  }, [isLimitedAccess]);

  useEffect(() => {
    isMountedRef.current = true;
    if (typeof window === 'undefined') return () => {
      isMountedRef.current = false;
    };
    const timer = window.setTimeout(() => {
      void checkCacheStatus();
    }, 350);
    return () => {
      isMountedRef.current = false;
      window.clearTimeout(timer);
      abortControllerRef.current?.abort();
    };
  }, [checkCacheStatus]);

  useEffect(() => {
    if (!showManageModal || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowManageModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showManageModal]);

  const warmLazyAppChunks = () => {
    void import('./MalzamaPageModal').catch(() => {});
    void import('./ChannelFeedModal').catch(() => {});
    void import('./LabsView').catch(() => {});
  };

  const handleStartDownload = async () => {
    if (!isCacheStorageSupported()) {
      setPhase('error');
      setStatusMessage('متصفحك الحالي لا يدعم الحفظ بدون إنترنت.');
      setShowManageModal(true);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPhase('error');
      setStatusMessage('لا يوجد اتصال بالإنترنت حالياً لتحميل الصفحات غير المحفوظة.');
      setShowManageModal(true);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setPhase('downloading');
    setStatusMessage(null);
    warmLazyAppChunks();

    let lastRenderedPercent = -1;
    try {
      const result = await downloadMalzamaForOffline({
        signal: controller.signal,
        onProgress: (progress) => {
          if (!isMountedRef.current) return;
          if (
            progress.percent !== lastRenderedPercent ||
            progress.cachedCount >= progress.totalCount
          ) {
            lastRenderedPercent = progress.percent;
            setCachedCount(progress.cachedCount);
            setTotalCount(progress.totalCount);
          }
        },
      });
      if (!isMountedRef.current) return;
      setCachedCount(result.cachedCount);
      setTotalCount(result.totalCount);

      if (result.aborted) {
        setPhase(result.cachedCount >= result.totalCount ? 'ready' : 'idle');
        setStatusMessage(`تم إيقاف التحميل مؤقتاً. المحفوظ حالياً: ${result.cachedCount} من ${result.totalCount}.`);
        return;
      }

      if (result.isComplete) {
        setPhase('ready');
        setStatusMessage('تم حفظ الملزمة كاملة بنجاح. يمكنك الآن تصفحها بدون إنترنت.');
      } else {
        setPhase('error');
        setStatusMessage(
          `تم حفظ ${result.cachedCount} من ${result.totalCount} ملف. تعذر تحميل ${result.failedCount} ملف — تحقق من الإنترنت وحاول مجدداً.`
        );
        setShowManageModal(true);
      }
    } catch {
      if (!isMountedRef.current) return;
      setPhase('error');
      setStatusMessage('تعذر إكمال التحميل حالياً. تحقق من المساحة المتاحة أو الاتصال بالإنترنت.');
      setShowManageModal(true);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleClearCache = async () => {
    if (isClearing) return;
    setIsClearing(true);
    triggerLightHaptic();
    try {
      await clearOfflineMalzamaCache();
      if (!isMountedRef.current) return;
      setCachedCount(0);
      setPhase('idle');
      setStatusMessage('تم حذف النسخة المحفوظة بدون إنترنت.');
    } finally {
      if (isMountedRef.current) {
        setIsClearing(false);
      }
    }
  };

  const handlePrimaryClick = () => {
    triggerLightHaptic();
    if (isLimitedAccess) {
      onRequestUnlock?.('وضع بدون إنترنت مقفل');
      return;
    }
    if (phase === 'downloading') {
      abortControllerRef.current?.abort();
      return;
    }
    if (phase === 'ready' || phase === 'error') {
      setShowManageModal(true);
      return;
    }
    void handleStartDownload();
  };

  const percent = computeDownloadPercent(cachedCount, totalCount);
  const isRail = variant === 'rail';

  const buttonToneClass = isLimitedAccess
    ? 'glass-icon-btn text-slate-800 dark:text-slate-100 border-amber-400/55 dark:border-amber-500/40'
    : phase === 'ready'
      ? 'bg-emerald-500/18 hover:bg-emerald-500/26 dark:bg-emerald-500/22 border border-emerald-500/45 text-emerald-900 dark:text-emerald-100 shadow-xs'
      : phase === 'error'
        ? 'bg-amber-500/18 hover:bg-amber-500/26 dark:bg-amber-500/22 border border-amber-500/45 text-amber-950 dark:text-amber-100 shadow-xs'
        : 'glass-icon-btn text-slate-800 dark:text-slate-100 border-[var(--theme-soft-border)]';

  const buttonSizeClass = isRail
    ? 'w-full min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold'
    : 'min-h-[34px] h-8 sm:min-h-[44px] sm:h-11 px-2 sm:px-3 rounded-lg sm:rounded-xl text-[10.5px] sm:text-xs font-bold';

  const ariaLabel = isLimitedAccess
    ? 'وضع بدون إنترنت (مقفل — يتطلب كود التفعيل)'
    : phase === 'downloading'
      ? `جارٍ حفظ الملزمة بدون إنترنت ${percent}% — اضغط للإلغاء`
      : phase === 'ready'
        ? 'الملزمة محفوظة بدون إنترنت — اضغط للإدارة'
        : phase === 'error'
          ? 'حدث خطأ في حفظ الملزمة بدون إنترنت — اضغط لإعادة المحاولة'
          : 'تحميل الملزمة للعمل بدون إنترنت';

  const modal =
    showManageModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="offline-manage-title"
            data-testid="offline-manage-modal"
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowManageModal(false);
            }}
          >
            <div className="w-full max-w-sm glass-panel rounded-2xl p-5 space-y-4 shadow-2xl border border-white/75 dark:border-white/15">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      phase === 'ready'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/35'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/35'
                    }`}
                  >
                    {phase === 'ready' ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <WifiOff className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="offline-manage-title"
                      className="font-display text-base font-extrabold text-slate-900 dark:text-slate-100"
                    >
                      الملزمة بدون إنترنت
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      المحفوظ: {cachedCount} من {totalCount} ملف ({percent}%)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManageModal(false)}
                  aria-label="إغلاق"
                  className="min-h-[40px] min-w-[40px] rounded-xl glass-icon-btn flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    phase === 'ready' ? 'bg-emerald-500' : 'bg-sky-500'
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>

              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {statusMessage ||
                  (phase === 'ready'
                    ? 'جميع صفحات الملزمة والغلاف والمخططات محفوظة على جهازك وتعمل بدون إنترنت.'
                    : 'يمكنك استكمال تحميل الصفحات الناقصة لحفظ الملزمة كاملة على جهازك (~28 MB).')}
              </p>

              <div className="space-y-2">
                {phase !== 'ready' && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowManageModal(false);
                      void handleStartDownload();
                    }}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl theme-btn-primary text-xs sm:text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <CloudDownload className="w-4 h-4" />
                    <span>استكمال التحميل</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    triggerLightHaptic();
                    void checkCacheStatus();
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl glass-icon-btn text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>تحديث حالة الحفظ</span>
                </button>

                {cachedCount > 0 && (
                  <button
                    type="button"
                    disabled={isClearing}
                    onClick={() => void handleClearCache()}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/35 text-rose-800 dark:text-rose-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isClearing ? 'جارٍ الحذف...' : 'حذف النسخة المحفوظة'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        dir="rtl"
        data-testid={isRail ? 'malzama-offline-rail-btn' : 'malzama-offline-btn'}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={handlePrimaryClick}
        className={`relative overflow-hidden flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] ${buttonSizeClass} ${buttonToneClass}`}
      >
        {phase === 'downloading' && !isLimitedAccess && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-0 bg-sky-500/22 dark:bg-sky-400/25 transition-[width] duration-200"
            style={{ width: `${percent}%` }}
          />
        )}

        <span className="relative z-10 inline-flex items-center gap-1">
          {isLimitedAccess ? (
            <>
              <WifiOff className="w-3.5 h-3.5 theme-text-accent shrink-0" />
              <span className={isRail ? '' : 'sm:hidden'}>أوفلاين</span>
              {!isRail && <span className="hidden sm:inline">بدون إنترنت</span>}
              <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
            </>
          ) : phase === 'downloading' ? (
            <>
              <Loader2 className="w-3.5 h-3.5 theme-text-accent animate-spin shrink-0" />
              <span className={`tabular-nums ${isRail ? '' : 'sm:hidden'}`}>{percent}%</span>
              {!isRail && <span className="hidden sm:inline tabular-nums">جارٍ الحفظ {percent}%</span>}
            </>
          ) : phase === 'ready' ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className={isRail ? '' : 'sm:hidden'}>محفوظ</span>
              {!isRail && <span className="hidden sm:inline">بدون إنترنت</span>}
            </>
          ) : (
            <>
              <CloudDownload className="w-3.5 h-3.5 theme-text-accent shrink-0" />
              <span className={isRail ? '' : 'sm:hidden'}>أوفلاين</span>
              {!isRail && <span className="hidden sm:inline">تحميل أوفلاين</span>}
            </>
          )}
        </span>
      </button>
      {modal}
    </>
  );
};
