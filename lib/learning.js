const Study = require('../public/study');
const catalog = require('./catalog');
const { dueSchedule } = require('./notebook');
const day = (date, n) => new Date(Date.parse(date) + n*86400000).toISOString().slice(0,10);
const banks = catalog.summary.filter(p => p.partNumber);

function summarize(result, practice) {
  const breakdown = {};
  for (const q of result.detailedResults) {
    if (!q.part) continue;
    const row = breakdown[q.part] ||= { correct:0, wrong:0, skipped:0 };
    if (q.isCorrect) row.correct++;
    else if (q.userAnswer) row.wrong++;
    else row.skipped++;
  }
  return { breakdown, practice:practice === true, kind:result.kind };
}

function build(progress, today, schedule={}) {
  const goal = progress.learningGoal || { target:650, minutes:30 };
  const history = (progress.history || []).filter(h => h.type==='test' && h.breakdown && Number.isFinite(Date.parse(h.date)))
    .map(h=>({...h,day:Study.vnDate(Date.parse(h.date))}))
    .filter(h=>h.day>=day(today,-29) && h.day<=today);
  const parts = Array.from({length:7},(_,i)=>{
    const part=i+1;
    let correct=0, wrong=0, skipped=0, todayCount=0;
    for (const h of history) {
      const counts=h.breakdown[part];
      if (!counts) continue;
      correct+=counts.correct;
      wrong+=counts.wrong;
      skipped+=counts.skipped;
      if(h.day===today) todayCount+=counts.correct+counts.wrong;
    }
    const answered=correct+wrong;
    return {part,correct,wrong,skipped,answered,todayCount,
      accuracy:answered?Math.round(correct*100/answered):null};
  });
  const minAccuracy = goal.target>=850 ? 90 : goal.target>=700 ? 80 : goal.target>=550 ? 70 : 60;
  const weak = parts.filter(p=>p.answered>=5 && p.accuracy<minAccuracy)
    .sort((a,b)=>a.accuracy-b.accuracy || b.wrong-a.wrong).map(p=>p.part);
  const order = goal.target>=800 ? [7,3,4,6,2,5,1] : goal.target>=600 ? [5,2,3,7,4,6,1] : [1,5,2,6,3,4,7];
  const unknown = order.filter(n=>parts[n-1].answered<5);
  const focus = [...new Set([...weak,...unknown,...order])];
  const latest = history.find(h=>['mini','full'].includes(h.kind) && h.practice===false &&
    typeof h.score==='number' && Object.values(h.breakdown).every(p=>p.skipped===0));
  // Keep today's assignments stable as new tests come in. Re-rank tomorrow's work immediately.
  const previous = parts.map(p => {
    const answered = p.answered-p.todayCount;
    const correct = p.correct-history.filter(h=>h.day===today).reduce((sum,h)=>sum+(h.breakdown[p.part]?.correct||0),0);
    return {part:p.part,answered,accuracy:answered?correct*100/answered:null};
  });
  const before = previous.filter(p=>p.answered>=5 && p.accuracy<minAccuracy).sort((a,b)=>a.accuracy-b.accuracy).map(p=>p.part);
  const rotation = Math.floor(Date.parse(today)/86400000)%7;
  const base = [...order.slice(rotation),...order.slice(0,rotation)];
  const todayOrder = [...new Set([...before,...base.filter(n=>previous[n-1].answered<5),...base])];
  const used = new Set(history.filter(h=>h.day!==today).map(h=>h.testId));
  const words = {};
  for (const w of progress.wrongVocab || []) {
    if (!w.reviewDueDate) continue;
    const date = w.reviewDueDate < today ? today : w.reviewDueDate;
    words[date] = (words[date]||0)+1;
  }
  const sessions = goal.minutes/15;
  const plan = Array.from({length:7},(_,i)=>{
    const date = day(today,i);
    const tasks = [];
    if(i===1) for(const h of history) used.add(h.testId);
    for (let j=0;j<sessions;j++) {
      const pos = (i-1)*sessions+j;
      const part = i===0 ? todayOrder[j] : weak.length && j===0 && i%2===1 ?
        weak[((i-1)/2)%weak.length] : focus[pos%focus.length];
      const choice = [part,...focus].find(n=>!tasks.some(t=>t.part===n));
      const groups = banks.filter(p=>p.partNumber===choice);
      const available = groups.flatMap(p=>p.tests.map(test=>({...test,group:p.name})))
        .sort((a,b)=>a.orderIndex-b.orderIndex);
      const test = available.find(t=>!used.has(t.id)) || available[(pos+available.length)%available.length];
      used.add(test.id);
      const count = Math.min(test.questionsNum,10);
      tasks.push({part:choice,id:test.id,name:test.group+' · '+test.name,count,
        completed:i===0?Math.min(count,parts[choice-1].todayCount):0});
    }
    return {date,tasks,due:schedule[date]||0,reviewWords:words[date]||0};
  });
  return {goal,configured:!!progress.learningGoal,today, minAccuracy, weak, parts, due:plan[0].due,reviewWords:plan[0].reviewWords,plan,
    minutes:Math.floor((progress.studyTime?.daily?.[today]?.total||0)/60),
    latest:latest?{score:latest.score,day:latest.day,kind:latest.kind}:null};
}

