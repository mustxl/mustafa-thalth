import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, animate, useMotionValue, useTransform } from 'motion/react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_COVER_PAGE,
  MALZAMA_LAST_PAGE,
  MALZAMA_CHAPTER_RANGES,
  clampMalzamaViewerPage,
  getMalzamaPage,
  getMalzamaPageImage,
  getMalzamaChapterStartPage,
  getChapterIdForMalzamaPage,
  evaluateMalzamaPageQuiz,
  extractMalzamaPageQAs,
  replaceRomanGroupsWithArabic,
} from '../data/malzama/index';
import { computeBookFlipDrag, type BookFlipDirection } from '../utils/bookFlipMath';
import { sanitizeHttpUrl, type ControlLinkSlot } from '../utils/controlLinks';
import type { ChannelAnnouncement } from '../utils/announcements';
import { ChannelFeedModal } from './ChannelFeedModal';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';

interface ChaptersViewProps {
  initialPageNumber?: number;
  malzamaAnswers: Record<string, string>;
  controlLinks?: ControlLinkSlot[];
  announcements?: ChannelAnnouncement[];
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
}

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  initialPageNumber = MALZAMA_COVER_PAGE,
  malzamaAnswers,
  controlLinks = [],
  announcements = [],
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
  const [isChannelOpen, setIsChannelOpen] = useState<boolean>(false);
  const [hideVerbatimAnswers, setHideVerbatimAnswers] = useState<boolean>(false);
  const [revealedQAIds, setRevealedQAIds] = useState<string[]>([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const animControlsRef = useRef<{ stop: () => void } | null>(null);
  const isAnimatingTurnRef = useRef<boolean>(false);
  const turnSeqRef = useRef<number>(0);
  const pendingTargetRef = useRef<number | null>(null);

  // GPU MotionValues: resistAngle belongs strictly to base boundary wobble; flipAngle + turnDirMotion drive the 3D turning sheet
  const resistAngle = useMotionValue<number>(0);
  const flipAngle = useMotionValue<number>(0);
  const turnDirMotion = useMotionValue<number>(1);
  const visualRotateY = useTransform<number, number>(
    [flipAngle, turnDirMotion],
    ([angle, dir]) => (dir === -1 ? (angle / 180) * 108 : angle)
  );
  const shadowOpacity = useTransform(visualRotateY, [0, 14, 90, 168, 180], [0, 0.32, 0.22, 0.04, 0]);
  const frontSheenOpacity = useTransform(visualRotateY, [0, 45, 90], [0, 0.18, 0.3]);
  const spineLiftShadow = useTransform(visualRotateY, [0, 60, 108, 180], [0, 0.36, 0.12, 0.04]);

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

  // Preload & pre-decode adjacent pages for zero-flash 3D peeling
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const neighbors = [currentPageNum - 1, currentPageNum, currentPageNum + 1, currentPageNum + 2];
    for (const n of neighbors) {
      if (n >= MALZAMA_COVER_PAGE && n <= MALZAMA_LAST_PAGE) {
        const img = new Image();
        img.src = getMalzamaPageImage(n);
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {});
        }
      }
    }
  }, [currentPageNum]);

  const commitPage = useCallback(
    (nextPage: number) => {
      const safe = clampMalzamaViewerPage(nextPage);
      const chId = safe === MALZAMA_COVER_PAGE ? 1 : getChapterIdForMalzamaPage(safe);
      setCurrentPageNum(safe);
      setRevealedQAIds([]);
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

      animControlsRef.current = animate(flipAngle, direction === 1 ? 180 : 0, {
        duration: 0.38,
        ease: [0.22, 1, 0.36, 1],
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

  // Keyboard navigation + block print/save/copy/screenshot shortcuts (Point 2 protection)
  useEffect(() => {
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
  }, [currentPageNum, isChannelOpen, isQuestionsOpen, runProgrammaticFlip]);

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
        const frontPage = dir === 1 ? currentPageNum : target;
        const underPage = dir === 1 ? target : currentPageNum;
        const mySeq = ++turnSeqRef.current;
        turnDirMotion.set(dir);
        resistAngle.set(0);
        flipAngle.set(dir === 1 ? 0 : 180);
        setActiveTurn({ turnId: mySeq, frontPage, underPage, targetPage: target, direction: dir });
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
    animControlsRef.current = animate(flipAngle, destinationAngle, {
      duration: commit ? 0.28 : 0.2,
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

  return (
    <section
      aria-label="عارض الملزمة بملء الشاشة"
      data-testid="malzama-fullscreen-viewer"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="malzama-protected relative flex-1 min-h-0 w-full overflow-hidden flex items-center justify-center select-none px-0.5 sm:px-2 pt-0.5 pb-[4.2rem] md:pb-1"
    >
      {/* Top Bar: "أختبر معلوماتك" on Left + Fixed Chat Channel Icon & Up to 4 Control Links on Right */}
      <div
        dir="ltr"
        className="pointer-events-none absolute top-2 left-2 right-2 sm:top-3 sm:left-4 sm:right-4 z-30 flex items-center justify-between gap-1.5 sm:gap-2"
      >
        <button
          type="button"
          onClick={() => setIsQuestionsOpen(true)}
          aria-label={
            isCoverPage
              ? 'أختبر معلوماتك — فهرس الفصول'
              : `أختبر معلوماتك — أسئلة صفحة ${currentPageNum}`
          }
          data-testid="malzama-top-questions-btn"
          className="pointer-events-auto relative min-h-[40px] sm:min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl glass-icon-btn text-sky-700 dark:text-sky-300 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center justify-center transition-transform duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <span>أختبر معلوماتك</span>
          {totalQuestionsForBadge > 0 && (
            <span className="sr-only">({totalQuestionsForBadge} سؤال)</span>
          )}
        </button>

        <div
          data-testid="malzama-top-links"
          className="pointer-events-auto flex items-center gap-1 sm:gap-2"
        >
          {/* Fixed Channel Chat Icon (Always Visible Even With Zero Quick Links) */}
          <button
            type="button"
            onClick={() => {
              setIsChannelOpen(true);
              onMarkAnnouncementsSeen?.();
            }}
            data-testid="malzama-chat-btn"
            aria-label={
              unreadAnnouncementsCount > 0
                ? `قناة الإشعارات — ${unreadAnnouncementsCount} إشعار جديد`
                : 'قناة الإشعارات'
            }
            className="h-10 sm:h-11 min-w-[42px] sm:min-w-[48px] px-2 rounded-xl glass-icon-btn flex items-center justify-center gap-1 text-slate-800 dark:text-slate-100 transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-sky-500 shrink-0"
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
                className="w-10 h-10 sm:w-12 sm:h-11 rounded-xl glass-icon-btn overflow-hidden p-0.5 flex items-center justify-center transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-sky-500 shrink-0"
              >
                {slot.iconDataUrl ? (
                  <img
                    src={slot.iconDataUrl}
                    alt={`أيقونة الرابط ${slot.id}`}
                    draggable={false}
                    className="w-full h-full object-cover rounded-[10px]"
                  />
                ) : (
                  <ExternalLink className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                )}
              </a>
            );
          })}
        </div>
      </div>

      {/* Interactive Finger-Tracked 3D Book Stage — Maximized Full-Screen Size */}
      <div
        ref={stageRef}
        data-testid="malzama-book-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        style={{ perspective: '2200px', touchAction: 'none' }}
        className="relative w-full h-full min-h-0 flex items-center justify-center cursor-grab active:cursor-grabbing"
      >
        <div
          className="relative w-full h-full min-h-0 flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Base / Underlying Page Stack (Zero src-swap flash) */}
          <div
            data-testid="malzama-original-page"
            className="relative w-full h-full min-h-0 flex items-center justify-center"
          >
            <motion.div
              style={{
                rotateY: resistAngle,
                transformOrigin: 'right center',
                transformStyle: 'preserve-3d',
              }}
              className="relative h-full w-full flex items-center justify-center"
            >
              <div className="relative max-h-full max-w-full rounded-xl sm:rounded-2xl overflow-hidden border border-white/80 dark:border-white/15 bg-white shadow-[0_18px_48px_rgba(15,23,42,0.16)] dark:shadow-[0_22px_54px_rgba(0,0,0,0.6)] flex items-center justify-center">
                {/* Realistic book spine crease on the right edge (RTL binding) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-slate-900/14 via-slate-900/4 to-transparent z-10"
                />
                {/* Dynamic shadow cast by the lifting sheet onto the page underneath */}
                {activeTurn && (
                  <motion.div
                    aria-hidden="true"
                    style={{ opacity: shadowOpacity }}
                    className="pointer-events-none absolute inset-0 bg-gradient-to-l from-slate-950/60 via-slate-900/20 to-transparent z-10"
                  />
                )}
                {cachedBasePages.map((pg) => {
                  const isVisible = pg === underlyingPage;
                  return (
                    <img
                      key={pg}
                      src={getMalzamaPageImage(pg)}
                      alt={isVisible ? pageAlt : ''}
                      aria-hidden={isVisible ? undefined : true}
                      loading="eager"
                      decoding="sync"
                      draggable={false}
                      className={
                        isVisible
                          ? 'pointer-events-none relative z-[2] max-h-[calc(100dvh-10.5rem)] md:max-h-[calc(100dvh-5.1rem)] max-w-full w-auto h-auto object-contain block contrast-[1.02]'
                          : 'pointer-events-none absolute inset-0 z-0 max-h-[calc(100dvh-10.5rem)] md:max-h-[calc(100dvh-5.1rem)] w-full h-full object-contain opacity-0'
                      }
                    />
                  );
                })}
              </div>
            </motion.div>
          </div>

          {/* Double-Sided 3D Turning Page Sheet (Follows Finger Angle Smoothly in Both Directions) */}
          {activeTurn && (
            <div
              key={activeTurn.turnId}
              data-testid="malzama-3d-flip-sheet"
              className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
              style={{ transformStyle: 'preserve-3d' }}
            >
              <motion.div
                style={{
                  rotateY: visualRotateY,
                  transformOrigin: 'right center',
                  transformStyle: 'preserve-3d',
                  willChange: 'transform',
                }}
                className="relative max-h-full max-w-full flex items-center justify-center"
              >
                {/* Front Face (0°..90°) */}
                <div
                  style={{
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'translateZ(1px)',
                  }}
                  className="relative max-h-full max-w-full rounded-xl sm:rounded-2xl overflow-hidden border border-white/85 bg-white shadow-[-16px_18px_46px_rgba(15,23,42,0.28)] flex items-center justify-center"
                >
                  <motion.div
                    aria-hidden="true"
                    style={{ opacity: frontSheenOpacity }}
                    className="absolute inset-0 bg-gradient-to-r from-slate-900/35 via-white/25 to-slate-900/15 z-10"
                  />
                  <motion.div
                    aria-hidden="true"
                    style={{ opacity: spineLiftShadow }}
                    className="absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-slate-950/40 to-transparent z-10"
                  />
                  <img
                    src={getMalzamaPageImage(activeTurn.frontPage)}
                    alt=""
                    aria-hidden="true"
                    loading="eager"
                    decoding="sync"
                    draggable={false}
                    className="pointer-events-none max-h-[calc(100dvh-10.5rem)] md:max-h-[calc(100dvh-5.1rem)] max-w-full w-auto h-auto object-contain block"
                  />
                </div>

                {/* Reverse Paper Back-Face (90°..180°) */}
                <div
                  style={{
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg) translateZ(1px)',
                  }}
                  className="absolute inset-0 rounded-xl sm:rounded-2xl overflow-hidden border border-slate-200/90 bg-[#f8fafc] shadow-[16px_18px_46px_rgba(15,23,42,0.24)] flex items-center justify-center"
                >
                  <img
                    src={getMalzamaPageImage(activeTurn.frontPage)}
                    alt=""
                    aria-hidden="true"
                    loading="eager"
                    decoding="sync"
                    draggable={false}
                    className="pointer-events-none max-h-[calc(100dvh-10.5rem)] md:max-h-[calc(100dvh-5.1rem)] max-w-full w-auto h-auto object-contain block opacity-[0.14] -scale-x-100"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-l from-slate-900/16 via-transparent to-white/60"
                  />
                </div>
              </motion.div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Translucent Page Counter Overlay (Bottom Edge, Zero Clutter) */}
      <div className="absolute bottom-[4.45rem] md:bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1 rounded-xl glass-nav border">
        <label htmlFor="malzama-quick-page" className="sr-only">
          الانتقال السريع إلى صفحة
        </label>
        <select
          id="malzama-quick-page"
          aria-label="الانتقال السريع إلى صفحة"
          value={currentPageNum}
          onChange={(e) => runProgrammaticFlip(Number(e.target.value))}
          className="bg-transparent text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums cursor-pointer focus:outline-none text-center"
        >
          <option value={1} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
            ص 1 · الغلاف
          </option>
          {MALZAMA_CHAPTER_RANGES.map((range) => {
            const ch = CHAPTERS_DATA.find((c) => c.id === range.chapterId);
            return (
              <optgroup
                key={range.chapterId}
                label={`الفصل ${range.chapterId}: ${ch?.shortTitle ?? ''}`}
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {Array.from(
                  { length: range.endPage - range.startPage + 1 },
                  (_, idx) => range.startPage + idx
                ).map((pg) => (
                  <option key={pg} value={pg}>
                    ص {pg} — الفصل {range.chapterId}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
          / {MALZAMA_LAST_PAGE}
        </span>
      </div>

      {/* Questions Glass Modal (Triggered by the Top Questions Icon) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isQuestionsOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                role="dialog"
                aria-modal="true"
                aria-label={
                  isCoverPage
                    ? 'فهرس فصول الملزمة وأسئلة البداية'
                    : `أسئلة واختبار صفحة ${currentPageNum}`
                }
                onClick={() => setIsQuestionsOpen(false)}
                className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center"
              >
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-3xl max-h-[88dvh] rounded-2xl bg-white/92 dark:bg-slate-900/92 backdrop-blur-2xl border border-white/80 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden"
                >
                  {/* Modal Header */}
                  <div className="px-4 sm:px-6 py-3.5 border-b border-white/55 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
                    <div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                        {isCoverPage
                          ? 'فهرس فصول الملزمة والانتقال السريع'
                          : `أسئلة صفحة ${currentPageNum}: ${replaceRomanGroupsWithArabic(
                              activePage?.topicTitle ?? ''
                            )}`}
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {isCoverPage
                          ? 'اختر أي فصل لفتح صفحاته وتقليبها واختبار نفسك في أسئلتها'
                          : activeChapter.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsQuestionsOpen(false)}
                      aria-label="إغلاق نافذة الأسئلة"
                      className="min-h-[40px] min-w-[40px] rounded-xl glass-icon-btn text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Modal Scrollable Body */}
                  <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
                    {isCoverPage ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {CHAPTERS_DATA.map((ch) => {
                            const startPage = getMalzamaChapterStartPage(ch.id);
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => {
                                  setIsQuestionsOpen(false);
                                  runProgrammaticFlip(startPage);
                                }}
                                className="min-h-[52px] p-3.5 rounded-xl glass-subtle hover:border-sky-500 text-right flex items-center justify-between gap-2 transition-all duration-150"
                              >
                                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                                  الفصل {ch.id}: {ch.shortTitle}
                                </span>
                                <span className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                                  ص {startPage}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Verbatim Malzama Q&As */}
                        {pageVerbatimQAs.length > 0 && (
                          <section
                            aria-label={`أسئلة صفحة ${currentPageNum} نصاً من الملزمة`}
                            data-testid="malzama-verbatim-qa"
                            className="space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                                الأسئلة والوزاريات والتعاليل والتعاريف ({pageVerbatimQAs.length})
                              </h3>
                              <button
                                type="button"
                                onClick={() => {
                                  setHideVerbatimAnswers((prev) => !prev);
                                  setRevealedQAIds([]);
                                }}
                                aria-pressed={hideVerbatimAnswers}
                                className="min-h-[40px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
                              >
                                {hideVerbatimAnswers ? (
                                  <>
                                    <Eye className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                    <span>إظهار الأجوبة</span>
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                    <span>إخفاء الأجوبة للمراجعة</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="space-y-2.5">
                              {pageVerbatimQAs.map((qa, qaIdx) => {
                                const isVisible =
                                  !hideVerbatimAnswers || revealedQAIds.includes(qa.id);

                                return (
                                  <div
                                    key={qa.id}
                                    className="rounded-xl glass-subtle p-3.5 space-y-2"
                                  >
                                    <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                                      <span>{qa.tags.join(' · ')}</span>
                                      <span className="tabular-nums text-slate-500">
                                        {qaIdx + 1} / {pageVerbatimQAs.length}
                                      </span>
                                    </div>
                                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                                      {qa.question}
                                    </div>
                                    {isVisible ? (
                                      <div className="rounded-lg bg-white/70 dark:bg-slate-900/60 border border-white/60 dark:border-white/10 p-3 text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                          الجواب:
                                        </span>{' '}
                                        {qa.answer}
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRevealedQAIds((prev) =>
                                            prev.includes(qa.id) ? prev : [...prev, qa.id]
                                          )
                                        }
                                        className="min-h-[38px] px-3 py-1.5 rounded-lg glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>إظهار الجواب</span>
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        )}

                        {/* Interactive End-of-Page Self Test */}
                        {activePage && pageQuizSummary && (
                          <section
                            aria-label={`اختبر نفسك في صفحة ${currentPageNum}`}
                            data-testid="malzama-page-quiz"
                            className="space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                                اختبر نفسك في صفحة {currentPageNum}
                              </h3>
                              <span className="text-xs font-bold tabular-nums px-3 py-1 rounded-lg glass-subtle text-slate-800 dark:text-slate-200">
                                {pageQuizSummary.isComplete
                                  ? `النتيجة: ${pageQuizSummary.correctCount} / ${pageQuizSummary.totalCount}`
                                  : `الإجابات: ${pageQuizSummary.answeredCount} / ${pageQuizSummary.totalCount}`}
                              </span>
                            </div>

                            <div className="space-y-3">
                              {activePage.questions.map((q, qIdx) => {
                                const chosen = malzamaAnswers[q.id];
                                const isAnswered = typeof chosen === 'string' && chosen.length > 0;
                                const isRight = isAnswered && chosen === q.correctAnswer;

                                return (
                                  <div
                                    key={q.id}
                                    className="rounded-xl glass-subtle p-3.5 space-y-2.5"
                                  >
                                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                      {qIdx + 1}. {q.prompt}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {q.options.map((opt) => {
                                        const selectedThis = chosen === opt;
                                        const isOptCorrect = opt === q.correctAnswer;
                                        let btnClass =
                                          'bg-white/75 dark:bg-slate-900/65 border-white/70 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-sky-400';

                                        if (isAnswered) {
                                          if (isOptCorrect) {
                                            btnClass =
                                              'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-200 font-semibold';
                                          } else if (selectedThis) {
                                            btnClass =
                                              'bg-red-50/90 dark:bg-red-950/50 border-red-400 text-red-900 dark:text-red-200';
                                          } else {
                                            btnClass =
                                              'bg-white/40 dark:bg-slate-900/40 border-white/40 dark:border-white/10 text-slate-500 dark:text-slate-400';
                                          }
                                        }

                                        return (
                                          <button
                                            key={opt}
                                            type="button"
                                            onClick={() => onSelectMalzamaAnswer(q.id, opt)}
                                            aria-pressed={selectedThis}
                                            className={`min-h-[42px] px-3 py-2 rounded-xl border text-right text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${btnClass}`}
                                          >
                                            <span>{opt}</span>
                                            {isAnswered && isOptCorrect && (
                                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                            )}
                                            {isAnswered && selectedThis && !isOptCorrect && (
                                              <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>

                                    {isAnswered && (
                                      <div
                                        className={`rounded-lg border p-2.5 text-xs leading-relaxed ${
                                          isRight
                                            ? 'bg-emerald-50/85 dark:bg-emerald-950/40 border-emerald-300/70 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                                            : 'bg-amber-50/85 dark:bg-amber-950/40 border-amber-300/70 dark:border-amber-800 text-slate-800 dark:text-slate-200'
                                        }`}
                                      >
                                        <span className="font-bold">
                                          {isRight ? 'أحسنت! ' : 'التوضيح: '}
                                        </span>
                                        {q.explanation}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {pageQuizSummary.answeredCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onResetMalzamaPageAnswers(activePage.questions.map((q) => q.id))
                                }
                                className="min-h-[40px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>إعادة اختبار صفحة {currentPageNum}</span>
                              </button>
                            )}
                          </section>
                        )}
                      </>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
      <ChannelFeedModal
        isOpen={isChannelOpen}
        announcements={announcements}
        onClose={() => {
          setIsChannelOpen(false);
          onMarkAnnouncementsSeen?.();
        }}
      />
    </section>
  );
};
