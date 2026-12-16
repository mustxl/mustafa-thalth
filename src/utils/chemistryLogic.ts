export interface ElementMeta {
  z: number;
  symbol: string;
  nameAr: string;
  latinName?: string;
}

export const CURRICULUM_ELEMENTS: ElementMeta[] = [
  { z: 1, symbol: 'H', nameAr: 'الهيدروجين' },
  { z: 2, symbol: 'He', nameAr: 'الهيليوم' },
  { z: 3, symbol: 'Li', nameAr: 'الليثيوم' },
  { z: 4, symbol: 'Be', nameAr: 'البيريليوم' },
  { z: 5, symbol: 'B', nameAr: 'البورون' },
  { z: 6, symbol: 'C', nameAr: 'الكاربون' },
  { z: 7, symbol: 'N', nameAr: 'النتروجين' },
  { z: 8, symbol: 'O', nameAr: 'الأوكسجين' },
  { z: 9, symbol: 'F', nameAr: 'الفلور' },
  { z: 10, symbol: 'Ne', nameAr: 'النيون' },
  { z: 11, symbol: 'Na', nameAr: 'الصوديوم' },
  { z: 12, symbol: 'Mg', nameAr: 'المغنيسيوم' },
  { z: 13, symbol: 'Al', nameAr: 'الألمنيوم' },
  { z: 14, symbol: 'Si', nameAr: 'السليكون' },
  { z: 15, symbol: 'P', nameAr: 'الفسفور' },
  { z: 16, symbol: 'S', nameAr: 'الكبريت' },
  { z: 17, symbol: 'Cl', nameAr: 'الكلور' },
  { z: 18, symbol: 'Ar', nameAr: 'الأرغون' },
  { z: 19, symbol: 'K', nameAr: 'البوتاسيوم' },
  { z: 20, symbol: 'Ca', nameAr: 'الكالسيوم' },
];

export interface OrbitalSlot {
  up: boolean;
  down: boolean;
}

export interface SubshellOccupancy {
  label: string; // e.g., "1s", "2p"
  n: number;
  subshell: 's' | 'p' | 'd' | 'f';
  electrons: number;
  capacity: number;
  orbitals: OrbitalSlot[];
}

export interface PrincipalShellSummary {
  n: number;
  letter: string; // K, L, M, N
  electrons: number;
}

export interface ElectronConfigResult {
  atomicNumber: number;
  symbol: string;
  nameAr: string;
  notation: string;
  subshells: SubshellOccupancy[];
  principalShells: PrincipalShellSummary[];
  period: number;
  periodWord: string;
  groupNumber: number;
  groupRoman: string;
  block: 's' | 'p' | 'd';
  valenceElectrons: number;
  lewisDots: number;
  unpairedElectrons: number;
  lastSubshellLabel: string;
  filledSPSubshells: SubshellOccupancy[];
  stepsAr: string[];
}

const AUFBAU_ORDER: Array<{ n: number; subshell: 's' | 'p' | 'd'; orbitalCount: number; capacity: number }> = [
  { n: 1, subshell: 's', orbitalCount: 1, capacity: 2 },
  { n: 2, subshell: 's', orbitalCount: 1, capacity: 2 },
  { n: 2, subshell: 'p', orbitalCount: 3, capacity: 6 },
  { n: 3, subshell: 's', orbitalCount: 1, capacity: 2 },
  { n: 3, subshell: 'p', orbitalCount: 3, capacity: 6 },
  { n: 4, subshell: 's', orbitalCount: 1, capacity: 2 },
  { n: 3, subshell: 'd', orbitalCount: 5, capacity: 10 },
  { n: 4, subshell: 'p', orbitalCount: 3, capacity: 6 },
];

