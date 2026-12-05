import React from 'react';
import { motion } from 'motion/react';
import { BookOpen, FlaskConical, Settings } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppTab = 'chapters' | 'labs' | 'control';

interface HeaderNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chapters', label: 'الملزمة', icon: BookOpen },
  { id: 'labs', label: 'المختبر', icon: FlaskConical },
  { id: 'control', label: 'التحكم', icon: Settings },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({ activeTab, onSelectTab }) => {
  return (
    <>
      <header className="sticky top-0 z-30 border-b glass-nav pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 min-h-[3.5rem] md:min-h-[4.25rem] py-1.5 flex items-center justify-between gap-2 sm:gap-3 md:gap-6">
          {/* Zone 1: Brand Title + Copyright Notice Underneath */}
          <div className="min-w-0 flex-1 md:flex-initial md:max-w-md lg:max-w-lg flex flex-col items-start gap-0.5">
            <button
              type="button"
              onClick={() => onSelectTab('chapters')}
              className="min-h-[32px] font-display text-sm sm:text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] rounded-lg px-1 -mx-1 active:scale-[0.98] transition-transform text-start"
            >
              ملزمة الكيمياء الثالث
            </button>
            <p className="text-[9.5px] sm:text-[10.5px] leading-snug text-slate-600 dark:text-slate-300 font-medium text-start">
              جميع الحقوق محفوظة للاستاذ مصطفى الأعرجي واي شخص يسرق تفاصيل الملزمة او يصورها ويطبعها بغير اذن فهو غير مبري الذمة وخصمه الله يوم القيامة
            </p>
          </div>

          {/* Zone 2: Navigation links (desktop) */}
          <nav aria-label="التنقل الرئيسي" className="hidden md:flex items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] ${
                    isActive
                      ? 'theme-text-accent'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-xl theme-nav-active -z-10"
                    />
                  )}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install App */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Glass Navigation */}
      <nav
        aria-label="شريط التنقل السفلي"
        className="md:hidden fixed bottom-2.5 left-3 right-3 z-40 rounded-2xl border glass-nav pb-safe"
      >
        <div className="grid grid-cols-3 items-center h-14 px-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-h-[44px] h-[46px] mx-0.5 rounded-xl flex items-center justify-center gap-2 transition-colors duration-150 active:scale-[0.95] ${
                  isActive
                    ? 'theme-text-accent font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-semibold'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-xl theme-nav-active -z-10"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-xs leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
