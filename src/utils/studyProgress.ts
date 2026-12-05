import { CHAPTERS_DATA } from '../data/chapters.ts';
import {
  DEFINITIONS_BANK,
  REASONS_BANK,
  BLANKS_AND_MCQS_BANK,
  PROBLEMS_AND_EQUATIONS_BANK,
  TEXTBOOK_SOLUTIONS_BANK,
  type BlankMcqItem,
} from '../data/questionBank.ts';
import { MINISTERIAL_EXAMS } from '../data/ministerialExams.ts';
import { normalizeArabicSearch } from './chemistryLogic.ts';

export type ColorThemeId = 'sky' | 'pink' | 'emerald';

export interface StudyProgressState {
  theme: 'light' | 'dark';
  colorTheme: ColorThemeId;
  lastChapterId: number;
  lastMalzamaPage: number;
  completedChapters: number[];
  bookmarkedIds: string[];
  mcqAnswers: Record<string, string>;
  malzamaAnswers: Record<string, string>;
  quizzesCompleted: number;
  bestQuizPercent: number;
}

export const STORAGE_KEY = 'chem3_iq_study_progress_v1';

export function createDefaultProgress(): StudyProgressState {
  return {
    theme: 'light',
    colorTheme: 'sky',
    lastChapterId: 1,
    lastMalzamaPage: 1,
    completedChapters: [],
    bookmarkedIds: [],
    mcqAnswers: {},
    malzamaAnswers: {},
    quizzesCompleted: 0,
    bestQuizPercent: 0,
  };
}

