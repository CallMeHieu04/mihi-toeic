const {randomBytes}=require('node:crypto');
const Study=require('../public/study');
const {fromHistory}=require('./achievements');
const shift=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const monday=day=>shift(day,-((new Date(day).getUTCDay()+6)%7));

async function rankings(db,user,today,period,friends) {
  const start=period==='month'?today.slice(0,8)+'01':monday(today);
  const {rows}=await db.query(`WITH participants AS (
    SELECT u.id,coalesce(s.alias,'') AS alias,
      sum((d.value->>'total')::numeric) AS seconds
    FROM mihi_users u LEFT JOIN mihi_social s ON s.user_id=u.id
    CROSS JOIN LATERAL jsonb_each(coalesce(u.progress->'studyTime'->'daily','{}'::jsonb)) d
    WHERE (u.profile->>'suspended') IS DISTINCT FROM 'true' AND d.key BETWEEN $2 AND $3 AND jsonb_typeof(d.value->'total')='number'
      AND (NOT $4::boolean OR u.id=$1 OR EXISTS (
        SELECT 1 FROM mihi_friends f WHERE f.accepted AND
        ((f.sender=$1 AND f.recipient=u.id) OR (f.recipient=$1 AND f.sender=u.id))))
    GROUP BY u.id,s.alias HAVING sum((d.value->>'total')::numeric)>0
  ), ranked AS (
    SELECT id,alias,seconds,rank() OVER(ORDER BY seconds DESC)::int AS position,
      row_number() OVER(ORDER BY seconds DESC,id) AS seq,count(*) OVER()::int AS participants FROM participants
  ) SELECT id=$1 AS me,alias,seconds,position,participants FROM ranked
    WHERE seq<=10 OR id=$1 ORDER BY seq`,[user,start,today,friends]);
  return rows.map(r=>({...r,seconds:Number(r.seconds)}));
}

async function summary(db,user,progress,start,end) {
  const days=progress.achievementDays || fromHistory(progress.history);
  const totals={start,end,seconds:0,answered:0,correct:0,active:0,words:0,reviews:0};
  for(let date=start;date<=end;date=shift(date,1)){
    const seconds=progress.studyTime?.daily?.[date]?.total||0;
    totals.seconds+=seconds;
    if(seconds>0) totals.active++;
    totals.answered+=days[date]?.answered||0;
    totals.correct+=days[date]?.correct||0;
  }
  const {rows}=await db.query(`SELECT count(*) FILTER(WHERE kind='word')::int AS words,
    count(*) FILTER(WHERE kind='review')::int AS reviews FROM mihi_daily_actions
    WHERE user_id=$1 AND day BETWEEN $2 AND $3`,[user,start,end]);
  return {...totals,...rows[0]};
}

function channels(profile,telegram,env=process.env,linked=false) {
  const config=telegram.getTelegramConfig();
  const email=profile.email?.trim().toLowerCase();
  const sandbox=/@resend\.dev>?$/i.test(env.MIHI_MAIL_FROM?.trim()||'');
  return {
    email:!!(email && env.RESEND_API_KEY && env.MIHI_MAIL_FROM &&
      (!sandbox || email===env.MIHI_RESEND_TEST_EMAIL?.trim().toLowerCase())),
    telegram:!!(linked && config.botToken)
  };
}

async function available(db,profile,telegram) {
  const {rows:[link]}=await db.query('SELECT chat_id FROM mihi_telegram WHERE user_id=$1',[profile.id]);
  return channels(profile,telegram,process.env,!!link?.chat_id);
}

async function deliver(profile,channel,stats,telegram,chatId) {
  const name=Study.learnerName(profile);
  const text=`Chào ${name}!\nMiHi TOEIC · Tổng kết ${stats.start} – ${stats.end}\n${stats.active}/7 ngày học · ${Math.floor(stats.seconds/60)} phút\n${stats.correct}/${stats.answered} câu trả lời đúng · ${stats.words} lượt học từ · ${stats.reviews} lượt ôn câu sai.\nMở Dashboard để theo dõi tuần mới hoặc thay đổi đăng ký.`;
  if(channel==='telegram') {
    if(!chatId) throw Error('Telegram disconnected');
    return telegram.sendTelegramMessage(text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),null,chatId);
  }
  const response=await fetch('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.RESEND_API_KEY,
      'Idempotency-Key':'weekly-'+profile.id+'-'+stats.start},
    body:JSON.stringify({from:process.env.MIHI_MAIL_FROM,to:[profile.email],subject:'MiHi TOEIC · Tổng kết tuần học',text})
  });
  if(!response.ok) throw Error('Delivery failed');
}

// Avoid waking an idle database every minute just to check weekly deliveries.
function weeklyScheduler(run,telegram,env=process.env) {
  let next=0,busy=false;
  return async (now=Date.now())=>{
    if(busy || now<next) return;
    const bot=telegram.getTelegramConfig();
    if(!bot.botToken && !(env.RESEND_API_KEY && env.MIHI_MAIL_FROM)) return;
    busy=true;
    next=now+30*60000;
    try {
      const claimed=await run(now);
      if(claimed===20) next=now+60000;
      // Do not miss Monday 08:00 local time when polling less frequently.
      const mondayMorning=Date.parse(monday(Study.vnDate(now))+'T08:00:00+07:00');
      if(now<mondayMorning) next=Math.min(next,mondayMorning);
    } finally { busy=false; }
  };
}

