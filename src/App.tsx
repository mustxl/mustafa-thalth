import { useState, useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { HeaderNav, type AppTab } from './components/HeaderNav';
import { ChaptersView } from './components/ChaptersView';
import { LabsView, type LabTool } from './components/LabsView';
import { ControlPanelView } from './components/ControlPanelView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type { User } from 'firebase/auth';
import {
  subscribeToAnnouncements,
  subscribeToAuth,
  subscribeToControlLinks,
} from './firebase';
import {
  loadProgressFromStorage,
  saveProgressToStorage,
  resetMalzamaPageAnswers,
  type StudyProgressState,
} from './utils/studyProgress';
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

export default function App() {
  const isOnline = useOnlineStatus();
  const [progress, setProgress] = useState<StudyProgressState>(() => loadProgressFromStorage());
  const [activeTab, setActiveTab] = useState<AppTab>('chapters');
  const [labTool, setLabTool] = useState<LabTool>('atomic');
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

  useEffect(() => {
    const unsubLinks = subscribeToControlLinks((cloudLinks) => {
      setControlLinks(cloudLinks);
      saveControlLinksCache(cloudLinks);
    });
    const unsubAuth = subscribeToAuth((user) => {
      setFirebaseUser(user);
    });
    return () => {
      unsubLinks();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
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
  }, [announcementsRetryNonce]);

  const unreadAnnouncementsCount = countUnreadAnnouncements(
    announcements,
    lastSeenAnnouncementMs
  );

  const handleMarkAnnouncementsSeen = () => {
    const latestMs = Math.max(getLatestAnnouncementMs(announcements), Date.now());
    setLastSeenAnnouncementMs(latestMs);
    saveLastSeenAnnouncementMs(latestMs);
  };

  const handleRetryAnnouncements = () => {
    setAnnouncementsError(null);
    setAnnouncementsLoading(true);
    setAnnouncementsRetryNonce((n) => n + 1);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (progress.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveProgressToStorage(progress);
  }, [progress]);

  const handleToggleTheme = () => {
    setProgress((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMalzamaPageChanged = (pageNumber: number, chapterId: number) => {
    setProgress((prev) => ({
      ...prev,
      lastChapterId: chapterId,
      lastMalzamaPage: pageNumber,
    }));
  };

  const handleSelectMalzamaAnswer = (questionId: string, option: string) => {
    setProgress((prev) => ({
      ...prev,
      malzamaAnswers: { ...prev.malzamaAnswers, [questionId]: option },
    }));
  };

  const handleResetMalzamaPageAnswers = (questionIds: string[]) => {
    setProgress((prev) => resetMalzamaPageAnswers(prev, questionIds));
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`relative text-slate-900 dark:text-slate-100 flex flex-col ${
          activeTab === 'chapters' ? 'h-dvh overflow-hidden' : 'min-h-screen'
        }`}
      >
        {/* Ambient Translucent Canvas Mesh for Glassmorphism */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br from-sky-100/95 via-slate-50 to-teal-50/90 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950"
        >
          <div className="absolute -top-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-sky-300/35 dark:bg-sky-600/20 blur-3xl" />
          <div className="absolute top-1/3 -left-28 w-[26rem] h-[26rem] rounded-full bg-teal-200/35 dark:bg-teal-500/15 blur-3xl" />
          <div className="absolute -bottom-32 right-1/3 w-[30rem] h-[30rem] rounded-full bg-indigo-200/30 dark:bg-indigo-600/15 blur-3xl" />
        </div>

        <HeaderNav
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          isDark={progress.theme === 'dark'}
          onToggleTheme={handleToggleTheme}
        />

        <main
          className={
            activeTab === 'chapters'
              ? 'flex-1 min-h-0 w-full flex flex-col'
              : 'flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 pt-5 pb-24 md:pb-12'
          }
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className={activeTab === 'chapters' ? 'flex-1 min-h-0 flex flex-col' : undefined}
            >
              {activeTab === 'chapters' && (
                <ChaptersView
                  initialPageNumber={progress.lastMalzamaPage}
                  malzamaAnswers={progress.malzamaAnswers}
                  controlLinks={controlLinks}
                  announcements={announcements}
                  announcementsLoading={announcementsLoading}
                  announcementsError={announcementsError}
                  isOffline={!isOnline}
                  onRetryAnnouncements={handleRetryAnnouncements}
                  unreadAnnouncementsCount={unreadAnnouncementsCount}
                  onMarkAnnouncementsSeen={handleMarkAnnouncementsSeen}
                  onPageChanged={handleMalzamaPageChanged}
                  onSelectMalzamaAnswer={handleSelectMalzamaAnswer}
                  onResetMalzamaPageAnswers={handleResetMalzamaPageAnswers}
                />
              )}

              {activeTab === 'labs' && (
                <LabsView key={`lab-${labTool}`} initialTool={labTool} onSelectTool={setLabTool} />
              )}

              {activeTab === 'control' && (
                <ControlPanelView
                  links={controlLinks}
                  announcements={announcements}
                  authToken={controlAuthToken}
                  firebaseUser={firebaseUser}
                  onAuthenticated={setControlAuthToken}
                  onLogout={() => setControlAuthToken(null)}
                  onLinksUpdated={(updated) => {
                    setControlLinks(updated);
                    saveControlLinksCache(updated);
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {activeTab === 'labs' && (
          <footer className="hidden md:block border-t glass-nav py-4 text-center text-xs text-slate-600 dark:text-slate-300">
            ملزمة الكيمياء الثالث — المختبر التفاعلي وحل تمارين الفصل الأول ومسائل الفصل الرابع
          </footer>
        )}

        <OfflineIndicator />
      </div>
    </MotionConfig>
  );
}
