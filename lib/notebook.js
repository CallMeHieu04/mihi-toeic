const Study = require('../public/study');
const catalog = require('./catalog');
const { gradeExam } = require('./exams');

const intervals = Study.intervals;

async function record(tx, user, result) {
  const params = [user, result.id];
  await tx.query('DELETE FROM mihi_errors WHERE user_id=$1 AND attempt=$2', params);
  const wrong = result.detailedResults.filter(q => q.userAnswer && !q.isCorrect).map(q => ({
    source:q.source || result.testId, num: q.sourceNum || q.questionNumber, answer: q.userAnswer.slice(0, 500), part: q.part,
    prompt: q.questionText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
  }));
  if (!wrong.length) return;
  await tx.query(`INSERT INTO mihi_errors(user_id,test_id,attempt,num,answer,part,prompt,happened)
    SELECT $1,source,$2,num,answer,part,prompt,$3 FROM
      jsonb_to_recordset($4::jsonb) AS x(source text,num int,answer text,part int,prompt text)`,
    [...params, result.date, JSON.stringify(wrong)]);
}

const listing = `SELECT e.*, r.stage,r.due,r.mastered FROM (
  SELECT DISTINCT ON(test_id,num) user_id,test_id,num,answer,part,prompt,happened,
  (count(*) OVER (PARTITION BY test_id,num))::int AS mistakes
  FROM mihi_errors WHERE user_id=$1 AND ($2::text IS NULL OR (test_id=$2 AND num=$3))
  ORDER BY test_id,num,happened DESC,attempt DESC
) e LEFT JOIN mihi_reviews r ON e.user_id=r.user_id AND e.test_id=r.test_id
  AND e.num=r.num AND r.reviewed >= e.happened
ORDER BY e.happened DESC,e.num`;

async function entries(db, user, id = null, number = null) {
  const result = await db.query(listing, [user, id, number]);
  return result.rows.map(row => {
    const { test_id, num, mistakes, part, prompt, answer, happened } = row;
    const meta = catalog.exams.get(test_id);
    const prefix = meta?.kind === 'mini' ? 'Mini ' : meta?.kind === 'full' ? 'Full ' : '';
    return { testId: test_id, num, mistakes, part, prompt, answer, happened,
      title: prefix + (meta?.name || 'Bài luyện tập'), topic: meta?.topic || '',
      stage: row.stage || 0, mastered: !!row.mastered,
      due: row.due || Study.vnDate(new Date(happened).getTime() + 86400000) };
  });
}

async function dueSchedule(db,id,today,through=today) {
  const { rows } = await db.query(`WITH errors AS (
      SELECT user_id,test_id,num,max(happened) AS last_error FROM mihi_errors
      WHERE user_id=$1 GROUP BY user_id,test_id,num
    ), calendar AS (
      SELECT CASE WHEN r.reviewed >= e.last_error THEN
        CASE WHEN NOT r.mastered THEN r.due END
        ELSE to_char((e.last_error AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1,'YYYY-MM-DD')
      END AS due
      FROM errors e LEFT JOIN mihi_reviews r USING(user_id,test_id,num)
    ) SELECT greatest(due,$2::text) AS day, count(*)::int AS total FROM calendar
      WHERE due <= $3 GROUP BY 1`,[id,today,through]);
  return Object.fromEntries(rows.map(r=>[r.day,r.total]));
}

function routes(app, getDb, sessionFor, loadTopic) {
  app.use('/api/notebook', async (req, res, next) => {
    const session = await sessionFor(req);
    if (!session) return res.status(401).json({ error: 'Bạn cần đăng nhập lại.' });
    res.set('Cache-Control', 'no-store');
    req.learner = session.userId;
    next();
  });
  app.get('/api/notebook/due', async (req, res) => {
    const today = Study.vnDate();
    res.json({total:(await dueSchedule(getDb(),req.learner,today))[today] || 0});
  });
  app.get('/api/notebook', async (req, res) => {
    res.json({ items: await entries(getDb(), req.learner), today: Study.vnDate() });
  });
  app.post('/api/notebook/:id/:num', async (req, res) => {
    const id = req.params.id;
    const num = Number(req.params.num);
    const { action, answer } = req.body || {};
    if (!/^[a-f\d]{24}$/i.test(id) || !Number.isInteger(num) || num < 1 || num > 1000)
      return res.sendStatus(404);
    if (!['view','master','restore','answer'].includes(action) ||
      (action === 'answer' && (typeof answer !== 'string' || !answer.trim() || answer.length > 500))) {
      return res.status(400).json({ error: 'Vui lòng kiểm tra câu trả lời.' });
    }
    const db = getDb();
    const [item] = await entries(db, req.learner, id, num);
    if (!item) return res.sendStatus(404);
    let detail;
    if (action === 'view' || action === 'answer') {
      const exam = await loadTopic(id);
      const group = exam.data.find(c => (c.questions || [c.question]).some(q => q.questionNumber === num));
      if (!group) return res.sendStatus(404);
      detail = gradeExam({ ...exam, data: [group] }, { [num]: action === 'view' ? item.answer : answer })
        .detailedResults.find(q => q.questionNumber === num);
      if (action === 'view') return res.json({ detail });
    }
    const stage = detail?.isCorrect ? Math.min(intervals.length, item.stage + 1) : 0;
    const mastered = action === 'master' || stage === intervals.length;
    const days = action === 'restore' ? 0 : intervals[stage] || 30;
    const due = Study.vnDate(Date.now() + days * 86400000);
    await db.query(`INSERT INTO mihi_reviews(user_id,test_id,num,stage,due,mastered,reviewed)
      VALUES($1,$2,$3,$4,$5,$6,clock_timestamp())
      ON CONFLICT (user_id,test_id,num) DO UPDATE SET stage=excluded.stage,due=excluded.due,
        mastered=excluded.mastered,reviewed=excluded.reviewed`,
      [req.learner,id,num,stage,due,mastered]);
    if(action==='answer') await db.query(
      "INSERT INTO mihi_daily_actions VALUES($1,$2,'review',$3) ON CONFLICT DO NOTHING",
      [req.learner,Study.vnDate(),id+':'+num]);
    res.json({ detail, stage, due, mastered });
  });
}

module.exports = { routes, record, dueSchedule, entries };
