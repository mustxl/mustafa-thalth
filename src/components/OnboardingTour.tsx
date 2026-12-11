import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Hand,
  X,
} from 'lucide-react';
import {
  ONBOARDING_STEPS,
  computeSpeechBubbleLayout,
  type OnboardingStepId,
  type TourRect,
} from '../utils/onboardingTour';
import { triggerLightHaptic } from '../utils/haptics';

interface OnboardingTourProps {
  onComplete: () => void;
}

function getVisibleRectForStep(stepId: OnboardingStepId): TourRect | null {
  if (typeof document === 'undefined') return null;

  const pickVisible = (selectors: string[]): TourRect | null => {
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 4 && rect.height > 4) {
        return {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          right: rect.right,
          bottom: rect.bottom,
        };
      }
    }
    return null;
  };

  switch (stepId) {
    case 'flip':
      return pickVisible(['[data-testid="malzama-book-stage"]']);
    case 'sections':
      return pickVisible([
        'nav[aria-label="شريط التنقل السفلي"]',
        'nav[aria-label="التنقل الرئيسي"]',
      ]);
    case 'chapters_quiz':
      return pickVisible(['[data-testid="malzama-top-questions-btn"]']);
    case 'social_links':
      return pickVisible(['[data-testid="malzama-top-links"]']);
  }
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ onComplete }) => {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [targetRect, setTargetRect] = useState<TourRect | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 390, height: 844 }
  );
  const [bubbleHeight, setBubbleHeight] = useState<number>(210);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const maskId = useId().replace(/:/g, '');

  const currentStep = ONBOARDING_STEPS[stepIndex] ?? ONBOARDING_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_STEPS.length - 1;

  const measureTarget = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });
    setTargetRect(getVisibleRectForStep(currentStep.id));
  }, [currentStep.id]);

  useLayoutEffect(() => {
    measureTarget();
    const raf = window.requestAnimationFrame(measureTarget);
    const timer = window.setTimeout(measureTarget, 160);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [measureTarget]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.addEventListener('resize', measureTarget);
    window.addEventListener('orientationchange', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('orientationchange', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [measureTarget]);

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const updateHeight = () => {
      const nextH = Math.ceil(el.getBoundingClientRect().height);
      if (nextH > 40) {
        setBubbleHeight(nextH);
      }
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateHeight);
      obs.observe(el);
      return () => obs.disconnect();
    }
  }, [stepIndex, viewport.width]);

  const finishTour = useCallback(() => {
    triggerLightHaptic();
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishTour]);

  if (typeof document === 'undefined') return null;

  // Compute spotlight cutout box
  const spotlightBox = (() => {
    if (!targetRect) return null;
    if (currentStep.id === 'flip') {
      const padX = Math.max(8, Math.min(20, targetRect.width * 0.04));
      const padY = Math.max(12, Math.min(28, targetRect.height * 0.04));
      return {
        left: Math.max(8, targetRect.left + padX),
        top: Math.max(8, targetRect.top + padY),
        width: Math.max(120, targetRect.width - padX * 2),
        height: Math.max(160, targetRect.height - padY * 2),
      };
    }
    const pad = 7;
    return {
      left: Math.max(4, targetRect.left - pad),
      top: Math.max(4, targetRect.top - pad),
      width: targetRect.width + pad * 2,
      height: targetRect.height + pad * 2,
    };
  })();

  const bubbleLayout = computeSpeechBubbleLayout({
    stepId: currentStep.id,
    targetRect,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    bubbleHeight,
  });

  const handleNext = () => {
    triggerLightHaptic();
    if (isLast) {
      finishTour();
    } else {
      setStepIndex((prev) => Math.min(ONBOARDING_STEPS.length - 1, prev + 1));
    }
  };

  const handlePrev = () => {
    triggerLightHaptic();
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const showTopPointer = bubbleLayout.placement === 'below';
  const showBottomPointer = bubbleLayout.placement === 'above';

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`دليل استخدام الملزمة — ${currentStep.title}`}
      data-testid="onboarding-tour"
      className="fixed inset-0 z-[70] pointer-events-auto select-none"
    >
      {/* Dimmed Scrim with Rounded SVG Spotlight Cutout */}
      <svg
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-auto"
        width={viewport.width}
        height={viewport.height}
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {spotlightBox && (
              <rect
                x={spotlightBox.left}
                y={spotlightBox.top}
                width={spotlightBox.width}
                height={spotlightBox.height}
                rx="16"
                ry="16"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(2, 6, 23, 0.56)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Highlighted Target Ring */}
      {spotlightBox && (
        <div
          aria-hidden="true"
          style={{
            left: spotlightBox.left,
            top: spotlightBox.top,
            width: spotlightBox.width,
            height: spotlightBox.height,
          }}
          className="pointer-events-none fixed rounded-2xl border-2 border-[var(--theme-focus)] shadow-[0_0_0_4px_var(--theme-soft-bg)] transition-all duration-200"
        />
      )}

      {/* Visual Swipe Direction Pointer Overlay for Page Flip Step */}
      {currentStep.id === 'flip' && spotlightBox && (
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
          style={{
            left: '50%',
            top: Math.max(
              spotlightBox.top + 28,
              Math.min(
                bubbleLayout.top - 96,
                spotlightBox.top + spotlightBox.height * 0.24
              )
            ),
            transform: 'translateX(-50%)',
          }}
          className="pointer-events-none fixed z-[71] flex flex-col items-center gap-2"
        >
          <div className="px-4 py-2.5 rounded-2xl bg-slate-950/82 dark:bg-slate-900/90 border border-white/25 text-white shadow-xl backdrop-blur-md flex items-center gap-3">
            <motion.span
              animate={{ x: [0, 5, 0] }}
              transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
              className="flex items-center gap-1 text-xs font-bold text-sky-300 whitespace-nowrap"
            >
              <ArrowRight className="w-4 h-4" />
              <span>التالية</span>
            </motion.span>

            <motion.div
              animate={{ x: [8, -8, 8] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
              className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0"
            >
              <Hand className="w-4 h-4 text-white" />
            </motion.div>

            <motion.span
              animate={{ x: [0, -5, 0] }}
              transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
              className="flex items-center gap-1 text-xs font-bold text-amber-300 whitespace-nowrap"
            >
              <span>السابقة</span>
              <ArrowLeft className="w-4 h-4" />
            </motion.span>
          </div>
        </motion.div>
      )}

      {/* Animated Directional Indicator Arrow Aiming Straight at Target */}
      {showTopPointer && (
        <motion.div
          aria-hidden="true"
          animate={{ y: [0, -4, 0] }}
          transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
          style={{
            left: bubbleLayout.left + bubbleLayout.arrowOffsetX - 14,
            top: bubbleLayout.top - 26,
          }}
          className="pointer-events-none fixed z-[73] w-7 h-7 rounded-full theme-btn-primary shadow-md flex items-center justify-center"
        >
          <ArrowUp className="w-4 h-4" />
        </motion.div>
      )}

      {showBottomPointer && (
        <motion.div
          aria-hidden="true"
          animate={{ y: [0, 4, 0] }}
          transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
          style={{
            left: bubbleLayout.left + bubbleLayout.arrowOffsetX - 14,
            top: bubbleLayout.top + bubbleHeight + 4,
          }}
          className="pointer-events-none fixed z-[73] w-7 h-7 rounded-full theme-btn-primary shadow-md flex items-center justify-center"
        >
          <ArrowDown className="w-4 h-4" />
        </motion.div>
      )}

      {/* Speech Bubble Callout */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep.id}
          ref={bubbleRef}
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          style={{
            left: bubbleLayout.left,
            top: bubbleLayout.top,
            width: bubbleLayout.width,
          }}
          className="fixed z-[72] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-white/85 dark:border-white/15 shadow-2xl p-4 sm:p-5 space-y-3"
        >
          {/* Bubble Tail (Points Up or Down Toward the Highlighted Feature) */}
          {showTopPointer && (
            <span
              aria-hidden="true"
              style={{ left: bubbleLayout.arrowOffsetX - 7 }}
              className="absolute -top-2 w-3.5 h-3.5 rotate-45 bg-white/95 dark:bg-slate-900/95 border-t border-l border-white/85 dark:border-white/15"
            />
          )}
          {showBottomPointer && (
            <span
              aria-hidden="true"
              style={{ left: bubbleLayout.arrowOffsetX - 7 }}
              className="absolute -bottom-2 w-3.5 h-3.5 rotate-45 bg-white/95 dark:bg-slate-900/95 border-b border-r border-white/85 dark:border-white/15"
            />
          )}

          {/* Header: Step Counter + Skip Close */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold theme-text-accent tabular-nums">
              دليل البداية · {stepIndex + 1} / {ONBOARDING_STEPS.length}
            </span>
            <button
              type="button"
              data-testid="onboarding-skip-btn"
              onClick={finishTour}
              aria-label="تخطي الإرشادات"
              className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <span>تخطي</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Step Title & Instruction Copy */}
          <div className="space-y-1.5">
            <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 text-balance">
              {currentStep.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {currentStep.description}
            </p>
          </div>

          {/* Step Progress Bar */}
          <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
            {ONBOARDING_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  idx === stepIndex
                    ? 'flex-[2] theme-btn-primary'
                    : idx < stepIndex
                      ? 'flex-1 bg-slate-400/70 dark:bg-slate-500/70'
                      : 'flex-1 bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            {!isFirst ? (
              <button
                type="button"
                data-testid="onboarding-prev-btn"
                onClick={handlePrev}
                className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
                <span>السابق</span>
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              data-testid="onboarding-next-btn"
              onClick={handleNext}
              className="min-h-[44px] px-5 py-2 rounded-xl theme-btn-primary text-xs sm:text-sm font-bold shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-[0.98]"
            >
              <span>{isLast ? 'فهمت، ابدأ التصفح' : 'التالي'}</span>
              {!isLast && <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body
  );
};
