import React from 'react';
import { motion } from 'motion/react';
import { BookOpen, FlaskConical, Moon, Settings, Sun } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppTab = 'chapters' | 'labs' | 'control';

interface HeaderNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chapters', label: 'الملزمة', icon: BookOpen },
  { id: 'labs', label: 'المختبر', icon: FlaskConical },
  { id: 'control', label: 'التحكم', icon: Settings },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  isDark,
  onToggleTheme,
}) => {
  return (
    <>
      <header className="sticky top-0 z-30 border-b glass-nav pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 min-h-[3.5rem] md:min-h-[4.25rem] py-1.5 flex items-center justify-between gap-2 sm:gap-3 md:gap-6">
          {/* Zone 1: Brand Title + Copyright Notice Underneath */}
          <div className="min-w-0 flex-1 md:flex-initial md:max-w-md lg:max-w-lg flex flex-col items-start gap-0.5">
            <button
              type="button"
              onClick={() => onSelectTab('chapters')}
              className="min-h-[32px] font-display text-sm sm:text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-sky-600 rounded-lg px-1 -mx-1 active:scale-[0.98] transition-transform text-start"
            >
              ملزمة الكيمياء الثالث
            </button>
            <p className="text-[9.5px] sm:text-[10.5px] leading-snug text-slate-600 dark:text-slate-300 font-medium text-start">
              جميع الحقوق محفوظة للاستاذ مصطفى الأعرجي واي شخص يسرق تفاصيل الملزمة او يصورها ويطبعها بغير اذن فهو غير مبري الذمة وخصمه الله يوم القيامة
            </p>
          </div>

          {/* Zone 2: 2 single-line navigation links (desktop) */}
          <nav aria-label="التنقل الرئيسي" className="hidden md:flex items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-sky-600 ${
                    isActive
                      ? 'text-sky-700 dark:text-sky-300'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-sky-500/15 dark:bg-sky-400/15 border border-sky-400/35 dark:border-sky-400/25 -z-10"
                    />
                  )}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install App & Theme Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              className="min-h-[44px] md:min-h-[40px] px-3 py-1.5 rounded-xl glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/75 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.97]"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-600" />}
              <span className="hidden sm:inline">{isDark ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
            </button>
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
                    ? 'text-sky-700 dark:text-sky-300 font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-semibold'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-sky-500/15 dark:bg-sky-400/15 border border-sky-400/35 dark:border-sky-400/25 -z-10"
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
