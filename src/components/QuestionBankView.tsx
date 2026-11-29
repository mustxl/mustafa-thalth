import React, { useState, useMemo } from 'react';
import { Search, CheckCircle2, XCircle, Eye, EyeOff, Bookmark } from 'lucide-react';
import {
  DEFINITIONS_BANK,
  REASONS_BANK,
  BLANKS_AND_MCQS_BANK,
  PROBLEMS_AND_EQUATIONS_BANK,
  TEXTBOOK_SOLUTIONS_BANK,
} from '../data/questionBank';
import { CHAPTERS_DATA } from '../data/chapters';
import { filterCurriculumItems } from '../utils/chemistryLogic';

export type BankSection = 'definitions' | 'reasons' | 'blanks' | 'problems' | 'textbook';

interface QuestionBankViewProps {
  initialChapterFilter?: number | 'all';
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string) => void;
  persistedMcqAnswers?: Record<string, string>;
  onSelectMcqAnswer?: (questionId: string, option: string) => void;
}

const BANK_TABS: Array<{ id: BankSection; label: string }> = [
  { id: 'definitions', label: 'التعاريف' },
  { id: 'reasons', label: 'التعاليل' },
  { id: 'blanks', label: 'الفراغات والاختيارات' },
  { id: 'problems', label: 'المسائل والمعادلات' },
  { id: 'textbook', label: 'حل أسئلة الكتاب' },
];

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  initialChapterFilter = 'all',
  bookmarkedIds = [],
  onToggleBookmark,
  persistedMcqAnswers,
  onSelectMcqAnswer,
}) => {
  const [activeSection, setActiveSection] = useState<BankSection>('definitions');
  const [chapterFilter, setChapterFilter] = useState<number | 'all'>(initialChapterFilter);
  const [query, setQuery] = useState<string>('');
  const [showAllReasons, setShowAllReasons] = useState<boolean>(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [localSelectedAnswers, setLocalSelectedAnswers] = useState<Record<string, string>>({});

  const selectedAnswers = persistedMcqAnswers ?? localSelectedAnswers;

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({
      ...prev,
      [id]: !(id in prev ? prev[id] : showAllReasons),
    }));
  };

  const handleChooseMcq = (id: string, opt: string) => {
    if (onSelectMcqAnswer) {
      onSelectMcqAnswer(id, opt);
    } else {
      setLocalSelectedAnswers((prev) => ({ ...prev, [id]: opt }));
    }
  };

  const definitions = useMemo(
    () =>
      filterCurriculumItems(DEFINITIONS_BANK, chapterFilter, query, (d) => [
        d.term,
        d.definition,
        d.ministerialTag ?? '',
      ]),
    [chapterFilter, query]
  );

  const reasons = useMemo(
    () =>
      filterCurriculumItems(REASONS_BANK, chapterFilter, query, (r) => [
        r.question,
        r.answer,
        r.ministerialTag ?? '',
      ]),
    [chapterFilter, query]
  );

  const blanks = useMemo(
    () =>
      filterCurriculumItems(BLANKS_AND_MCQS_BANK, chapterFilter, query, (b) => [
        b.prompt,
        b.correctAnswer,
        b.explanation,
      ]),
    [chapterFilter, query]
  );

  const problems = useMemo(
    () =>
      filterCurriculumItems(PROBLEMS_AND_EQUATIONS_BANK, chapterFilter, query, (p) => [
        p.title,
        p.statement,
        p.finalResult,
        ...p.solutionSteps,
      ]),
    [chapterFilter, query]
  );

  const textbookSolutions = useMemo(
    () =>
      filterCurriculumItems(TEXTBOOK_SOLUTIONS_BANK, chapterFilter, query, (t) => [
        t.questionNumber,
        t.questionText,
        t.solution,
      ]),
    [chapterFilter, query]
  );

  const activeCount =
    activeSection === 'definitions'
      ? definitions.length
      : activeSection === 'reasons'
        ? reasons.length
        : activeSection === 'blanks'
          ? blanks.length
          : activeSection === 'problems'
            ? problems.length
            : textbookSolutions.length;

  const mcqAnsweredCount = Object.keys(selectedAnswers).length;
  const mcqCorrectCount = BLANKS_AND_MCQS_BANK.filter(
    (item) => selectedAnswers[item.id] === item.correctAnswer
  ).length;

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <section className="rounded-2xl glass-panel p-4 md:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg md:text-2xl font-bold text-slate-900 dark:text-slate-100">
              الموسوعة الكاملة: تعاريف، تعاليل، فراغات، مسائل، وحلول الكتاب
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              نصوص الأجوبة ملتزمة بنص كتاب الكيمياء الثالث المتوسط وملزمة الأستاذ مصطفى الأعرجي · المعروض حالياً: {activeCount} عنصر
            </p>
          </div>
          {activeSection === 'blanks' && mcqAnsweredCount > 0 && (
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums whitespace-nowrap">
              الاختبار التفاعلي: {mcqCorrectCount} / {mcqAnsweredCount} إجابة صحيحة
            </div>
          )}
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 p-1.5 glass-subtle rounded-xl overflow-x-auto">
          {BANK_TABS.map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                  active
                    ? 'bg-white/90 dark:bg-slate-900/90 text-sky-700 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search + Chapter Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-8 relative">
            <label htmlFor="bank-search" className="sr-only">
              ابحث في بنك الأسئلة
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="bank-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بكلمة مفتاحية (مثال: التميؤ، الثرميت، البوكسايت، هوند، فراش...)"
              className="w-full min-h-[44px] pr-10 pl-3 rounded-xl glass-input text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-2 focus:outline-sky-600"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="bank-chapter-select" className="sr-only">
              تصفية حسب الفصل
            </label>
            <select
              id="bank-chapter-select"
              value={chapterFilter}
              onChange={(e) =>
                setChapterFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full min-h-[44px] px-3 rounded-xl glass-input text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
            >
              <option value="all">جميع الفصول (1–9)</option>
              {CHAPTERS_DATA.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  الفصل {ch.id}: {ch.shortTitle}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Empty State */}
      {activeCount === 0 && (
        <div className="rounded-2xl glass-panel p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            لم يتم العثور على نتائج مطابقة لبحثك.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setChapterFilter('all');
            }}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold"
          >
            إعادة ضبط البحث والفلاتر
          </button>
        </div>
      )}

      {/* 1. Definitions List */}
      {activeSection === 'definitions' && definitions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {definitions.map((item) => {
            const isSaved = bookmarkedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="rounded-2xl glass-panel p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                    <span>الفصل {item.chapter}</span>
                    {item.ministerialTag && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-700 dark:text-sky-400 font-medium">{item.ministerialTag}</span>
                      </>
                    )}
                  </div>
                  {onToggleBookmark && (
                    <button
                      type="button"
                      onClick={() => onToggleBookmark(item.id)}
                      aria-label={isSaved ? `إزالة ${item.term} من المراجعة` : `حفظ ${item.term} للمراجعة`}
                      aria-pressed={isSaved}
                      className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                        isSaved
                          ? 'bg-amber-50/85 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300'
                          : 'glass-subtle text-slate-500 hover:text-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      <Bookmark className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {item.term}
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{item.definition}</p>
              </article>
            );
          })}
        </div>
      )}

      {/* 2. Reasons List */}
      {activeSection === 'reasons' && reasons.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              الأجوبة مخفية افتراضياً لتختبر حفظك قبل كشف الجواب
            </span>
            <button
              type="button"
              onClick={() => {
                setShowAllReasons((prev) => !prev);
                setRevealedIds({});
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl glass-panel text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 hover:bg-white/80 dark:hover:bg-slate-800/80 transition-colors"
            >
              {showAllReasons ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showAllReasons ? 'إخفاء كل الأجوبة' : 'إظهار كل الأجوبة'}</span>
            </button>
          </div>

          {reasons.map((item) => {
            const isOpen = item.id in revealedIds ? revealedIds[item.id] : showAllReasons;
            const isSaved = bookmarkedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="rounded-2xl glass-panel p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span>الفصل {item.chapter}</span>
                      {item.ministerialTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-700 dark:text-sky-400 font-medium">{item.ministerialTag}</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                      {item.question}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item.id)}
                        aria-label={isSaved ? `إزالة تعليل من المراجعة` : `حفظ تعليل للمراجعة`}
                        aria-pressed={isSaved}
                        className={`min-h-[40px] min-w-[40px] rounded-lg border flex items-center justify-center transition-colors ${
                          isSaved
                            ? 'bg-amber-50/85 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300'
                            : 'glass-subtle text-slate-500 hover:text-slate-800 dark:hover:text-slate-100'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleReveal(item.id)}
                      aria-label={isOpen ? `إخفاء جواب: ${item.question}` : `إظهار جواب: ${item.question}`}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg glass-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {isOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{isOpen ? 'إخفاء الجواب' : 'كشف الجواب'}</span>
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-2 border-t border-white/50 dark:border-white/10">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 ml-1">
                      الجواب (نص الكتاب):
                    </span>
                    {item.answer}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* 3. Blanks & Interactive MCQs */}
      {activeSection === 'blanks' && blanks.length > 0 && (
        <div className="space-y-4">
          {blanks.map((item) => {
            const chosen = selectedAnswers[item.id];
            const isCorrect = chosen === item.correctAnswer;
            return (
              <article
                key={item.id}
                className="rounded-2xl glass-panel p-5 space-y-3"
              >
                <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                  <span>الفصل {item.chapter}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.kind}</span>
                  {item.ministerialTag && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-700 dark:text-sky-400 font-medium">{item.ministerialTag}</span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                  {item.prompt}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {item.options.map((opt) => {
                    const isSelected = chosen === opt;
                    const showRight = chosen && opt === item.correctAnswer;
                    const showWrong = isSelected && !isCorrect;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleChooseMcq(item.id, opt)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-right text-xs md:text-sm font-medium transition-all duration-150 flex items-center justify-between gap-2 ${
                          showRight
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : showWrong
                              ? 'bg-red-50/90 dark:bg-red-950/50 border-red-400 text-red-800 dark:text-red-300'
                              : 'glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <span>{opt}</span>
                        {showRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        {showWrong && <XCircle className="w-4 h-4 text-red-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                {chosen && (
                  <p
                    className={`text-xs font-medium pt-2 border-t border-white/50 dark:border-white/10 ${
                      isCorrect
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {isCorrect ? 'إجابة صحيحة: ' : `الإجابة الصحيحة هي (${item.correctAnswer}): `}
                    {item.explanation}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* 4. Problems & Equations */}
      {activeSection === 'problems' && problems.length > 0 && (
        <div className="space-y-4">
          {problems.map((prob) => (
            <article
              key={prob.id}
              className="rounded-2xl glass-panel p-5 space-y-3"
            >
              <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                <span>الفصل {prob.chapter}</span>
                <span aria-hidden="true">·</span>
                <span>{prob.kind}</span>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700 dark:text-sky-400">{prob.source}</span>
              </div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {prob.title}
              </h2>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed glass-subtle p-3.5 rounded-xl">
                {prob.statement}
              </p>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {prob.solutionSteps.map((step, i) => (
                  <li key={i} className="tabular-nums">
                    {step}
                  </li>
                ))}
              </ul>
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 pt-2 border-t border-white/50 dark:border-white/10">
                النتيجة النهائية: {prob.finalResult}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* 5. Textbook Chapter Solutions */}
      {activeSection === 'textbook' && textbookSolutions.length > 0 && (
        <div className="space-y-4">
          {textbookSolutions.map((tb) => (
            <article
              key={tb.id}
              className="rounded-2xl glass-panel p-5 space-y-2.5"
            >
              <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <span className="font-semibold text-sky-700 dark:text-sky-400">الفصل {tb.chapter}</span>
                <span aria-hidden="true">·</span>
                <span>{tb.questionNumber}</span>
              </div>
              <h2 className="font-display text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                {tb.questionText}
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-2 border-t border-white/50 dark:border-white/10">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 ml-1">الحل المنهجي:</span>
                {tb.solution}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
