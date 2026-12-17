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

export function clampMalzamaViewerPage(pageNumber: number): number {
  if (!Number.isFinite(pageNumber)) return MALZAMA_COVER_PAGE;
  const n = Math.trunc(pageNumber);
  if (n < MALZAMA_COVER_PAGE) return MALZAMA_COVER_PAGE;
  if (n > MALZAMA_LAST_PAGE) return MALZAMA_LAST_PAGE;
  return n;
}

export function getMalzamaPageImage(pageNumber: number): string {
  const safe = clampMalzamaViewerPage(pageNumber);
  if (safe === MALZAMA_COVER_PAGE) {
    return '/assets/aistudio/image_dd4c1d1d.png';
  }
  return `/malzama-pages/page-${safe}.jpg`;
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
