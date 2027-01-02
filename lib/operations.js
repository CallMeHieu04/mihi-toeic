const {randomBytes,randomUUID}=require('node:crypto');
const catalog=require('./catalog');
const {vnDate}=require('../public/study');
const backups=require('./backups').manager(require('./storage').stateDir);
const limit=100;
let owner;
function ownerId(){return process.env.MIHI_ADMIN_ID?.trim() || owner || null;}
function isAdmin(id){const admin=ownerId();return Boolean(admin && admin===id);}
function register(row){
  catalog.exams.set(row.id,{kind:'part',part:row.part,name:row.title,duration:row.duration,custom:true});
}
async function init(db){
  // Bind the pre-existing site owner once. Never grant access to a later signup by name.
  await db.transaction(async tx=>{
    const mark=await tx.query("INSERT INTO mihi_imports(source) VALUES('admin-v1') ON CONFLICT DO NOTHING RETURNING source");
    if(mark.rows.length) await tx.query(`UPDATE mihi_users SET profile=profile || '{"siteOwner":true}'::jsonb
      WHERE profile->>'username'='hieumihi04'`);
  });
  owner=process.env.MIHI_ADMIN_ID?.trim() ||
    (await db.query("SELECT id FROM mihi_users WHERE profile->>'siteOwner'='true' LIMIT 1")).rows[0]?.id;
  if(!owner) console.warn('Admin chưa được gán. Cấu hình MIHI_ADMIN_ID trên máy chủ.');
  const {rows}=await db.query('SELECT id,title,part,duration FROM mihi_content');
  rows.forEach(register);
}
const flat=exam=>exam.data.flatMap(g=>g.questions||[g.question]);
async function content(db,id,includeUnpublished=false){
  const {rows:[item]}=await db.query(includeUnpublished
    ? 'SELECT * FROM mihi_content WHERE id=$1'
    : 'SELECT * FROM mihi_content WHERE id=$1 AND published',[id]);
  if(!item) return null;
  return {topicId:id,title:item.title,kind:'part',duration:item.duration,totalQuestions:item.questions.length,
    data:item.questions.map((q,i)=>({type:'single',question:{...q,questionNumber:i+1,part:item.part,section:'reading'}}))};
}
async function apply(db,id,exam){
  if(!catalog.exams.has(id)) return exam;
  const {rows}=await db.query('SELECT num,changes FROM mihi_question_edits WHERE exam=$1',[id]);
  if(rows.length){
    const qs=flat(exam);
    for(const row of rows) if(qs[row.num-1]) Object.assign(qs[row.num-1],row.changes);
    for(const group of exam.data) {
      if(!group.questions) continue;
      const audio=group.questions.find(q=>q.groupAudio!==undefined)?.groupAudio;
      if(audio!==undefined){
        group.audioUrl=audio;
        for(const q of group.questions) q.audioUrl=audio;
      }
    }
  }
  return exam;
}
function clean(value,max){
  if(typeof value!=='string'||value.length>max||/[<>]/.test(value)) throw Error('Chỉ nhập văn bản thường, tối đa '+max+' ký tự.');
  return value.trim();
}
function question(input,original){
  const changes={};
  for(const key of ['questionText','explanationViHtml','audioUrl','imageUrl']){
    if(input[key]===undefined || input[key]===(original?.[key]||'')) continue;
    const value=clean(input[key],5000);
    if(key.endsWith('Url') && value && !/^https:\/\/[^\s"'<>]+$/i.test(value)) throw Error('Tệp nghe và ảnh cần đường dẫn HTTPS.');
    changes[key]=value;
  }
  if(!original && !changes.questionText) throw Error('Cần nhập nội dung câu hỏi.');
  const options=input.options;
  if(!Array.isArray(options)||options.length!==(original?.choices.length||4)||
    !Number.isInteger(input.answer)||input.answer<0||input.answer>=options.length)
    throw Error('Hãy chọn một đáp án đúng.');
  const choices=options.map((s,i)=>{
    const old=original?.choices[i];
    const text=old && s===old.text?old.text:clean(s,1000);
    if(!text && (!old||old.text)) throw Error('Không được để trống lựa chọn.');
    const letter=old?.letter||'ABCDE'[i];
    return {letter,text,raw:'('+letter+') '+text,isCorrect:i===input.answer};
  });
  const texts=choices.map(c=>c.text.toLowerCase()).filter(Boolean);
  if(new Set(texts).size!==texts.length) throw Error('Có lựa chọn trùng nhau.');
  changes.choices=choices;
  changes.correctAnswer=choices[input.answer].letter;
  return changes;
}
async function charge(db,id){
  const day=vnDate();
  const result=await db.query(`INSERT INTO mihi_ai_usage(user_id,day,requests)
    SELECT id,$2,1 FROM mihi_users WHERE id=$1 AND coalesce((profile->>'aiLimit')::int,$3::int)>0
    ON CONFLICT(user_id,day) DO UPDATE SET requests=mihi_ai_usage.requests+1
    WHERE mihi_ai_usage.requests<(SELECT coalesce((profile->>'aiLimit')::int,$3::int) FROM mihi_users WHERE id=$1)
    RETURNING requests`,[id,day,limit]);
  return !!result.rows.length;
}
function routes(app,getDb,sessionFor,load){
  app.get('/api/published',async(req,res)=>{
    res.set('Cache-Control','no-store');
    res.json((await getDb().query('SELECT id,title,duration,jsonb_array_length(questions) AS count FROM mihi_content WHERE published ORDER BY title')).rows);
  });
  app.post('/api/reports',async(req,res)=>{
    const session=await sessionFor(req);
    if(!session) return res.sendStatus(401);
    const {exam,num,category,message}=req.body||{};
    if(!catalog.exams.has(exam)||!Number.isInteger(num)||num<1||!['answer','audio','translation','other'].includes(category)||
      typeof message!=='string'||!message.trim()||message.length>800||!flat(await load(exam))[num-1]) return res.sendStatus(400);
    const result=await getDb().query(`INSERT INTO mihi_reports(id,user_id,exam,num,category,message)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,[randomUUID(),session.userId,exam,num,category,message.trim()]);
    res.json({duplicate:!result.rows.length});
  });
  app.use('/api/admin',async(req,res,next)=>{
    const session=await sessionFor(req);
    if(!session||!isAdmin(session.userId)) return res.status(403).json({error:'Chỉ quản trị viên có quyền truy cập.'});
    res.set('Cache-Control','no-store');
    next();
  });
  app.get('/api/admin/summary',async(req,res)=>{
    const {rows:[stats]}=await getDb().query(`SELECT (SELECT count(*) FROM mihi_users)::int AS users,
      (SELECT count(*) FROM mihi_reports WHERE status='open')::int AS reports,
      (SELECT coalesce(sum(requests),0) FROM mihi_ai_usage WHERE day=$1)::int AS usage,
      (SELECT count(*) FROM mihi_content WHERE published)::int AS published`,[vnDate()]);
    res.json({...stats,exams:catalog.exams.size,backup:await backups.status()});
  });
  app.post('/api/admin/backup',async(req,res)=>{
    try{await backups.run(getDb(),true);res.json(await backups.status());}
    catch{res.status(500).json({error:'Không thể xác minh bản sao. Bản trước vẫn được giữ.'});}
  });
  app.get('/api/admin/backup/download',async(req,res)=>{
    const file=await backups.latest();
    if(!file) return res.status(404).json({error:'Hãy tạo một bản sao trước.'});
    res.attachment(file.name).type('application/gzip').send(file.bytes);
  });
  app.get('/api/admin/users',async(req,res)=>{
    const offset=Math.max(0,parseInt(req.query.offset,10)||0);
    const {rows}=await getDb().query(`SELECT u.id,profile->>'username' AS username,profile->>'fullName' AS name,
      coalesce((profile->>'suspended')::boolean,false) AS suspended,
      coalesce((profile->>'aiLimit')::int,$3::int) AS quota,coalesce(a.requests,0) AS used,
      count(*) OVER()::int AS total FROM mihi_users u LEFT JOIN mihi_ai_usage a ON a.user_id=u.id AND a.day=$1
      WHERE (profile->>'fullName' ILIKE $2 OR profile->>'username' ILIKE $2)
      ORDER BY u.id LIMIT 15 OFFSET $4`,[vnDate(),'%'+String(req.query.q||'').slice(0,80)+'%',limit,offset]);
    res.json(rows.map(r=>({...r,admin:isAdmin(r.id)})));
  });
  app.post('/api/admin/users',async(req,res)=>{
    const {id,suspended,quota}=req.body;
    if(typeof id!=='string'||typeof suspended!=='boolean'||(isAdmin(id)&&suspended)||!Number.isInteger(quota)||quota<0||quota>1000)
      return res.status(400).json({error:'Kiểm tra trạng thái và hạn mức 0–1000 lượt/ngày.'});
    const updated=await getDb().transaction(async tx=>{
      const result=await tx.query('UPDATE mihi_users SET profile=profile || $2::jsonb WHERE id=$1 RETURNING id',
        [id,JSON.stringify({suspended,aiLimit:quota})]);
      if(suspended) await tx.query('DELETE FROM mihi_sessions WHERE user_id=$1',[id]);
      return !!result.rows.length;
    });
    res.status(updated?200:404).json({updated});
  });
  app.get('/api/admin/reports',async(req,res)=>{
    const {rows}=await getDb().query(`SELECT id,exam,num,category,message,status,created,count(*) OVER()::int AS total FROM mihi_reports
      WHERE status=$1 ORDER BY created DESC,id LIMIT 20 OFFSET $2`,[req.query.status==='done'?'done':'open',/^\d{1,8}$/.test(req.query.offset)?Number(req.query.offset):0]);
    res.json(rows.map(r=>({...r,title:catalog.exams.get(r.exam)?.name||r.exam})));
  });
  app.post('/api/admin/reports',async(req,res)=>{
    const {id}=req.body;
    await getDb().query("UPDATE mihi_reports SET status='done' WHERE id=$1",[id]);
    res.json({ok:true});
  });
  app.get('/api/admin/exams',async(req,res)=>{
    const {rows}=await getDb().query('SELECT id,published FROM mihi_content');
    const flags=new Map(rows.map(r=>[r.id,r.published]));
    res.json([...catalog.exams].map(([id,m])=>({id,title:m.name,group:m.topic||(m.part?'Part '+m.part:m.kind),
      custom:!!m.custom,duration:m.duration,published:flags.get(id)??true})).reverse());
  });
  app.post('/api/admin/exams',async(req,res)=>{
    const {id,title,duration,published,items}=req.body;
    const db=getDb();
    if(id){
      if(typeof published!=='boolean'||!catalog.exams.get(id)?.custom) return res.sendStatus(400);
      if(title!==undefined){
        if(typeof title!=='string'||!title.trim()||title.length>120||/[<>]/.test(title)||
          !Number.isInteger(duration)||duration<1||duration>120) return res.status(400).json({error:'Tên đề hoặc thời lượng không hợp lệ.'});
        await db.query('UPDATE mihi_content SET title=$2,duration=$3 WHERE id=$1',[id,title.trim(),duration]);
        register({id,title:title.trim(),duration,part:5});
      }else await db.query('UPDATE mihi_content SET published=$2 WHERE id=$1',[id,published]);
      return res.json({id});
    }
    let name,questions;
    try{
      name=clean(title,120);
      if(!name||!Number.isInteger(duration)||duration<1||duration>120||!Array.isArray(items)||!items.length||items.length>60)
        throw Error('Nhập tên đề, 1–120 phút và 1–60 câu.');
      questions=items.map(item=>question(item));
    } catch(err){return res.status(400).json({error:err.message});}
    const key=randomBytes(12).toString('hex');
    await db.query('INSERT INTO mihi_content(id,title,duration,part,questions) VALUES($1,$2,$3,5,$4)',[key,name,duration,JSON.stringify(questions)]);
    register({id:key,title:name,part:5,duration});
    res.json({id:key});
  });
  app.get('/api/admin/question/:id/:num',async(req,res)=>{
    const {id}=req.params,num=Number(req.params.num);
    if(!catalog.exams.has(id)||!Number.isInteger(num)||num<1) return res.sendStatus(400);
    const exam=await load(id,false,true),q=flat(exam)[num-1];
    if(!q) return res.status(404).json({error:'Đề không có câu số này.'});
    const {rows:[row]}=await getDb().query('SELECT version FROM mihi_question_edits WHERE exam=$1 AND num=$2',[id,num]);
    const group=exam.data.find(g=>g.questions?.includes(q));
    res.json({q,title:catalog.exams.get(id).name,count:exam.totalQuestions,version:row?.version||0,
      passage:group?.passageHtml||'',audio:group?.audioUrl||'',first:group?.questions[0].questionNumber});
  });
  app.post('/api/admin/question',async(req,res)=>{
    const {id,num,version,reset}=req.body;
    if(!catalog.exams.has(id)||!Number.isInteger(num)||num<1||!Number.isInteger(version)) return res.sendStatus(400);
    const source=await load(id,true,true);
    const original=flat(source)[num-1];
    if(!original) return res.sendStatus(404);
    let changes;
    try{
      changes=reset?{}:question(req.body,original);
      const group=source.data.find(g=>g.questions?.includes(original));
      if(!reset && group && req.body.groupAudio!==undefined && req.body.groupAudio!==(group.audioUrl||'')){
        if(original!==group.questions[0]) throw Error('Chỉnh audio chung ở câu đầu nhóm.');
        const link=clean(req.body.groupAudio,2000);
        if(link&&!/^https:\/\/[^\s"'<>]+$/i.test(link)) throw Error('Audio chung cần đường dẫn HTTPS.');
        changes.groupAudio=link;
      }
    }
    catch(err){return res.status(400).json({error:err.message});}
    const result=await getDb().query(`INSERT INTO mihi_question_edits(exam,num,changes)
      VALUES($1,$2,$3) ON CONFLICT(exam,num) DO UPDATE SET changes=excluded.changes,version=mihi_question_edits.version+1
      WHERE mihi_question_edits.version=$4 RETURNING version`,[id,num,JSON.stringify(changes),version]);
    if(!result.rows.length) return res.status(409).json({error:'Câu hỏi đã thay đổi. Hãy mở lại để xem bản mới.'});
    res.json(result.rows[0]);
  });
}
module.exports={routes,init,isAdmin,ownerId,apply,content,charge,backups};
