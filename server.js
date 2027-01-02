const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

if (require.main === module) {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
}

// Prefer IPv4 for outbound requests (Telegram API) regardless of how the process was started
try { require('dns').setDefaultResultOrder('ipv4first'); } catch (e) {}

const app = express();
const PORT = process.env.PORT || 3000;
const catalog = require('./lib/catalog');
const { prepareExam, gradeExam } = require('./lib/exams');
const { normalizeQuestion } = require('./lib/choices');
const Study = require('./public/study');
const DATA_DIR = catalog.contentDir;
const { stateDir, readJson: readJsonSafe, writeJson } = require('./lib/storage');

let db;
const operations=require('./lib/operations');
const ready = require('./lib/database').openDatabase(stateDir, process.env.DATABASE_URL,
  process.env.MIHI_DB_MEMORY === '1').then(async database => { db = database; await operations.init(db); await pushService.init(db); await telegramService.migrate(); });
if(require.main===module) ready.then(()=>{
  const backup=()=>operations.backups.run(db).catch(()=>console.error('Không xác minh được bản sao lưu tự động.'));
  setTimeout(backup,20000).unref();
  setInterval(backup,3600000).unref();
});
app.locals.ready = ready;
app.locals.closeDatabase = async () => { await ready; await db.close(); };
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  await ready;
  next();
});
app.disable('x-powered-by');
if (process.env.RENDER==='true') app.set('trust proxy',1);
app.use(require('compression')());
app.use(cors());
app.use(express.json({ limit: '512kb' }));
require('./lib/auth-limit').protect(app);
app.get('/icons-0.468.0.js',(req,res)=>res.sendFile(path.join(__dirname,'node_modules/lucide/dist/umd/lucide.min.js'),{maxAge:'365d',immutable:true}));
app.use(express.static(path.join(__dirname, 'public')));

