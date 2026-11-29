import React, { useState, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Atom, Calculator, CheckCircle2, Play } from 'lucide-react';
import { AtomicCalculator } from './AtomicCalculator';
import { ConcentrationSolver, type ConcentrationPresetKey } from './ConcentrationSolver';
import { PROBLEMS_AND_EQUATIONS_BANK, TEXTBOOK_SOLUTIONS_BANK } from '../data/questionBank';

export type LabTool = 'atomic' | 'concentration';

interface LabsViewProps {
  initialTool?: LabTool;
  onSelectTool?: (tool: LabTool) => void;
}

interface Ch1ExerciseCard {
  id: string;
  title: string;
  statement: string;
  steps: string[];
  finalResult: string;
  applyZ?: number;
  applyLabel?: string;
}

const CH1_EXERCISES: Ch1ExerciseCard[] = [
  {
    id: 'ch1-ex-al13',
    title: 'س 8 / وزاري: عنصر الألمنيوم Al (العدد الذري = 13)',
    statement:
      'عنصر عدده الذري (13): اكتب الترتيب الإلكتروني، وبيّن مستوى الطاقة الرئيسي الأخير، والدورة والزمرة، ورمز لويس، وعدد الإلكترونات المنفردة.',
    steps: [
      '1. الترتيب الإلكتروني: 1s² 2s² 2p⁶ 3s² 3p¹.',
      '2. مستوى الطاقة الرئيسي الأخير هو الثالث (n = 3) ويحتوي على (2 + 1 = 3) إلكترونات.',
      '3. الدورة = الثالثة (3) · الزمرة = الثالثة لوجود 3 إلكترونات في الغلاف الأخير.',
      '4. رمز لويس: Al محاط بـ 3 نقاط.',
      '5. عدد الإلكترونات المنفردة = 1 في أوربيتال 3p¹.',
    ],
    finalResult: 'الدورة 3 · الزمرة الثالثة · 3 نقاط لويس · 1 إلكترون منفرد',
    applyZ: 13,
    applyLabel: 'حلّ Al (13) في الحاسبة',
  },
  {
    id: 'ch1-ex-shared',
    title: 'س 7 / وزاري: الشيء المشترك بين ₃Li و ₁₁Na و ₁₉K',
    statement:
      'اكتب الترتيب الإلكتروني لكل من العناصر (₃Li, ₁₁Na, ₁₉K)، ثم بيّن ما الشيء المشترك بينها في الجدول الدوري.',
    steps: [
      '• ₃Li: 1s² 2s¹ ⇐ الدورة 2، الزمرة الأولى.',
      '• ₁₁Na: 1s² 2s² 2p⁶ 3s¹ ⇐ الدورة 3، الزمرة الأولى.',
      '• ₁₉K: 1s² 2s² 2p⁶ 3s² 3p⁶ 4s¹ ⇐ الدورة 4، الزمرة الأولى.',
      'الشيء المشترك: جميعها تنتهي بإلكترون واحد في الغلاف الخارجي s¹، لذا تشترك في وقوعها في الزمرة الأولى.',
    ],
    finalResult: 'تشترك جميعها في الزمرة الأولى (إلكترون تكافؤ واحد)',
    applyZ: 11,
    applyLabel: 'عرض ₁₁Na في الحاسبة',
  },
  {
    id: 'ch1-ex-he2',
    title: 'تمرين وزاري: الهيليوم ₂He (الحالة الخاصة للزمرة)',
    statement:
      'اكتب الترتيب الإلكتروني لعنصر الهيليوم (Z = 2)، وعيّن دورته وزمرته ورمز لويس.',
    steps: [
      '1. الترتيب الإلكتروني: 1s².',
      '2. الدورة = الأولى (n = 1).',
      '3. الزمرة = الثامنة (الغازات النبيلة) لأن غلافه الأول والأخير ممتلئ بإلكترونين (حالة خاصة).',
      '4. رمز لويس: He مع نقطتين.',
    ],
    finalResult: 'الدورة 1 · الزمرة الثامنة · 0 إلكترونات منفردة',
    applyZ: 2,
    applyLabel: 'حلّ ₂He في الحاسبة',
  },
  {
    id: 'ch1-ex-radii',
    title: 'س 10 / وزاري: الترتيب حسب زيادة أنصاف الأقطار الذرية',
    statement:
      'رتب العناصر الآتية حسب زيادة أنصاف أقطارها الذرية: ₉F, ₆C, ₈O, ₃Li.',
    steps: [
      '1. بكتابة الترتيب الإلكتروني نجد أن جميعها تنتهي بـ (n = 2)، أي تقع في الدورة الثانية.',
      '2. في الدورة الواحدة يقل نصف القطر الذري كلما زاد العدد الذري (لزيادة قوة جذب النواة).',
      '3. الترتيب من الأصغر إلى الأكبر نصف قطر: ₉F < ₈O < ₆C < ₃Li.',
    ],
    finalResult: '₉F < ₈O < ₆C < ₃Li',
    applyZ: 6,
    applyLabel: 'عرض ₆C في الحاسبة',
  },
  {
    id: 'ch1-ex-cl17',
    title: 'تمرين وزاري: الكلور ₁₇Cl (عدد الإلكترونات غير المزدوجة)',
    statement:
      'اكتب الترتيب الإلكتروني لعنصر الكلور (Z = 17)، وبيّن التوزيع في الأوربيتالات ورمز لويس وموقعه في الجدول الدوري.',
    steps: [
      '1. الترتيب الإلكتروني: 1s² 2s² 2p⁶ 3s² 3p⁵.',
      '2. توزيع أوربيتالات 3p⁵ حسب قاعدة هوند: أوربيتالان مزدوجان وأوربيتال واحد منفرد.',
      '3. الدورة = الثالثة (n = 3) · الزمرة = السابعة (2 + 5 = 7 إلكترونات تكافؤ).',
      '4. رمز لويس: Cl محاط بـ 7 نقاط.',
    ],
    finalResult: 'الدورة 3 · الزمرة السابعة · 1 إلكترون منفرد',
    applyZ: 17,
    applyLabel: 'حلّ ₁₇Cl في الحاسبة',
  },
  {
    id: 'ch1-ex-ca20',
    title: 'تمرين: الكالسيوم ₂₀Ca ومستوى الطاقة الثانوي الأخير',
    statement:
      'عنصر الكالسيوم عدده الذري (20): اكتب ترتيبه الإلكتروني وعيّن الدورة والزمرة ورمز لويس.',
    steps: [
      '1. الترتيب الإلكتروني: 1s² 2s² 2p⁶ 3s² 3p⁶ 4s².',
      '2. أعلى مستوى رئيسي n = 4 ⇐ الدورة الرابعة.',
      '3. عدد إلكترونات التكافؤ في 4s² = 2 ⇐ الزمرة الثانية.',
      '4. رمز لويس: Ca محاط بنقطتين.',
    ],
    finalResult: 'الدورة 4 · الزمرة الثانية · نقطتان لويس',
    applyZ: 20,
    applyLabel: 'حلّ ₂₀Ca في الحاسبة',
  },
];

