const MIN_HAPTIC_INTERVAL_MS = 35;

let lastHapticTimestamp = 0;
let cachedReducedMotionQuery: MediaQueryList | null = null;

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  if (!cachedReducedMotionQuery) {
    cachedReducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  }
  return cachedReducedMotionQuery.matches;
}

function vibrateSafely(pattern: number | number[]): boolean {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    if (isReducedMotionPreferred()) return false;
    if (typeof navigator.vibrate !== 'function') return false;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastHapticTimestamp < MIN_HAPTIC_INTERVAL_MS) {
      return false;
    }

    lastHapticTimestamp = now;
    navigator.vibrate(pattern);
    return true;
  } catch {
    // Ignore haptic errors on unsupported browsers
    return false;
  }
}

export function triggerLightHaptic(durationMs = 10): boolean {
  return vibrateSafely(durationMs);
}

/** Ultra-light tactile tick when a finger catches and lifts a page corner. */
export function triggerPageCurlLiftHaptic(): boolean {
  return vibrateSafely(6);
}

/** Crisp detent pulse when dragging crosses the page-flip commit threshold. */
export function triggerPageCurlThresholdHaptic(): boolean {
  return vibrateSafely(8);
}

/** Gentle double-tap resistance cue at the first cover or final page boundary. */
export function triggerPageTurnBoundaryHaptic(): boolean {
  return vibrateSafely([7, 26, 7]);
}

export function resetHapticThrottleForTests(): void {
  lastHapticTimestamp = 0;
  cachedReducedMotionQuery = null;
}