function parseCard(card, questionNum) {
  const qData = card.question || {};
  const ansData = card.answer || {};
  const choices = card.choices?.length ? card.choices :
    [...(ansData.texts || []), ...(ansData.choices || [])].map((raw, i) => ({ raw, isCorrect: i === 0 }));
  const parsed = { questionNumber: questionNum, choices, correctAnswer: 'A' };
  normalizeQuestion(parsed);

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
    choices: parsed.choices,
    correctAnswer: parsed.correctAnswer,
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

      parsedQuestions.push({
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

// Serialize and compress the immutable lists once per process.
function catalogResponse(json) {
  const gzip = require('node:zlib').gzipSync(json);
  return (req, res) => {
    res.type('json').vary('Accept-Encoding').set('Cache-Control', 'public, max-age=300');
    if (req.acceptsEncodings('gzip')) return res.set('Content-Encoding', 'gzip').send(gzip);
    return res.send(json);
  };
}
app.get('/api/tests', catalogResponse(catalog.testsJSON));
app.get('/api/practice', catalogResponse(catalog.summaryJSON));

const topicCache = new Map();
async function loadTopic(id,original=false,includeUnpublished=false) {
  if(catalog.exams.get(id)?.custom){
    const data=await operations.content(db,id,includeUnpublished);
    if(!data) return null;
    return original?data:operations.apply(db,id,data);
  }
  let base = topicCache.get(id);
  if (base) {
    topicCache.delete(id);
    topicCache.set(id, base);
  } else {
    const raw = await fs.promises.readFile(path.join(DATA_DIR, id + '.json'), 'utf8');
    base = JSON.parse(raw.replaceAll('storage.googleapis.com//', 'storage.googleapis.com/')
      .replaceAll('": "estudyme/', '": "https://storage.googleapis.com/estudyme/'));
    if(!catalog.vocabulary.has(id)&&!base.flashcards) prepareExam(base,catalog.exams.get(id));
    if (topicCache.size >= 40) topicCache.delete(topicCache.keys().next().value);
    topicCache.set(id, base);
  }
  const data = structuredClone(base);
  if(catalog.vocabulary.has(id)||data.flashcards) return data;
  return original?data:operations.apply(db,id,data);
}

// API: Get specific test detail (with on-demand crawl + caching)
app.get('/api/test/:id', async (req, res) => {
  let { id } = req.params;
  let filePath = path.join(DATA_DIR, `${id}.json`);

  // If file doesn't exist directly, resolve slug/name to actual ID from summaries
  if (!/^[a-f0-9]{24}$/i.test(id)) {
    const clean = id.replace(/^(Từ vựng|Ngữ pháp):\s*/i, '').replace(/\s*\(.*?\)/g, '').trim().toLowerCase();
    const items = catalog.summary.flatMap(p => [...(p.byTopic || []), ...(p.byPart || []),
      ...(p.topics || []), ...(p.tests || [])]);
    const found = items.find(t => t.slug === clean || t.name?.trim().toLowerCase() === clean)
      || items.find(t => clean && t.name?.toLowerCase().includes(clean));
    if (found) {
      id = found.id;
      filePath = path.join(DATA_DIR, id + '.json');
    }
  }

  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(404).json({ error: 'Không tìm thấy đề.' });
  try {
    const data = await loadTopic(id);
    if (!data) return res.status(404).json({ error: 'Không tìm thấy đề.' });
    return res.json({ source: 'cache', ...data });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (!catalog.exams.has(id) && !catalog.vocabulary.has(id)) {
    return res.status(404).json({ error: 'Không tìm thấy đề.' });
  }

  // Not cached yet: fetch live from EstudyMe backend and cache
  try {
    console.log(`On-demand crawling test: ${id}...`);
    const resp = await fetch('https://v2.estudyme.com/api/get-card-by-topic-id', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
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

    if (!testData.totalQuestions) return res.status(404).json({ error: 'Chưa có câu hỏi.' });
    if (!catalog.vocabulary.has(id)) prepareExam(testData, catalog.exams.get(id));
    writeJson(filePath, testData);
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

  const topic = catalog.topics.get(id);
  if (topic && (topic.descriptionVi || topic.descriptionEn || topic.description)) return res.json(topic);

  // Fallback to upstream API
  const resp = await fetch('https://v2.estudyme.com/api/get-topic-by-id', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0'
    },
    body: JSON.stringify({ topicId: id })
  });
  if (!resp.ok) return res.status(resp.status).json({ error: 'Không tải được nội dung bài học.' });
  const data = await resp.json();
  res.json(data);
});

// API: Submit test results and compute standard TOEIC score
app.post('/api/submit', async (req, res) => {
  const { testId, testTitle, userAnswers, timeSpentSeconds, attemptId } = req.body;
  const mixed=typeof testId==='string' && testId.startsWith('mix-');
  const session = await getSessionFromReq(req);
  if (mixed && !session) return res.sendStatus(401);
  if (!mixed && (!/^[a-f0-9]{24}$/i.test(testId) || catalog.vocabulary.has(testId))) {
    return res.status(404).json({ error: 'Không tìm thấy đề.' });
  }
  let testData;
  try {
    testData = mixed ? await studio.resolve(db,session.userId,testId,loadTopic) : await loadTopic(testId);
    if (!testData) return res.sendStatus(404);
  } catch (err) {
    if (err.code === 'ENOENT') return res.status(404).json({ error: 'Không tìm thấy đề.' });
    throw err;
  }
  if (!testData.totalQuestions) return res.status(400).json({ error: 'Đề chưa có câu hỏi.' });
  const resultRecord = {
    id: crypto.randomUUID(),
    testId,
    testTitle: String(testTitle || catalog.exams.get(testId)?.name || testData.title || '').slice(0, 200),
    date: new Date().toISOString(),
    totalQuestions: testData.totalQuestions,
    timeSpentSeconds: Math.max(0, Math.floor(Number(timeSpentSeconds) || 0)),
    ...gradeExam(testData, userAnswers || {})
  };

  if (Array.isArray(req.body.timings)) {
    let remaining=resultRecord.timeSpentSeconds*1000;
    resultRecord.timings=resultRecord.detailedResults.map((q,i)=>{
      const ms=req.body.timings[i];
      const spent=Number.isSafeInteger(ms) && ms>0 ? Math.min(ms,remaining) : 0;
      remaining-=spent;
      return [q.part,spent];
    });
  }
  if (!session && (attemptId || req.headers.authorization)) return res.status(401).json({error:'Cần đăng nhập lại để nộp bài.'});
  if (session) {
    await changeList(session, 'history', async (history, tx, progress) => {
      const key = typeof attemptId === 'string' && attemptId.length <= 80 ? attemptId : null;
      const previous = key && history.find(item => item.attemptId === key && item.testId === testId);
      // A lost response can be followed by a retry with edits while time remains.
      if (previous) {
        resultRecord.id = previous.id;
        resultRecord.date = previous.date;
      }
      const entry = {
        id: resultRecord.id,
        attemptId: key,
        type: 'test',
        simulation: req.body.simulation===true,
        testId: resultRecord.testId,
        testTitle: resultRecord.testTitle,
        title: resultRecord.testTitle,
        subtitle: `Hoàn thành ${resultRecord.correctCount}/${resultRecord.totalQuestions} câu`,
        badge: req.body.practice===true ? 'Luyện tập' : req.body.simulation===true ? 'Thi mô phỏng' : 'Bài thi',
        date: resultRecord.date,
        score: resultRecord.score.totalScore,
        accuracy: resultRecord.accuracy,
        answered: resultRecord.correctCount + resultRecord.wrongCount,
        correct: resultRecord.correctCount,
        totalQuestions: resultRecord.totalQuestions,
        timings: resultRecord.timings,
        ...learning.summarize(resultRecord, req.body.practice),
        timeSpentSeconds: resultRecord.timeSpentSeconds
      };
      achievements.record(progress, history, previous, entry);
      if (previous) Object.assign(previous, entry);
      else history.unshift(entry);
      await notebook.record(tx, session.userId, resultRecord);
      await drafts.finish(tx, session.userId, key);
    });
  }

  res.json(resultRecord);
});

function getSessionFromReq(req) {
  return db.session(getAuthTokenFromReq(req));
}

operations.routes(app,()=>db,getSessionFromReq,loadTopic);
const studio = require('./lib/studio');
studio.routes(app, () => db, getSessionFromReq, loadTopic);
const drafts = require('./lib/drafts');
drafts.routes(app, () => db, getSessionFromReq);
require('./lib/recovery').routes(app, () => db, hashPassword, getSessionFromReq, verifyPassword);
const achievements = require('./lib/achievements');
require('./lib/tutor').routes(app, getSessionFromReq, loadTopic, () => db);
const learning = require('./lib/learning');
learning.routes(app, () => db, getSessionFromReq);
const notebook = require('./lib/notebook');
notebook.routes(app, () => db, getSessionFromReq, loadTopic);

async function changeList(session, field, update) {
  const items = await db.change(session.userId, async (progress, tx) => {
    const list = progress[field] || [];
    await update(list, tx, progress);
    if (field === 'history') list.splice(300);
    progress[field] = list;
    return list;
  });
  if (operations.isAdmin(session.userId)) {
    writeJson(path.join(stateDir, field === 'history' ? 'history.json' : 'wrong_vocab.json'), items);
  }
  return items;
}

// API: Save custom study activity (vocabulary, grammar, lessons)
app.post('/api/history/activity', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) {
    return res.status(401).json({ error: 'Chưa đăng nhập.' });
  }

  const { type, title, subtitle, badge, score, accuracy, details } = req.body || {};
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 200) : '';
  if (!cleanTitle) {
    return res.status(400).json({ error: 'Title is required' });
  }
  const safeDetails = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  if (JSON.stringify(safeDetails).length > 8192) {
    return res.status(400).json({ error: 'Details payload too large' });
  }

  const activityRecord = {
    id: Date.now().toString(),
    type: typeof type === 'string' ? type.slice(0, 32) : 'activity', // 'vocabulary' | 'grammar' | 'practice' | 'test'
    title: cleanTitle,
    subtitle: typeof subtitle === 'string' ? subtitle.slice(0, 300) : '',
    badge: typeof badge === 'string' && badge.trim() ? badge.slice(0, 60) : (type === 'vocabulary' ? 'Từ vựng' : type === 'grammar' ? 'Ngữ pháp' : 'Hoạt động'),
    score: score !== undefined ? score : null,
    accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
    date: new Date().toISOString(),
    details: safeDetails
  };

  await changeList(session, 'history', history => {

    // Prevent duplicate logs if identical activity logged within last 3 minutes
    const recentDuplicate = history.find(h =>
      h.title === activityRecord.title &&
      h.type === activityRecord.type &&
      (Date.now() - new Date(h.date).getTime()) < 180000
    );

    if (!recentDuplicate) history.unshift(activityRecord);
    else if (type==='vocabulary' && activityRecord.accuracy!==null) {
      Object.assign(recentDuplicate,activityRecord,{id:recentDuplicate.id});
    }
  });

  res.json({ success: true, record: activityRecord });
});

// API: Get study history
app.get('/api/history', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) {
    return res.json([]);
  }
  res.set('Cache-Control', 'no-store');
  const history = (await db.progress(session.userId)).history || [];
  if (req.query.mistakes !== '1') return res.json(history);
  const attempts = history.filter(h => h.testId && h.id).map(h => String(h.id));
  if (!attempts.length) return res.json(history);
  const { rows } = await db.query(
    `SELECT attempt, count(*)::int AS mistakes FROM mihi_errors
     WHERE user_id=$1 AND attempt=ANY($2::text[]) GROUP BY attempt`,
    [session.userId, attempts]);
  const counts = new Map(rows.map(r => [r.attempt, r.mistakes]));
  res.json(history.map(h => ({ ...h, mistakes: counts.get(String(h.id)) || 0 })));
});

