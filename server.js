const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Prefer IPv4 for outbound requests (Telegram API) regardless of how the process was started
try { require('dns').setDefaultResultOrder('ipv4first'); } catch (e) {}

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// TOEIC Score Conversion Table (standard ETS mapping)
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

function cleanChoiceContent(rawContent) {
  if (!rawContent) return { letter: '', text: '' };
  const s = String(rawContent).trim();
  const m = s.match(/^\(?([A-Da-d])\)?[\.\:\s\-]*(.*)$/);
  if (m) {
    return {
      letter: m[1].toUpperCase(),
      text: m[2].trim()
    };
  }
  return { letter: '', text: s };
}

// Transform raw card to clean question (V2: 100% Accurate choices & answers)
function parseCard(card, questionNum) {
  const qData = card.question || {};
  const ansData = card.answer || {};
  const rawChoices = card.choices || [];

  const parsedChoices = [];
  let correctLetter = 'A';

  if (Array.isArray(rawChoices) && rawChoices.length > 0) {
    for (let i = 0; i < rawChoices.length; i++) {
      const rc = rawChoices[i];
      const defaultLetter = String.fromCharCode(65 + i);
      const content = rc.content || '';
      const { letter, text } = cleanChoiceContent(content);
      const finalLetter = letter || defaultLetter;
      const isCorrect = !!rc.isCorrect;

      if (isCorrect) {
        correctLetter = finalLetter;
      }

      parsedChoices.push({
        letter: finalLetter,
        text: text,
        raw: content,
        isCorrect: isCorrect
      });
    }
  } else {
    const correctAnswers = ansData.texts || [];
    const otherChoices = ansData.choices || [];
    const all = [...correctAnswers, ...otherChoices];
    for (let i = 0; i < all.length; i++) {
      const letter = String.fromCharCode(65 + i);
      parsedChoices.push({
        letter,
        text: all[i],
        raw: all[i],
        isCorrect: i === 0
      });
    }
  }

  let soundUrl = qData.sound || '';
  let imageUrl = qData.image || '';
  if (imageUrl && !imageUrl.startsWith('http')) {
    imageUrl = `https://storage.googleapis.com/${imageUrl}`;
  }

  const hintEn = ansData.hint || '';
  const hintVi = (ansData.mapLangHint && ansData.mapLangHint.vi) || '';

  return {
    id: card._id,
    questionNumber: questionNum,
    questionText: (qData.text || '').trim(),
    imageUrl,
    audioUrl: soundUrl,
    choices: parsedChoices,
    correctAnswer: correctLetter,
    explanationHtml: hintEn,
    explanationViHtml: hintVi,
    transcriptHtml: hintEn
  };
}

// Convert cards into clean test structure
function transformCards(cards, topicId, testTitle = '') {
  const parsedQuestions = [];
  let qCounter = 1;

  for (const c of cards) {
    const children = c.childCards || [];
    if (children.length > 0) {
      let groupSound = (c.question && c.question.sound) || '';
      let groupImage = (c.question && c.question.image) || '';
      if (groupImage && !groupImage.startsWith('http')) {
        groupImage = `https://storage.googleapis.com/${groupImage}`;
      }
      const groupPassage = (c.question && (c.question.text || c.question.article)) || '';
      const groupExplanation = (c.answer && c.answer.hint) || '';
      const groupExplanationVi = (c.answer && c.answer.mapLangHint && c.answer.mapLangHint.vi) || '';

      const subQuestions = [];
      for (const child of children) {
        const subQ = parseCard(child, qCounter);
        if (!subQ.audioUrl && groupSound) subQ.audioUrl = groupSound;
        if (!subQ.imageUrl && groupImage) subQ.imageUrl = groupImage;
        if (!subQ.explanationViHtml && groupExplanationVi) subQ.explanationViHtml = groupExplanationVi;
        subQuestions.push(subQ);
        qCounter++;
      }

      parsedQuestions.append ? null : parsedQuestions.push({
        type: 'group',
        groupId: c._id,
        audioUrl: groupSound,
        imageUrl: groupImage,
        passageHtml: groupPassage,
        transcriptHtml: groupExplanation,
        transcriptViHtml: groupExplanationVi,
        questions: subQuestions
      });
    } else {
      const q = parseCard(c, qCounter);
      parsedQuestions.push({
        type: 'single',
        question: q
      });
      qCounter++;
    }
  }

  return {
    topicId,
    title: testTitle,
    totalCards: cards.length,
    totalQuestions: qCounter - 1,
    data: parsedQuestions
  };
}

// API: Get Tests Summary
app.get('/api/tests', (req, res) => {
  const filePath = path.join(DATA_DIR, 'tests_summary.json');
  if (fs.existsSync(filePath)) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return res.json(data);
  }
  res.status(404).json({ error: 'tests_summary.json not found' });
});

// API: Get Practice Summary
app.get('/api/practice', (req, res) => {
  const filePath = path.join(DATA_DIR, 'practice_summary.json');
  if (fs.existsSync(filePath)) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return res.json(data);
  }
  res.status(404).json({ error: 'practice_summary.json not found' });
});

