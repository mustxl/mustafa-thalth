import React, { useState } from 'react';
import {
  ArrowLeft,
  Zap,
  Layers,
  FlaskConical,
  Award,
  CheckCircle2,
  Circle,
  Bookmark,
  Trash2,
} from 'lucide-react';
import { CHAPTERS_DATA } from '../data/chapters';
import {
  MALZAMA_CHAPTER_RANGES,
  getMalzamaCompletionStats,
} from '../data/malzama/index';
import { resolveBookmarkedItems, type StudyProgressState } from '../utils/studyProgress';
import type { PracticeMode } from './PracticeView';
import type { LabTool } from './LabsView';

interface HomeViewProps {
  progress: StudyProgressState;
  onOpenChapter: (chapterId: number) => void;
  onResumeMalzamaPage: (pageNumber: number) => void;
  onToggleChapterComplete: (chapterId: number) => void;
  onOpenPractice: (mode: PracticeMode, chapterFilter?: number | 'all') => void;
  onOpenLab: (tool: LabTool) => void;
  onToggleBookmark: (itemId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  progress,
  onOpenChapter,
  onResumeMalzamaPage,
  onToggleChapterComplete,
  onOpenPractice,
  onOpenLab,
  onToggleBookmark,
}) => {
  const [expandedSavedId, setExpandedSavedId] = useState<string | null>(null);

  const lastChapter =
    CHAPTERS_DATA.find((c) => c.id === progress.lastChapterId) ?? CHAPTERS_DATA[0];
  const completedCount = progress.completedChapters.length;
  const completionPct = Math.round((completedCount / CHAPTERS_DATA.length) * 100);
  const malzamaStats = getMalzamaCompletionStats(progress.malzamaAnswers);
  const savedItems = resolveBookmarkedItems(progress.bookmarkedIds);

  return (
    <div className="space-y-6">
      {/* 1. Hero Orientation + Resume Card */}
      <section className="rounded-2xl glass-panel p-5 md:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 font-medium">
                <span>ملزمة الكيمياء الثالث</span>
                <span aria-hidden="true">·</span>
                <span>منهج 2018 – 2026</span>
                <span aria-hidden="true">·</span>
                <span>الصفحات الأصلية (ص 1 – 146)</span>
              </div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100 text-balance leading-snug">
                ملزمة الاستاذ مصطفى الأعرجي طريقك نحو 100 درجة في الوزاري
              </h1>
              <ul className="space-y-1.5 pt-1 text-sm text-slate-700 dark:text-slate-200 leading-relaxed max-w-2xl">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>تم كتابة كل التعاريف المهمة بالوزاري</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>تم إضافة كل التعاليل المهمة بالوزاري</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>تم إضافة كل انماط الاسئلة الترتيب الالكتروني في الفصل الاول</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  onResumeMalzamaPage(
                    completedCount === 0 && progress.lastMalzamaPage === 2
                      ? 1
                      : progress.lastMalzamaPage
                  )
                }
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shadow-sm shadow-sky-600/20 transition-all duration-150"
              >
                <span>
                  {completedCount === 0 && progress.lastMalzamaPage === 2
                    ? `ابدأ الملزمة (الغلاف ص 1 · الفصل 1)`
                    : `واصل الملزمة (ص ${progress.lastMalzamaPage} · ${lastChapter.shortTitle})`}
                </span>
                <ArrowLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenPractice('quiz', 'all')}
                className="min-h-[46px] px-4 py-2.5 rounded-xl glass-subtle hover:bg-white/75 dark:hover:bg-slate-800/70 active:scale-[0.98] text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150"
              >
                <Zap className="w-4 h-4 text-amber-500" />
                <span>تحدّي 5 أسئلة الآن</span>
              </button>
            </div>
          </div>

          {/* Right Study Progress Snapshot */}
          <div className="lg:col-span-5 rounded-xl glass-subtle p-4 md:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-700 dark:text-slate-200">إنجازك في فصول الملزمة</span>
                <span className="text-sky-700 dark:text-sky-300 tabular-nums">
                  {completedCount} / {CHAPTERS_DATA.length} ({completionPct}%)
                </span>
              </div>
              <div
                className="w-full h-2.5 rounded-full bg-slate-200/75 dark:bg-slate-700/75 overflow-hidden"
                role="progressbar"
                aria-valuenow={completionPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="نسبة إنجاز الفصول التسعة"
              >
                <div
                  className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-3 pt-3 border-t border-white/50 dark:border-white/10 text-center">
              <div>
                <dt className="text-[11px] text-slate-600 dark:text-slate-400">صفحات مُختبرة</dt>
                <dd className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {malzamaStats.completedPages.length}/{malzamaStats.totalPages}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-600 dark:text-slate-400">أفضل درجة</dt>
                <dd className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                  {progress.bestQuizPercent}%
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-600 dark:text-slate-400">محفوظات المراجعة</dt>
                <dd className="text-lg font-bold text-sky-700 dark:text-sky-400 tabular-nums mt-0.5">
                  {savedItems.length}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* 2. Goal-First Quick Actions */}
      <section aria-label="اختصارات المذاكرة السريعة" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
            ماذا تحتاج الآن؟
          </h2>
          <span className="text-xs text-slate-600 dark:text-slate-400">اختر هدفك بنقرة واحدة</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onOpenPractice('quiz', 'all')}
            className="min-h-[104px] text-right rounded-2xl glass-panel hover:border-sky-400/70 dark:hover:border-sky-500/60 hover:-translate-y-0.5 active:scale-[0.98] p-4 flex flex-col justify-between gap-2 transition-all duration-150"
          >
            <Zap className="w-5 h-5 text-amber-500" />
            <div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                تحدّي 5 أسئلة
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                اختبر نفسك في 60 ثانية مع شرح كل إجابة
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenPractice('flashcards', 'all')}
            className="min-h-[104px] text-right rounded-2xl glass-panel hover:border-sky-400/70 dark:hover:border-sky-500/60 hover:-translate-y-0.5 active:scale-[0.98] p-4 flex flex-col justify-between gap-2 transition-all duration-150"
          >
            <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                بطاقات الحفظ
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                اقلب البطاقة واحفظ التعاريف والتعاليل بسرعة
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenLab('atomic')}
            className="min-h-[104px] text-right rounded-2xl glass-panel hover:border-sky-400/70 dark:hover:border-sky-500/60 hover:-translate-y-0.5 active:scale-[0.98] p-4 flex flex-col justify-between gap-2 transition-all duration-150"
          >
            <FlaskConical className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                المختبر والحاسبة
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                الترتيب الإلكتروني ولويس + مسائل التركيز
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenPractice('ministerial', 'all')}
            className="min-h-[104px] text-right rounded-2xl glass-panel hover:border-sky-400/70 dark:hover:border-sky-500/60 hover:-translate-y-0.5 active:scale-[0.98] p-4 flex flex-col justify-between gap-2 transition-all duration-150"
          >
            <Award className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                الوزاريات (2018–2026)
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                تدرّب على أسئلة السنوات السابقة بإخفاء الجواب
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* 3. Full 9-Chapter Syllabus Map */}
      <section aria-label="خريطة فصول الكيمياء التسعة" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
            فصول الملزمة التسعة
          </h2>
          <span className="text-xs text-slate-600 dark:text-slate-400">
            اضغط على الفصل لفتح صفحاته الأصلية فوراً
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CHAPTERS_DATA.map((ch) => {
            const isDone = progress.completedChapters.includes(ch.id);
            const range = MALZAMA_CHAPTER_RANGES.find((r) => r.chapterId === ch.id);
            return (
              <div
                key={ch.id}
                className={`rounded-2xl p-4 flex items-center justify-between gap-3 transition-all duration-150 ${
                  isDone
                    ? 'bg-emerald-50/65 dark:bg-emerald-950/30 backdrop-blur-xl border border-emerald-300/70 dark:border-emerald-700/50 shadow-[0_8px_24px_rgba(16,185,129,0.08)]'
                    : 'glass-panel hover:border-sky-300/80 dark:hover:border-sky-500/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenChapter(ch.id)}
                  className="flex-1 text-right min-h-[44px] flex flex-col justify-center gap-0.5 focus-visible:outline-2 focus-visible:outline-sky-600 rounded-lg active:scale-[0.99] transition-transform"
                >
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 tabular-nums">
                    <span className="font-bold text-sky-700 dark:text-sky-400">الفصل {ch.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {range ? `الملزمة ص ${range.startPage}–${range.endPage}` : ch.textbookPages}
                    </span>
                  </div>
                  <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                    {ch.shortTitle}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleChapterComplete(ch.id)}
                  aria-label={isDone ? `إلغاء إتمام الفصل ${ch.id}` : `تحديد الفصل ${ch.id} كمكتمل`}
                  aria-pressed={isDone}
                  className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.96] ${
                    isDone
                      ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                      : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/75'
                  }`}
                >
                  {isDone ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>تم</span>
                    </>
                  ) : (
                    <>
                      <Circle className="w-4 h-4" />
                      <span>أنجزته</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Saved Review Bag */}
      <section className="rounded-2xl glass-panel p-4 md:p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              حقيبة المراجعة المحفوظة ({savedItems.length})
            </h2>
          </div>
          {savedItems.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenPractice('bank', 'all')}
              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              إضافة المزيد من البنك
            </button>
          )}
        </div>

        {savedItems.length === 0 ? (
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            لم تحفظ أي سؤال بعد. أثناء تصفح بطاقات الحفظ أو بنك الأسئلة أو الوزاريات، اضغط زر «حفظ للمراجعة» لتجمع الأسئلة الصعبة هنا لليلة الامتحان.
          </p>
        ) : (
          <div className="divide-y divide-white/50 dark:divide-white/10">
            {savedItems.map((item) => {
              const isOpen = expandedSavedId === item.id;
              return (
                <div key={item.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedSavedId(isOpen ? null : item.id)}
                      aria-expanded={isOpen}
                      className="flex-1 text-right space-y-1 min-h-[44px]"
                    >
                      <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                        <span className="font-semibold text-sky-700 dark:text-sky-400">{item.kindLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>الفصل {item.chapter}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleBookmark(item.id)}
                      aria-label={`إزالة "${item.title}" من حقيبة المراجعة`}
                      className="min-h-[40px] min-w-[40px] rounded-xl glass-subtle text-slate-500 hover:text-red-600 hover:border-red-300 flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {isOpen && (
                    <p className="text-xs md:text-sm text-slate-800 dark:text-slate-200 leading-relaxed glass-subtle p-3 rounded-xl">
                      {item.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
