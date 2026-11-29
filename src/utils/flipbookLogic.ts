export const FLIPBOOK_MIN_PAGE = 1;
export const FLIPBOOK_MAX_PAGE = 146;

export type FlipbookViewMode = 'single' | 'spread';

export interface SpreadPages {
  /** Primary (right-hand in RTL) page number, or cover page 1 when shown alone */
  rightPage: number;
  /** Companion (left-hand in RTL) page number, or null when viewing cover or last page alone */
  leftPage: number | null;
  isCoverOnly: boolean;
}

export function clampFlipbookPage(pageNumber: number): number {
  if (!Number.isFinite(pageNumber)) return FLIPBOOK_MIN_PAGE;
  const rounded = Math.trunc(pageNumber);
  if (rounded < FLIPBOOK_MIN_PAGE) return FLIPBOOK_MIN_PAGE;
  if (rounded > FLIPBOOK_MAX_PAGE) return FLIPBOOK_MAX_PAGE;
  return rounded;
}

/**
 * Computes RTL open-magazine spread pages:
 * - Page 1 (Cover) is always shown alone as the front cover.
 * - Even pages (2, 4, ..., 146) sit on the RIGHT side in RTL.
 * - Odd pages (3, 5, ..., 145) sit on the LEFT side in RTL.
 */
export function getRtlSpreadPages(
  currentPage: number,
  mode: FlipbookViewMode
): SpreadPages {
  const safe = clampFlipbookPage(currentPage);

  if (mode === 'single' || safe === 1) {
    return {
      rightPage: safe,
      leftPage: null,
      isCoverOnly: safe === 1,
    };
  }

  const rightPage = safe % 2 === 0 ? safe : safe - 1;
  const candidateLeft = rightPage + 1;
  const leftPage = candidateLeft <= FLIPBOOK_MAX_PAGE ? candidateLeft : null;

  return {
    rightPage,
    leftPage,
    isCoverOnly: false,
  };
}

export function getNextFlipPage(currentPage: number, mode: FlipbookViewMode): number {
  const safe = clampFlipbookPage(currentPage);
  if (safe >= FLIPBOOK_MAX_PAGE) return FLIPBOOK_MAX_PAGE;
  if (mode === 'single' || safe === 1) {
    return clampFlipbookPage(safe + 1);
  }
  const spread = getRtlSpreadPages(safe, 'spread');
  return clampFlipbookPage((spread.leftPage ?? spread.rightPage) + 1);
}

export function getPrevFlipPage(currentPage: number, mode: FlipbookViewMode): number {
  const safe = clampFlipbookPage(currentPage);
  if (safe <= FLIPBOOK_MIN_PAGE) return FLIPBOOK_MIN_PAGE;
  if (mode === 'single') {
    return clampFlipbookPage(safe - 1);
  }
  const spread = getRtlSpreadPages(safe, 'spread');
  if (spread.rightPage <= 2) return 1;
  return clampFlipbookPage(spread.rightPage - 2);
}

/**
 * Converts a horizontal drag distance (dx) inside the book container into
 * a normalized flip progress (0..1) and direction ('next' | 'prev' | null) for RTL reading:
 * - Dragging toward the RIGHT (+dx) mimics turning the left/front page rightward -> NEXT page in RTL.
 * - Dragging toward the LEFT (-dx) mimics turning the right page leftward -> PREVIOUS page in RTL.
 */
export function computeRtlFlipDrag(
  dx: number,
  containerWidth: number,
  canGoNext: boolean,
  canGoPrev: boolean
): { direction: 'next' | 'prev' | null; progress: number; angleDeg: number } {
  const width = Math.max(containerWidth, 240);
  if (Math.abs(dx) < 6) {
    return { direction: null, progress: 0, angleDeg: 0 };
  }

  if (dx > 0 && canGoNext) {
    const progress = Math.min(1, Math.max(0, dx / (width * 0.55)));
    return {
      direction: 'next',
      progress,
      angleDeg: progress * 180,
    };
  }

  if (dx < 0 && canGoPrev) {
    const progress = Math.min(1, Math.max(0, Math.abs(dx) / (width * 0.55)));
    return {
      direction: 'prev',
      progress,
      angleDeg: progress * 180,
    };
  }

  return { direction: null, progress: 0, angleDeg: 0 };
}