app.get('/api/history/:attempt/errors', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const session = await getSessionFromReq(req);
  if (!session) return res.sendStatus(401);
  const history = (await db.progress(session.userId)).history || [];
  const entry = history.find(h => String(h.id) === req.params.attempt && h.testId);
  if (!entry) return res.sendStatus(404);
  const exam = catalog.exams.has(entry.testId) ? await loadTopic(entry.testId) :
    await studio.resolve(db,session.userId,entry.testId,loadTopic);
  if (!exam) return res.sendStatus(404);
  const {rows}=await db.query('SELECT test_id,num,answer FROM mihi_errors WHERE user_id=$1 AND attempt=$2',
    [session.userId,req.params.attempt]);
  const saved = new Map(rows.map(r=>[r.test_id+':'+r.num,r.answer]));
  const answers={};
  for(const group of exam.data) for(const q of group.questions || [group.question])
    answers[q.questionNumber]=saved.get((q.source || entry.testId)+':'+(q.sourceNum || q.questionNumber));
  res.json(gradeExam(exam, answers).detailedResults.filter(q => q.userAnswer && !q.isCorrect));
});

// The legacy owner mirrors are never a source of progress for another account.
app.get('/api/streak', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  const p = await db.progress(session.userId);
  res.json(sanitizeUserStreak(p.streak, p.studyTime, session.accountCreatedAt));
});

