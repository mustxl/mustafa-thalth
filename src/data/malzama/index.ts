import {
  MALZAMA_CHAPTER_RANGES,
  type MalzamaPage,
  type MalzamaPageQuestion,
} from './types';
import { MALZAMA_CH1_PAGES, type RawMalzamaPage } from './pagesCh1';
import { MALZAMA_CH2_PAGES } from './pagesCh2';
import { MALZAMA_CH3_PAGES } from './pagesCh3';
import { MALZAMA_CH4_PAGES } from './pagesCh4';
import { MALZAMA_CH5_PAGES } from './pagesCh5';
import { MALZAMA_CH6_PAGES } from './pagesCh6';
import { MALZAMA_CH7_PAGES } from './pagesCh7';
import { MALZAMA_CH8_PAGES } from './pagesCh8';
import { MALZAMA_CH9_PAGES } from './pagesCh9';
import { QUESTIONS_PART_1 } from './questionsPart1';
import { QUESTIONS_PART_2 } from './questionsPart2';
import { QUESTIONS_PART_3 } from './questionsPart3';
import { QUESTIONS_PART_4 } from './questionsPart4';
import { normalizeArabicSearch } from '../../utils/chemistryLogic';

export * from './types';

const ALL_RAW_PAGES: RawMalzamaPage[] = [
  ...MALZAMA_CH1_PAGES,
  ...MALZAMA_CH2_PAGES,
  ...MALZAMA_CH3_PAGES,
  ...MALZAMA_CH4_PAGES,
  ...MALZAMA_CH5_PAGES,
  ...MALZAMA_CH6_PAGES,
  ...MALZAMA_CH7_PAGES,
  ...MALZAMA_CH8_PAGES,
  ...MALZAMA_CH9_PAGES,
];

const ALL_QUESTIONS_BY_PAGE: Record<number, MalzamaPageQuestion[]> = {
  ...QUESTIONS_PART_1,
  ...QUESTIONS_PART_2,
  ...QUESTIONS_PART_3,
  ...QUESTIONS_PART_4,
};

export const MALZAMA_COVER_PAGE = 1;
export const MALZAMA_FIRST_PAGE = 2;
export const MALZAMA_LAST_PAGE = 146;

export const MALZAMA_PAGES: MalzamaPage[] = ALL_RAW_PAGES.map((raw) => ({
  ...raw,
  questions: ALL_QUESTIONS_BY_PAGE[raw.pageNumber] ?? [],
}));

const PAGE_MAP = new Map<number, MalzamaPage>(
  MALZAMA_PAGES.map((p) => [p.pageNumber, p])
);

export function clampMalzamaPage(pageNumber: number): number {
  if (!Number.isInteger(pageNumber)) return MALZAMA_FIRST_PAGE;
  if (pageNumber < MALZAMA_FIRST_PAGE) return MALZAMA_FIRST_PAGE;
  if (pageNumber > MALZAMA_LAST_PAGE) return MALZAMA_LAST_PAGE;
  return pageNumber;
}

export function clampMalzamaViewerPage(pageNumber: number): number {
  if (!Number.isInteger(pageNumber)) return MALZAMA_COVER_PAGE;
  if (pageNumber < MALZAMA_COVER_PAGE) return MALZAMA_COVER_PAGE;
  if (pageNumber > MALZAMA_LAST_PAGE) return MALZAMA_LAST_PAGE;
  return pageNumber;
}

export function getMalzamaPageImage(pageNumber: number): string {
  if (pageNumber === MALZAMA_COVER_PAGE) {
    return '/assets/aistudio/image_dd4c1d1d.png';
  }
  const safe = clampMalzamaPage(pageNumber);
  return `/malzama-pages/page-${safe}.jpg`;
}

export function getMalzamaPage(pageNumber: number): MalzamaPage | undefined {
  return PAGE_MAP.get(pageNumber);
}

export function getMalzamaChapterPages(chapterId: number): MalzamaPage[] {
  return MALZAMA_PAGES.filter((p) => p.chapterId === chapterId);
}

export function getMalzamaChapterStartPage(chapterId: number): number {
  const found = MALZAMA_CHAPTER_RANGES.find((r) => r.chapterId === chapterId);
  return found ? found.startPage : MALZAMA_FIRST_PAGE;
}

