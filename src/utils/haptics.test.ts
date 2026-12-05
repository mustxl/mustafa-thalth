import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resetHapticThrottleForTests,
  triggerLightHaptic,
  triggerPageCurlLiftHaptic,
  triggerPageCurlThresholdHaptic,
  triggerPageTurnBoundaryHaptic,
} from './haptics';

test('haptics helpers fail-safe when window or navigator.vibrate is absent', () => {
  resetHapticThrottleForTests();
  assert.equal(triggerLightHaptic(), false);
  assert.equal(triggerPageCurlLiftHaptic(), false);
  assert.equal(triggerPageCurlThresholdHaptic(), false);
  assert.equal(triggerPageTurnBoundaryHaptic(), false);
});

test('haptics helpers invoke navigator.vibrate cleanly, respect throttle cooldown, and skip when reduced-motion is set', () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  const calls: Array<number | number[]> = [];
  let reduceMotion = false;

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      matchMedia: () => ({ matches: reduceMotion }),
    },
  });

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      vibrate: (pattern: number | number[]) => {
        calls.push(pattern);
        return true;
      },
    },
  });

  try {
    resetHapticThrottleForTests();
    assert.equal(triggerPageCurlLiftHaptic(), true);
    assert.deepEqual(calls, [6]);

    // Immediate second call within 35ms cooldown is throttled cleanly
    assert.equal(triggerPageCurlThresholdHaptic(), false);
    assert.equal(calls.length, 1);

    // Reduced motion blocks haptics
    reduceMotion = true;
    resetHapticThrottleForTests();
    assert.equal(triggerLightHaptic(10), false);
    assert.equal(triggerPageTurnBoundaryHaptic(), false);
    assert.equal(calls.length, 1);

    // Boundary pattern fires once throttle resets and reduced-motion is false
    reduceMotion = false;
    resetHapticThrottleForTests();
    assert.equal(triggerPageTurnBoundaryHaptic(), true);
    assert.deepEqual(calls[1], [7, 26, 7]);
  } finally {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
    resetHapticThrottleForTests();
  }
});
