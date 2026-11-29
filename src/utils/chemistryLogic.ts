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
  groupNumber: number;
  groupRoman: string;
  block: 's' | 'p' | 'd';
  valenceElectrons: number;
  lewisDots: number;
  unpairedElectrons: number;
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
  if (!Number.isInteger(atomicNumber) || atomicNumber < 1 || atomicNumber > 36) {
    throw new Error('العدد الذري يجب أن يكون عدداً صحيحاً بين 1 و 36');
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

  const stepsAr: string[] = [
    `1. الترتيب الإلكتروني حسب مبدأ أوفباو: ${notation}`,
    `2. عدد مستويات الطاقة الرئيسية المشغولة = ${period} (أعلى رقم n)، إذن العنصر يقع في الدورة (${period}).`,
    atomicNumber === 2
      ? '3. حالة خاصة (الهيليوم He): غلافه الأول مشبع بإلكترونين (1s²)، لذا يقع في الزمرة الثامنة (الغازات النبيلة)، ويمتلك نقطتين في رمز لويس.'
      : lastSubshell.subshell === 'd'
        ? `3. ينتهي الترتيب بالمستوى الثانوي (${lastSubshell.label})، وهو من العناصر الانتقالية في المجموعة (${groupRoman}).`
        : `3. عدد الإلكترونات في الغلاف الخارجي الأخير (n=${maxN}) هو (${valenceElectrons})، إذن يقع في الزمرة (${groupRoman}) وتجمع (${block}).`,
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
    groupNumber,
    groupRoman,
    block,
    valenceElectrons,
    lewisDots,
    unpairedElectrons,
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
  if (input.type === 'mass_percent') {
    const m1 = input.soluteValue;
    const m2 = input.solventValue;
    if (m1 === undefined || m2 === undefined || !Number.isFinite(m1) || !Number.isFinite(m2) || m1 <= 0 || m2 <= 0) {
      return { ok: false, errorAr: 'أدخل قيماً موجبة صحيحة لكتلة المذاب (m₁) وكتلة المذيب (m₂) بالغرام.' };
    }
    const mT = m1 + m2;
    const p1 = (m1 / mT) * 100;
    const p2 = (m2 / mT) * 100;
    return {
      ok: true,
      summaryLabel: 'النسبة المئوية الكتلية للمذاب والمذيب',
      primaryResult: `${fmt(p1)}% (المذاب)`,
      secondaryResult: `${fmt(p2)}% (المذيب)`,
      totalValue: `mₜ = ${fmt(mT)} g`,
      stepsAr: [
        `m₁ (كتلة المذاب) = ${fmt(m1)} g ، m₂ (كتلة المذيب) = ${fmt(m2)} g`,
        `كتلة المحلول الكلية: mₜ = m₁ + m₂ = ${fmt(m1)} + ${fmt(m2)} = ${fmt(mT)} g`,
        `النسبة الكتلية للمذاب = (m₁ / mₜ) × 100% = (${fmt(m1)} / ${fmt(mT)}) × 100% = ${fmt(p1)}%`,
        `النسبة الكتلية للمذيب = (m₂ / mₜ) × 100% = (${fmt(m2)} / ${fmt(mT)}) × 100% = ${fmt(p2)}%`,
      ],
    };
  }

  if (input.type === 'volume_percent') {
    const v1 = input.soluteValue;
    const v2 = input.solventValue;
    if (v1 === undefined || v2 === undefined || !Number.isFinite(v1) || !Number.isFinite(v2) || v1 <= 0 || v2 <= 0) {
      return { ok: false, errorAr: 'أدخل قيماً موجبة صحيحة لحجم المذاب (V₁) وحجم المذيب (V₂).' };
    }
    const vT = v1 + v2;
    const p1 = (v1 / vT) * 100;
    const p2 = (v2 / vT) * 100;
    return {
      ok: true,
      summaryLabel: 'النسبة المئوية الحجمية للمذاب والمذيب',
      primaryResult: `${fmt(p1)}% (المذاب)`,
      secondaryResult: `${fmt(p2)}% (المذيب)`,
      totalValue: `Vₜ = ${fmt(vT)} mL`,
      stepsAr: [
        `V₁ (حجم المذاب) = ${fmt(v1)} mL ، V₂ (حجم المذيب) = ${fmt(v2)} mL`,
        `حجم المحلول الكلي: Vₜ = V₁ + V₂ = ${fmt(v1)} + ${fmt(v2)} = ${fmt(vT)} mL`,
        `النسبة الحجمية للمذاب = (V₁ / Vₜ) × 100% = (${fmt(v1)} / ${fmt(vT)}) × 100% = ${fmt(p1)}%`,
        `النسبة الحجمية للمذيب = (V₂ / Vₜ) × 100% = (${fmt(v2)} / ${fmt(vT)}) × 100% = ${fmt(p2)}%`,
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
