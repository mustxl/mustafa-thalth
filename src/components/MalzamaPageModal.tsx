import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_COVER_PAGE,
  evaluateMalzamaPageQuiz,
  extractMalzamaPageQAs,
  getMalzamaChapterStartPage,
  getMalzamaPage,
  replaceRomanGroupsWithArabic,
} from '../data/malzama/index';
import { triggerLightHaptic } from '../utils/haptics';
import { BookOpen, CheckCircle2, Eye, EyeOff, ListOrdered, RotateCcw, X, XCircle } from 'lucide-react';

interface MalzamaPageModalProps {
  isOpen: boolean;
  isCoverPage: boolean;
  currentPageNum: number;
  activeChapterId: number;
  activeChapterTitle: string;
  malzamaAnswers: Record<string, string>;
  onClose: () => void;
  onJumpToPage: (pageNumber: number) => void;
  onSelectMalzamaAnswer: (questionId: string, option: string) => void;
  onResetMalzamaPageAnswers: (questionIds: string[]) => void;
}

export const MalzamaPageModal: React.FC<MalzamaPageModalProps> = ({
  isOpen,
  isCoverPage,
  currentPageNum,
  activeChapterId,
  activeChapterTitle,
  malzamaAnswers,
  onClose,
  onJumpToPage,
  onSelectMalzamaAnswer,
  onResetMalzamaPageAnswers,
}) => {
  const [modalView, setModalView] = useState<'questions' | 'index'>(
    isCoverPage ? 'index' : 'questions'
  );
  const [hideVerbatimAnswers, setHideVerbatimAnswers] = useState<boolean>(false);
  const [revealedQAIds, setRevealedQAIds] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      setModalView(isCoverPage ? 'index' : 'questions');
      setRevealedQAIds([]);
    }
  }, [isOpen, isCoverPage, currentPageNum]);

  const activePage = useMemo(
    () => (isOpen && !isCoverPage ? getMalzamaPage(currentPageNum) : undefined),
    [currentPageNum, isCoverPage, isOpen]
  );

  const pageQuizSummary = useMemo(
    () => (activePage ? evaluateMalzamaPageQuiz(activePage, malzamaAnswers) : null),
    [activePage, malzamaAnswers]
  );

  const pageVerbatimQAs = useMemo(
    () => (isOpen && !isCoverPage ? extractMalzamaPageQAs(currentPageNum) : []),
    [currentPageNum, isCoverPage, isOpen]
  );

  if (typeof document === 'undefined') return null;

  const showingIndex = isCoverPage || modalView === 'index';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          role="dialog"
          aria-modal="true"
          aria-label={
            showingIndex
              ? 'فهرس فصول الملزمة والانتقال السريع'
              : `أسئلة واختبار صفحة ${currentPageNum}`
          }
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88dvh] rounded-2xl bg-white/92 dark:bg-slate-900/92 backdrop-blur-2xl border border-white/80 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-white/55 dark:border-white/10 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                    {showingIndex
                      ? 'فهرس فصول الملزمة والانتقال السريع'
                      : `أسئلة صفحة ${currentPageNum}: ${replaceRomanGroupsWithArabic(
                          activePage?.topicTitle ?? ''
                        )}`}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {showingIndex
                      ? 'اختر أي فصل للانتقال الفوري إلى بدايته دون انتظار'
                      : activeChapterTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق نافذة الأسئلة"
                  className="min-h-[44px] min-w-[44px] rounded-xl glass-icon-btn text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {!isCoverPage && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl glass-subtle">
                  <button
                    type="button"
                    onClick={() => {
                      triggerLightHaptic();
                      setModalView('questions');
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      modalView === 'questions'
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>أسئلة صفحة {currentPageNum}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerLightHaptic();
                      setModalView('index');
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      modalView === 'index'
                        ? 'theme-btn-primary shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                    <span>فهرس الفصول (1–9)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
              {showingIndex ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      triggerLightHaptic();
                      onClose();
                      onJumpToPage(MALZAMA_COVER_PAGE);
                    }}
                    className={`w-full min-h-[48px] p-3 rounded-xl glass-subtle text-right flex items-center justify-between gap-2 transition-all duration-150 ${
                      isCoverPage ? 'border-sky-500 ring-1 ring-sky-500/30' : 'hover:border-sky-500'
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      غلاف الملزمة — الصفحة الرئيسية
                    </span>
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                      ص 1
                    </span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CHAPTERS_DATA.map((ch) => {
                      const startPage = getMalzamaChapterStartPage(ch.id);
                      const isCurrentChapter = !isCoverPage && activeChapterId === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            triggerLightHaptic();
                            onClose();
                            onJumpToPage(startPage);
                          }}
                          className={`min-h-[52px] p-3.5 rounded-xl glass-subtle text-right flex items-center justify-between gap-2 transition-all duration-150 ${
                            isCurrentChapter
                              ? 'border-sky-500 ring-1 ring-sky-500/30 bg-sky-50/70 dark:bg-sky-950/35'
                              : 'hover:border-sky-500'
                          }`}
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
                          className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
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
                                  className="min-h-[44px] px-3.5 py-2 rounded-lg glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5"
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
                                      onClick={() => {
                                        triggerLightHaptic();
                                        onSelectMalzamaAnswer(q.id, opt);
                                      }}
                                      aria-pressed={selectedThis}
                                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${btnClass}`}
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
                          className="min-h-[44px] px-3.5 py-2 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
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
  );
};
