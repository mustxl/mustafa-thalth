import React, { useState, useMemo } from 'react';
import { RotateCw, ChevronRight, ChevronLeft, Bookmark, Check } from 'lucide-react';
import { CHAPTERS_DATA } from '../data/chapters';
import { buildFlashcards } from '../utils/studyProgress';

interface FlashcardsDeckProps {
  initialChapter?: number | 'all';
  bookmarkedIds: string[];
  onToggleBookmark: (itemId: string) => void;
}

export const FlashcardsDeck: React.FC<FlashcardsDeckProps> = ({
  initialChapter = 'all',
  bookmarkedIds,
  onToggleBookmark,
}) => {
  const [chapterFilter, setChapterFilter] = useState<number | 'all'>(initialChapter);
  const [index, setIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);

  const cards = useMemo(() => buildFlashcards(chapterFilter), [chapterFilter]);
  const safeIndex = cards.length === 0 ? 0 : Math.min(index, cards.length - 1);
  const card = cards[safeIndex];

  const handleSelectChapter = (next: number | 'all') => {
    setChapterFilter(next);
    setIndex(0);
    setIsFlipped(false);
  };

  const goNext = () => {
    if (cards.length === 0) return;
    setIsFlipped(false);
    setIndex((prev) => (prev + 1) % cards.length);
  };

  const goPrev = () => {
    if (cards.length === 0) return;
    setIsFlipped(false);
    setIndex((prev) => (prev - 1 + cards.length) % cards.length);
  };

  const isSaved = card ? bookmarkedIds.includes(card.id) : false;

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <section className="rounded-2xl glass-panel p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            بطاقات الحفظ السريعة (تعاريف وتعاليل)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            اضغط البطاقة لتختبر نفسك قبل رؤية الجواب · البطاقة {cards.length === 0 ? 0 : safeIndex + 1} من {cards.length}
          </p>
        </div>

        <div>
          <label htmlFor="flashcard-chapter" className="sr-only">
            تصفية البطاقات حسب الفصل
          </label>
          <select
            id="flashcard-chapter"
            value={chapterFilter}
            onChange={(e) =>
              handleSelectChapter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="min-h-[44px] px-3 rounded-xl glass-input text-xs md:text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">جميع الفصول ({buildFlashcards('all').length} بطاقة)</option>
            {CHAPTERS_DATA.map((ch) => (
              <option key={ch.id} value={ch.id}>
                الفصل {ch.id}: {ch.shortTitle}
              </option>
            ))}
          </select>
        </div>
      </section>

      {card && (
        <div className="space-y-4">
          {/* Interactive Flip Card */}
          <button
            type="button"
            data-testid="flashcard-surface"
            onClick={() => setIsFlipped((prev) => !prev)}
            aria-label={isFlipped ? 'إظهار السؤال' : 'اقلب البطاقة لإظهار الجواب'}
            className={`w-full min-h-[240px] md:min-h-[270px] rounded-2xl p-6 md:p-8 text-center flex flex-col items-center justify-between gap-4 transition-all duration-150 active:scale-[0.99] ${
              isFlipped
                ? 'bg-emerald-50/75 dark:bg-emerald-950/35 backdrop-blur-xl border border-emerald-300/80 dark:border-emerald-700/60 shadow-[0_10px_30px_rgba(16,185,129,0.1)]'
                : 'glass-panel hover:border-sky-400/70 dark:hover:border-sky-500/50'
            }`}
          >
            <div className="w-full flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                الفصل {card.chapter} · {card.kindLabel}
              </span>
              <span>{isFlipped ? 'الجواب نصاً (الكتاب/الملزمة)' : 'السؤال'}</span>
            </div>

            <div className="my-auto max-w-2xl">
              {!isFlipped ? (
                <p className="font-display text-lg md:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed text-balance">
                  {card.front}
                </p>
              ) : (
                <p className="text-sm md:text-base font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                  {card.back}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-400">
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isFlipped ? 'اضغط للعودة للسؤال' : 'اضغط لقلب البطاقة ورؤية الجواب'}</span>
            </div>
          </button>

          {/* Thumb-Friendly Controls */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={goPrev}
              className="min-h-[46px] px-3 py-2 rounded-xl glass-panel hover:bg-white/80 dark:hover:bg-slate-800/80 text-xs md:text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.97]"
            >
              <ChevronRight className="w-4 h-4" />
              <span>السابق</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleBookmark(card.id)}
              aria-pressed={isSaved}
              className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs md:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.97] ${
                isSaved
                  ? 'bg-amber-50/85 dark:bg-amber-950/40 backdrop-blur-md border-amber-400 text-amber-800 dark:text-amber-300'
                  : 'glass-panel text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>{isSaved ? 'محفوظة' : 'احفظها'}</span>
            </button>

            <button
              type="button"
              onClick={goNext}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs md:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm shadow-sky-600/20 transition-all duration-150 active:scale-[0.97]"
            >
              <Check className="w-4 h-4" />
              <span>التالي</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
