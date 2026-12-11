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
    if (typeof externalZ === 'number' && Number.isInteger(externalZ) && externalZ >= 1 && externalZ <= 36) {
      setAtomicNumber(externalZ);
      setInputText(String(externalZ));
    }
  }, [externalZ]);

  const parsedZ = Number(inputText);
  const isValid = Number.isInteger(parsedZ) && parsedZ >= 1 && parsedZ <= 36;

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
    if (Number.isInteger(num) && num >= 1 && num <= 36) {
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
      className="rounded-2xl glass-panel p-4 md:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/50 dark:border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <Atom className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <div>
            <h3 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
              مختبر الترتيب الإلكتروني ورمز لويس
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              أداة تفاعلية لمسائل الفصل الأول حسب مبدأ أوفباو وقاعدة هوند
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="atomic-z-input" className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
            العدد الذري (1–36):
          </label>
          <input
            id="atomic-z-input"
            type="number"
            min={1}
            max={36}
            value={inputText}
            onChange={(e) => handleNumberChange(e.target.value)}
            className="w-20 min-h-[44px] px-3 py-1.5 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-center text-sm focus:outline-2 focus:outline-sky-600"
          />
        </div>
      </div>

      {!isValid && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400 font-medium">
          أدخل عدداً ذرياً صحيحاً بين 1 و 36 لعرض الترتيب الإلكتروني.
        </p>
      )}

      {/* Quick Element Presets */}
      <div className="flex flex-wrap gap-2">
        {PRESET_Z.map((z) => {
          const el = CURRICULUM_ELEMENTS.find((item) => item.z === z);
          if (!el) return null;
          const active = result.atomicNumber === z;
          return (
            <button
              key={z}
              type="button"
              onClick={() => handleNumberChange(String(z))}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 border ${
                active
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-600/20'
                  : 'glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80'
              }`}
            >
              {el.nameAr} ({el.symbol}
              <sub>{el.z}</sub>)
            </button>
          );
        })}
      </div>

      {/* Output Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left/Top: Notation + Orbitals */}
        <div className="lg:col-span-8 space-y-4">
          <div className="p-4 rounded-xl glass-subtle">
            <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">
              الترتيب الإلكتروني لعنصر {result.nameAr} ({result.symbol} · Z={result.atomicNumber})
            </div>
            <div data-testid="electron-notation" className="font-formula text-lg md:text-xl font-semibold text-sky-700 dark:text-sky-300 tracking-wide">
              {result.subshells.map((sub, idx) => {
                const isOuterShell = sub.n === result.period;
                return (
                  <React.Fragment key={sub.label}>
                    {idx > 0 ? ' ' : null}
                    <span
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
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Subshell Orbital Boxes (Hund's Rule) */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              توزيع الإلكترونات في الأوربيتالات (قاعدة هوند):
            </div>
            <div className="flex flex-wrap gap-3" dir="ltr">
              {result.subshells.map((sub) => {
                const isOuterShell = sub.n === result.period;
                return (
                  <div key={sub.label} className="flex flex-col items-center gap-1">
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
                          className={`w-8 h-8 flex items-center justify-center font-formula text-xs font-bold border-e-[1.5px] last:border-e-0 border-black ${
                            isOuterShell ? 'text-rose-800' : 'text-slate-950'
                          }`}
                        >
                          {orb.up ? '↑' : ''}
                          {orb.down ? '↓' : ''}
                        </div>
                      ))}
                    </div>
                    <span
                      className={`font-formula text-[11px] ${
                        isOuterShell
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : 'text-slate-600 dark:text-slate-400'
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
          <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 pt-2 border-t border-white/50 dark:border-white/10">
            {result.stepsAr.map((step, i) => (
              <li key={i} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ul>
        </div>

        {/* Right/Bottom: Lewis Symbol & Summary Metrics */}
        <div className="lg:col-span-4 flex flex-col justify-between gap-4 p-4 rounded-xl glass-subtle">
          <div className="flex flex-col items-center">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">رمز لويس للعنصر</div>
            <svg
              viewBox="0 0 100 100"
              className="w-28 h-28"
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

          <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-white/50 dark:border-white/10 text-center">
            <div>
              <dt className="text-[11px] text-slate-600 dark:text-slate-400">الدورة</dt>
              <dd className="text-base font-bold text-slate-900 dark:text-slate-100">{result.periodWord}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-600 dark:text-slate-400">الزمرة</dt>
              <dd className="text-base font-bold text-sky-700 dark:text-sky-400">{result.groupRoman}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-600 dark:text-slate-400">التجمع</dt>
              <dd className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-formula">{result.block}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-600 dark:text-slate-400">عدد الالكترونات الغير مزدوجة</dt>
              <dd className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{result.unpairedElectrons}</dd>
            </div>
          </dl>

          <div className="pt-3 border-t border-white/50 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                مستويات الطاقة الثانوية (s و p) المملوءة:
              </span>
              <span className="text-sm font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                {result.filledSPSubshells.length}
              </span>
            </div>

            {result.filledSPSubshells.length === 0 ? (
              <p className="text-[11px] text-slate-600 dark:text-slate-400 text-center">
                لا توجد مستويات ثانوية (s أو p) مملوءة بالإلكترونات.
              </p>
            ) : (
              <>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2">
                  <span>
                    s المملوءة: {result.filledSPSubshells.filter((s) => s.subshell === 's').length} · p المملوءة:{' '}
                    {result.filledSPSubshells.filter((s) => s.subshell === 'p').length}
                  </span>
                  <span>
                    الأوربيتالات المملوءة: {result.filledSPSubshells.reduce((sum, s) => sum + s.orbitals.length, 0)}
                  </span>
                </div>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1" dir="ltr">
                  {result.filledSPSubshells.map((sub) => (
                    <div key={`filled-${sub.label}`} className="flex flex-col items-center gap-1">
                      <div className="inline-flex items-center border-[1.5px] border-black bg-white/95 dark:bg-slate-100 shadow-2xs">
                        {sub.orbitals.map((orb, idx) => (
                          <div
                            key={idx}
                            aria-label={`${sub.label} filled orbital ${idx + 1}`}
                            className="w-6 h-6 flex items-center justify-center font-formula text-[10px] font-bold text-slate-950 border-e-[1.5px] last:border-e-0 border-black"
                          >
                            {orb.up ? '↑' : ''}
                            {orb.down ? '↓' : ''}
                          </div>
                        ))}
                      </div>
                      <span className="font-formula text-[11px] font-semibold text-slate-700 dark:text-slate-300">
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
