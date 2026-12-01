import { normalizeArabicSearch } from '../../utils/chemistryLogic.ts';
import {
  MALZAMA_PAGES,
  type MalzamaPageData,
  type MalzamaPageQuestion,
} from './pages.ts';

export type { MalzamaPageData, MalzamaPageQuestion };
export { MALZAMA_PAGES };

export const MALZAMA_COVER_PAGE = 1;
export const MALZAMA_FIRST_PAGE = 2;
export const MALZAMA_LAST_PAGE = 146;

export interface MalzamaChapterRange {
  chapterId: number;
  startPage: number;
  endPage: number;
}

export const MALZAMA_CHAPTER_RANGES: MalzamaChapterRange[] = [
  { chapterId: 1, startPage: 2, endPage: 30 },
  { chapterId: 2, startPage: 31, endPage: 43 },
  { chapterId: 3, startPage: 44, endPage: 55 },
  { chapterId: 4, startPage: 56, endPage: 73 },
  { chapterId: 5, startPage: 74, endPage: 85 },
  { chapterId: 6, startPage: 86, endPage: 102 },
  { chapterId: 7, startPage: 103, endPage: 118 },
  { chapterId: 8, startPage: 119, endPage: 134 },
  { chapterId: 9, startPage: 135, endPage: 146 },
];

const PAGE_BY_NUMBER = new Map<number, MalzamaPageData>(
  MALZAMA_PAGES.map((p) => [p.pageNumber, p])
);

export function clampMalzamaViewerPage(pageNumber: number): number {
  if (!Number.isFinite(pageNumber)) return MALZAMA_COVER_PAGE;
  const n = Math.trunc(pageNumber);
  if (n < MALZAMA_COVER_PAGE) return MALZAMA_COVER_PAGE;
  if (n > MALZAMA_LAST_PAGE) return MALZAMA_LAST_PAGE;
  return n;
}

export function getMalzamaPage(pageNumber: number): MalzamaPageData | undefined {
  return PAGE_BY_NUMBER.get(Math.trunc(pageNumber));
}

export function getMalzamaPageImage(pageNumber: number): string {
  const safe = clampMalzamaViewerPage(pageNumber);
  if (safe === MALZAMA_COVER_PAGE) {
    return '/assets/aistudio/image_dd4c1d1d.png';
  }
  return `/malzama-pages/page-${safe}.jpg`;
}

export function getMalzamaChapterPages(chapterId: number): MalzamaPageData[] {
  return MALZAMA_PAGES.filter((p) => p.chapterId === chapterId);
}

export function getMalzamaChapterStartPage(chapterId: number): number {
  return (
    MALZAMA_CHAPTER_RANGES.find((r) => r.chapterId === chapterId)?.startPage ??
    MALZAMA_FIRST_PAGE
  );
}

export function getChapterIdForMalzamaPage(pageNumber: number): number {
  const safe = clampMalzamaViewerPage(pageNumber);
  if (safe === MALZAMA_COVER_PAGE) return 1;
  return (
    MALZAMA_CHAPTER_RANGES.find((r) => safe >= r.startPage && safe <= r.endPage)
      ?.chapterId ?? 1
  );
}

export function searchMalzamaPages(query: string): MalzamaPageData[] {
  const trimmed = query.trim();
  if (!trimmed) return MALZAMA_PAGES;

  if (/^\d{1,3}$/.test(trimmed)) {
    const pageNum = Number(trimmed);
    const exact = getMalzamaPage(pageNum);
    return exact ? [exact] : [];
  }

  const norm = normalizeArabicSearch(trimmed);
  return MALZAMA_PAGES.filter((page) => {
    const haystack = normalizeArabicSearch(
      `${page.topicTitle} ${page.lines.join(' ')}`
    );
    return haystack.includes(norm);
  });
}

export interface MalzamaPageQuizSummary {
  answeredCount: number;
  correctCount: number;
  totalCount: number;
  isComplete: boolean;
  isAllCorrect: boolean;
}

export function evaluateMalzamaPageQuiz(
  page: MalzamaPageData,
  answers: Record<string, string>
): MalzamaPageQuizSummary {
  const totalCount = page.questions.length;
  let answeredCount = 0;
  let correctCount = 0;

  for (const q of page.questions) {
    const chosen = answers[q.id];
    if (typeof chosen === 'string' && chosen.length > 0) {
      answeredCount++;
      if (chosen === q.correctAnswer) {
        correctCount++;
      }
    }
  }

  return {
    answeredCount,
    correctCount,
    totalCount,
    isComplete: totalCount > 0 && answeredCount === totalCount,
    isAllCorrect: totalCount > 0 && correctCount === totalCount,
  };
}

