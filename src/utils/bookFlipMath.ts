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

export interface CylindricalStripPose {
  index: number;
  worldAngleDeg: number;
  deltaAngleDeg: number;
  frontSheen: number;
  frontShade: number;
  backSheen: number;
  backShade: number;
}

export interface CylindricalCurlFrame {
  progress: number;
  spineAngleDeg: number;
  curlWrapDeg: number;
  peelStartU: number;
  underShadowOpacity: number;
  underShadowOffsetPct: number;
  strips: CylindricalStripPose[];
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const p = clamp01((x - edge0) / (edge1 - edge0));
  return p * p * (3 - 2 * p);
}

function gaussianBand(x: number, center: number, width: number): number {
  const z = (x - center) / width;
  return Math.exp(-z * z);
}

/**
 * Computes per-strip 3D angles, cylindrical curl shading, and specular sheen highlights
 * for a flexible page turning around a right-edge RTL spine.
 *
 * - Early progress (0..0.3): free left edge peels up and wraps up to ~235° into a 3D cylinder.
 * - Mid progress (0.3..0.7): the cylindrical roll sweeps across the page with bright specular sheen.
 * - Late progress (0.7..1.0): the sheet swings past 90°..180° and unrolls flat on the flipped side.
 */
export function computeCylindricalPageCurl(
  rawProgress: number,
  numStrips = 12
): CylindricalCurlFrame {
  const count = Math.max(4, Math.round(numStrips));
  const t = clamp01(rawProgress);

  // Spine remains pinned initially while the outer edge rolls into a cylinder, then flips over
  const spineAngleDeg = 180 * smoothstep(0.22, 0.98, t);

  // Peel front sweeps from outer left edge (u=0.95) inward toward spine (u=0.04)
  const peelStartU = 0.95 - 0.91 * smoothstep(0.0, 0.54, t);

  // Cylindrical wrap arc peaks at ~235 deg then uncurls cleanly as sheet lands at 180 deg
  const curlEnvelope = smoothstep(0.0, 0.2, t) * (1 - smoothstep(0.58, 0.98, t));
  const curlWrapDeg = 235 * curlEnvelope;

  const strips: CylindricalStripPose[] = [];
  let prevWorldAngle = 0;

  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    let worldAngleDeg = spineAngleDeg;

    if (u > peelStartU && curlWrapDeg > 0.01) {
      const s = clamp01((u - peelStartU) / Math.max(0.05, 1 - peelStartU));
      // Exponent 1.12 keeps peel tangent smooth while wrapping outer edge tightly into a cylinder
      worldAngleDeg += curlWrapDeg * Math.pow(s, 1.12);
    }

    const deltaAngleDeg = worldAngleDeg - prevWorldAngle;
    prevWorldAngle = worldAngleDeg;

    // Front specular sheen peeks where curved front catches overhead/viewer light (~42 deg)
    const frontSheen =
      curlEnvelope > 0.01 ? 0.72 * curlEnvelope * gaussianBand(worldAngleDeg, 42, 24) : 0;

    // Gentle shadow before lifting and as front tilts past 65 deg
    const frontShade =
      curlEnvelope > 0.01
        ? Math.min(0.42, 0.32 * smoothstep(48, 95, worldAngleDeg) * curlEnvelope)
        : 0;

    // Back-face glossy cylinder highlight peaks on the outward crest of the rolled tube (~142 deg)
    const backSheen =
      curlEnvelope > 0.01 ? 0.85 * curlEnvelope * gaussianBand(worldAngleDeg, 142, 22) : 0;

    // Cylinder depth shading on the rim (~92 deg) and inner underside (>178 deg)
    const rimShade = 0.24 * gaussianBand(worldAngleDeg, 96, 16);
    const innerTubeShade = 0.36 * smoothstep(172, 238, worldAngleDeg);
    const backShade = curlEnvelope > 0.01 ? Math.min(0.45, (rimShade + innerTubeShade) * curlEnvelope) : 0;

    strips.push({
      index: i,
      worldAngleDeg,
      deltaAngleDeg,
      frontSheen,
      frontShade,
      backSheen,
      backShade,
    });
  }

  const underShadowOpacity = 0.34 * Math.sin(Math.PI * t) * (1 - 0.3 * smoothstep(0.75, 1, t));
  // Moves shadow from left edge (-42%) across center toward right spine (+38%)
  const underShadowOffsetPct = -42 + 80 * smoothstep(0.05, 0.92, t);

  return {
    progress: t,
    spineAngleDeg,
    curlWrapDeg,
    peelStartU,
    underShadowOpacity,
    underShadowOffsetPct,
    strips,
  };
}
