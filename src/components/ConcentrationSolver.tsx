import React, { useState, useMemo } from 'react';
import { Calculator } from 'lucide-react';
import {
  solveConcentrationProblem,
  type ConcentrationProblemType,
} from '../utils/chemistryLogic';

const MODE_LABELS: Array<{ id: ConcentrationProblemType; label: string }> = [
  { id: 'mass_percent', label: 'النسبة الكتلية %m' },
  { id: 'volume_percent', label: 'النسبة الحجمية %V' },
  { id: 'concentration_gl', label: 'التركيز (g/L)' },
  { id: 'density_mass_percent', label: 'الربط بالكثافة (ρ)' },
];

export type ConcentrationPresetKey = 'ex4_1' | 'ex4_4' | 'ex4_5' | 'q4_10';

interface ConcentrationSolverProps {
  externalPreset?: { key: ConcentrationPresetKey; nonce: number } | null;
}

export const ConcentrationSolver: React.FC<ConcentrationSolverProps> = ({ externalPreset = null }) => {
  const [mode, setMode] = useState<ConcentrationProblemType>('mass_percent');
  const [soluteVal, setSoluteVal] = useState<string>('20');
  const [solventVal, setSolventVal] = useState<string>('80');
  const [solutionVol, setSolutionVol] = useState<string>('500');
  const [volUnit, setVolUnit] = useState<'L' | 'mL'>('mL');
  const [densityVal, setDensityVal] = useState<string>('1.03');
  const [densityTargetMode, setDensityTargetMode] = useState<'find_percent' | 'find_mass'>('find_percent');
  const [knownPctVal, setKnownPctVal] = useState<string>('8.5');
  const [percentVal, setPercentVal] = useState<string>('');

  const result = useMemo(() => {
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    if (mode === 'mass_percent' || mode === 'volume_percent') {
      return solveConcentrationProblem({
        type: mode,
        soluteValue: num(soluteVal),
        solventValue: num(solventVal),
        knownPercent: num(percentVal),
      });
    }
    if (mode === 'concentration_gl') {
      return solveConcentrationProblem({
        type: mode,
        soluteValue: num(soluteVal),
        solutionVolume: num(solutionVol),
        volumeUnit: volUnit,
      });
    }
    return solveConcentrationProblem({
      type: 'density_mass_percent',
      density: num(densityVal),
      solutionVolume: num(solutionVol),
      soluteValue: densityTargetMode === 'find_percent' ? num(soluteVal) : undefined,
      knownMassPercent: densityTargetMode === 'find_mass' ? num(knownPctVal) : undefined,
    });
  }, [mode, soluteVal, solventVal, percentVal, solutionVol, volUnit, densityVal, densityTargetMode, knownPctVal]);

  const loadPreset = React.useCallback((preset: ConcentrationPresetKey) => {
    if (preset === 'ex4_1') {
      setMode('mass_percent');
      setSoluteVal('15.3');
      setSolventVal('155');
      setPercentVal('');
    } else if (preset === 'ex4_4') {
      setMode('density_mass_percent');
      setDensityTargetMode('find_percent');
      setDensityVal('1');
      setSolutionVol('175');
      setSoluteVal('27.5');
    } else if (preset === 'ex4_5') {
      setMode('concentration_gl');
      setSoluteVal('5');
      setSolutionVol('0.5');
      setVolUnit('L');
    } else if (preset === 'q4_10') {
      setMode('density_mass_percent');
      setDensityTargetMode('find_mass');
      setDensityVal('1.03');
      setSolutionVol('28600');
      setKnownPctVal('8.5');
    }
  }, []);

  React.useEffect(() => {
    if (externalPreset) {
      loadPreset(externalPreset.key);
    }
  }, [externalPreset, loadPreset]);

  return (
    <section
      aria-label="حاسبة مسائل الفصل الرابع التفاعلية"
      className="rounded-2xl glass-panel p-4 md:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/50 dark:border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <Calculator className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <div>
            <h3 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
              حاسبة مسائل التركيز والكثافة (الفصل الرابع)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              تحل المسائل بالخطوات الوزارية المعتمدة مع التحقق من الوحدات
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => loadPreset('ex4_1')}
            className="px-3 py-2 min-h-[44px] rounded-lg text-xs glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 whitespace-nowrap transition-colors"
          >
            مثال (4-1)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('ex4_4')}
            className="px-3 py-2 min-h-[44px] rounded-lg text-xs glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 whitespace-nowrap transition-colors"
          >
            مثال (4-4)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('ex4_5')}
            className="px-3 py-2 min-h-[44px] rounded-lg text-xs glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 whitespace-nowrap transition-colors"
          >
            مثال (4-5)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('q4_10')}
            className="px-3 py-2 min-h-[44px] rounded-lg text-xs glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 whitespace-nowrap transition-colors"
          >
            سؤال الحبانية (4.10)
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 glass-subtle rounded-xl">
        {MODE_LABELS.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              aria-pressed={active}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 ${
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-900/55'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(mode === 'mass_percent' || mode === 'volume_percent') && (
          <>
            <div>
              <label htmlFor="ch4-solute" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'mass_percent' ? 'كتلة المذاب m₁ (g)' : 'حجم المذاب V₁ (mL)'}
              </label>
              <input
                id="ch4-solute"
                type="number"
                step="any"
                value={soluteVal}
                onChange={(e) => setSoluteVal(e.target.value)}
                placeholder="اتركه فارغاً للمجهول"
                className="w-full min-h-[44px] px-3 rounded-lg border-2 border-sky-500/85 dark:border-sky-400/80 bg-sky-50/75 dark:bg-sky-950/45 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-sans placeholder:text-right font-formula text-sm shadow-xs transition-colors focus:outline-none focus:border-sky-600 dark:focus:border-sky-300 focus:ring-2 focus:ring-sky-500/35"
              />
            </div>
            <div>
              <label htmlFor="ch4-solvent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'mass_percent' ? 'كتلة المذيب m₂ (g)' : 'حجم المذيب V₂ (mL)'}
              </label>
              <input
                id="ch4-solvent"
                type="number"
                step="any"
                value={solventVal}
                onChange={(e) => setSolventVal(e.target.value)}
                placeholder="اتركه فارغاً للمجهول"
                className="w-full min-h-[44px] px-3 rounded-lg border-2 border-emerald-500/85 dark:border-emerald-400/80 bg-emerald-50/75 dark:bg-emerald-950/45 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-sans placeholder:text-right font-formula text-sm shadow-xs transition-colors focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-300 focus:ring-2 focus:ring-emerald-500/35"
              />
            </div>
            <div>
              <label htmlFor="ch4-percent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {mode === 'mass_percent' ? 'النسبة المئوية الكتلية (%)' : 'النسبة المئوية الحجمية (%)'}
              </label>
              <input
                id="ch4-percent"
                type="number"
                step="any"
                value={percentVal}
                onChange={(e) => setPercentVal(e.target.value)}
                placeholder="اتركها فارغة للمجهولة"
                className="w-full min-h-[44px] px-3 rounded-lg border-2 border-amber-500/85 dark:border-amber-400/80 bg-amber-50/75 dark:bg-amber-950/45 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:font-sans placeholder:text-right font-formula text-sm shadow-xs transition-colors focus:outline-none focus:border-amber-600 dark:focus:border-amber-300 focus:ring-2 focus:ring-amber-500/35"
              />
            </div>
          </>
        )}

        {mode === 'concentration_gl' && (
          <>
            <div>
              <label htmlFor="ch4-mass-gl" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                كتلة المذاب m (g)
              </label>
              <input
                id="ch4-mass-gl"
                type="number"
                step="any"
                value={soluteVal}
                onChange={(e) => setSoluteVal(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm focus:outline-2 focus:outline-sky-600"
              />
            </div>
            <div>
              <label htmlFor="ch4-vol-gl" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                حجم المحلول (V)
              </label>
              <div className="flex gap-2">
                <input
                  id="ch4-vol-gl"
                  type="number"
                  step="any"
                  value={solutionVol}
                  onChange={(e) => setSolutionVol(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm focus:outline-2 focus:outline-sky-600"
                />
                <select
                  aria-label="وحدة الحجم"
                  value={volUnit}
                  onChange={(e) => setVolUnit(e.target.value as 'L' | 'mL')}
                  className="min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm"
                >
                  <option value="L">L</option>
                  <option value="mL">mL</option>
                </select>
              </div>
            </div>
          </>
        )}

        {mode === 'density_mass_percent' && (
          <>
            <div>
              <label htmlFor="ch4-density" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                الكثافة ρ (g/mL)
              </label>
              <input
                id="ch4-density"
                type="number"
                step="any"
                value={densityVal}
                onChange={(e) => setDensityVal(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm focus:outline-2 focus:outline-sky-600"
              />
            </div>
            <div>
              <label htmlFor="ch4-vol-ml" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                الحجم V (mL)
              </label>
              <input
                id="ch4-vol-ml"
                type="number"
                step="any"
                value={solutionVol}
                onChange={(e) => setSolutionVol(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm focus:outline-2 focus:outline-sky-600"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="ch4-density-third" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {densityTargetMode === 'find_percent' ? 'كتلة المذاب m₁ (g)' : 'النسبة الكتلية المعطاة (%)'}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDensityTargetMode((prev) => (prev === 'find_percent' ? 'find_mass' : 'find_percent'))
                  }
                  className="min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-500/10"
                >
                  {densityTargetMode === 'find_percent' ? 'إدخال النسبة بدلاً؟' : 'إدخال الكتلة بدلاً؟'}
                </button>
              </div>
              <input
                id="ch4-density-third"
                type="number"
                step="any"
                value={densityTargetMode === 'find_percent' ? soluteVal : knownPctVal}
                onChange={(e) =>
                  densityTargetMode === 'find_percent'
                    ? setSoluteVal(e.target.value)
                    : setKnownPctVal(e.target.value)
                }
                className="w-full min-h-[44px] px-3 rounded-lg glass-input text-slate-900 dark:text-slate-100 font-formula text-sm focus:outline-2 focus:outline-sky-600"
              />
            </div>
          </>
        )}
      </div>

      {/* Result Panel */}
      {!result.ok ? (
        <div role="alert" className="p-4 rounded-xl bg-red-50/85 dark:bg-red-950/50 backdrop-blur-md border border-red-300 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {result.errorAr}
        </div>
      ) : (
        <div
          data-testid="concentration-result"
          className="p-4 rounded-xl glass-subtle space-y-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/50 dark:border-white/10">
            <div>
              <div className="text-xs text-slate-600 dark:text-slate-400">{result.summaryLabel}</div>
              <div className="text-lg md:text-xl font-bold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
                {result.primaryResult}
                {result.secondaryResult && (
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300 mr-3">
                    · {result.secondaryResult}
                  </span>
                )}
              </div>
            </div>
            {result.totalValue && (
              <div className="font-formula text-sm font-semibold text-slate-700 dark:text-slate-200">
                {result.totalValue}
              </div>
            )}
          </div>

          <ol className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            {result.stepsAr.map((step, idx) => (
              <li key={idx} className="leading-relaxed tabular-nums">
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};
