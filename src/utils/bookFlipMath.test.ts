import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBookFlipDrag } from './bookFlipMath';

test('computeBookFlipDrag maps left-to-right finger drag to 0..180 deg forward page curl', () => {
  const start = computeBookFlipDrag({
    dx: 0,
    elapsedMs: 100,
    stageWidth: 500,
    direction: 1,
    canTurn: true,
  });
  assert.equal(start.progress, 0);
  assert.equal(start.angleDeg, 0);
  assert.equal(start.shouldCommit, false);

  const mid = computeBookFlipDrag({
    dx: 180, // 180 / (500 * 0.72 = 360) = 0.5
    elapsedMs: 300,
    stageWidth: 500,
    direction: 1,
    canTurn: true,
  });
  assert.equal(mid.progress, 0.5);
  assert.equal(mid.angleDeg, 88);
  assert.equal(mid.shouldCommit, true);
});

test('computeBookFlipDrag maps right-to-left finger drag to 180..0 deg backward page return', () => {
  const halfBack = computeBookFlipDrag({
    dx: -180,
    elapsedMs: 300,
    stageWidth: 500,
    direction: -1,
    canTurn: true,
  });
  assert.equal(halfBack.progress, 0.5);
  assert.equal(halfBack.angleDeg, 88);
  assert.equal(halfBack.shouldCommit, true);
});

test('computeBookFlipDrag commits on fast flicks even for short drag distance, and resists at boundaries', () => {
  const flick = computeBookFlipDrag({
    dx: 40,
    elapsedMs: 60, // 0.66 px/ms >= 0.35
    stageWidth: 600,
    direction: 1,
    canTurn: true,
  });
  assert.equal(flick.shouldCommit, true);

  const slowTiny = computeBookFlipDrag({
    dx: 20,
    elapsedMs: 350,
    stageWidth: 600,
    direction: 1,
    canTurn: true,
  });
  assert.equal(slowTiny.shouldCommit, false);

  const blocked = computeBookFlipDrag({
    dx: -200,
    elapsedMs: 120,
    stageWidth: 500,
    direction: -1,
    canTurn: false,
  });
  assert.equal(blocked.shouldCommit, false);
  assert.ok(Math.abs(blocked.angleDeg) <= 10);
});
