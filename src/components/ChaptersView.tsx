import React, {
  Suspense,
  lazy,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { motion, animate, useMotionValue } from 'motion/react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_COVER_PAGE,
  MALZAMA_LAST_PAGE,
  MALZAMA_CHAPTER_RANGES,
  clampMalzamaViewerPage,
  getMalzamaPageImage,
  getChapterIdForMalzamaPage,
} from '../data/malzama/meta';
import {
  computeBookFlipDrag,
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
import type { BottomNavPhase } from './HeaderNav';
import { CylindricalFlipOverlay } from './CylindricalFlipOverlay';
import { OfflineDownloadButton } from './OfflineDownloadButton';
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
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface ChaptersViewProps {
  initialPageNumber?: number;
  isActive?: boolean;
  isLimitedAccess?: boolean;
  onRequestUnlock?: (featureTitle: string) => void;
  bottomNavPhase?: BottomNavPhase;
  onRevealBottomNav?: () => void;
  onToggleBottomNav?: () => void;
  onModalOpenChange?: (isOpen: boolean) => void;
  malzamaAnswers: Record<string, string>;
  controlLinks?: ControlLinkSlot[];
  announcements?: ChannelAnnouncement[];
  announcementsLoading?: boolean;
  announcementsError?: string | null;
  isOffline?: boolean;
  isFullscreenMode?: boolean;
  onEnterFullscreen?: () => void;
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
  id: number;
  startX: number;
  startY: number;
  startTime: number;
  lastSampleX: number;
  lastSampleTime: number;
  prevSampleX: number;
  prevSampleTime: number;
  recentVelocityPxPerMs: number;
  lockOffsetX: number;
  stageWidth: number;
  lockedDirection: BookFlipDirection | null;
  yieldedToScroll: boolean;
  canTurn: boolean;
  lastDx: number;
  lastDy: number;
  hasFiredThresholdHaptic: boolean;
  hasFiredBoundaryHaptic: boolean;
}

interface ChapterPageGroup {
  chapterId: number;
  startPage: number;
  shortTitle: string;
  label: string;
  pages: number[];
}

const formatShortChapterSuffix = (chapterId: number): string => `ف${chapterId}`;
const formatFullChapterSuffix = (chapterId: number): string => `الفصل ${chapterId}`;

const MalzamaPageSelectOptions = React.memo<{
  groups: ChapterPageGroup[];
  formatChapterSuffix: (chapterId: number) => string;
}>(({ groups, formatChapterSuffix }) => (
  <>
    <option value={1} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      ص 1 · الغلاف
    </option>
    {groups.map((group) => (
      <optgroup
        key={group.chapterId}
        label={group.label}
        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
      >
        {group.pages.map((pg) => (
          <option key={pg} value={pg}>
            ص {pg} — {formatChapterSuffix(group.chapterId)}
          </option>
        ))}
      </optgroup>
    ))}
  </>
));

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  initialPageNumber = MALZAMA_COVER_PAGE,
  isActive = true,
  isLimitedAccess = false,
  onRequestUnlock,
  bottomNavPhase = 'visible',
  onRevealBottomNav,
  onToggleBottomNav,
  onModalOpenChange,
  malzamaAnswers,
  controlLinks = [],
  announcements = [],
  announcementsLoading = false,
  announcementsError = null,
  isOffline = false,
  isFullscreenMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onRetryAnnouncements,
  unreadAnnouncementsCount = 0,
  onMarkAnnouncementsSeen,
  onPageChanged,
  onSelectMalzamaAnswer,
  onResetMalzamaPageAnswers,
}) => {
  const isBottomNavHidden = bottomNavPhase === 'hidden';
  const isBottomNavTranslucent = bottomNavPhase === 'translucent';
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
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 390, height: 844 }
  );
  const [userWideMode, setUserWideMode] = useState<'auto' | 'single' | 'width'>('auto');
  const [zoomPct, setZoomPct] = useState<number>(100);

  useEffect(() => {
    onModalOpenChange?.(isQuestionsOpen || isChannelOpen);
  }, [isQuestionsOpen, isChannelOpen, onModalOpenChange]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  const isWideLandscape = viewportSize.width >= 640 && viewportSize.width > viewportSize.height;
  const activeWideMode: 'single' | 'width' = !isWideLandscape
    ? 'width'
    : userWideMode !== 'auto'
      ? userWideMode
      : 'width';
  const isWidthZoomMode = isWideLandscape && activeWideMode === 'width';
  const isFullWidthScrollMode = !isWideLandscape || activeWideMode === 'width';

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pageCardRef = useRef<HTMLDivElement | null>(null);
  const pageImgRefs = useRef<Record<number, HTMLImageElement | null>>({});
  const curlPerspectiveOriginYRef = useRef<number>(50);
  const touchSessionRef = useRef<DragSession | null>(null);
  const pointerSessionRef = useRef<DragSession | null>(null);
  const animControlsRef = useRef<{ stop: () => void } | null>(null);
  const resistAnimControlsRef = useRef<{ stop: () => void } | null>(null);
  const animSafetyTimerRef = useRef<number | null>(null);
  const animStartRafRef = useRef<number | null>(null);
  const isAnimatingTurnRef = useRef<boolean>(false);
  const turnSeqRef = useRef<number>(0);
  const pendingTargetRef = useRef<number | null>(null);
  const currentPageRef = useRef<number>(clampMalzamaViewerPage(initialPageNumber));
  const prevScrollModeRef = useRef<boolean>(isFullWidthScrollMode);

  // Latest state refs so native non-passive touch listeners never read stale values
  const isFullWidthScrollModeRef = useRef<boolean>(isFullWidthScrollMode);
  const isModalOpenRef = useRef<boolean>(false);
  const onPageChangedRef = useRef(onPageChanged);
  const onToggleBottomNavRef = useRef(onToggleBottomNav);

  useEffect(() => {
    isFullWidthScrollModeRef.current = isFullWidthScrollMode;
  }, [isFullWidthScrollMode]);

  useEffect(() => {
    isModalOpenRef.current = isQuestionsOpen || isChannelOpen;
  }, [isQuestionsOpen, isChannelOpen]);

  useEffect(() => {
    onPageChangedRef.current = onPageChanged;
  }, [onPageChanged]);

  useEffect(() => {
    onToggleBottomNavRef.current = onToggleBottomNav;
  }, [onToggleBottomNav]);

  // GPU MotionValues: resistAngle drives boundary wobble; flipAngle drives the 3D cylindrical roll
  const resistAngle = useMotionValue<number>(0);
  const flipAngle = useMotionValue<number>(0);

  const cancelPendingAnimationStart = useCallback(() => {
    if (animStartRafRef.current !== null) {
      window.cancelAnimationFrame(animStartRafRef.current);
      animStartRafRef.current = null;
    }
  }, []);

  const clearAnimSafetyTimer = useCallback(() => {
    if (animSafetyTimerRef.current !== null) {
      window.clearTimeout(animSafetyTimerRef.current);
      animSafetyTimerRef.current = null;
    }
  }, []);

  const resolvePerspectiveOriginY = useCallback((): number => {
    if (!isFullWidthScrollModeRef.current) return 50;
    const stageEl = stageRef.current;
    const cardEl = pageCardRef.current;
    if (!stageEl || !cardEl) return 50;
    const cardHeight = cardEl.offsetHeight;
    const stageHeight = stageEl.clientHeight;
    if (cardHeight <= stageHeight + 12 || cardHeight <= 0) return 50;
    const visibleMidY = stageEl.scrollTop + stageHeight * 0.5;
    return Math.max(18, Math.min(82, (visibleMidY / cardHeight) * 100));
  }, []);

  useEffect(() => {
    const synced = clampMalzamaViewerPage(initialPageNumber);
    currentPageRef.current = synced;
    setCurrentPageNum(synced);
  }, [initialPageNumber]);

  useEffect(() => {
    currentPageRef.current = currentPageNum;
  }, [currentPageNum]);

  useEffect(() => {
    if (prevScrollModeRef.current === isFullWidthScrollMode) return;
    prevScrollModeRef.current = isFullWidthScrollMode;
    cancelPendingAnimationStart();
    animControlsRef.current?.stop();
    animControlsRef.current = null;
    resistAnimControlsRef.current?.stop();
    clearAnimSafetyTimer();
    isAnimatingTurnRef.current = false;
    pendingTargetRef.current = null;
    touchSessionRef.current = null;
    pointerSessionRef.current = null;
    turnSeqRef.current += 1;
    setActiveTurn(null);
    resistAngle.set(0);
  }, [cancelPendingAnimationStart, clearAnimSafetyTimer, isFullWidthScrollMode, resistAngle]);

  useEffect(() => {
    return () => {
      cancelPendingAnimationStart();
      animControlsRef.current?.stop();
      resistAnimControlsRef.current?.stop();
      clearAnimSafetyTimer();
      touchSessionRef.current = null;
      pointerSessionRef.current = null;
    };
  }, [cancelPendingAnimationStart, clearAnimSafetyTimer]);

  const isCoverPage = currentPageNum === MALZAMA_COVER_PAGE;
  const activeChapter = useMemo(() => {
    const chId = isCoverPage ? 1 : getChapterIdForMalzamaPage(currentPageNum);
    return CHAPTERS_DATA.find((c) => c.id === chId) ?? CHAPTERS_DATA[0];
  }, [currentPageNum, isCoverPage]);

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
    const cache = preloadedPagesRef.current;
    if (cache.has(pg)) return;
    if (cache.size >= 24) {
      const oldest = cache.values().next().value;
      if (oldest !== undefined) {
        cache.delete(oldest);
      }
    }
    cache.add(pg);
    const img = new Image();
    img.decoding = 'async';
    img.src = getMalzamaPageImage(pg);
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  }, []);

  // Preload current page +-2 so swipe targets are already GPU-decoded on mobile
  useEffect(() => {
    const neighbors = [
      currentPageNum - 1,
      currentPageNum,
      currentPageNum + 1,
      currentPageNum + 2,
      currentPageNum - 2,
    ];
    for (const n of neighbors) {
      preloadPageImage(n);
    }
  }, [currentPageNum, preloadPageImage]);

  useEffect(() => {
    if (isFullWidthScrollMode && stageRef.current) {
      if (typeof stageRef.current.scrollTo === 'function') {
        stageRef.current.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        stageRef.current.scrollTop = 0;
      }
    }
  }, [currentPageNum, isFullWidthScrollMode]);

  const commitPage = useCallback((nextPage: number) => {
    const safe = clampMalzamaViewerPage(nextPage);
    const chId = safe === MALZAMA_COVER_PAGE ? 1 : getChapterIdForMalzamaPage(safe);
    currentPageRef.current = safe;
    triggerLightHaptic();
    setCurrentPageNum(safe);
    onPageChangedRef.current(safe, chId);
  }, []);

  const settleInFlightTurn = useCallback(() => {
    if (!isAnimatingTurnRef.current) return currentPageRef.current;
    cancelPendingAnimationStart();
    animControlsRef.current?.stop();
    animControlsRef.current = null;
    clearAnimSafetyTimer();
    isAnimatingTurnRef.current = false;
    turnSeqRef.current += 1;
    let settledPage = currentPageRef.current;
    if (pendingTargetRef.current !== null) {
      settledPage = pendingTargetRef.current;
      pendingTargetRef.current = null;
      commitPage(settledPage);
    }
    setActiveTurn(null);
    return settledPage;
  }, [cancelPendingAnimationStart, clearAnimSafetyTimer, commitPage]);

  const getAdjacentPage = useCallback(
    (dir: BookFlipDirection): number => clampMalzamaViewerPage(currentPageRef.current + dir),
    []
  );

  const runProgrammaticFlip = useCallback(
    (targetPage: number) => {
      const safe = clampMalzamaViewerPage(targetPage);
      const basePage = settleInFlightTurn();

      if (safe === basePage) {
        setActiveTurn(null);
        return;
      }

      preloadPageImage(safe);
      const direction: BookFlipDirection = safe > basePage ? 1 : -1;
      const frontPage = direction === 1 ? basePage : safe;
      const underPage = direction === 1 ? safe : basePage;
      const mySeq = ++turnSeqRef.current;

      curlPerspectiveOriginYRef.current = resolvePerspectiveOriginY();
      pendingTargetRef.current = safe;
      isAnimatingTurnRef.current = true;
      resistAngle.set(0);
      flipAngle.set(direction === 1 ? 0 : 180);
      setActiveTurn({ turnId: mySeq, frontPage, underPage, targetPage: safe, direction });

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const durationSec = prefersReducedMotion ? 0.34 : 0.72;

      const finishProgrammatic = () => {
        if (turnSeqRef.current !== mySeq || !isAnimatingTurnRef.current) return;
        clearAnimSafetyTimer();
        cancelPendingAnimationStart();
        animControlsRef.current?.stop();
        animControlsRef.current = null;
        pendingTargetRef.current = null;
        commitPage(safe);
        setActiveTurn(null);
        isAnimatingTurnRef.current = false;
      };

      cancelPendingAnimationStart();
      animStartRafRef.current = window.requestAnimationFrame(() => {
        animStartRafRef.current = null;
        if (turnSeqRef.current !== mySeq || !isAnimatingTurnRef.current) return;
        clearAnimSafetyTimer();
        animSafetyTimerRef.current = window.setTimeout(
          finishProgrammatic,
          Math.ceil(durationSec * 1000) + 260
        );
        animControlsRef.current = animate(flipAngle, direction === 1 ? 180 : 0, {
          duration: durationSec,
          ease: [0.22, 0.86, 0.32, 1],
          onComplete: finishProgrammatic,
        });
      });
    },
    [
      cancelPendingAnimationStart,
      clearAnimSafetyTimer,
      commitPage,
      flipAngle,
      preloadPageImage,
      resistAngle,
      resolvePerspectiveOriginY,
      settleInFlightTurn,
    ]
  );

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const safe = clampMalzamaViewerPage(targetPage);
      const delta = Math.abs(safe - currentPageRef.current);

      if (delta === 1 && !isAnimatingTurnRef.current) {
        runProgrammaticFlip(safe);
        return;
      }

      cancelPendingAnimationStart();
      animControlsRef.current?.stop();
      animControlsRef.current = null;
      clearAnimSafetyTimer();
      isAnimatingTurnRef.current = false;
      pendingTargetRef.current = null;
      turnSeqRef.current += 1;
      setActiveTurn(null);
      resistAngle.set(0);

      if (safe !== currentPageRef.current) {
        preloadPageImage(safe);
        commitPage(safe);
      }
    },
    [
      cancelPendingAnimationStart,
      clearAnimSafetyTimer,
      commitPage,
      preloadPageImage,
      resistAngle,
      runProgrammaticFlip,
    ]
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
        runProgrammaticFlip(getAdjacentPage(1));
      } else if (e.key === 'ArrowRight' && currentPageNum > MALZAMA_COVER_PAGE) {
        runProgrammaticFlip(getAdjacentPage(-1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    currentPageNum,
    getAdjacentPage,
    isActive,
    isChannelOpen,
    isFullscreenMode,
    isQuestionsOpen,
    onExitFullscreen,
    runProgrammaticFlip,
  ]);

  // Shared drag helpers for both native non-passive touch (mobile) and mouse/pen pointer events
  const createDragSession = useCallback(
    (id: number, clientX: number, clientY: number): DragSession => {
      const stageEl = stageRef.current;
      const stageWidth = stageEl ? stageEl.getBoundingClientRect().width : 390;
      const now = performance.now();
      return {
        id,
        startX: clientX,
        startY: clientY,
        startTime: now,
        lastSampleX: clientX,
        lastSampleTime: now,
        prevSampleX: clientX,
        prevSampleTime: now,
        recentVelocityPxPerMs: 0,
        lockOffsetX: 0,
        stageWidth,
        lockedDirection: null,
        yieldedToScroll: false,
        canTurn: false,
        lastDx: 0,
        lastDy: 0,
        hasFiredThresholdHaptic: false,
        hasFiredBoundaryHaptic: false,
      };
    },
    []
  );

  const advanceDragSession = useCallback(
    (
      session: DragSession,
      clientX: number,
      clientY: number,
      onLockHorizontal?: () => void
    ): boolean => {
      if (session.yieldedToScroll) return false;

      const now = performance.now();
      const dx = clientX - session.startX;
      const dy = clientY - session.startY;
      session.lastDx = dx;
      session.lastDy = dy;

      if (now - session.lastSampleTime >= 24) {
        session.prevSampleX = session.lastSampleX;
        session.prevSampleTime = session.lastSampleTime;
        session.lastSampleX = clientX;
        session.lastSampleTime = now;
      }
      const vDt = Math.max(12, now - session.prevSampleTime);
      session.recentVelocityPxPerMs = (clientX - session.prevSampleX) / vDt;

      if (!session.lockedDirection) {
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        if (Math.hypot(absDx, absDy) < 6) return false;

        if (isFullWidthScrollModeRef.current) {
          // Yield to vertical page reading ONLY when vertical drag is clearly dominant
          if (absDy > 11 && absDy > absDx * 1.45) {
            session.yieldedToScroll = true;
            return false;
          }
          // Tolerant lock (0.78) accepts natural thumb arcs during left-to-right swipes
          if (absDx < 7 || absDx < absDy * 0.78) return false;
        } else {
          if (absDy > absDx * 1.4 && absDy > 12) {
            session.yieldedToScroll = true;
            return false;
          }
          if (absDx < 6 || absDx < absDy * 0.65) return false;
        }

        // RTL Arabic book: swipe left-to-right (dx > 0) turns forward; right-to-left (dx < 0) turns back
        const dir: BookFlipDirection = dx > 0 ? 1 : -1;
        const basePage = currentPageRef.current;
        const target = clampMalzamaViewerPage(basePage + dir);
        const canTurn = target !== basePage;

        session.lockedDirection = dir;
        session.lockOffsetX = dx * 0.68;
        session.canTurn = canTurn;
        onLockHorizontal?.();

        if (canTurn) {
          preloadPageImage(target);
          triggerPageCurlLiftHaptic();
          const frontPage = dir === 1 ? basePage : target;
          const underPage = dir === 1 ? target : basePage;
          const mySeq = ++turnSeqRef.current;
          curlPerspectiveOriginYRef.current = resolvePerspectiveOriginY();
          resistAngle.set(0);
          flipAngle.set(dir === 1 ? 0 : 174);
          setActiveTurn({ turnId: mySeq, frontPage, underPage, targetPage: target, direction: dir });
        } else if (!session.hasFiredBoundaryHaptic) {
          session.hasFiredBoundaryHaptic = true;
          triggerPageTurnBoundaryHaptic();
        }
      }

      const effectiveDx = dx - session.lockOffsetX;
      const dragResult = computeBookFlipDrag({
        dx: effectiveDx,
        elapsedMs: now - session.startTime,
        stageWidth: session.stageWidth,
        direction: session.lockedDirection,
        canTurn: session.canTurn,
        recentVelocityPxPerMs: session.recentVelocityPxPerMs,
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

      return true;
    },
    [flipAngle, preloadPageImage, resistAngle, resolvePerspectiveOriginY]
  );

  const concludeDragSession = useCallback(
    (session: DragSession, clientX: number, clientY: number, cancelled: boolean) => {
      if (session.yieldedToScroll) return;

      const finalDx = Number.isFinite(clientX) ? clientX - session.startX : session.lastDx;
      const finalDy = Number.isFinite(clientY) ? clientY - session.startY : session.lastDy;
      const elapsed = performance.now() - session.startTime;

      if (!session.lockedDirection) {
        const absDx = Math.abs(finalDx);
        const absDy = Math.abs(finalDy);
        // Fast single-frame mobile flick recovery when browser skips intermediate move samples
        if (!cancelled && absDx >= 28 && absDx > absDy * 1.15 && elapsed < 380) {
          const dir: BookFlipDirection = finalDx > 0 ? 1 : -1;
          const target = clampMalzamaViewerPage(currentPageRef.current + dir);
          if (target !== currentPageRef.current) {
            runProgrammaticFlip(target);
          } else {
            triggerPageTurnBoundaryHaptic();
          }
          return;
        }
        if (!cancelled && absDx < 10 && absDy < 10 && elapsed < 380) {
          onToggleBottomNavRef.current?.();
        }
        return;
      }

      const dir = session.lockedDirection;

      if (!session.canTurn) {
        resistAnimControlsRef.current?.stop();
        resistAnimControlsRef.current = animate(resistAngle, 0, {
          duration: 0.2,
          ease: [0.22, 1, 0.36, 1],
        });
        return;
      }

      const effectiveDx = finalDx - session.lockOffsetX;
      const dragResult = computeBookFlipDrag({
        dx: effectiveDx,
        elapsedMs: elapsed,
        stageWidth: session.stageWidth,
        direction: dir,
        canTurn: true,
        recentVelocityPxPerMs: session.recentVelocityPxPerMs,
      });

      const basePage = currentPageRef.current;
      const targetPage = clampMalzamaViewerPage(basePage + dir);
      const commit =
        targetPage !== basePage &&
        (cancelled ? dragResult.shouldCommit || dragResult.progress >= 0.2 : dragResult.shouldCommit);

      const destinationAngle = commit ? (dir === 1 ? 180 : 0) : dir === 1 ? 0 : 180;
      const mySeq = turnSeqRef.current;
      const currentAngle = flipAngle.get();
      const remainingRatio = Math.abs(destinationAngle - currentAngle) / 180;

      const finalizeTurn = () => {
        if (turnSeqRef.current !== mySeq) return;
        clearAnimSafetyTimer();
        pendingTargetRef.current = null;
        if (commit) {
          commitPage(targetPage);
        }
        setActiveTurn(null);
        isAnimatingTurnRef.current = false;
      };

      if (Math.abs(destinationAngle - currentAngle) < 0.5) {
        finalizeTurn();
        return;
      }

      pendingTargetRef.current = commit ? targetPage : null;
      isAnimatingTurnRef.current = true;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const speedBoost = Math.min(0.12, Math.abs(session.recentVelocityPxPerMs) * 0.08);
      const settleDuration = prefersReducedMotion
        ? 0.3
        : Math.max(
            0.34,
            Math.min(0.64, (commit ? 0.62 : 0.38) * Math.max(0.48, remainingRatio) - speedBoost)
          );

      clearAnimSafetyTimer();
      animSafetyTimerRef.current = window.setTimeout(
        finalizeTurn,
        Math.ceil(settleDuration * 1000) + 120
      );

      animControlsRef.current = animate(flipAngle, destinationAngle, {
        duration: settleDuration,
        ease: [0.22, 1, 0.36, 1],
        onComplete: finalizeTurn,
      });
    },
    [
      clearAnimSafetyTimer,
      commitPage,
      flipAngle,
      resistAngle,
      runProgrammaticFlip,
    ]
  );

  // Native non-passive touch listeners lock horizontal curl BEFORE Android Chrome hijacks pan-y
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const findTouchInList = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const onTouchStart = (ev: TouchEvent) => {
      if (isModalOpenRef.current) return;
      if (ev.touches.length !== 1) {
        // Multi-touch (e.g. pinch zoom): abort idle drag cleanly without blocking zoom
        const active = touchSessionRef.current;
        if (active && !active.lockedDirection) {
          touchSessionRef.current = null;
        }
        return;
      }

      const targetEl = ev.target as HTMLElement | null;
      if (targetEl?.closest('button, a, select, input')) return;

      if (isAnimatingTurnRef.current) {
        settleInFlightTurn();
      }

      const t = ev.touches[0];
      touchSessionRef.current = createDragSession(t.identifier, t.clientX, t.clientY);
      preloadPageImage(currentPageRef.current + 1);
      preloadPageImage(currentPageRef.current - 1);
    };

    const onTouchMove = (ev: TouchEvent) => {
      const session = touchSessionRef.current;
      if (!session) return;
      if (ev.touches.length !== 1) {
        if (!session.lockedDirection) {
          touchSessionRef.current = null;
        }
        return;
      }

      const t = findTouchInList(ev.touches, session.id);
      if (!t) return;

      const isFlipLocked = advanceDragSession(session, t.clientX, t.clientY, () => {
        if (ev.cancelable) {
          ev.preventDefault();
        }
      });

      if (isFlipLocked && session.lockedDirection && ev.cancelable) {
        ev.preventDefault();
      }
    };

    const handleTouchFinish = (ev: TouchEvent, cancelled: boolean) => {
      const session = touchSessionRef.current;
      if (!session) return;
      const t = findTouchInList(ev.changedTouches, session.id);
      if (!t && ev.touches.length > 0) return;

      touchSessionRef.current = null;
      const endX = t ? t.clientX : session.startX + session.lastDx;
      const endY = t ? t.clientY : session.startY + session.lastDy;
      concludeDragSession(session, endX, endY, cancelled);
    };

    const onTouchEnd = (ev: TouchEvent) => handleTouchFinish(ev, false);
    const onTouchCancel = (ev: TouchEvent) => handleTouchFinish(ev, true);

    stageEl.addEventListener('touchstart', onTouchStart, { passive: true });
    stageEl.addEventListener('touchmove', onTouchMove, { passive: false });
    stageEl.addEventListener('touchend', onTouchEnd, { passive: true });
    stageEl.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      stageEl.removeEventListener('touchstart', onTouchStart);
      stageEl.removeEventListener('touchmove', onTouchMove);
      stageEl.removeEventListener('touchend', onTouchEnd);
      stageEl.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [advanceDragSession, concludeDragSession, createDragSession, preloadPageImage, settleInFlightTurn]);

  // Mouse & stylus pointer handlers (touch is handled exclusively by native listeners above)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (isQuestionsOpen || isChannelOpen) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pointerSessionRef.current) return;

    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, select, input')) return;

    if (isAnimatingTurnRef.current) {
      settleInFlightTurn();
    }

    pointerSessionRef.current = createDragSession(e.pointerId, e.clientX, e.clientY);
    try {
      if (!isFullWidthScrollMode) {
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if synthetic pointer cannot be captured
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const session = pointerSessionRef.current;
    if (!session || session.id !== e.pointerId) return;

    advanceDragSession(session, e.clientX, e.clientY, () => {
      if (isFullWidthScrollModeRef.current) {
        try {
          stageRef.current?.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if synthetic pointer cannot be captured
        }
      }
    });
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (e.pointerType === 'touch') return;
    const session = pointerSessionRef.current;
    if (!session || session.id !== e.pointerId) return;
    pointerSessionRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    concludeDragSession(session, e.clientX, e.clientY, cancelled);
  };

  const pageAlt = isCoverPage
    ? 'غلاف ملزمة الكيمياء الثالث — الأستاذ مصطفى الأعرجي'
    : `الصفحة ${currentPageNum} من ملزمة الكيمياء الثالث — ${activeChapter.shortTitle}`;

  const underlyingPage = activeTurn ? activeTurn.underPage : currentPageNum;

  // Keep current and neighboring pages mounted & GPU-decoded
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

  useEffect(() => {
    for (const pg of cachedBasePages) {
      const imgEl = pageImgRefs.current[pg];
      if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        markPageLoaded(pg);
        if (typeof imgEl.decode === 'function') {
          imgEl.decode().catch(() => {});
        }
      }
    }
  }, [cachedBasePages, imageRetryMap, markPageLoaded]);

  const isUnderlyingLoaded = Boolean(loadedPages[underlyingPage]);
  const isUnderlyingFailed = Boolean(failedPages[underlyingPage]);
  const isActiveFrontLoaded = activeTurn ? Boolean(loadedPages[activeTurn.frontPage]) : false;
  const frontTakesFlowSlot = Boolean(activeTurn && !isUnderlyingLoaded && isActiveFrontLoaded);
  const activeFrontRetryCount = activeTurn ? (imageRetryMap[activeTurn.frontPage] ?? 0) : 0;
  const activeFrontImgSrc = activeTurn
    ? activeFrontRetryCount > 0
      ? `${getMalzamaPageImage(activeTurn.frontPage)}?retry=${activeFrontRetryCount}`
      : getMalzamaPageImage(activeTurn.frontPage)
    : '';

  const flipOverlayNode = activeTurn ? (
    <CylindricalFlipOverlay
      turnId={activeTurn.turnId}
      imgSrc={activeFrontImgSrc}
      perspectiveOriginY={curlPerspectiveOriginYRef.current}
      flipAngle={flipAngle}
    />
  ) : null;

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

  const visibleLinks = controlLinks.slice(0, 4);

  const widthZoomStyle =
    zoomPct <= 75
      ? { width: '75%' }
      : zoomPct <= 85
        ? { width: '85%' }
        : { width: '100%' };

  const renderLinksStrip = (compact = false) => (
    <div
      data-testid="malzama-top-links"
      className={`flex items-center gap-1 sm:gap-1.5 ${
        compact ? 'justify-center flex-wrap' : 'overflow-x-auto no-scrollbar'
      }`}
    >
      {/* Fixed Channel Chat Icon (Locked when student skipped code) */}
      <button
        type="button"
        onClick={() => {
          triggerLightHaptic();
          if (isLimitedAccess) {
            onRequestUnlock?.('إشعارات المشرف مقفل');
            return;
          }
          setHasLoadedChannelModal(true);
          setIsChannelOpen(true);
          onMarkAnnouncementsSeen?.();
        }}
        data-testid="malzama-chat-btn"
        aria-label={
          isLimitedAccess
            ? 'إشعارات المشرف (مقفل)'
            : unreadAnnouncementsCount > 0
              ? `قناة الإشعارات — ${unreadAnnouncementsCount} إشعار جديد`
              : 'قناة الإشعارات'
        }
        className={`${
          compact
            ? 'min-h-[38px] h-9 min-w-[38px] px-1.5 rounded-xl'
            : 'h-8 min-w-[32px] px-1.5 rounded-lg sm:min-h-[44px] sm:h-11 sm:min-w-[44px] sm:px-2 sm:rounded-xl'
        } relative glass-icon-btn flex items-center justify-center gap-1 text-slate-800 dark:text-slate-100 transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] shrink-0`}
      >
        <span
          aria-hidden="true"
          className={compact ? 'text-sm leading-none' : 'text-sm sm:text-lg leading-none'}
        >
          💬
        </span>
        {isLimitedAccess ? (
          <Lock
            aria-hidden="true"
            className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
          />
        ) : (
          unreadAnnouncementsCount > 0 && (
            <span
              data-testid="malzama-chat-unread"
              className="min-w-[15px] h-[15px] sm:min-w-[18px] sm:h-[18px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] sm:text-[11px] font-extrabold tabular-nums flex items-center justify-center leading-none shadow-xs"
            >
              {unreadAnnouncementsCount}
            </span>
          )
        )}
      </button>

      {visibleLinks.map((slot) => {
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
            className={`${
              compact
                ? 'w-9 h-9 rounded-xl'
                : 'w-8 h-8 rounded-lg sm:w-11 sm:h-11 sm:rounded-xl'
            } glass-icon-btn overflow-hidden p-0.5 flex items-center justify-center transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] shrink-0`}
          >
            {slot.iconDataUrl ? (
              <img
                src={slot.iconDataUrl}
                alt={`أيقونة الرابط ${slot.id}`}
                draggable={false}
                className="w-full h-full object-cover rounded-[8px] sm:rounded-[10px]"
              />
            ) : (
              <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 theme-text-accent" />
            )}
          </a>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label="عارض الملزمة"
      data-testid="malzama-fullscreen-viewer"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`malzama-protected relative flex-1 min-h-0 w-full overflow-hidden flex select-none transition-[padding] duration-700 ease-in-out ${
        isFullscreenMode
          ? 'flex-col p-0.5 sm:p-2'
          : isWideLandscape
            ? 'flex-row gap-2 p-1.5 sm:p-2'
            : `flex-col ${!isBottomNavHidden ? 'pb-[4.5rem] md:pb-1' : 'pb-0.5'}`
      }`}
    >
      {/* Top-Left Corner Square Exit Button + Subtle Auto-Hiding Bottom Pager (Visible ONLY in Fullscreen Mode) */}
      {isFullscreenMode && (
        <>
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

          <div
            dir="rtl"
            aria-hidden={isBottomNavHidden ? true : undefined}
            onPointerDown={() => onRevealBottomNav?.()}
            className={`fixed bottom-2.5 left-1/2 -translate-x-1/2 z-40 rounded-2xl glass-nav border px-2 py-1 shadow-lg flex items-center gap-1.5 ${
              isBottomNavHidden
                ? 'translate-y-16 opacity-0 pointer-events-none transition-all duration-700 ease-in-out'
                : isBottomNavTranslucent
                  ? 'translate-y-0 opacity-30 transition-all duration-500 ease-out'
                  : 'translate-y-0 opacity-100 transition-all duration-500 ease-out'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onRevealBottomNav?.();
                runProgrammaticFlip(getAdjacentPage(-1));
              }}
              disabled={currentPageNum <= MALZAMA_COVER_PAGE}
              aria-label="الصفحة السابقة"
              className="min-h-[36px] min-w-[36px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="px-1.5 text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100 whitespace-nowrap">
              {`ص ${currentPageNum} / ${MALZAMA_LAST_PAGE}`}
            </span>
            <button
              type="button"
              onClick={() => {
                onRevealBottomNav?.();
                runProgrammaticFlip(getAdjacentPage(1));
              }}
              disabled={currentPageNum >= MALZAMA_LAST_PAGE}
              aria-label="الصفحة التالية"
              className="min-h-[36px] min-w-[36px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {isWideLandscape && (
              <>
                <span className="w-px h-5 bg-slate-300/60 dark:bg-slate-700/70" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => {
                    onRevealBottomNav?.();
                    setUserWideMode(activeWideMode === 'width' ? 'single' : 'width');
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg glass-icon-btn text-[11px] font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                >
                  {activeWideMode === 'width' ? 'ملء المكان' : 'كامل الصفحة'}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Wide / Landscape / TV Side Control Rail (Frees 100% of Vertical Height for the Booklet) */}
      {!isFullscreenMode && isWideLandscape && (
        <aside
          dir="rtl"
          aria-label="أدوات قراءة الملزمة"
          className="w-44 sm:w-48 lg:w-60 shrink-0 h-full overflow-y-auto no-scrollbar rounded-2xl glass-nav border p-2 lg:p-2.5 flex flex-col justify-between gap-2 z-20 shadow-sm"
        >
          <div className="space-y-2">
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
              className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl theme-btn-primary text-xs lg:text-sm font-bold whitespace-nowrap flex items-center justify-center shadow-xs transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
            >
              <span>أختبر معلوماتك</span>
            </button>

            <OfflineDownloadButton
              isLimitedAccess={isLimitedAccess}
              onRequestUnlock={onRequestUnlock}
              variant="rail"
            />

            {/* View Layout Switcher for Wide / TV / Landscape Screens (Single Page Full-Width vs Fit Whole Page) */}
            <div className="space-y-1.5">
              <div
                role="group"
                aria-label="وضع العرض"
                className="grid grid-cols-2 gap-0.5 p-0.5 rounded-xl bg-slate-200/65 dark:bg-slate-800/70"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerLightHaptic();
                    setUserWideMode('width');
                  }}
                  title="عرض صفحة واحدة تملأ المساحة مع التمرير للأعلى والأسفل"
                  className={`min-h-[34px] px-1.5 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors ${
                    activeWideMode === 'width'
                      ? 'theme-btn-primary shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-700/60'
                  }`}
                >
                  <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                  <span>ملء المكان</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerLightHaptic();
                    setUserWideMode('single');
                  }}
                  title="عرض كامل الصفحة ضمن الارتفاع دون تمرير"
                  className={`min-h-[34px] px-1.5 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors ${
                    activeWideMode === 'single'
                      ? 'theme-btn-primary shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-700/60'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>كامل الصفحة</span>
                </button>
              </div>

              <div className="flex items-center gap-1">
                {isWidthZoomMode && (
                  <div className="flex-1 flex items-center justify-between rounded-xl glass-subtle px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerLightHaptic();
                        setZoomPct((z) => (z >= 100 ? 85 : 75));
                      }}
                      disabled={zoomPct <= 75}
                      aria-label="تصغير العرض"
                      className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                      {zoomPct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerLightHaptic();
                        setZoomPct((z) => (z <= 75 ? 85 : 100));
                      }}
                      disabled={zoomPct >= 100}
                      aria-label="تكبير العرض"
                      className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {onEnterFullscreen && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerLightHaptic();
                      onEnterFullscreen();
                    }}
                    title="ملء الشاشة الكامل للتلفاز أو القراءة"
                    className={`${
                      isWidthZoomMode ? 'px-2.5' : 'w-full px-2.5'
                    } min-h-[34px] rounded-xl glass-icon-btn text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap`}
                  >
                    <Maximize2 className="w-3.5 h-3.5 theme-text-accent shrink-0" />
                    {!isWidthZoomMode && <span>ملء الشاشة</span>}
                  </button>
                )}
              </div>
            </div>

            {/* Chapter Quick-Jump Grid */}
            <div
              role="navigation"
              aria-label="الانتقال السريع بين فصول الملزمة"
              data-testid="malzama-chapter-quick-bar"
              className="grid grid-cols-5 gap-1"
            >
              <button
                type="button"
                onClick={() => jumpToPage(MALZAMA_COVER_PAGE)}
                onPointerEnter={() => preloadPageImage(MALZAMA_COVER_PAGE)}
                title="غلاف الملزمة (ص 1)"
                className={`col-span-2 min-h-[30px] px-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition-colors ${
                  isCoverPage
                    ? 'theme-btn-primary shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 bg-white/45 dark:bg-slate-800/55 hover:bg-white/80 dark:hover:bg-slate-700/75'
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
                    className={`min-h-[30px] px-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap tabular-nums transition-colors ${
                      isCurrent
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 bg-white/45 dark:bg-slate-800/55 hover:bg-white/80 dark:hover:bg-slate-700/75'
                    }`}
                  >
                    ف{ch.chapterId}
                  </button>
                );
              })}
            </div>

            {/* Page Stepper & Dropdown */}
            <div className="flex items-center justify-between gap-1 rounded-xl glass-subtle px-1 py-0.5">
              <button
                type="button"
                onClick={() => runProgrammaticFlip(getAdjacentPage(-1))}
                disabled={currentPageNum <= MALZAMA_COVER_PAGE}
                aria-label="الصفحة السابقة"
                className="min-h-[34px] min-w-[34px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="min-w-0 flex-1 flex flex-col items-center">
                <label htmlFor="malzama-quick-page" className="sr-only">
                  الانتقال السريع إلى صفحة
                </label>
                <select
                  id="malzama-quick-page"
                  aria-label="الانتقال السريع إلى صفحة"
                  value={currentPageNum}
                  onChange={(e) => jumpToPage(Number(e.target.value))}
                  className="w-full min-h-[32px] px-0.5 bg-transparent text-[11px] font-bold text-slate-800 dark:text-slate-100 tabular-nums cursor-pointer focus:outline-none text-center truncate"
                >
                  <MalzamaPageSelectOptions
                    groups={chapterPageGroups}
                    formatChapterSuffix={formatShortChapterSuffix}
                  />
                </select>
              </div>

              <button
                type="button"
                onClick={() => runProgrammaticFlip(getAdjacentPage(1))}
                disabled={currentPageNum >= MALZAMA_LAST_PAGE}
                aria-label="الصفحة التالية"
                className="min-h-[34px] min-w-[34px] rounded-lg glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="pt-1 border-t border-slate-300/40 dark:border-slate-700/50">
            {renderLinksStrip(true)}
          </div>
        </aside>
      )}

      {/* Portrait Row 1: Compact Top Reader Bar (Smaller Link Icons on Small Screens) */}
      {!isFullscreenMode && !isWideLandscape && (
        <div
          dir="ltr"
          className="shrink-0 w-full px-1.5 sm:px-4 pt-1 sm:pt-1.5 pb-0.5 sm:pb-1 z-20"
        >
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-1 sm:gap-3 rounded-xl sm:rounded-2xl glass-nav border px-1.5 sm:px-2 py-0.5 sm:py-1 shadow-xs">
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
              className="min-h-[34px] sm:min-h-[44px] px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl theme-btn-primary text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center justify-center shadow-xs transition-transform duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
            >
              <span>أختبر معلوماتك</span>
            </button>

            <OfflineDownloadButton
              isLimitedAccess={isLimitedAccess}
              onRequestUnlock={onRequestUnlock}
              variant="toolbar"
            />

            {renderLinksStrip(false)}
          </div>
        </div>
      )}

      {/* Book Stage (Lightweight 8-Strip 3D Cylindrical Flip across All Modes) */}
      <div
        ref={stageRef}
        data-testid="malzama-book-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        onLostPointerCapture={(e) => finishPointerDrag(e, false)}
        style={{
          touchAction: isFullWidthScrollMode ? 'pan-y' : 'none',
          overscrollBehaviorX: 'contain',
        }}
        className={`relative flex-1 min-h-0 min-w-0 w-full ${
          isFullWidthScrollMode
            ? `overflow-y-auto overflow-x-hidden flex flex-col cursor-default ${
                isWideLandscape ? 'p-1 sm:p-2' : 'px-0.5 py-0.5'
              }`
            : 'overflow-hidden cursor-grab active:cursor-grabbing'
        }`}
      >
        {isFullWidthScrollMode ? (
          <motion.div
            ref={pageCardRef}
            data-testid="malzama-original-page"
            style={{
              ...(isWideLandscape ? widthZoomStyle : { width: '100%' }),
              rotateY: resistAngle,
              transformOrigin: 'right center',
            }}
            className={`relative my-auto mx-auto shrink-0 rounded-lg sm:rounded-2xl border border-white/80 dark:border-white/15 bg-white shadow-[0_14px_36px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.58)] flex items-center justify-center ${
              activeTurn ? 'overflow-visible' : 'overflow-hidden'
            }`}
          >
            {!isUnderlyingLoaded && !isUnderlyingFailed && (
              <div
                data-testid="malzama-page-loading"
                aria-label={`جارٍ تحميل صفحة ${underlyingPage}`}
                className={
                  frontTakesFlowSlot
                    ? 'absolute inset-0 z-[1] skeleton-shimmer rounded-[inherit] flex flex-col items-center justify-center gap-3 p-6 text-center'
                    : 'w-full min-h-[320px] z-[3] skeleton-shimmer rounded-[inherit] flex flex-col items-center justify-center gap-3 p-6 text-center'
                }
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
              const isUnder = pg === underlyingPage;
              const isFront = activeTurn ? pg === activeTurn.frontPage : false;
              const isFailed = Boolean(failedPages[pg]);
              const retryCount = imageRetryMap[pg] ?? 0;
              const imgSrc =
                retryCount > 0 ? `${getMalzamaPageImage(pg)}?retry=${retryCount}` : getMalzamaPageImage(pg);
              let imgClass = 'pointer-events-none absolute inset-0 z-0 w-full h-full object-contain opacity-0';
              if (isFront && frontTakesFlowSlot && !isFailed) {
                // Keep card layout height stable while 3D cylinder sheet renders frontPage above
                imgClass = 'pointer-events-none relative z-[1] w-full h-auto block opacity-0';
              } else if (isUnder && !isFailed) {
                imgClass = frontTakesFlowSlot
                  ? 'pointer-events-none absolute inset-0 z-[2] w-full h-full object-contain rounded-[inherit] block contrast-[1.02]'
                  : 'pointer-events-none relative z-[2] w-full h-auto rounded-[inherit] block contrast-[1.02]';
              }
              return (
                <img
                  key={`${pg}-${retryCount}`}
                  ref={(el) => {
                    pageImgRefs.current[pg] = el;
                  }}
                  src={imgSrc}
                  alt={isUnder && !activeTurn ? pageAlt : ''}
                  aria-hidden={isUnder && !isFailed && !activeTurn ? undefined : true}
                  loading="eager"
                  decoding="async"
                  draggable={false}
                  onLoad={() => markPageLoaded(pg)}
                  onError={() => markPageFailed(pg)}
                  className={imgClass}
                />
              );
            })}
            {flipOverlayNode}
          </motion.div>
        ) : (
          <div
            className="absolute inset-y-1 inset-x-1.5 sm:inset-x-3 flex items-center justify-center"
            style={{ containerType: 'size' }}
          >
            {/* Single Page Stack with Finger-Tracked 3D Cylindrical Curl */}
            <div
              data-testid="malzama-original-page"
              className="relative w-full h-full flex items-center justify-center"
            >
              <motion.div
                style={{
                  rotateY: resistAngle,
                  transformOrigin: 'right center',
                }}
                className="relative w-full h-full flex items-center justify-center"
              >
                <div
                  ref={pageCardRef}
                  className={`relative rounded-xl sm:rounded-2xl border border-white/80 dark:border-white/15 bg-white shadow-[0_14px_36px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.58)] flex items-center justify-center ${
                    activeTurn ? 'overflow-visible' : 'overflow-hidden'
                  } ${
                    !isUnderlyingLoaded && !frontTakesFlowSlot
                      ? 'w-[min(86vw,430px)] h-[min(60dvh,560px)] max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)]'
                      : ''
                  }`}
                >
                  {/* Realistic book spine crease on the right edge (RTL binding) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-[inherit] bg-gradient-to-l from-slate-900/12 via-slate-900/3 to-transparent z-[13]"
                  />
                  {!isUnderlyingLoaded && !isUnderlyingFailed && (
                    <div
                      data-testid="malzama-page-loading"
                      aria-label={`جارٍ تحميل صفحة ${underlyingPage}`}
                      className="absolute inset-0 z-[1] rounded-[inherit] skeleton-shimmer flex flex-col items-center justify-center gap-3 p-6 text-center"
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
                    const isUnder = pg === underlyingPage;
                    const isFront = activeTurn ? pg === activeTurn.frontPage : false;
                    const isFailed = Boolean(failedPages[pg]);
                    const retryCount = imageRetryMap[pg] ?? 0;
                    const imgSrc =
                      retryCount > 0 ? `${getMalzamaPageImage(pg)}?retry=${retryCount}` : getMalzamaPageImage(pg);
                    let imgClass =
                      'pointer-events-none absolute inset-0 z-0 max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-full h-full object-contain opacity-0';
                    if (isFront && frontTakesFlowSlot && !isFailed) {
                      imgClass =
                        'pointer-events-none relative z-[1] max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-auto h-auto object-contain block opacity-0';
                    } else if (isUnder && !isFailed) {
                      imgClass = frontTakesFlowSlot
                        ? 'pointer-events-none absolute inset-0 z-[2] w-full h-full object-contain rounded-[inherit] block contrast-[1.02]'
                        : 'pointer-events-none relative z-[2] max-h-[calc(100cqh-4px)] max-w-[calc(100cqw-4px)] w-auto h-auto object-contain rounded-[inherit] block contrast-[1.02]';
                    }
                    return (
                      <img
                        key={`${pg}-${retryCount}`}
                        ref={(el) => {
                          pageImgRefs.current[pg] = el;
                        }}
                        src={imgSrc}
                        alt={isUnder && !activeTurn ? pageAlt : ''}
                        aria-hidden={isUnder && !isFailed && !activeTurn ? undefined : true}
                        loading="eager"
                        decoding="async"
                        draggable={false}
                        onLoad={() => markPageLoaded(pg)}
                        onError={() => markPageFailed(pg)}
                        className={imgClass}
                      />
                    );
                  })}
                  {flipOverlayNode}
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </div>

      {/* Portrait Row 3: Two-Stage Auto-Hiding Chapter & Page Quick-Navigation Dock (4s translucent, +3s slow slide down) */}
      {!isFullscreenMode && !isWideLandscape && (
        <div
          dir="rtl"
          aria-hidden={isBottomNavHidden ? true : undefined}
          onPointerDown={() => onRevealBottomNav?.()}
          className={`shrink-0 w-full z-20 overflow-hidden ${
            isBottomNavHidden
              ? 'max-h-0 opacity-0 translate-y-8 pointer-events-none px-1.5 py-0 transition-all duration-700 ease-in-out'
              : isBottomNavTranslucent
                ? 'max-h-36 opacity-30 translate-y-0 px-1.5 sm:px-4 pt-0.5 pb-1 transition-all duration-500 ease-out'
                : 'max-h-36 opacity-100 translate-y-0 px-1.5 sm:px-4 pt-0.5 pb-1 transition-all duration-500 ease-out'
          }`}
        >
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
                tabIndex={!isBottomNavHidden ? undefined : -1}
                onClick={() => {
                  onRevealBottomNav?.();
                  jumpToPage(MALZAMA_COVER_PAGE);
                }}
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
                    tabIndex={!isBottomNavHidden ? undefined : -1}
                    onClick={() => {
                      onRevealBottomNav?.();
                      jumpToPage(ch.startPage);
                    }}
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
                tabIndex={!isBottomNavHidden ? undefined : -1}
                onClick={() => {
                  onRevealBottomNav?.();
                  runProgrammaticFlip(getAdjacentPage(-1));
                }}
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
                tabIndex={!isBottomNavHidden ? undefined : -1}
                aria-label="الانتقال السريع إلى صفحة"
                value={currentPageNum}
                onFocus={() => onRevealBottomNav?.()}
                onChange={(e) => {
                  onRevealBottomNav?.();
                  jumpToPage(Number(e.target.value));
                }}
                className="min-h-[36px] px-1.5 bg-transparent text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums cursor-pointer focus:outline-none text-center"
              >
                <MalzamaPageSelectOptions
                  groups={chapterPageGroups}
                  formatChapterSuffix={formatFullChapterSuffix}
                />
              </select>

              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                / {MALZAMA_LAST_PAGE}
              </span>

              <button
                type="button"
                tabIndex={!isBottomNavHidden ? undefined : -1}
                onClick={() => {
                  onRevealBottomNav?.();
                  runProgrammaticFlip(getAdjacentPage(1));
                }}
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

      {/* Subtle Bottom-Corner Handle to Restore Hidden Bottom Navigation Without Covering Page Number */}
      {isBottomNavHidden && (!isWideLandscape || isFullscreenMode) && (
        <button
          type="button"
          dir="rtl"
          data-testid="malzama-restore-bottom-nav-btn"
          aria-label="انقر أو اضغط للمزيد من الخيارات"
          title="انقر أو اضغط للمزيد من الخيارات"
          onClick={() => {
            triggerLightHaptic();
            onRevealBottomNav?.();
          }}
          className="fixed bottom-2 right-2 z-30 min-h-[28px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 rounded-full glass-nav border border-white/70 dark:border-white/20 opacity-90 hover:opacity-100 shadow-sm flex items-center justify-center whitespace-nowrap transition-transform duration-150 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)]"
        >
          <span className="text-[10px] sm:text-[11px] font-bold leading-none text-slate-700 dark:text-slate-100">
            <span className="sm:hidden">اضغط للمزيد ▴</span>
            <span className="hidden sm:inline">انقر أو اضغط للمزيد من الخيارات ▴</span>
          </span>
        </button>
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
