import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultProgress,
  sanitizeProgressState,
  toggleChapterComplete,
  toggleBookmark,
  recordQuizCompletion,
  resetMalzamaPageAnswers,
  buildQuickQuiz,
  buildFlashcards,
  resolveBookmarkedItems,
  answerFromLocalCurriculum,
} from './studyProgress';
import {
  MALZAMA_PAGES,
  MALZAMA_CHAPTER_RANGES,
  MALZAMA_FIRST_PAGE,
  MALZAMA_LAST_PAGE,
  getMalzamaPage,
  getMalzamaPageImage,
  getMalzamaChapterPages,
  getMalzamaChapterStartPage,
  getChapterIdForMalzamaPage,
  searchMalzamaPages,
  evaluateMalzamaPageQuiz,
  getMalzamaCompletionStats,
  extractMalzamaPageQAs,
} from '../data/malzama/index';

test('sanitizeProgressState keeps valid fields and rejects corrupt input', () => {
  const defaults = createDefaultProgress();
  assert.deepEqual(sanitizeProgressState(null), defaults);

  const sanitized = sanitizeProgressState({
    theme: 'dark',
    colorTheme: 'pink',
    lastChapterId: 4,
    lastMalzamaPage: 48,
    completedChapters: [3, 1, 3, 99, -1],
    bookmarkedIds: ['def-1-1', '', 'def-1-1'],
    mcqAnswers: { 'mcq-1': 'الماء', bad: 123 },
    malzamaAnswers: { 'mp-2-1': 'كرة دقيقة صلبة غير قابلة للانقسام', bad: 99 },
    quizzesCompleted: 2,
    bestQuizPercent: 80,
  });

  assert.equal(sanitized.theme, 'dark');
  assert.equal(sanitized.colorTheme, 'pink');
  assert.equal(sanitized.lastChapterId, 4);
  assert.equal(sanitized.lastMalzamaPage, 48);
  assert.deepEqual(sanitized.completedChapters, [1, 3]);
  assert.deepEqual(sanitized.bookmarkedIds, ['def-1-1']);
  assert.deepEqual(sanitized.mcqAnswers, { 'mcq-1': 'الماء' });
  assert.deepEqual(sanitized.malzamaAnswers, { 'mp-2-1': 'كرة دقيقة صلبة غير قابلة للانقسام' });
  assert.equal(sanitized.quizzesCompleted, 2);
  assert.equal(sanitized.bestQuizPercent, 80);

  // Page 1 is the uploaded cover; out-of-range values reset safely to page 1; invalid colorTheme defaults to sky
  assert.equal(sanitizeProgressState({ colorTheme: 'emerald' }).colorTheme, 'emerald');
  assert.equal(sanitizeProgressState({ colorTheme: 'liquid' }).colorTheme, 'liquid');
  assert.equal(sanitizeProgressState({ colorTheme: 'invalid-theme' }).colorTheme, 'sky');
  assert.equal(sanitizeProgressState({ lastMalzamaPage: 1 }).lastMalzamaPage, 1);
  assert.equal(sanitizeProgressState({ lastMalzamaPage: 0 }).lastMalzamaPage, 1);
  assert.equal(sanitizeProgressState({ lastMalzamaPage: 999 }).lastMalzamaPage, 1);
});

test('toggleChapterComplete adds, sorts, and removes chapter IDs cleanly', () => {
  let state = createDefaultProgress();
  state = toggleChapterComplete(state, 4);
  state = toggleChapterComplete(state, 1);
  assert.deepEqual(state.completedChapters, [1, 4]);

  state = toggleChapterComplete(state, 1);
  assert.deepEqual(state.completedChapters, [4]);

  // Invalid chapter ID is ignored
  state = toggleChapterComplete(state, 12);
  assert.deepEqual(state.completedChapters, [4]);
});

test('toggleBookmark and resolveBookmarkedItems round-trip saved study items', () => {
  let state = createDefaultProgress();
  state = toggleBookmark(state, 'def-1-1');
  state = toggleBookmark(state, 'min-2018-t-1');
  assert.equal(state.bookmarkedIds.length, 2);

  const items = resolveBookmarkedItems(state.bookmarkedIds);
  assert.equal(items.length, 2);
  assert.equal(items[0].kindLabel, 'تعريف');
  assert.ok(items[1].kindLabel.includes('وزاري 2018'));

  state = toggleBookmark(state, 'def-1-1');
  assert.deepEqual(state.bookmarkedIds, ['min-2018-t-1']);
});

