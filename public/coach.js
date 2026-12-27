const Coach=(()=>{
  const esc=value=>escapeAnswer(value);
  const date=s=>s.split('-').reverse().join('/');
  const button=(action,label)=>`<button type="button" class="ai-btn" data-ai="${action}">${label}</button>`;
  const note='AI có thể sai. Mỗi tài khoản có 30 lượt mỗi giờ. Nội dung đã lưu không tốn lượt mới.';
  const panel=(title,description,controls)=>`<div class="ai-panel">
    <div class="ai-title"><span aria-hidden="true" class="ai-star">✦</span>${title}</div>
    <p class="ai-sub">${description}</p><div class="ai-buttons">${controls}</div>
    <div class="ai-content" aria-live="polite"></div></div>`;

  function bind(host,params,render){
    const content=host.querySelector('.ai-content');
    const panel=host.querySelector('.ai-panel');
    const views=new Map();
    const controls=host.querySelectorAll('[data-ai]');
    for(const btn of controls) btn.onclick=async()=>{
      const token=getAuthToken();
      if(!token) {content.textContent='Đăng nhập để dùng gia sư AI.';return;}
      const action=btn.dataset.ai;
      const reusable=action==='drill'||action==='explain';
      controls.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
      if(reusable && views.has(action)){
        content.replaceChildren(views.get(action));
        Motion.slide(content);
        return;
      }
      const retained=action==='plan' ? [...content.children].filter(el=>!el.classList.contains('ai-error')) : [];
      const fail=message=>{
        const error=document.createElement('p');
        error.className='ai-error';
        error.textContent=message;
        content.replaceChildren(error,...retained);
      };
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),65000);
      controls.forEach(b=>b.disabled=true);
      content.innerHTML='<p class="ai-pending">Gia sư đang chuẩn bị…</p>';
      if(panel.closest('dialog')) panel.scrollIntoView({block:'nearest'});
      try {
        const response=await fetch('/api/tutor/coach',{method:'POST',signal:controller.signal,
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
          body:JSON.stringify({action,...params})});
        const result=await response.json();
        if(!content.isConnected || token!==getAuthToken()) return;
        if(!response.ok) {fail(result.error||'Không thể tải nội dung. Hãy thử lại.');return;}
        const view=document.createElement('div');
        render(view,action,result.data);
        const footer=document.createElement('small');
        footer.className='ai-meta';
        footer.textContent=result.provider+(result.cached?' · Đã lưu':'')+' · '+note;
        view.append(footer);
        content.replaceChildren(view);
        if(reusable) views.set(action,view);
        Motion.slide(content);
      } catch {
        fail('Chưa kết nối được gia sư. Hãy thử lại sau.');
      } finally {
        clearTimeout(timer);
        controls.forEach(b=>b.disabled=false);
      }
    };
  }
  function lines(entries){
    return entries.map(([label,text])=>`<div class="ai-line"><b>${esc(label)}</b><p>${esc(text)}</p></div>`).join('');
  }

  function question(host,ctx){
    const {q,testId}=ctx;
    host.innerHTML=panel('Học từ câu này','Gửi nội dung câu gốc đến AI. Bài luyện mới dùng văn bản và không tính vào điểm thi.',
      button('explain','Giải thích từng đáp án')+button('drill','Luyện 5 câu tương tự'));
    bind(host,{testId,num:q.questionNumber},(out,action,data)=>{
      if(action==='drill') return drill(out,data.items);
      out.innerHTML=data.reasons.map((text,i)=>{
        const c=q.choices[i];
        const correct=q.choices.length===1||c.letter===q.correctAnswer;
        const chosen=c.letter && c.letter===q.userAnswer;
        return `<div class="ai-line ${correct?'ai-good':''}">
          <b>${correct?'Đáp án đúng':'Loại'}${chosen?' · Bạn đã chọn':''}</b>
          <strong>${esc(c.letter)} ${esc(c.text)}</strong><p>${esc(text)}</p></div>`;
      }).join('');
    });
  }

  function drill(out,items){
    const box=document.createElement('div');
    out.append(box);
    let index=0;
    const answers=[];
    function draw(){
      const item=items[index], answer=answers[index];
      const score=answers.filter((a,i)=>a===items[i].correct).length;
      box.innerHTML=`<div class="ai-step"><b>Câu ${index+1} / ${items.length}</b><span>${answers.length?'Đúng '+score+' / '+answers.length:'Chọn đáp án'}</span></div>
        <progress max="${items.length}" value="${answers.length}"></progress>
        <p class="ai-prompt">${esc(item.prompt)}</p>
        ${item.options.map((text,i)=>{
          const letter='ABCD'[i];
          const state=!answer?'':letter===item.correct?'ai-good':letter===answer?'ai-miss':'';
          return `<button class="ai-option ${state}" data-letter="${letter}" ${answer?'disabled':''}>
            <b>${letter}</b> ${esc(text)}</button>`;
        }).join('')}
        ${answer?lines([[answer===item.correct?'Chính xác!':'Bạn chọn '+answer+' · Đáp án '+item.correct,item.why]])+
          `<div class="ai-buttons">${index?'<button class="ai-btn" data-prev>Trước</button>':''}
          <button class="ai-btn" data-next>${index===items.length-1?'Làm lại · '+score+'/5 đúng':'Câu tiếp →'}</button></div>`:''}`;
      for(const b of box.querySelectorAll('[data-letter]')) b.onclick=()=>{answers[index]=b.dataset.letter;draw();};
      const next=box.querySelector('[data-next]'),prev=box.querySelector('[data-prev]');
      if(prev) prev.onclick=()=>{index--;draw();Motion.slide(box,-1);};
      if(next) next.onclick=()=>{
        if(++index===items.length){index=0;answers.length=0;}
        draw();Motion.slide(box,1);
        box.scrollIntoView({block:'nearest'});
      };
    }
    draw();
  }
  function analysis(host,id){
    if(!host || !id) return;
    host.innerHTML=panel('Nhận xét sau bài làm','AI dùng thống kê và tối đa 5 câu sai kèm đáp án bạn đã chọn để gợi ý cách ôn.',
      button('analysis','Phân tích bài làm'));
    bind(host,{attempt:id},(out,_,data)=>{
      out.innerHTML=lines([['Tổng quan',data.summary],['Cần chú ý',data.focus],['Buổi học tiếp theo',data.practice]]);
    });
  }
  function plan(host,current) {
    const {examDate,target,minutes}=current.goal;
    const valid=examDate && examDate>current.today;
    const days=valid?Math.round((Date.parse(examDate)-Date.parse(current.today))/86400000):0;
    host.innerHTML=panel('Kế hoạch ôn thi AI',valid?
      `Còn ${days} ngày · ${target} điểm · ${minutes} phút/ngày. AI dùng mục tiêu và tiến độ 30 ngày gần nhất để đề xuất lịch cho tối đa 7 ngày tới.`:
      'Chọn ngày thi và lưu mục tiêu ở trên để nhận lịch ôn theo điểm yếu của bạn.',
      valid?button('plan',current.coachPlan?'Cập nhật theo tiến độ':'Lập kế hoạch AI'):'');
    if(!valid) return;
    const draw=(out,_,data)=>{
      current.coachPlan=data;
      host.querySelector('[data-ai]').textContent='Cập nhật theo tiến độ';
      out.innerHTML=`<p class="ai-prompt">${esc(data.summary)}</p><div class="ai-days">${data.days.filter(d=>d.date>=current.today).map(d=>
        `<article><b>${d.date===current.today?'Hôm nay':date(d.date)} · Part ${d.part}</b>
          <p>${esc(d.task)}</p><button type="button" class="ai-link" data-part="${d.part}">Luyện Part ${d.part} →</button></article>`).join('')}</div>`;
      for(const b of out.querySelectorAll('[data-part]')) b.onclick=()=>Studio.open('custom',Number(b.dataset.part),minutes);
    };
    if(current.coachPlan) draw(host.querySelector('.ai-content'),'plan',current.coachPlan);
    bind(host,{},draw);
  }
  function word(host,word,sentence){
    if(!host||!sentence) return;
    host.innerHTML=panel('Nghĩa trong ngữ cảnh','Đoạn trích gửi cho AI khi bạn bấm giải thích',button('word','Giải thích theo ngữ cảnh'));
    const quote=document.createElement('blockquote');
    quote.textContent=sentence;
    host.querySelector('.ai-buttons').before(quote);
    bind(host,{word,sentence},(out,_,data)=>{
      out.innerHTML=lines([[data.meaning,data.why],['Ví dụ',data.example]])+'<button type="button" class="ai-btn">Dùng nghĩa này</button>';
      out.querySelector('button').onclick=()=>{
        const field=document.getElementById('st-meaning');
        field.value=data.meaning;
        field.focus();
      };
    });
  }
  return {question,analysis,plan,word};
})();
