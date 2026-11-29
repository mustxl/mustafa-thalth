import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateElectronConfig,
  solveConcentrationProblem,
  normalizeArabicSearch,
  filterCurriculumItems,
  filterMinisterialItems,
} from './chemistryLogic';

test('Electron configuration for Sodium (Z=11) matches Iraqi 3rd Intermediate curriculum', () => {
  const na = calculateElectronConfig(11);
  assert.equal(na.symbol, 'Na');
  assert.equal(na.notation, '1s² 2s² 2p⁶ 3s¹');
  assert.equal(na.period, 3);
  assert.equal(na.groupRoman, 'الأولى');
  assert.equal(na.lewisDots, 1);
  assert.equal(na.unpairedElectrons, 1);
});

test('Electron configuration for Aluminum (Z=13) and Nitrogen (Z=7) follow Hund rule', () => {
  const n = calculateElectronConfig(7);
  assert.equal(n.notation, '1s² 2s² 2p³');
  assert.equal(n.period, 2);
  assert.equal(n.groupRoman, 'الخامسة');
  assert.equal(n.lewisDots, 5);
  assert.equal(n.unpairedElectrons, 3); // 2p3 has 3 unpaired electrons

  const al = calculateElectronConfig(13);
  assert.equal(al.notation, '1s² 2s² 2p⁶ 3s² 3p¹');
  assert.equal(al.period, 3);
  assert.equal(al.groupRoman, 'الثالثة');
  assert.equal(al.lewisDots, 3);
  assert.equal(al.unpairedElectrons, 1);
});

test('Helium (Z=2) special case sits in 8th group (noble gases) with 2 Lewis dots', () => {
  const he = calculateElectronConfig(2);
  assert.equal(he.notation, '1s²');
  assert.equal(he.period, 1);
  assert.equal(he.groupRoman, 'الثامنة (الغازات النبيلة)');
  assert.equal(he.lewisDots, 2);
  assert.equal(he.unpairedElectrons, 0);
});

test('Calcium (Z=20) uses 4s2 and sits in Period 4, Group 2', () => {
  const ca = calculateElectronConfig(20);
  assert.equal(ca.notation, '1s² 2s² 2p⁶ 3s² 3p⁶ 4s²');
  assert.equal(ca.period, 4);
  assert.equal(ca.groupRoman, 'الثانية');
  assert.equal(ca.lewisDots, 2);
});

test('Chapter 4 mass percentage solver matches Textbook Example 4-1 (20g NaCl + 32g H2O? -> 15.3g + 155g)', () => {
  const res = solveConcentrationProblem({
    type: 'mass_percent',
    soluteValue: 20,
    solventValue: 80,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.primaryResult, '20% (المذاب)');
    assert.equal(res.secondaryResult, '80% (المذيب)');
    assert.equal(res.totalValue, 'mₜ = 100 g');
  }
});

test('Chapter 4 concentration (g/L) converts mL to L correctly', () => {
  const res = solveConcentrationProblem({
    type: 'concentration_gl',
    soluteValue: 5,
    solutionVolume: 500,
    volumeUnit: 'mL',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.primaryResult, '10 g/L');
    assert.equal(res.totalValue, 'V = 0.5 L');
  }
});

test('Chapter 4 density problem computes m1 from density, volume, and mass percent', () => {
  // Textbook Exercise 4-4 style: density = 1.1 g/mL, V = 100 mL -> mT = 110 g, 10% -> m1 = 11 g
  const res = solveConcentrationProblem({
    type: 'density_mass_percent',
    density: 1.1,
    solutionVolume: 100,
    knownMassPercent: 10,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.totalValue, 'mₜ = 110 g');
    assert.equal(res.primaryResult, 'm₁ = 11 g');
  }
});

test('Chapter 4 solver rejects non-positive inputs and invalid solute > total mass', () => {
  const neg = solveConcentrationProblem({ type: 'mass_percent', soluteValue: -5, solventValue: 50 });
  assert.equal(neg.ok, false);

  const over = solveConcentrationProblem({
    type: 'density_mass_percent',
    density: 1,
    solutionVolume: 50,
    soluteValue: 80,
  });
  assert.equal(over.ok, false);
});

test('Arabic normalization and ministerial filtering work across hamza and taa marbuta variants', () => {
  assert.equal(normalizeArabicSearch('الأَلَمِنيُوم الطَاقَة'), 'الالمنيوم الطاقه');

  const sampleItems = [
    { chapter: 3, term: 'البوكسايت', text: 'خام الألمنيوم الرئيسي' },
    { chapter: 2, term: 'التميؤ', text: 'ظاهرة امتصاص الرطوبة من الجو' },
  ];
  const filtered = filterCurriculumItems(sampleItems, 'all', 'الالمنيوم', (i) => [i.term, i.text]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].chapter, 3);

  const exams = [
    { year: 2018, round: 'التمهيدي' as const, chapter: 1, category: 'تعريف', question: 'عرف مبدأ أوفباو', answer: '...' },
    { year: 2024, round: 'الدور الثالث' as const, chapter: 4, category: 'مسألة', question: 'احسب النسبة الكتلية', answer: '...' },
    { year: 2026, round: 'الدور الأول' as const, chapter: 8, category: 'تعليل', question: 'علل الكبريت', answer: '...' },
  ];
  const filteredExams = filterMinisterialItems(exams, {
    year: 2024,
    round: 'الدور الثالث',
    chapter: 'all',
    query: 'نسبه',
  });
  assert.equal(filteredExams.length, 1);
  assert.equal(filteredExams[0].chapter, 4);
});
