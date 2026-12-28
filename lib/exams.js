const Study = require('../public/study');
const { normalizeQuestion } = require('./choices');

function calculateToeicScore(listeningCorrect, readingCorrect) {
  // Approximate standard conversion curve for 100 questions each
  const lMap = [
    5, 5, 5, 5, 5, 5, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, // 0-19
    75, 80, 85, 90, 95, 100, 110, 115, 120, 125, 130, 135, 140, 145, 150, 160, 165, 170, 175, 180, // 20-39
    185, 190, 195, 200, 210, 215, 220, 230, 240, 245, 250, 255, 260, 270, 275, 280, 290, 295, 300, 310, // 40-59
    315, 320, 325, 330, 335, 340, 350, 355, 360, 365, 370, 380, 385, 390, 395, 400, 405, 410, 420, 425, // 60-79
    430, 440, 445, 450, 460, 465, 470, 475, 480, 485, 490, 495, 495, 495, 495, 495, 495, 495, 495, 495, 495 // 80-100
  ];

  const rMap = [
    5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, // 0-19
    65, 70, 75, 80, 85, 90, 95, 100, 110, 115, 120, 125, 130, 135, 140, 145, 150, 160, 165, 170, // 20-39
    175, 180, 185, 190, 195, 200, 210, 215, 220, 225, 230, 235, 240, 250, 255, 260, 265, 270, 280, 285, // 40-59
    290, 295, 300, 305, 310, 320, 325, 330, 335, 340, 350, 355, 360, 365, 370, 375, 380, 385, 390, 395, // 60-79
    400, 405, 410, 415, 420, 425, 430, 435, 445, 450, 455, 465, 470, 480, 485, 490, 495, 495, 495, 495, 495 // 80-100
  ];

  const lIdx = Math.max(0, Math.min(100, Math.round(listeningCorrect)));
  const rIdx = Math.max(0, Math.min(100, Math.round(readingCorrect)));
  const lScore = lMap[lIdx];
  const rScore = rMap[rIdx];
  return {
    listeningScore: lScore,
    readingScore: rScore,
    totalScore: lScore + rScore
  };
}

function prepareExam(test, meta) {
  const kind = meta?.kind || (test.totalQuestions === 200 ? 'full' : test.totalQuestions === 100 ? 'mini' : 'part');
  test.kind = kind;
  test.partSlug = meta?.slug;
  test.duration = meta?.duration || (kind === 'full' ? 120 : kind === 'mini' ? 60 : Math.max(10, test.totalQuestions));
  // In the bundled mini sets the last five listening groups are talks.
  // Reading starts with single questions, then two completion passages.
  const hasAudio = item => item.audioUrl || item.questions?.[0]?.audioUrl || item.question?.audioUrl;
  let conversations = test.data.filter(i => i.type === 'group' && hasAudio(i)).length - 5;
  let passages = 0;
  let count = 0;
  for (const item of test.data) {
    const group = item.type === 'group';
    const questions = group ? item.questions : [item.question];
    let part = meta?.part ?? null;
    if (kind === 'mini') {
      if (hasAudio(item)) {
        part = group ? (conversations-- > 0 ? 3 : 4) : (item.question.choices.length === 3 ? 2 : 1);
      } else {
        part = group ? (++passages <= 2 ? 6 : 7) : 5;
      }
    }
    for (const q of questions) {
      q.questionNumber = ++count;
      if (kind === 'full') part = [6, 31, 70, 100, 130, 146, 200].findIndex(end => count <= end) + 1;
      q.part = q.partNumber || part;
      q.section = q.part ? (q.part <= 4 ? 'listening' : 'reading') : kind === 'grammar' ? 'grammar' : 'practice';
      normalizeQuestion(q);
    }
  }
  test.totalQuestions = count;
  return test;
}

function gradeExam(testData, userAnswers = {}) {
  let correctCount = 0, wrongCount = 0, skippedCount = 0;
  let listeningCorrect = 0, readingCorrect = 0, listeningTotal = 0, readingTotal = 0;
  const detailedResults = [];
  const sanitizeUrl = (u) => {
    if (!u) return '';
    let clean = String(u).trim();
    if (clean.startsWith('//')) clean = 'https:' + clean;
    if (clean.startsWith('estudyme/')) clean = 'https://storage.googleapis.com/' + clean;
    clean = clean.replace(/storage\.googleapis\.com\/+/g, 'storage.googleapis.com/');
    if (!clean.startsWith('http://') && !clean.startsWith('https://') && !clean.startsWith('data:')) {
      if (clean.startsWith('/')) clean = clean.substring(1);
      clean = 'https://storage.googleapis.com/' + clean;
    }
    return clean;
  };

  const checkAnswer = (q, group) => {
    const input = String(userAnswers[q.questionNumber] ?? '').trim();
    const userAns = q.choices.length === 1 ? input : input.toUpperCase();
    const isCorrect = Study.correct(q, userAns);
    if (q.section === 'listening') listeningTotal++;
    if (q.section === 'reading') readingTotal++;
    if (!userAns) skippedCount++;
    else if (!isCorrect) wrongCount++;
    else {
      correctCount++;
      if (q.section === 'listening') listeningCorrect++;
      if (q.section === 'reading') readingCorrect++;
    }
    detailedResults.push({
      questionNumber: q.questionNumber, source:q.source, sourceNum:q.sourceNum,
      userAnswer: userAns,
      correctAnswer: q.correctAnswer,
      part: q.part,
      section: q.section,
      isCorrect: !!isCorrect,
      explanationHtml: q.explanationHtml || (group && group.transcriptHtml) || '',
      explanationViHtml: q.explanationViHtml || (group && group.transcriptViHtml) || '',
      // Imported questions often repeat the answer rationale in q.transcriptHtml.
      // Keep the actual shared recording text available in every review context.
      transcriptHtml: group?.transcriptHtml || q.transcriptHtml || '',
      transcriptViHtml: group?.transcriptViHtml || q.transcriptViHtml || '',
      audioUrl: sanitizeUrl(q.audioUrl || (group && group.audioUrl) || ''),
      imageUrl: sanitizeUrl(q.imageUrl || (group && group.imageUrl) || ''),
      passageHtml: (group && group.passageHtml) || '',
      questionText: q.questionText || '',
      choices: q.choices
    });
  };

  for (const item of testData.data) {
    if (item.type === 'single') {
      checkAnswer(item.question, null);
    } else if (item.type === 'group') {
      for (const sub of item.questions) {
        checkAnswer(sub, item);
      }
    }
  }

  const scaled = ['full', 'mini','placement'].includes(testData.kind) && listeningTotal && readingTotal;
  const accuracy = Math.round(correctCount * 100 / testData.totalQuestions);
  const score = scaled ? calculateToeicScore(
    listeningCorrect * 100 / listeningTotal,
    readingCorrect * 100 / readingTotal
  ) : { totalScore: accuracy + '%', listeningScore: null, readingScore: null };
  return { kind: testData.kind, partSlug: testData.partSlug, correctCount, wrongCount, skippedCount,
    listeningCorrect, readingCorrect, listeningTotal, readingTotal, accuracy, score, detailedResults };
}

module.exports = { prepareExam, gradeExam };
