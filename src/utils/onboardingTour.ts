export const ONBOARDING_STORAGE_KEY = 'chem3_onboarding_tour_done_v1';

export type OnboardingStepId = 'flip' | 'sections' | 'chapters_quiz' | 'social_links';

export interface OnboardingStepDefinition {
  id: OnboardingStepId;
  title: string;
  description: string;
}

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export type BubblePlacement = 'above' | 'below' | 'bottom-stage';

export interface SpeechBubbleLayout {
  left: number;
  top: number;
  width: number;
  placement: BubblePlacement;
  arrowOffsetX: number;
}

export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
  {
    id: 'flip',
    title: 'طريقة تقليب صفحات الملزمة',
    description:
      'اسحب الصفحة بإصبعك نحو اليمين للانتقال إلى الصفحة التالية، ونحو اليسار للرجوع إلى السابقة، أو اختر رقم الصفحة مباشرة من القائمة بالأسفل.',
  },
  {
    id: 'sections',
    title: 'أقسام التطبيق الرئيسية',
    description:
      'تنقّل من هنا بين «الملزمة» لقراءة الصفحات، و«مسائل» لحاسبات الفصول، و«كلاميات» (قريباً)، و«التحكم» للوضع الليلي والثيمات وملء الشاشة.',
  },
  {
    id: 'chapters_quiz',
    title: 'فهرس الفصول واختبر معلوماتك',
    description:
      'اضغط على «أختبر معلوماتك» لفتح فهرس فصول الملزمة من صفحة الغلاف، أو عرض الأسئلة الوزارية والاختبار التفاعلي لكل صفحة.',
  },
  {
    id: 'social_links',
    title: 'صفحات التواصل والإشعارات أعلاه',
    description:
      'اضغط على أيقونة الدردشة 💬 لمتابعة إشعارات وتبليغات الأستاذ، وعلى أيقونات التواصل الظاهرة في الأعلى لفتح القنوات والصفحات المرتبطة.',
  },
] as const;

interface MinimalStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function resolveStorage(explicit?: MinimalStorage | null): MinimalStorage | null {
  if (explicit) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasCompletedOnboardingTour(storage?: MinimalStorage | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingTourCompleted(storage?: MinimalStorage | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore restricted storage environments (e.g. private mode quotas)
  }
}

function clampNumber(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, val));
}

export function computeSpeechBubbleLayout(params: {
  stepId: OnboardingStepId;
  targetRect: TourRect | null;
  viewportWidth: number;
  viewportHeight: number;
  bubbleHeight?: number;
}): SpeechBubbleLayout {
  const { stepId, targetRect, viewportWidth, viewportHeight, bubbleHeight = 200 } = params;
  const edgeMargin = 12;
  const bubbleWidth = Math.round(
    clampNumber(viewportWidth - edgeMargin * 2, 240, 348)
  );
  const clampedHeight = Math.min(bubbleHeight, Math.max(140, viewportHeight - edgeMargin * 2));

  if (stepId === 'flip' || !targetRect) {
    const left = Math.round(Math.max(edgeMargin, (viewportWidth - bubbleWidth) / 2));
    const bottomClearance = viewportWidth < 768 ? 124 : 76;
    const top = Math.round(
      clampNumber(
        viewportHeight - clampedHeight - bottomClearance,
        edgeMargin,
        viewportHeight - clampedHeight - edgeMargin
      )
    );
    return {
      left,
      top,
      width: bubbleWidth,
      placement: 'bottom-stage',
      arrowOffsetX: Math.round(bubbleWidth / 2),
    };
  }

  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;
  const gap = 26;

  const placeAbove = targetCenterY > viewportHeight * 0.55;
  const placement: BubblePlacement = placeAbove ? 'above' : 'below';

  const rawTop = placeAbove
    ? targetRect.top - clampedHeight - gap
    : targetRect.bottom + gap;

  const top = Math.round(
    clampNumber(rawTop, edgeMargin, viewportHeight - clampedHeight - edgeMargin)
  );

  const left = Math.round(
    clampNumber(
      targetCenterX - bubbleWidth / 2,
      edgeMargin,
      viewportWidth - bubbleWidth - edgeMargin
    )
  );

  const arrowOffsetX = Math.round(
    clampNumber(targetCenterX - left, 26, bubbleWidth - 26)
  );

  return {
    left,
    top,
    width: bubbleWidth,
    placement,
    arrowOffsetX,
  };
}