function getVnDateOffsetStr(daysOffset = 0) {
  return Study.vnDate(Date.now() + daysOffset * 86400000);
}

app.get('/api/wrong-vocab', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.json({ items: [], today: getVnDateOffsetStr(0) });
  const list = (await db.progress(session.userId)).wrongVocab || [];
  list.sort((a, b) => (a.reviewDueDate || '').localeCompare(b.reviewDueDate || ''));
  res.json({ items: list, today: getVnDateOffsetStr(0) });
});

app.post('/api/wrong-vocab/add', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  const body = req.body || {};
  const incoming = Array.isArray(body.cards) ? body.cards : (body.card ? [body.card] : []);
  if (incoming.length === 0) return res.status(400).json({ error: 'No card provided' });

  const today = getVnDateOffsetStr(0);
  const dueDate = getVnDateOffsetStr(1);
  const list = await changeList(session, 'wrongVocab', list => {

    incoming.slice(0, 100).forEach(c => {
      if (!c || !c.word) return;
      const wordText = String(c.word).trim().slice(0, 120);
      if (!wordText) return;
      const wordKey = wordText.toLowerCase();
      const idx = list.findIndex(x => (x.id && c.id && x.id === c.id) || (x.word && x.word.toLowerCase() === wordKey));
      const entry = {
        id: String(c.id || wordKey).slice(0, 120),
        word: wordText,
        phonetic: String(c.phonetic || '').slice(0, 120),
        meaningVi: String(c.meaningVi || '').slice(0, 400),
        audioUrl: String(c.audioUrl || '').slice(0, 500),
        imageUrl: String(c.imageUrl || '').slice(0, 500),
        exampleEn: String(c.exampleEn || '').slice(0, 500),
        exampleVi: String(c.exampleVi || '').slice(0, 500),
        topicId: String(c.topicId || '').slice(0, 80),
        topicName: String(c.topicName || '').slice(0, 160),
        stage: 0,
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
    if (list.length > 2000) list.splice(2000);

  });
  res.json({ success: true, items: list, today });
});

app.post('/api/wrong-vocab/review', async (req,res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({error:'Chưa đăng nhập.'});
  const today = Study.vnDate();
  const list = await changeList(session,'wrongVocab', items => {
    learning.advanceWord(items,req.body?.id,today);
  });
  res.json({items:list,today});
});

app.post('/api/wrong-vocab/mastered', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  const { id, word } = req.body || {};
  const wordKey = word ? String(word).trim().toLowerCase() : '';
  const list = await changeList(session, 'wrongVocab', items => {
    const keep = items.filter(x => {
      if (id && x.id === id) return false;
      if (wordKey && x.word && x.word.toLowerCase() === wordKey) return false;
      return true;
    });
    items.splice(0, items.length, ...keep);
  });
  res.json({ success: true, items: list });
});

// ================= USER AUTHENTICATION (LOGIN / REGISTER) =================
const scrypt = require('node:util').promisify(crypto.scrypt);
async function hashPassword(password, salt = null) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(String(password), s, 64)).toString('hex');
  return { salt: s, hash };
}

async function verifyPassword(password, salt, storedHash) {
  const { hash } = await hashPassword(password, salt);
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
    admin:operations.isAdmin(u.id),
    fullName: u.fullName,
    email: u.email,
    avatar: !u.avatar || u.avatar === '/mihi.jpg' ? '/avatar.jpg' : u.avatar,
    createdAt: u.createdAt
  };
}

async function createAuthSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.addSession(token, user.id);
  return token;
}

function getAuthTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