const SHELL_LETTERS = ['', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'];
const ROMAN_A_GROUPS = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

export function toSuperscript(num: number): string {
  return String(num)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('');
}

function buildHundOrbitals(orbitalCount: number, electrons: number): OrbitalSlot[] {
  const slots: OrbitalSlot[] = Array.from({ length: orbitalCount }, () => ({ up: false, down: false }));
  let remaining = electrons;

  // Fill spin-up first across all orbitals (Hund's rule)
  for (let i = 0; i < orbitalCount && remaining > 0; i++) {
    slots[i].up = true;
    remaining--;
  }
  // Then pair spin-down
  for (let i = 0; i < orbitalCount && remaining > 0; i++) {
    slots[i].down = true;
    remaining--;
  }
  return slots;
}

export function calculateElectronConfig(atomicNumber: number): ElectronConfigResult {
  if (!Number.isInteger(atomicNumber) || atomicNumber < 1 || atomicNumber > 20) {
    throw new Error('العدد الذري يجب أن يكون عدداً صحيحاً بين 1 و 20');
  }

  const meta = CURRICULUM_ELEMENTS.find((e) => e.z === atomicNumber) ?? {
    z: atomicNumber,
    symbol: `E${atomicNumber}`,
    nameAr: `عنصر (${atomicNumber})`,
  };

  let remaining = atomicNumber;
  const subshells: SubshellOccupancy[] = [];

  for (const item of AUFBAU_ORDER) {
    if (remaining <= 0) break;
    const fill = Math.min(remaining, item.capacity);
    subshells.push({
      label: `${item.n}${item.subshell}`,
      n: item.n,
      subshell: item.subshell,
      electrons: fill,
      capacity: item.capacity,
      orbitals: buildHundOrbitals(item.orbitalCount, fill),
    });
    remaining -= fill;
  }

  const notation = subshells.map((s) => `${s.label}${toSuperscript(s.electrons)}`).join(' ');

  const shellTotals = new Map<number, number>();
  for (const s of subshells) {
    shellTotals.set(s.n, (shellTotals.get(s.n) ?? 0) + s.electrons);
  }
  const principalShells: PrincipalShellSummary[] = Array.from(shellTotals.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([n, electrons]) => ({
      n,
      letter: SHELL_LETTERS[n] ?? `n=${n}`,
      electrons,
    }));

  const maxN = Math.max(...subshells.map((s) => s.n));
  const period = maxN;
  const periodWord = ROMAN_A_GROUPS[period] ?? `${period}`;
  const lastSubshell = subshells[subshells.length - 1];
  const outerShellElectrons = shellTotals.get(maxN) ?? 0;

  let groupNumber = outerShellElectrons;
  let groupRoman = ROMAN_A_GROUPS[groupNumber] ?? `${groupNumber}`;
  let block: 's' | 'p' | 'd' = lastSubshell.subshell === 'd' ? 'd' : lastSubshell.subshell === 'p' ? 'p' : 's';

  if (atomicNumber === 2) {
    // Helium is in Group 8 (noble gases) in the Iraqi textbook despite ending in 1s2
    groupNumber = 8;
    groupRoman = 'الثامنة (الغازات النبيلة)';
  } else if (lastSubshell.subshell === 'd') {
    groupNumber = outerShellElectrons + lastSubshell.electrons;
    groupRoman = `${groupNumber} (انتقالي d)`;
  }

  const valenceElectrons = lastSubshell.subshell === 'd' ? outerShellElectrons : outerShellElectrons;
  const lewisDots = atomicNumber === 2 ? 2 : Math.min(8, valenceElectrons);

  const unpairedElectrons = subshells.reduce(
    (sum, s) => sum + s.orbitals.filter((o) => o.up && !o.down).length,
    0
  );

  const filledSPSubshells = subshells.filter(
    (s) => (s.subshell === 's' || s.subshell === 'p') && s.electrons === s.capacity
  );

  const stepsAr: string[] = [
    `1. الترتيب الإلكتروني حسب مبدأ أوفباو: ${notation}`,
    `2. عدد مستويات الطاقة الرئيسية المشغولة = ${period} (أعلى رقم n)، إذن العنصر يقع في الدورة (${periodWord}).`,
    atomicNumber === 2
      ? '3. حالة خاصة (الهيليوم He): غلافه الأول مشبع بإلكترونين (1s²)، لذا يقع في الزمرة الثامنة (الغازات النبيلة)، ويمتلك نقطتين في رمز لويس.'
      : lastSubshell.subshell === 'd'
        ? `3. ينتهي الترتيب بالمستوى الثانوي (${lastSubshell.label})، وهو من العناصر الانتقالية في المجموعة (${groupRoman}).`
        : `3. عدد الإلكترونات في الغلاف الخارجي الأخير (n=${maxN}) هو (${valenceElectrons})، إذن يقع في الزمرة (${groupRoman}) وتجمع (${block})\u200F.`,
    `4. رمز لويس للعنصر (${meta.symbol}) يحيط به (${lewisDots}) ${lewisDots === 1 ? 'نقطة واحدة' : lewisDots === 2 ? 'نقطتان' : 'نقاط'}.`,
    `5. عدد الإلكترونات المنفردة (غير المزدوجة) = ${unpairedElectrons}.`,
  ];

  return {
    atomicNumber,
    symbol: meta.symbol,
    nameAr: meta.nameAr,
    notation,
    subshells,
    principalShells,
    period,
    periodWord,
    groupNumber,
    groupRoman,
    block,
    valenceElectrons,
    lewisDots,
    unpairedElectrons,
    lastSubshellLabel: lastSubshell.label,
    filledSPSubshells,
    stepsAr,
  };
}

export type ConcentrationProblemType =
  | 'mass_percent'
  | 'volume_percent'
  | 'concentration_gl'
  | 'density_mass_percent';

export interface ConcentrationInput {
  type: ConcentrationProblemType;
  soluteValue?: number; // m1 (g) or V1 (mL)
  solventValue?: number; // m2 (g) or V2 (mL)
  solutionVolume?: number; // V (L or mL)
  volumeUnit?: 'L' | 'mL';
  density?: number; // g/mL
  knownMassPercent?: number; // optional when density + V + %m1 is given to find m1
  knownPercent?: number; // %m1 or %V1 when solving 2-of-3 unknowns in percent modes
}

export interface ConcentrationSuccess {
  ok: true;
  summaryLabel: string;
  primaryResult: string;
  secondaryResult?: string;
  totalValue?: string;
  stepsAr: string[];
}

export interface ConcentrationError {
  ok: false;
  errorAr: string;
}

export type ConcentrationOutput = ConcentrationSuccess | ConcentrationError;

function fmt(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
}

export function solveConcentrationProblem(input: ConcentrationInput): ConcentrationOutput {
  if (input.type === 'mass_percent' || input.type === 'volume_percent') {
    const isMass = input.type === 'mass_percent';
    const vSym = isMass ? 'm' : 'V';
    const unit = isMass ? 'g' : 'mL';
    const kindWord = isMass ? 'كتلة' : 'حجم';
    const pctWord = isMass ? 'الكتلية' : 'الحجمية';

    const hasSolute = input.soluteValue !== undefined;
    const hasSolvent = input.solventValue !== undefined;
    const hasPct = input.knownPercent !== undefined;
    const providedCount = Number(hasSolute) + Number(hasSolvent) + Number(hasPct);

    if (providedCount !== 2) {
      return {
        ok: false,
        errorAr:
          providedCount === 3
            ? 'أدخل قيمتين فقط واترك الخانة الثالثة المجهولة فارغة لحسابها.'
            : 'أدخل قيمتين من الخانات الثلاث، واترك الخانة المجهولة فارغة لحسابها.',
      };
    }

    if (hasSolute && (!Number.isFinite(input.soluteValue) || (input.soluteValue as number) <= 0)) {
      return { ok: false, errorAr: `أدخل قيمة موجبة صحيحة لـ ${kindWord} المذاب (${vSym}₁).` };
    }
    if (hasSolvent && (!Number.isFinite(input.solventValue) || (input.solventValue as number) <= 0)) {
      return { ok: false, errorAr: `أدخل قيمة موجبة صحيحة لـ ${kindWord} المذيب (${vSym}₂).` };
    }
    if (
      hasPct &&
      (!Number.isFinite(input.knownPercent) ||
        (input.knownPercent as number) <= 0 ||
        (input.knownPercent as number) >= 100)
    ) {
      return {
        ok: false,
        errorAr: `النسبة المئوية ${pctWord} للمذاب يجب أن تكون أكبر من 0% وأقل من 100%.`,
      };
    }

    // Case 1: solute + solvent -> find %
    if (hasSolute && hasSolvent) {
      const x1 = input.soluteValue as number;
      const x2 = input.solventValue as number;
      const xT = x1 + x2;
      const p1 = (x1 / xT) * 100;
      const p2 = (x2 / xT) * 100;
      return {
        ok: true,
        summaryLabel: `النسبة المئوية ${pctWord} للمذاب والمذيب`,
        primaryResult: `${fmt(p1)}% (المذاب)`,
        secondaryResult: `${fmt(p2)}% (المذيب)`,
        totalValue: `${vSym}ₜ = ${fmt(xT)} ${unit}`,
        stepsAr: [
          `${vSym}₁ (${kindWord} المذاب) = ${fmt(x1)} ${unit} ، ${vSym}₂ (${kindWord} المذيب) = ${fmt(x2)} ${unit}`,
          `${kindWord} المحلول الكلي: ${vSym}ₜ = ${vSym}₁ + ${vSym}₂ = ${fmt(x1)} + ${fmt(x2)} = ${fmt(xT)} ${unit}`,
          `النسبة ${pctWord} للمذاب = (${vSym}₁ / ${vSym}ₜ) × 100% = (${fmt(x1)} / ${fmt(xT)}) × 100% = ${fmt(p1)}%`,
          `النسبة ${pctWord} للمذيب = (${vSym}₂ / ${vSym}ₜ) × 100% = (${fmt(x2)} / ${fmt(xT)}) × 100% = ${fmt(p2)}%`,
        ],
      };
    }

    // Case 2: solvent + %solute -> find solute
    if (hasSolvent && hasPct) {
      const x2 = input.solventValue as number;
      const p1 = input.knownPercent as number;
      const p2 = 100 - p1;
      const x1 = (p1 * x2) / p2;
      const xT = x1 + x2;
      return {
        ok: true,
        summaryLabel: `حساب ${kindWord} المذاب (${vSym}₁) من النسبة ${pctWord} و${kindWord} المذيب`,
        primaryResult: `${vSym}₁ = ${fmt(x1)} ${unit}`,
        secondaryResult: `${fmt(p2)}% (المذيب)`,
        totalValue: `${vSym}ₜ = ${fmt(xT)} ${unit}`,
        stepsAr: [
          `${vSym}₂ (${kindWord} المذيب) = ${fmt(x2)} ${unit} ، النسبة ${pctWord} للمذاب = ${fmt(p1)}%`,
          `من قانون النسبة ${pctWord}: ${fmt(p1)}% = (${vSym}₁ / (${vSym}₁ + ${fmt(x2)})) × 100%`,
          `${vSym}₁ = (${fmt(p1)} × ${fmt(x2)}) / (100 - ${fmt(p1)}) = ${fmt(p1 * x2)} / ${fmt(p2)} = ${fmt(x1)} ${unit}`,
          `${kindWord} المحلول الكلي: ${vSym}ₜ = ${vSym}₁ + ${vSym}₂ = ${fmt(x1)} + ${fmt(x2)} = ${fmt(xT)} ${unit}`,
        ],
      };
    }

    // Case 3: solute + %solute -> find solvent
    const x1 = input.soluteValue as number;
    const p1 = input.knownPercent as number;
    const p2 = 100 - p1;
    const xT = (x1 * 100) / p1;
    const x2 = xT - x1;
    return {
      ok: true,
      summaryLabel: `حساب ${kindWord} المذيب (${vSym}₂) من النسبة ${pctWord} و${kindWord} المذاب`,
      primaryResult: `${vSym}₂ = ${fmt(x2)} ${unit}`,
      secondaryResult: `${fmt(p2)}% (المذيب)`,
      totalValue: `${vSym}ₜ = ${fmt(xT)} ${unit}`,
      stepsAr: [
        `${vSym}₁ (${kindWord} المذاب) = ${fmt(x1)} ${unit} ، النسبة ${pctWord} للمذاب = ${fmt(p1)}%`,
        `من قانون النسبة ${pctWord}: ${fmt(p1)}% = (${fmt(x1)} / ${vSym}ₜ) × 100% ⇐ ${vSym}ₜ = (${fmt(x1)} × 100) / ${fmt(p1)} = ${fmt(xT)} ${unit}`,
        `${kindWord} المذيب: ${vSym}₂ = ${vSym}ₜ - ${vSym}₁ = ${fmt(xT)} - ${fmt(x1)} = ${fmt(x2)} ${unit}`,
        `النسبة ${pctWord} للمذيب = 100% - ${fmt(p1)}% = ${fmt(p2)}%`,
      ],
    };
  }

  if (input.type === 'concentration_gl') {
    const m = input.soluteValue;
    const rawV = input.solutionVolume;
    const unit = input.volumeUnit ?? 'L';
    if (m === undefined || rawV === undefined || !Number.isFinite(m) || !Number.isFinite(rawV) || m <= 0 || rawV <= 0) {
      return { ok: false, errorAr: 'أدخل قيماً موجبة صحيحة لكتلة المذاب (g) وحجم المحلول.' };
    }
    const vInLiters = unit === 'mL' ? rawV / 1000 : rawV;
    const conc = m / vInLiters;
    const steps: string[] = [
      `كتلة المذاب (m) = ${fmt(m)} g`,
      unit === 'mL'
        ? `نحول الحجم من mL إلى L: V = ${fmt(rawV)} / 1000 = ${fmt(vInLiters)} L`
        : `حجم المحلول (V) = ${fmt(vInLiters)} L`,
      `التركيز (g/L) = m(g) / V(L) = ${fmt(m)} / ${fmt(vInLiters)} = ${fmt(conc)} g/L`,
    ];
    return {
      ok: true,
      summaryLabel: 'التركيز بالكتلة / الحجم (g/L)',
      primaryResult: `${fmt(conc)} g/L`,
      totalValue: `V = ${fmt(vInLiters)} L`,
      stepsAr: steps,
    };
  }

  // density_mass_percent: either soluteValue (m1) is provided to find %m1, or knownMassPercent (%m1) is provided to find m1
  const rho = input.density;
  const volMl = input.solutionVolume;
  if (rho === undefined || volMl === undefined || !Number.isFinite(rho) || !Number.isFinite(volMl) || rho <= 0 || volMl <= 0) {
    return { ok: false, errorAr: 'أدخل قيمة موجبة للكثافة ρ (g/mL) وحجم المحلول V (mL).' };
  }
  const mT = rho * volMl;

  if (input.soluteValue !== undefined && Number.isFinite(input.soluteValue) && input.soluteValue > 0) {
    if (input.soluteValue > mT) {
      return { ok: false, errorAr: `كتلة المذاب (${fmt(input.soluteValue)} g) لا يمكن أن تتجاوز كتلة المحلول الكلية (${fmt(mT)} g).` };
    }
    const pct = (input.soluteValue / mT) * 100;
    return {
      ok: true,
      summaryLabel: 'النسبة المئوية الكتلية باستخدام الكثافة',
      primaryResult: `${fmt(pct)}%`,
      totalValue: `mₜ = ${fmt(mT)} g`,
      stepsAr: [
        `نحسب كتلة المحلول الكلية من قانون الكثافة: ρ = mₜ / V`,
        `mₜ = ρ × V = ${fmt(rho)} × ${fmt(volMl)} = ${fmt(mT)} g`,
        `النسبة الكتلية للمذاب = (m₁ / mₜ) × 100% = (${fmt(input.soluteValue)} / ${fmt(mT)}) × 100% = ${fmt(pct)}%`,
      ],
    };
  }

  if (input.knownMassPercent !== undefined && Number.isFinite(input.knownMassPercent) && input.knownMassPercent > 0 && input.knownMassPercent < 100) {
    const m1 = (input.knownMassPercent * mT) / 100;
    return {
      ok: true,
      summaryLabel: 'حساب كتلة المذاب باستخدام الكثافة والنسبة الكتلية',
      primaryResult: `m₁ = ${fmt(m1)} g`,
      totalValue: `mₜ = ${fmt(mT)} g`,
      stepsAr: [
        `نحسب كتلة المحلول الكلية: mₜ = ρ × V = ${fmt(rho)} × ${fmt(volMl)} = ${fmt(mT)} g`,
        `من قانون النسبة الكتلية: ${fmt(input.knownMassPercent)}% = (m₁ / ${fmt(mT)}) × 100%`,
        `m₁ = (${fmt(input.knownMassPercent)} × ${fmt(mT)}) / 100 = ${fmt(m1)} g`,
      ],
    };
  }

  return { ok: false, errorAr: 'أدخل إما كتلة المذاب (m₁) لحساب النسبة، أو النسبة المئوية (%m) لحساب كتلة المذاب.' };
}

export function normalizeArabicSearch(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export interface SearchableCurriculumItem {
  chapter: number;
}

export function filterCurriculumItems<T extends SearchableCurriculumItem>(
  items: T[],
  chapterFilter: number | 'all',
  query: string,
  textExtractor: (item: T) => string[]
): T[] {
  const normQuery = normalizeArabicSearch(query);
  return items.filter((item) => {
    if (chapterFilter !== 'all' && item.chapter !== chapterFilter) return false;
    if (!normQuery) return true;
    const haystack = normalizeArabicSearch(textExtractor(item).join(' '));
    return haystack.includes(normQuery);
  });
}

export type ExamRound = 'التمهيدي' | 'الدور الأول' | 'الدور الثاني' | 'الدور الثالث';

export interface MinisterialItemLike {
  year: number;
  round: ExamRound;
  chapter: number;
  category: string;
  question: string;
  answer: string;
}

export function filterMinisterialItems<T extends MinisterialItemLike>(
  items: T[],
  filters: {
    year: number | 'all';
    round: ExamRound | 'all';
    chapter: number | 'all';
    query: string;
  }
): T[] {
  const normQuery = normalizeArabicSearch(filters.query);
  return items.filter((item) => {
    if (filters.year !== 'all' && item.year !== filters.year) return false;
    if (filters.round !== 'all' && item.round !== filters.round) return false;
    if (filters.chapter !== 'all' && item.chapter !== filters.chapter) return false;
    if (!normQuery) return true;
    const haystack = normalizeArabicSearch(`${item.question} ${item.answer} ${item.category}`);
    return haystack.includes(normQuery);
  });
}