// API: Get specific test detail (with on-demand crawl + caching)
app.get('/api/test/:id', async (req, res) => {
  let { id } = req.params;
  let filePath = path.join(DATA_DIR, `${id}.json`);

  // If file doesn't exist directly, resolve slug/name to actual ID from summaries
  if (!fs.existsSync(filePath)) {
    try {
      const cleanId = decodeURIComponent(String(id || ''))
        .replace(/^Từ vựng:\s*/i, '')
        .replace(/^Ngữ pháp:\s*/i, '')
        .replace(/\s*\(.*?\)/g, '')
        .trim().toLowerCase();

      const practiceSummaryPath = path.join(DATA_DIR, 'practice_summary.json');
      if (fs.existsSync(practiceSummaryPath)) {
        const pSummary = JSON.parse(fs.readFileSync(practiceSummaryPath, 'utf-8'));
        for (const p of pSummary) {
          const allItems = [...(p.byTopic || []), ...(p.byPart || []), ...(p.topics || []), ...(p.subTopics || []), ...(p.tests || [])];
          const found = allItems.find(t => 
            t.id === id || 
            t.slug === id || 
            (t.name && t.name.toLowerCase() === id.toLowerCase()) ||
            (t.slug && t.slug.toLowerCase() === id.toLowerCase()) ||
            (cleanId && t.slug && t.slug.toLowerCase() === cleanId) ||
            (cleanId && t.name && t.name.toLowerCase() === cleanId) ||
            (cleanId && t.name && t.name.toLowerCase().includes(cleanId))
          );
          if (found && found.id) {
            id = found.id;
            filePath = path.join(DATA_DIR, `${id}.json`);
            break;
          }
        }
      }
    } catch (e) {
      console.error('Error resolving test/topic slug:', e);
    }
  }

  // Check local cache first
  if (fs.existsSync(filePath)) {
    try {
      let raw = fs.readFileSync(filePath, 'utf-8');
      let changed = false;
      if (raw.includes('storage.googleapis.com//')) {
        raw = raw.replaceAll('storage.googleapis.com//', 'storage.googleapis.com/');
        changed = true;
      }
      if (raw.includes('": "estudyme/')) {
        raw = raw.replaceAll('": "estudyme/', '": "https://storage.googleapis.com/estudyme/');
        changed = true;
      }
      if (changed) {
        fs.writeFileSync(filePath, raw, 'utf-8');
      }
      const data = JSON.parse(raw);
      return res.json({ source: 'cache', ...data });
    } catch (err) {
      console.error('Error reading cached file:', err);
    }
  }

  // Not cached yet: fetch live from EstudyMe backend and cache
  try {
    console.log(`On-demand crawling test: ${id}...`);
    const resp = await fetch('https://v2.estudyme.com/api/get-card-by-topic-id', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      body: JSON.stringify({ topicId: id })
    });

    if (!resp.ok) {
      return res.status(resp.status).json({ error: `EstudyMe API returned ${resp.status}` });
    }

    const cards = await resp.json();
    if (!Array.isArray(cards)) {
      return res.status(500).json({ error: 'Invalid response from upstream API' });
    }

    const testData = transformCards(cards, id, `TOEIC Practice Test ${id.substring(0, 6)}`);

    // Cache locally
    fs.writeFileSync(filePath, JSON.stringify(testData, null, 2), 'utf-8');
    console.log(`Successfully cached ${testData.totalQuestions} questions for ${id}`);

    res.json({ source: 'live', ...testData });
  } catch (error) {
    console.error(`Error fetching test ${id}:`, error);
    res.status(500).json({ error: error.message });
  }
});

// API: Get Theory / Topic Details
app.get('/api/topic/:id', async (req, res) => {
  const { id } = req.params;

  // Check local practice_full_summary.json first
  try {
    const fullSummaryPath = path.join(DATA_DIR, 'practice_full_summary.json');
    if (fs.existsSync(fullSummaryPath)) {
      const full = JSON.parse(fs.readFileSync(fullSummaryPath, 'utf-8'));
      // Search in grammar
      const gItem = (full.grammar?.topics || []).find(t => t.id === id);
      if (gItem && gItem.description) {
        return res.json(gItem);
      }
      // Search in parts lessons
      for (const p of (full.parts || [])) {
        const lItem = (p.lessons || []).find(l => l.id === id);
        if (lItem && lItem.description) {
          return res.json(lItem);
        }
      }
    }
  } catch (localErr) {
    console.warn('Error reading local topic summary:', localErr.message);
  }

  // Fallback to upstream API
  try {
    const resp = await fetch('https://v2.estudyme.com/api/get-topic-by-id', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0'
      },
      body: JSON.stringify({ topicId: id })
    });
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Submit test results and compute standard TOEIC score
app.post('/api/submit', (req, res) => {
  const { testId, testTitle, userAnswers, totalQuestions, timeSpentSeconds, testType } = req.body;
  const filePath = path.join(DATA_DIR, `${testId}.json`);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Test data not found' });
  }

  const testData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  let listeningCorrect = 0;
  let readingCorrect = 0;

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
    const rawUserAns = (userAnswers[q.questionNumber] || '').trim().toUpperCase();
    const userMatch = rawUserAns.match(/[A-Da-d]/);
    const userAns = userMatch ? userMatch[0].toUpperCase() : '';

    let correctLetter = 'A';
    if (q.correctAnswer) {
      const match = String(q.correctAnswer).match(/[A-Da-d]/);
      if (match) correctLetter = match[0].toUpperCase();
    }
    const isCorrect = userAns && userAns === correctLetter;
    
    if (!userAns) {
      skippedCount++;
    } else if (isCorrect) {
      correctCount++;
      if (q.questionNumber <= 100) listeningCorrect++;
      else readingCorrect++;
    } else {
      wrongCount++;
    }

    detailedResults.push({
      questionNumber: q.questionNumber,
      userAnswer: userAns,
      correctAnswer: correctLetter,
      isCorrect: !!isCorrect,
      explanationHtml: q.explanationHtml || (group && group.transcriptHtml) || '',
      explanationViHtml: q.explanationViHtml || (group && group.transcriptViHtml) || '',
      transcriptHtml: q.transcriptHtml || (group && group.transcriptHtml) || '',
      transcriptViHtml: q.transcriptViHtml || (group && group.transcriptViHtml) || '',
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

  // Calculate official scaled score
  let scoreData;
  if (testData.totalQuestions >= 180) {
    // 200 câu chuẩn
    scoreData = calculateToeicScore(listeningCorrect, readingCorrect);
  } else if (testData.totalQuestions >= 90) {
    // Mini Test 100 câu: x2 scale
    scoreData = calculateToeicScore(listeningCorrect * 2, readingCorrect * 2);
  } else {
    // Luyện tập theo Part
    const accuracy = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    scoreData = {
      listeningScore: listeningCorrect * 5,
      readingScore: readingCorrect * 5,
      totalScore: `${accuracy}% (${correctCount}/${totalQuestions})`
    };
  }

  let testTitleResolved = testTitle || testData.title;
  if (!testTitleResolved) {
    try {
      const summary = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'tests_summary.json'), 'utf-8'));
      const found = [...(summary.full_tests || []), ...(summary.mini_tests || [])].find(t => t.id === testId);
      if (found) testTitleResolved = found.name;
    } catch (e) {}
  }
  if (!testTitleResolved) testTitleResolved = `TOEIC Test ${testId.substring(0, 6)}`;

  const resultRecord = {
    id: Date.now().toString(),
    testId,
    testTitle: testTitleResolved,
    date: new Date().toISOString(),
    totalQuestions: testData.totalQuestions,
    correctCount,
    wrongCount,
    skippedCount,
    listeningCorrect,
    readingCorrect,
    timeSpentSeconds: timeSpentSeconds || 0,
    score: scoreData,
    detailedResults
  };

  // Save to per-user history
  const session = getSessionFromReq(req);
  if (session) {
    const history = readUserHistory(session);
    history.unshift({
      id: resultRecord.id,
      type: 'test',
      testId: resultRecord.testId,
      testTitle: resultRecord.testTitle,
      title: resultRecord.testTitle,
      subtitle: `Hoàn thành ${resultRecord.correctCount}/${resultRecord.totalQuestions} câu`,
      badge: 'Bài thi',
      date: resultRecord.date,
      score: resultRecord.score.totalScore,
      accuracy: Math.round((correctCount / testData.totalQuestions) * 100),
      timeSpentSeconds: resultRecord.timeSpentSeconds
    });
    writeUserHistory(session, history);
  }

  res.json(resultRecord);
});

