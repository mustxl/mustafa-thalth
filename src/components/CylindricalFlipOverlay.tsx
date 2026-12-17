import React, { useCallback, useLayoutEffect, useRef } from 'react';
import type { MotionValue } from 'motion/react';
import { computeCylindricalPageCurl } from '../utils/bookFlipMath';

const CURL_STRIP_COUNT = 8;

interface CylindricalFlipOverlayProps {
  turnId: number;
  imgSrc: string;
  perspectiveOriginY: number;
  flipAngle: MotionValue<number>;
}

export const CylindricalFlipOverlay: React.FC<CylindricalFlipOverlayProps> = React.memo(
  ({ turnId, imgSrc, perspectiveOriginY, flipAngle }) => {
    const underShadowRef = useRef<HTMLDivElement | null>(null);
    const stripRefs = useRef<(HTMLDivElement | null)[]>([]);
    const frontFaceRefs = useRef<(HTMLDivElement | null)[]>([]);
    const backFaceRefs = useRef<(HTMLDivElement | null)[]>([]);
    const frontSheenRefs = useRef<(HTMLDivElement | null)[]>([]);
    const frontShadeRefs = useRef<(HTMLDivElement | null)[]>([]);
    const backSheenRefs = useRef<(HTMLDivElement | null)[]>([]);
    const backShadeRefs = useRef<(HTMLDivElement | null)[]>([]);

    // CSSOM write-skip caches prevent dirtying unchanged strip styles on every vsync
    const lastSheetOpacityRef = useRef<number>(-1);
    const lastUnderOpacityRef = useRef<number>(-1);
    const lastUnderOffsetRef = useRef<number>(Number.NaN);
    const lastAnglesRef = useRef<number[]>(Array(CURL_STRIP_COUNT).fill(Number.NaN));
    const lastFrontSheenRef = useRef<number[]>(Array(CURL_STRIP_COUNT).fill(-1));
    const lastFrontShadeRef = useRef<number[]>(Array(CURL_STRIP_COUNT).fill(-1));
    const lastBackSheenRef = useRef<number[]>(Array(CURL_STRIP_COUNT).fill(-1));
    const lastBackShadeRef = useRef<number[]>(Array(CURL_STRIP_COUNT).fill(-1));

    const applyCurlToDom = useCallback((angleDeg: number) => {
      const rawT = Math.max(0, Math.min(1, angleDeg / 180));
      const frame = computeCylindricalPageCurl(rawT, CURL_STRIP_COUNT);

      const fadeStart = 0.86;
      const edgeFade =
        rawT <= fadeStart
          ? 1
          : Math.max(0, 1 - Math.pow((rawT - fadeStart) / (1 - fadeStart), 1.4));

      const shouldUpdateLeafOpacity = Math.abs(edgeFade - lastSheetOpacityRef.current) > 0.004;
      if (shouldUpdateLeafOpacity) {
        lastSheetOpacityRef.current = edgeFade;
      }

      if (underShadowRef.current) {
        if (Math.abs(frame.underShadowOpacity - lastUnderOpacityRef.current) > 0.004) {
          lastUnderOpacityRef.current = frame.underShadowOpacity;
          underShadowRef.current.style.opacity = frame.underShadowOpacity.toFixed(3);
        }
        if (
          Number.isNaN(lastUnderOffsetRef.current) ||
          Math.abs(frame.underShadowOffsetPct - lastUnderOffsetRef.current) > 0.05
        ) {
          lastUnderOffsetRef.current = frame.underShadowOffsetPct;
          underShadowRef.current.style.transform = `translate3d(${frame.underShadowOffsetPct.toFixed(2)}%, 0, 0)`;
        }
      }

      const leafOpacityStr = edgeFade >= 0.998 ? '' : edgeFade.toFixed(3);

      for (let i = 0; i < frame.strips.length; i++) {
        const strip = frame.strips[i];
        const stripEl = stripRefs.current[i];
        const angle = i === 0 ? frame.spineAngleDeg : strip.deltaAngleDeg;
        if (
          stripEl &&
          (Number.isNaN(lastAnglesRef.current[i]) || Math.abs(angle - lastAnglesRef.current[i]) > 0.03)
        ) {
          lastAnglesRef.current[i] = angle;
          stripEl.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
        }

        if (shouldUpdateLeafOpacity) {
          const fFace = frontFaceRefs.current[i];
          if (fFace) fFace.style.opacity = leafOpacityStr;
          const bFace = backFaceRefs.current[i];
          if (bFace) bFace.style.opacity = leafOpacityStr;
        }

        const fSheenEl = frontSheenRefs.current[i];
        if (fSheenEl && Math.abs(strip.frontSheen - lastFrontSheenRef.current[i]) > 0.004) {
          lastFrontSheenRef.current[i] = strip.frontSheen;
          fSheenEl.style.opacity = strip.frontSheen.toFixed(3);
        }

        const fShadeEl = frontShadeRefs.current[i];
        if (fShadeEl && Math.abs(strip.frontShade - lastFrontShadeRef.current[i]) > 0.004) {
          lastFrontShadeRef.current[i] = strip.frontShade;
          fShadeEl.style.opacity = strip.frontShade.toFixed(3);
        }

        const bSheenEl = backSheenRefs.current[i];
        if (bSheenEl && Math.abs(strip.backSheen - lastBackSheenRef.current[i]) > 0.004) {
          lastBackSheenRef.current[i] = strip.backSheen;
          bSheenEl.style.opacity = strip.backSheen.toFixed(3);
        }

        const bShadeEl = backShadeRefs.current[i];
        if (bShadeEl && Math.abs(strip.backShade - lastBackShadeRef.current[i]) > 0.004) {
          lastBackShadeRef.current[i] = strip.backShade;
          bShadeEl.style.opacity = strip.backShade.toFixed(3);
        }
      }
    }, []);

    useLayoutEffect(() => {
      // Reset caches whenever a new turn begins
      lastSheetOpacityRef.current = -1;
      lastUnderOpacityRef.current = -1;
      lastUnderOffsetRef.current = Number.NaN;
      lastAnglesRef.current.fill(Number.NaN);
      lastFrontSheenRef.current.fill(-1);
      lastFrontShadeRef.current.fill(-1);
      lastBackSheenRef.current.fill(-1);
      lastBackShadeRef.current.fill(-1);

      applyCurlToDom(flipAngle.get());

      const unsub = flipAngle.on('change', (latest) => {
        applyCurlToDom(latest);
      });

      return () => {
        unsub();
      };
    }, [turnId, applyCurlToDom, flipAngle]);

    const renderStrip = (index: number): React.ReactNode => {
      if (index >= CURL_STRIP_COUNT) return null;
      const sliceFromLeft = CURL_STRIP_COUNT - 1 - index;
      const isRootStrip = index === 0;
      return (
        <div
          key={`curl-strip-${index}`}
          ref={(el) => {
            stripRefs.current[index] = el;
          }}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: isRootStrip ? 0 : '100%',
            width: isRootStrip ? `${(100 / CURL_STRIP_COUNT).toFixed(4)}%` : '100%',
            transformOrigin: 'right center',
            WebkitTransformOrigin: 'right center',
            transformStyle: 'preserve-3d',
            WebkitTransformStyle: 'preserve-3d',
            willChange: 'transform',
          }}
          className="pointer-events-none"
        >
          {/* Front Printed Slice (leaf node: sibling of nested child strip so opacity never flattens 3D) */}
          <div
            ref={(el) => {
              frontFaceRefs.current[index] = el;
            }}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '-0.5px',
              right: '-0.5px',
              transform: 'translateZ(0.1px)',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
            }}
            className="overflow-hidden bg-white"
          >
            <img
              src={imgSrc}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="sync"
              draggable={false}
              style={{
                position: 'absolute',
                top: 0,
                left: `${-sliceFromLeft * 100}%`,
                width: `${CURL_STRIP_COUNT * 100}%`,
                maxWidth: 'none',
                height: '100%',
                objectFit: 'contain',
              }}
              className="pointer-events-none select-none"
            />
            <div
              ref={(el) => {
                frontSheenRefs.current[index] = el;
              }}
              style={{
                opacity: 0,
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.92) 50%, rgba(255,255,255,0.45) 100%)',
              }}
              className="pointer-events-none absolute inset-0"
            />
            <div
              ref={(el) => {
                frontShadeRefs.current[index] = el;
              }}
              style={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 bg-slate-900"
            />
          </div>

          {/* Rolled Paper Back Face */}
          <div
            ref={(el) => {
              backFaceRefs.current[index] = el;
            }}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '-0.5px',
              right: '-0.5px',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg) translateZ(0.1px)',
              background:
                'linear-gradient(90deg, #eef2f7 0%, #f8fafc 48%, #e2e8f0 100%)',
            }}
            className="overflow-hidden"
          >
            <div
              ref={(el) => {
                backSheenRefs.current[index] = el;
              }}
              style={{
                opacity: 0,
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0.98) 50%, rgba(255,255,255,0.6) 100%)',
              }}
              className="pointer-events-none absolute inset-0"
            />
            <div
              ref={(el) => {
                backShadeRefs.current[index] = el;
              }}
              style={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 bg-slate-900"
            />
          </div>

          {renderStrip(index + 1)}
        </div>
      );
    };

    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] overflow-hidden rounded-[inherit]"
        >
          <div
            ref={underShadowRef}
            style={{
              opacity: 0,
              background:
                'linear-gradient(90deg, transparent 0%, rgba(15,23,42,0.52) 44%, rgba(15,23,42,0.18) 70%, transparent 100%)',
              willChange: 'transform, opacity',
            }}
            className="pointer-events-none absolute inset-y-0 -inset-x-[18%]"
          />
        </div>

        {/* Camera wrapper without preserve-3d keeps the projected 3D cylinder strictly above underPage (z-[2]) */}
        <div
          key={`cylinder-${turnId}`}
          data-testid="malzama-3d-flip-sheet"
          aria-hidden="true"
          style={{
            perspective: '1450px',
            WebkitPerspective: '1450px',
            perspectiveOrigin: `50% ${perspectiveOriginY.toFixed(1)}%`,
            WebkitPerspectiveOrigin: `50% ${perspectiveOriginY.toFixed(1)}%`,
          }}
          className="pointer-events-none absolute inset-0 z-[15]"
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              transformStyle: 'preserve-3d',
              WebkitTransformStyle: 'preserve-3d',
            }}
            className="pointer-events-none"
          >
            {renderStrip(0)}
          </div>
        </div>
      </>
    );
  }
);