app.post('/api/auth/register', async (req, res) => {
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
  if (rawPass.length < 8 || rawPass.length > 128) {
    return res.status(400).json({ error: 'Mật khẩu cần từ 8 đến 128 ký tự.' });
  }

  if(cleanEmail && (cleanEmail.length>254 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(cleanEmail)))
    return res.status(400).json({error:'Địa chỉ email chưa hợp lệ.'});
  const existing = await db.find(cleanUser, cleanEmail);
  if (existing) return res.status(409).json({ error: existing.username.toLowerCase() === cleanUser.toLowerCase()
    ? 'Tên đăng nhập này đã tồn tại.' : 'Email này đã được sử dụng.' });

  const { salt, hash } = await hashPassword(rawPass);
  const newUser = {
    id: crypto.randomUUID(),
    username: cleanUser,
    fullName: cleanName,
    email: cleanEmail,
    passwordHash: hash,
    salt,
    avatar: '/avatar.jpg',
    createdAt: new Date().toISOString()
  };

  const today = getVnDateOffsetStr(0);
  const initialProgress = {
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
  };
  try {
    await db.addUser(newUser,initialProgress);
  } catch(err) {
    if(err.code==='23505') return res.status(409).json({error:'Tên đăng nhập hoặc email đã được sử dụng.'});
    throw err;
  }
  const token = await createAuthSession(newUser);
  res.json({ success: true, token, user: sanitizeUser(newUser), isNewUser: true });
});

app.post('/api/auth/login', async (req, res) => {
  const { identifier, password } = req.body || {};
  const idKey = String(identifier || '').trim().toLowerCase();
  const rawPass = String(password || '');

  if (!idKey || !rawPass) {
    return res.status(400).json({ error: 'Vui lòng nhập Tên đăng nhập/Email và Mật khẩu.' });
  }

  const user = await db.find(idKey, idKey);
  if (!user) {
    return res.status(401).json({ error: 'Sai tên đăng nhập/email hoặc mật khẩu.' });
  }
  if (!user.passwordHash || !user.salt) {
    return res.status(401).json({ error: 'Tài khoản này đăng ký bằng Google. Vui lòng bấm "Tiếp tục với Google" để đăng nhập.' });
  }
  if (!await verifyPassword(rawPass, user.salt, user.passwordHash)) {
    return res.status(401).json({ error: 'Sai tên đăng nhập/email hoặc mật khẩu.' });
  }

  if(user.suspended) return res.status(403).json({error:'Tài khoản đang tạm khóa.'});
  const token = await createAuthSession(user);
  res.json({ success: true, token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', async (req, res) => {
  const session = await getSessionFromReq(req);
  const user = session && await db.user(session.userId);
  res.json({ authenticated: !!user, user: sanitizeUser(user) });
});

app.post('/api/auth/logout', async (req, res) => {
  const token = getAuthTokenFromReq(req);
  if (token) await db.logout(token);
  res.json({ success: true });
});

app.post('/api/auth/update-profile', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });
  const { fullName } = req.body || {};
  const cleanName = String(fullName || '').trim();
  if (!cleanName) return res.status(400).json({ error: 'Họ tên không được để trống.' });

  const user = await db.user(session.userId);
  if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

  user.fullName = cleanName;
  await db.update(user.id, { fullName: user.fullName });
  res.json({ success: true, user: sanitizeUser(user) });
});

app.post('/api/auth/update-avatar', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });

  const { avatar } = req.body || {};
  const user = await db.user(session.userId);
  if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

  if (avatar === '' || avatar === null || avatar === undefined) {
    user.avatar = '/avatar.jpg';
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
  await db.update(user.id, { avatar: user.avatar });
  res.json({ success: true, user: sanitizeUser(user) });
});

app.post('/api/auth/change-password', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Bạn chưa đăng nhập.' });

  const { currentPassword, newPassword } = req.body || {};
  const newPass = String(newPassword || '');
  if (newPass.length < 8 || newPass.length > 128) {
    return res.status(400).json({ error: 'Mật khẩu mới cần từ 8 đến 128 ký tự.' });
  }

  const user = await db.user(session.userId);
  if (!user) return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });

  const hasPassword = Boolean(user.passwordHash && user.salt);
  if (hasPassword && !await verifyPassword(String(currentPassword || ''), user.salt, user.passwordHash)) {
    return res.status(401).json({ error: 'Mật khẩu hiện tại không đúng.' });
  }

  const { salt, hash } = await hashPassword(newPass);
  user.salt = salt;
  user.passwordHash = hash;
  const currentToken = getAuthTokenFromReq(req);
  await db.transaction(async tx => {
    await tx.query('SELECT id FROM mihi_users WHERE id=$1 FOR UPDATE',[user.id]);
    await tx.query('DELETE FROM mihi_sessions WHERE user_id=$1 AND token<>$2',[user.id,currentToken]);
    await tx.query('DELETE FROM mihi_backup_codes WHERE user_id=$1',[user.id]);
    await tx.query('DELETE FROM mihi_resets WHERE user_id=$1',[user.id]);
    await tx.query('DELETE FROM mihi_reset_codes WHERE user_id=$1',[user.id]);
    await tx.query('UPDATE mihi_users SET profile=profile || $2::jsonb WHERE id=$1',
      [user.id,JSON.stringify({salt,passwordHash:hash})]);
  });
  res.json({ success: true, hadPassword: hasPassword });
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

