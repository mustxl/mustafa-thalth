import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Columns2,
  FileText,
  HelpCircle,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FLIPBOOK_MAX_PAGE,
  FLIPBOOK_MIN_PAGE,
  clampFlipbookPage,
  computeRtlFlipDrag,
  getNextFlipPage,
  getPrevFlipPage,
  getRtlSpreadPages,
  type FlipbookViewMode,
} from '../utils/flipbookLogic';
import {
  extractMalzamaPageQAs,
  getMalzamaPage,
  getMalzamaPageImage,
} from '../data/malzama/index';

interface MalzamaFlipbook3DProps {
  currentPage: number;
  chapterTitle: string;
  onPageChange: (nextPage: number) => void;
  onOpenQuestionsForPage: (pageNumber: number, companionPageNumber?: number | null) => void;
}

interface ActiveFlipState {
  dir: 'next' | 'prev';
  frontImg: string;
  backImg: string;
  targetPage: number;
  angleDeg: number;
  isAnimating: boolean;
}

export const MalzamaFlipbook3D: React.FC<MalzamaFlipbook3DProps> = ({
  currentPage,
  chapterTitle,
  onPageChange,
  onOpenQuestionsForPage,
}) => {
  const safePage = clampFlipbookPage(currentPage);
  const [isDesktopOrTablet, setIsDesktopOrTablet] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  const [preferredMode, setPreferredMode] = useState<FlipbookViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'spread' : 'single'
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [flipState, setFlipState] = useState<ActiveFlipState | null>(null);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'x' | 'y' | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lockedAxis: null,
  });
  const flipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onResize = () => {
      const wide = window.innerWidth >= 768;
      setIsDesktopOrTablet(wide);
      if (!wide) {
        setPreferredMode('single');
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isFullscreen) {
      setZoomScale(1);
    }
  }, [isFullscreen]);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
    };
  }, []);

  const effectiveMode: FlipbookViewMode = isDesktopOrTablet ? preferredMode : 'single';
  const spread = useMemo(
    () => getRtlSpreadPages(safePage, effectiveMode),
    [safePage, effectiveMode]
  );

  const canGoNext = safePage < FLIPBOOK_MAX_PAGE;
  const canGoPrev = safePage > FLIPBOOK_MIN_PAGE;

  // Preload adjacent pages for zero-lag 3D flipping
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targets = [
      safePage - 2,
      safePage - 1,
      safePage + 1,
      safePage + 2,
      safePage + 3,
    ];
    for (const p of targets) {
      if (p >= FLIPBOOK_MIN_PAGE && p <= FLIPBOOK_MAX_PAGE) {
        const img = new Image();
        img.src = getMalzamaPageImage(p);
      }
    }
  }, [safePage]);

  const getQuestionCountForPage = useCallback((pageNum: number) => {
    if (pageNum === 1) return 1;
    const pg = getMalzamaPage(pageNum);
    const verbatim = extractMalzamaPageQAs(pageNum);
    return (pg?.questions.length ?? 0) + verbatim.length;
  }, []);

  const triggerAnimatedFlip = useCallback(
    (dir: 'next' | 'prev', startAngle = 8) => {
      if (flipState?.isAnimating) return;
      const targetPage =
        dir === 'next'
          ? getNextFlipPage(safePage, effectiveMode)
          : getPrevFlipPage(safePage, effectiveMode);

      if (targetPage === safePage) return;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        onPageChange(targetPage);
        return;
      }

      const outgoingNum =
        dir === 'next'
          ? spread.leftPage ?? spread.rightPage
          : spread.rightPage;
      const incomingNum = targetPage;

      setFlipState({
        dir,
        frontImg: getMalzamaPageImage(outgoingNum),
        backImg: getMalzamaPageImage(incomingNum),
        targetPage,
        angleDeg: startAngle,
        isAnimating: true,
      });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setFlipState((prev) =>
            prev ? { ...prev, angleDeg: 180, isAnimating: true } : null
          );
        });
      });

      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
      flipTimerRef.current = window.setTimeout(() => {
        onPageChange(targetPage);
        setFlipState(null);
      }, 420);
    },
    [effectiveMode, flipState?.isAnimating, onPageChange, safePage, spread.leftPage, spread.rightPage]
  );

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      } else if (e.key === 'ArrowLeft' && canGoNext) {
        triggerAnimatedFlip('next');
      } else if (e.key === 'ArrowRight' && canGoPrev) {
        triggerAnimatedFlip('prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canGoNext, canGoPrev, isFullscreen, triggerAnimatedFlip]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoomScale > 1 || flipState?.isAnimating) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, select, input')) return;

    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lockedAxis: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || flipState?.isAnimating) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.lockedAxis) {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        drag.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
    }

    if (drag.lockedAxis !== 'x') return;

    const width = stageRef.current?.clientWidth ?? 600;
    const result = computeRtlFlipDrag(dx, width, canGoNext, canGoPrev);
    if (!result.direction) return;

    const targetPage =
      result.direction === 'next'
        ? getNextFlipPage(safePage, effectiveMode)
        : getPrevFlipPage(safePage, effectiveMode);

    const outgoingNum =
      result.direction === 'next'
        ? spread.leftPage ?? spread.rightPage
        : spread.rightPage;

    setFlipState({
      dir: result.direction,
      frontImg: getMalzamaPageImage(outgoingNum),
      backImg: getMalzamaPageImage(targetPage),
      targetPage,
      angleDeg: result.angleDeg,
      isAnimating: false,
    });
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;

    if (drag.lockedAxis !== 'x') {
      setFlipState(null);
      return;
    }

    const dx = e.clientX - drag.startX;
    const elapsed = Math.max(1, Date.now() - drag.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const width = stageRef.current?.clientWidth ?? 600;
    const result = computeRtlFlipDrag(dx, width, canGoNext, canGoPrev);

    if (result.direction && (result.progress >= 0.22 || velocity > 0.38)) {
      triggerAnimatedFlip(result.direction, Math.max(12, result.angleDeg));
    } else {
      setFlipState(null);
    }
  };

  const renderPageFace = (
    pageNum: number,
    side: 'single' | 'right' | 'left',
    companionNum: number | null = null
  ) => {
    const qCount = getQuestionCountForPage(pageNum);
    const isCover = pageNum === 1;
    const imgFailed = !!failedImages[pageNum];

    return (
      <div
        className={`relative group overflow-hidden select-none ${
          isCover
            ? 'rounded-2xl border-2 border-amber-300/60 dark:border-amber-500/40 bg-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.34)]'
            : side === 'right'
            ? 'rounded-r-xl md:rounded-l-none bg-white border border-slate-200/90 dark:border-slate-700/80 shadow-[-6px_14px_34px_rgba(15,23,42,0.16)]'
            : side === 'left'
            ? 'rounded-l-xl md:rounded-r-none bg-white border border-slate-200/90 dark:border-slate-700/80 shadow-[6px_14px_34px_rgba(15,23,42,0.16)]'
            : 'rounded-2xl bg-white border border-white/85 dark:border-slate-700/80 shadow-[0_20px_50px_rgba(15,23,42,0.22)]'
        } ${isFullscreen ? 'h-full flex items-center justify-center' : 'w-full'}`}
      >
        {/* Floating Questions Icon Button pinned RIGHT OVER the top corner of the displayed page */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenQuestionsForPage(pageNum, companionNum);
          }}
          aria-label={`أسئلة صفحة ${pageNum} (${qCount} أسئلة)`}
          title={`أسئلة صفحة ${pageNum}`}
          data-testid={`floating-questions-btn-${pageNum}`}
          className="absolute top-2.5 left-2.5 z-20 min-h-[40px] px-3 py-1.5 rounded-xl bg-sky-600/92 hover:bg-sky-700 text-white backdrop-blur-xl border border-white/55 shadow-[0_8px_24px_rgba(2,132,199,0.4)] flex items-center gap-1.5 text-xs font-bold transition-all duration-150 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-white"
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>الأسئلة</span>
          <span className="px-1.5 py-0.5 rounded-md bg-white/25 text-[11px] tabular-nums leading-none">
            {qCount}
          </span>
        </button>

        {/* Page Number Corner Tag (hidden on Cover so cover title stays unobstructed) */}
        {!isCover && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-lg bg-slate-900/65 text-white backdrop-blur-md text-[11px] font-bold tabular-nums"
          >
            {`ص ${pageNum}`}
          </div>
        )}

        {/* Cover Specular Gloss Overlay */}
        {isCover && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-tr from-transparent via-white/5 to-white/20"
          />
        )}

        {/* Spine Gutter Binding Shadow on 2-page spread */}
        {side === 'right' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 z-10 bg-gradient-to-r from-slate-900/20 via-slate-900/6 to-transparent"
          />
        )}
        {side === 'left' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 z-10 bg-gradient-to-l from-slate-900/20 via-slate-900/6 to-transparent"
          />
        )}

        {/* Actual Malzama Page Image or styled fallback */}
        {imgFailed ? (
          <div className="w-full aspect-[3/4] flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-sky-50 to-slate-100 text-slate-700 gap-2">
            <BookOpen className="w-10 h-10 text-sky-600" />
            <div className="font-display font-bold text-sm">
              {isCover ? 'غلاف ملزمة الكيمياء الثالث' : `صفحة ${pageNum} من الملزمة`}
            </div>
          </div>
        ) : (
          <img
            src={getMalzamaPageImage(pageNum)}
            alt={
              isCover
                ? 'غلاف ملزمة الكيمياء الثالث المتوسط — إعداد الأستاذ مصطفى الأعرجي'
                : `صفحة ${pageNum} من ملزمة الكيمياء الثالث`
            }
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() =>
              setFailedImages((prev) => ({ ...prev, [pageNum]: true }))
            }
            style={
              isFullscreen && zoomScale > 1
                ? { transform: `scale(${zoomScale})`, transformOrigin: 'center center' }
                : undefined
            }
            className={`block select-none transition-transform duration-200 contrast-[1.03] saturate-[1.03] ${
              isFullscreen
                ? 'max-h-[calc(100dvh-136px)] max-w-full w-auto h-auto object-contain mx-auto'
                : 'w-full h-auto'
            }`}
          />
        )}

        {/* Paper Curled Edge Corner Hint */}
        {!isFullscreen && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 w-7 h-7 bg-gradient-to-tr from-slate-200/80 via-white/90 to-transparent opacity-60 group-hover:opacity-100 transition-opacity"
            style={{ clipPath: 'polygon(0 100%, 100% 100%, 0 0)' }}
          />
        )}
      </div>
    );
  };

  const renderMagazineStage = () => {
    const leafTransformOrigin =
      flipState?.dir === 'next' ? 'right center' : 'left center';
    const leafRotateY = flipState
      ? flipState.dir === 'next'
        ? `${flipState.angleDeg}deg`
        : `${-flipState.angleDeg}deg`
      : '0deg';
    const shadowOpacity = flipState
      ? Math.sin((flipState.angleDeg * Math.PI) / 180) * 0.42
      : 0;

    return (
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        data-testid="malzama-3d-stage"
        style={{ perspective: '2200px', touchAction: 'pan-y' }}
        className={`relative mx-auto w-full flex items-center justify-center ${
          isFullscreen
            ? 'flex-1 min-h-0 px-2 sm:px-10 py-2 overflow-auto'
            : 'py-2 sm:py-4 px-1 sm:px-6'
        }`}
      >
        {/* Subtle 3D Book Desk Backdrop & Page Stack Thickness */}
        <div
          className={`relative transition-all duration-300 ${
            isFullscreen
              ? spread.leftPage
                ? 'w-full max-w-[1160px] h-full min-h-0 flex items-center justify-center'
                : 'h-full min-h-0 flex items-center justify-center'
              : spread.leftPage
              ? 'w-full max-w-[1080px]'
              : 'w-full max-w-[520px]'
          }`}
        >
          {/* Stacked Paper Edges Under Book (adds physical magazine thickness) */}
          {!spread.isCoverOnly && !isFullscreen && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none hidden sm:block absolute -bottom-1.5 inset-x-3 h-3 rounded-b-xl bg-gradient-to-b from-slate-200 to-slate-300 dark:from-slate-700 dark:to-slate-800 border-x border-b border-slate-300/80 dark:border-slate-600/70 -z-10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none hidden sm:block absolute -bottom-2.5 inset-x-5 h-2 rounded-b-xl bg-slate-300/80 dark:bg-slate-800/80 -z-20"
              />
            </>
          )}

          {/* Main Book Spread / Single Page Container */}
          <div
            className={`relative grid ${
              spread.leftPage
                ? 'grid-cols-1 md:grid-cols-2 gap-0'
                : 'grid-cols-1'
            } ${isFullscreen ? 'h-full max-h-full items-center' : ''}`}
          >
            {renderPageFace(
              spread.rightPage,
              spread.leftPage ? 'right' : 'single',
              spread.leftPage
            )}

            {spread.leftPage &&
              renderPageFace(spread.leftPage, 'left', spread.rightPage)}

            {/* Real 3D Turning Page Leaf Overlay */}
            {flipState && (
              <div
                aria-hidden="true"
                style={{
                  transformStyle: 'preserve-3d',
                  transformOrigin: leafTransformOrigin,
                  transform: `rotateY(${leafRotateY})`,
                  transition: flipState.isAnimating
                    ? 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'none',
                }}
                className={`pointer-events-none absolute top-0 bottom-0 z-30 ${
                  spread.leftPage
                    ? flipState.dir === 'next'
                      ? 'left-0 w-1/2'
                      : 'right-0 w-1/2'
                    : 'inset-x-0 w-full'
                }`}
              >
                {/* Front side of turning sheet */}
                <div
                  style={{ backfaceVisibility: 'hidden' }}
                  className="absolute inset-0 rounded-xl overflow-hidden bg-white shadow-2xl border border-slate-200/80"
                >
                  <img
                    src={flipState.frontImg}
                    alt=""
                    className="w-full h-full object-contain bg-white"
                  />
                  <div
                    style={{ opacity: shadowOpacity }}
                    className="absolute inset-0 bg-gradient-to-l from-black/45 via-black/15 to-transparent"
                  />
                </div>

                {/* Back side of turning sheet */}
                <div
                  style={{
                    backfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                  className="absolute inset-0 rounded-xl overflow-hidden bg-white shadow-2xl border border-slate-200/80"
                >
                  <img
                    src={flipState.backImg}
                    alt=""
                    className="w-full h-full object-contain bg-white"
                  />
                  <div
                    style={{ opacity: shadowOpacity * 0.7 }}
                    className="absolute inset-0 bg-gradient-to-r from-black/35 via-transparent to-white/25"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Clickable Left/Right Flip Edge Hotspots (Desktop & Tablet) */}
          {canGoPrev && (
            <button
              type="button"
              onClick={() => triggerAnimatedFlip('prev')}
              aria-label="اقلب للصفحة السابقة"
              className={`hidden md:flex items-center justify-center absolute top-1/2 -translate-y-1/2 z-20 min-h-[52px] min-w-[44px] rounded-full glass-icon-btn text-slate-800 dark:text-white shadow-lg transition-transform hover:scale-105 active:scale-95 ${
                isFullscreen ? '-right-12' : '-right-5'
              }`}
            >
              <ArrowRight className="w-5 h-5 text-sky-700 dark:text-sky-300" />
            </button>
          )}

          {canGoNext && (
            <button
              type="button"
              onClick={() => triggerAnimatedFlip('next')}
              aria-label="اقلب للصفحة التالية"
              className={`hidden md:flex items-center justify-center absolute top-1/2 -translate-y-1/2 z-20 min-h-[52px] min-w-[44px] rounded-full bg-sky-600/92 hover:bg-sky-700 text-white border border-sky-300/60 shadow-lg transition-transform hover:scale-105 active:scale-95 ${
                isFullscreen ? '-left-12' : '-left-5'
              }`}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const fullscreenPortal =
    isFullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label="وضع القراءة ملء الشاشة 3D"
            className="fixed inset-0 z-[60] flex flex-col bg-slate-950/94 backdrop-blur-2xl text-white"
          >
            {/* Slim Top Fullscreen Toolbar */}
            <header className="px-3 sm:px-6 py-2.5 border-b border-white/12 bg-slate-900/75 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm font-bold">
                <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">
                  {safePage === 1
                    ? 'غلاف ملزمة الكيمياء الثالث'
                    : spread.leftPage
                    ? `صفحة ${spread.rightPage} – ${spread.leftPage} · ${chapterTitle}`
                    : `صفحة ${spread.rightPage} · ${chapterTitle}`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onOpenQuestionsForPage(spread.rightPage, spread.leftPage)
                  }
                  aria-label="فتح أسئلة الصفحة"
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span>الأسئلة</span>
                </button>

                {isDesktopOrTablet && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreferredMode((m) => (m === 'spread' ? 'single' : 'spread'))
                    }
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
                  >
                    {effectiveMode === 'spread' ? (
                      <>
                        <FileText className="w-4 h-4" />
                        <span className="hidden sm:inline">صفحة</span>
                      </>
                    ) : (
                      <>
                        <Columns2 className="w-4 h-4" />
                        <span className="hidden sm:inline">صفحتان</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setZoomScale((z) => (z >= 1.75 ? 1 : Number((z + 0.35).toFixed(2))))
                  }
                  aria-label={zoomScale > 1 ? 'تصغير التكبير' : 'تكبير الصفحة'}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  {zoomScale > 1 ? (
                    <ZoomOut className="w-4 h-4" />
                  ) : (
                    <ZoomIn className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  aria-label="إغلاق وضع ملء الشاشة"
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5"
                >
                  <Minimize2 className="w-4 h-4" />
                  <span className="hidden sm:inline">خروج</span>
                </button>
              </div>
            </header>

            {/* Full-Screen 3D Page Stage */}
            {renderMagazineStage()}

            {/* Bottom Mobile-Friendly Navigation Strip */}
            <footer className="px-4 py-2.5 border-t border-white/12 bg-slate-900/75 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() => triggerAnimatedFlip('prev')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 disabled:opacity-35 text-xs sm:text-sm font-bold flex items-center gap-1.5"
              >
                <ArrowRight className="w-4 h-4" />
                <span>السابقة</span>
              </button>

              <span className="text-xs font-semibold tabular-nums text-slate-300">
                {spread.leftPage
                  ? `${spread.rightPage}–${spread.leftPage} / ${FLIPBOOK_MAX_PAGE}`
                  : `${spread.rightPage} / ${FLIPBOOK_MAX_PAGE}`}
              </span>

              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => triggerAnimatedFlip('next')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-35 text-xs sm:text-sm font-bold flex items-center gap-1.5"
              >
                <span>التالية</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </footer>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-2.5">
      {/* Compact Flipbook 3D Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-semibold">
          <span>تصفح 3D</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {safePage === 1
              ? 'الغلاف (صفحة 1)'
              : spread.leftPage
              ? `صفحة ${spread.rightPage}–${spread.leftPage} من ${FLIPBOOK_MAX_PAGE}`
              : `صفحة ${spread.rightPage} من ${FLIPBOOK_MAX_PAGE}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isDesktopOrTablet && (
            <button
              type="button"
              onClick={() =>
                setPreferredMode((m) => (m === 'spread' ? 'single' : 'spread'))
              }
              aria-pressed={effectiveMode === 'spread'}
              className="min-h-[38px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
            >
              {effectiveMode === 'spread' ? (
                <>
                  <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>صفحة واحدة</span>
                </>
              ) : (
                <>
                  <Columns2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>صفحتان (مجلة)</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen(true)}
            data-testid="flipbook-fullscreen-btn"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-600/90 hover:bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-sky-600/20"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>ملء الشاشة</span>
          </button>
        </div>
      </div>

      {/* Interactive 3D Magazine Stage */}
      {!isFullscreen && renderMagazineStage()}

      {/* Mobile / Touch Quick Flip Hint + Prev/Next Pill-Free Buttons */}
      <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={() => triggerAnimatedFlip('prev')}
          className="md:hidden min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn disabled:opacity-40 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
        >
          <ArrowRight className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span>اقلب للسابق</span>
        </button>

        <div className="text-[11px] text-slate-600 dark:text-slate-400 text-center flex-1">
          اسحب الصفحة أفقياً أو اضغط الأسهم للقلب · اضغط أيقونة «الأسئلة» فوق الصفحة
        </div>

        <button
          type="button"
          disabled={!canGoNext}
          onClick={() => triggerAnimatedFlip('next')}
          className="md:hidden min-h-[44px] px-3.5 py-2 rounded-xl bg-sky-600 text-white disabled:opacity-40 text-xs font-bold flex items-center gap-1.5"
        >
          <span>اقلب للتالي</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>

      {fullscreenPortal}
    </div>
  );
};
