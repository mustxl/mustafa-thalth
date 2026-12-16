import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, PlusSquare, MoreVertical, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const modal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl glass-panel p-5 text-right shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h3
                  id="pwa-install-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-white"
                >
                  {isIOS ? 'تثبيت التطبيق على الآيفون والآيباد' : 'تثبيت التطبيق على الجوال والكمبيوتر'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="إغلاق نافذة التثبيت"
                  className="min-h-[44px] min-w-[44px] rounded-xl glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="flex items-center flex-wrap gap-1">
                      <span>افتح الرابط في متصفح</span>
                      <strong>سفاري (Safari)</strong>
                      <span>واضغط زر</span>
                      <strong>المشاركة</strong>
                      <Share className="w-4 h-4 inline text-sky-600 dark:text-sky-400" />
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span className="flex items-center flex-wrap gap-1">
                      <span>اختر</span>
                      <strong>إضافة إلى الشاشة الرئيسية</strong>
                      <PlusSquare className="w-4 h-4 inline text-sky-600 dark:text-sky-400" />
                      <span>ثم</span>
                      <strong>إضافة</strong>
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="flex items-center flex-wrap gap-1">
                      <span>افتح الرابط مباشرة في متصفح</span>
                      <strong>Chrome</strong>
                      <span>واضغط قائمة النقاط الثلاث</span>
                      <MoreVertical className="w-4 h-4 inline text-sky-600 dark:text-sky-400" />
                      <span>أعلى المتصفح.</span>
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      اختر <strong>الإضافة إلى الشاشة الرئيسية</strong> أو <strong>تثبيت التطبيق</strong> ثم اضغط <strong>تثبيت</strong>.
                    </span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-bold transition-colors"
              >
                فهمت
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="تثبيت التطبيق على الجهاز"
        className={`min-h-[44px] md:min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] ${
          isInstallable
            ? 'theme-btn-primary shadow-sm'
            : 'glass-subtle theme-text-accent hover:bg-white/75 dark:hover:bg-slate-800/75'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="sm:hidden">تثبيت</span>
        <span className="hidden sm:inline">تثبيت التطبيق</span>
      </button>
      {modal}
    </>
  );
};
