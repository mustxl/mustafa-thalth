export type ColorThemeId = 'sky' | 'pink' | 'emerald' | 'liquid';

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
    obj.colorTheme === 'pink' || obj.colorTheme === 'emerald' || obj.colorTheme === 'liquid'
      ? obj.colorTheme
      : 'sky';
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
        new Set(
          obj.bookmarkedIds.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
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
    typeof obj.quizzesCompleted === 'number' &&
    Number.isFinite(obj.quizzesCompleted) &&
    obj.quizzesCompleted >= 0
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