export function getMalzamaCompletionStats(malzamaAnswers: Record<string, string>): {
  completedPages: number[];
  passedPages: number[];
  totalPages: number;
} {
  const completedPages: number[] = [];
  const passedPages: number[] = [];

  for (const page of MALZAMA_PAGES) {
    const summary = evaluateMalzamaPageQuiz(page, malzamaAnswers);
    if (summary.isComplete) {
      completedPages.push(page.pageNumber);
      if (summary.isAllCorrect) {
        passedPages.push(page.pageNumber);
      }
    }
  }

  return {
    completedPages,
    passedPages,
    totalPages: MALZAMA_PAGES.length,
  };
}

const ROMAN_GROUP_MAP: Record<string, string> = {
  VIIIA: 'الثامنة',
  VIIA: 'السابعة',
  VIA: 'السادسة',
  VA: 'الخامسة',
  IVA: 'الرابعة',
  IIIA: 'الثالثة',
  IIA: 'الثانية',
  IA: 'الأولى',
  VIIIB: 'الثامنة B',
  VIIB: 'السابعة B',
  VIB: 'السادسة B',
  VB: 'الخامسة B',
  IVB: 'الرابعة B',
  IIIB: 'الثالثة B',
  IIB: 'الثانية B',
  IB: 'الأولى B',
};

export function replaceRomanGroupsWithArabic(text: string): string {
  return text.replace(
    /\b(VIII[AB]|VII[AB]|VI[AB]|IV[AB]|III[AB]|II[AB]|V[AB]|I[AB])\b/g,
    (match) => ROMAN_GROUP_MAP[match] ?? match
  );
}

export interface MalzamaVerbatimQA {
  id: string;
  tags: string[];
  question: string;
  answer: string;
}

const AR_END = '(?=$|[\\s/:،.؟?()\\-])';
const INLINE_ANSWER_RE = /\s+ج\s*\/+\s*/;
const QUESTION_START_RE = new RegExp(
  `^(?:(?:\\*\\/|\\/\\*|\\d+\\s*[.)\\-])\\s*)?(?:علل${AR_END}|عرف${AR_END}|تعريف${AR_END}|تكلم${AR_END}|س\\s*\\d*\\s*\\/+|سؤال${AR_END}|ما\\s*هو${AR_END}|ماهو${AR_END}|ما\\s*هي${AR_END}|ماهي${AR_END}|ما\\s+المقصود${AR_END}|ما\\s+الفرق${AR_END}|ما\\s+أهم${AR_END}|ما\\s+اهم${AR_END}|ما\\s+خواص${AR_END}|ما\\s+هي\\s+استعمالات${AR_END}|أشرح${AR_END}|اشرح${AR_END}|اذكر${AR_END}|قارن${AR_END}|عدد${AR_END}|وضح${AR_END}|بيّن${AR_END}|بين${AR_END}|كيف${AR_END}|أين${AR_END}|اين${AR_END}|هل${AR_END}|كم${AR_END}|حضر${AR_END}|تمرين${AR_END}|مثال${AR_END}|عند\\s+ترك\\s+حبيبات|وزاري\\s*(?:مكرر|مهم))`
);
const STANDALONE_WIZARI_RE = /^\(?\s*(?:وزاري|20\d{2}\s*د\s*\d+)/;
const ANSWER_MARKER_RE = /^(?:ج(?:\s*\/+)+|الجواب\s*:?|أهم\s+فروضها\s*:?|اهم\s+فروضها\s*:?)\s*/;
const SECTION_BREAK_RE = /^(?:اوال|ثانيا|ثالثا|رابعا|مركبات|صور|3\s*\/\s*خواص|4\s*\/\s*مركبات)\s*:?/;

function detectTags(question: string, rawLine: string): string[] {
  const combined = `${question} ${rawLine}`;
  const tags: string[] = [];
  if (/علل/.test(combined)) tags.push('علل');
  if (/عرف|تعريف|ما\s+المقصود/.test(combined)) tags.push('عرف');
  if (/قارن|الفرق/.test(combined)) tags.push('مقارنة');
  if (/وزاري|20\d{2}/.test(combined)) tags.push('وزاري');
  if (/تمرين|مثال/.test(combined)) tags.push('كتاب');
  if (tags.length === 0) tags.push('سؤال');
  return tags;
}

function isDefinitionStyleLine(line: string): { term: string; def: string } | null {
  const cleaned = line.replace(/^(?:\/\*|\*\/|\d+\s*[.)\-])\s*/, '').trim();
  const m = cleaned.match(/^([^:]{3,80}?)\s*(?::\s*-?|:)\s+(.{14,})$/);
  if (!m) return null;
  const term = m[1].trim();
  const body = m[2].trim();
  if (
    /^(?:ج|س|ملاحظة|ملاحظات|المعادلة|امثلة|أمثلة|انواع|أنواع|الخطوات|مميزاتها|استعمالاتها|مكوناتها|اسباب الفشل|فروضها|اهم فروضها|أهم فروضها)$/i.test(
      term
    )
  ) {
    return null;
  }
  if (
    /وزاري|مكرر|مهم|يعرف|هو\s|هي\s|ينص|خليط|اكثر|الأكثر|ظاهرة|ظاهره|مادة|سائل|حامض/.test(
      cleaned
    )
  ) {
    return { term, def: body };
  }
  return null;
}

