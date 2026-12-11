import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ONBOARDING_STEPS,
  ONBOARDING_STORAGE_KEY,
  computeSpeechBubbleLayout,
  hasCompletedOnboardingTour,
  markOnboardingTourCompleted,
} from './onboardingTour.ts';

test('onboarding storage helpers read and persist completion cleanly', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  assert.equal(hasCompletedOnboardingTour(mockStorage), false);
  markOnboardingTourCompleted(mockStorage);
  assert.equal(mem.get(ONBOARDING_STORAGE_KEY), '1');
  assert.equal(hasCompletedOnboardingTour(mockStorage), true);
});

test('ONBOARDING_STEPS covers page flipping, sections, chapters/quiz, and social links', () => {
  const ids = ONBOARDING_STEPS.map((s) => s.id);
  assert.deepEqual(ids, ['flip', 'sections', 'chapters_quiz', 'social_links']);
  for (const step of ONBOARDING_STEPS) {
    assert.ok(step.title.trim().length > 4);
    assert.ok(step.description.trim().length > 20);
  }
});

test('computeSpeechBubbleLayout positions top-bar targets below and mobile bottom nav above without clipping', () => {
  const topLinksLayout = computeSpeechBubbleLayout({
    stepId: 'social_links',
    targetRect: { top: 68, left: 310, width: 52, height: 44, right: 362, bottom: 112 },
    viewportWidth: 375,
    viewportHeight: 740,
    bubbleHeight: 190,
  });
  assert.equal(topLinksLayout.placement, 'below');
  assert.ok(topLinksLayout.top >= 112);
  assert.ok(topLinksLayout.left >= 12);
  assert.ok(topLinksLayout.left + topLinksLayout.width <= 375 - 12);
  assert.ok(topLinksLayout.arrowOffsetX >= 26 && topLinksLayout.arrowOffsetX <= topLinksLayout.width - 26);

  const mobileSectionsLayout = computeSpeechBubbleLayout({
    stepId: 'sections',
    targetRect: { top: 670, left: 12, width: 351, height: 56, right: 363, bottom: 726 },
    viewportWidth: 375,
    viewportHeight: 740,
    bubbleHeight: 190,
  });
  assert.equal(mobileSectionsLayout.placement, 'above');
  assert.ok(mobileSectionsLayout.top + 190 <= 670);
  assert.ok(mobileSectionsLayout.top >= 12);
});
