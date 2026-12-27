// Attribute time to the focused question. Shared passages start on their first question.
const Pace = (() => {
  let times=[], index=0, last=0;
  function start(draft) {
    times=flatQuestions.map((_,i)=>Number.isSafeInteger(draft?.timings?.[i]) ? Math.max(0,draft.timings[i]) : 0);
    index=activeQuestionIndex;
    last=elapsedBeforeStart;
    const el=document.getElementById('st-pace');
    if (el) el.textContent='';
  }
  function tick() {
    const elapsed=elapsedBeforeStart+(isSimulationPaused?0:Math.max(0,Date.now()-examStartedAt));
    const now=isPracticeMode?elapsed:Math.min(elapsed,totalDurationSeconds*1000);
    if (index>=0 && index<times.length) times[index]+=Math.max(0,now-last);
    last=now;
    const warning=document.getElementById('st-pace');
    if (warning) {
      const slow=times[index]>limit(flatQuestions[index]?.question.part)*1000;
      const text=slow?'Câu '+(index+1)+' hơi lâu':'';
      if (warning.textContent!==text) warning.textContent=text;
    }
  }
  function limit(part) {return [60,40,35,55,55,40,55,90][part]||60;}
  function focus(i) {
    if (i>=0 && i<times.length && i!==index) {tick();index=i;tick();}
  }
  function snapshot() {tick();return [...times];}
  return {start,tick,focus,snapshot,limit};
})();

