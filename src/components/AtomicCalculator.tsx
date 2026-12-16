import React, { useState, useMemo } from 'react';
import { Atom } from 'lucide-react';
import { calculateElectronConfig, CURRICULUM_ELEMENTS, toSuperscript } from '../utils/chemistryLogic';

const PRESET_Z = [2, 6, 7, 8, 11, 13, 17, 20];

interface AtomicCalculatorProps {
  externalZ?: number | null;
}

export const AtomicCalculator: React.FC<AtomicCalculatorProps> = ({ externalZ = null }) => {
  const [atomicNumber, setAtomicNumber] = useState<number>(13);
  const [inputText, setInputText] = useState<string>('13');

  React.useEffect(() => {
    if (typeof externalZ === 'number' && Number.isInteger(externalZ) && externalZ >= 1 && externalZ <= 20) {
      setAtomicNumber(externalZ);
      setInputText(String(externalZ));
    }
  }, [externalZ]);

  const parsedZ = Number(inputText);
  const isValid = Number.isInteger(parsedZ) && parsedZ >= 1 && parsedZ <= 20;

  const result = useMemo(() => {
    try {
      return calculateElectronConfig(isValid ? parsedZ : atomicNumber);
    } catch {
      return calculateElectronConfig(13);
    }
  }, [atomicNumber, isValid, parsedZ]);

  const handleNumberChange = (val: string) => {
    setInputText(val);
    const num = Number(val);
    if (Number.isInteger(num) && num >= 1 && num <= 20) {
      setAtomicNumber(num);
    }
  };

  // Coordinates for up to 8 Lewis dots distributed symmetrically around symbol (top, right, bottom, left pairs)
  const dotPositions: Array<{ cx: number; cy: number }> = [
    { cx: 46, cy: 14 }, // 1 top-left
    { cx: 50, cy: 86 }, // 2 bottom
    { cx: 86, cy: 50 }, // 3 right
    { cx: 14, cy: 50 }, // 4 left
    { cx: 56, cy: 14 }, // 5 top-right pair
    { cx: 86, cy: 40 }, // 6 right pair
    { cx: 40, cy: 86 }, // 7 bottom pair
    { cx: 14, cy: 40 }, // 8 left pair
  ];
  const activeDots =
    result.lewisDots === 1
      ? [{ cx: 86, cy: 50 }]
      : result.lewisDots === 2
        ? [{ cx: 50, cy: 14 }, { cx: 50, cy: 86 }]
        : result.lewisDots === 3
          ? [{ cx: 50, cy: 14 }, { cx: 86, cy: 50 }, { cx: 14, cy: 50 }]
          : result.lewisDots === 4
            ? [{ cx: 50, cy: 14 }, { cx: 86, cy: 50 }, { cx: 50, cy: 86 }, { cx: 14, cy: 50 }]
            : dotPositions.slice(0, result.lewisDots);

  return (
    <section
      aria-label="مختبر الترتيب الإلكتروني ورمز لويس التفاعلي"
      className="rounded-2xl glass-panel p-4 sm:p-5 md:p-6 space-y-5 min-w-0 overflow-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-b border-white/50 dark:border-white/10 pb-4">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <Atom className="w-6 h-6 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
          <div className="min-w-0">
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
              مختبر الترتيب الإلكتروني ورمز لويس
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              أداة تفاعلية لمسائل الفصل الأول حسب مبدأ أوفباو وقاعدة هوند
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-3 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 px-3.5 py-2 shrink-0">
          <label htmlFor="atomic-z-input" className="text-sm font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
            العدد الذري (1–20):
          </label>
          <input
            id="atomic-z-input"
            type="number"
            min={1}
            max={20}
            value={inputText}
            onChange={(e) => handleNumberChange(e.target.value)}
            className="w-20 min-h-[44px] px-3 py-1.5 rounded-lg border-2 border-sky-500/85 dark:border-sky-400/80 bg-sky-50/80 dark:bg-sky-950/45 text-slate-900 dark:text-slate-100 font-formula font-bold text-center text-base sm:text-lg shadow-xs transition-colors focus:outline-none focus:border-sky-600 dark:focus:border-sky-300 focus:ring-2 focus:ring-sky-500/35"
          />
        </div>
      </div>

      {!isValid && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400 font-medium">
          أدخل عدداً ذرياً صحيحاً بين 1 و 20 لعرض الترتيب الإلكتروني.
        </p>
      )}

      {/* Quick Element Presets */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PRESET_Z.map((z) => {
          const el = CURRICULUM_ELEMENTS.find((item) => item.z === z);
          if (!el) return null;
          const active = result.atomicNumber === z;
          return (
            <button
              key={z}
              type="button"
              onClick={() => handleNumberChange(String(z))}
              className={`min-h-[46px] px-2.5 sm:px-3 py-2 rounded-xl text-sm font-semibold transition-all duration-150 text-center border flex items-center justify-center gap-1 min-w-0 ${
                active
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/20'
                  : 'glass-subtle text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <span className="truncate">{el.nameAr}</span>
              <bdi dir="ltr" className="font-formula shrink-0">
                ({el.symbol}
                <sub>{el.z}</sub>)
              </bdi>
            </button>
          );
        })}
      </div>

      {/* Output Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left/Top: Notation + Orbitals */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div className="p-4 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 space-y-2">
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              الترتيب الإلكتروني لعنصر {result.nameAr} (
              <bdi dir="ltr" className="font-formula font-bold">
                {result.symbol} · Z={result.atomicNumber}
              </bdi>
              )
            </div>
            <div
              data-testid="electron-notation"
              className="font-formula text-xl sm:text-2xl font-bold text-sky-700 dark:text-sky-300 tracking-wide flex flex-wrap gap-x-3 gap-y-1.5"
            >
              {result.subshells.map((sub) => {
                const isOuterShell = sub.n === result.period;
                return (
                  <span
                    key={sub.label}
                    className={
                      isOuterShell
                        ? 'text-rose-600 dark:text-rose-400 font-bold'
                        : undefined
                    }
                    title={isOuterShell ? `الغلاف الأخير (n=${sub.n})` : undefined}
                  >
                    {sub.label}
                    {toSuperscript(sub.electrons)}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Subshell Orbital Boxes (Hund's Rule) */}
          <div className="p-4 rounded-xl bg-white/50 dark:bg-slate-900/40 border border-white/60 dark:border-white/10 space-y-3">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
              توزيع الإلكترونات في الأوربيتالات (قاعدة هوند):
            </div>
            <div className="flex flex-wrap gap-3 sm:gap-3.5" dir="ltr">
              {result.subshells.map((sub) => {
                const isOuterShell = sub.n === result.period;
                return (
                  <div key={sub.label} className="flex flex-col items-center gap-1.5">
                    <div
                      className={`inline-flex items-center border-[1.5px] border-black shadow-2xs ${
                        isOuterShell
                          ? 'bg-rose-100 dark:bg-rose-200'
                          : 'bg-white/95 dark:bg-slate-100'
                      }`}
                    >
                      {sub.orbitals.map((orb, idx) => (
                        <div
                          key={idx}
                          aria-label={`${sub.label} orbital ${idx + 1}${isOuterShell ? ' (outer shell)' : ''}`}
                          className={`w-9 h-9 flex items-center justify-center font-formula text-sm font-bold border-e-[1.5px] last:border-e-0 border-black ${
                            isOuterShell ? 'text-rose-800' : 'text-slate-950'
                          }`}
                        >
                          {orb.up ? '↑' : ''}
                          {orb.down ? '↓' : ''}
                        </div>
                      ))}
                    </div>
                    <span
                      className={`font-formula text-sm ${
                        isOuterShell
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : 'text-slate-700 dark:text-slate-300 font-semibold'
                      }`}
                    >
                      {sub.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step-by-step derivation */}
          <ul className="rounded-xl bg-white/50 dark:bg-slate-900/40 border border-white/60 dark:border-white/10 p-4 space-y-2.5 text-[15px] sm:text-base font-medium text-slate-800 dark:text-slate-100">
            {result.stepsAr.map((step, i) => (
              <li key={i} className="leading-[1.8] break-words">
                {step}
              </li>
            ))}
          </ul>
        </div>

        {/* Right/Bottom: Lewis Symbol & Summary Metrics */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 p-4 sm:p-5 rounded-xl glass-subtle min-w-0">
          <div className="flex flex-col items-center rounded-xl bg-white/50 dark:bg-slate-900/40 border border-white/60 dark:border-white/10 px-4 py-3.5">
            <div className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 mb-1.5">
              رمز لويس للعنصر
            </div>
            <svg
              viewBox="0 0 100 100"
              className="w-32 h-32"
              role="img"
              aria-label={`رمز لويس لعنصر ${result.symbol} مع ${result.lewisDots} نقاط`}
            >
              <circle cx="50" cy="50" r="26" fill="none" stroke="currentColor" className="text-slate-300 dark:text-slate-600" strokeDasharray="3 3" />
              <text
                x="50"
                y="56"
                textAnchor="middle"
                className="fill-slate-900 dark:fill-slate-100 font-formula font-bold text-[22px]"
              >
                {result.symbol}
              </text>
              {activeDots.map((dot, idx) => (
                <circle key={idx} cx={dot.cx} cy={dot.cy} r="4.2" className="fill-sky-600 dark:fill-sky-400" />
              ))}
            </svg>
          </div>

          <dl className="grid grid-cols-6 gap-2.5 text-center">
            <div className="col-span-3 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 p-3 flex flex-col items-center justify-center gap-1">
              <dt className="text-xs sm:text-[13px] font-medium text-slate-600 dark:text-slate-300">الدورة</dt>
              <dd className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">{result.periodWord}</dd>
            </div>
            <div className="col-span-3 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 p-3 flex flex-col items-center justify-center gap-1">
              <dt className="text-xs sm:text-[13px] font-medium text-slate-600 dark:text-slate-300">الزمرة</dt>
              <dd className="text-base sm:text-lg font-bold text-sky-700 dark:text-sky-400 leading-snug">{result.groupRoman}</dd>
            </div>
            <div className="col-span-2 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 p-3 flex flex-col items-center justify-center gap-1">
              <dt className="text-xs sm:text-[13px] font-medium text-slate-600 dark:text-slate-300">التجمع</dt>
              <dd className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 font-formula">{result.block}</dd>
            </div>
            <div className="col-span-4 rounded-xl bg-white/55 dark:bg-slate-900/45 border border-white/60 dark:border-white/10 p-3 flex flex-col items-center justify-center gap-1">
              <dt className="text-xs sm:text-[13px] font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                عدد الالكترونات الغير مزدوجة في مستوى الطاقة الثانوي (
                <bdi dir="ltr" className="font-formula font-bold text-slate-900 dark:text-slate-100">
                  {result.lastSubshellLabel}
                </bdi>
                )
              </dt>
              <dd className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">{result.unpairedElectrons}</dd>
            </div>
          </dl>

          <div className="rounded-xl bg-white/50 dark:bg-slate-900/40 border border-white/60 dark:border-white/10 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-start gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                مستويات الطاقة الثانوية (s و p) المملوءة:
              </span>
              <span className="text-base sm:text-lg font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                {result.filledSPSubshells.length}
              </span>
            </div>

            {result.filledSPSubshells.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 text-center py-1">
                لا توجد مستويات ثانوية (s أو p) مملوءة بالإلكترونات.
              </p>
            ) : (
              <>
                <div className="text-xs sm:text-[13px] font-medium text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/50 dark:border-white/10">
                  <span>
                    s المملوءة: <strong className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">{result.filledSPSubshells.filter((s) => s.subshell === 's').length}</strong> · p المملوءة:{' '}
                    <strong className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">{result.filledSPSubshells.filter((s) => s.subshell === 'p').length}</strong>
                  </span>
                  <span>
                    الأوربيتالات المملوءة: <strong className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">{result.filledSPSubshells.reduce((sum, s) => sum + s.orbitals.length, 0)}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap justify-center gap-3 pt-0.5" dir="ltr">
                  {result.filledSPSubshells.map((sub) => (
                    <div key={`filled-${sub.label}`} className="flex flex-col items-center gap-1">
                      <div className="inline-flex items-center border-[1.5px] border-black bg-white/95 dark:bg-slate-100 shadow-2xs">
                        {sub.orbitals.map((orb, idx) => (
                          <div
                            key={idx}
                            aria-label={`${sub.label} filled orbital ${idx + 1}`}
                            className="w-7 h-7 flex items-center justify-center font-formula text-xs font-bold text-slate-950 border-e-[1.5px] last:border-e-0 border-black"
                          >
                            {orb.up ? '↑' : ''}
                            {orb.down ? '↓' : ''}
                          </div>
                        ))}
                      </div>
                      <span className="font-formula text-xs sm:text-[13px] font-bold text-slate-700 dark:text-slate-200">
                        {sub.label}
                        {toSuperscript(sub.electrons)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