function isExplicitQuestionLine(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (!line || STANDALONE_WIZARI_RE.test(line)) return false;
  if (ANSWER_MARKER_RE.test(line)) return false;
  if (QUESTION_START_RE.test(line)) return true;
  if (line.includes('؟') || line.includes('?')) return true;
  if (idx + 1 < lines.length && STANDALONE_WIZARI_RE.test(lines[idx + 1])) return true;
  return false;
}

function isContinuationOfQuestion(
  lines: string[],
  idx: number,
  qLinesSoFar: string[] = []
): boolean {
  const line = lines[idx];
  if (!line) return false;
  if (ANSWER_MARKER_RE.test(line)) return false;
  if (STANDALONE_WIZARI_RE.test(line)) return true;
  if (/وزاري/.test(line) && line.length < 95 && !/(?:هو|هي|بسبب|لأن|الن|تتميء)\s/.test(line)) {
    return true;
  }
  if (
    qLinesSoFar.length > 0 &&
    /:\s*$/.test(qLinesSoFar[0]) &&
    /^\d+\s*[.)\-]/.test(line) &&
    line.length < 85 &&
    !/^(?:\d+\s*[.)\-]\s*)?(?:اذا|إذا|هو|هي|بسبب|لأن|الن)\s/.test(line)
  ) {
    return true;
  }
  if (line.includes('؟') || line.includes('?')) return true;
  if (/^\d+\s*[-.]\s*[^.]{3,35}\./.test(line) && line.length < 80) return true;
  // Short wrapped tail right before explicit ج/ answer marker
  if (
    idx + 1 < lines.length &&
    ANSWER_MARKER_RE.test(lines[idx + 1]) &&
    line.length < 55
  ) {
    return true;
  }
  return false;
}

