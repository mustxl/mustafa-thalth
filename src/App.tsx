import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { BookOpen, FileText } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { HeaderNav, type AppTab, type BottomNavPhase } from './components/HeaderNav';
import type { LabTool } from './components/LabsView';
import { AuthGateView } from './components/AuthGateView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useOnlineStatus } from './hooks/useOnlineStatus';

const ChaptersView = lazy(() =>
  import('./components/ChaptersView').then((mod) => ({ default: mod.ChaptersView }))
);
const LabsView = lazy(() =>
  import('./components/LabsView').then((mod) => ({ default: mod.LabsView }))
);
const ControlPanelView = lazy(() =>
  import('./components/ControlPanelView').then((mod) => ({ default: mod.ControlPanelView }))
);
const OnboardingTour = lazy(() =>
  import('./components/OnboardingTour').then((mod) => ({ default: mod.OnboardingTour }))
);
const UnlockCodeModal = lazy(() =>
  import('./components/UnlockCodeModal').then((mod) => ({ default: mod.UnlockCodeModal }))
);
import {
  hasCompletedOnboardingTour,
  markOnboardingTourCompleted,
} from './utils/onboardingTour';
import type { User } from 'firebase/auth';
import {
  signOutUser,
  subscribeToAnnouncements,
  subscribeToAuth,
  subscribeToControlLinks,
  verifyAndBindStudentAccess,
} from './firebase';
import {
  captureAccessCodeFromUrl,
  clearSkippedCodeForUid,
  getOrCreateDeviceId,
  hasSkippedCodeForUid,
  markSkippedCodeForUid,
  setPendingSessionCode,
} from './utils/accessCodes';
import {
  clearVerifiedOfflineGrant,
  hasVerifiedOfflineGrant,
  saveVerifiedOfflineGrant,
} from './utils/offlineMalzama';
import {
  loadProgressFromStorage,
  saveProgressToStorage,
  resetMalzamaPageAnswers,
  type ColorThemeId,
  type StudyProgressState,
} from './utils/progressStorage';
import {
  loadControlLinksCache,
  saveControlLinksCache,
  type ControlLinkSlot,
} from './utils/controlLinks';
import {
  countUnreadAnnouncements,
  getLatestAnnouncementMs,
  loadAnnouncementsCache,
  loadLastSeenAnnouncementMs,
  saveAnnouncementsCache,
  saveLastSeenAnnouncementMs,
  type ChannelAnnouncement,
} from './utils/announcements';

const AMBIENT_MESH_STYLES: Record<
  ColorThemeId,
  { canvas: string; blob1: string; blob2: string; blob3: string }
> = {
  sky: {
    canvas:
      'from-sky-100/95 via-slate-50 to-teal-50/90 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950',
    blob1: 'bg-sky-300/35 dark:bg-sky-600/20',
    blob2: 'bg-teal-200/35 dark:bg-teal-500/15',
    blob3: 'bg-indigo-200/30 dark:bg-indigo-600/15',
  },
  pink: {
    canvas:
      'from-rose-100/95 via-pink-50 to-fuchsia-50/90 dark:from-slate-950 dark:via-[#1b0f18] dark:to-rose-950',
    blob1: 'bg-pink-300/40 dark:bg-pink-600/22',
    blob2: 'bg-rose-200/40 dark:bg-rose-500/18',
    blob3: 'bg-fuchsia-200/30 dark:bg-fuchsia-600/15',
  },
  emerald: {
    canvas:
      'from-emerald-100/95 via-slate-50 to-teal-50/90 dark:from-slate-950 dark:via-[#0a1914] dark:to-emerald-950',
    blob1: 'bg-emerald-300/35 dark:bg-emerald-600/20',
    blob2: 'bg-teal-200/35 dark:bg-teal-500/16',
    blob3: 'bg-lime-200/25 dark:bg-teal-700/15',
  },
  liquid: {
    canvas:
      'from-[#eef4ff] via-[#f5ecff] to-[#fff0f7] dark:from-[#080a1a] dark:via-[#150e2b] dark:to-[#1e102b]',
    blob1: 'bg-sky-300/55 dark:bg-indigo-500/35',
    blob2: 'bg-violet-300/50 dark:bg-purple-500/32',
    blob3: 'bg-rose-300/45 dark:bg-fuchsia-500/28',
  },
};