test('recordQuizCompletion increments counter and keeps highest percentage', () => {
  let state = createDefaultProgress();
  state = recordQuizCompletion(state, 4, 5);
  assert.equal(state.quizzesCompleted, 1);
  assert.equal(state.bestQuizPercent, 80);

  state = recordQuizCompletion(state, 3, 5);
  assert.equal(state.quizzesCompleted, 2);
  assert.equal(state.bestQuizPercent, 80);
});

test('buildQuickQuiz returns requested number of unique items and filters by chapter', () => {
  const allQuiz = buildQuickQuiz('all', 5, 0);
  assert.equal(allQuiz.length, 5);
  const uniqueIds = new Set(allQuiz.map((q) => q.id));
  assert.equal(uniqueIds.size, 5);

  const rotated = buildQuickQuiz('all', 5, 1);
  assert.equal(rotated.length, 5);
  assert.notDeepEqual(
    allQuiz.map((q) => q.id),
    rotated.map((q) => q.id)
  );

  const ch1Quiz = buildQuickQuiz(1, 5, 0);
  assert.ok(ch1Quiz.length > 0);
  assert.ok(ch1Quiz.every((q) => q.chapter === 1));
});

test('buildFlashcards combines definitions and reasons for active recall', () => {
  const ch1Cards = buildFlashcards(1);
  assert.ok(ch1Cards.length > 4);
  assert.ok(ch1Cards.every((c) => c.chapter === 1));
  assert.ok(ch1Cards.some((c) => c.kindLabel === 'تعريف'));
  assert.ok(ch1Cards.some((c) => c.kindLabel === 'تعليل'));
});

test('answerFromLocalCurriculum resolves verbatim textbook topics without network or API key', () => {
  const defReply = answerFromLocalCurriculum('ما هو التميؤ؟');
  assert.ok(defReply.includes('ظاهرة امتصاص الرطوبة من الجو والتحول إلى مادة مبتلة'));
  assert.ok(defReply.includes('نص الكتاب والملزمة'));

  const tbReply = answerFromLocalCurriculum('منطقة التكرير البوكسايت');
  assert.ok(tbReply.includes('البوكسايت') || tbReply.includes('الألومينا'));

  const chReply = answerFromLocalCurriculum('لخص الفصل 1');
  assert.ok(chReply.includes('الفصل الأول'));

  const emptyReply = answerFromLocalCurriculum('   ');
  assert.ok(emptyReply.includes('اكتب سؤالك'));
});