export function sanitizeProgressState(raw: unknown): StudyProgressState {
  const defaults = createDefaultProgress();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;

  const theme = obj.theme === 'dark' ? 'dark' : 'light';
  const colorTheme: ColorThemeId =
    obj.colorTheme === 'pink' || obj.colorTheme === 'emerald' ? obj.colorTheme : 'sky';
  const lastChapterId =
    typeof obj.lastChapterId === 'number' &&
    Number.isInteger(obj.lastChapterId) &&
    obj.lastChapterId >= 1 &&
    obj.lastChapterId <= 9
      ? obj.lastChapterId
      : 1;

  const lastMalzamaPage =
    typeof obj.lastMalzamaPage === 'number' &&
    Number.isInteger(obj.lastMalzamaPage) &&
    obj.lastMalzamaPage >= 1 &&
    obj.lastMalzamaPage <= 146
      ? obj.lastMalzamaPage
      : 1;

  const completedChapters = Array.isArray(obj.completedChapters)
    ? Array.from(
        new Set(
          obj.completedChapters.filter(
            (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 9
          )
        )
      ).sort((a, b) => a - b)
    : [];

  const bookmarkedIds = Array.isArray(obj.bookmarkedIds)
    ? Array.from(
        new Set(obj.bookmarkedIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
      )
    : [];

  const mcqAnswers: Record<string, string> = {};
  if (obj.mcqAnswers && typeof obj.mcqAnswers === 'object' && !Array.isArray(obj.mcqAnswers)) {
    for (const [k, v] of Object.entries(obj.mcqAnswers as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string') {
        mcqAnswers[k] = v;
      }
    }
  }

  const malzamaAnswers: Record<string, string> = {};
  if (obj.malzamaAnswers && typeof obj.malzamaAnswers === 'object' && !Array.isArray(obj.malzamaAnswers)) {
    for (const [k, v] of Object.entries(obj.malzamaAnswers as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string') {
        malzamaAnswers[k] = v;
      }
    }
  }

  const quizzesCompleted =
    typeof obj.quizzesCompleted === 'number' && Number.isFinite(obj.quizzesCompleted) && obj.quizzesCompleted >= 0
      ? Math.floor(obj.quizzesCompleted)
      : 0;

  const bestQuizPercent =
    typeof obj.bestQuizPercent === 'number' &&
    Number.isFinite(obj.bestQuizPercent) &&
    obj.bestQuizPercent >= 0 &&
    obj.bestQuizPercent <= 100
      ? Math.round(obj.bestQuizPercent)
      : 0;

  return {
    theme,
    colorTheme,
    lastChapterId,
    lastMalzamaPage,
    completedChapters,
    bookmarkedIds,
    mcqAnswers,
    malzamaAnswers,
    quizzesCompleted,
    bestQuizPercent,
  };
}

export function loadProgressFromStorage(): StudyProgressState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createDefaultProgress();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    return sanitizeProgressState(JSON.parse(raw));
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgressToStorage(state: StudyProgressState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function toggleChapterComplete(state: StudyProgressState, chapterId: number): StudyProgressState {
  if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 9) return state;
  const exists = state.completedChapters.includes(chapterId);
  const completedChapters = exists
    ? state.completedChapters.filter((id) => id !== chapterId)
    : [...state.completedChapters, chapterId].sort((a, b) => a - b);
  return { ...state, completedChapters };
}

export function toggleBookmark(state: StudyProgressState, itemId: string): StudyProgressState {
  const trimmed = itemId.trim();
  if (!trimmed) return state;
  const exists = state.bookmarkedIds.includes(trimmed);
  const bookmarkedIds = exists
    ? state.bookmarkedIds.filter((id) => id !== trimmed)
    : [...state.bookmarkedIds, trimmed];
  return { ...state, bookmarkedIds };
}

export function recordQuizCompletion(
  state: StudyProgressState,
  correctCount: number,
  totalCount: number
): StudyProgressState {
  if (totalCount <= 0 || correctCount < 0) return state;
  const percent = Math.min(100, Math.round((correctCount / totalCount) * 100));
  return {
    ...state,
    quizzesCompleted: state.quizzesCompleted + 1,
    bestQuizPercent: Math.max(state.bestQuizPercent, percent),
  };
}

export function resetMalzamaPageAnswers(
  state: StudyProgressState,
  questionIds: string[]
): StudyProgressState {
  if (questionIds.length === 0) return state;
  const nextAnswers = { ...state.malzamaAnswers };
  for (const id of questionIds) {
    delete nextAnswers[id];
  }
  return {
    ...state,
    malzamaAnswers: nextAnswers,
  };
}

export function buildQuickQuiz(
  chapterFilter: number | 'all',
  count = 5,
  seed = 0
): BlankMcqItem[] {
  const pool =
    chapterFilter === 'all'
      ? BLANKS_AND_MCQS_BANK
      : BLANKS_AND_MCQS_BANK.filter((item) => item.chapter === chapterFilter);

  if (pool.length <= count) {
    return [...pool];
  }

  // Deterministic rotation + stride so "أعد التحدي" rotates questions cleanly without Math.random flakiness
  const rotated: BlankMcqItem[] = [];
  const start = Math.abs(seed * 3) % pool.length;
  const step = pool.length > 7 ? 2 : 1;
  const used = new Set<number>();

  let idx = start;
  while (rotated.length < count && used.size < pool.length) {
    if (!used.has(idx)) {
      used.add(idx);
      rotated.push(pool[idx]);
    }
    idx = (idx + step) % pool.length;
    if (used.has(idx) && rotated.length < count) {
      for (let fallback = 0; fallback < pool.length; fallback++) {
        if (!used.has(fallback)) {
          idx = fallback;
          break;
        }
      }
    }
  }
  return rotated;
}

export interface FlashcardItem {
  id: string;
  chapter: number;
  kindLabel: string;
  front: string;
  back: string;
  tag?: string;
}

export function buildFlashcards(chapterFilter: number | 'all'): FlashcardItem[] {
  const defs: FlashcardItem[] = DEFINITIONS_BANK.filter(
    (d) => chapterFilter === 'all' || d.chapter === chapterFilter
  ).map((d) => ({
    id: d.id,
    chapter: d.chapter,
    kindLabel: 'تعريف',
    front: `عرّف: ${d.term}`,
    back: d.definition,
    tag: d.ministerialTag,
  }));

  const reasons: FlashcardItem[] = REASONS_BANK.filter(
    (r) => chapterFilter === 'all' || r.chapter === chapterFilter
  ).map((r) => ({
    id: r.id,
    chapter: r.chapter,
    kindLabel: 'تعليل',
    front: r.question,
    back: r.answer,
    tag: r.ministerialTag,
  }));

  const interleaved: FlashcardItem[] = [];
  const maxLen = Math.max(defs.length, reasons.length);
  for (let i = 0; i < maxLen; i++) {
    if (defs[i]) interleaved.push(defs[i]);
    if (reasons[i]) interleaved.push(reasons[i]);
  }
  return interleaved;
}

export interface SavedReviewItem {
  id: string;
  chapter: number;
  kindLabel: string;
  title: string;
  answer: string;
}

export function resolveBookmarkedItems(bookmarkedIds: string[]): SavedReviewItem[] {
  const wanted = new Set(bookmarkedIds);
  const results: SavedReviewItem[] = [];

  for (const d of DEFINITIONS_BANK) {
    if (wanted.has(d.id)) {
      results.push({ id: d.id, chapter: d.chapter, kindLabel: 'تعريف', title: d.term, answer: d.definition });
    }
  }
  for (const r of REASONS_BANK) {
    if (wanted.has(r.id)) {
      results.push({ id: r.id, chapter: r.chapter, kindLabel: 'تعليل', title: r.question, answer: r.answer });
    }
  }
  for (const m of MINISTERIAL_EXAMS) {
    if (wanted.has(m.id)) {
      results.push({
        id: m.id,
        chapter: m.chapter,
        kindLabel: `وزاري ${m.year} · ${m.round}`,
        title: m.question,
        answer: m.answer,
      });
    }
  }
  return results;
}

const ARABIC_STOPWORDS = new Set([
  'ما',
  'هو',
  'هي',
  'من',
  'في',
  'عن',
  'على',
  'الى',
  'لماذا',
  'كيف',
  'اشرح',
  'عرف',
  'علل',
  'لخص',
  'لي',
  'اهم',
  'فصل',
  'الفصل',
  'التعاريف',
  'التعاليل',
  'المعادلات',
  'الوزارية',
  'مع',
  'او',
  'و',
  'بشكل',
  'مبسط',
  'سريع',
  'السريع',
  'الماده',
  'الكيمياء',
]);

export function answerFromLocalCurriculum(query: string): string {
  const cleanQuery = query.replace(/[؟?!.,،:;()«»"']/g, ' ');
  const norm = normalizeArabicSearch(cleanQuery);
  if (!norm) {
    return 'اكتب سؤالك أو اسم الموضوع (مثل: التميؤ، قاعدة هوند، فراش، النسبة الكتلية، الإثيلين) وسأبحث لك مباشرة في المنهج والملزمة.';
  }

  // Check if user asks about a specific chapter by name/number
  const chapterMatch = CHAPTERS_DATA.find((ch) => {
    return (
      norm.includes(normalizeArabicSearch(ch.shortTitle)) ||
      (norm.includes(`الفصل ${ch.id}`) && !norm.includes('مساله'))
    );
  });

  const tokens = norm
    .split(' ')
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));

  const scoreText = (haystack: string): number => {
    const h = normalizeArabicSearch(haystack.replace(/[؟?!.,،:;()«»"']/g, ' '));
    const meaningfulQuery = tokens.join(' ');
    if (meaningfulQuery && h.includes(meaningfulQuery)) return 10;
    let score = 0;
    for (const tok of tokens) {
      if (h.includes(tok)) score += 2;
    }
    return score;
  };

  const parts: string[] = [];

  const matchedDefs = DEFINITIONS_BANK.map((d) => ({
    item: d,
    score: scoreText(`${d.term} ${d.definition}`),
  }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const matchedReasons = REASONS_BANK.map((r) => ({
    item: r,
    score: scoreText(`${r.question} ${r.answer}`),
  }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const matchedProblems = PROBLEMS_AND_EQUATIONS_BANK.map((p) => ({
    item: p,
    score: scoreText(`${p.title} ${p.statement} ${p.finalResult}`),
  }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const matchedMinisterial = MINISTERIAL_EXAMS.map((m) => ({
    item: m,
    score: scoreText(`${m.question} ${m.answer}`),
  }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const matchedTextbook = TEXTBOOK_SOLUTIONS_BANK.map((t) => ({
    item: t,
    score: scoreText(`${t.questionNumber} ${t.questionText} ${t.solution}`),
  }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 1);

  if (matchedDefs.length > 0) {
    parts.push(
      'التعاريف (نص الكتاب والملزمة):\n' +
        matchedDefs.map((x) => `• ${x.item.term} (فصل ${x.item.chapter}): ${x.item.definition}`).join('\n')
    );
  }

  if (matchedReasons.length > 0) {
    parts.push(
      'التعاليل (نص الكتاب والملزمة):\n' +
        matchedReasons.map((x) => `• ${x.item.question}\n  الجواب نصاً: ${x.item.answer}`).join('\n')
    );
  }

  if (matchedProblems.length > 0) {
    parts.push(
      'المعادلات والمسائل (نص الكتاب والملزمة):\n' +
        matchedProblems
          .map(
            (x) =>
              `• ${x.item.title}: ${x.item.statement}\n  الخطوات: ${x.item.solutionSteps.join(' | ')}\n  النتيجة: ${x.item.finalResult}`
          )
          .join('\n')
    );
  }

  if (matchedTextbook.length > 0 && parts.length < 3) {
    parts.push(
      'حلول أسئلة الكتاب (نصاً):\n' +
        matchedTextbook
          .map((x) => `• (فصل ${x.item.chapter} · ${x.item.questionNumber}) ${x.item.questionText}\n  الحل المنهجي: ${x.item.solution}`)
          .join('\n')
    );
  }

  if (matchedMinisterial.length > 0 && parts.length < 3) {
    parts.push(
      'أسئلة وزارية مشابهة (الجواب النموذجي نصاً):\n' +
        matchedMinisterial
          .map((x) => `• (${x.item.year} ${x.item.round}) ${x.item.question}\n  الجواب: ${x.item.answer}`)
          .join('\n')
    );
  }

  if (parts.length === 0 && chapterMatch) {
    const topEqs = chapterMatch.equations
      .slice(0, 3)
      .map((e) => `• ${e.title}: ${e.equation}`)
      .join('\n');
    const topPts = chapterMatch.sections
      .slice(0, 2)
      .map((s) => `• ${s.title}: ${s.keyPoints[0] ?? s.summary}`)
      .join('\n');
    return `ملخص ${chapterMatch.title} (وفق نص الكتاب والملزمة):\n${chapterMatch.overview}\n\nأهم النقاط:\n${topPts}${
      topEqs ? `\n\nأهم المعادلات:\n${topEqs}` : ''
    }`;
  }

  if (parts.length === 0) {
    return 'لم أجد تطابقاً مباشراً بهذه الصياغة في البحث المحلي. جرّب كتابة كلمة مفتاحية واضحة مثل: (أوفباو، هوند، التميؤ، الثرميت، البوكسايت، فراش، الإثيلين، الأستيلين، النسبة الكتلية) أو انتقل لتبويب «المختبر» لحساب المسائل فوراً.';
  }

  return `${parts.join('\n\n')}\n\n(جواب معتمد نصاً من الكتاب والملزمة المحلية)`;
}
