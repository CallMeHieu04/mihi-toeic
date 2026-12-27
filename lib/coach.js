const {createHash}=require('node:crypto');
const {exams}=require('./catalog');
const {build}=require('./learning');
const Study=require('../public/study');
const studio=require('./studio');

const tasks={
  explain:'Giải thích từng lựa chọn theo đúng thứ tự, kể cả lựa chọn sai. Nêu bằng chứng cụ thể. Nếu chỉ có một đáp án thì giải thích cách viết. Trả về {"reasons":["lý do ngắn cho từng phương án"]}. Không thay đổi đáp án gốc.',
  drill:'Tạo đúng 5 câu TOEIC tiếng Anh mới cùng kỹ năng, mỗi câu có đủ ngữ cảnh bằng chữ để tự làm, kể cả khi đề gốc dùng hình hay audio. Bốn lựa chọn khác nhau, một đáp án duy nhất. Không ghi A,B,C,D trong nội dung lựa chọn. Trả về {"items":[{"prompt":"câu hỏi","options":["...","...","...","..."],"correct":"B","why":"giải thích bằng tiếng Việt"}]}. Dùng các vị trí đáp án khác nhau. Mỗi câu dưới 65 từ tính cả giải thích.',
  word:'Giải nghĩa từ được chọn trong đoạn trích. Nếu thiếu ngữ cảnh thì nói rõ. Trả về {"meaning":"nghĩa tiếng Việt ngắn","why":"dấu hiệu và cách dùng trong đoạn trích","example":"ví dụ mới tiếng Anh kèm bản dịch"}.',
  analysis:'Nhận xét bài làm từ thống kê và một số câu sai mẫu. Tách bỏ trống khỏi sai. Không suy diễn từ mẫu nhỏ. Ưu tiên điểm có bằng chứng, dẫn số câu nếu có. Trả về {"summary":"nhận xét ngắn","focus":"điều cần lưu ý","practice":"bài tập cụ thể tiếp theo"}.',
  plan:'Lập lịch ôn TOEIC từ hôm nay, đúng số ngày trong dates, theo mục tiêu và số phút mỗi ngày, ưu tiên Part yếu và ôn nhẹ khi sát ngày thi. Một nhiệm vụ chính mỗi ngày, luân phiên kỹ năng. Trả về {"summary":"chiến lược ngắn","days":[{"part":5,"task":"việc làm cụ thể trong thời lượng cho phép"}]}. part là số nguyên 1 đến 7. Không dự đoán điểm chắc chắn.'
};
function parse(action,text,exercise) {
  const raw=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  const str=(s,max=1200)=>{
    if(typeof s!=='string'||!s.trim()||s.length>max) throw Error('Invalid field');
    return s.trim();
  };
  function list(a,n){
    if(!Array.isArray(a)||a.length!==n) throw Error('Invalid length');
    return a;
  }
  if(action==='explain') return {reasons:list(raw.reasons,exercise.choices.length).map(s=>str(s))};
  if(action==='drill'){
    const items=list(raw.items,5).map(q=>{
      const options=list(q.options,4).map(s=>str(s,400));
      const correct=str(q.correct,1).toUpperCase();
      if(!/^[A-D]$/.test(correct)||new Set(options.map(s=>s.toLowerCase())).size!==4) throw Error('Invalid choices');
      return {prompt:str(q.prompt),options,correct,why:str(q.why)};
    });
    if(new Set(items.map(i=>i.prompt.toLowerCase())).size!==5) throw Error('Duplicate');
    return {items};
  }
  if(action==='plan') return {summary:str(raw.summary),days:list(raw.days,exercise.dates.length).map((d,i)=>{
    if(!Number.isInteger(d.part)||d.part<1||d.part>7) throw Error('Invalid part');
    return {date:exercise.dates[i],part:d.part,task:str(d.task,500)};
  })};
  const fields=action==='word'?['meaning','why','example']:['summary','focus','practice'];
  return Object.fromEntries(fields.map(key=>[key,str(raw[key])]));
}