// Claim a batch before network calls. Failed deliveries are eligible again after 30 minutes.
async function dispatch(db,telegram,now=Date.now(),send=deliver) {
  const today=Study.vnDate(now),week=monday(today);
  if(today===week && new Date(now+7*3600000).getUTCHours()<8) return;
  const start=shift(week,-7),end=shift(week,-1);
  const {rows}=await db.query(`UPDATE mihi_social SET retry_at=now()+interval '30 minutes'
    WHERE user_id IN (SELECT user_id FROM mihi_social WHERE channel<>'off' AND subscribed<=$1
      AND (last_sent IS NULL OR last_sent<$1) AND (retry_at IS NULL OR retry_at<=now())
      LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING user_id,channel`,[end]);
  for(const {user_id:id,channel} of rows) {
    try {
      const profile=await db.user(id);
      if(!profile || profile.suspended || !(await available(db,profile,telegram))[channel]) continue;
      const stats=await summary(db,id,await db.progress(id),start,end);
      const check=await db.query('SELECT channel,chat_id FROM mihi_social LEFT JOIN mihi_telegram USING(user_id) WHERE user_id=$1',[id]);
      if(check.rows[0]?.channel!==channel) continue;
      if(channel==='telegram' && !check.rows[0].chat_id) continue;
      await send(profile,channel,stats,telegram,check.rows[0].chat_id);
      await db.query('UPDATE mihi_social SET last_sent=$2,retry_at=NULL WHERE user_id=$1',[id,end]);
    } catch { console.warn('Báo cáo tuần chưa gửi được, sẽ thử lại.'); }
  }
  return rows.length;
}

function routes(app,getDb,sessionFor,telegram) {
  app.use('/api/community',async(req,res,next)=>{
    const session=await sessionFor(req);
    if(!session) return res.sendStatus(401);
    req.learner=session.userId;
    if(req.path==='/') {
      await getDb().query('INSERT INTO mihi_social(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING',
        [req.learner,randomBytes(6).toString('hex').toUpperCase()]);
    }
    res.set('Cache-Control','no-store');
    next();
  });
  app.post('/api/community/word',async(req,res)=>{
    const word=req.body?.word;
    if(typeof word!=='string'||!word.trim()||word.length>150) return res.sendStatus(400);
    await getDb().query("INSERT INTO mihi_daily_actions VALUES($1,$2,'word',$3) ON CONFLICT DO NOTHING",
      [req.learner,Study.vnDate(),word.trim().toLowerCase().replace(/\s+/g,' ')]);
    res.json({ok:true});
  });
  app.get('/api/community',async(req,res)=>{
    const id=req.learner,db=getDb(),today=Study.vnDate();
    const {rows:[me]}=await db.query('SELECT alias,code,channel,last_sent FROM mihi_social WHERE user_id=$1',[id]);
    const {rows:friends}=await db.query(`SELECT s.alias,s.code,f.accepted,f.sender=$1 AS outgoing FROM mihi_friends f
      JOIN mihi_social s ON s.user_id=CASE WHEN f.sender=$1 THEN f.recipient ELSE f.sender END
      WHERE f.sender=$1 OR f.recipient=$1 ORDER BY f.accepted,s.code`,[id]);
    const board=await rankings(db,id,today,req.query.period,req.query.scope==='friends');
    const stats=await summary(db,id,await db.progress(id),monday(today),today);
    res.json({me,friends,board,stats,channels:await available(db,await db.user(id),telegram)});
  });
  app.post('/api/community',async(req,res)=>{
    const id=req.learner,db=getDb(),{action,code,channel,alias}=req.body||{};
    const invalid=error=>res.status(400).json({error});
    if(action==='alias'){
      if(typeof alias!=='string'||alias.length>30||/[\r\n]/.test(alias)) return invalid('Biệt danh dài tối đa 30 ký tự.');
      await db.query('UPDATE mihi_social SET alias=$2 WHERE user_id=$1',[id,alias.trim()]);
    } else if(action==='channel'){
      if(channel!=='off' && (!['email','telegram'].includes(channel)||!(await available(db,await db.user(id),telegram))[channel]))
        return invalid('Kênh này chưa khả dụng cho tài khoản của bạn.');
      await db.query(`UPDATE mihi_social SET channel=$2,subscribed=$3,retry_at=NULL WHERE user_id=$1 AND channel IS DISTINCT FROM $2`,[id,channel,Study.vnDate()]);
    } else {
      if(typeof code!=='string'||!/^[A-F0-9]{12}$/i.test(code)) return invalid('Nhập mã bạn học gồm 12 ký tự.');
      const {rows:[peer]}=await db.query('SELECT user_id FROM mihi_social WHERE code=$1',[code.toUpperCase()]);
      if(!peer||peer.user_id===id) return invalid('Mã bạn học không hợp lệ.');
      const pair=[id,peer.user_id];
      if(action==='invite') await db.query('INSERT INTO mihi_friends(sender,recipient) VALUES($1,$2) ON CONFLICT DO NOTHING',pair);
      else if(action==='accept') await db.query('UPDATE mihi_friends SET accepted=true WHERE recipient=$1 AND sender=$2',pair);
      else if(action==='remove') await db.query('DELETE FROM mihi_friends WHERE (sender=$1 AND recipient=$2) OR (recipient=$1 AND sender=$2)',pair);
      else return invalid('Thao tác không hợp lệ.');
    }
    res.json({ok:true});
  });
}
module.exports={routes,dispatch,channels,summary,weeklyScheduler};
