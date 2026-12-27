import React from 'react';
import { motion } from 'motion/react';
import { BookOpen, Calculator, FileText, Lock, Settings } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppTab = 'chapters' | 'labs' | 'kalamiyat' | 'control';
export type BottomNavPhase = 'visible' | 'translucent' | 'hidden';

interface HeaderNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isLimitedAccess?: boolean;
  mobileNavPhase?: BottomNavPhase;
  onMobileNavInteraction?: () => void;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chapters', label: 'الملزمة', icon: BookOpen },
  { id: 'labs', label: 'مسائل', icon: Calculator },
  { id: 'kalamiyat', label: 'كلاميات', badge: 'قريباً', icon: FileText },
  { id: 'control', label: 'التحكم', icon: Settings },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  isLimitedAccess = false,
  mobileNavPhase = 'visible',
  onMobileNavInteraction,
}) => {
  const isMobileNavHidden = mobileNavPhase === 'hidden';
  const isMobileNavTranslucent = mobileNavPhase === 'translucent';
  const isItemLocked = (id: AppTab): boolean =>
    isLimitedAccess && (id === 'labs' || id === 'kalamiyat');

  return (
    <>
      <header className="sticky top-0 z-30 border-b glass-nav pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 min-h-[3.5rem] md:min-h-[4.25rem] [@media(orientation:landscape)_and_(max-height:540px)]:min-h-[2.65rem] [@media(orientation:landscape)_and_(max-height:540px)]:py-0.5 py-1.5 flex items-center justify-between gap-2 sm:gap-3 md:gap-6">
          {/* Zone 1: Brand Title + Copyright Notice Underneath */}
          <div className="min-w-0 flex-1 md:flex-initial md:max-w-md lg:max-w-lg flex flex-col items-start gap-0.5">
            <button
              type="button"
              onClick={() => onSelectTab('chapters')}
              className="min-h-[32px] [@media(orientation:landscape)_and_(max-height:540px)]:min-h-[28px] font-display text-sm sm:text-base md:text-lg font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] rounded-lg px-1 -mx-1 active:scale-[0.98] transition-transform text-start"
            >
              ملزمة الكيمياء الثالث
            </button>
            <p className="text-[9.5px] sm:text-[10.5px] leading-snug text-slate-600 dark:text-slate-300 font-medium text-start [@media(orientation:landscape)_and_(max-height:540px)]:truncate [@media(orientation:landscape)_and_(max-height:540px)]:max-w-xs [@media(orientation:landscape)_and_(max-height:540px)]:text-[9px]">
              جميع الحقوق محفوظة للاستاذ مصطفى الأعرجي واي شخص يسرق تفاصيل الملزمة او يصورها ويطبعها بغير اذن فهو غير مبري الذمة وخصمه الله يوم القيامة
            </p>
          </div>

          {/* Zone 2: Navigation links (desktop) */}
          <nav aria-label="التنقل الرئيسي" className="hidden md:flex items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              const locked = isItemLocked(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  data-testid={`desktop-nav-${item.id}`}
                  className={`relative px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--theme-focus)] inline-flex items-center gap-1.5 ${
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
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold theme-badge-soft leading-none">
                      {item.badge}
                    </span>
                  )}
                  {locked && (
                    <Lock
                      aria-label="مقفل"
                      className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                    />
                  )}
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
        aria-hidden={isMobileNavHidden ? true : undefined}
        onPointerDown={() => onMobileNavInteraction?.()}
        className={`md:hidden fixed bottom-2 left-2.5 right-2.5 z-40 rounded-2xl border glass-nav pb-safe ${
          isMobileNavHidden
            ? 'translate-y-[135%] opacity-0 pointer-events-none transition-[transform,opacity] duration-500 ease-in-out'
            : isMobileNavTranslucent
              ? 'translate-y-0 opacity-30 transition-[transform,opacity] duration-300 ease-out'
              : 'translate-y-0 opacity-100 transition-[transform,opacity] duration-300 ease-out'
        }`}
      >
        <div className="grid grid-cols-4 items-center min-h-[3.5rem] px-1 py-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const locked = isItemLocked(item.id);
            return (
              <button
                key={item.id}
                type="button"
                tabIndex={isMobileNavHidden ? -1 : undefined}
                onClick={() => {
                  onMobileNavInteraction?.();
                  onSelectTab(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`mobile-nav-${item.id}`}
                className={`relative min-h-[46px] mx-0.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 active:scale-[0.95] ${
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
                {locked && (
                  <Lock
                    aria-label="مقفل"
                    className="w-3 h-3 text-amber-600 dark:text-amber-400 absolute top-1 left-1.5"
                  />
                )}
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[11px] leading-none whitespace-nowrap">{item.label}</span>
                {item.badge && (
                  <span className="text-[9px] font-extrabold theme-text-accent leading-none whitespace-nowrap">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