function advanceWord(items,id,today) {
  const i = items.findIndex(w => w.id && w.id === id);
  if (i<0) return;
  const word = items[i];
  if (word.reviewDueDate > today) return;
  const stage = (word.stage || 0)+1;
  if (stage >= Study.intervals.length) items.splice(i,1);
  else Object.assign(word,{stage, reviewDueDate:day(today,Study.intervals[stage]),notified:false});
}

function routes(app,getDb,sessionFor) {
  async function respond(req,res) {
    res.set('Cache-Control','no-store');
    const session = await sessionFor(req);
    if (!session) return res.status(401).json({error:'Vui lòng đăng nhập.'});
    const db=getDb(), today=Study.vnDate();
    if (req.method==='POST') {
      const {target,minutes,examDate}=req.body || {};
      if(examDate && (typeof examDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(examDate)||
        !Number.isFinite(Date.parse(examDate)) || day(examDate,0)!==examDate || examDate<=today))
        return res.status(400).json({error:'Ngày thi phải sau hôm nay.'});
      if (!Number.isInteger(target) || target<10 || target>990 || target%5 || ![15,30,45,60].includes(minutes))
        return res.status(400).json({error:'Chọn điểm từ 10 đến 990 theo bước 5 và thời lượng phù hợp.'});
      await db.change(session.userId,p=>{p.learningGoal={target,minutes,...(examDate?{examDate}:{})};});
    }
    const progress=await db.progress(session.userId);
    const result = build(progress,today,await dueSchedule(db,session.userId,today,day(today,6)));
    const saved=progress.coachPlan;
    if(saved && saved.goal.examDate===result.goal.examDate && saved.goal.target===result.goal.target &&
      saved.goal.minutes===result.goal.minutes && saved.days.some(d=>d.date>=today)) result.coachPlan=saved;
    if (req.query.dashboard==='1') {
      const achievements = require('./achievements');
      result.achievements = achievements.report(progress,today);
      const actions=await db.query(`SELECT kind,count(*)::int AS total,
        count(*) FILTER (WHERE day=$2)::int AS today FROM mihi_daily_actions
        WHERE user_id=$1 GROUP BY kind`,[session.userId,today]);
      result.achievements.actions=Object.fromEntries(actions.rows.map(r=>[r.kind,r]));
      result.ranking = await achievements.ranking(db,session.userId,today);
    }
    res.json(result);
  }
  app.get('/api/learning',respond);
  app.post('/api/learning',respond);
}

module.exports = { routes,build,summarize,advanceWord };
