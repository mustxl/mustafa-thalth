export function triggerLightHaptic(durationMs = 10): void {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore haptic errors on unsupported browsers
  }
}
