import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, animate, useMotionValue } from 'motion/react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_COVER_PAGE,
  MALZAMA_LAST_PAGE,
  MALZAMA_CHAPTER_RANGES,
  clampMalzamaViewerPage,
  getMalzamaPage,
  getMalzamaPageImage,
  getChapterIdForMalzamaPage,
  evaluateMalzamaPageQuiz,
  extractMalzamaPageQAs,
} from '../data/malzama/index';
import {
  computeBookFlipDrag,
  computeCylindricalPageCurl,
  type BookFlipDirection,
} from '../utils/bookFlipMath';
import { sanitizeHttpUrl, type ControlLinkSlot } from '../utils/controlLinks';
import type { ChannelAnnouncement } from '../utils/announcements';
import {
  triggerLightHaptic,
  triggerPageCurlLiftHaptic,
  triggerPageCurlThresholdHaptic,
  triggerPageTurnBoundaryHaptic,
} from '../utils/haptics';
const ChannelFeedModal = lazy(() =>
  import('./ChannelFeedModal').then((mod) => ({ default: mod.ChannelFeedModal }))
);
const MalzamaPageModal = lazy(() =>
  import('./MalzamaPageModal').then((mod) => ({ default: mod.MalzamaPageModal }))
);
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Minimize2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';

interface ChaptersViewProps {
  initialPageNumber?: number;
  isActive?: boolean;
  malzamaAnswers: Record<string, string>;
  controlLinks?: ControlLinkSlot[];
  announcements?: ChannelAnnouncement[];
  announcementsLoading?: boolean;
  announcementsError?: string | null;
  isOffline?: boolean;
  isFullscreenMode?: boolean;
  onExitFullscreen?: () => void;
  onRetryAnnouncements?: () => void;
  unreadAnnouncementsCount?: number;
  onMarkAnnouncementsSeen?: () => void;
  onPageChanged: (pageNumber: number, chapterId: number) => void;
  onSelectMalzamaAnswer: (questionId: string, option: string) => void;
  onResetMalzamaPageAnswers: (questionIds: string[]) => void;
}

interface ActiveTurnState {
  turnId: number;
  frontPage: number;
  underPage: number;
  targetPage: number;
  direction: BookFlipDirection;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  stageWidth: number;
  lockedDirection: BookFlipDirection | null;
  canTurn: boolean;
  lastDx: number;
  hasFiredThresholdHaptic: boolean;
  hasFiredBoundaryHaptic: boolean;
}

