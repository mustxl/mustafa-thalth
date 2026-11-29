import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Zap, RotateCw, Layers, Award } from 'lucide-react';
import { QuickQuizRunner } from './QuickQuizRunner';
import { FlashcardsDeck } from './FlashcardsDeck';
import { QuestionBankView } from './QuestionBankView';
import { MinisterialView } from './MinisterialView';

export type PracticeMode = 'quiz' | 'flashcards' | 'bank' | 'ministerial';

interface PracticeViewProps {
  initialMode?: PracticeMode;
  initialChapterFilter?: number | 'all';
  bookmarkedIds: string[];
  onToggleBookmark: (id: string) => void;
  persistedMcqAnswers: Record<string, string>;
  onSelectMcqAnswer: (questionId: string, option: string) => void;
  onQuizCompleted: (correct: number, total: number) => void;
  onExplainTopic: (prompt: string) => void;
}

const MODE_TABS: Array<{ id: PracticeMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'quiz', label: 'تحدّي 5 أسئلة', icon: Zap },
  { id: 'flashcards', label: 'بطاقات الحفظ', icon: RotateCw },
  { id: 'bank', label: 'بنك الأسئلة', icon: Layers },
  { id: 'ministerial', label: 'الوزاريات', icon: Award },
];

export const PracticeView: React.FC<PracticeViewProps> = ({
  initialMode = 'quiz',
  initialChapterFilter = 'all',
  bookmarkedIds,
  onToggleBookmark,
  persistedMcqAnswers,
  onSelectMcqAnswer,
  onQuizCompleted,
  onExplainTopic,
}) => {
  const [mode, setMode] = useState<PracticeMode>(initialMode);

  return (
    <div className="space-y-5">
      {/* Glass Mode Switcher */}
      <nav
        aria-label="أنماط التدريب والاختبار"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 glass-panel rounded-2xl"
      >
        {MODE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              aria-pressed={active}
              className={`relative min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 active:scale-[0.98] ${
                active
                  ? 'text-sky-700 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="practice-mode-active"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-white/85 dark:bg-slate-800/85 border border-white/80 dark:border-white/15 shadow-sm -z-10"
                />
              )}
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
        >
          {mode === 'quiz' && (
            <QuickQuizRunner
              key={`quiz-${initialChapterFilter}`}
              initialChapter={initialChapterFilter}
              onQuizCompleted={onQuizCompleted}
              onExplainTopic={onExplainTopic}
            />
          )}

          {mode === 'flashcards' && (
            <FlashcardsDeck
              key={`cards-${initialChapterFilter}`}
              initialChapter={initialChapterFilter}
              bookmarkedIds={bookmarkedIds}
              onToggleBookmark={onToggleBookmark}
            />
          )}

          {mode === 'bank' && (
            <QuestionBankView
              key={`bank-${initialChapterFilter}`}
              initialChapterFilter={initialChapterFilter}
              bookmarkedIds={bookmarkedIds}
              onToggleBookmark={onToggleBookmark}
              persistedMcqAnswers={persistedMcqAnswers}
              onSelectMcqAnswer={onSelectMcqAnswer}
            />
          )}

          {mode === 'ministerial' && (
            <MinisterialView
              key={`min-${initialChapterFilter}`}
              initialChapterFilter={initialChapterFilter}
              bookmarkedIds={bookmarkedIds}
              onToggleBookmark={onToggleBookmark}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