app.get('/api/auth/google-config', async (req, res) => {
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

    const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, {
      signal: AbortSignal.timeout(10000)
    });
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Mã xác thực Google không hợp lệ hoặc đã hết hạn.' });
    }

    const payload = await verifyRes.json();
    const emailVerified = payload.email_verified === 'true' || payload.email_verified === true;
    if (payload.aud !== clientId || !payload.sub || !payload.email || !emailVerified) {
      return res.status(401).json({ error: 'Không thể xác minh tài khoản Google này.' });
    }

    const email = String(payload.email).trim().toLowerCase();
    let user = await db.find(null, email, payload.sub);
    let isNewUser = false;
    if (user) {
      if(user.suspended) return res.status(403).json({error:'Tài khoản đang tạm khóa.'});
      if(user.googleId && user.googleId!==payload.sub) return res.status(403).json({error:'Tài khoản Google không khớp.'});
      if(!user.googleId && user.passwordHash) {
        return res.status(409).json({error:'Email này đã được đăng ký bằng mật khẩu. Vui lòng đăng nhập bằng tên đăng nhập/email và mật khẩu.'});
      }
      let changed = false;
      if (!user.googleId) {
        user.googleId = payload.sub;
        changed = true;
      }
      if (!user.avatar && payload.picture) {
        user.avatar = payload.picture;
        changed = true;
      }
      if (changed) await db.update(user.id, { googleId: user.googleId, avatar: user.avatar });
    } else {
      isNewUser = true;
      const emailPrefix = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || 'user';
      let uniqueUsername = emailPrefix;
      let suffix = 1;
      while (await db.find(uniqueUsername, null)) {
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
        avatar: payload.picture || '/avatar.jpg',
        authProvider: 'google',
        createdAt: new Date().toISOString()
      };
      const today = getVnDateOffsetStr(0);
      await db.addUser(user, {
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

    const token = await createAuthSession(user);
    res.json({ success: true, token, user: sanitizeUser(user), isNewUser });
  } catch (err) {
    console.error('[Google Auth Error]:', err.message);
    res.status(500).json({ error: 'Lỗi xác thực tài khoản Google.' });
  }
});

// Per-user Learning Progress Sync (Streak, Study Time, Wrong Vocab, Flashcard Status)
function clampSeconds(n, max = 86400) {
  const num = Number(n);
  return Number.isFinite(num) && num > 0 ? Math.min(Math.floor(num), max) : 0;
}
function mergeStudyTimeObjects(a, b) {
  const allowedFields = ['total','reading','listening','vocabulary','exam','grammar','general'];
  const res = {
    totalSeconds: Math.max(clampSeconds(a?.totalSeconds, 1e9), clampSeconds(b?.totalSeconds, 1e9)),
    categories: { ...((a && a.categories) || {}) },
    daily: { ...((a && a.daily) || {}) }
  };
  if (b && b.categories) {
    for (const k of allowedFields) {
      if (k === 'total' || b.categories[k] === undefined) continue;
      res.categories[k] = Math.max(clampSeconds(res.categories[k], 1e9), clampSeconds(b.categories[k], 1e9));
    }
  }
  if (b && b.daily) {
    Object.keys(b.daily).forEach(day => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      const curD = res.daily[day] || {};
      const incD = b.daily[day] || {};
      const mergedDay = { ...curD };
      for (const k of allowedFields) {
        if (incD[k] === undefined) continue;
        mergedDay[k] = Math.max(clampSeconds(mergedDay[k], 86400), clampSeconds(incD[k], 86400));
      }
      res.daily[day] = mergedDay;
    });
  }
  // A daily-only sync must also contribute to the lifetime total.
  const sum = field => Object.values(res.daily).reduce((n,d)=>n+clampSeconds(d?.[field], 86400),0);
  res.totalSeconds=Math.max(res.totalSeconds,sum('total'));
  for (const field of ['reading','listening','vocabulary','exam','grammar','general'])
    res.categories[field]=Math.max(res.categories[field]||0,sum(field));
  return res;
}

function mergeCards(existing={},incoming={}) {
  const merged={...existing};
  function updated(value) {
    try { return Number(JSON.parse(value)?.updated)||0; } catch { return 0; }
  }
  for (const [key,value] of Object.entries(incoming||{})) {
    if (!/^mihi_(fc|flashcard)_/.test(key) || typeof value!=='string' || value.length > 4096) continue;
    if (!Object.prototype.hasOwnProperty.call(merged, key) && Object.keys(merged).length >= 200) continue;
    if (key.startsWith('mihi_fc_v2_') && updated(merged[key])>updated(value)) continue;
    merged[key]=value;
  }
  return merged;
}

