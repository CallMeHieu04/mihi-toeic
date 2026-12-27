const {randomUUID} = require('node:crypto');
const {exams,summary} = require('./catalog');
const {lookupWord} = require('../dictionary');
const {entries} = require('./notebook');
const full = [...exams].filter(([,e])=>e.kind==='full').map(([id])=>id);
const questions = group => group.questions || [group.question];

function shuffle(items) {
  for(let i=items.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

async function build(db,user,input,load) {
  const {mode,count,minutes,parts,scope}=input;
  if (mode==='errors') {
    const mistakes=(await entries(db,user)).filter(e=>!e.mastered && exams.has(e.testId))
      .sort((a,b)=>b.mistakes-a.mistakes || a.due.localeCompare(b.due)).slice(0,20);
    if (!mistakes.length) return {error:'Chưa có câu sai cần ôn. Hãy làm một bài trước nhé.'};
    return {title:'Ôn câu hay sai',kind:'errors',duration:Math.max(5,mistakes.length),
      refs:mistakes.map(e=>[e.testId,e.num])};
  }
  if (mode==='custom' && scope==='grammar') {
    const topic=summary.find(p=>p.slug==='grammar').topics.find(t=>t.id===input.topic);
    if(!topic || !Number.isInteger(count) || count<1 || count>60 || !Number.isInteger(minutes) || minutes<1 || minutes>120)
      return {error:'Chọn chuyên đề, số câu từ 1–60 và thời gian từ 1–120 phút.'};
    const refs=[];
    for(const {id} of shuffle([...topic.tests])) {
      const qs=shuffle((await load(id)).data.flatMap(questions));
      for(const q of qs.slice(0,count-refs.length)) refs.push([id,q.questionNumber]);
      if(refs.length===count) break;
    }
    if(refs.length<count) return {error:'Chuyên đề này chỉ có '+refs.length+' câu. Hãy giảm số câu.'};
    return {title:'Ngữ pháp · '+topic.name,kind:mode,duration:minutes,refs};
  }
  const placement=mode==='placement';
  if (!placement && (mode!=='custom' || !Number.isInteger(count) || count<1 || count>60 ||
    !Number.isInteger(minutes) || minutes<1 || minutes>120 || !Array.isArray(parts) ||
    !parts.length || new Set(parts).size!==parts.length || parts.length>count ||
    !parts.every(n=>Number.isInteger(n)&&n>=1&&n<=7) || !['full','part'].includes(scope)))
    return {error:'Kiểm tra các Part, số câu và thời gian làm bài.'};
  const selected=placement?[1,2,3,4,5,6,7]:parts.sort((a,b)=>a-b);
  const quotas=placement?[2,6,6,6,6,4,10]:selected.map((_,i)=>Math.floor(count/selected.length)+(i<count%selected.length?1:0));
  const refs=[], cache=new Map(), sources=shuffle([...full]);
  for (const [i,part] of selected.entries()) {
    let left=quotas[i];
    const ids=placement || scope==='full' ? sources :
      shuffle([...exams].filter(([,e])=>e.part===part && !e.custom).map(([id])=>id));
    for (const id of ids) {
      if (!cache.has(id)) cache.set(id,await load(id));
      const groups=shuffle(cache.get(id).data.filter(g=>questions(g)[0]?.part===part));
      for (const group of groups) {
        for(const q of questions(group).slice(0,left)) {
          refs.push([id,q.questionNumber]);
          left--;
        }
        if (!left) break;
      }
      if (!left) break;
    }
    if (left) return {error:'Kho câu hỏi không đủ cho Part '+part+'. Hãy giảm số câu hoặc đổi nguồn.'};
  }
  return {title:placement?'Đánh giá đầu vào':'Đề tự chọn · Part '+selected.join(', '),
    kind:mode,duration:placement?30:minutes,refs};
}

async function resolve(db,user,id,load) {
  const {rows}=await db.query('SELECT recipe FROM mihi_sets WHERE user_id=$1 AND id=$2',[user,id]);
  if (!rows.length) return null;
  const {title,kind,duration,refs}=rows[0].recipe;
  const sources=new Map(), groups=new Map();
  for(const [source,num] of refs) {
    if (!sources.has(source)) sources.set(source,await load(source));
    const group=sources.get(source).data.find(g=>questions(g).some(q=>q.questionNumber===num));
    if (!group) return null;
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push({...questions(group).find(q=>q.questionNumber===num),source,sourceNum:num});
  }
  let number=0;
  const data=Array.from(groups,([group,items])=>{
    for(const q of items) q.questionNumber=++number;
    return group.questions?{...group,questions:items}:{...group,question:items[0]};
  });
  return {topicId:id,title,kind,duration,totalQuestions:number,data};
}

function routes(app,getDb,sessionFor,load) {
  app.use('/api/studio',async(req,res,next)=>{
    const session=await sessionFor(req);
    if (!session) return res.sendStatus(401);
    res.set('Cache-Control','no-store');
    req.learner=session.userId;
    next();
  });
  app.post('/api/studio/sets',async(req,res)=>{
    const recipe=await build(getDb(),req.learner,req.body||{},load);
    if (recipe.error) return res.status(400).json(recipe);
    const id='mix-'+randomUUID();
    await getDb().query('INSERT INTO mihi_sets(user_id,id,recipe) VALUES($1,$2,$3)',[req.learner,id,JSON.stringify(recipe)]);
    res.json({id,title:recipe.title});
  });
  app.get('/api/studio/sets/:id',async(req,res)=>{
    const set=await resolve(getDb(),req.learner,req.params.id,load);
    if (!set) return res.sendStatus(404);
    res.json(set);
  });
  const validWord=w=>typeof w==='string' && /^[a-z][a-z' -]{0,59}$/i.test(w);
  app.get('/api/studio/lookup',async(req,res)=>{
    if (!validWord(req.query.word)) return res.sendStatus(400);
    const item=await lookupWord(req.query.word);
    res.json({meaning:item?.meaningVi||'',ipa:item?.phonetic||''});
  });
  app.get('/api/studio/book',async(req,res)=>{
    const {kind,label}=req.query;
    const {rows}=await getDb().query(
      'SELECT kind,label,content FROM mihi_book WHERE user_id=$1 AND ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR label=$3) ORDER BY updated DESC',
      [req.learner,kind||null,label||null]);
    res.json(rows);
  });
  app.post('/api/studio/book',async(req,res)=>{
    const {kind,label,content}=req.body;
    if (typeof label!=='string' || typeof content!=='string' || content.length>2000 ||
      !(kind==='word' ? validWord(label) : kind==='note' && /^[a-f0-9]{24}:[1-9]\d{0,2}$/i.test(label))) return res.sendStatus(400);
    const params=[req.learner,kind,label.toLowerCase()];
    if (!content.trim()) await getDb().query('DELETE FROM mihi_book WHERE user_id=$1 AND kind=$2 AND label=$3',params);
    else await getDb().query(`INSERT INTO mihi_book(user_id,kind,label,content) VALUES($1,$2,$3,$4)
      ON CONFLICT(user_id,kind,label) DO UPDATE SET content=excluded.content,updated=now()`,[...params,content.trim()]);
    res.json({saved:true});
  });
}
module.exports={resolve,routes};
