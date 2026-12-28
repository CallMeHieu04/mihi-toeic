const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../lib/catalog');
const { normalizeQuestion } = require('../lib/choices');
const { prepareExam, gradeExam } = require('../lib/exams');
const Study = require('../public/study');

test('Review preserves the shared transcript separately from each answer explanation', () => {
  const group = {
    type: 'group', transcriptHtml: '<p>M: Hello.</p>', transcriptViHtml: '<p>Nam: Xin chào.</p>',
    questions: [1, 2].map(questionNumber => ({
      questionNumber, part: 3, section: 'listening', choices: [{letter:'A'}, {letter:'B'}],
      correctAnswer: 'A', explanationHtml: 'Reason ' + questionNumber,
      transcriptHtml: 'Reason ' + questionNumber, explanationViHtml: 'Lý do ' + questionNumber
    }))
  };
  const result = gradeExam({kind:'part', data:[group]});
  for (const row of result.detailedResults) {
    assert.equal(row.transcriptHtml, group.transcriptHtml);
    assert.equal(row.transcriptViHtml, group.transcriptViHtml);
    assert.equal(row.explanationHtml, 'Reason ' + row.questionNumber);
    assert.equal(row.explanationViHtml, 'Lý do ' + row.questionNumber);
  }
});

test('All published exercises have unique choices, correct keys, durations and sections', () => {
  let count = 0;
  let readingOnly = 0;
  const sizes = new Set();
  const kinds = {};
  for (const [id, meta] of catalog.exams) {
    const raw = JSON.parse(fs.readFileSync(path.join(catalog.contentDir, id + '.json'), 'utf8'));
    const questions = raw.data.flatMap(i => i.questions || [i.question]);
    const answers = {};
    const wrong = {};
    for (const q of questions) {
      const options = q.choices;
      const labels = options.map(c => c.letter);
      assert.equal(new Set(labels).size, labels.length, id + ' #' + q.questionNumber);
      assert.equal(options.filter(o => o.isCorrect).length, 1);
      const key = options.find(o => o.isCorrect);
      assert.equal(q.correctAnswer, key.letter);
      answers[q.questionNumber] = options.length === 1 ? key.text : key.letter;
      wrong[q.questionNumber] = options.find(o => !o.isCorrect)?.letter || 'intentionally incorrect';
    }
    const exam = prepareExam(raw, meta);
    const result = gradeExam(exam, answers);
    assert.equal(result.correctCount, questions.length, id);
    assert.equal(gradeExam(exam, wrong).wrongCount, questions.length, id);
    assert.equal(exam.duration, meta.duration);
    count += questions.length;
    kinds[meta.kind] = (kinds[meta.kind] || 0) + 1;
    if (['full', 'mini'].includes(meta.kind)) {
      assert.deepEqual(result.score, { listeningScore: 495, readingScore: 495, totalScore: 990 });
      assert.equal(gradeExam(exam, {}).score.totalScore, 10);
      assert.equal(result.listeningTotal + result.readingTotal, questions.length);
      assert.equal(result.listeningTotal, result.detailedResults.filter(q => q.audioUrl).length);
      assert.deepEqual([...new Set(questions.map(q => q.part))], [1, 2, 3, 4, 5, 6, 7]);
      if (meta.kind === 'mini') {
        sizes.add(result.listeningTotal);
        const justReading = Object.fromEntries(questions.filter(q => !q.audioUrl)
          .map(q => [q.questionNumber, q.correctAnswer]));
        const split = gradeExam(exam, justReading);
        assert.equal(split.score.listeningScore, 5);
        assert.equal(split.score.readingScore, 495);
        assert.equal(split.skippedCount, result.listeningTotal);
      }
    } else {
      assert.equal(result.score.totalScore, '100%');
      assert.ok(questions.every(q => q.part === meta.part));
      if (meta.part >= 5) {
        assert.equal(result.readingCorrect, questions.length);
        assert.equal(result.listeningCorrect, 0);
        readingOnly++;
      }
    }
  }
  assert.deepEqual(kinds, { full: 21, mini: 20, part: 226, grammar: 196 });
  assert.equal(count, 14724);
  assert.equal(readingOnly, 120);
  assert.deepEqual([...sizes].sort(), [48, 49, 51, 52]);
});

test('Raw options preserve English articles and restore damaged labels', () => {
  const words = ['A theater', 'A new play', 'An actor', 'A movie'];
  const q = { correctAnswer: 'A', choices: words.map((raw, i) => ({ raw, letter: 'A', isCorrect: i === 3 })) };
  normalizeQuestion(q);
  assert.deepEqual(q.choices.map(c => c.text), words);
  assert.deepEqual(q.choices.map(c => c.letter), ['A', 'B', 'C', 'D']);
  assert.equal(q.correctAnswer, 'D');
  const shuffled = { correctAnswer: '(B)', choices: ['(C) cat', '(A) apple', '(B) book'] };
  normalizeQuestion(shuffled);
  assert.equal(shuffled.correctAnswer, 'B');
  assert.equal(shuffled.choices.find(c => c.isCorrect).text, 'book');
  const written = { choices: [{ text: 'because of' }] };
  assert.equal(Study.correct(written, 'Because  of.'), true);
  assert.equal(Study.correct(written, 'A'), false);
});

test('Vietnam day boundary, 15/30/60 minute goals and a broken streak', () => {
  assert.equal(Study.vnDate(Date.parse('2026-12-01T17:00:00Z')), '2026-12-02');
  const day = d => '2026-12-' + String(d).padStart(2, '0');
  const startDate = day(1);
  assert.deepEqual([14,15,28,29].map(d => Study.goal(startDate, day(d))), [900,1800,1800,3600]);
  const old = { startDate, currentStreak: 7, bestStreak: 7, history: [1,2,3,4,5,6,7].map(day) };
  const missed = Study.streakForDay(old, day(9), 899);
  assert.equal(missed.currentStreak, 0);
  const restart = Study.streakForDay(old, day(9), 900);
  assert.equal(restart.currentStreak, 1);
  assert.equal(restart.bestStreak, 7);
  assert.equal(Study.streakForDay(restart, day(10), 900).currentStreak, 2);
  assert.deepEqual(Study.streakForDay(restart, day(9), 0), missed);
});