test('Malzama dataset covers all 145 contiguous pages (2..146) across Ch.1..9 with 2+ valid questions per page', () => {
  assert.equal(MALZAMA_PAGES.length, MALZAMA_LAST_PAGE - MALZAMA_FIRST_PAGE + 1);
  assert.equal(MALZAMA_PAGES[0].pageNumber, 2);
  assert.equal(MALZAMA_PAGES[MALZAMA_PAGES.length - 1].pageNumber, 146);

  for (let p = 2; p <= 146; p++) {
    const page = getMalzamaPage(p);
    assert.ok(page, `Missing Malzama page ${p}`);
    assert.ok(page.lines.length >= 2, `Page ${p} has too few lines`);
    assert.ok(page.topicTitle.trim().length > 0, `Page ${p} has empty topicTitle`);
    assert.ok(page.questions.length >= 2, `Page ${p} must have at least 2 end-of-page questions`);
    assert.equal(page.chapterId, getChapterIdForMalzamaPage(p), `Page ${p} chapter mismatch`);

    for (const q of page.questions) {
      assert.ok(q.prompt.trim().length > 0, `Empty prompt on ${q.id}`);
      assert.ok(q.options.includes(q.correctAnswer), `Correct answer missing from options on ${q.id}`);
      assert.ok(q.explanation.trim().length > 0, `Empty explanation on ${q.id}`);
    }

    if (page.diagramImage) {
      const diskPath = path.resolve(process.cwd(), 'public', page.diagramImage.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), `Diagram image missing on disk: ${diskPath}`);
    }

    const origPageImagePath = getMalzamaPageImage(p);
    assert.equal(origPageImagePath, `/malzama-pages/page-${p}.jpg`);
    const origDiskPath = path.resolve(process.cwd(), 'public', origPageImagePath.replace(/^\//, ''));
    assert.ok(fs.existsSync(origDiskPath), `Original Malzama page image missing: ${origDiskPath}`);
    assert.ok(fs.statSync(origDiskPath).size > 5000, `Original Malzama page image empty: ${origDiskPath}`);
  }

  const coverImagePath = getMalzamaPageImage(1);
  assert.equal(coverImagePath, '/assets/aistudio/image_dd4c1d1d.png');
  const coverDiskPath = path.resolve(process.cwd(), 'public', coverImagePath.replace(/^\//, ''));
  assert.ok(fs.existsSync(coverDiskPath), 'Malzama cover image missing');

  for (const range of MALZAMA_CHAPTER_RANGES) {
    const chPages = getMalzamaChapterPages(range.chapterId);
    assert.equal(chPages.length, range.endPage - range.startPage + 1);
    assert.equal(getMalzamaChapterStartPage(range.chapterId), range.startPage);
  }
});

test('Malzama search, per-page quiz evaluation, and answer reset work accurately', () => {
  const frashHits = searchMalzamaPages('فراش');
  assert.ok(frashHits.some((p) => p.pageNumber === 119 || p.chapterId === 8));

  const pageNumberHits = searchMalzamaPages('48');
  assert.equal(pageNumberHits.length, 1);
  assert.equal(pageNumberHits[0].pageNumber, 48);

  const page2 = getMalzamaPage(2)!;
  let state = createDefaultProgress();
  state.malzamaAnswers[page2.questions[0].id] = page2.questions[0].correctAnswer;
  state.malzamaAnswers[page2.questions[1].id] = page2.questions[1].correctAnswer;

  const evalSummary = evaluateMalzamaPageQuiz(page2, state.malzamaAnswers);
  assert.equal(evalSummary.answeredCount, 2);
  assert.equal(evalSummary.correctCount, 2);
  assert.equal(evalSummary.isComplete, true);
  assert.equal(evalSummary.isAllCorrect, true);

  const stats = getMalzamaCompletionStats(state.malzamaAnswers);
  assert.deepEqual(stats.completedPages, [2]);
  assert.deepEqual(stats.passedPages, [2]);

  state = resetMalzamaPageAnswers(
    state,
    page2.questions.map((q) => q.id)
  );
  assert.equal(evaluateMalzamaPageQuiz(page2, state.malzamaAnswers).answeredCount, 0);
});

test('extractMalzamaPageQAs extracts verbatim (س / وزاري / ؟ / علل / عرف) questions & answers without Roman groups', () => {
  const p2 = extractMalzamaPageQAs(2);
  assert.ok(p2.length >= 4, 'Page 2 should extract Dalton, Thomson, Rutherford, and planetary-model Q&As');
  assert.ok(p2.some((q) => q.question.includes('دالتون') && q.answer.includes('كرة دقيقة صلبة')));
  assert.ok(p2.some((q) => q.tags.includes('علل') && q.question.includes('الكوكبي')));

  const p7 = extractMalzamaPageQAs(7);
  assert.ok(p7.some((q) => q.tags.includes('علل') && q.answer.includes('عقارب الساعة')));

  const p37 = extractMalzamaPageQAs(37);
  assert.ok(p37.some((q) => q.tags.includes('علل') && q.question.includes('الملح العادي')));

  const p81 = extractMalzamaPageQAs(81);
  assert.ok(p81.some((q) => q.tags.includes('عرف') && q.question.includes('ماء الزجاج') && q.answer.includes('سليكات الصوديوم')));

  const p128 = extractMalzamaPageQAs(128);
  assert.ok(p128.length >= 2);
  assert.ok(p128.some((q) => q.question.includes('عامل مجفف') && q.answer.includes('ماء الكاربون')));

  const p143 = extractMalzamaPageQAs(143);
  assert.ok(p143.length >= 3);
  assert.ok(p143.every((q) => !/\bVIIA\b/.test(q.question) && !/\bVIIA\b/.test(q.answer)));

  const totalExtracted = MALZAMA_PAGES.reduce((sum, p) => sum + extractMalzamaPageQAs(p.pageNumber).length, 0);
  assert.ok(totalExtracted > 250, `Expected broad verbatim Q&A coverage across Malzama, got ${totalExtracted}`);
});

test('extractMalzamaPageQAs captures complete multi-line questions whether وزاري appears before, after, inline, or on a separate line', () => {
  // وزاري before heading/question (p4, p50, p77, p106)
  const p4 = extractMalzamaPageQAs(4);
  assert.ok(p4.some((q) => q.question.includes('النظرية الذرية الحديثة') && q.question.includes('وزاري 2012') && q.answer.includes('نواة')));

  const p50 = extractMalzamaPageQAs(50);
  assert.ok(
    p50.some(
      (q) =>
        q.question.includes('وزاري مكرر') &&
        q.question.includes('الاوكسجين والاركون والنتروجين') &&
        q.answer.startsWith('بسبب ان قوة الألمنيوم')
    )
  );

  const p106 = extractMalzamaPageQAs(106);
  assert.ok(p106.some((q) => q.question.includes('غاز الأمونيا NH₃') && q.question.includes('وزاري') && q.answer.includes('تحلل')));

  // Multi-line question starting BEFORE (وزاري ...) at the end (p38, p113, p36)
  const p38 = extractMalzamaPageQAs(38);
  assert.ok(
    p38.some(
      (q) =>
        q.question.includes('عند ترك حبيبات هيدروكسيد الصوديوم NaOH') &&
        q.question.includes('وزاري 2011 د 1') &&
        q.answer.includes('تتميء حبيبات NaOH')
    )
  );

  const p113 = extractMalzamaPageQAs(113);
  assert.ok(
    p113.some(
      (q) =>
        q.question.includes('قارن بين خواص الفسفور الابيض وخواص الفسفور الاحمر') &&
        q.question.includes('سام ام غير سام') &&
        q.question.includes('وزاري مكرر') &&
        q.answer.includes('شبه شفاف ابيض اللون')
    )
  );

  const p36 = extractMalzamaPageQAs(36);
  assert.ok(
    p36.some(
      (q) =>
        q.question.includes('أشرح طريقي استخراج ملح الطعام NaCl') &&
        q.question.includes('مياه البحر') &&
        q.answer.includes('ملاحات الفاو')
    )
  );

  // Multi-line definitions ending with (وزاري ...) or containing inline وزاري (p7, p56, p121, p127)
  const p7 = extractMalzamaPageQAs(7);
  assert.ok(p7.some((q) => q.question.includes('مبدأ اوفباو') && q.question.includes('وزاري 2013') && q.answer.includes('الاعلى طاقة')));

  const p56 = extractMalzamaPageQAs(56);
  assert.ok(p56.some((q) => q.question.includes('المحلول') && q.question.includes('وزاري مكرر') && q.answer.includes('خليط متجانس')));

  const p121 = extractMalzamaPageQAs(121);
  assert.ok(p121.some((q) => q.question.includes('الكبريت المعيني') && q.question.includes('وزاري') && q.answer.includes('اكثر صور الكبريت شيوعا')));

  const p127 = extractMalzamaPageQAs(127);
  assert.ok(p127.some((q) => q.question.includes('وزاري مهم') && q.answer.includes('سائل عديم اللون زيتي القوام')));

  // No extracted question across the entire 145-page dataset should start directly with a truncated year/tag fragment
  for (const page of MALZAMA_PAGES) {
    for (const qa of extractMalzamaPageQAs(page.pageNumber)) {
      assert.ok(!/^\(?\s*20\d{2}/.test(qa.question), `Truncated year-only question on p.${page.pageNumber}: ${qa.question}`);
      assert.ok(!/^وزاري\s*$/.test(qa.question), `Bare وزاري-only question on p.${page.pageNumber}`);
    }
  }
});