function resolveCylinderStripsCount(): number {
  if (typeof navigator === 'undefined') return 10;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory;
  if (cores <= 4 || (typeof mem === 'number' && mem <= 4)) {
    return 8;
  }
  return 10;
}

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  initialPageNumber = MALZAMA_COVER_PAGE,
  isActive = true,
  malzamaAnswers,
  controlLinks = [],
  announcements = [],
  announcementsLoading = false,
  announcementsError = null,
  isOffline = false,
  isFullscreenMode = false,
  onExitFullscreen,
  onRetryAnnouncements,
  unreadAnnouncementsCount = 0,
  onMarkAnnouncementsSeen,
  onPageChanged,
  onSelectMalzamaAnswer,
  onResetMalzamaPageAnswers,
}) => {
  const [currentPageNum, setCurrentPageNum] = useState<number>(() =>
    clampMalzamaViewerPage(initialPageNumber)
  );
  const [activeTurn, setActiveTurn] = useState<ActiveTurnState | null>(null);
  const [isQuestionsOpen, setIsQuestionsOpen] = useState<boolean>(false);
  const [hasLoadedQuestionsModal, setHasLoadedQuestionsModal] = useState<boolean>(false);
  const [isChannelOpen, setIsChannelOpen] = useState<boolean>(false);
  const [hasLoadedChannelModal, setHasLoadedChannelModal] = useState<boolean>(false);
  const [loadedPages, setLoadedPages] = useState<Record<number, boolean>>({});
  const [failedPages, setFailedPages] = useState<Record<number, boolean>>({});
  const [imageRetryMap, setImageRetryMap] = useState<Record<number, number>>({});

  const cylinderStripsCount = useMemo(() => resolveCylinderStripsCount(), []);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pageImgRefs = useRef<Record<number, HTMLImageElement | null>>({});
  const stripRefs = useRef<Array<HTMLDivElement | null>>([]);
  const frontSheenRefs = useRef<Array<HTMLDivElement | null>>([]);
  const frontShadeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const backSheenRefs = useRef<Array<HTMLDivElement | null>>([]);
  const backShadeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const underShadowRef = useRef<HTMLDivElement | null>(null);
  const curlRafRef = useRef<number | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const animControlsRef = useRef<{ stop: () => void } | null>(null);
  const isAnimatingTurnRef = useRef<boolean>(false);
  const turnSeqRef = useRef<number>(0);
  const pendingTargetRef = useRef<number | null>(null);

  // GPU MotionValues: resistAngle drives boundary wobble; flipAngle + turnDirMotion drive the 3D cylindrical curl
  const resistAngle = useMotionValue<number>(0);
  const flipAngle = useMotionValue<number>(0);
  const turnDirMotion = useMotionValue<number>(1);

  const applyCylindricalCurlToDom = useCallback(
    (angleDeg: number, dir: number) => {
      const rawT = Math.max(0, Math.min(1, angleDeg / 180));
      // Backward return starts partially curled from right edge (0.68) so it stays framed on mobile
      const effectiveT = dir === -1 ? rawT * 0.68 : rawT;
      const frame = computeCylindricalPageCurl(effectiveT, cylinderStripsCount);

      for (let i = 0; i < frame.strips.length; i++) {
        const pose = frame.strips[i];
        const stripEl = stripRefs.current[i];
        if (stripEl) {
          stripEl.style.transform = `rotateY(${pose.deltaAngleDeg.toFixed(2)}deg)`;
        }
        const frontSheenEl = frontSheenRefs.current[i];
        if (frontSheenEl) {
          frontSheenEl.style.opacity = pose.frontSheen < 0.004 ? '0' : pose.frontSheen.toFixed(3);
        }
        const frontShadeEl = frontShadeRefs.current[i];
        if (frontShadeEl) {
          frontShadeEl.style.opacity = pose.frontShade < 0.004 ? '0' : pose.frontShade.toFixed(3);
        }
        const backSheenEl = backSheenRefs.current[i];
        if (backSheenEl) {
          backSheenEl.style.opacity = pose.backSheen < 0.004 ? '0' : pose.backSheen.toFixed(3);
        }
        const backShadeEl = backShadeRefs.current[i];
        if (backShadeEl) {
          backShadeEl.style.opacity = pose.backShade < 0.004 ? '0' : pose.backShade.toFixed(3);
        }
      }

      const shadowEl = underShadowRef.current;
      if (shadowEl) {
        shadowEl.style.opacity =
          frame.underShadowOpacity < 0.004 ? '0' : frame.underShadowOpacity.toFixed(3);
        shadowEl.style.transform = `translate3d(${frame.underShadowOffsetPct.toFixed(2)}%, 0, 0)`;
      }
    },
    [cylinderStripsCount]
  );

  useEffect(() => {
    if (!activeTurn) return;
    applyCylindricalCurlToDom(flipAngle.get(), turnDirMotion.get());
    const unsubAngle = flipAngle.on('change', () => {
      if (curlRafRef.current !== null) return;
      curlRafRef.current = window.requestAnimationFrame(() => {
        curlRafRef.current = null;
        applyCylindricalCurlToDom(flipAngle.get(), turnDirMotion.get());
      });
    });
    return () => {
      unsubAngle();
      if (curlRafRef.current !== null) {
        window.cancelAnimationFrame(curlRafRef.current);
        curlRafRef.current = null;
      }
    };
  }, [activeTurn, applyCylindricalCurlToDom, flipAngle, turnDirMotion]);

  useEffect(() => {
    setCurrentPageNum(clampMalzamaViewerPage(initialPageNumber));
  }, [initialPageNumber]);

  useEffect(() => {
    return () => {
      animControlsRef.current?.stop();
    };
  }, []);

  const isCoverPage = currentPageNum === MALZAMA_COVER_PAGE;
  const activePage = useMemo(
    () => (isCoverPage ? undefined : getMalzamaPage(currentPageNum)),
    [currentPageNum, isCoverPage]
  );

  const activeChapter = useMemo(() => {
    const chId = activePage ? activePage.chapterId : 1;
    return CHAPTERS_DATA.find((c) => c.id === chId) ?? CHAPTERS_DATA[0];
  }, [activePage]);

  const pageQuizSummary = useMemo(
    () => (activePage ? evaluateMalzamaPageQuiz(activePage, malzamaAnswers) : null),
    [activePage, malzamaAnswers]
  );

  const pageVerbatimQAs = useMemo(
    () => (isCoverPage ? [] : extractMalzamaPageQAs(currentPageNum)),
    [currentPageNum, isCoverPage]
  );

  const totalQuestionsForBadge =
    pageVerbatimQAs.length + (activePage ? activePage.questions.length : 0);

  const markPageLoaded = useCallback((pg: number) => {
    setLoadedPages((prev) => (prev[pg] ? prev : { ...prev, [pg]: true }));
    setFailedPages((prev) => {
      if (!prev[pg]) return prev;
      const next = { ...prev };
      delete next[pg];
      return next;
    });
  }, []);

  const markPageFailed = useCallback((pg: number) => {
    setFailedPages((prev) => (prev[pg] ? prev : { ...prev, [pg]: true }));
  }, []);

  const handleRetryPageImage = useCallback((pg: number) => {
    triggerLightHaptic();
    setFailedPages((prev) => {
      const next = { ...prev };
      delete next[pg];
      return next;
    });
    setLoadedPages((prev) => {
      const next = { ...prev };
      delete next[pg];
      return next;
    });
    setImageRetryMap((prev) => ({ ...prev, [pg]: (prev[pg] ?? 0) + 1 }));
  }, []);

  const preloadedPagesRef = useRef<Set<number>>(new Set());

  const preloadPageImage = useCallback((pg: number) => {
    if (typeof window === 'undefined') return;
    if (pg < MALZAMA_COVER_PAGE || pg > MALZAMA_LAST_PAGE) return;
    if (preloadedPagesRef.current.has(pg)) return;
    preloadedPagesRef.current.add(pg);
    const img = new Image();
    img.src = getMalzamaPageImage(pg);
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  }, []);

  // Preload & pre-decode adjacent pages for zero-flash 3D peeling
  useEffect(() => {
    const neighbors = [currentPageNum - 1, currentPageNum, currentPageNum + 1, currentPageNum + 2];
    for (const n of neighbors) {
      preloadPageImage(n);
    }
  }, [currentPageNum, preloadPageImage]);

  // Warm chapter start pages on browser idle so cross-chapter jumps feel instantaneous
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const warmChapterStarts = () => {
      preloadPageImage(MALZAMA_COVER_PAGE);
      for (const range of MALZAMA_CHAPTER_RANGES) {
        preloadPageImage(range.startPage);
      }
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warmChapterStarts, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmChapterStarts, 700);
    return () => window.clearTimeout(timer);
  }, [preloadPageImage]);

  const commitPage = useCallback(
    (nextPage: number) => {
      const safe = clampMalzamaViewerPage(nextPage);
      const chId = safe === MALZAMA_COVER_PAGE ? 1 : getChapterIdForMalzamaPage(safe);
      triggerLightHaptic();
      setCurrentPageNum(safe);
      onPageChanged(safe, chId);
    },
    [onPageChanged]
  );

  const runProgrammaticFlip = useCallback(
    (targetPage: number) => {
      const safe = clampMalzamaViewerPage(targetPage);
      let basePage = currentPageNum;

      // If an animation was in-flight, settle its pending target first cleanly
      if (isAnimatingTurnRef.current) {
        animControlsRef.current?.stop();
        isAnimatingTurnRef.current = false;
        if (pendingTargetRef.current !== null) {
          basePage = pendingTargetRef.current;
          commitPage(basePage);
          pendingTargetRef.current = null;
        }
      }

      if (safe === basePage) {
        setActiveTurn(null);
        return;
      }

      const direction: BookFlipDirection = safe > basePage ? 1 : -1;
      const frontPage = direction === 1 ? basePage : safe;
      const underPage = direction === 1 ? safe : basePage;
      const mySeq = ++turnSeqRef.current;

      turnDirMotion.set(direction);
      pendingTargetRef.current = safe;
      isAnimatingTurnRef.current = true;
      resistAngle.set(0);
      flipAngle.set(direction === 1 ? 0 : 180);
      setActiveTurn({ turnId: mySeq, frontPage, underPage, targetPage: safe, direction });

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      animControlsRef.current = animate(flipAngle, direction === 1 ? 180 : 0, {
        duration: prefersReducedMotion ? 0.01 : 0.56,
        ease: [0.25, 0.88, 0.35, 1],
        onComplete: () => {
          if (turnSeqRef.current !== mySeq) return;
          pendingTargetRef.current = null;
          commitPage(safe);
          setActiveTurn(null);
          isAnimatingTurnRef.current = false;
        },
      });
    },
    [commitPage, currentPageNum, flipAngle, resistAngle, turnDirMotion]
  );

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const safe = clampMalzamaViewerPage(targetPage);
      const delta = Math.abs(safe - currentPageNum);

      // Single-page steps use the smooth 3D page curl; multi-page / chapter jumps execute immediately (0ms)
      if (delta === 1 && !isAnimatingTurnRef.current) {
        runProgrammaticFlip(safe);
        return;
      }

      animControlsRef.current?.stop();
      isAnimatingTurnRef.current = false;
      pendingTargetRef.current = null;
      turnSeqRef.current += 1;
      setActiveTurn(null);
      resistAngle.set(0);

      if (safe !== currentPageNum) {
        preloadPageImage(safe);
        commitPage(safe);
      }
    },
    [commitPage, currentPageNum, preloadPageImage, resistAngle, runProgrammaticFlip]
  );

  // Keyboard navigation + block print/save/copy/screenshot shortcuts (Point 2 protection)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const hasModifier = e.ctrlKey || e.metaKey;

      if (
        e.key === 'PrintScreen' ||
        (hasModifier && (key === 'p' || key === 's' || key === 'u')) ||
        (hasModifier && e.shiftKey && (key === 's' || key === 'i' || key === 'c' || key === 'j'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key === 'Escape' && isQuestionsOpen) {
        setIsQuestionsOpen(false);
        return;
      }
      if (e.key === 'Escape' && isFullscreenMode && !isChannelOpen) {
        onExitFullscreen?.();
        return;
      }
      if (isQuestionsOpen || isChannelOpen || isAnimatingTurnRef.current) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft' && currentPageNum < MALZAMA_LAST_PAGE) {
        runProgrammaticFlip(currentPageNum + 1);
      } else if (e.key === 'ArrowRight' && currentPageNum > MALZAMA_COVER_PAGE) {
        runProgrammaticFlip(currentPageNum - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    currentPageNum,
    isActive,
    isChannelOpen,
    isFullscreenMode,
    isQuestionsOpen,
    onExitFullscreen,
    runProgrammaticFlip,
  ]);

  // Real-time interactive 3D finger/pointer page curl
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isQuestionsOpen || isChannelOpen || isAnimatingTurnRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const stageEl = stageRef.current;
    const stageWidth = stageEl ? stageEl.getBoundingClientRect().width : 400;

    dragSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      stageWidth,
      lockedDirection: null,
      canTurn: false,
      lastDx: 0,
      hasFiredThresholdHaptic: false,
      hasFiredBoundaryHaptic: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic pointer cannot be captured
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const dx = e.clientX - session.startX;
    const dy = e.clientY - session.startY;
    session.lastDx = dx;

    if (!session.lockedDirection) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        dragSessionRef.current = null;
        return;
      }

      // RTL Arabic book: swipe left-to-right (dx > 0) turns forward to next page; right-to-left (dx < 0) turns back
      const dir: BookFlipDirection = dx > 0 ? 1 : -1;
      const target = dir === 1 ? currentPageNum + 1 : currentPageNum - 1;
      const canTurn = target >= MALZAMA_COVER_PAGE && target <= MALZAMA_LAST_PAGE;

      session.lockedDirection = dir;
      session.canTurn = canTurn;

      if (canTurn) {
        triggerPageCurlLiftHaptic();
        const frontPage = dir === 1 ? currentPageNum : target;
        const underPage = dir === 1 ? target : currentPageNum;
        const mySeq = ++turnSeqRef.current;
        turnDirMotion.set(dir);
        resistAngle.set(0);
        flipAngle.set(dir === 1 ? 0 : 180);
        setActiveTurn({ turnId: mySeq, frontPage, underPage, targetPage: target, direction: dir });
      } else if (!session.hasFiredBoundaryHaptic) {
        session.hasFiredBoundaryHaptic = true;
        triggerPageTurnBoundaryHaptic();
      }
    }

    const dragResult = computeBookFlipDrag({
      dx,
      elapsedMs: performance.now() - session.startTime,
      stageWidth: session.stageWidth,
      direction: session.lockedDirection,
      canTurn: session.canTurn,
    });

    if (session.canTurn) {
      if (dragResult.shouldCommit && !session.hasFiredThresholdHaptic) {
        session.hasFiredThresholdHaptic = true;
        triggerPageCurlThresholdHaptic();
      }
      flipAngle.set(dragResult.angleDeg);
    } else {
      resistAngle.set(dragResult.angleDeg);
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragSessionRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (!session.lockedDirection) return;

    const dir = session.lockedDirection;

    if (!session.canTurn) {
      animate(resistAngle, 0, {
        duration: 0.22,
        ease: [0.22, 1, 0.36, 1],
      });
      return;
    }

    const dragResult = computeBookFlipDrag({
      dx: session.lastDx,
      elapsedMs: performance.now() - session.startTime,
      stageWidth: session.stageWidth,
      direction: dir,
      canTurn: true,
    });

    const targetPage = dir === 1 ? currentPageNum + 1 : currentPageNum - 1;
    const commit = !cancelled && dragResult.shouldCommit;
    const destinationAngle = commit ? (dir === 1 ? 180 : 0) : dir === 1 ? 0 : 180;
    const mySeq = turnSeqRef.current;

    pendingTargetRef.current = commit ? targetPage : null;
    isAnimatingTurnRef.current = true;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    animControlsRef.current = animate(flipAngle, destinationAngle, {
      duration: prefersReducedMotion ? 0.01 : commit ? 0.38 : 0.24,
      ease: [0.22, 1, 0.36, 1],
      onComplete: () => {
        if (turnSeqRef.current !== mySeq) return;
        pendingTargetRef.current = null;
        if (commit) {
          commitPage(targetPage);
        }
        setActiveTurn(null);
        isAnimatingTurnRef.current = false;
      },
    });
  };

  const pageAlt = isCoverPage
    ? 'غلاف ملزمة الكيمياء الثالث — الأستاذ مصطفى الأعرجي'
    : `الصفحة ${currentPageNum} من ملزمة الكيمياء الثالث — ${activePage?.topicTitle ?? ''}`;

  const underlyingPage = activeTurn ? activeTurn.underPage : currentPageNum;

  // Keep current and neighboring pages mounted & GPU-decoded so backward/forward flips never swap img.src mid-paint
  const cachedBasePages = useMemo(() => {
    const candidates = [
      currentPageNum - 1,
      currentPageNum,
      currentPageNum + 1,
      activeTurn?.underPage,
      activeTurn?.frontPage,
    ].filter(
      (p): p is number =>
        typeof p === 'number' && p >= MALZAMA_COVER_PAGE && p <= MALZAMA_LAST_PAGE
    );
    return Array.from(new Set(candidates)).sort((a, b) => a - b);
  }, [activeTurn, currentPageNum]);

  // Ensure cached/pre-decoded images that finished before React attached onLoad never stick on skeleton
  useEffect(() => {
    for (const pg of cachedBasePages) {
      const imgEl = pageImgRefs.current[pg];
      if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        markPageLoaded(pg);
      }
    }
  }, [cachedBasePages, imageRetryMap, markPageLoaded]);

  const isUnderlyingLoaded = Boolean(loadedPages[underlyingPage]);
  const isUnderlyingFailed = Boolean(failedPages[underlyingPage]);
  const activeTurnFrontRetryCount = activeTurn ? (imageRetryMap[activeTurn.frontPage] ?? 0) : 0;
  const activeTurnFrontImgSrc = activeTurn
    ? activeTurnFrontRetryCount > 0
      ? `${getMalzamaPageImage(activeTurn.frontPage)}?retry=${activeTurnFrontRetryCount}`
      : getMalzamaPageImage(activeTurn.frontPage)
    : '';

  const renderCylindricalStripChain = (stripIndex: number): React.ReactNode => {
    if (stripIndex >= cylinderStripsCount) return null;
    const isFirst = stripIndex === 0;
    const isLast = stripIndex === cylinderStripsCount - 1;
    const cornerClass = isFirst
      ? 'rounded-r-xl sm:rounded-r-2xl'
      : isLast
        ? 'rounded-l-xl sm:rounded-l-2xl'
        : '';

    return (
      <div
        key={stripIndex}
        ref={(el) => {
          stripRefs.current[stripIndex] = el;
        }}
        style={{
          width: isFirst ? `${100 / cylinderStripsCount}%` : '100%',
          right: isFirst ? 0 : '100%',
          transformOrigin: 'right center',
          transformStyle: 'preserve-3d',
          willChange: 'transform',
        }}
        className="absolute top-0 bottom-0"
      >
        {/* Front Face Slice */}
        <div
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'translateZ(0.5px) scaleX(1.018)',
          }}
          className={`absolute inset-0 overflow-hidden bg-white ${cornerClass}`}
        >
          <img
            src={activeTurnFrontImgSrc}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            draggable={false}
            style={{
              width: `${cylinderStripsCount * 100}%`,
              right: `-${stripIndex * 100}%`,
              maxWidth: 'none',
            }}
            className="pointer-events-none absolute top-0 bottom-0 h-full object-contain block"
          />
          <div
            ref={(el) => {
              frontSheenRefs.current[stripIndex] = el;
            }}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 bg-gradient-to-l from-white/0 via-white/95 to-white/10"
          />
          <div
            ref={(el) => {
              frontShadeRefs.current[stripIndex] = el;
            }}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 bg-slate-950"
          />
        </div>

        {/* Reverse Back-Face Slice (Visible Along the Rolled 3D Cylinder Wall) */}
        <div
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg) translateZ(0.5px) scaleX(1.018)',
          }}
          className={`absolute inset-0 overflow-hidden bg-[#f8fafc] ${cornerClass}`}
        >
          <img
            src={activeTurnFrontImgSrc}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            draggable={false}
            style={{
              width: `${cylinderStripsCount * 100}%`,
              right: `-${stripIndex * 100}%`,
              maxWidth: 'none',
            }}
            className="pointer-events-none absolute top-0 bottom-0 h-full object-contain block opacity-[0.14]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-l from-slate-900/12 via-white/35 to-slate-900/12"
          />
          <div
            ref={(el) => {
              backSheenRefs.current[stripIndex] = el;
            }}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 bg-gradient-to-l from-white/5 via-white/95 to-white/5"
          />
          <div
            ref={(el) => {
              backShadeRefs.current[stripIndex] = el;
            }}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 bg-slate-950"
          />
        </div>

        {renderCylindricalStripChain(stripIndex + 1)}
      </div>
    );
  };

  const chapterPageGroups = useMemo(
    () =>
      MALZAMA_CHAPTER_RANGES.map((range) => {
        const ch = CHAPTERS_DATA.find((c) => c.id === range.chapterId);
        return {
          chapterId: range.chapterId,
          startPage: range.startPage,
          shortTitle: ch?.shortTitle ?? '',
          label: `الفصل ${range.chapterId}: ${ch?.shortTitle ?? ''}`,
          pages: Array.from(
            { length: range.endPage - range.startPage + 1 },
            (_, idx) => range.startPage + idx
          ),
        };
      }),
    []
  );

  return (
    <section
      aria-label="عارض الملزمة"
      data-testid="malzama-fullscreen-viewer"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`malzama-protected relative flex-1 min-h-0 w-full overflow-hidden flex flex-col select-none ${
        isFullscreenMode ? 'p-1 sm:p-2' : 'pb-[4.5rem] md:pb-2'
      }`}
    >
      {/* Top-Left Corner Square Exit Button (Visible ONLY in Fullscreen Mode) */}
      {isFullscreenMode && (
        <button
          type="button"
          dir="ltr"
          data-testid="malzama-fullscreen-exit-btn"
          aria-label="إلغاء ملء الشاشة وإظهار الأزرار"
          title="إلغاء ملء الشاشة"
          onClick={() => {
            triggerLightHaptic();
            onExitFullscreen?.();
          }}
          className="fixed top-3 left-3 z-50 w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg glass-icon-btn border-2 border-slate-700/75 dark:border-slate-200/75 theme-text-accent shadow-lg flex items-center justify-center transition-transform duration-150 active:scale-[0.93] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
        >
          <Minimize2 className="w-5 h-5" />
        </button>
      )}

      {/* Row 1: Dedicated Top Reader Bar (Non-Overlapping) */}
      {!isFullscreenMode && (
        <div
          dir="ltr"
          className="shrink-0 w-full px-2 sm:px-4 pt-1.5 pb-1 z-20"
        >
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-1.5 sm:gap-3 rounded-2xl glass-nav border px-2 py-1 shadow-xs">
            <button
              type="button"
              onClick={() => {
                triggerLightHaptic();
                setHasLoadedQuestionsModal(true);
                setIsQuestionsOpen(true);
              }}
              aria-label={
                isCoverPage
                  ? 'أختبر معلوماتك — فهرس الفصول'
                  : `أختبر معلوماتك — أسئلة صفحة ${currentPageNum}`
              }
              data-testid="malzama-top-questions-btn"
              className="min-h-[44px] px-2.5 sm:px-3.5 py-1.5 rounded-xl theme-btn-primary text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center justify-center shadow-xs transition-transform duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
            >
              <span>أختبر معلوماتك</span>
              {totalQuestionsForBadge > 0 && (
                <span className="sr-only">({totalQuestionsForBadge} سؤال)</span>
              )}
            </button>

            <div
              data-testid="malzama-top-links"
              className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar"
            >
              {/* Fixed Channel Chat Icon (Always Visible Even With Zero Quick Links) */}
              <button
                type="button"
                onClick={() => {
                  triggerLightHaptic();
                  setHasLoadedChannelModal(true);
                  setIsChannelOpen(true);
                  onMarkAnnouncementsSeen?.();
                }}
                data-testid="malzama-chat-btn"
                aria-label={
                  unreadAnnouncementsCount > 0
                    ? `قناة الإشعارات — ${unreadAnnouncementsCount} إشعار جديد`
                    : 'قناة الإشعارات'
                }
                className="min-h-[44px] h-11 min-w-[44px] px-2 rounded-xl glass-icon-btn flex items-center justify-center gap-1 text-slate-800 dark:text-slate-100 transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] shrink-0"
              >
                <span aria-hidden="true" className="text-base sm:text-lg leading-none">
                  💬
                </span>
                {unreadAnnouncementsCount > 0 && (
                  <span
                    data-testid="malzama-chat-unread"
                    className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold tabular-nums flex items-center justify-center leading-none shadow-xs"
                  >
                    {unreadAnnouncementsCount}
                  </span>
                )}
              </button>

              {controlLinks.slice(0, 4).map((slot) => {
                const safeUrl = sanitizeHttpUrl(slot.url);
                if (!safeUrl) return null;
                return (
                  <a
                    key={slot.id}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`malzama-top-link-${slot.id}`}
                    aria-label={`رابط ${slot.id}`}
                    className="w-11 h-11 rounded-xl glass-icon-btn overflow-hidden p-0.5 flex items-center justify-center transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] shrink-0"
                  >
                    {slot.iconDataUrl ? (
                      <img
                        src={slot.iconDataUrl}
                        alt={`أيقونة الرابط ${slot.id}`}
                        draggable={false}
                        className="w-full h-full object-cover rounded-[10px]"
                      />
                    ) : (
                      <ExternalLink className="w-4 h-4 theme-text-accent" />
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Row 2: Interactive Finger-Tracked 3D Book Stage (Exact Viewport Containment) */}
      <div
        ref={stageRef}
        data-testid="malzama-book-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        style={{ perspective: '1650px', touchAction: 'none' }}
        className="relative flex-1 min-h-0 w-full cursor-grab active:cursor-grabbing"
      >
        <div
          className="absolute inset-y-1 inset-x-1.5 sm:inset-x-4 flex items-center justify-center"
          style={{ containerType: 'size', transformStyle: 'preserve-3d' }}
        >
          {/* Base / Underlying Page Stack (Zero src-swap flash) */}
          <div
            data-testid="malzama-original-page"
            className="relative w-full h-full flex items-center justify-center"
          >
            <motion.div
              style={{
                rotateY: resistAngle,
                transformOrigin: 'right center',
                transformStyle: 'preserve-3d',
              }}
              className="relative w-full h-full flex items-center justify-center"
            >
              <div
                className={`relative rounded-xl sm:rounded-2xl overflow-hidden border border-white/80 dark:border-white/15 bg-white shadow-[0_14px_36px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.58)] flex items-center justify-center ${
                  !isUnderlyingLoaded ? 'w-[min(86vw,430px)] h-[min(60dvh,560px)] max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)]' : ''
                }`}
              >
                {/* Realistic book spine crease on the right edge (RTL binding) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-slate-900/12 via-slate-900/3 to-transparent z-10"
                />
                {/* Moving shadow cast by the rolling paper cylinder onto the page underneath */}
                {activeTurn && (
                  <div
                    ref={underShadowRef}
                    aria-hidden="true"
                    style={{
                      opacity: 0,
                      background:
                        'linear-gradient(90deg, transparent 0%, rgba(2,6,23,0.12) 24%, rgba(2,6,23,0.48) 50%, rgba(2,6,23,0.12) 76%, transparent 100%)',
                    }}
                    className="pointer-events-none absolute inset-y-0 -inset-x-1/2 z-10"
                  />
                )}
                {!isUnderlyingLoaded && !isUnderlyingFailed && (
                  <div
                    data-testid="malzama-page-loading"
                    aria-label={`جارٍ تحميل صفحة ${underlyingPage}`}
                    className="absolute inset-0 z-[3] skeleton-shimmer flex flex-col items-center justify-center gap-3 p-6 text-center"
                  >
                    <div className="w-28 h-3 rounded-full bg-slate-300/60 dark:bg-slate-600/50" />
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      جارٍ تحميل صفحة {underlyingPage}...
                    </span>
                  </div>
                )}
                {isUnderlyingFailed && (
                  <div
                    role="alert"
                    data-testid="malzama-page-error"
                    className="relative z-[4] flex flex-col items-center justify-center gap-3 p-6 text-center max-w-xs"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                      {isOffline ? <WifiOff className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
                    </div>
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isOffline
                        ? 'تعذر فتح هذه الصفحة دون اتصال بالإنترنت'
                        : `تعذر تحميل صفحة ${underlyingPage}`}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isOffline
                        ? 'تأكد من اتصال الإنترنت لفتح الصفحات غير المحفوظة مسبقاً.'
                        : 'تحقق من اتصالك بالشبكة ثم اضغط إعادة المحاولة.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleRetryPageImage(underlyingPage)}
                      data-testid="malzama-page-retry-btn"
                      className="min-h-[44px] px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>إعادة المحاولة</span>
                    </button>
                  </div>
                )}
                {cachedBasePages.map((pg) => {
                  const isVisible = pg === underlyingPage;
                  const isFailed = Boolean(failedPages[pg]);
                  const retryCount = imageRetryMap[pg] ?? 0;
                  const imgSrc =
                    retryCount > 0 ? `${getMalzamaPageImage(pg)}?retry=${retryCount}` : getMalzamaPageImage(pg);
                  return (
                    <img
                      key={`${pg}-${retryCount}`}
                      ref={(el) => {
                        pageImgRefs.current[pg] = el;
                      }}
                      src={imgSrc}
                      alt={isVisible ? pageAlt : ''}
                      aria-hidden={isVisible && !isFailed ? undefined : true}
                      loading="eager"
                      decoding="async"
                      draggable={false}
                      onLoad={() => markPageLoaded(pg)}
                      onError={() => markPageFailed(pg)}
                      className={
                        isVisible && !isFailed
                          ? 'pointer-events-none relative z-[2] max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-auto h-auto object-contain block contrast-[1.02]'
                          : 'pointer-events-none absolute inset-0 z-0 max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-full h-full object-contain opacity-0'
                      }
                    />
                  );
                })}
              </div>
            </motion.div>
          </div>

          {/* Segmented 3D Cylindrical Edge-Roll Turning Page Sheet with Specular Sheen */}
          {activeTurn && (
            <div
              key={activeTurn.turnId}
              data-testid="malzama-3d-flip-sheet"
              className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
              style={{ transformStyle: 'preserve-3d' }}
            >
              <div
                style={{ transformStyle: 'preserve-3d' }}
                className="relative flex items-center justify-center"
              >
                {/* Invisible layout spacer matches exact rendered page dimensions pixel-for-pixel */}
                <img
                  src={activeTurnFrontImgSrc}
                  alt=""
                  aria-hidden="true"
                  loading="eager"
                  decoding="async"
                  draggable={false}
                  className="invisible pointer-events-none max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-auto h-auto object-contain block"
                />
                <div
                  style={{ transformStyle: 'preserve-3d' }}
                  className="absolute inset-0"
                >
                  {renderCylindricalStripChain(0)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Compact Unified Chapter & Page Quick-Navigation Dock (Non-Overlapping) */}
      {!isFullscreenMode && (
        <div dir="rtl" className="shrink-0 w-full px-2 sm:px-4 pt-0.5 pb-1 z-20">
          <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between gap-1 md:gap-2 px-2 py-1 rounded-2xl glass-nav border shadow-sm">
            {/* 1-Tap Chapter Jump Strip */}
            <div
              role="navigation"
              aria-label="الانتقال السريع بين فصول الملزمة"
              data-testid="malzama-chapter-quick-bar"
              className="w-full md:w-auto flex items-center justify-start sm:justify-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar"
            >
              <button
                type="button"
                onClick={() => jumpToPage(MALZAMA_COVER_PAGE)}
                onPointerEnter={() => preloadPageImage(MALZAMA_COVER_PAGE)}
                title="غلاف الملزمة (ص 1)"
                className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  isCoverPage
                    ? 'theme-btn-primary shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/75'
                }`}
              >
                الغلاف
              </button>
              {chapterPageGroups.map((ch) => {
                const isCurrent = !isCoverPage && activeChapter.id === ch.chapterId;
                return (
                  <button
                    key={ch.chapterId}
                    type="button"
                    onClick={() => jumpToPage(ch.startPage)}
                    onPointerEnter={() => preloadPageImage(ch.startPage)}
                    onFocus={() => preloadPageImage(ch.startPage)}
                    title={`${ch.label} (ص ${ch.startPage})`}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`min-h-[34px] min-w-[27px] sm:min-w-[34px] px-1 sm:px-2 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                      isCurrent
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/75'
                    }`}
                  >
                    ف{ch.chapterId}
                  </button>
                );
              })}
            </div>

            <span className="hidden md:block w-px h-5 bg-slate-300/60 dark:bg-slate-700/70 shrink-0" aria-hidden="true" />

            {/* Quick Prev / Page Dropdown / Next */}
            <div className="flex items-center justify-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => runProgrammaticFlip(currentPageNum - 1)}
                disabled={currentPageNum <= MALZAMA_COVER_PAGE}
                aria-label="الصفحة السابقة"
                className="min-h-[36px] min-w-[36px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <label htmlFor="malzama-quick-page" className="sr-only">
                الانتقال السريع إلى صفحة
              </label>
              <select
                id="malzama-quick-page"
                aria-label="الانتقال السريع إلى صفحة"
                value={currentPageNum}
                onChange={(e) => jumpToPage(Number(e.target.value))}
                className="min-h-[36px] px-1.5 bg-transparent text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums cursor-pointer focus:outline-none text-center"
              >
                <option value={1} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  ص 1 · الغلاف
                </option>
                {chapterPageGroups.map((group) => (
                  <optgroup
                    key={group.chapterId}
                    label={group.label}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {group.pages.map((pg) => (
                      <option key={pg} value={pg}>
                        ص {pg} — الفصل {group.chapterId}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                / {MALZAMA_LAST_PAGE}
              </span>

              <button
                type="button"
                onClick={() => runProgrammaticFlip(currentPageNum + 1)}
                disabled={currentPageNum >= MALZAMA_LAST_PAGE}
                aria-label="الصفحة التالية"
                className="min-h-[36px] min-w-[36px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lazy-Loaded Questions & Chapter Index Modal */}
      {hasLoadedQuestionsModal && (
        <Suspense fallback={null}>
          <MalzamaPageModal
            isOpen={isQuestionsOpen}
            isCoverPage={isCoverPage}
            currentPageNum={currentPageNum}
            activeChapterId={activeChapter.id}
            activeChapterTitle={activeChapter.title}
            activePage={activePage}
            pageVerbatimQAs={pageVerbatimQAs}
            pageQuizSummary={pageQuizSummary}
            malzamaAnswers={malzamaAnswers}
            onClose={() => setIsQuestionsOpen(false)}
            onJumpToPage={jumpToPage}
            onSelectMalzamaAnswer={onSelectMalzamaAnswer}
            onResetMalzamaPageAnswers={onResetMalzamaPageAnswers}
          />
        </Suspense>
      )}

      {hasLoadedChannelModal && (
        <Suspense fallback={null}>
          <ChannelFeedModal
            isOpen={isChannelOpen}
            announcements={announcements}
            isLoading={announcementsLoading}
            errorMessage={announcementsError}
            isOffline={isOffline}
            onRetry={onRetryAnnouncements}
            onClose={() => {
              setIsChannelOpen(false);
              onMarkAnnouncementsSeen?.();
            }}
          />
        </Suspense>
      )}
    </section>
  );
};
