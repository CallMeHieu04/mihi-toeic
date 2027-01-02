const crypto=require('node:crypto');
const Study=require('../public/study');
const Notebook=require('./notebook');
const catalog=require('./catalog');
const {gradeExam}=require('./exams');
const {tutorReply,configured}=require('./tutor');
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const plain=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const commands=['today','quiz','review','vocab','score','progress','weak','plan','ai','settings'];
const site='https://toeic.minhhieu04.com/?study=';
function create(getDb,bot,load) {
  const aiLimit=require('./auth-limit').limiter(6,3600000);
  const menu={inline_keyboard:[[{text:'Nhiệm vụ hôm nay',callback_data:'learn:today'},{text:'Trắc nghiệm',callback_data:'learn:quiz'}],[{text:'Ôn câu sai',callback_data:'learn:review'},{text:'5 từ hôm nay',callback_data:'learn:vocab'}],[{text:'Lộ trình trên web',url:site+'plan'},{text:'Cài đặt',url:site+'alerts'}]]};
  async function question(db,id,review,today) {
    if(review) {
      const due=(await Notebook.entries(db,id)).filter(e=>!e.mastered&&e.due<=today);
      for(const item of due.slice(0,15)) {
        try {const exam=await load(item.testId),q=select(exam,item.num);if(q) return {exam,q,item,testId:item.testId};}catch{}
      }
      return null;
    }
    const tests=[...catalog.exams].filter(([,m])=>m.kind==='part'&&m.part===5);
    if(!tests.length)return null;
    const start=crypto.randomInt(tests.length);
    for(let n=0;n<Math.min(tests.length,8);n++) {
      const [testId]=tests[(start+n)%tests.length];
      try {const exam=await load(testId),q=select(exam);if(q)return {exam,q,testId};}catch{}
    }
    return null;
  }
  function select(exam,num) {
    const groups=[...(exam.data||[])];
    for(let i=groups.length-1;i>0;i--){const j=crypto.randomInt(i+1);[groups[i],groups[j]]=[groups[j],groups[i]];}
    for(const g of groups) for(const q of g.questions||[g.question]) {
      if(!q || num!=null&&q.questionNumber!==num) continue;
      if(g.audioUrl||q.audioUrl||g.imageUrl||q.imageUrl||/<(?:img|audio|video|table)\b/i.test([g.passageHtml,q.passageHtml,q.questionText,...(q.choices||[]).map(c=>c.text)].join(' ')))continue;
      if(!q.choices || q.choices.length!==4 || new Set(q.choices.map(c=>c.letter)).size!==4 || !q.choices.every(c=>/^[ABCD]$/.test(c.letter))||!/^[ABCD]$/.test(q.correctAnswer))continue;
      const text=[g.passageHtml,q.passageHtml,q.questionText,...q.choices.map(c=>c.text)].map(plain).join('\n');
      if(escape(text).length>2800 || !plain(q.questionText))continue;
      return q;
    }
    return null;
  }
  async function handle(update,user) {
    const cb=update.callback_query,msg=cb?.message||update.message;
    const raw=(cb?.data?.startsWith('learn:')?'/'+cb.data.slice(6):msg?.text||'').trim();
    const match=/^\/([a-z]+)(?:@[\w]+)?(?:\s+([\s\S]*))?$/i.exec(raw);
    const answering=cb?.data?.startsWith('answer:');
    if(!answering && !commands.includes(match?.[1]?.toLowerCase()))return false;
    const reply=(text,keys=menu)=>bot.sendTelegramMessage(text,keys,String(msg.chat.id));
    if(cb) await bot.answerCallback(cb.id,'Đang xử lý…').catch(()=>{});
    if(!user){await reply('Hãy liên kết tài khoản tại Cài đặt → Nhắc học trên website.');return true;}
    const db=getDb(),id=user.user_id,today=Study.vnDate();
    try {
      if(answering) {
        const m=/^answer:([a-f0-9]{24}):([ABCD])$/.exec(cb.data);
        if(!m){await reply('Nút trả lời không hợp lệ.');return true;}
        const result=await db.transaction(async tx=>{
          const {rows:[session]}=await tx.query('SELECT * FROM mihi_telegram_quiz WHERE user_id=$1 FOR UPDATE',[id]);
          if(!session||session.token!==m[1]||Number(session.expires)<=Date.now())return null;
          const data=session.payload;
          const detail=gradeExam(data.exam,{[data.num]:m[2]}).detailedResults.find(q=>q.questionNumber===data.num);
          if(!detail)throw Error('Missing question');
          await tx.query('DELETE FROM mihi_telegram_quiz WHERE user_id=$1',[id]);
          if(data.review) {
            const [item]=await Notebook.entries(tx,id,data.testId,data.num);
            if(!item||item.mastered||item.due>today||String(item.happened)!==data.happened)return {stale:true};
            const stage=detail.isCorrect?Math.min(Study.intervals.length,item.stage+1):0;
            const due=Study.vnDate(Date.now()+(Study.intervals[stage]||30)*86400000);
            await tx.query(`INSERT INTO mihi_reviews VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()) ON CONFLICT(user_id,test_id,num) DO UPDATE SET stage=$4,due=$5,mastered=$6,reviewed=clock_timestamp()`,[id,data.testId,data.num,stage,due,stage===Study.intervals.length]);
            await tx.query("INSERT INTO mihi_daily_actions VALUES($1,$2,'review',$3) ON CONFLICT DO NOTHING",[id,today,data.testId+':'+data.num]);
          } else if(!detail.isCorrect) await Notebook.record(tx,id,{id:'tg-'+session.token,testId:data.testId,date:new Date().toISOString(),detailedResults:[detail]});
          await tx.query(`UPDATE mihi_users SET progress=jsonb_set(progress,'{telegramStudy}',coalesce(progress->'telegramStudy','{}') || jsonb_build_object('answered',coalesce((progress->'telegramStudy'->>'answered')::int,0)+1,'correct',coalesce((progress->'telegramStudy'->>'correct')::int,0)+$2::int)) WHERE id=$1`,[id,detail.isCorrect?1:0]);
          return {detail};
        });
        if(!result)await reply('Lượt này đã chấm, hết hạn hoặc được thay bằng câu mới. Dùng /quiz hoặc /review để tiếp tục.');
        else if(result.stale)await reply('Câu này đã được cập nhật trên web. Dùng /review để lấy câu đến hạn mới.');
        else {
          const d=result.detail;
          const explanation=plain(d.explanationViHtml||d.explanationHtml||'Xem lời giải đầy đủ trên website.');
          await reply((d.isCorrect?'✅ Chính xác!':'Cần ôn lại câu này.')+'\nĐáp án '+escape(d.correctAnswer),null);
          for(let pos=0;pos<explanation.length;pos+=650)await reply(escape(explanation.slice(pos,pos+650)),pos+650>=explanation.length?menu:null);
        }
        return true;
      }
      const command=match[1].toLowerCase();
      if(command==='settings'){await reply('Thay đổi giờ nhắc, gửi thử hoặc ngắt liên kết trong Cài đặt → Nhắc học.',{inline_keyboard:[[{text:'Mở cài đặt nhắc học',url:site+'alerts'}]]});return true;}
      if(command==='ai') {
        const question=match[2]?.trim();
        if(!question||question.length>800){await reply('Nhập /ai và câu hỏi TOEIC, tối đa 800 ký tự. Ví dụ /ai Phân biệt since và for?');return true;}
        const providers=configured().filter(n=>n==='Gemini'||n==='Groq');
        if(!providers.length){await reply('Gia sư AI miễn phí chưa được cấu hình.');return true;}
        if(!aiLimit(id)||!await require('./operations').charge(db,id)){await reply('Đã hết lượt AI cho phép. Vui lòng thử lại sau.');return true;}
        const answer=await tutorReply({question,exercise:null},providers,{...process.env,MIHI_TUTOR_MODE:'free'});
        const text=typeof answer==='string'?answer:answer?.answer;
        if(typeof text!=='string'||!text.trim())throw Error('Missing tutor answer');
        for(let pos=0;pos<text.length;pos+=700)await reply(escape(text.slice(pos,pos+700)),pos+700>=text.length?menu:null);
        return true;
      }
      if(command==='quiz'||command==='review') {
        const data=await question(db,id,command==='review',today);
        if(!data){await reply(command==='review'?'Chưa có câu sai đến hạn phù hợp để làm trong chat. Mở sổ tay trên web để xem cả câu có hình hoặc âm thanh.':'Chưa tải được câu luyện. Vui lòng thử lại sau.');return true;}
        const {q,exam}=data,token=crypto.randomBytes(12).toString('hex');
        const g=exam.data.find(g=>(g.questions||[g.question]).includes(q));
        const exercise={...exam,data:[{...g,questions:[q],question:q}]};
        await db.query(`INSERT INTO mihi_telegram_quiz VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET token=$2,expires=$3,payload=$4`,[id,token,Date.now()+15*60000,JSON.stringify({exam:exercise,num:q.questionNumber,testId:data.testId,review:command==='review',happened:data.item?String(data.item.happened):null})]);
        const c={passage:plain(g.passageHtml||q.passageHtml),question:plain(q.questionText),choices:q.choices.map(c=>({letter:c.letter,text:plain(c.text)}))};
        await reply('<b>'+(command==='review'?'Ôn câu sai':'Luyện Part 5')+'</b> · Có hiệu lực 15 phút\n\n'+escape([...new Set([c.passage,c.question].filter(Boolean))].join('\n\n'))+'\n\n'+c.choices.map(a=>escape(a.letter+'. '+a.text)).join('\n'),{inline_keyboard:[c.choices.map(a=>({text:a.letter,callback_data:'answer:'+token+':'+a.letter}))]});return true;
      }
      const p=await db.progress(id);
      if(command==='vocab') {
        let daily=p.telegramVocab;
        if(daily?.day!==today) {
          const words=[],seen=new Set();
          for(let n=0;n<100&&words.length<5;n++) {const w=require('../dictionary').getRandomToeicWord();if(w&&!seen.has(w.word)){seen.add(w.word);words.push({word:plain(w.word).slice(0,60),meaning:plain(w.meaningVi||w.meaningEn).slice(0,110),example:plain(w.exampleEn||w.example).slice(0,130)});}}
          daily=await db.change(id,p=>{if(p.telegramVocab?.day!==today)p.telegramVocab={day:today,words};return p.telegramVocab;});
        }
        await reply('<b>5 từ hôm nay · '+today+'</b>\n\n'+daily.words.map((w,i)=>escape((i+1)+'. '+w.word+' — '+w.meaning+(w.example?'\n'+w.example:''))).join('\n\n'));return true;
      }
      const model=await require('./telegram-notifications').agenda(db,id,p,Date.now());
      let text;
      if(command==='score') {const latest=(p.history||[]).filter(h=>h.type==='test').sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];text=latest?'Bài thi gần nhất · '+(latest.testTitle||latest.title||latest.kind||'Bài luyện')+'\n'+Study.vnDate(Date.parse(latest.date))+'\n'+(['full','mini'].includes(latest.kind)&&latest.practice===false&&Number.isFinite(latest.score)?'Điểm tham khảo '+latest.score+'/990'+(Object.values(latest.breakdown||{}).some(p=>p.skipped>0)?' · Có câu bỏ trống':''):'Bài luyện · Kết quả này không dùng làm điểm TOEIC tham chiếu.'):'Chưa có bài thi đã lưu.';}
      if(command==='weak')text=model.weak.length?'Các Part cần tập trung · '+model.weak.map(n=>'Part '+n+' ('+model.parts[n-1].accuracy+'%)').join(', '):'Chưa ghi nhận Part dưới mục tiêu với ít nhất 5 câu trả lời trong 30 ngày gần nhất.';
      if(command==='progress')text='Tiến độ hôm nay\n'+model.minutes+'/'+model.goal.minutes+' phút\n'+model.due+' câu sai đến hạn · '+model.reviewWords+' từ đến hạn\nLuyện trong Telegram · '+(p.telegramStudy?.correct||0)+'/'+(p.telegramStudy?.answered||0)+' câu đúng.\nCác câu trong chat được thống kê riêng với bài thi trên web.';
      if(command==='plan')text='Lộ trình cá nhân · TOEIC '+model.goal.target+'\n'+model.goal.minutes+' phút/ngày\n\n'+model.plan.map(d=>d.date+' · '+d.tasks.map(t=>'Part '+t.part).join(', ')).join('\n');
      if(command==='today')text='Nhiệm vụ hôm nay · '+today+'\n'+model.plan[0].tasks.map(t=>'• '+t.name+' · '+t.completed+'/'+t.count+' câu').join('\n')+'\nÔn '+model.due+' câu sai và '+model.reviewWords+' từ đến hạn.\nĐã học '+model.minutes+'/'+model.goal.minutes+' phút trên web.';
      await reply(escape(text));return true;
    } catch {await reply('Chưa xử lý được yêu cầu. Vui lòng thử lại sau hoặc tiếp tục học trên website.');return true;}
  }
  return {handle};
}
module.exports={create,commands};
