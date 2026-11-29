import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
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
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';

interface ChaptersViewProps {
  initialPageNumber?: number;
  malzamaAnswers: Record<string, string>;
  onPageChanged: (pageNumber: number, chapterId: number) => void;
  onSelectMalzamaAnswer: (questionId: string, option: string) => void;
  onResetMalzamaPageAnswers: (questionIds: string[]) => void;
}

interface FlipTransitionState {
  id: number;
  fromPage: number;
  toPage: number;
  direction: 1 | -1;
}

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  initialPageNumber = MALZAMA_COVER_PAGE,
  malzamaAnswers,
  onPageChanged,
  onSelectMalzamaAnswer,
  onResetMalzamaPageAnswers,
}) => {
  const [currentPageNum, setCurrentPageNum] = useState<number>(() =>
    clampMalzamaViewerPage(initialPageNumber)
  );
  const [flipState, setFlipState] = useState<FlipTransitionState | null>(null);
  const [isQuestionsOpen, setIsQuestionsOpen] = useState<boolean>(false);
  const [hideVerbatimAnswers, setHideVerbatimAnswers] = useState<boolean>(false);
  const [revealedQAIds, setRevealedQAIds] = useState<string[]>([]);

  const flipTimerRef = useRef<number | null>(null);
  const flipIdRef = useRef<number>(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setCurrentPageNum(clampMalzamaViewerPage(initialPageNumber));
  }, [initialPageNumber]);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }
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

  // Preload adjacent pages for zero-lag 3D flipping
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const neighbors = [currentPageNum - 1, currentPageNum + 1, currentPageNum + 2];
    for (const n of neighbors) {
      if (n >= MALZAMA_COVER_PAGE && n <= MALZAMA_LAST_PAGE) {
        const img = new Image();
        img.src = getMalzamaPageImage(n);
      }
    }
  }, [currentPageNum]);

  const goToPage = useCallback(
    (targetPage: number) => {
      const safe = clampMalzamaViewerPage(targetPage);
      if (safe === currentPageNum) return;

      const direction: 1 | -1 = safe > currentPageNum ? 1 : -1;
      const fromPage = currentPageNum;
      const chId = safe === MALZAMA_COVER_PAGE ? 1 : getChapterIdForMalzamaPage(safe);

      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
      }

      flipIdRef.current += 1;
      setFlipState({
        id: flipIdRef.current,
        fromPage,
        toPage: safe,
        direction,
      });

      setCurrentPageNum(safe);
      setRevealedQAIds([]);
      onPageChanged(safe, chId);

      flipTimerRef.current = window.setTimeout(() => {
        setFlipState(null);
        flipTimerRef.current = null;
      }, 480);
    },
    [currentPageNum, onPageChanged]
  );

  // Keyboard navigation (RTL: ArrowLeft = next page, ArrowRight = previous page, Escape = close questions)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isQuestionsOpen) {
        setIsQuestionsOpen(false);
        return;
      }
      if (isQuestionsOpen) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft' && currentPageNum < MALZAMA_LAST_PAGE) {
        goToPage(currentPageNum + 1);
      } else if (e.key === 'ArrowRight' && currentPageNum > MALZAMA_COVER_PAGE) {
        goToPage(currentPageNum - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPageNum, goToPage, isQuestionsOpen]);

  // Horizontal touch/pointer swipe to flip pages smoothly
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    pointerStartRef.current = null;

    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    // RTL reading: swipe right (dx > 0) turns forward to next page; swipe left (dx < 0) turns back
    if (dx > 0 && currentPageNum < MALZAMA_LAST_PAGE) {
      goToPage(currentPageNum + 1);
    } else if (dx < 0 && currentPageNum > MALZAMA_COVER_PAGE) {
      goToPage(currentPageNum - 1);
    }
  };

  const pageAlt = isCoverPage
    ? 'غلاف ملزمة الكيمياء الثالث — الأستاذ مصطفى الأعرجي'
    : `الصفحة ${currentPageNum} من ملزمة الكيمياء الثالث — ${activePage?.topicTitle ?? ''}`;

  // Determine static underlying sheet + turning 3D sheet during a flip
  const baseDisplayPage =
    flipState && flipState.direction === -1 ? flipState.fromPage : currentPageNum;

  return (
    <section
      aria-label="عارض الملزمة بملء الشاشة"
      data-testid="malzama-fullscreen-viewer"
      className="relative flex-1 w-full h-[calc(100dvh-3.25rem)] md:h-[calc(100dvh-4rem)] overflow-hidden grid grid-rows-[minmax(0,1fr)_auto] justify-items-center select-none px-2 sm:px-6 pt-2 pb-[4.6rem] md:pb-3 gap-2"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Top Area: Questions Icon ONLY (أيقونة الأسئلة فقط في الأعلى) */}
      <div className="absolute top-2.5 left-3 sm:top-3.5 sm:left-5 z-30">
        <button
          type="button"
          onClick={() => setIsQuestionsOpen(true)}
          aria-label={
            isCoverPage
              ? 'أسئلة الملزمة وفهرس الفصول'
              : `أسئلة صفحة ${currentPageNum}`
          }
          data-testid="malzama-top-questions-btn"
          className="relative min-h-[46px] min-w-[46px] w-12 h-12 rounded-2xl glass-icon-btn text-sky-700 dark:text-sky-300 flex items-center justify-center transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <HelpCircle strokeWidth={2.1} className="w-6 h-6" />
          {totalQuestionsForBadge > 0 && (
            <span className="sr-only">({totalQuestionsForBadge} سؤال)</span>
          )}
        </button>
      </div>

      {/* 3D Perspective Book Stage */}
      <div
        className="relative w-full h-full min-h-0 max-w-[960px] flex items-center justify-center py-1"
        style={{ perspective: '2000px' }}
      >
        <div
          className="relative w-full h-full min-h-0 flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Base Visible Page */}
          <div
            data-testid="malzama-original-page"
            className="relative w-full h-full min-h-0 flex items-center justify-center"
          >
            <div className="relative max-h-full max-w-full rounded-2xl overflow-hidden border border-white/80 dark:border-white/15 bg-white shadow-[0_18px_48px_rgba(15,23,42,0.16)] dark:shadow-[0_22px_54px_rgba(0,0,0,0.6)] flex items-center justify-center">
              {/* Subtle realistic book spine crease highlight on the right side (RTL spine) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-slate-900/12 via-slate-900/4 to-transparent z-10"
              />
              <img
                src={getMalzamaPageImage(baseDisplayPage)}
                alt={pageAlt}
                loading="eager"
                decoding="async"
                draggable={false}
                className="max-h-[calc(100dvh-11.2rem)] md:max-h-[calc(100dvh-8.5rem)] max-w-full w-auto h-auto object-contain block contrast-[1.02]"
              />
            </div>
          </div>

          {/* 3D Turning Page Overlay (GPU rotateY around RTL spine) */}
          <AnimatePresence>
            {flipState && (
              <motion.div
                key={`flip-${flipState.id}`}
                data-testid="malzama-3d-flip-sheet"
                initial={{
                  rotateY: flipState.direction === 1 ? 0 : 108,
                  opacity: flipState.direction === 1 ? 1 : 0.92,
                  scale: flipState.direction === 1 ? 1 : 0.98,
                }}
                animate={{
                  rotateY: flipState.direction === 1 ? 108 : 0,
                  opacity: flipState.direction === 1 ? 0 : 1,
                  scale: 1,
                }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: 0.44,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{
                  transformOrigin: 'right center',
                  transformStyle: 'preserve-3d',
                  backfaceVisibility: 'hidden',
                }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
              >
                <div className="relative max-h-full max-w-full rounded-2xl overflow-hidden border border-white/85 bg-white shadow-[-18px_20px_48px_rgba(15,23,42,0.28)] flex items-center justify-center">
                  {/* Dynamic curl lighting gradient during 3D page turn */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-r from-slate-900/18 via-transparent to-white/25 z-10"
                  />
                  <img
                    src={getMalzamaPageImage(
                      flipState.direction === 1 ? flipState.fromPage : flipState.toPage
                    )}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="max-h-[calc(100dvh-11.2rem)] md:max-h-[calc(100dvh-8.5rem)] max-w-full w-auto h-auto object-contain block"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Previous Page Button (Right side in RTL) */}
        <button
          type="button"
          disabled={currentPageNum <= MALZAMA_COVER_PAGE}
          onClick={() => goToPage(currentPageNum - 1)}
          aria-label="الصفحة السابقة"
          className="absolute right-0.5 sm:right-2 top-1/2 -translate-y-1/2 z-20 min-h-[48px] min-w-[44px] w-11 h-12 rounded-2xl glass-icon-btn disabled:opacity-25 disabled:pointer-events-none text-slate-800 dark:text-slate-100 flex items-center justify-center transition-all duration-150 active:scale-[0.94]"
        >
          <ChevronRight strokeWidth={2.2} className="w-6 h-6" />
        </button>

        {/* Next Page Button (Left side in RTL) */}
        <button
          type="button"
          disabled={currentPageNum >= MALZAMA_LAST_PAGE}
          onClick={() => goToPage(currentPageNum + 1)}
          aria-label="الصفحة التالية"
          className="absolute left-0.5 sm:left-2 top-1/2 -translate-y-1/2 z-20 min-h-[48px] min-w-[44px] w-11 h-12 rounded-2xl bg-sky-600/90 hover:bg-sky-600 backdrop-blur-xl border border-sky-300/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_22px_rgba(2,132,199,0.28)] disabled:opacity-25 disabled:pointer-events-none text-white flex items-center justify-center transition-all duration-150 active:scale-[0.94]"
        >
          <ChevronLeft strokeWidth={2.2} className="w-6 h-6" />
        </button>
      </div>

      {/* Non-overlapping Bottom Page Indicator & Quick Jump (Keeps TOP strictly Questions-icon-only) */}
      <div className="shrink-0 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-xl glass-nav border">
        <label htmlFor="malzama-quick-page" className="sr-only">
          الانتقال السريع إلى صفحة
        </label>
        <select
          id="malzama-quick-page"
          aria-label="الانتقال السريع إلى صفحة"
          value={currentPageNum}
          onChange={(e) => goToPage(Number(e.target.value))}
          className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums cursor-pointer focus:outline-none text-center"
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
                                  goToPage(startPage);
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
    </section>
  );
};
