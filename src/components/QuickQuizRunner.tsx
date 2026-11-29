import React, { useState, useMemo } from 'react';
import { CheckCircle2, XCircle, RotateCcw, ArrowLeft, Zap } from 'lucide-react';
import { CHAPTERS_DATA } from '../data/chapters';
import { buildQuickQuiz } from '../utils/studyProgress';

interface QuickQuizRunnerProps {
  initialChapter?: number | 'all';
  onQuizCompleted: (correct: number, total: number) => void;
  onExplainTopic?: (prompt: string) => void;
}

export const QuickQuizRunner: React.FC<QuickQuizRunnerProps> = ({
  initialChapter = 'all',
  onQuizCompleted,
  onExplainTopic,
}) => {
  const [chapterFilter, setChapterFilter] = useState<number | 'all'>(initialChapter);
  const [seed, setSeed] = useState<number>(0);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [isFinished, setIsFinished] = useState<boolean>(false);

  const questions = useMemo(() => buildQuickQuiz(chapterFilter, 5, seed), [chapterFilter, seed]);
  const currentQuestion = questions[currentIdx];

  const handleRestart = (nextChapter = chapterFilter, nextSeed = seed + 1) => {
    setChapterFilter(nextChapter);
    setSeed(nextSeed);
    setCurrentIdx(0);
    setAnswers({});
    setIsFinished(false);
  };

  const correctCount = questions.filter((q) => answers[q.id] === q.correctAnswer).length;

  const handleSelectOption = (option: string) => {
    if (!currentQuestion || answers[currentQuestion.id]) return;
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: option }));
  };

  const handleNext = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
    } else {
      setIsFinished(true);
      onQuizCompleted(correctCount, questions.length);
    }
  };

  if (questions.length === 0) {
    return (
      <div className="rounded-2xl glass-panel p-6 text-center space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          لا تتوفر أسئلة اختيارات كافية لهذا الفصل وحده.
        </p>
        <button
          type="button"
          onClick={() => handleRestart('all', seed + 1)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold"
        >
          تحدّي شامل من كل الفصول
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Chapter Selector & Progress Strip */}
      <section className="rounded-2xl glass-panel p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Zap className="w-5 h-5 text-amber-500 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              تحدّي الـ {questions.length} أسئلة السريع
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              اختبر معلوماتك في دقيقة واحدة مع تصحيح فوري
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="quiz-chapter-select" className="sr-only">
            اختر الفصل للتحدي
          </label>
          <select
            id="quiz-chapter-select"
            value={chapterFilter}
            onChange={(e) =>
              handleRestart(e.target.value === 'all' ? 'all' : Number(e.target.value), 0)
            }
            className="min-h-[44px] px-3 rounded-xl glass-input text-xs md:text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">كل الفصول (شامل)</option>
            {CHAPTERS_DATA.map((ch) => (
              <option key={ch.id} value={ch.id}>
                الفصل {ch.id}: {ch.shortTitle}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleRestart(chapterFilter, seed + 1)}
            aria-label="بدء أسئلة جديدة"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-slate-800/80 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </section>

      {isFinished ? (
        <section
          data-testid="quick-quiz-summary"
          className="rounded-2xl glass-panel p-6 md:p-8 text-center space-y-5"
        >
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">نتيجة التحدّي</div>
            <div className="font-display text-3xl md:text-4xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {correctCount} / {questions.length}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {correctCount === questions.length
                ? 'ممتاز جداً! سيطرت على هذا التحدي بالكامل.'
                : correctCount >= Math.ceil(questions.length * 0.6)
                  ? 'أداء جيد! جولة سريعة أخرى وتضمن الدرجة الكاملة.'
                  : 'بداية موفقة — راجع الشرح أو البطاقات ثم أعد المحاولة.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => handleRestart(chapterFilter, seed + 1)}
              className="min-h-[46px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>تحدّي 5 أسئلة جديدة</span>
            </button>
          </div>
        </section>
      ) : (
        currentQuestion && (
          <article className="rounded-2xl glass-panel p-5 md:p-6 space-y-4">
            {/* Step Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  السؤال {currentIdx + 1} من {questions.length} · الفصل {currentQuestion.chapter}
                </span>
                <span>{currentQuestion.ministerialTag ?? currentQuestion.kind}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200/70 dark:bg-slate-700/70 overflow-hidden">
                <div
                  className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-200"
                  style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
                />
              </div>
            </div>

            <h3 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
              {currentQuestion.prompt}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentQuestion.options.map((opt) => {
                const chosen = answers[currentQuestion.id];
                const isSelected = chosen === opt;
                const isRight = chosen && opt === currentQuestion.correctAnswer;
                const isWrong = isSelected && opt !== currentQuestion.correctAnswer;

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(chosen)}
                    onClick={() => handleSelectOption(opt)}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-right text-sm font-medium transition-all duration-150 flex items-center justify-between gap-2 ${
                      isRight
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                        : isWrong
                          ? 'bg-red-50/90 dark:bg-red-950/50 border-red-400 text-red-800 dark:text-red-300'
                          : 'glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-800/80 disabled:opacity-80'
                    }`}
                  >
                    <span>{opt}</span>
                    {isRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    {isWrong && <XCircle className="w-4 h-4 text-red-600 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {answers[currentQuestion.id] && (
              <div className="pt-3 border-t border-white/50 dark:border-white/10 space-y-3">
                <p
                  className={`text-xs md:text-sm font-medium leading-relaxed ${
                    answers[currentQuestion.id] === currentQuestion.correctAnswer
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {answers[currentQuestion.id] === currentQuestion.correctAnswer
                    ? 'إجابة صحيحة: '
                    : `الإجابة الصحيحة هي (${currentQuestion.correctAnswer}): `}
                  {currentQuestion.explanation}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {onExplainTopic && (
                    <button
                      type="button"
                      onClick={() =>
                        onExplainTopic(
                          `اذكر لي نص الكتاب والملزمة الذي يوضح لماذا الإجابة هي "${currentQuestion.correctAnswer}" في سؤال: ${currentQuestion.prompt}`
                        )
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80"
                    >
                      اعرض نص الكتاب بالمساعد
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs md:text-sm font-semibold flex items-center gap-2 mr-auto transition-colors"
                  >
                    <span>{currentIdx + 1 < questions.length ? 'السؤال التالي' : 'عرض النتيجة النهائية'}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </article>
        )
      )}
    </div>
  );
};
