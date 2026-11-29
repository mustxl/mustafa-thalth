export type BookFlipDirection = 1 | -1;

export interface FlipDragResult {
  progress: number;
  angleDeg: number;
  shouldCommit: boolean;
}

/**
 * Computes real-time 3D page-turn progress (0..1) and angle (0..180 deg)
 * around an RTL right-edge book spine.
 * - direction = 1 (Next page): finger moves left-to-right (dx > 0), page lifts 0 -> 180 deg.
 * - direction = -1 (Previous page): finger moves right-to-left (dx < 0), previous page returns 180 -> 0 deg.
 */
export function computeBookFlipDrag(params: {
  dx: number;
  elapsedMs: number;
  stageWidth: number;
  direction: BookFlipDirection;
  canTurn: boolean;
}): FlipDragResult {
  const { dx, elapsedMs, stageWidth, direction, canTurn } = params;
  const effectiveSpan = Math.max(220, stageWidth * 0.72);
  const directionalDistance = direction === 1 ? Math.max(0, dx) : Math.max(0, -dx);

  if (!canTurn) {
    // Gentle rubber-band resistance at Page 1 or Page 146
    const resistProgress = Math.min(1, directionalDistance / effectiveSpan);
    const subtleAngle = direction === 1 ? resistProgress * 10 : resistProgress * -8;
    return {
      progress: 0,
      angleDeg: subtleAngle,
      shouldCommit: false,
    };
  }

  const progress = Math.max(0, Math.min(1, directionalDistance / effectiveSpan));
  const angleDeg = direction === 1 ? progress * 176 : (1 - progress) * 176;
  const velocityPxPerMs = directionalDistance / Math.max(16, elapsedMs);
  const shouldCommit = progress >= 0.22 || (velocityPxPerMs >= 0.35 && directionalDistance >= 28);

  return {
    progress,
    angleDeg,
    shouldCommit,
  };
}
