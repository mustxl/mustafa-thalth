export interface MalzamaPageQuestion {
  id: string;
  type: 'mcq' | 'tf' | 'fill';
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface MalzamaPage {
  pageNumber: number;
  chapterId: number;
  topicTitle: string;
  lines: string[];
  diagramImage?: string;
  questions: MalzamaPageQuestion[];
}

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
