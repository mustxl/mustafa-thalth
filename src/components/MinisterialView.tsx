import React, { useState, useMemo } from 'react';
import { Search, Eye, EyeOff, Bookmark } from 'lucide-react';
import { EXAM_ROUNDS, EXAM_YEARS, MINISTERIAL_EXAMS } from '../data/ministerialExams';
import { CHAPTERS_DATA } from '../data/chapters';
import { filterMinisterialItems, type ExamRound } from '../utils/chemistryLogic';

interface MinisterialViewProps {
  initialChapterFilter?: number | 'all';
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string) => void;
}

export const MinisterialView: React.FC<MinisterialViewProps> = ({
  initialChapterFilter = 'all',
  bookmarkedIds = [],
  onToggleBookmark,
}) => {
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedRound, setSelectedRound] = useState<ExamRound | 'all'>('all');
  const [selectedChapter, setSelectedChapter] = useState<number | 'all'>(initialChapterFilter);
  const [query, setQuery] = useState<string>('');
  const [showAllAnswers, setShowAllAnswers] = useState<boolean>(false);
  const [toggledIds, setToggledIds] = useState<Record<string, boolean>>({});

  const filteredQuestions = useMemo(
    () =>
      filterMinisterialItems(MINISTERIAL_EXAMS, {
        year: selectedYear,
        round: selectedRound,
        chapter: selectedChapter,
        query,
      }),
    [selectedYear, selectedRound, selectedChapter, query]
  );

  const isAnswerVisible = (id: string) => {
    if (id in toggledIds) return toggledIds[id];
    return showAllAnswers;
  };

  const toggleSingle = (id: string) => {
    setToggledIds((prev) => ({
      ...prev,
      [id]: !(id in prev ? prev[id] : showAllAnswers),
    }));
  };

  const handleToggleAll = () => {
    const next = !showAllAnswers;
    setShowAllAnswers(next);
    setToggledIds({});
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl glass-panel p-4 md:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg md:text-2xl font-bold text-slate-900 dark:text-slate-100">
              بنك الأسئلة الوزارية وحلولها (2018 – 2026)
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              شامل التمهيدي والدور الأول والثاني والثالث · النتائج المعروضة: {filteredQuestions.length} سؤال وزاري
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleAll}
            className="min-h-[44px] px-4 py-2 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            {showAllAnswers ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{showAllAnswers ? 'إخفاء الأجوبة (اختبر نفسك)' : 'إظهار جميع الأجوبة'}</span>
          </button>
        </div>

        {/* Year Filter Buttons */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">السنة الدراسية:</div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-all duration-150 ${
                selectedYear === 'all'
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/20'
                  : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80'
              }`}
            >
              كل السنوات
            </button>
            {EXAM_YEARS.map((yr) => {
              const active = selectedYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 border transition-all duration-150 ${
                    active
                      ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/20'
                      : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80'
                  }`}
                >
                  {yr}
                </button>
              );
            })}
          </div>
        </div>

        {/* Round Filter + Chapter + Search */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 flex items-center gap-1 p-1.5 glass-subtle rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedRound('all')}
              className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedRound === 'all'
                  ? 'bg-white/90 dark:bg-slate-900/90 text-sky-700 dark:text-sky-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              كل الأدوار
            </button>
            {EXAM_ROUNDS.map((round) => (
              <button
                key={round}
                type="button"
                onClick={() => setSelectedRound(round)}
                className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedRound === round
                    ? 'bg-white/90 dark:bg-slate-900/90 text-sky-700 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {round}
              </button>
            ))}
          </div>

          <div className="md:col-span-3">
            <label htmlFor="min-chapter-select" className="sr-only">
              اختر الفصل
            </label>
            <select
              id="min-chapter-select"
              value={selectedChapter}
              onChange={(e) =>
                setSelectedChapter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full min-h-[44px] px-3 rounded-xl glass-input text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all">جميع الفصول</option>
              {CHAPTERS_DATA.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  الفصل {ch.id}: {ch.shortTitle}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 relative">
            <label htmlFor="min-search" className="sr-only">
              ابحث في الأسئلة الوزارية
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="min-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في الوزاريات..."
              className="w-full min-h-[44px] pr-10 pl-3 rounded-xl glass-input text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        </div>
      </section>

      {filteredQuestions.length === 0 ? (
        <div className="rounded-2xl glass-panel p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            لا توجد أسئلة وزارية مطابقة للخيارات المحددة.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedYear('all');
              setSelectedRound('all');
              setSelectedChapter('all');
              setQuery('');
            }}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold"
          >
            عرض جميع الأسئلة الوزارية
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredQuestions.map((item) => {
            const visible = isAnswerVisible(item.id);
            const isSaved = bookmarkedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="rounded-2xl glass-panel p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="font-bold text-sky-700 dark:text-sky-400">
                        وزاري {item.year}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.round}</span>
                      <span aria-hidden="true">·</span>
                      <span>الفصل {item.chapter}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                    </div>
                    <h2 className="font-display text-sm md:text-base font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                      {item.question}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item.id)}
                        aria-label={isSaved ? `إزالة سؤال ${item.year} من المراجعة` : `حفظ سؤال ${item.year} للمراجعة`}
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
                      onClick={() => toggleSingle(item.id)}
                      aria-label={visible ? `إخفاء حل سؤال ${item.year} ${item.round}` : `إظهار حل سؤال ${item.year} ${item.round}`}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg glass-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {visible ? 'إخفاء الحل' : 'عرض الحل'}
                    </button>
                  </div>
                </div>

                {visible && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-2.5 border-t border-white/50 dark:border-white/10">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 ml-1">
                      الجواب النموذجي (نص الكتاب):
                    </span>
                    {item.answer}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