function getSessionFromReq(req) {
  const token = getAuthTokenFromReq(req);
  const sessions = readJsonSafe(SESSIONS_FILE, {});
  return (token && sessions[token]) || null;
}

function readUserHistory(session) {
  if (!session) return [];
  const pPath = getUserProgressPath(session.userId);
  const progress = readJsonSafe(pPath, {});
  return Array.isArray(progress.history) ? progress.history : [];
}

function writeUserHistory(session, history) {
  if (!session) return;
  const trimmed = Array.isArray(history) ? history.slice(0, 300) : [];
  const pPath = getUserProgressPath(session.userId);
  const progress = readJsonSafe(pPath, {
    streak: null,
    studyTime: null,
    wrongVocab: [],
    flashcardProgress: {},
    history: []
  });
  progress.history = trimmed;
  writeJsonSafe(pPath, progress);

  if (session.username === 'hieumihi04') {
    const historyPath = path.join(DATA_DIR, 'history.json');
    writeJsonSafe(historyPath, trimmed);
  }
}

// API: Save custom study activity (vocabulary, grammar, lessons)
app.post('/api/history/activity', (req, res) => {
  const session = getSessionFromReq(req);
  if (!session) {
    return res.status(401).json({ error: 'Chưa đăng nhập.' });
  }

  const { type, title, subtitle, badge, score, accuracy, details } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }

  const activityRecord = {
    id: Date.now().toString(),
    type: type || 'activity', // 'vocabulary' | 'grammar' | 'practice' | 'test'
    title,
    subtitle: subtitle || '',
    badge: badge || (type === 'vocabulary' ? 'Từ vựng' : type === 'grammar' ? 'Ngữ pháp' : 'Hoạt động'),
    score: score !== undefined ? score : null,
    accuracy: typeof accuracy === 'number' ? accuracy : null,
    date: new Date().toISOString(),
    details: details || {}
  };

  const history = readUserHistory(session);

  // Prevent duplicate logs if identical activity logged within last 3 minutes
  const recentDuplicate = history.find(h => 
    h.title === activityRecord.title && 
    h.type === activityRecord.type &&
    (Date.now() - new Date(h.date).getTime()) < 180000
  );

  if (!recentDuplicate) {
    history.unshift(activityRecord);
    writeUserHistory(session, history);
  }

  res.json({ success: true, record: activityRecord });
});

// API: Get study history
app.get('/api/history', (req, res) => {
  const session = getSessionFromReq(req);
  if (!session) {
    return res.json([]);
  }
  res.json(readUserHistory(session));
});