export function getChapterIdForMalzamaPage(pageNumber: number): number {
  const found = MALZAMA_CHAPTER_RANGES.find(
    (r) => pageNumber >= r.startPage && pageNumber <= r.endPage
  );
  return found ? found.chapterId : 1;
}

export function searchMalzamaPages(
  query: string,
  chapterFilter: number | 'all' = 'all'
): MalzamaPage[] {
  const trimmed = query.trim();
  const base =
    chapterFilter === 'all'
      ? MALZAMA_PAGES
      : MALZAMA_PAGES.filter((p) => p.chapterId === chapterFilter);

  if (!trimmed) return base;

  const asPageNum = Number(trimmed);
  if (Number.isInteger(asPageNum) && asPageNum >= MALZAMA_FIRST_PAGE && asPageNum <= MALZAMA_LAST_PAGE) {
    const exact = getMalzamaPage(asPageNum);
    if (exact && (chapterFilter === 'all' || exact.chapterId === chapterFilter)) {
      return [exact];
    }
  }

  const normQuery = normalizeArabicSearch(trimmed);
  return base.filter((page) => {
    const haystack = normalizeArabicSearch(
      `${page.topicTitle} ${page.lines.join(' ')}`
    );
    return haystack.includes(normQuery);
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
  page: MalzamaPage,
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

export function getMalzamaCompletionStats(answers: Record<string, string>): {
  completedPages: number[];
  passedPages: number[];
  totalPages: number;
} {
  const completedPages: number[] = [];
  const passedPages: number[] = [];

  for (const page of MALZAMA_PAGES) {
    const summary = evaluateMalzamaPageQuiz(page, answers);
    if (summary.isComplete) {
      completedPages.push(page.pageNumber);
    }
    if (summary.isAllCorrect) {
      passedPages.push(page.pageNumber);
    }
  }

  return {
    completedPages,
    passedPages,
    totalPages: MALZAMA_PAGES.length,
  };
}

export interface MalzamaVerbatimQA {
  id: string;
  question: string;
  answer: string;
  tags: string[];
}

const RE_SIN_MARKER = /(?:^|[\s(])س\s*[/\\:]+|\(\s*س\s*\)|(?:^|\s)س\s*[/\\]*\s*\d+\s*[:/\\؟-]/;
const RE_WAZARI_MARKER = /(?:^|[\s(/\\-])وزاري(?=[\s/:.)]|$)|\(\s*20\d{2}\s*د|20\d{2}\s*\(?\s*د/;
const RE_ALIL_MARKER = /(?:^|[\s(/\\-])علل(?=[\s/:.)]|$)/;
const RE_ARIF_MARKER = /(?:^|[\s(/\\-])عرّ?ف(?=[\s/:.)]|$)/;
const RE_SECTION_HEADER =
  /^(?:الفصل\s+\S+\s*:|أولا\s*:|أولاً\s*:|ثانيا\s*:|ثانياً\s*:|ثالثا\s*:|ثالثاً\s*:|رابعا\s*:|رابعاً\s*:|ملاحظات\s+مهمه|أسئلة\s+الفصل|اسئلة\s+الفصل|\/?\s*\d+\s*\/\s*[^\d]|تحضيره\s|خواصه\s*:|وجوده\s*:|استعمالاته\s*:|املا\s+الفراغات|املأ\s+الفراغات|مركبات\s+ال|الخواص\s+(?:الفيزيائية|الكيميائية))/;
const RE_ANSWER_PREFIX = /^(?:ج\s*[/\\:)]+|الجواب\s*[:/-])/;
const RE_QUESTION_STARTER =
  /^(?:@?\s*(?:\d+\s*\.\s*)?)?(?:س\s*[/\\:]|علل|عرّ?ف|ما\s|ماهي\s|ماذا\s|كيف\s|لماذا\s|اين\s|أين\s|متى\s|هل\s|كم\s|اذكر|أذكر|وضح|وضّ?ح|اشرح|أشرح|قارن|عدد|عدّد|بين\s|بيّن\s|احسب|أحسب|اكمل|أكمل|املأ|املا|اختر|رتب|عبر|عبّر|تكلم|برهن|صف\s|صنّ?ف|حضر\s|حضّر|اثبت|أثبت|عند\s+ترك|تمرين\s*\()/;

function isWazariTagOnlyLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 140) return false;
  const stripped = t.replace(/وزاري|مكرر|بعد|دور|الدور|د|[\d₀₁₂₃₄₅₆₇₈₉()[\]{}–\-—./،,\s]/g, '');
  return stripped.length === 0 && (t.includes('وزاري') || /\d{4}/.test(t) || /^د\s*\d/.test(t));
}

function isAnswerContinuationLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (RE_ANSWER_PREFIX.test(t)) return true;
  if (/^-\s*\d+\s+/.test(t) && !t.includes('؟') && !/^(?:-\s*\d+\s+)?(?:علل|عرّ?ف|س\s*[/\\:])/.test(t) && !/وزاري\s+مكرر\s+اما\s+تعريف/.test(t)) {
    return true;
  }
  if (/^\d+\s*\.\s*/.test(t)) {
    const afterNum = t.replace(/^\d+\s*\.\s*/, '');
    const startsWithQ = /^(?:علل|عرّ?ف|س\s*[/\\:]|س\s+وزاري)/.test(afterNum);
    const isNumberedWazariDef =
      RE_WAZARI_MARKER.test(afterNum) && /:\s*-?\s*(?:هو|هي|وهو|وهي)\b/.test(afterNum);
    if (!startsWithQ && !isNumberedWazariDef && !t.includes('؟')) {
      return true;
    }
  }
  if (/وزاري\s+حفظ\s*$/.test(t) && !t.includes('؟') && !RE_ALIL_MARKER.test(t) && !RE_ARIF_MARKER.test(t) && !RE_SIN_MARKER.test(t)) {
    return true;
  }
  return false;
}

function isVerbatimQuestionLine(line: string): boolean {
  const t = line.trim();
  if (!t || isAnswerContinuationLine(t)) return false;
  if (RE_ALIL_MARKER.test(t) || RE_ARIF_MARKER.test(t) || RE_SIN_MARKER.test(t) || t.includes('؟')) {
    return true;
  }
  if (RE_WAZARI_MARKER.test(t)) {
    if (/وزاري\s+مكرر\s+اما\s+تعريف/.test(t)) return true;
    if (!/^[-–•*]/.test(t) && (isWazariTagOnlyLine(t) || !t.includes('مكرر') || t.includes(':'))) {
      return true;
    }
  }
  return false;
}

function splitInlineQuestionAnswer(line: string): [string, string | null] {
  const inlineAnswerMatch = line.match(/^(.*?(?:؟|\S))\s+(ج\s*[/\\:]+\s*.+)$/);
  if (inlineAnswerMatch) {
    return [inlineAnswerMatch[1].trim(), inlineAnswerMatch[2].trim()];
  }
  if (RE_ARIF_MARKER.test(line) && !line.includes('؟')) {
    const defDashMatch = line.match(/^(.+?)\s*:\s*-\s*(.+)$/);
    if (defDashMatch) {
      return [defDashMatch[1].trim(), defDashMatch[2].trim()];
    }
  }
  return [line, null];
}

function splitTrailingWazariTags(text: string): { cleanBody: string; tagsText: string } {
  let body = text.trim();
  const collected: string[] = [];

  // Repeatedly peel trailing year/wazari tags from the end of a definition sentence
  for (let step = 0; step < 5; step++) {
    const m = body.match(
      /^(.*?)(\s*(?:\(?\s*20\d{2}\s*\(?\s*د(?:\s*\))?\s*[\d₀₁₂₃₄₅₆₇₈₉]+[^.،]*|\(?\s*وزاري(?:\s+مكرر|\s+مهم|\s+بعد\s+\d{4})?[^.]*|\(\s*وزاري[^)]*\))\s*)$/
    );
    if (!m || !m[2].trim()) break;
    const candidateTag = m[2].trim();
    if (!RE_WAZARI_MARKER.test(candidateTag) && !isWazariTagOnlyLine(candidateTag)) break;
    collected.unshift(candidateTag);
    body = m[1].trim();
  }

  return {
    cleanBody: body.replace(/[.،:\s]+$/, (p) => (p.includes('.') ? '.' : '')).trim(),
    tagsText: collected.join(' ').trim(),
  };
}

function buildQATags(questionText: string, answerText = ''): string[] {
  const tags: string[] = [];
  if (
    RE_WAZARI_MARKER.test(questionText) ||
    /(?:^|[\s(/\\-])وزاري(?=[\s/:.)]|$)/.test(answerText)
  ) {
    tags.push('وزاري');
  }
  if (RE_ALIL_MARKER.test(questionText)) tags.push('علل');
  if (RE_ARIF_MARKER.test(questionText)) tags.push('عرف');
  if (RE_SIN_MARKER.test(questionText) || questionText.includes('؟')) tags.push('سؤال');
  return tags.length > 0 ? tags : ['سؤال'];
}

export function replaceRomanGroupsWithArabic(text: string): string {
  return text
    .replace(/\bGroup\s+VIIIA\b/gi, 'الزمرة الثامنة')
    .replace(/\bGroup\s+VIIA\b/gi, 'الزمرة السابعة')
    .replace(/\bGroup\s+VIA\b/gi, 'الزمرة السادسة')
    .replace(/\bGroup\s+VA\b/gi, 'الزمرة الخامسة')
    .replace(/\bGroup\s+(?:IVA|lVA)\b/gi, 'الزمرة الرابعة')
    .replace(/\bGroup\s+(?:IIIA|lllA)\b/gi, 'الزمرة الثالثة')
    .replace(/\bGroup\s+(?:IIA|llA)\b/gi, 'الزمرة الثانية')
    .replace(/\bGroup\s+(?:IA|lA)\b/gi, 'الزمرة الأولى')
    .replace(/(الزمر[ةه]?\s+(?:الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|الاولى|الثالثه|الرابعه|الخامسه|السادسه|السابعه|الثامنه))\s*[/\\-]*\s*\(?\s*(?:الزمر[ةه]?\s+(?:الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة)|VIIIA|VIIA|VIA|VA|IVA|lVA|IIIA|lllA|IIA|llA|IA|lA)\s*\)?/g, '$1')
    .replace(/\(\s*(?:VIIIA|VIIA|VIA|VA|IVA|lVA|IIIA|lllA|IIA|llA|IA|lA)\s*\)/g, '')
    .replace(/\bVIIIA\b/g, 'الثامنة')
    .replace(/\bVIIA\b/g, 'السابعة')
    .replace(/\bVIA\b/g, 'السادسة')
    .replace(/\bVA\b/g, 'الخامسة')
    .replace(/\b(?:IVA|lVA)\b/g, 'الرابعة')
    .replace(/\b(?:IIIA|lllA)\b/g, 'الثالثة')
    .replace(/\b(?:IIA|llA)\b/g, 'الثانية')
    .replace(/\b(?:IA|lA)\b/g, 'الأولى')
    .replace(/الزمرتين\s+الأولى\s+و\s+الثانية/g, 'الزمرتين الأولى والثانية')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[/\\]\s*$/, '')
    .trim();
}

function tryExtractDefinitionWithWazari(
  lines: string[],
  startIdx: number
): { qa: { question: string; answer: string }; nextIdx: number } | null {
  const first = lines[startIdx]?.trim();
  if (!first || RE_SECTION_HEADER.test(first) || RE_ANSWER_PREFIX.test(first)) return null;
  if (RE_ALIL_MARKER.test(first) || RE_SIN_MARKER.test(first) || first.includes('؟')) return null;

  // Case 1: Special ministerial topic prompt e.g. "- 1 ثنائي أوكسيد السليكون (السليكا) SiO₂ وزاري مكرر اما تعريف او مقارنة او شرح"
  if (/وزاري\s+مكرر\s+اما\s+تعريف/.test(first)) {
    const cleanQ = first.replace(/^[-–•*]\s*\d*\s*/, '').trim();
    const ansLines: string[] = [];
    let j = startIdx + 1;
    while (j < lines.length) {
      const nxt = lines[j].trim();
      if (!nxt) {
        j++;
        continue;
      }
      if (RE_SECTION_HEADER.test(nxt) || isVerbatimQuestionLine(nxt)) break;
      ansLines.push(nxt);
      j++;
    }
    if (ansLines.length > 0) {
      return { qa: { question: cleanQ, answer: ansLines.join('\n') }, nextIdx: j };
    }
    return null;
  }

  // Case 2: Short numbered heading e.g. "5 . الكبريتات" followed by "هي أملاح... (2013 د 2)..."
  const isShortHeadingFollowedByDef =
    /^\d+\s*\.\s*[^\d:؟]{3,40}$/.test(first) &&
    startIdx + 1 < lines.length &&
    /^(?:هو|هي|وهو|وهي)\s+/.test(lines[startIdx + 1].trim());

  // Normalize "( Solution : ) -" -> "(Solution) :" before colon matching
  const normFirst = first
    .replace(/\(\s*([A-Za-z]+)\s*:\s*\)\s*[-–:]?\s*/g, '($1) : ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Case 3: "Term : [-] Definition..." (may span 1..4 wrapped lines ending in وزاري or year tags)
  const colonMatch = normFirst.match(/^([^:]{2,75}?)\s*:\s*(.*)$/);
  const hasColonDef =
    colonMatch &&
    (RE_ARIF_MARKER.test(colonMatch[1]) ||
      RE_WAZARI_MARKER.test(colonMatch[1]) ||
      /^(?:-\s*)?(?:هو|هي|وهو|وهي|ينص|تنص|قدرة|خليط|عبارة|مقدار|طر\s*يقة|طريقة|ه\s+ي\s+اكبر|اكبر\s+كمية|عند\s+تسخين)/.test(
        colonMatch[2].trim()
      ));

  if (!hasColonDef && !isShortHeadingFollowedByDef) return null;

  // Gather paragraph lines up to 5 lines while continuation holds
  const paraLines: string[] = [normFirst];
  let endIdx = startIdx + 1;
  while (endIdx < lines.length && paraLines.length < 5) {
    const nxt = lines[endIdx].trim();
    if (!nxt) break;
    if (RE_SECTION_HEADER.test(nxt) || RE_ANSWER_PREFIX.test(nxt)) break;
    if (RE_ALIL_MARKER.test(nxt) || RE_SIN_MARKER.test(nxt) || nxt.includes('؟')) break;
    if (/^\d+\s*\.\s*/.test(nxt) || /^-\s*\d+\s+/.test(nxt)) break;
    // Stop if the next line starts a NEW Term : Definition
    if (
      /^[^:]{2,60}\s*:\s*(?:-\s*)?(?:هو|هي|وهو|وهي|ينص|تنص|قدرة|خليط)/.test(nxt) &&
      !nxt.startsWith('وزاري مهم')
    ) {
      break;
    }
    paraLines.push(nxt);
    endIdx++;
    // If this line already ends with a wazari/year marker and doesn't leave an open wrap
    if (RE_WAZARI_MARKER.test(nxt) && endIdx < lines.length && !isWazariTagOnlyLine(lines[endIdx])) {
      if (nxt.includes('.') || isWazariTagOnlyLine(nxt)) break;
    }
  }

  const joinedPara = paraLines.join(' ');
  if (!RE_WAZARI_MARKER.test(joinedPara)) return null;

  if (isShortHeadingFollowedByDef) {
    const term = first.replace(/^\d+\s*\.\s*/, '').trim();
    const rawBody = paraLines.slice(1).join(' ');
    const { cleanBody, tagsText } = splitTrailingWazariTags(rawBody);
    if (!cleanBody) return null;
    return {
      qa: {
        question: `عرّف ${term} ؟ ${tagsText || '(وزاري)'}`.trim(),
        answer: cleanBody,
      },
      nextIdx: endIdx,
    };
  }

  const firstColon = normFirst.indexOf(':');
  if (firstColon === -1) return null;

  const rawTerm = normFirst.slice(0, firstColon).replace(/^(?:\/\*|\*\/?|\d+\s*\.)\s*/, '').trim();
  const restFirst = normFirst.slice(firstColon + 1).replace(/^\s*-\s*/, '').trim();
  let rawBody = [restFirst, ...paraLines.slice(1)].filter(Boolean).join(' ');

  // Clean inline "وزاري مهم" stuck mid-sentence (e.g., p127: "... لا رائحة وزاري مهم له عندما...")
  let inlineWazariNote = '';
  if (/وزاري\s+مهم/.test(rawBody) && !/وزاري\s+مهم\s*$/.test(rawBody)) {
    inlineWazariNote = '(وزاري مهم)';
    rawBody = rawBody.replace(/\s*وزاري\s+مهم\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  // Pull any "( وزاري )" from rawTerm and trailing year tags from rawBody
  const termWazariMatch = rawTerm.match(/\(\s*وزاري[^)]*\)/);
  const cleanTerm = rawTerm.replace(/\(\s*وزاري[^)]*\)/g, '').replace(/\s{2,}/g, ' ').trim();
  const { cleanBody, tagsText } = splitTrailingWazariTags(rawBody);
  const combinedTags = [termWazariMatch?.[0], inlineWazariNote, tagsText].filter(Boolean).join(' ').trim();

  if (!cleanBody || cleanBody.length < 10) return null;

  const question = RE_ARIF_MARKER.test(cleanTerm)
    ? `${cleanTerm} ؟ ${combinedTags}`.trim()
    : `عرّف ${cleanTerm} ؟ ${combinedTags}`.trim();

  return {
    qa: { question, answer: cleanBody },
    nextIdx: endIdx,
  };
}

function findImplicitMultiLineQuestionEnd(lines: string[], startIdx: number): number {
  const first = lines[startIdx]?.trim();
  if (!first || RE_SECTION_HEADER.test(first) || RE_ANSWER_PREFIX.test(first)) return -1;
  if (!RE_QUESTION_STARTER.test(first)) return -1;

  for (let k = startIdx + 1; k <= Math.min(startIdx + 4, lines.length - 1); k++) {
    const nxt = lines[k].trim();
    if (!nxt) continue;
    if (RE_SECTION_HEADER.test(nxt) || RE_ANSWER_PREFIX.test(nxt)) return -1;
    // Stop if we hit a clear new question starter before resolving the previous one
    if (k > startIdx + 1 && RE_QUESTION_STARTER.test(nxt) && !nxt.includes('؟')) return -1;
    if (nxt.includes('؟') || isWazariTagOnlyLine(nxt)) {
      let end = k;
      while (end + 1 < lines.length && isWazariTagOnlyLine(lines[end + 1].trim())) {
        end++;
      }
      return end;
    }
  }
  return -1;
}

export function extractMalzamaPageQAs(pageNumber: number): MalzamaVerbatimQA[] {
  const pageIdx = MALZAMA_PAGES.findIndex((p) => p.pageNumber === pageNumber);
  if (pageIdx === -1) return [];

  const lines = MALZAMA_PAGES[pageIdx].lines;
  const results: MalzamaVerbatimQA[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i].trim();

    // 1. Check multi-line definitions bearing وزاري / ministerial tags (whether وزاري is at start, inline, or end)
    const defHit = tryExtractDefinitionWithWazari(lines, i);
    if (defHit) {
      const qText = replaceRomanGroupsWithArabic(defHit.qa.question);
      const aText = replaceRomanGroupsWithArabic(defHit.qa.answer);
      results.push({
        id: `qa-p${pageNumber}-${results.length + 1}`,
        question: qText,
        answer: aText,
        tags: buildQATags(qText, aText),
      });
      i = defHit.nextIdx;
      continue;
    }

    // 1b. Handle numbered topic header + standalone ministerial tag line (e.g. p114: "2 . فوسفات الصوديوم Na₃ PO₄" + "(2017 د 2)")
    if (
      /^\d+\s*\.\s*[^\d؟]{3,45}$/.test(raw) &&
      i + 1 < lines.length &&
      isWazariTagOnlyLine(lines[i + 1].trim())
    ) {
      const topicName = raw.replace(/^\d+\s*\.\s*/, '').trim();
      const tagLine = lines[i + 1].trim();
      let j = i + 2;
      const ansLines: string[] = [];
      while (j < lines.length) {
        const nxt = lines[j].trim();
        if (!nxt) {
          j++;
          continue;
        }
        if (RE_SECTION_HEADER.test(nxt) || tryExtractDefinitionWithWazari(lines, j) || isVerbatimQuestionLine(nxt)) {
          break;
        }
        ansLines.push(nxt);
        j++;
      }
      if (ansLines.length > 0) {
        const qText = replaceRomanGroupsWithArabic(`${topicName} ${tagLine}`);
        const aText = replaceRomanGroupsWithArabic(ansLines.join('\n'));
        results.push({
          id: `qa-p${pageNumber}-${results.length + 1}`,
          question: qText,
          answer: aText,
          tags: buildQATags(qText, aText),
        });
      }
      i = j;
      continue;
    }

    // 1c. Handle prose paragraph containing an inline "(2024 د 3) االستعمالات ..." note on a wrapped line (e.g. p130)
    if (
      /^-\s*\d+\s+/.test(raw) &&
      i + 2 < lines.length &&
      /\(\s*20\d{2}\s*د\s*\d+\s*\)\s*(?:االستعمالات|الاستعمالات)/.test(lines[i + 2].trim())
    ) {
      const bodyLines: string[] = [raw.replace(/^-\s*\d+\s+/, '')];
      let k = i + 1;
      let tagNote = '';
      while (k < lines.length && k <= i + 3) {
        const l = lines[k].trim();
        const m = l.match(/^(.*?)\s*(\(\s*20\d{2}\s*د\s*\d+\s*\))\s*(?:االستعمالات|الاستعمالات)\s*(.*)$/);
        if (m) {
          if (m[1]) bodyLines.push(m[1]);
          tagNote = `${m[3].trim()} ${m[2].trim()}`.trim();
          k++;
          break;
        }
        bodyLines.push(l);
        k++;
      }
      if (tagNote) {
        const qText = replaceRomanGroupsWithArabic(`ما استعمالات ${tagNote.replace(/\(\s*20\d{2}.*$/, '').trim()} ؟ ${tagNote.match(/\(\s*20\d{2}[^)]*\)/)?.[0] ?? ''}`);
        const aText = replaceRomanGroupsWithArabic(bodyLines.join(' '));
        results.push({
          id: `qa-p${pageNumber}-${results.length + 1}`,
          question: qText,
          answer: aText,
          tags: buildQATags(qText, aText),
        });
        i = k;
        continue;
      }
    }

    // 2. Check implicit multi-line question starting without ؟ / وزاري on line 1 (e.g. p38, p77, p113, p36)
    const implicitEnd = !isVerbatimQuestionLine(raw)
      ? findImplicitMultiLineQuestionEnd(lines, i)
      : -1;

    if (implicitEnd !== -1) {
      const mergedParts = lines
        .slice(i, implicitEnd + 1)
        .map((l) => l.trim())
        .filter(Boolean);
      const joinedRaw = mergedParts.join(' ');
      const [q0, a0] = splitInlineQuestionAnswer(joinedRaw);
      const qLines: string[] = [q0];
      const ansLines: string[] = a0 ? [a0] : [];
      let j = implicitEnd + 1;

      while (j < lines.length) {
        const nxt = lines[j].trim();
        if (!nxt) {
          j++;
          continue;
        }
        if (RE_SECTION_HEADER.test(nxt)) break;
        if (tryExtractDefinitionWithWazari(lines, j) || isVerbatimQuestionLine(nxt)) break;
        ansLines.push(nxt);
        j++;
      }

      if (ansLines.length > 0) {
        const qText = replaceRomanGroupsWithArabic(qLines.join('\nأو: '));
        const aText = replaceRomanGroupsWithArabic(
          ansLines.join('\n').replace(/^ج\s*(?:[/\\:)]+\s*)+/, '').trim()
        );
        results.push({
          id: `qa-p${pageNumber}-${results.length + 1}`,
          question: qText,
          answer: aText,
          tags: buildQATags(qText, aText),
        });
      }
      i = j;
      continue;
    }

    if (!isVerbatimQuestionLine(raw)) {
      i++;
      continue;
    }

    let qLines: string[] = [raw];
    const inlineAns: string[] = [];

    // 3. Handle standalone "وزاري" marker line BEFORE a question, heading, or continuation (e.g. p4, p106)
    if (isWazariTagOnlyLine(raw)) {
      if (i === 0 && pageIdx > 0 && lines[i + 1]?.trim() === 'اهم فروضها :') {
        const prevLines = MALZAMA_PAGES[pageIdx - 1].lines;
        const lastHeading = [...prevLines].reverse().find((l) => l.trim().length > 0)?.trim() ?? '';
        const cleanHeading = lastHeading.replace(/^(?:أولا|ثانيا|ثالثا|رابعا)\s*:\s*/, '').trim();
        i++;
        qLines = [`${cleanHeading ? `${cleanHeading} — ` : ''}${lines[i].trim()} ${raw}`];
      } else if (i + 1 < lines.length) {
        const nextRaw = lines[i + 1].trim();
        if (nextRaw && !RE_SECTION_HEADER.test(nextRaw)) {
          i++;
          const defSplit = nextRaw.match(/^([^:]+)\s*:\s*-\s*(.+)$/);
          if (defSplit && !isVerbatimQuestionLine(nextRaw)) {
            qLines = [`عرّف ${defSplit[1].trim()} ؟ (${raw})`];
            inlineAns.push(defSplit[2].trim());
          } else {
            qLines = [`${nextRaw} ${raw}`];
          }
        }
      }
    }

    if (inlineAns.length === 0) {
      const [q0, a0] = splitInlineQuestionAnswer(qLines[0]);
      qLines[0] = q0;
      if (a0) inlineAns.push(a0);
    }

    let j = i + 1;
    if (inlineAns.length === 0) {
      while (j < lines.length) {
        const nxt = lines[j].trim();
        if (!nxt) {
          j++;
          continue;
        }
        // Always append standalone وزاري/year tag lines with a space, never as "\nأو: "
        if (isWazariTagOnlyLine(nxt)) {
          qLines[qLines.length - 1] = `${qLines[qLines.length - 1]} ${nxt}`;
          j++;
          continue;
        }
        const lastQ = qLines[qLines.length - 1];
        const nextIsImmediateAnswer =
          j + 1 < lines.length && RE_ANSWER_PREFIX.test(lines[j + 1].trim());
        // Wrap continuation before question mark or period closes (even when وزاري appears at the start like p50)
        if (
          !lastQ.includes('؟') &&
          !RE_ANSWER_PREFIX.test(nxt) &&
          !/^(?:لأن|الن|لانه|بسبب)/.test(nxt) &&
          !RE_SECTION_HEADER.test(nxt) &&
          (nxt.includes('؟') ||
            /^(?:الكيميائية|مع\s+ذكر|المعادلة|وضّ?ح|أو\s+الرقائق|الأرض|الماء|في\s+|عن\s+|من\s+)/.test(nxt) ||
            (nextIsImmediateAnswer && !/[.؟]$/.test(lastQ)))
        ) {
          const [nq, na] = splitInlineQuestionAnswer(nxt);
          qLines[qLines.length - 1] = `${lastQ} ${nq}`;
          j++;
          if (na) {
            inlineAns.push(na);
            break;
          }
          continue;
        }
        // Merge consecutive alternative question phrasings sharing the same answer
        if (
          isVerbatimQuestionLine(nxt) &&
          !RE_ANSWER_PREFIX.test(nxt) &&
          !tryExtractDefinitionWithWazari(lines, j)
        ) {
          const [nq, na] = splitInlineQuestionAnswer(nxt);
          if (na) break;
          qLines.push(nq);
          j++;
          continue;
        }
        break;
      }
    }

    const ansLines: string[] = [...inlineAns];
    while (j < lines.length) {
      const nxt = lines[j].trim();
      if (!nxt) {
        j++;
        continue;
      }
      if (RE_SECTION_HEADER.test(nxt)) break;
      if (tryExtractDefinitionWithWazari(lines, j)) break;
      if (findImplicitMultiLineQuestionEnd(lines, j) !== -1) break;
      if (isVerbatimQuestionLine(nxt)) break;
      if (
        /^\d+\s*\.\s*[^\d؟]{3,45}$/.test(nxt) &&
        j + 1 < lines.length &&
        isWazariTagOnlyLine(lines[j + 1].trim())
      ) {
        break;
      }
      if (
        /^-\s*\d+\s+/.test(nxt) &&
        j + 2 < lines.length &&
        /\(\s*20\d{2}\s*د\s*\d+\s*\)\s*(?:االستعمالات|الاستعمالات)/.test(lines[j + 2].trim())
      ) {
        break;
      }
      ansLines.push(nxt);
      j++;
    }

    // If a question appears at the bottom of a page, pull its opening answer lines from the next page
    if (ansLines.length === 0 && pageIdx + 1 < MALZAMA_PAGES.length) {
      const nextPageLines = MALZAMA_PAGES[pageIdx + 1].lines;
      for (const nl of nextPageLines) {
        const nt = nl.trim();
        if (!nt) continue;
        if (RE_SECTION_HEADER.test(nt) || isVerbatimQuestionLine(nt)) break;
        ansLines.push(nt);
        if (ansLines.length >= 6) break;
      }
    }

    const questionText = replaceRomanGroupsWithArabic(qLines.join('\nأو: '));
    const answerText = replaceRomanGroupsWithArabic(
      ansLines.join('\n').replace(/^ج\s*(?:[/\\:)]+\s*)+/, '').trim()
    );

    if (answerText.length > 0) {
      results.push({
        id: `qa-p${pageNumber}-${results.length + 1}`,
        question: questionText,
        answer: answerText,
        tags: buildQATags(questionText, answerText),
      });
    }

    i = j;
  }

  return results;
}