export function extractMalzamaPageQAs(pageNumber: number): MalzamaVerbatimQA[] {
  const page = getMalzamaPage(pageNumber);
  if (!page) return [];

  const lines = page.lines.map((l) => replaceRomanGroupsWithArabic(l.trim())).filter(Boolean);
  const results: MalzamaVerbatimQA[] = [];
  let seq = 0;

  const pushQA = (rawQuestion: string, rawAnswer: string, rawTagSource = '') => {
    const q = replaceRomanGroupsWithArabic(rawQuestion)
      .replace(/^(?:\/\*|\*\/)\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const a = replaceRomanGroupsWithArabic(rawAnswer)
      .replace(ANSWER_MARKER_RE, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!q || !a || a.length < 6) return;
    if (/^\(?\s*20\d{2}/.test(q) || /^وزاري\s*$/.test(q)) return;

    seq++;
    results.push({
      id: `qa-${pageNumber}-${seq}`,
      tags: detectTags(q, rawTagSource),
      question: q,
      answer: a,
    });
  };

  let pendingWizariPrefix = '';
  if (lines.length > 0 && STANDALONE_WIZARI_RE.test(lines[0])) {
    const prev = getMalzamaPage(pageNumber - 1);
    if (prev && prev.lines.length > 0) {
      const tail = prev.lines
        .slice(-3)
        .filter((l) => !/^ملاحظات\s+مهمه/.test(l))
        .map((l) => replaceRomanGroupsWithArabic(l));
      if (tail.length > 0) {
        pendingWizariPrefix = tail[tail.length - 1];
      }
    }
  }

  let i = 0;
  let recentContextHeading = '';

  while (i < lines.length) {
    const line = lines[i];

    // Track short section headings like "غاز الأمونيا NH₃ : -" for immediate Q&A context
    if (/^غاز\s+الأمونيا\s+NH₃/.test(line)) {
      recentContextHeading = 'غاز الأمونيا NH₃';
    }

    // Case 1: Leading standalone (وزاري ...) with context from previous page
    if (i === 0 && STANDALONE_WIZARI_RE.test(line) && pendingWizariPrefix) {
      const qParts = [pendingWizariPrefix, line];
      let j = i + 1;
      while (j < lines.length && (/^(?:أهم|اهم)\s+فروضها/.test(lines[j]) || STANDALONE_WIZARI_RE.test(lines[j]))) {
        qParts.push(lines[j]);
        j++;
      }
      const ansParts: string[] = [];
      while (j < lines.length && !isExplicitQuestionLine(lines, j) && ansParts.length < 5) {
        ansParts.push(lines[j]);
        j++;
      }
      if (ansParts.length > 0) {
        pushQA(qParts.join(' '), ansParts.join('\n'), line);
        i = j;
        continue;
      }
    }

    // Case 2: Inline Q + "ج/" A on the same line
    if (INLINE_ANSWER_RE.test(line)) {
      const splitIdx = line.search(INLINE_ANSWER_RE);
      const qPart = line.slice(0, splitIdx).trim();
      const aFirst = line.slice(splitIdx).replace(INLINE_ANSWER_RE, '').trim();
      const ansParts = aFirst ? [aFirst] : [];
      let j = i + 1;
      while (
        j < lines.length &&
        !isExplicitQuestionLine(lines, j) &&
        !INLINE_ANSWER_RE.test(lines[j]) &&
        !isDefinitionStyleLine(lines[j]) &&
        !SECTION_BREAK_RE.test(lines[j]) &&
        ansParts.length < 5
      ) {
        ansParts.push(lines[j]);
        j++;
      }
      pushQA(qPart, ansParts.join(' '), line);
      i = j;
      continue;
    }

    // Case 3: Definition-style line with وزاري or colon definition
    const defMatch = !QUESTION_START_RE.test(line) && !line.includes('؟')
      ? isDefinitionStyleLine(line)
      : null;
    if (defMatch) {
      let termPart = defMatch.term;
      const bodyParts = [defMatch.def];
      let j = i + 1;
      while (
        j < lines.length &&
        !isExplicitQuestionLine(lines, j) &&
        !INLINE_ANSWER_RE.test(lines[j]) &&
        !isDefinitionStyleLine(lines[j]) &&
        !SECTION_BREAK_RE.test(lines[j]) &&
        bodyParts.length < 3
      ) {
        if (/^(?:كيفية|ماهي|ما\s|1\s*[.)]|2\s*[.)]|صور|انواع)/.test(lines[j])) break;
        bodyParts.push(lines[j]);
        j++;
      }
      const combinedBody = bodyParts.join(' ');
      const wizTags = combinedBody.match(/\([^)]*(?:وزاري|20\d{2})[^)]*\)|وزاري\s*(?:مكرر|مهم)?/g);
      if (wizTags && !/وزاري/.test(termPart)) {
        termPart = `${termPart} (${wizTags.join(' ')})`;
      }
      pushQA(termPart, combinedBody, `${line} ${combinedBody}`);
      i = j;
      continue;
    }

    // Case 4: Explicit question line
    if (isExplicitQuestionLine(lines, i)) {
      const qLines = [line];
      let j = i + 1;
      while (j < lines.length && isContinuationOfQuestion(lines, j, qLines) && qLines.length < 6) {
        qLines.push(lines[j]);
        j++;
      }

      // Prepend immediate topic heading when a question asks about Ammonia right under "غاز الأمونيا NH₃"
      if (
        recentContextHeading &&
        qLines[0].includes('الأمونيا') &&
        !qLines[0].includes('NH₃')
      ) {
        qLines[0] = `${recentContextHeading} — ${qLines[0]}`;
      }

      const ansLines: string[] = [];
      while (j < lines.length && ansLines.length < 10) {
        const candidate = lines[j];
        if (INLINE_ANSWER_RE.test(candidate)) break;
        if (isExplicitQuestionLine(lines, j) && ansLines.length > 0) break;
        if (STANDALONE_WIZARI_RE.test(candidate) && ansLines.length > 0) break;
        if (SECTION_BREAK_RE.test(candidate) && ansLines.length > 0) break;
        if (isDefinitionStyleLine(candidate) && ansLines.length > 0) break;

        ansLines.push(candidate);
        j++;

        if (
          ANSWER_MARKER_RE.test(candidate) &&
          j < lines.length &&
          isExplicitQuestionLine(lines, j)
        ) {
          break;
        }
      }

      if (ansLines.length > 0) {
        pushQA(qLines.join(' '), ansLines.join('\n'), qLines.join(' '));
        i = j;
        continue;
      }
    }

    i++;
  }

  return results;
}