const Studio=(()=>{
  const $=id=>document.getElementById(id);
  const dialog=()=>$('studio');
  const body=()=>$('studio-body');
  const message=text=>$('studio-message').textContent=text;
  const esc=value=>escapeAnswer(value);
  let ticket=0,selected='',comparison=[],base,words=[],card=0;
  function close(){
    selected='';
    ticket++;
    words=[];comparison=[];base=null;
    if (dialog()?.open) dialog().close();
    if ($('st-lookup')) $('st-lookup').hidden=true;
    if(body()) body().replaceChildren();
  }
  function show(title,html){
    close();
    $('studio-heading').textContent=title;
    body().innerHTML=html;
    message('');
    dialog().showModal();
    dialog().scrollTop=0;
    Motion.slide(body());
  }
  async function request(path,data) {
    const token=getAuthToken(), id=ticket;
    try {
      const res=await fetch('/api/studio/'+path,{method:data?'POST':'GET',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)});
      const item=await res.json();
      if (!res.ok) throw Error(item.error || 'Thao tác chưa thành công.');
      if(id===ticket && token===getAuthToken() && dialog().open) return item;
    } catch(err) {
      if (id===ticket && dialog().open) message(err instanceof SyntaxError?'Không tải được dữ liệu. Hãy thử lại.':err.message);
    }
  }
  function open(mode,part=5,minutes=15){
    if(!requireAuth()) return;
    if(mode==='book') return book();
    const custom=mode==='custom', diagnostic=mode==='placement';
    const title=custom?'Tạo đề riêng':diagnostic?'Đánh giá đầu vào':'Ôn câu hay sai';
    const topics=practiceSummary.find(p=>p.slug==='grammar')?.topics.filter(t=>t.tests?.length)||[];
    const intro=diagnostic?'40 câu trong 30 phút, gồm 20 câu Nghe và 20 câu Đọc. Hoàn thành cả 7 Part để nhận điểm ước tính và gợi ý ôn tập.':
      'Luyện lại tối đa 20 câu chưa thuộc, ưu tiên câu sai nhiều lần rồi đến ngày ôn sớm nhất. Xem lời giải ngay sau khi chọn đáp án.';
    show(title,`<form id="st-form">
      ${custom?`<div id="st-range"><p>Chọn một hoặc nhiều Part. Số câu được chia đều giữa các Part đã chọn.</p>
        <div class="st-parts">${['Hình ảnh','Hỏi đáp','Hội thoại','Bài nói','Điền câu','Điền đoạn','Đọc hiểu'].map((name,i)=>`<label><input type="checkbox" name="part" value="${i+1}" ${i+1===part?'checked':''}><span>Part ${i+1}<small>${name}</small></span></label>`).join('')}</div>
        </div><label>Nguồn câu hỏi<select name="scope" id="st-scope"><option value="full">Đề thi đầy đủ</option><option value="part">Kho luyện tập từng Part</option>${topics.length?'<option value="grammar">Chuyên đề ngữ pháp</option>':''}</select></label>
        <label id="st-topic" hidden>Chuyên đề<select name="topic">${topics.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>
        <div class="st-grid"><label>Số câu<input name="count" type="number" min="1" max="60" value="20" required></label>
        <label>Số phút<input name="minutes" type="number" min="1" max="120" value="${minutes}" required></label></div>`:
        `<p>${intro}</p>`}
      <button class="st-main">${custom?'Tạo đề và bắt đầu':'Bắt đầu ngay'} →</button></form>`);
    if(custom) $('st-scope').onchange=()=>{
      const grammar=$('st-scope').value==='grammar';
      $('st-range').hidden=grammar;
      $('st-topic').hidden=!grammar;
    };
    $('st-form').onsubmit=async e=>{
      e.preventDefault();
      const form=new FormData(e.target), button=e.target.querySelector('button');
      button.disabled=true;
      message('Đang chuẩn bị câu hỏi…');
      const result=await request('sets',{mode,parts:form.getAll('part').map(Number),scope:form.get('scope'),topic:form.get('topic'),
        count:Number(form.get('count')),minutes:Number(form.get('minutes'))});
      button.disabled=false;
      if (result) {close();startTest(result.id,result.title,mode==='errors');}
    };
  }

  const duration=ms=>!Number.isFinite(ms)?'—':ms<1000 ? (ms?' <1 giây':'—') :
    (ms>=60000?Math.floor(ms/60000)+' phút ':'')+Math.floor(ms/1000)%60+' giây';
  function timing(row) {
    if (!row.timings?.length) return '<p>Bài này chưa có dữ liệu thời gian từng câu.</p>';
    const totals=new Map();
    const lines=row.timings.map(([part,ms],i)=>{
      totals.set(part,(totals.get(part)||0)+ms);
      return `<div class="st-line"><span>Câu ${i+1} · ${part?'Part '+Number(part):'Bài tập'}</span>
        <strong class="${ms>Pace.limit(part)*1000?'st-slow':''}">${duration(ms)}</strong></div>`;
    });
    return `<h3>Thời gian theo Part</h3><div class="st-times">${[...totals].map(([part,ms])=>
      `<div><small>${part?'Part '+Number(part):'Bài tập'}</small>${duration(ms)}</div>`).join('')}</div>
      <details><summary>Xem thời gian từng câu</summary>
      <p>Thời gian ước tính theo câu đang chọn. Khi đọc hoặc nghe chung, thời gian ban đầu tính vào câu đầu nhóm. Màu cam đánh dấu câu vượt mức gợi ý. Dấu — là chưa đo được.</p>
      ${lines.join('')}</details>`;
  }
  function report(result){
    const host=$('st-report');
    if(!host) return;
    let advice='';
    if(result.kind==='placement') {
      const ranks=Array.from({length:7},(_,i)=>{
        const qs=result.detailedResults.filter(q=>q.part===i+1);
        return {part:i+1,ratio:qs.filter(q=>q.isCorrect).length/qs.length};
      }).sort((a,b)=>a.ratio-b.ratio);
      const weak=ranks.filter(r=>r.ratio<1).slice(0,2).map(r=>'Part '+r.part);
      advice=`<h3>Gợi ý sau bài đầu vào</h3>
        <p>${result.skippedCount?'Bạn còn '+result.skippedCount+' câu bỏ trống. ':''}${weak.length?'Ưu tiên '+weak.join(' và ')+'. Mỗi ngày luyện 10 câu mỗi phần và xem lại lỗi sai.':'Bạn đã đúng cả 40 câu. Hãy thử một đề đầy đủ để kiểm tra sức bền.'} Điểm từ bài ngắn chỉ dùng tham khảo.</p>
        <button class="st-action" onclick="switchTab('learning-path',true)">Xem lộ trình →</button>`;
    }
    host.innerHTML=advice+'<div id="ai-result"></div>'+timing(result);
    Coach.analysis($('ai-result'),result.id);
  }
  function compare(item,all){
    const others=all.filter(r=>r.id!==item.id).sort((a,b)=>Number(b.testId===item.testId)-Number(a.testId===item.testId));
    const label=h=>esc((h.title||h.testTitle)+' · '+new Date(h.date).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}));
    show('Phân tích lần làm',`<h3>${label(item)}</h3>${others.length?`<label>So sánh với<select id="st-other">${others.map((h,i)=>`<option value="${i}">${label(h)}</option>`).join('')}</select></label>
      <div id="st-delta"></div>`:'<p>Làm thêm một bài để so sánh kết quả.</p>'}<div id="ai-history"></div>${timing(item)}`);
    Coach.analysis($('ai-history'),item.id);
    base=item;comparison=others;
    if (others.length) {
      $('st-other').onchange=delta;
      delta();
    }
  }
  function delta(){
    const a=base,b=comparison[Number($('st-other').value)];
    const line=(name,x,y)=>`<div class="st-line"><span>${name}</span><b>${x}</b><b>${y}</b></div>`;
    const change=a.accuracy-b.accuracy;
    const pct=v=>v?Math.round(v.correct*100/(v.correct+v.wrong+v.skipped))+'%':'—';
    const parts=Array.from({length:7},(_,i)=>i+1).filter(k=>a.breakdown?.[k] || b.breakdown?.[k]);
    $('st-delta').innerHTML=`<p>Độ chính xác của bài đang xem ${change===0?'bằng bài đối chiếu':(change>0?'cao hơn ':'thấp hơn ')+Math.abs(change)+' điểm phần trăm'}. ${a.testId!==b.testId?'Hai đề khác nhau có thể chênh lệch độ khó.':''}</p>`+
      line('Chỉ số','Đang xem','Đối chiếu')+line('Độ chính xác',a.accuracy+'%',b.accuracy+'%')+
      (typeof a.score==='number' && typeof b.score==='number'?line('Điểm',a.score,b.score):'')+
      line('Thời gian',duration(a.timeSpentSeconds*1000),duration(b.timeSpentSeconds*1000))+
      parts.map(k=>line('Part '+k,pct(a.breakdown?.[k]),pct(b.breakdown?.[k]))).join('');
  }

  function noteButton(testId,q) {
    const key=(q.source||testId)+':'+(q.sourceNum||q.questionNumber);
    if (!/^[a-f0-9]{24}:\d+$/i.test(key)) return '';
    return `<button class="st-action" onclick="Studio.note('${key}')">Ghi chú cá nhân</button>`;
  }
  async function note(label) {
    show('Ghi chú cá nhân','Đang tải…');
    const id=ticket;
    const rows=await request('book?kind=note&label='+encodeURIComponent(label));
    if(!rows){
      if(id===ticket && dialog().open){
        body().innerHTML='<button class="st-main">Thử lại</button>';
        body().firstElementChild.onclick=()=>note(label);
      }
      return;
    }
    const old=rows.find(r=>r.kind==='note' && r.label===label)?.content||'';
    body().innerHTML=`<label>Ghi lại điểm cần nhớ<textarea maxlength="2000" rows="6" id="st-note"></textarea></label>
      <button class="st-main" id="st-save">Lưu ghi chú</button>${old?'<button id="st-delete">Xóa ghi chú</button>':''}`;
    $('st-note').value=old;
    $('st-note').focus();
    const save=async content=>{
      if(await request('book',{kind:'note',label,content})) close();
    };
    $('st-save').onclick=()=>$('st-note').value.trim()?save($('st-note').value):message('Hãy nhập ghi chú.');
    if(old) $('st-delete').onclick=()=>{if(confirm('Xóa ghi chú của câu này?')) save('');};
  }

  async function book(word='',sentence=''){
    show('Sổ từ cá nhân',`<p>Bôi đen từ trong bài luyện tập hoặc lời giải để tra nhanh. Bạn cũng có thể nhập từ tại đây.</p>
      <form id="st-find"><input aria-label="Từ tiếng Anh" placeholder="Nhập từ tiếng Anh" maxlength="60" required><button>Tra từ</button></form>
      <div id="st-definition"></div><div id="st-cards"></div>`);
    const form=$('st-find'),submit=form.querySelector('button');
    submit.disabled=true;
    form.onsubmit=e=>{
      e.preventDefault();
      if(!submit.disabled) define(form.elements[0].value);
    };
    $('st-cards').textContent='Đang tải sổ từ…';
    const rows=await request('book?kind=word');
    if(!form.isConnected) return;
    if(!rows){
      $('st-cards').innerHTML='<button class="st-main">Tải lại sổ từ</button>';
      $('st-cards').firstElementChild.onclick=()=>book(form.elements[0].value||word,sentence);
      return;
    }
    submit.disabled=false;
    words=rows.filter(r=>r.kind==='word');
    card=0;
    cards();
    if(word){form.elements[0].value=word;define(word,sentence);}
  }
  async function define(value,sentence='') {
    const label=value.toLowerCase().trim();
    if(!/^[a-z][a-z' -]{0,59}$/.test(label)) return message('Vui lòng nhập từ tiếng Anh.');
    const saved=words.find(r=>r.label===label);
    const panel=$('st-definition');
    const button=$('st-find').querySelector('button');
    button.disabled=true;
    panel.textContent='Đang tra từ…';
    message('');
    const data=saved?{meaning:saved.content}:await request('lookup?word='+encodeURIComponent(label));
    button.disabled=false;
    if(!panel.isConnected) return;
    panel.innerHTML=`<label>${esc(label)} ${esc(data?.ipa)}<textarea id="st-meaning" rows="2" maxlength="2000" placeholder="Nhập nghĩa tiếng Việt"></textarea></label>
      <button class="st-main" id="st-save">${saved?'Cập nhật':'Thêm vào sổ từ'}</button><div id="ai-meaning"></div>`;
    Coach.word($('ai-meaning'),label,sentence);
    $('st-meaning').value=data?.meaning===label?'':data?.meaning||'';
    $('st-save').onclick=async()=>{
      const content=$('st-meaning').value.trim();
      if(!content) return message('Hãy nhập nghĩa trước khi lưu.');
      if(await request('book',{kind:'word',label,content})) book();
    };
  }
  function cards() {
    const panel=$('st-cards');
    if(!words.length){panel.innerHTML='<p>Sổ từ đang trống. Tra từ đầu tiên để tạo thẻ ôn.</p>';return;}
    const item=words[card];
    panel.innerHTML=`<h3>Ôn thẻ · ${card+1} / ${words.length}</h3>
      <button id="st-flip">${esc(item.label)}<small>Chạm để xem nghĩa</small></button>
      <div class="st-top"><button id="st-prev">← Trước</button><button id="st-remove">Xóa từ</button><button id="st-next">Tiếp →</button></div>`;
    let flipped=false;
    $('st-flip').onclick=()=>{
      flipped=!flipped;
      if(flipped) Community.word(item.label);
      $('st-flip').textContent=flipped?item.content:item.label;
      Motion.slide($('st-flip'));
    };
    const next=d=>{card=(card+d+words.length)%words.length;cards();Motion.slide($('st-flip'),d);};
    $('st-prev').onclick=()=>next(-1);
    $('st-next').onclick=()=>next(1);
    $('st-remove').onclick=async()=>{
      if(confirm('Xóa từ '+item.label+'?') && await request('book',{kind:'word',label:item.label,content:''})) book();
    };
  }
  document.addEventListener('selectionchange',()=>{
    const button=$('st-lookup');
    if(!button || dialog()?.open) return;
    button.hidden=true;
    const s=window.getSelection();
    if(!s?.rangeCount || s.isCollapsed) return;
    const area=s.anchorNode?.parentElement?.closest('#exam-question-card,#review-list-container,#journal-question,#view-notebook');
    if(!area || (area.id==='exam-question-card' && !isPracticeMode)) return;
    const text=s.toString().trim();
    if(!/^[a-z][a-z' -]{0,59}$/i.test(text)) return;
    const range=s.getRangeAt(0);
    if(!area.contains(range.commonAncestorContainer)) return;
    const node=range.commonAncestorContainer;
    const element=node.nodeType===1?node:node.parentElement;
    const parent=element.closest('p,li,td,blockquote,.subquestion-block,.prose') || element;
    const before=range.cloneRange(),after=range.cloneRange();
    before.selectNodeContents(parent);
    before.setEnd(range.startContainer,range.startOffset);
    after.selectNodeContents(parent);
    after.setStart(range.endContainer,range.endOffset);
    const excerpt=before.toString().slice(-240)+range.toString()+after.toString().slice(0,240);
    selected={word:text,sentence:excerpt.replace(/\s+/g,' ').trim()};
    const rect=range.getBoundingClientRect();
    button.style.left=Math.max(8,Math.min(innerWidth-148,rect.left))+'px';
    button.style.top=Math.max(8,Math.min(innerHeight-56,rect.bottom+6))+'px';
    button.hidden=false;
  });
  document.addEventListener('DOMContentLoaded',()=>{
    $('st-lookup')?.addEventListener('pointerdown',e=>e.preventDefault());
    dialog()?.addEventListener('cancel',close);
  });
  return {open,close,note,noteButton,report,compare,lookup:()=>book(selected.word,selected.sentence)};
})();
