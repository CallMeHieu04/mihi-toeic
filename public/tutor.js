const Tutor=(()=>{
  const contexts=new Map();
  let active;
  const lessons=[
    ['Because / because of','Because đi với mệnh đề có chủ ngữ và động từ. Because of đi với cụm danh từ.','The flight was delayed ___ heavy fog.',['because','because of'],1,'Heavy fog là cụm danh từ. Nếu dùng because, hãy viết because it was foggy.'],
    ['Từ loại','Tính từ bổ nghĩa cho danh từ. Trạng từ thường bổ nghĩa cho động từ.','Please read the contract ___.',['careful','carefully'],1,'Carefully diễn tả cách đọc, bổ nghĩa cho read.'],
    ['Thì của động từ','Mốc thời gian đã kết thúc như yesterday thường đi với quá khứ đơn.','We ___ the invoice yesterday.',['sent','have sent'],0,'Yesterday xác định thời điểm đã kết thúc. Sent là quá khứ đơn của send.'],
    ['Đọc hiểu','Tìm từ đồng nghĩa và phân biệt thời điểm cũ với thời điểm mới.','The workshop has been moved from Friday to Monday. When will it take place?',['Monday','Friday'],0,'Moved from A to B nghĩa là chuyển từ A sang B. Lịch mới là Monday.']
  ];
  function button(testId,q,group){
    const displayNum=q.questionNumber;
    if(q.source) { testId=q.source; q={...q,questionNumber:q.sourceNum}; }
    const key=encodeURIComponent(testId+'-'+q.questionNumber);
    contexts.set(key,{testId,q,group,displayNum});
    return `<button type="button" class="my-2 px-4 py-2 rounded-xl text-sm font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100" data-context="${key}" onclick="Tutor.open(this.dataset.context)">✦ Gia sư · Giải thích & luyện thêm</button>`;
  }
  function close(){
    if(!active) return;
    active.controller.abort();
    active.dialog.remove();
    active=null;
  }
  function reset(){close();contexts.clear();}
  function plain(html){
    const template=document.createElement('template');
    template.innerHTML=String(html||'').replace(/<[^>]+>/g,' ');
    return template.content.textContent.replace(/\s+/g,' ').trim();
  }
  async function open(key){
    close();
    const ctx=contexts.get(key), token=getAuthToken();
    const dialog=document.createElement('dialog');
    const controller=new AbortController(), signal=controller.signal;
    active={dialog,controller};
    dialog.id='tutor-dialog';
    dialog.setAttribute('aria-labelledby','tutor-heading');
    dialog.className='m-auto rounded-3xl shadow-xl backdrop:bg-slate-900/50 text-slate-800';
    dialog.style.cssText='width:min(92vw,580px);max-height:92dvh;padding:0';
    dialog.innerHTML=`<div class="flex flex-col" style="max-height:90dvh">
      <header class="flex items-center justify-between px-5 py-4 border-b">
        <div><h2 id="tutor-heading" class="text-lg font-black">✦ Gia sư TOEIC</h2>
        <p class="text-xs text-indigo-700" id="tutor-status">Tra cứu tại máy</p></div>
        <button class="px-3 text-2xl" aria-label="Đóng gia sư" onclick="Tutor.close()">×</button>
      </header>
      <div class="overflow-y-auto p-5 space-y-4 text-sm leading-6" id="tutor-body">
        <div id="tutor-source"></div><div id="ai-question"></div>
        <div><b>Ôn nhanh tại máy</b><div id="tutor-topics" class="flex gap-2 flex-wrap mt-2"></div></div>
        <div id="tutor-quiz" aria-live="polite"></div>
        <div id="tutor-chat" class="space-y-3" aria-live="polite"></div>
      </div>
      <form hidden class="border-t p-4">
        <p class="text-xs text-slate-500 mb-2">Dịch vụ AI hiển thị ở trên có thể nhận câu hỏi, tối đa 6 tin gần nhất${ctx?' và nội dung bài kèm đáp án của bạn':''}. Tránh nhập thông tin cá nhân. AI có thể trả lời sai.</p>
        <div class="flex gap-2"><textarea aria-label="Hỏi AI" class="border rounded-xl p-2 text-sm flex-1 min-w-0" rows="2" maxlength="800" required placeholder="Hỏi về ngữ pháp, từ vựng, cách làm bài…"></textarea>
        <button class="rounded-xl bg-indigo-600 text-white px-4 font-bold text-sm disabled:opacity-50">Gửi AI</button></div>
      </form></div>`;
    const find=s=>dialog.querySelector(s);
    const add=(parent,tag,text,classes='')=>{
      const node=document.createElement(tag);
      node.textContent=text;
      node.className=classes;
      parent.append(node);
      return node;
    };
    const chip='rounded-xl bg-indigo-50 text-indigo-700 px-3 py-2 font-semibold hover:bg-indigo-100';
    const box='p-3 rounded-xl bg-slate-50 whitespace-pre-wrap break-words';
    if(ctx){
      const {q,group}=ctx, source=find('#tutor-source');
      add(source,'b',(q.part?'Part '+q.part:'Ngữ pháp')+' · Câu '+(ctx.displayNum||q.questionNumber));
      add(source,'p',plain(q.questionText));
      add(source,'p','Bạn chọn '+(q.userAnswer||'—')+' · Đáp án '+(q.choices.length===1?q.choices[0].text:q.correctAnswer),'text-indigo-700 font-bold');
      const sections=parseExplanationSections(q,group);
      if(!sections.length) add(source,'p','Câu này chưa có lời giải chi tiết trong đề.');
      for(const s of sections){
        const details=add(source,'details','','mt-2');
        add(details,'summary',s.title,'cursor-pointer font-semibold');
        add(details,'p',plain(s.content),box);
      }
    }
    function lesson([title,rule,question,choices,right,why]){
      const quiz=find('#tutor-quiz');
      quiz.replaceChildren();
      add(quiz,'p',rule,box);
      add(quiz,'p',question,'my-2 font-semibold');
      const row=add(quiz,'div','','flex gap-2');
      const feedback=add(quiz,'p','','mt-2');
      choices.forEach((c,i)=>add(row,'button',c,chip).onclick=()=>{
        feedback.className=i===right?'mt-2 text-teal-700':'mt-2 text-rose-700';
        feedback.textContent=(i===right?'Chính xác! ':'Đáp án là '+choices[right]+'. ')+why;
      });
    }
    for(const item of lessons) add(find('#tutor-topics'),'button',item[0],chip).onclick=()=>lesson(item);
    if(!ctx) lesson(lessons[0]);
    dialog.addEventListener('cancel',close);
    document.body.append(dialog);
    dialog.showModal();
    const status=find('#tutor-status');
    if(!token){status.textContent='Tra cứu tại máy · Đăng nhập để kiểm tra kết nối AI';return;}
    let names;
    const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
    try{
      const res=await fetch('/api/tutor',{headers,signal,cache:'no-store'});
      const info=await res.json();
      if(!res.ok || !info.enabled) throw Error();
      names=info.providers?.join(' → ') || 'AI';
    }catch{
      status.textContent='Tra cứu tại máy · Chưa kết nối AI';
      return;
    }
    const form=find('form'), field=find('textarea'), send=find('form button'), turns=[];
    status.textContent=names+' · Đã cấu hình';
    form.hidden=false;
    if(ctx) Coach.question(find('#ai-question'),ctx);
    if(ctx) field.value='Hãy giải thích đáp án và cách loại các phương án sai.';
    form.onsubmit=async e=>{
      e.preventDefault();
      const question=field.value.trim();
      if(!question||send.disabled) return;
      const chat=find('#tutor-chat');
      const scroll=()=>{find('#tutor-body').scrollTop=find('#tutor-body').scrollHeight;};
      send.disabled=field.disabled=true;
      add(chat,'p',question,box+' text-indigo-700');
      const answer=add(chat,'p','Đang trả lời…',box);
      scroll();
      try{
        const exercise=ctx?{testId:ctx.testId,num:ctx.q.questionNumber,chosen:ctx.q.userAnswer}:{};
        const res=await fetch('/api/tutor',{method:'POST',headers,signal,body:JSON.stringify({question,...exercise,turns:turns.slice(-6)})});
        const data=await res.json();
        if(!res.ok){answer.textContent=data.error||'Không thể trả lời.';return;}
        turns.push({role:'user',content:question},{role:'assistant',content:data.answer.slice(0,1800)});
        answer.textContent=data.answer;
        if(data.provider) status.textContent=names+' · '+data.provider+' vừa trả lời';
        field.value='';
      }catch{
        answer.textContent='Không thể kết nối gia sư. Hãy thử lại sau.';
      }finally{
        send.disabled=field.disabled=false;
        if(!signal.aborted){field.focus();scroll();}
      }
    };
  }
  return {open,close,reset,button};
})();