function sanitizeUserStreak(streak, studyTime, userCreatedAt) {
  const today = Study.vnDate();
  const created = userCreatedAt ? Study.vnDate(Date.parse(userCreatedAt)) : null;
  const history = Array.isArray(streak?.history) ? streak.history : [];
  let startDate = streak?.startDate || created || today;
  if (created && startDate < created && !history.some(d => d < created)) startDate = created;
  return Study.streakForDay({ ...streak, history, startDate }, today, studyTime?.daily?.[today]?.total || 0);
}

function syncOwnerMirrors(merged) {
  writeJson(path.join(stateDir, 'streak.json'), merged.streak);
  const today = Study.vnDate();
  const entry = merged.studyTime.daily[today];
  if (entry) {
    const file = path.join(stateDir, 'study_time.json');
    const days = readJsonSafe(file, {});
    days[today] = { totalSeconds: entry.total, categories: entry, lastUpdated: new Date().toISOString() };
    writeJson(file, days);
  }
}

app.get('/api/auth/progress', async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  const progress = await db.progress(session.userId);
  progress.streak = sanitizeUserStreak(progress.streak, progress.studyTime, session.accountCreatedAt);
  res.json({ success: true, progress });
});

app.post(['/api/auth/progress', '/api/study-time/sync', '/api/streak/sync'], async (req, res) => {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  let incoming = req.body || {};
  if (req.path === '/api/study-time/sync') {
    const { date, seconds, categories } = incoming;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Ngày học không hợp lệ.' });
    }
    const cleanSeconds = clampSeconds(seconds, 86400);
    incoming = { studyTime: { daily: { [date]: { ...(categories && typeof categories === 'object' ? categories : {}), total: cleanSeconds } } } };
  } else if (req.path === '/api/streak/sync') {
    incoming = { streak: incoming };
  }
  const merged = await db.change(session.userId, existing => {
    const mergedStudyTime = mergeStudyTimeObjects(existing.studyTime, incoming.studyTime);
    const incomingStreak = incoming.streak || {};
    const mergedStreak = sanitizeUserStreak({
      startDate: existing.streak?.startDate || incomingStreak.startDate,
      bestStreak: Math.max(existing.streak?.bestStreak || 0, incomingStreak.bestStreak || 0),
      history: [...(existing.streak?.history || []), ...(incomingStreak.history || [])]
    }, mergedStudyTime, session.accountCreatedAt);

    // History and wrong words have their own endpoints. A stale device must not
    // replace new events or resurrect words that another device has mastered.
    const merged = {
      streak: mergedStreak,
      studyTime: mergedStudyTime,
      wrongVocab: existing.wrongVocab || [],
      flashcardProgress: mergeCards(existing.flashcardProgress,incoming.flashcardProgress),
      history: existing.history || [],
      lastSyncedAt: new Date().toISOString()
    };

    return Object.assign(existing, merged);
  });

  const { streak: mergedStreak, studyTime: mergedStudyTime } = merged;
  if (operations.isAdmin(session.userId)) syncOwnerMirrors(merged);
  if (req.path === '/api/study-time/sync') {
    return res.json({ success: true, date: req.body.date, totalSeconds: mergedStudyTime.daily[req.body.date].total });
  }
  if (req.path === '/api/streak/sync') return res.json({ success: true, streak: mergedStreak });
  const progress = req.query.brief === '1' ? { streak: mergedStreak, studyTime: mergedStudyTime } : merged;
  res.json({ success: true, progress });
});

// ================= TELEGRAM BOT NOTIFICATION APIS =================
const telegram = require('./telegram');
const telegramService = require('./lib/telegram-service').createService(()=>db,telegram,loadTopic);
telegramService.routes(app,getSessionFromReq);
const community=require('./lib/community');
community.routes(app,()=>db,getSessionFromReq,telegram);
app.locals.weeklyReports=(now,send)=>community.dispatch(db,telegram,now,send);
telegram.setOwnerLookup(()=>operations.ownerId() ? db.user(operations.ownerId()) : null);

// Health check endpoint for external ping / keep-alive
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    dbReady: Boolean(db),
    app: 'MiHi TOEIC',
    time: new Date().toISOString(),
    vietnamTime: telegram.getVietnamDate().toISOString()
  });
});

// Shared Telegram settings belong to the reminder account.
app.use(['/api/telegram/status','/api/telegram/config','/api/telegram/test'],async(req,res,next)=>{
  const session=await getSessionFromReq(req);
  if (!session) return res.sendStatus(401);
  if (!operations.isAdmin(session.userId)) return res.sendStatus(403);
  req.sessionOwner=session.userId;
  res.set('Cache-Control','no-store');
  next();
});
app.use(['/api/push/cron'],async(req,res,next)=>{
  if ((req.query.force || req.query.type) && !operations.isAdmin((await getSessionFromReq(req))?.userId))
    return res.sendStatus(403);
  next();
});

require('./lib/telegram-settings')(app,telegram,telegramService);