async function analysis(db,user,id,loadTopic,context) {
  const progress=await db.progress(user);
  const entry=progress.history?.find(h=>h.type==='test' && h.id===id);
  if (!entry) return null;
  const {rows}=await db.query('SELECT test_id,num,answer FROM mihi_errors WHERE user_id=$1 AND attempt=$2',[user,id]);
  const sample=[];
  if(rows.length){
    const exam=exams.has(entry.testId)?await loadTopic(entry.testId):await studio.resolve(db,user,entry.testId,loadTopic);
    const errors=new Map(rows.map(r=>[r.test_id+':'+r.num,r.answer]));
    const missed=[];
    for(const group of exam?.data||[]) for(const q of group.questions||[group.question]){
      const chosen=errors.get((q.source||entry.testId)+':'+(q.sourceNum||q.questionNumber));
      if(chosen) missed.push({q,chosen});
    }
    const byPart=new Map(missed.map(m=>[m.q.part,m]));
    for(const {q,chosen} of [...new Set([...byPart.values(),...missed])].slice(0,5)){
      const c=context(exam,q.questionNumber,chosen);
      sample.push({number:c.number,part:c.part,question:c.question.slice(0,400),correct:c.correct,
        chosen:c.chosen,choices:c.choices,clue:(c.explanation||c.transcript||c.passage).slice(0,600)});
    }
  }
  const {kind,score,correct,answered,totalQuestions,breakdown,timeSpentSeconds}=entry;
  return {kind,score,correct,answered,totalQuestions,breakdown,timeSpentSeconds,sample};
}
function routes(app,getDb,loadTopic,context,consume) {
  const cache=new Map();
  const running=new Map();
  app.post('/api/tutor/coach',async(req,res)=>{
    const body=req.body||{},action=body.action,user=req.studentId,db=getDb();
    const invalid=()=>res.status(400).json({error:'Thiếu dữ liệu cho yêu cầu này.'});
    if(typeof action!=='string'||!Object.hasOwn(tasks,action)) return invalid();
    let exercise,shared=false;
    if(action==='explain'||action==='drill'){
      if(!exams.has(body.testId)||!Number.isInteger(body.num)) return invalid();
      exercise=context(await loadTopic(body.testId),body.num);
      if(!exercise) return invalid();
      shared=true;
    } else if(action==='word'){
      if(typeof body.word!=='string'||!/^[a-z][a-z' -]{0,59}$/i.test(body.word)||
        typeof body.sentence!=='string'||body.sentence.length>800||
        !body.sentence.toLowerCase().includes(body.word.toLowerCase())) return invalid();
      exercise={word:body.word,sentence:body.sentence};
    } else if(action==='analysis'){
      if(typeof body.attempt!=='string') return invalid();
      exercise=await analysis(db,user,body.attempt,loadTopic,context);
      if(!exercise) return res.status(404).json({error:'Không tìm thấy lượt làm bài này trong lịch sử.'});
    } else {
      const today=Study.vnDate(), progress=await db.progress(user);
      const {goal,weak,parts,latest,plan}=build(progress,today);
      if(!goal.examDate||goal.examDate<=today) return res.status(400).json({error:'Hãy lưu ngày thi sau hôm nay trong Lộ trình học.'});
      exercise={goal,weak,parts,latest,dates:plan.map(d=>d.date).filter(d=>d<goal.examDate)};
    }
    const key=createHash('sha256').update(JSON.stringify([shared?'public':user,action,exercise])).digest('hex');
    const hit=cache.get(key);
    async function savePlan(data) {
      await db.change(user,p=>{
        const goal=p.learningGoal;
        if(goal?.examDate===data.goal.examDate && goal.target===data.goal.target && goal.minutes===data.goal.minutes)
          p.coachPlan=data;
      });
    }
    if(hit && hit.until>Date.now()) {
      if(action==='plan') await savePlan(hit.value.data);
      return res.json({...hit.value,cached:true});
    }
    if(!app.locals.tutor) return res.status(503).json({error:'Gia sư AI chưa được kết nối. Bạn vẫn có thể học với tài liệu có sẵn.'});
    if(!running.has(key)){

      const work=async()=>{
        if(!await consume(user,res)) return null;
        const question=tasks[action]+' Chỉ xuất JSON hợp lệ, không Markdown, không thêm văn bản bên ngoài.';
        const validate=text=>parse(action,text,exercise);
        const result=await app.locals.tutor({question,exercise,turns:[],validate});
        const data=validate(typeof result==='string'?result:result.answer);
        if(action==='plan') {
          data.goal=exercise.goal;
          await savePlan(data);
        }
        const value={data,provider:result.provider||'AI'};
        if(cache.size>=500) cache.delete(cache.keys().next().value);
        cache.set(key,{value,until:Date.now()+(shared?86400000:3600000)});
        return value;
      };
      running.set(key,work().finally(()=>running.delete(key)));
    }
    try {
      const value=await running.get(key);
      if(value) res.json(value);
      else if(!res.headersSent) res.status(429).json({error:'Hãy thử lại sau.'});
    }
    catch {res.status(502).json({error:'Gia sư chưa trả về nội dung đầy đủ. Hãy thử lại sau.'});}
  });
}
module.exports={routes,parse};
