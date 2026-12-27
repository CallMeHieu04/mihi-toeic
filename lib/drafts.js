const {exams} = require('./catalog');

// Keep an empty row after submission so a delayed autosave cannot bring the attempt back.
async function finish(tx,user,attempt) {
  if (!attempt) return;
  await tx.query(`INSERT INTO mihi_drafts(user_id,attempt,revision,state) VALUES($1,$2,0,NULL)
    ON CONFLICT(user_id,attempt) DO UPDATE SET state=NULL, updated=now()`,[user,attempt]);
}

function routes(app,database,sessionFor) {
  app.use('/api/drafts',async (req,res,next)=>{
    const session = await sessionFor(req);
    if (!session) return res.status(401).json({error:'Cần đăng nhập để lưu bài.'});
    req.learner = session.userId;
    res.set('Cache-Control','no-store');
    next();
  });
  app.get('/api/drafts',async (req,res)=>{
    const {rows} = await database().query(`SELECT state FROM mihi_drafts WHERE user_id=$1
      AND state IS NOT NULL ORDER BY updated DESC`,[req.learner]);
    res.json({items:rows.map(r=>r.state)});
  });
  app.post('/api/drafts',async (req,res)=>{
    const d = req.body || {};
    if (typeof d.attemptId !== 'string' || !/^[\w.-]{1,80}$/.test(d.attemptId)) return res.sendStatus(400);
    const db = database();
    if (d.discard === true) {
      await finish(db,req.learner,d.attemptId);
      return res.json({closed:true});
    }
    const exam = exams.get(d.testId) || (typeof d.testId==='string' && d.testId.startsWith('mix-') &&
      (await db.query('SELECT id FROM mihi_sets WHERE user_id=$1 AND id=$2',[req.learner,d.testId])).rows.length);
    if (!exam || !Number.isSafeInteger(d.revision) || d.revision < 1 ||
        !Number.isFinite(d.elapsed) || d.elapsed < 0 || !Number.isSafeInteger(d.savedAt) ||
        !Number.isInteger(d.index) || d.index<0 || d.index>=500 ||
        !Array.isArray(d.flags) || d.flags.length>500 || !d.flags.every(Number.isInteger) ||
        !d.answers || typeof d.answers!=='object' || Array.isArray(d.answers) ||
        !Object.entries(d.answers).every(([n,a])=>/^[1-9]\d{0,2}$/.test(n) && typeof a==='string' && a.length<=500) ||
        JSON.stringify(d).length>60000) return res.sendStatus(400);
    const {rows} = await db.query(`INSERT INTO mihi_drafts(user_id,attempt,revision,state) VALUES($1,$2,$3,$4)
      ON CONFLICT(user_id,attempt) DO UPDATE SET state=excluded.state,revision=excluded.revision,updated=now()
      WHERE mihi_drafts.state IS NOT NULL AND mihi_drafts.revision<excluded.revision RETURNING revision`,
      [req.learner,d.attemptId,d.revision,JSON.stringify(d)]);
    if (!rows.length) {
      const old = await db.query('SELECT state IS NULL AS closed FROM mihi_drafts WHERE user_id=$1 AND attempt=$2',
        [req.learner,d.attemptId]);
      return res.json({closed:old.rows[0].closed,stale:true});
    }
    res.json({saved:true});
  });
}

module.exports = {finish,routes};
