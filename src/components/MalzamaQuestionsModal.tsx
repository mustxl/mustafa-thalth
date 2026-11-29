import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_FIRST_PAGE,
  MALZAMA_LAST_PAGE,
  evaluateMalzamaPageQuiz,
  extractMalzamaPageQAs,
  getMalzamaPage,
  replaceRomanGroupsWithArabic,
} from '../data/malzama/index';

interface MalzamaQuestionsModalProps {
  isOpen: boolean;
  pageNumber: number;
  companionPageNumber?: number | null;
  malzamaAnswers: Record<string, string>;
  onClose: () => void;
  onSelectMalzamaAnswer: (questionId: string, option: string) => void;
  onResetMalzamaPageAnswers: (questionIds: string[]) => void;
  onGoToPage: (pageNumber: number) => void;
  onAskTutorAboutPage: (prompt: string) => void;
}

export const MalzamaQuestionsModal: React.FC<MalzamaQuestionsModalProps> = ({
  isOpen,
  pageNumber,
  companionPageNumber = null,
  malzamaAnswers,
  onClose,
  onSelectMalzamaAnswer,
  onResetMalzamaPageAnswers,
  onGoToPage,
  onAskTutorAboutPage,
}) => {
  const [selectedTabPage, setSelectedTabPage] = useState<number>(pageNumber);
  const [hideVerbatimAnswers, setHideVerbatimAnswers] = useState<boolean>(false);
  const [revealedQAIds, setRevealedQAIds] = useState<string[]>([]);

  React.useEffect(() => {
    if (isOpen) {
      setSelectedTabPage(pageNumber);
      setRevealedQAIds([]);
    }
  }, [isOpen, pageNumber]);

  const activePageNum =
    companionPageNumber && selectedTabPage === companionPageNumber
      ? companionPageNumber
      : pageNumber;

  const pageData = useMemo(() => getMalzamaPage(activePageNum), [activePageNum]);
  const chapterData = useMemo(
    () =>
      pageData
        ? CHAPTERS_DATA.find((c) => c.id === pageData.chapterId) ?? CHAPTERS_DATA[0]
        : CHAPTERS_DATA[0],
    [pageData]
  );

  const verbatimQAs = useMemo(
    () => (activePageNum >= MALZAMA_FIRST_PAGE ? extractMalzamaPageQAs(activePageNum) : []),
    [activePageNum]
  );

  const quizSummary = useMemo(
    () => (pageData ? evaluateMalzamaPageQuiz(pageData, malzamaAnswers) : null),
    [pageData, malzamaAnswers]
  );

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="malzama-drawer-title"
      className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 md:p-4"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-2xl max-h-[88dvh] md:max-h-[85dvh] rounded-t-3xl md:rounded-3xl glass-panel flex flex-col overflow-hidden shadow-2xl border border-white/60 dark:border-white/15"
      >
        {/* Mobile grab handle */}
        <div className="md:hidden w-12 h-1.5 rounded-full bg-slate-400/50 mx-auto mt-2.5 shrink-0" />

        {/* Drawer Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/50 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-sky-700 dark:text-sky-400 font-bold">
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>
                {activePageNum === 1
                  ? 'غلاف الملزمة — الصفحة الأولى'
                  : `أسئلة واختبار صفحة ${activePageNum}`}
              </span>
            </div>
            <h2
              id="malzama-drawer-title"
              className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5"
            >
              {pageData
                ? replaceRomanGroupsWithArabic(pageData.topicTitle)
                : 'ملزمة الكيمياء للصف الثالث المتوسط — الأستاذ مصطفى الأعرجي'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة أسئلة الصفحة"
            className="min-h-[40px] min-w-[40px] rounded-xl glass-icon-btn flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Spread Switcher (if 2 pages visible at once) */}
        {companionPageNumber && companionPageNumber >= MALZAMA_FIRST_PAGE && (
          <div className="px-4 sm:px-6 py-2 bg-white/35 dark:bg-slate-900/35 border-b border-white/40 dark:border-white/10 flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              اختر الصفحة:
            </span>
            {[pageNumber, companionPageNumber].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => {
                  setSelectedTabPage(num);
                  setRevealedQAIds([]);
                }}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold tabular-nums transition-colors ${
                  activePageNum === num
                    ? 'bg-sky-600 text-white'
                    : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/70'
                }`}
              >
                صفحة {num}
              </button>
            ))}
          </div>
        )}

        {/* Drawer Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activePageNum === 1 || !pageData ? (
            <div className="rounded-2xl glass-subtle p-5 space-y-4 text-center">
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                أنت الآن على <strong>غلاف الملزمة (الصفحة الأولى)</strong>. اقلب الصفحة إلى اليمين أو اضغط الزر أدناه لبدء دراسة الفصل الأول وحل الأسئلة الوزارية التفاعلية لكل صفحة.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToPage(2);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold inline-flex items-center gap-2"
              >
                <span>افتح صفحة 2 (بداية الفصل الأول)</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Verbatim Q&As */}
              {verbatimQAs.length > 0 && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                      أسئلة ووزاريات الصفحة نصاً ({verbatimQAs.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setHideVerbatimAnswers((prev) => !prev);
                        setRevealedQAIds([]);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
                    >
                      {hideVerbatimAnswers ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          <span>إظهار الأجوبة</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          <span>إخفاء للمراجعة</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {verbatimQAs.map((qa, idx) => {
                      const showAnswer = !hideVerbatimAnswers || revealedQAIds.includes(qa.id);
                      return (
                        <div key={qa.id} className="rounded-xl glass-subtle p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                            <span>{qa.tags.join(' · ')}</span>
                            <span className="tabular-nums text-slate-500">
                              {idx + 1} / {verbatimQAs.length}
                            </span>
                          </div>
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                            {qa.question}
                          </div>
                          {showAnswer ? (
                            <div className="rounded-xl bg-white/70 dark:bg-slate-900/60 border border-white/60 dark:border-white/10 p-2.5 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                الجواب (نص الملزمة):{' '}
                              </span>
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
                              className="min-h-[38px] px-3 py-1 rounded-xl glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>اعرض الجواب</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* End-of-Page Interactive Quiz */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    اختبر نفسك في صفحة {activePageNum}
                  </h3>
                  {quizSummary && (
                    <span className="text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg glass-subtle text-slate-800 dark:text-slate-200">
                      {quizSummary.isComplete
                        ? `النتيجة: ${quizSummary.correctCount} / ${quizSummary.totalCount}`
                        : `${quizSummary.answeredCount} / ${quizSummary.totalCount}`}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {pageData.questions.map((q, qIdx) => {
                    const chosen = malzamaAnswers[q.id];
                    const isAnswered = typeof chosen === 'string' && chosen.length > 0;
                    const isRight = isAnswered && chosen === q.correctAnswer;

                    return (
                      <div key={q.id} className="rounded-xl glass-subtle p-3.5 space-y-2.5">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {qIdx + 1}. {q.prompt}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt) => {
                            const selectedThis = chosen === opt;
                            const isOptCorrect = opt === q.correctAnswer;
                            let btnClass =
                              'bg-white/80 dark:bg-slate-900/65 border-white/70 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-sky-400';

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
                                className={`min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs leading-snug flex items-center justify-between gap-2 transition-all ${btnClass}`}
                              >
                                <span>{opt}</span>
                                {isAnswered && isOptCorrect && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                )}
                                {isAnswered && selectedThis && !isOptCorrect && (
                                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {isAnswered && (
                          <div
                            className={`rounded-xl border p-2.5 text-xs leading-relaxed ${
                              isRight
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300/70 text-emerald-900 dark:text-emerald-200'
                                : 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300/70 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="font-bold">
                              {isRight ? 'أحسنت! ' : 'التوضيح المعتمد: '}
                            </span>
                            {q.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Drawer Footer */}
        {pageData && (
          <div className="px-4 sm:px-6 py-3 border-t border-white/50 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white/40 dark:bg-slate-950/40">
            <div className="flex items-center gap-2">
              {quizSummary && quizSummary.answeredCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onResetMalzamaPageAnswers(pageData.questions.map((q) => q.id))
                  }
                  className="min-h-[40px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAskTutorAboutPage(
                    `اشرح لي صفحة ${activePageNum} (${pageData.topicTitle}) من ${chapterData.shortTitle} بنص الكتاب والملزمة المعتمد وزارياً.`
                  );
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>اشرح بالمساعد</span>
              </button>
            </div>

            {activePageNum < MALZAMA_LAST_PAGE && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToPage(activePageNum + 1);
                }}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <span>الصفحة التالية (ص {activePageNum + 1})</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
