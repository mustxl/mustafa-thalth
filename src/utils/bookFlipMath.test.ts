import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBookFlipDrag,
  computeCylindricalPageCurl,
} from './bookFlipMath';

test('computeBookFlipDrag maps left-to-right finger drag to 0..178 deg forward page curl', () => {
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
    dx: 190, // 190 / (500 * 0.76 = 380) = 0.5
    elapsedMs: 300,
    stageWidth: 500,
    direction: 1,
    canTurn: true,
  });
  assert.equal(mid.progress, 0.5);
  assert.equal(mid.angleDeg, 89);
  assert.equal(mid.shouldCommit, true);
});

test('computeBookFlipDrag maps right-to-left finger drag to 174..0 deg backward page return', () => {
  const halfBack = computeBookFlipDrag({
    dx: -190,
    elapsedMs: 300,
    stageWidth: 500,
    direction: -1,
    canTurn: true,
  });
  assert.equal(halfBack.progress, 0.5);
  assert.equal(halfBack.angleDeg, 87);
  assert.equal(halfBack.shouldCommit, true);
});

test('computeBookFlipDrag commits on fast flicks even after thumb pause, cancels on pull-back, and resists at boundaries', () => {
  const flick = computeBookFlipDrag({
    dx: 36,
    elapsedMs: 60, // 0.60 px/ms >= 0.30
    stageWidth: 600,
    direction: 1,
    canTurn: true,
  });
  assert.equal(flick.shouldCommit, true);

  // Thumb rests for 500ms before giving a quick 30px flick
  const pauseThenFlick = computeBookFlipDrag({
    dx: 30,
    elapsedMs: 550,
    stageWidth: 600,
    direction: 1,
    canTurn: true,
    recentVelocityPxPerMs: 0.48,
  });
  assert.equal(pauseThenFlick.shouldCommit, true);

  // User starts swiping forward then pulls back before releasing
  const pullBackCancel = computeBookFlipDrag({
    dx: 85,
    elapsedMs: 280,
    stageWidth: 600,
    direction: 1,
    canTurn: true,
    recentVelocityPxPerMs: -0.35,
  });
  assert.equal(pullBackCancel.shouldCommit, false);

  const slowTiny = computeBookFlipDrag({
    dx: 20,
    elapsedMs: 350,
    stageWidth: 600,
    direction: 1,
    canTurn: true,
    recentVelocityPxPerMs: 0.05,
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

test('computeCylindricalPageCurl curls outer edge into a 3D cylinder with sheen before flipping flat to 180 deg', () => {
  const flatStart = computeCylindricalPageCurl(0, 12);
  assert.equal(flatStart.strips.length, 12);
  assert.equal(flatStart.spineAngleDeg, 0);
  assert.equal(flatStart.strips[0].worldAngleDeg, 0);
  assert.equal(flatStart.strips[11].worldAngleDeg, 0);
  assert.equal(flatStart.underShadowOpacity, 0);

  // Early curl: spine still flat (0 deg) while outer free edge curls > 180 deg into a cylinder
  const edgeCurl = computeCylindricalPageCurl(0.22, 12);
  assert.equal(edgeCurl.spineAngleDeg, 0);
  assert.ok(edgeCurl.strips[0].worldAngleDeg < 5);
  assert.ok(edgeCurl.strips[11].worldAngleDeg > 185);
  const maxSheen = Math.max(
    ...edgeCurl.strips.map((s) => Math.max(s.frontSheen, s.backSheen))
  );
  assert.ok(maxSheen > 0.45);
  assert.ok(edgeCurl.underShadowOpacity > 0.1);

  // Mid sweep: cylinder moves across page while spine lifts and sheen remains active
  const midSweep = computeCylindricalPageCurl(0.55, 12);
  assert.ok(midSweep.spineAngleDeg > 40 && midSweep.spineAngleDeg < 130);
  assert.ok(midSweep.peelStartU < 0.1);

  // End settle: page flips cleanly flat to 180 deg across all strips
  const flippedEnd = computeCylindricalPageCurl(1, 12);
  assert.equal(flippedEnd.spineAngleDeg, 180);
  assert.equal(flippedEnd.curlWrapDeg, 0);
  assert.equal(flippedEnd.strips[0].worldAngleDeg, 180);
  assert.equal(flippedEnd.strips[11].worldAngleDeg, 180);
  assert.ok(flippedEnd.underShadowOpacity < 0.001);
});

test('computeCylindricalPageCurl supports lightweight 8-strip mobile cylinder cleanly', () => {
  const curl = computeCylindricalPageCurl(0.28, 8);
  assert.equal(curl.strips.length, 8);
  assert.ok(curl.strips[0].worldAngleDeg <= 10);
  assert.ok(curl.strips[7].worldAngleDeg > 190);
  assert.ok(curl.underShadowOpacity > 0.15);

  const settled = computeCylindricalPageCurl(1, 8);
  assert.equal(settled.spineAngleDeg, 180);
  assert.equal(settled.curlWrapDeg, 0);
  assert.equal(settled.strips[7].worldAngleDeg, 180);
});