export default function App() {
  const isOnline = useOnlineStatus();
  const [progress, setProgress] = useState<StudyProgressState>(() => loadProgressFromStorage());
  const [activeTab, setActiveTab] = useState<AppTab>('chapters');
  const [visitedTabs, setVisitedTabs] = useState<Record<AppTab, boolean>>({
    chapters: true,
    labs: false,
    kalamiyat: false,
    control: false,
  });
  const [labTool, setLabTool] = useState<LabTool>('atomic');
  const [isMalzamaFullscreen, setIsMalzamaFullscreen] = useState<boolean>(false);
  const [controlLinks, setControlLinks] = useState<ControlLinkSlot[]>(() => loadControlLinksCache());
  const [announcements, setAnnouncements] = useState<ChannelAnnouncement[]>(() =>
    loadAnnouncementsCache()
  );
  const [announcementsLoading, setAnnouncementsLoading] = useState<boolean>(
    () => loadAnnouncementsCache().length === 0
  );
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);
  const [announcementsRetryNonce, setAnnouncementsRetryNonce] = useState<number>(0);
  const [lastSeenAnnouncementMs, setLastSeenAnnouncementMs] = useState<number>(() =>
    loadLastSeenAnnouncementMs()
  );
  const [controlAuthToken, setControlAuthToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [pendingAccessCode, setPendingAccessCode] = useState<string | null>(() =>
    captureAccessCodeFromUrl()
  );
  const pendingAccessCodeRef = useRef<string | null>(pendingAccessCode);
  pendingAccessCodeRef.current = pendingAccessCode;
  const [accessState, setAccessState] = useState<
    'idle' | 'checking' | 'granted' | 'limited' | 'denied'
  >('idle');
  const [accessErrorMessage, setAccessErrorMessage] = useState<string | null>(null);
  const [accessVerifyNonce, setAccessVerifyNonce] = useState<number>(0);
  const [unlockModalState, setUnlockModalState] = useState<{
    title: string;
    pendingTab?: AppTab;
  } | null>(null);
  const [chaptersBottomNavPhase, setChaptersBottomNavPhase] =
    useState<BottomNavPhase>('visible');
  const [bottomNavInteractionNonce, setBottomNavInteractionNonce] = useState<number>(0);
  const [isChaptersModalOpen, setIsChaptersModalOpen] = useState<boolean>(false);
  const [showOnboardingTour, setShowOnboardingTour] = useState<boolean>(
    () => !hasCompletedOnboardingTour()
  );

  useEffect(() => {
    const unsubAuth = subscribeToAuth((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setControlAuthToken(null);
        setIsMalzamaFullscreen(false);
        setAccessState('idle');
        setAccessErrorMessage(null);
        setUnlockModalState(null);
        setActiveTab('chapters');
        clearSkippedCodeForUid();
        clearVerifiedOfflineGrant();
        setPendingSessionCode(null);
        const recaptured = captureAccessCodeFromUrl();
        pendingAccessCodeRef.current = recaptured;
        setPendingAccessCode(recaptured);
      }
    });
    return () => {
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let cancelled = false;
    setAccessState('checking');
    setAccessErrorMessage(null);
    const codeForAttempt = pendingAccessCodeRef.current;

    const runVerification = async () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine === false &&
        !codeForAttempt &&
        hasVerifiedOfflineGrant(firebaseUser.uid, deviceId)
      ) {
        setAccessState('granted');
        setAccessErrorMessage(null);
        return;
      }
      try {
        const result = await verifyAndBindStudentAccess(firebaseUser, codeForAttempt, deviceId);
        if (cancelled) return;
        if (result.ok) {
          clearSkippedCodeForUid();
          saveVerifiedOfflineGrant(firebaseUser.uid, deviceId);
          setAccessState('granted');
          setAccessErrorMessage(null);
          pendingAccessCodeRef.current = null;
          setPendingAccessCode(null);
          if (typeof window !== 'undefined' && window.location.search.includes('code=')) {
            try {
              const cleanUrl = new URL(window.location.href);
              cleanUrl.searchParams.delete('code');
              window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
            } catch {
              // Ignore history API restrictions
            }
          }
        } else if (
          result.reason === 'code_required' &&
          !codeForAttempt &&
          hasSkippedCodeForUid(firebaseUser.uid)
        ) {
          setAccessState('limited');
          setAccessErrorMessage(null);
        } else {
          setAccessState('denied');
          setAccessErrorMessage(result.message);
        }
      } catch {
        if (cancelled) return;
        if (
          typeof navigator !== 'undefined' &&
          navigator.onLine === false &&
          !codeForAttempt &&
          hasVerifiedOfflineGrant(firebaseUser.uid, deviceId)
        ) {
          setAccessState('granted');
          setAccessErrorMessage(null);
          return;
        }
        setAccessState('denied');
        setAccessErrorMessage('تعذر التحقق من رمز التفعيل حالياً. تحقق من الاتصال بالإنترنت وحاول مجدداً.');
      }
    };

    void runVerification();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, deviceId, accessVerifyNonce]);

  useEffect(() => {
    if (!authReady || !firebaseUser || (accessState !== 'granted' && accessState !== 'limited')) {
      return;
    }
    const unsubLinks = subscribeToControlLinks(
      (cloudLinks) => {
        setControlLinks(cloudLinks);
        saveControlLinksCache(cloudLinks);
      },
      () => {
        // Keep cached control links on transient Firestore listener error
      }
    );
    return () => {
      unsubLinks();
    };
  }, [authReady, firebaseUser, accessState]);

  useEffect(() => {
    if (!authReady || !firebaseUser || accessState !== 'granted') return;
    const unsubAnnouncements = subscribeToAnnouncements(
      (cloudAnnouncements) => {
        setAnnouncements(cloudAnnouncements);
        saveAnnouncementsCache(cloudAnnouncements);
        setAnnouncementsLoading(false);
        setAnnouncementsError(null);
      },
      () => {
        setAnnouncementsLoading(false);
        setAnnouncementsError('تعذر مزامنة الإشعارات السحابية. تحقق من الاتصال وحاول مجدداً.');
      }
    );
    return () => {
      unsubAnnouncements();
    };
  }, [announcementsRetryNonce, authReady, firebaseUser, accessState]);

  const unreadAnnouncementsCount = countUnreadAnnouncements(
    announcements,
    lastSeenAnnouncementMs
  );

  const handleMarkAnnouncementsSeen = useCallback(() => {
    const latestMs = Math.max(getLatestAnnouncementMs(announcements), Date.now());
    setLastSeenAnnouncementMs(latestMs);
    saveLastSeenAnnouncementMs(latestMs);
  }, [announcements]);

  const handleRetryAnnouncements = useCallback(() => {
    setAnnouncementsError(null);
    setAnnouncementsLoading(true);
    setAnnouncementsRetryNonce((n) => n + 1);
  }, []);

  const latestProgressRef = useRef<StudyProgressState>(progress);
  latestProgressRef.current = progress;

  useEffect(() => {
    const root = document.documentElement;
    if (progress.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-color-theme', progress.colorTheme);
  }, [progress.theme, progress.colorTheme]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveProgressToStorage(latestProgressRef.current);
    }, 400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [progress]);

  useEffect(() => {
    const flushProgress = () => {
      saveProgressToStorage(latestProgressRef.current);
    };
    window.addEventListener('pagehide', flushProgress);
    window.addEventListener('beforeunload', flushProgress);
    return () => {
      window.removeEventListener('pagehide', flushProgress);
      window.removeEventListener('beforeunload', flushProgress);
    };
  }, []);

  const handleToggleTheme = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const handleSelectColorTheme = useCallback((colorTheme: ColorThemeId) => {
    setProgress((prev) => ({
      ...prev,
      colorTheme,
    }));
  }, []);

  const handleExitMalzamaFullscreen = useCallback(() => {
    setIsMalzamaFullscreen(false);
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
    } catch {
      // Ignore browser fullscreen exit errors inside iframes
    }
  }, []);

  const handleToggleMalzamaFullscreen = useCallback(() => {
    setIsMalzamaFullscreen((prev) => {
      if (prev) {
        try {
          if (document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => {});
          }
        } catch {
          // Ignore browser fullscreen exit errors inside iframes
        }
        return false;
      }
      setActiveTab('chapters');
      setChaptersBottomNavPhase('visible');
      setBottomNavInteractionNonce((n) => n + 1);
      try {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      } catch {
        // Ignore browser fullscreen API restrictions inside iframes
      }
      return true;
    });
  }, []);

  const isLimitedAccess = authReady && Boolean(firebaseUser) && accessState === 'limited';
  const isAppEntered =
    authReady && Boolean(firebaseUser) && (accessState === 'granted' || accessState === 'limited');

  const handleRevealBottomNav = useCallback(() => {
    setChaptersBottomNavPhase('visible');
    setBottomNavInteractionNonce((n) => n + 1);
  }, []);

  const handleToggleBottomNav = useCallback(() => {
    setChaptersBottomNavPhase((prev) => (prev === 'visible' ? 'hidden' : 'visible'));
    setBottomNavInteractionNonce((n) => n + 1);
  }, []);

  // Two-stage auto-hide for Malzama bottom navigation: translucent after 4s, then slowly slide down after 3s
  useEffect(() => {
    if (
      !isAppEntered ||
      activeTab !== 'chapters' ||
      chaptersBottomNavPhase === 'hidden' ||
      showOnboardingTour ||
      Boolean(unlockModalState) ||
      isChaptersModalOpen
    ) {
      return;
    }
    const delayMs = chaptersBottomNavPhase === 'visible' ? 4000 : 3000;
    const nextPhase: BottomNavPhase =
      chaptersBottomNavPhase === 'visible' ? 'translucent' : 'hidden';
    const timer = window.setTimeout(() => {
      setChaptersBottomNavPhase(nextPhase);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    isAppEntered,
    activeTab,
    chaptersBottomNavPhase,
    bottomNavInteractionNonce,
    showOnboardingTour,
    unlockModalState,
    isChaptersModalOpen,
  ]);

  const handleSkipCode = useCallback(() => {
    if (!firebaseUser) return;
    setPendingSessionCode(null);
    setPendingAccessCode(null);
    setAccessErrorMessage(null);
    markSkippedCodeForUid(firebaseUser.uid);
    setAccessState('limited');
    setActiveTab('chapters');
    setChaptersBottomNavPhase('visible');
    setBottomNavInteractionNonce((n) => n + 1);
  }, [firebaseUser]);

  const handleRequestUnlock = useCallback((featureTitle: string, pendingTab?: AppTab) => {
    setUnlockModalState({ title: featureTitle, pendingTab });
  }, []);

  const handleSubmitUnlockCode = useCallback(
    async (candidateCode: string): Promise<string | null> => {
      if (!firebaseUser) {
        return 'يرجى تسجيل الدخول أولاً.';
      }
      try {
        const result = await verifyAndBindStudentAccess(firebaseUser, candidateCode, deviceId);
        if (result.ok) {
          clearSkippedCodeForUid();
          saveVerifiedOfflineGrant(firebaseUser.uid, deviceId);
          setPendingSessionCode(null);
          setPendingAccessCode(null);
          setAccessErrorMessage(null);
          setAccessState('granted');
          const nextTab = unlockModalState?.pendingTab;
          setUnlockModalState(null);
          if (nextTab) {
            setVisitedTabs((prev) => (prev[nextTab] ? prev : { ...prev, [nextTab]: true }));
            setActiveTab(nextTab);
            try {
              window.scrollTo({ top: 0, behavior: 'auto' });
            } catch {
              window.scrollTo(0, 0);
            }
          }
          return null;
        }
        return result.message;
      } catch {
        return 'تعذر التحقق من الكود حالياً. تحقق من الاتصال بالإنترنت وحاول مجدداً.';
      }
    },
    [deviceId, firebaseUser, unlockModalState]
  );

  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      if (isLimitedAccess && tab === 'labs') {
        handleRequestUnlock('قسم المسائل مقفل', 'labs');
        return;
      }
      if (isLimitedAccess && tab === 'kalamiyat') {
        handleRequestUnlock('قسم الكلاميات مقفل', 'kalamiyat');
        return;
      }
      if (tab !== 'chapters' && isMalzamaFullscreen) {
        handleExitMalzamaFullscreen();
      }
      if (tab === 'chapters') {
        setChaptersBottomNavPhase('visible');
        setBottomNavInteractionNonce((n) => n + 1);
      }
      setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
      setActiveTab(tab);
      if (tab !== 'chapters') {
        try {
          window.scrollTo({ top: 0, behavior: 'auto' });
        } catch {
          window.scrollTo(0, 0);
        }
      }
    },
    [handleExitMalzamaFullscreen, handleRequestUnlock, isLimitedAccess, isMalzamaFullscreen]
  );

  const handleMalzamaPageChanged = useCallback((pageNumber: number, chapterId: number) => {
    setProgress((prev) => ({
      ...prev,
      lastChapterId: chapterId,
      lastMalzamaPage: pageNumber,
    }));
  }, []);

  const handleSelectMalzamaAnswer = useCallback((questionId: string, option: string) => {
    setProgress((prev) => ({
      ...prev,
      malzamaAnswers: { ...prev.malzamaAnswers, [questionId]: option },
    }));
  }, []);

  const handleResetMalzamaPageAnswers = useCallback((questionIds: string[]) => {
    setProgress((prev) => resetMalzamaPageAnswers(prev, questionIds));
  }, []);

  // Relaxed idle-prefetch for LabsView only; quiz dataset loads on demand or offline download to avoid entry lag
  useEffect(() => {
    if (!isAppEntered || isLimitedAccess || typeof window === 'undefined') return;
    let cancelled = false;
    const warmLabs = () => {
      if (!cancelled) {
        void import('./components/LabsView');
      }
    };
    const timer = window.setTimeout(() => {
      const w = window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(warmLabs, { timeout: 2000 });
      } else {
        warmLabs();
      }
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isAppEntered, isLimitedAccess]);

  const isChaptersFullscreen = isAppEntered && isMalzamaFullscreen && activeTab === 'chapters';
  const mobileNavPhase: BottomNavPhase =
    isAppEntered && activeTab === 'chapters' ? chaptersBottomNavPhase : 'visible';
  const ambientMesh = AMBIENT_MESH_STYLES[progress.colorTheme] ?? AMBIENT_MESH_STYLES.sky;

  const pauseHeavyAmbient = isAppEntered && activeTab === 'chapters';

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`relative text-slate-900 dark:text-slate-100 flex flex-col ${
          isAppEntered && activeTab === 'chapters' ? 'h-dvh overflow-hidden' : 'min-h-screen overflow-x-clip'
        }`}
      >
        {/* Ambient Translucent Canvas Mesh for Glassmorphism (static while reading booklet to save mobile GPU) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br transition-colors duration-500 ${ambientMesh.canvas}`}
        >
          {progress.colorTheme === 'liquid' && !pauseHeavyAmbient && (
            <div className="liquid-mesh-sheet absolute -inset-[60%]" />
          )}
          <div
            className={`absolute -top-24 -right-20 w-[24rem] h-[24rem] rounded-full transition-colors duration-500 ${
              progress.colorTheme === 'liquid' && !pauseHeavyAmbient
                ? 'blur-2xl bg-sky-400/55 dark:bg-sky-500/35 animate-liquid-aurora-a'
                : `blur-2xl ${ambientMesh.blob1}`
            }`}
          />
          <div
            className={`absolute top-1/3 -left-24 w-[24rem] h-[24rem] rounded-full transition-colors duration-500 ${
              progress.colorTheme === 'liquid' && !pauseHeavyAmbient
                ? 'blur-2xl bg-violet-400/55 dark:bg-purple-500/38 animate-liquid-aurora-b'
                : `blur-2xl ${ambientMesh.blob2}`
            }`}
          />
          <div
            className={`absolute -bottom-24 right-1/4 w-[26rem] h-[26rem] rounded-full transition-colors duration-500 ${
              progress.colorTheme === 'liquid' && !pauseHeavyAmbient
                ? 'blur-2xl bg-pink-400/50 dark:bg-fuchsia-500/32 animate-liquid-aurora-c'
                : `blur-2xl ${ambientMesh.blob3}`
            }`}
          />
          {progress.colorTheme === 'liquid' && !pauseHeavyAmbient && (
            <>
              <div className="absolute top-[10%] left-[15%] w-[18rem] h-[18rem] rounded-full blur-2xl bg-teal-300/50 dark:bg-cyan-500/28 animate-liquid-aurora-c" />
              <div className="absolute bottom-[12%] left-[10%] w-[20rem] h-[20rem] rounded-full blur-2xl bg-rose-300/50 dark:bg-rose-500/28 animate-liquid-aurora-a" />
            </>
          )}
        </div>

        {!authReady || (Boolean(firebaseUser) && accessState === 'checking') ? (
          <main className="flex-1 min-h-dvh flex items-center justify-center px-4">
            <div className="glass-panel rounded-2xl px-6 py-5 text-center space-y-2 max-w-xs w-full">
              <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                ملزمة الكيمياء للصف الثالث المتوسط
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {firebaseUser ? 'جارٍ التحقق من رمز التفعيل والجهاز...' : 'جارٍ التحقق من الجلسة...'}
              </p>
            </div>
          </main>
        ) : !isAppEntered ? (
          <AuthGateView
            pendingCode={pendingAccessCode}
            onPendingCodeChange={setPendingAccessCode}
            signedInUser={firebaseUser}
            accessErrorMessage={accessErrorMessage}
            isVerifyingAccess={accessState === 'checking'}
            onVerifyWithCode={(overrideCode) => {
              if (overrideCode !== undefined) {
                pendingAccessCodeRef.current = overrideCode;
                setPendingAccessCode(overrideCode);
              }
              setAccessVerifyNonce((n) => n + 1);
            }}
            onSkipCode={handleSkipCode}
            onSignOutUser={signOutUser}
          />
        ) : (
          <>
            {!isChaptersFullscreen && (
              <HeaderNav
                activeTab={activeTab}
                onSelectTab={handleSelectTab}
                isLimitedAccess={isLimitedAccess}
                mobileNavPhase={mobileNavPhase}
                onMobileNavInteraction={handleRevealBottomNav}
              />
            )}

            <main
              className={
                activeTab === 'chapters'
                  ? 'flex-1 min-h-0 w-full flex flex-col'
                  : 'flex-1 min-w-0 w-full max-w-6xl mx-auto px-4 md:px-8 pt-5 pb-24 md:pb-12'
              }
            >
              {visitedTabs.chapters && (
                <div
                  className={
                    activeTab === 'chapters'
                      ? 'flex-1 min-h-0 flex flex-col'
                      : 'hidden'
                  }
                >
                  <Suspense
                    fallback={
                      <div className="flex-1 flex items-center justify-center p-6">
                        <div className="glass-panel rounded-2xl px-6 py-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                          جارٍ فتح الملزمة...
                        </div>
                      </div>
                    }
                  >
                    <ChaptersView
                      initialPageNumber={progress.lastMalzamaPage}
                      isActive={activeTab === 'chapters'}
                      isLimitedAccess={isLimitedAccess}
                      onRequestUnlock={(feature) => handleRequestUnlock(feature)}
                      bottomNavPhase={chaptersBottomNavPhase}
                      onRevealBottomNav={handleRevealBottomNav}
                      onToggleBottomNav={handleToggleBottomNav}
                      onModalOpenChange={setIsChaptersModalOpen}
                      malzamaAnswers={progress.malzamaAnswers}
                      controlLinks={controlLinks}
                      announcements={announcements}
                      announcementsLoading={announcementsLoading}
                      announcementsError={announcementsError}
                      isOffline={!isOnline}
                      isFullscreenMode={isChaptersFullscreen}
                      onEnterFullscreen={handleToggleMalzamaFullscreen}
                      onExitFullscreen={handleExitMalzamaFullscreen}
                      onRetryAnnouncements={handleRetryAnnouncements}
                      unreadAnnouncementsCount={unreadAnnouncementsCount}
                      onMarkAnnouncementsSeen={handleMarkAnnouncementsSeen}
                      onPageChanged={handleMalzamaPageChanged}
                      onSelectMalzamaAnswer={handleSelectMalzamaAnswer}
                      onResetMalzamaPageAnswers={handleResetMalzamaPageAnswers}
                    />
                  </Suspense>
                </div>
              )}

              {visitedTabs.labs && !isLimitedAccess && (
                <div className={activeTab === 'labs' ? undefined : 'hidden'}>
                  <Suspense
                    fallback={
                      <div className="glass-panel rounded-2xl p-6 text-center text-xs text-slate-600 dark:text-slate-300">
                        جارٍ فتح قسم المسائل...
                      </div>
                    }
                  >
                    <LabsView
                      key={`lab-${labTool}`}
                      initialTool={labTool}
                      onSelectTool={setLabTool}
                    />
                  </Suspense>
                </div>
              )}

              {visitedTabs.kalamiyat && !isLimitedAccess && (
                <div className={activeTab === 'kalamiyat' ? undefined : 'hidden'}>
                  <section
                    aria-label="قسم الكلاميات"
                    data-testid="kalamiyat-coming-soon"
                    className="max-w-xl mx-auto py-8"
                  >
                    <div className="glass-panel rounded-2xl p-6 sm:p-8 text-center space-y-4">
                      <div className="w-14 h-14 mx-auto rounded-2xl theme-badge-soft flex items-center justify-center">
                        <FileText className="w-7 h-7" />
                      </div>
                      <div className="space-y-2">
                        <span className="inline-block px-3 py-1 rounded-full theme-badge-soft text-xs font-extrabold">
                          قريباً
                        </span>
                        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                          قسم الكلاميات
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          نعمل حالياً على تجهيز قسم الكلاميات (التعاريف والتعاليل والمقارنات الوزارية) ليكون متاحاً لكم قريباً.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectTab('chapters')}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl theme-btn-primary text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-[0.98]"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>العودة إلى الملزمة</span>
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {visitedTabs.control && (
                <div className={activeTab === 'control' ? undefined : 'hidden'}>
                  <Suspense
                    fallback={
                      <div className="glass-panel rounded-2xl p-6 text-center text-xs text-slate-600 dark:text-slate-300">
                        جارٍ فتح قسم التحكم...
                      </div>
                    }
                  >
                    <ControlPanelView
                      links={controlLinks}
                      announcements={announcements}
                      authToken={controlAuthToken}
                      firebaseUser={firebaseUser}
                      isLimitedAccess={isLimitedAccess}
                      onRequestUnlock={(feature) => handleRequestUnlock(feature)}
                      isDark={progress.theme === 'dark'}
                      onToggleTheme={handleToggleTheme}
                      colorTheme={progress.colorTheme}
                      onSelectColorTheme={handleSelectColorTheme}
                      isFullscreenMode={isMalzamaFullscreen}
                      onToggleFullscreen={handleToggleMalzamaFullscreen}
                      onAuthenticated={setControlAuthToken}
                      onLogout={() => setControlAuthToken(null)}
                      onLinksUpdated={(updated) => {
                        setControlLinks(updated);
                        saveControlLinksCache(updated);
                      }}
                    />
                  </Suspense>
                </div>
              )}
            </main>

            {activeTab === 'labs' && !isLimitedAccess && (
              <footer className="hidden md:block border-t glass-nav py-4 text-center text-xs text-slate-600 dark:text-slate-300">
                ملزمة الكيمياء الثالث — قسم المسائل وحل تمارين الفصل الأول ومسائل الفصل الرابع
              </footer>
            )}
          </>
        )}

        {!isChaptersFullscreen && <OfflineIndicator />}

        {unlockModalState && (
          <Suspense fallback={null}>
            <UnlockCodeModal
              isOpen={Boolean(unlockModalState)}
              lockedFeatureTitle={unlockModalState.title}
              userUid={firebaseUser?.uid ?? null}
              onClose={() => setUnlockModalState(null)}
              onSubmitCode={handleSubmitUnlockCode}
            />
          </Suspense>
        )}

        {isAppEntered &&
          activeTab === 'chapters' &&
          !isChaptersFullscreen &&
          showOnboardingTour && (
            <Suspense fallback={null}>
              <OnboardingTour
                onComplete={() => {
                  markOnboardingTourCompleted();
                  setShowOnboardingTour(false);
                }}
              />
            </Suspense>
          )}
      </div>
      <Analytics />
    </MotionConfig>
  );
}
