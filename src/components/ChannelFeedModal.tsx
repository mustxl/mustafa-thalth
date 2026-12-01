import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CheckCheck, Eye, Lock, MessageCircle } from 'lucide-react';
import {
  splitAnnouncementTextSegments,
  type ChannelAnnouncement,
} from '../utils/announcements';

interface ChannelFeedModalProps {
  isOpen: boolean;
  announcements: ChannelAnnouncement[];
  onClose: () => void;
}

function formatArabicDateLabel(ms: number): string {
  if (!ms) return 'اليوم';
  const date = new Date(ms);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItemDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItemDay) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'أمس';

  return new Intl.DateTimeFormat('ar-IQ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatArabicTime(ms: number): string {
  if (!ms) return '';
  return new Intl.DateTimeFormat('ar-IQ', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export const ChannelFeedModal: React.FC<ChannelFeedModalProps> = ({
  isOpen,
  announcements,
  onClose,
}) => {
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, announcements.length]);

  const groupedByDay = useMemo(() => {
    const groups: Array<{ dateLabel: string; items: ChannelAnnouncement[] }> = [];
    for (const item of announcements) {
      const dateLabel = formatArabicDateLabel(item.createdAtMs);
      const last = groups[groups.length - 1];
      if (last && last.dateLabel === dateLabel) {
        last.items.push(item);
      } else {
        groups.push({ dateLabel, items: [item] });
      }
    }
    return groups;
  }, [announcements]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="قناة إشعارات الأستاذ مصطفى الأعرجي"
          data-testid="channel-feed-modal"
          dir="rtl"
          className="fixed inset-0 z-50 flex flex-col bg-[#e7eff7] dark:bg-[#0b141a]"
        >
          {/* Telegram / WhatsApp Channel Header */}
          <header className="shrink-0 border-b border-slate-200/80 dark:border-slate-800/90 bg-white/95 dark:bg-[#16202a]/95 backdrop-blur-md">
            <div className="max-w-3xl mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  data-testid="channel-back-btn"
                  aria-label="العودة إلى الملزمة"
                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>

                <div className="relative w-10 h-10 rounded-full overflow-hidden border border-sky-300/60 dark:border-sky-700/60 bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/image_dd4c1d1d.png"
                    alt="قناة الأستاذ مصطفى الأعرجي"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                </div>

                <div className="min-w-0">
                  <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    قناة الأستاذ مصطفى الأعرجي
                  </h1>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    تبليغات الكيمياء · للمشاهدة فقط · {announcements.length} منشور
                  </p>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                <Eye className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>قناة عامة</span>
              </div>
            </div>
          </header>

          {/* Subtle Channel Patterned Message Stream */}
          <div className="relative flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 sm:py-6">
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 top-16 bottom-14 opacity-40 dark:opacity-20 bg-[radial-gradient(circle_at_20%_20%,rgba(14,165,233,0.14),transparent_45%),radial-gradient(circle_at_80%_75%,rgba(20,184,166,0.12),transparent_45%)]"
            />

            <div className="relative max-w-3xl mx-auto space-y-5">
              {announcements.length === 0 ? (
                <div
                  data-testid="channel-empty-state"
                  className="mx-auto max-w-md mt-12 rounded-2xl bg-white/90 dark:bg-[#18222d]/95 border border-slate-200/80 dark:border-slate-800 p-6 text-center shadow-sm space-y-3"
                >
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    لا توجد إشعارات منشورة حتى الآن
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    ستظهر هنا جميع التبليغات والملاحظات المهمة التي يرسلها الأستاذ مصطفى الأعرجي فور نشرها.
                  </p>
                </div>
              ) : (
                groupedByDay.map((group) => (
                  <div key={group.dateLabel} className="space-y-3">
                    <div className="flex justify-center">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#18222d]/85 border border-slate-200/70 dark:border-slate-700/60 px-3 py-1 rounded-lg shadow-2xs">
                        {group.dateLabel}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {group.items.map((item) => {
                        const segments = splitAnnouncementTextSegments(item.message);
                        return (
                          <article
                            key={item.id}
                            data-testid={`channel-post-${item.id}`}
                            className="max-w-[92%] sm:max-w-[82%] rounded-2xl rounded-tr-sm bg-white dark:bg-[#18222d] border border-slate-200/80 dark:border-slate-800 px-4 py-3 shadow-sm space-y-2"
                          >
                            <div className="text-xs font-bold text-sky-700 dark:text-sky-400">
                              {item.authorName}
                            </div>

                            <div className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text">
                              {segments.map((seg, segIdx) =>
                                seg.type === 'link' && seg.href ? (
                                  <a
                                    key={segIdx}
                                    href={seg.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    dir="ltr"
                                    className="inline-block text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-300 break-all"
                                  >
                                    {seg.value}
                                  </a>
                                ) : (
                                  <React.Fragment key={segIdx}>{seg.value}</React.Fragment>
                                )
                              )}
                            </div>

                            <div className="flex items-center justify-end gap-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{formatArabicTime(item.createdAtMs)}</span>
                              <CheckCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}

              <div ref={feedEndRef} />
            </div>
          </div>

          {/* Read-Only Channel Footer (No Reply Input) */}
          <footer className="shrink-0 border-t border-slate-200/80 dark:border-slate-800/90 bg-white/95 dark:bg-[#16202a]/95 backdrop-blur-md">
            <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
              <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>للمشاهدة فقط — قناة إشعارات الأستاذ</span>
            </div>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