const CH4_PRESET_MAP: Record<string, ConcentrationPresetKey> = {
  'prob-4-1': 'ex4_1',
  'prob-4-3': 'ex4_4',
  'prob-4-4': 'ex4_5',
  'prob-4-5': 'q4_10',
};

export const LabsView: React.FC<LabsViewProps> = ({ initialTool = 'atomic', onSelectTool }) => {
  const [activeTool, setActiveTool] = useState<LabTool>(initialTool);
  const [selectedZ, setSelectedZ] = useState<number | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<{
    key: ConcentrationPresetKey;
    nonce: number;
  } | null>(null);

  const switchTool = (tool: LabTool) => {
    setActiveTool(tool);
    onSelectTool?.(tool);
  };

  const ch4Problems = useMemo(
    () => PROBLEMS_AND_EQUATIONS_BANK.filter((item) => item.chapter === 4),
    []
  );

  const ch4Textbook = useMemo(
    () => TEXTBOOK_SOLUTIONS_BANK.filter((item) => item.chapter === 4),
    []
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl glass-panel p-4 md:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="font-display text-lg md:text-2xl font-bold text-slate-900 dark:text-slate-100">
            المختبر التفاعلي: الفصل الأول والفصل الرابع
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400">
            حل تمارين الترتيب الإلكتروني للفصل الأول وحل مسائل التركيز والكثافة للفصل الرابع بالخطوات الوزارية
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 glass-subtle rounded-xl">
          <button
            type="button"
            onClick={() => switchTool('atomic')}
            aria-pressed={activeTool === 'atomic'}
            className={`relative min-h-[44px] px-4 py-2 rounded-lg text-xs md:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 active:scale-[0.98] ${
              activeTool === 'atomic'
                ? 'text-sky-700 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {activeTool === 'atomic' && (
              <motion.span
                layoutId="lab-tool-active"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-lg bg-white/85 dark:bg-slate-900/85 border border-white/80 dark:border-white/15 shadow-sm -z-10"
              />
            )}
            <Atom className="w-4 h-4 shrink-0" />
            <span>حل تمارين الترتيب الإلكتروني (فصل 1)</span>
          </button>

          <button
            type="button"
            onClick={() => switchTool('concentration')}
            aria-pressed={activeTool === 'concentration'}
            className={`relative min-h-[44px] px-4 py-2 rounded-lg text-xs md:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 active:scale-[0.98] ${
              activeTool === 'concentration'
                ? 'text-sky-700 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {activeTool === 'concentration' && (
              <motion.span
                layoutId="lab-tool-active"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-lg bg-white/85 dark:bg-slate-900/85 border border-white/80 dark:border-white/15 shadow-sm -z-10"
              />
            )}
            <Calculator className="w-4 h-4 shrink-0" />
            <span>مسائل الفصل الرابع (التركيز والكثافة)</span>
          </button>
        </div>
      </section>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTool}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-5"
        >
          {activeTool === 'atomic' ? (
            <>
              <AtomicCalculator externalZ={selectedZ} />

              <section
                aria-label="تمارين الترتيب الإلكتروني المحلولة للفصل الأول"
                data-testid="ch1-solved-exercises"
                className="rounded-2xl glass-panel p-4 md:p-6 space-y-4"
              >
                <div className="border-b border-white/50 dark:border-white/10 pb-3">
                  <h2 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                    حل تمارين الترتيب الإلكتروني للفصل الأول (الكتاب والوزاريات)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    جميع أنماط أسئلة الفصل الأول محلولة بالخطوات مع إمكانية تطبيق العنصر مباشرة في الحاسبة أعلاه
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {CH1_EXERCISES.map((ex) => (
                    <article
                      key={ex.id}
                      className="rounded-xl glass-subtle p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <h3 className="font-display text-sm font-bold text-sky-800 dark:text-sky-300">
                          {ex.title}
                        </h3>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {ex.statement}
                        </p>
                        <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200 bg-white/60 dark:bg-slate-900/55 rounded-lg p-3 border border-white/60 dark:border-white/10">
                          {ex.steps.map((step, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {step}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{ex.finalResult}</span>
                        </span>

                        {typeof ex.applyZ === 'number' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedZ(ex.applyZ ?? null);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-lg glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            <span>{ex.applyLabel}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <>
              <ConcentrationSolver externalPreset={selectedPreset} />

              <section
                aria-label="مسائل الفصل الرابع المحلولة بالخطوات"
                data-testid="ch4-solved-problems"
                className="rounded-2xl glass-panel p-4 md:p-6 space-y-4"
              >
                <div className="border-b border-white/50 dark:border-white/10 pb-3">
                  <h2 className="font-display text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                    مسائل الفصل الرابع المحلولة بالخطوات الوزارية
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    أمثلة وتمارين الكتاب والوزاريات للنسبة الكتلية والحجمية والتركيز والكثافة
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ch4Problems.map((prob) => {
                    const presetKey = CH4_PRESET_MAP[prob.id];
                    return (
                      <article
                        key={prob.id}
                        className="rounded-xl glass-subtle p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display text-sm font-bold text-sky-800 dark:text-sky-300">
                              {prob.title}
                            </h3>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {prob.source}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {prob.statement}
                          </p>
                          <ol className="space-y-1 text-xs text-slate-800 dark:text-slate-200 bg-white/60 dark:bg-slate-900/55 rounded-lg p-3 border border-white/60 dark:border-white/10 tabular-nums">
                            {prob.solutionSteps.map((step, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {step}
                              </li>
                            ))}
                          </ol>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 tabular-nums">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>الناتج: {prob.finalResult}</span>
                          </span>

                          {presetKey && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPreset({ key: presetKey, nonce: Date.now() });
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="min-h-[36px] px-3 py-1 rounded-lg glass-icon-btn text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Play className="w-3 h-3" />
                              <span>تطبيق في الحاسبة</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}

                  {ch4Textbook.map((tb) => (
                    <article
                      key={tb.id}
                      className="rounded-xl glass-subtle p-4 space-y-2.5 md:col-span-2"
                    >
                      <h3 className="font-display text-sm font-bold text-sky-800 dark:text-sky-300">
                        {tb.questionNumber}
                      </h3>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {tb.questionText}
                      </p>
                      <div className="text-xs text-slate-800 dark:text-slate-200 bg-white/60 dark:bg-slate-900/55 rounded-lg p-3 border border-white/60 dark:border-white/10 leading-relaxed tabular-nums">
                        {tb.solution}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