const checkWeeklyReports=community.weeklyScheduler(app.locals.weeklyReports,telegram);
// Internal Background Scheduler (runs every 60 seconds)
if (require.main === module) setInterval(() => {
  checkWeeklyReports().catch(()=>console.error('Không gửi được báo cáo tuần.'));
  telegramService.tick().catch(err => {
    console.error('Không kiểm tra được lịch Telegram.');
  });
}, 60000);

// ================= WEB PUSH NOTIFICATION ENGINE (VAPID) =================
const pushService = require('./push');

// Get VAPID public key for browser subscription
app.get('/api/push/public-key', (req, res) => {
  res.json({ publicKey: pushService.vapidPublicKey });
});

// Register / Save browser PushSubscription
app.use(['/api/push/subscribe','/api/push/test','/api/push/unsubscribe'],async(req,res,next)=>{
  const session=await getSessionFromReq(req);
  if (!session) return res.sendStatus(401);
  req.learner=session.userId;
  next();
});
function isAllowedPushEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'fcm.googleapis.com' || h === 'android.googleapis.com' || h === 'updates.push.services.mozilla.com' || h === 'web.push.apple.com') return true;
    if (h.endsWith('.notify.windows.com') || h.endsWith('.push.apple.com') || h.endsWith('.push.services.mozilla.com')) return true;
    if (process.env.MIHI_DB_MEMORY === '1' && h.endsWith('.example.invalid')) return true;
    return false;
  } catch { return false; }
}
const pushTestLimit = require('./lib/auth-limit').limiter(5);

app.post('/api/push/subscribe', async (req,res)=>{
  const {endpoint,keys,settings}=req.body||{};
  if(!isAllowedPushEndpoint(endpoint)||typeof keys?.auth!=='string'||typeof keys?.p256dh!=='string'||
    !keys.auth||!keys.p256dh||keys.auth.length>512||keys.p256dh.length>512)
    return res.status(400).json({error:'Thiếu thông tin thiết bị.'});
  await pushService.saveSubscription({endpoint,keys:{auth:keys.auth,p256dh:keys.p256dh},userId:req.learner,settings:pushService.preferences(settings||{})});
  res.json({success:true});
});
app.post('/api/push/unsubscribe',async(req,res)=>{
  const sub=pushService.getSubscriptions().find(s=>s.endpoint===req.body?.endpoint && s.userId===req.learner);
  if(sub) await pushService.removeSubscription(sub.endpoint,req.learner);
  res.json({success:true});
});

app.post('/api/push/test', async (req, res) => {
  try {
    if (!pushTestLimit(req.learner)) return res.status(429).json({ error: 'Thử gửi quá nhiều lần. Vui lòng thử lại sau 10 phút.' });
    const sub=pushService.getSubscriptions().find(s=>s.userId===req.learner && s.endpoint===req.body?.subscription?.endpoint);
    if(!sub) return res.status(400).json({error:'Thiết bị này chưa đăng ký thông báo.'});

    const testPayload = {
      title: '🔥 Chào '+Study.learnerName(await db.user(req.learner))+'! MiHi TOEIC đã bật thông báo.',
      body: 'Tuyệt vời! Trang web MiHi TOEIC đã được cấp quyền gửi thông báo trực tiếp đến điện thoại/máy tính của bạn ngay cả khi đóng web!',
      icon: '/app-192.png',
      badge: '/app-192.png',
      tag: 'mihi-test-webpush',
      data: { url: '/' }
    };

    const result = await pushService.deliver([sub],testPayload);
    if(!result.successful) return res.status(502).json({error:'Không gửi được thông báo đến thiết bị.'});
    res.json({ success: true, message: 'Đã gửi thông báo Web Push thành công!', result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Trigger Web Push Cron (Called by cron-job.org / Webhook at 8am & 8pm)
app.all('/api/push/cron', async (req, res) => {
  try {
    const forceType = req.query.force || req.query.type || null;
    const result = await pushService.triggerPushScheduler(forceType,db);
    res.json({ success: true, pushResult: result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Internal Background Scheduler for Web Push (runs every 60s if server is awake)
if (require.main === module) setInterval(() => {
  pushService.triggerPushScheduler(null,db).catch(err => {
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

app.use('/api', (err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('API error', err.code || err.name);
  res.status(err.status || 500).json({ error: 'Không xử lý được yêu cầu. Hãy thử lại.' });
});

// Fallback to index.html for SPA routing
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

module.exports = app;

if (require.main === module) ready.then(() => {
  const server = app.listen(PORT, () => {
    telegramService.registerWebhook().catch(error=>console.warn('Telegram webhook setup failed',error.code||'UNKNOWN','Check Render settings and restart.'));
    console.log(`MiHi TOEIC http://localhost:${PORT}`);
    console.log(process.env.DATABASE_URL ? 'PostgreSQL connected' : 'PGlite local database ready');
  });
  function shutdown() {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}).catch(error => {
  console.error('Database startup failed', error.code || error.name);
  process.exit(1);
});
