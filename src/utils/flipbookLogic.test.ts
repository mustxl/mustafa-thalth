import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLIPBOOK_MAX_PAGE,
  FLIPBOOK_MIN_PAGE,
  clampFlipbookPage,
  computeRtlFlipDrag,
  getNextFlipPage,
  getPrevFlipPage,
  getRtlSpreadPages,
} from './flipbookLogic';

test('clampFlipbookPage constrains values cleanly between cover page 1 and 146', () => {
  assert.equal(clampFlipbookPage(0), FLIPBOOK_MIN_PAGE);
  assert.equal(clampFlipbookPage(-5), FLIPBOOK_MIN_PAGE);
  assert.equal(clampFlipbookPage(1), 1);
  assert.equal(clampFlipbookPage(74.8), 74);
  assert.equal(clampFlipbookPage(999), FLIPBOOK_MAX_PAGE);
  assert.equal(clampFlipbookPage(Number.NaN), FLIPBOOK_MIN_PAGE);
});

test('getRtlSpreadPages keeps cover page 1 solo and pairs 2-3, 4-5, ..., 146 solo', () => {
  assert.deepEqual(getRtlSpreadPages(1, 'spread'), {
    rightPage: 1,
    leftPage: null,
    isCoverOnly: true,
  });
  assert.deepEqual(getRtlSpreadPages(2, 'spread'), {
    rightPage: 2,
    leftPage: 3,
    isCoverOnly: false,
  });
  assert.deepEqual(getRtlSpreadPages(3, 'spread'), {
    rightPage: 2,
    leftPage: 3,
    isCoverOnly: false,
  });
  assert.deepEqual(getRtlSpreadPages(146, 'spread'), {
    rightPage: 146,
    leftPage: null,
    isCoverOnly: false,
  });
  assert.deepEqual(getRtlSpreadPages(5, 'single'), {
    rightPage: 5,
    leftPage: null,
    isCoverOnly: false,
  });
});

test('getNextFlipPage and getPrevFlipPage step accurately in single and spread modes', () => {
  assert.equal(getNextFlipPage(1, 'spread'), 2);
  assert.equal(getNextFlipPage(2, 'spread'), 4);
  assert.equal(getNextFlipPage(3, 'spread'), 4);
  assert.equal(getNextFlipPage(144, 'spread'), 146);
  assert.equal(getNextFlipPage(146, 'spread'), 146);

  assert.equal(getPrevFlipPage(146, 'spread'), 144);
  assert.equal(getPrevFlipPage(4, 'spread'), 2);
  assert.equal(getPrevFlipPage(2, 'spread'), 1);
  assert.equal(getPrevFlipPage(1, 'spread'), 1);

  assert.equal(getNextFlipPage(1, 'single'), 2);
  assert.equal(getPrevFlipPage(2, 'single'), 1);
});

test('computeRtlFlipDrag calculates direction and 0..180 degree flip angles safely', () => {
  const nextDrag = computeRtlFlipDrag(165, 600, true, true);
  assert.equal(nextDrag.direction, 'next');
  assert.ok(nextDrag.progress > 0.45 && nextDrag.progress <= 0.55);
  assert.ok(nextDrag.angleDeg > 80 && nextDrag.angleDeg < 100);

  const prevDrag = computeRtlFlipDrag(-200, 600, true, true);
  assert.equal(prevDrag.direction, 'prev');
  assert.ok(prevDrag.progress > 0.5);

  const blockedPrev = computeRtlFlipDrag(-200, 600, true, false);
  assert.equal(blockedPrev.direction, null);
  assert.equal(blockedPrev.angleDeg, 0);
});