// API: Sync study time from client
app.post('/api/study-time/sync', (req, res) => {
  try {
    const { date, seconds, categories } = req.body;
    if (!date) return res.status(400).json({ error: 'Date is required' });
    const studyTimePath = path.join(DATA_DIR, 'study_time.json');
    let studyData = {};
    if (fs.existsSync(studyTimePath)) {
      try {
        studyData = JSON.parse(fs.readFileSync(studyTimePath, 'utf-8'));
      } catch (e) {}
    }
    const currentForDate = studyData[date] || {};
    studyData[date] = {
      totalSeconds: Math.max(seconds || 0, currentForDate.totalSeconds || 0),
      categories: categories || currentForDate.categories || {},
      lastUpdated: new Date().toISOString()
    };
    fs.writeFileSync(studyTimePath, JSON.stringify(studyData, null, 2), 'utf-8');
    res.json({ success: true, date, totalSeconds: studyData[date].totalSeconds });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Get streak data
app.get('/api/streak', (req, res) => {
  const streakPath = path.join(DATA_DIR, 'streak.json');
  if (fs.existsSync(streakPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(streakPath, 'utf-8'));
      return res.json(data);
    } catch (e) {}
  }
  res.json({ currentStreak: 2, bestStreak: 2, lastActiveDate: '2026-11-23', history: ['2026-11-23'] });
});

// API: Sync streak from client
app.post('/api/streak/sync', (req, res) => {
  try {
    const { currentStreak, bestStreak, totalDays, lastActiveDate, startDate, history } = req.body || {};
    const streakPath = path.join(DATA_DIR, 'streak.json');
    let data = {
      currentStreak: typeof currentStreak === 'number' ? currentStreak : 2,
      bestStreak: typeof bestStreak === 'number' ? bestStreak : 2,
      totalDays: typeof totalDays === 'number' ? totalDays : 2,
      startDate: startDate || '2026-11-22',
      lastActiveDate: lastActiveDate || new Date().toISOString().split('T')[0],
      history: Array.isArray(history) ? history : ['2026-11-23'],
      lastUpdated: new Date().toISOString()
    };
    fs.writeFileSync(streakPath, JSON.stringify(data, null, 2), 'utf-8');
    res.json({ success: true, streak: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= WRONG VOCABULARY SPACED REPETITION (3 DAYS) =================
function getVnDateOffsetStr(daysOffset = 0) {
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  const vn = new Date(utc + (3600000 * 7) + (daysOffset * 86400000));
  const y = vn.getFullYear();
  const m = String(vn.getMonth() + 1).padStart(2, '0');
  const d = String(vn.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readWrongVocabList() {
  const filePath = path.join(DATA_DIR, 'wrong_vocab.json');
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {}
  }
  return [];
}

function writeWrongVocabList(list) {
  const filePath = path.join(DATA_DIR, 'wrong_vocab.json');
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf-8');
}

// Per-user wrong vocab (global wrong_vocab.json is kept only for owner account used by Telegram bot)
function readUserWrongVocab(session) {
  if (!session) return [];
  const p = readJsonSafe(getUserProgressPath(session.userId), {});
  return Array.isArray(p.wrongVocab) ? p.wrongVocab : [];
}

function writeUserWrongVocab(session, list) {
  if (!session) return;
  const pPath = getUserProgressPath(session.userId);
  const p = readJsonSafe(pPath, {
    streak: null,
    studyTime: null,
    wrongVocab: [],
    flashcardProgress: {},
    history: []
  });
  p.wrongVocab = list;
  writeJsonSafe(pPath, p);
  if (session.username === 'hieumihi04') writeWrongVocabList(list);
}

app.get('/api/wrong-vocab', (req, res) => {
  const session = getSessionFromReq(req);
  if (!session) return res.json({ items: [], today: getVnDateOffsetStr(0) });
  const list = readUserWrongVocab(session);
  list.sort((a, b) => (a.reviewDueDate || '').localeCompare(b.reviewDueDate || ''));
  res.json({ items: list, today: getVnDateOffsetStr(0) });
});

app.post('/api/wrong-vocab/add', (req, res) => {
  try {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
    const body = req.body || {};
    const incoming = Array.isArray(body.cards) ? body.cards : (body.card ? [body.card] : []);
    if (incoming.length === 0) return res.status(400).json({ error: 'No card provided' });

    const today = getVnDateOffsetStr(0);
    const dueDate = getVnDateOffsetStr(3);
    const list = readUserWrongVocab(session);

    incoming.forEach(c => {
      if (!c || !c.word) return;
      const wordKey = String(c.word).trim().toLowerCase();
      const idx = list.findIndex(x => (x.id && c.id && x.id === c.id) || (x.word && x.word.toLowerCase() === wordKey));
      const entry = {
        id: c.id || wordKey,
        word: c.word,
        phonetic: c.phonetic || '',
        meaningVi: c.meaningVi || '',
        audioUrl: c.audioUrl || '',
        imageUrl: c.imageUrl || '',
        exampleEn: c.exampleEn || '',
        exampleVi: c.exampleVi || '',
        topicId: c.topicId || '',
        topicName: c.topicName || '',
        wrongDate: today,
        reviewDueDate: dueDate,
        notified: false,
        wrongCount: idx >= 0 ? (list[idx].wrongCount || 1) + 1 : 1
      };
      if (idx >= 0) {
        list[idx] = entry;
      } else {
        list.unshift(entry);
      }
    });

    writeUserWrongVocab(session, list);
    res.json({ success: true, items: list, today });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/wrong-vocab/mastered', (req, res) => {
  try {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
    const { id, word } = req.body || {};
    const wordKey = word ? String(word).trim().toLowerCase() : '';
    let list = readUserWrongVocab(session);
    list = list.filter(x => {
      if (id && x.id === id) return false;
      if (wordKey && x.word && x.word.toLowerCase() === wordKey) return false;
      return true;
    });
    writeUserWrongVocab(session, list);
    res.json({ success: true, items: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= USER AUTHENTICATION (LOGIN / REGISTER) =================
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

function readJsonSafe(filePath, fallback) {
  if (fs.existsSync(filePath)) {
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (e) {}
  }
  return fallback;
}

function writeJsonSafe(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function hashPassword(password, salt = null) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), s, 64).toString('hex');
  return { salt: s, hash };
}

function verifyPassword(password, salt, storedHash) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email,
    avatar: u.avatar || '/mihi.jpg',
    createdAt: u.createdAt
  };
}

function createAuthSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessions = readJsonSafe(SESSIONS_FILE, {});
  sessions[token] = {
    userId: user.id,
    createdAt: new Date().toISOString()
  };
  writeJsonSafe(SESSIONS_FILE, sessions);
  return token;
}

function getAuthTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

app.post('/api/auth/register', (req, res) => {
  try {
    const { fullName, username, email, password } = req.body || {};
    const cleanName = String(fullName || '').trim();
    const cleanUser = String(username || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');

    if (!cleanName || !cleanUser || !rawPass) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ Họ tên, Tên đăng nhập và Mật khẩu.' });
    }
    if (cleanUser.length < 3 || /\s/.test(cleanUser)) {
      return res.status(400).json({ error: 'Tên đăng nhập phải từ 3 ký tự trở lên và không chứa khoảng trắng.' });
    }
    if (rawPass.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
    }

    const users = readJsonSafe(USERS_FILE, []);
    if (users.some(u => u.username.toLowerCase() === cleanUser.toLowerCase())) {
      return res.status(409).json({ error: 'Tên đăng nhập này đã tồn tại.' });
    }
    if (cleanEmail && users.some(u => u.email && u.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'Email này đã được sử dụng.' });
    }

    const { salt, hash } = hashPassword(rawPass);
    const newUser = {
      id: crypto.randomUUID(),
      username: cleanUser,
      fullName: cleanName,
      email: cleanEmail,
      passwordHash: hash,
      salt,
      avatar: '/mihi.jpg',
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeJsonSafe(USERS_FILE, users);

    const today = getVnDateOffsetStr(0);
    writeJsonSafe(getUserProgressPath(newUser.id), {
      streak: {
        currentStreak: 0,
        bestStreak: 0,
        totalDays: 0,
        startDate: today,
        lastActiveDate: null,
        history: []
      },
      studyTime: null,
      wrongVocab: [],
      flashcardProgress: {},
      history: []
    });

    const token = createAuthSession(newUser);
    res.json({ success: true, token, user: sanitizeUser(newUser), isNewUser: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    const idKey = String(identifier || '').trim().toLowerCase();
    const rawPass = String(password || '');

    if (!idKey || !rawPass) {
      return res.status(400).json({ error: 'Vui lòng nhập Tên đăng nhập/Email và Mật khẩu.' });
    }

    const users = readJsonSafe(USERS_FILE, []);
    const user = users.find(u =>
      u.username.toLowerCase() === idKey ||
      (u.email && u.email.toLowerCase() === idKey)
    );

    if (!user) {
      return res.status(401).json({ error: 'Sai tên đăng nhập/email hoặc mật khẩu.' });
    }
    if (!user.passwordHash || !user.salt) {
      return res.status(401).json({ error: 'Tài khoản này đăng ký bằng Google. Vui lòng bấm "Tiếp tục với Google" để đăng nhập.' });
    }
    if (!verifyPassword(rawPass, user.salt, user.passwordHash)) {
      return res.status(401).json({ error: 'Sai tên đăng nhập/email hoặc mật khẩu.' });
    }

    const token = createAuthSession(user);
    res.json({ success: true, token, user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', (req, res) => {
  const token = getAuthTokenFromReq(req);
  if (!token) return res.json({ authenticated: false, user: null });

  const sessions = readJsonSafe(SESSIONS_FILE, {});
  const session = sessions[token];
  if (!session) return res.json({ authenticated: false, user: null });

  const users = readJsonSafe(USERS_FILE, []);
  const user = users.find(u => u.id === session.userId);
  if (!user) return res.json({ authenticated: false, user: null });

  res.json({ authenticated: true, user: sanitizeUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  const token = getAuthTokenFromReq(req);
  if (token) {
    const sessions = readJsonSafe(SESSIONS_FILE, {});
    if (sessions[token]) {
      delete sessions[token];
      writeJsonSafe(SESSIONS_FILE, sessions);
    }
  }
  res.json({ success: true });
});

app.post('/api/auth/update-profile', (req, res) => {
  try {
    const token = getAuthTokenFromReq(req);
    const sessions = readJsonSafe(SESSIONS_FILE, {});
    const session = token && sessions[token];
    if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });

    const { fullName } = req.body || {};
    const cleanName = String(fullName || '').trim();
    if (!cleanName) return res.status(400).json({ error: 'Họ tên không được để trống.' });

    const users = readJsonSafe(USERS_FILE, []);
    const user = users.find(u => u.id === session.userId);
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    user.fullName = cleanName;
    writeJsonSafe(USERS_FILE, users);
    res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/update-avatar', (req, res) => {
  try {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });

    const { avatar } = req.body || {};
    const users = readJsonSafe(USERS_FILE, []);
    const user = users.find(u => u.id === session.userId);
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    if (avatar === '' || avatar === null || avatar === undefined) {
      user.avatar = '/mihi.jpg';
    } else {
      const str = String(avatar);
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(str)) {
        return res.status(400).json({ error: 'Ảnh không hợp lệ.' });
      }
      if (str.length > 400000) {
        return res.status(400).json({ error: 'Ảnh quá lớn, vui lòng chọn ảnh nhỏ hơn.' });
      }
      user.avatar = str;
    }
    writeJsonSafe(USERS_FILE, users);
    res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/change-password', (req, res) => {
  try {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });

    const { currentPassword, newPassword } = req.body || {};
    const newPass = String(newPassword || '');
    if (newPass.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    }

    const users = readJsonSafe(USERS_FILE, []);
    const user = users.find(u => u.id === session.userId);
    if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

    const hasPassword = Boolean(user.passwordHash && user.salt);
    if (hasPassword && !verifyPassword(String(currentPassword || ''), user.salt, user.passwordHash)) {
      return res.status(401).json({ error: 'Mật khẩu hiện tại không đúng.' });
    }

    const { salt, hash } = hashPassword(newPass);
    user.salt = salt;
    user.passwordHash = hash;
    writeJsonSafe(USERS_FILE, users);
    res.json({ success: true, hadPassword: hasPassword });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= GOOGLE SIGN-IN / SIGN-UP (GOOGLE IDENTITY SERVICES) =================
const GOOGLE_AUTH_CONFIG_FILE = path.join(DATA_DIR, 'google_auth_config.json');

function getGoogleClientId() {
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim()) {
    return process.env.GOOGLE_CLIENT_ID.trim();
  }
  const cfg = readJsonSafe(GOOGLE_AUTH_CONFIG_FILE, {});
  return (cfg && typeof cfg.clientId === 'string') ? cfg.clientId.trim() : '';
}

app.get('/api/auth/google-config', (req, res) => {
  const clientId = getGoogleClientId();
  res.json({ enabled: Boolean(clientId), clientId: clientId || '' });
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: 'Thiếu mã xác thực Google (credential).' });
    }

    const clientId = getGoogleClientId();
    if (!clientId) {
      return res.status(400).json({ error: 'Chưa cấu hình GOOGLE_CLIENT_ID trên máy chủ.' });
    }

    const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Mã xác thực Google không hợp lệ hoặc đã hết hạn.' });
    }

    const payload = await verifyRes.json();
    const emailVerified = payload.email_verified === 'true' || payload.email_verified === true;
    if (payload.aud !== clientId || !payload.sub || !payload.email || !emailVerified) {
      return res.status(401).json({ error: 'Không thể xác minh tài khoản Google này.' });
    }

    const email = String(payload.email).trim().toLowerCase();
    const users = readJsonSafe(USERS_FILE, []);
    let user = users.find(u =>
      (u.googleId && u.googleId === payload.sub) ||
      (u.email && u.email.toLowerCase() === email)
    );

    let isNewUser = false;
    if (user) {
      let changed = false;
      if (!user.googleId) {
        user.googleId = payload.sub;
        changed = true;
      }
      if (!user.avatar && payload.picture) {
        user.avatar = payload.picture;
        changed = true;
      }
      if (changed) writeJsonSafe(USERS_FILE, users);
    } else {
      isNewUser = true;
      const emailPrefix = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || 'user';
      let uniqueUsername = emailPrefix;
      let suffix = 1;
      while (users.some(u => u.username.toLowerCase() === uniqueUsername.toLowerCase())) {
        uniqueUsername = `${emailPrefix}${suffix++}`;
      }

      user = {
        id: crypto.randomUUID(),
        username: uniqueUsername,
        fullName: payload.name || emailPrefix,
        email,
        googleId: payload.sub,
        passwordHash: '',
        salt: '',
        avatar: payload.picture || '/mihi.jpg',
        authProvider: 'google',
        createdAt: new Date().toISOString()
      };
      users.push(user);
      writeJsonSafe(USERS_FILE, users);

      const today = getVnDateOffsetStr(0);
      writeJsonSafe(getUserProgressPath(user.id), {
        streak: {
          currentStreak: 0,
          bestStreak: 0,
          totalDays: 0,
          startDate: today,
          lastActiveDate: null,
          history: []
        },
        studyTime: null,
        wrongVocab: [],
        flashcardProgress: {},
        history: []
      });
    }

    const token = createAuthSession(user);
    res.json({ success: true, token, user: sanitizeUser(user), isNewUser });
  } catch (err) {
    console.error('[Google Auth Error]:', err.message);
    res.status(500).json({ error: 'Lỗi xác thực tài khoản Google.' });
  }
});

// Per-user Learning Progress Sync (Streak, Study Time, Wrong Vocab, Flashcard Status)
function getUserProgressPath(userId) {
  return path.join(DATA_DIR, `user_progress_${userId}.json`);
}

function mergeStudyTimeObjects(a, b) {
  const res = {
    totalSeconds: Math.max((a && a.totalSeconds) || 0, (b && b.totalSeconds) || 0),
    categories: { ...((a && a.categories) || {}) },
    daily: { ...((a && a.daily) || {}) }
  };
  if (b && b.categories) {
    Object.keys(b.categories).forEach(k => {
      res.categories[k] = Math.max(res.categories[k] || 0, b.categories[k] || 0);
    });
  }
  if (b && b.daily) {
    Object.keys(b.daily).forEach(day => {
      const curD = res.daily[day] || {};
      const incD = b.daily[day] || {};
      const mergedDay = { ...curD };
      Object.keys(incD).forEach(k => {
        mergedDay[k] = Math.max(mergedDay[k] || 0, incD[k] || 0);
      });
      res.daily[day] = mergedDay;
    });
  }
  return res;
}

function mergeStreakObjects(a, b) {
  if (!a) return b || null;
  if (!b) return a || null;
  const historySet = new Set([...(Array.isArray(a.history) ? a.history : []), ...(Array.isArray(b.history) ? b.history : [])]);
  const history = [...historySet].sort();
  const lastActiveA = a.lastActiveDate || '';
  const lastActiveB = b.lastActiveDate || '';
  const lastActiveDate = lastActiveA >= lastActiveB ? lastActiveA : lastActiveB;
  const startDate = (a.startDate && b.startDate) ? (a.startDate <= b.startDate ? a.startDate : b.startDate) : (a.startDate || b.startDate || getVnDateOffsetStr(0));

  return {
    currentStreak: Math.max(a.currentStreak || 0, b.currentStreak || 0),
    bestStreak: Math.max(a.bestStreak || 0, b.bestStreak || 0),
    totalDays: Math.max(a.totalDays || 0, b.totalDays || 0, history.length),
    startDate,
    lastActiveDate: lastActiveDate || null,
    history
  };
}

function getRequiredStreakSecondsServer(startDateStr, todayStr) {
  const start = new Date((startDateStr || todayStr) + 'T00:00:00');
  const cur = new Date(todayStr + 'T00:00:00');
  const diffDays = Math.max(0, Math.floor((cur - start) / 86400000));
  if (diffDays < 14) return 15 * 60;
  if (diffDays < 28) return 30 * 60;
  return 60 * 60;
}

function sanitizeUserStreak(streak, studyTime, userCreatedAt) {
  const today = getVnDateOffsetStr(0);
  const yesterday = getVnDateOffsetStr(-1);
  if (!streak || typeof streak !== 'object') {
    return {
      currentStreak: 0,
      bestStreak: 0,
      totalDays: 0,
      startDate: today,
      lastActiveDate: null,
      history: []
    };
  }

  let history = [...new Set(Array.isArray(streak.history) ? streak.history.filter(Boolean) : [])].sort();
  const userCreatedDate = userCreatedAt
    ? new Date(new Date(userCreatedAt).getTime() + 7 * 3600000).toISOString().slice(0, 10)
    : today;

  let startDate = streak.startDate || (history[0] || userCreatedDate || today);
  if (history.length === 0 || history[0] >= userCreatedDate) {
    if (startDate < userCreatedDate) startDate = userCreatedDate;
  }

  const todaySeconds = (studyTime && studyTime.daily && studyTime.daily[today] && studyTime.daily[today].total) || 0;
  const reqSec = getRequiredStreakSecondsServer(startDate, today);

  if (todaySeconds < reqSec && (streak.lastActiveDate === today || history.includes(today))) {
    history = history.filter(d => d !== today);
    const lastActiveDate = history.length > 0 ? history[history.length - 1] : null;
    const totalDays = history.length;

    let currentStreak = 0;
    if (lastActiveDate === yesterday) {
      let checkDate = yesterday;
      const historySet = new Set(history);
      while (historySet.has(checkDate)) {
        currentStreak++;
        const dt = new Date(checkDate + 'T00:00:00Z');
        dt.setUTCDate(dt.getUTCDate() - 1);
        checkDate = dt.toISOString().slice(0, 10);
      }
    }

    const bestStreak = totalDays === 0
      ? 0
      : Math.max(currentStreak, Math.min(streak.bestStreak || 0, totalDays));

    return {
      currentStreak,
      bestStreak,
      totalDays,
      startDate,
      lastActiveDate,
      history
    };
  }

  return {
    ...streak,
    startDate,
    history
  };
}

app.get('/api/auth/progress', (req, res) => {
  const token = getAuthTokenFromReq(req);
  const sessions = readJsonSafe(SESSIONS_FILE, {});
  const session = token && sessions[token];
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });

  const today = getVnDateOffsetStr(0);
  const pPath = getUserProgressPath(session.userId);
  const progress = readJsonSafe(pPath, {
    streak: {
      currentStreak: 0,
      bestStreak: 0,
      totalDays: 0,
      startDate: today,
      lastActiveDate: null,
      history: []
    },
    studyTime: null,
    wrongVocab: [],
    flashcardProgress: {},
    history: []
  });

  const users = readJsonSafe(USERS_FILE, []);
  const user = users.find(u => u.id === session.userId);
  const prevJson = JSON.stringify(progress.streak || null);
  progress.streak = sanitizeUserStreak(progress.streak, progress.studyTime, user && user.createdAt);
  if (JSON.stringify(progress.streak) !== prevJson) {
    writeJsonSafe(pPath, progress);
  }

  res.json({ success: true, progress });
});

app.post('/api/auth/progress', (req, res) => {
  try {
    const token = getAuthTokenFromReq(req);
    const sessions = readJsonSafe(SESSIONS_FILE, {});
    const session = token && sessions[token];
    if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });

    const incoming = req.body || {};
    const pPath = getUserProgressPath(session.userId);
    const existing = readJsonSafe(pPath, {
      streak: null,
      studyTime: null,
      wrongVocab: [],
      flashcardProgress: {},
      history: []
    });

    const users = readJsonSafe(USERS_FILE, []);
    const user = users.find(u => u.id === session.userId);
    const mergedStudyTime = mergeStudyTimeObjects(existing.studyTime, incoming.studyTime);
    const mergedStreak = sanitizeUserStreak(
      mergeStreakObjects(existing.streak, incoming.streak),
      mergedStudyTime,
      user && user.createdAt
    );

    const merged = {
      streak: mergedStreak,
      studyTime: mergedStudyTime,
      wrongVocab: (Array.isArray(incoming.wrongVocab) && incoming.wrongVocab.length > 0)
        ? incoming.wrongVocab
        : (existing.wrongVocab || []),
      flashcardProgress: { ...(existing.flashcardProgress || {}), ...(incoming.flashcardProgress || {}) },
      history: (Array.isArray(existing.history) && existing.history.length >= (Array.isArray(incoming.history) ? incoming.history.length : 0))
        ? existing.history
        : (incoming.history || []),
      lastSyncedAt: new Date().toISOString()
    };

    writeJsonSafe(pPath, merged);

    // Keep global bot files synced only for primary owner account
    if (session.username === 'hieumihi04') {
      if (merged.streak) writeJsonSafe(path.join(DATA_DIR, 'streak.json'), merged.streak);
      if (merged.wrongVocab && merged.wrongVocab.length > 0) writeWrongVocabList(merged.wrongVocab);
    }

    res.json({ success: true, progress: merged });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= TELEGRAM BOT NOTIFICATION APIS =================
const telegram = require('./telegram');

// Health check endpoint for external ping / keep-alive
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'MiHi TOEIC',
    time: new Date().toISOString(),
    vietnamTime: telegram.getVietnamDate().toISOString()
  });
});

// Get Telegram configuration status
app.get('/api/telegram/status', async (req, res) => {
  try {
    const config = telegram.getTelegramConfig();
    let botInfo = null;
    let botValid = false;

    if (config.botToken) {
      const v = await telegram.verifyBot(config.botToken);
      botValid = v.ok;
      botInfo = v.bot || null;
    }

    res.json({
      configured: Boolean(config.botToken && config.chatId),
      botValid,
      botInfo,
      enabled: config.enabled,
      morningEnabled: config.morningEnabled,
      morningTime: config.morningTime,
      eveningEnabled: config.eveningEnabled,
      eveningTime: config.eveningTime,
      chatIdMasked: config.chatId ? `${config.chatId.substring(0, 3)}****${config.chatId.slice(-2)}` : '',
      chatId: config.chatId,
      botTokenMasked: config.botToken ? `${config.botToken.substring(0, 6)}...${config.botToken.slice(-4)}` : ''
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save Telegram configuration
app.post('/api/telegram/config', async (req, res) => {
  try {
    const { botToken, chatId, enabled, morningEnabled, morningTime, eveningEnabled, eveningTime } = req.body;
    
    // If new token provided, verify it
    if (botToken) {
      const v = await telegram.verifyBot(botToken);
      if (!v.ok) {
        return res.status(400).json({ error: 'Bot Token không hợp lệ: ' + (v.error || '') });
      }
    }

    const updated = telegram.saveTelegramConfig({
      ...(botToken !== undefined && { botToken: botToken.trim() }),
      ...(chatId !== undefined && { chatId: String(chatId).trim() }),
      ...(enabled !== undefined && { enabled: Boolean(enabled) }),
      ...(morningEnabled !== undefined && { morningEnabled: Boolean(morningEnabled) }),
      ...(morningTime !== undefined && { morningTime }),
      ...(eveningEnabled !== undefined && { eveningEnabled: Boolean(eveningEnabled) }),
      ...(eveningTime !== undefined && { eveningTime })
    });

    res.json({ success: true, config: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Test sending a Telegram message
app.post('/api/telegram/test', async (req, res) => {
  try {
    const { botToken, chatId } = req.body || {};
    if (botToken || chatId) {
      telegram.saveTelegramConfig({
        ...(botToken && { botToken: botToken.trim() }),
        ...(chatId && { chatId: String(chatId).trim() })
      });
    }

    const testText = `🤖 <b>KẾT NỐI MIHI TOEIC THÀNH CÔNG!</b>

Xin chào Minh Hiếu! 👋
Bot thông báo MiHi TOEIC đã được liên kết thành công với tài khoản Telegram của bạn.

⏰ <b>Lịch nhắc nhở mỗi ngày:</b>
• 🌅 <b>08:00 Sáng:</b> Nhắc học 1 chủ đề từ vựng Flashcard (20-30 phút).
• 🔥 <b>20:00 Tối:</b> Cảnh báo khẩn cấp cứu chuỗi Streak (nếu hôm đó bạn chưa học).

Chúc bạn ôn luyện chăm chỉ và sớm đạt mục tiêu TOEIC 600+ nhé! 🎉`;

    let baseUrl = `${req.protocol}://${req.get('host')}`;
    if (baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')) {
      baseUrl = 'https://mihi-toeic.onrender.com';
    }
    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '📖 Mở Web MiHi TOEIC', url: baseUrl }
        ]
      ]
    };

    const sent = await telegram.sendTelegramMessage(testText, replyMarkup, chatId);
    res.json({ success: true, message: 'Đã gửi tin nhắn thử nghiệm thành công!', result: sent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Telegram Webhook receiver for interactive dictionary & bot commands
app.post('/api/telegram/webhook', async (req, res) => {
  // Always acknowledge immediately with 200 OK so Telegram doesn't retry
  res.sendStatus(200);

  try {
    const update = req.body;
    if (update && update.message) {
      await telegram.handleIncomingTelegramMessage(update.message);
    }
  } catch (err) {
    console.error('[Telegram Webhook Error]:', err.message);
  }
});

// Trigger Telegram Cron (Can be called by cron-job.org / UptimeRobot / Webhook)
app.all('/api/telegram/cron', async (req, res) => {
  try {
    const forceType = req.query.force || req.query.type || null;
    let baseUrl = `${req.protocol}://${req.get('host')}`;
    if (baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')) {
      baseUrl = 'https://mihi-toeic.onrender.com';
    }
    const result = await telegram.checkTelegramScheduler(baseUrl, forceType);
    res.json({ success: true, cron: result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Internal Background Scheduler (runs every 60 seconds)
setInterval(() => {
  telegram.checkTelegramScheduler().catch(err => {
    console.error('[Telegram Scheduler Error]:', err.message);
  });
}, 60000);

// ================= WEB PUSH NOTIFICATION ENGINE (VAPID) =================
const pushService = require('./push');

// Get VAPID public key for browser subscription
app.get('/api/push/public-key', (req, res) => {
  res.json({ publicKey: pushService.vapidPublicKey });
});

// Register / Save browser PushSubscription
app.post('/api/push/subscribe', (req, res) => {
  const subscription = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Subscription data required' });
  }
  pushService.saveSubscription(subscription);
  res.json({ success: true, count: pushService.getSubscriptions().length });
});

// Test Web Push notification to current browser
app.post('/api/push/test', async (req, res) => {
  try {
    const { subscription } = req.body || {};
    if (subscription && subscription.endpoint) {
      pushService.saveSubscription(subscription);
    }

    const testPayload = {
      title: '🔥 MiHi TOEIC: Thông báo trang web hoạt động!',
      body: 'Tuyệt vời! Trang web MiHi TOEIC đã được cấp quyền gửi thông báo trực tiếp đến điện thoại/máy tính của bạn ngay cả khi đóng web!',
      icon: 'https://estudyme.com/images/icon/estudyme/favicon.png',
      badge: 'https://estudyme.com/images/icon/estudyme/favicon.png',
      tag: 'mihi-test-webpush',
      data: { url: '/' }
    };

    const result = await pushService.sendPushToAll(testPayload);
    res.json({ success: true, message: 'Đã gửi thông báo Web Push thành công!', result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Trigger Web Push Cron (Called by cron-job.org / Webhook at 8am & 8pm)
app.all('/api/push/cron', async (req, res) => {
  try {
    const forceType = req.query.force || req.query.type || null;
    const result = await pushService.triggerPushScheduler(forceType);
    res.json({ success: true, pushResult: result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Internal Background Scheduler for Web Push (runs every 60s if server is awake)
setInterval(() => {
  pushService.triggerPushScheduler().catch(err => {
    console.error('[WebPush Scheduler Error]:', err.message);
  });
}, 60000);

// Simple lightweight ping endpoint for keep-alive cronjobs (only 2 bytes)
app.get(['/ping', '/api/ping'], (req, res) => {
  res.setHeader('Content-Type', 'text/plain');
  res.send('OK');
});

// Catch-all for undefined /api routes (prevent returning 98KB index.html)
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Fallback to index.html for SPA routing
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🚀 TOEIC Test Pro Platform is running at: http://localhost:${PORT}`);
  console.log(`📁 Data directory: ${DATA_DIR}`);
  console.log(`=======================================================`);
});
