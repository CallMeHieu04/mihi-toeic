const Community=(()=>{
  const el=id=>document.getElementById(id);
  const root=()=>el('db-community');
  const esc=s=>escapeAnswer(s);
  let ticket=0,period='week',friends=false,tab='board',data;
  const date=s=>s.slice(5).split('-').reverse().join('/');
  const duration=s=>s<60?s+' giây':(s>=3600?Math.floor(s/3600)+' giờ ':'')+Math.floor(s%3600/60)+' phút';
  function reset(){
    ticket++;data=null;period='week';friends=false;tab='board';
    el('goal-band')?.replaceChildren();
    root()?.replaceChildren();
  }
  async function request(path,body) {
    const token=getAuthToken();
    const res=await fetch('/api/community'+path,{method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(token!==getAuthToken()) return null;
    const result=await res.json();
    if(!res.ok) throw Error(result.error||'Hãy thử lại sau.');
    return result;
  }
  function word(value) {
    if(value && getAuthToken()) request('/word',{word:String(value)}).catch(()=>console.warn('Chưa ghi nhận lượt học từ.'));
  }
  function render(d){
    if(!root()) return;
    const {goal,latest,today}=d;
    const remaining=goal.examDate?Math.round((Date.parse(goal.examDate)-Date.parse(today))/86400000):null;
    const title=remaining===null?'Đặt ngày thi':remaining<0?'Cập nhật ngày thi':remaining===0?'Hôm nay là ngày thi':'Còn '+remaining+' ngày';
    const hint=goal.examDate?'Ngày thi '+date(goal.examDate)+'/'+goal.examDate.slice(0,4):'Theo dõi thời gian ôn tập';
    el('goal-band').innerHTML=`<button onclick="switchTab('learning-path',true)">
      <i data-lucide="calendar-days"></i><span><strong>${title}</strong><small>${hint}</small></span></button>
      <button onclick="switchTab('learning-path',true)"><i data-lucide="target"></i><span>
      <strong>${latest?latest.score+' / ':''}${goal.target} điểm</strong>
      <small>${latest?(latest.score>=goal.target?'Đã đạt mục tiêu':'Còn '+(goal.target-latest.score)+' điểm'):'Mục tiêu TOEIC'}</small>
      ${latest?`<progress max="${goal.target}" value="${Math.min(latest.score,goal.target)}"></progress>`:''}</span></button>
      <button onclick="FocusTimer.open()"><i data-lucide="timer"></i><span><strong>Phiên tập trung</strong>
      <small id="focus-status">25 phút học · 5 phút nghỉ</small></span></button>`;
    FocusTimer.paint();
    load();
  }
  async function load(notice=''){
    const id=++ticket;
    if(!data) root().innerHTML='<p role="status">Đang tải bảng xếp hạng…</p>';
    try{
      const result=await request('?period='+period+'&scope='+(friends?'friends':'all'));
      if(id!==ticket||!result) return;
      data=result;
      draw(notice);
    }catch{
      if(id===ticket) root().innerHTML='<button onclick="Community.load()">Chưa tải được dữ liệu · Thử lại</button>';
    }
  }
  const toggle=(text,action,selected)=>`<button aria-pressed="${selected}" onclick="Community.select('${action}')">${text}</button>`;
  function select(key){
    if(key==='week'||key==='month') period=key;
    else if(key==='all'||key==='friends') friends=key==='friends';
    else {tab=key;draw();return;}
    load();
  }
  async function change(payload){
    const id=++ticket;
    try{
      const ok=await request('',payload);
      if(id===ticket&&ok) await load('Đã cập nhật.');
    }catch(e){if(id===ticket) el('club-notice').textContent=e.message;}
  }
  function board(){
    const rows=data.board;
    return `<div class="club-filters"><div>${toggle('Tuần','week',period==='week')}${toggle('Tháng','month',period==='month')}</div>
      <div>${toggle('Tất cả','all',!friends)}${toggle('Bạn bè','friends',friends)}</div></div>
      <p>Xếp theo thời gian học từ đầu ${period==='week'?'tuần':'tháng'} · ${rows[0]?.participants||0} người đã học</p>
      ${rows.map(r=>`<div class="club-row ${r.me?'club-me':''}"><b>#${r.position}</b>
        <span>${r.me?'Bạn':esc(r.alias||'Ẩn danh')}</span><strong>${duration(r.seconds)}</strong></div>`).join('')}
      ${!rows.some(r=>r.me)?'<p>Học và đồng bộ thời gian để có thứ hạng trong kỳ này.</p>':''}
      <details><summary>${data.me.alias?'Biệt danh công khai · '+esc(data.me.alias):'Đang ẩn danh'} · Chỉnh sửa</summary>
      <p>Biệt danh hiển thị trên bảng xếp hạng và danh sách bạn bè. Để trống để ẩn tên.</p>
      <form id="club-alias"><input aria-label="Biệt danh" maxlength="30" placeholder="Ẩn danh" value="${esc(data.me.alias)}"><button>Lưu</button></form></details>`;
  }
  function peers(){
    return `<p>Chia sẻ mã cá nhân để nhận lời mời. Hai bên cần đồng ý trước khi xem hạng bạn bè.</p>
      <div class="club-code">Mã của bạn <strong>${data.me.code}</strong></div>
      <form id="club-invite"><input aria-label="Mã bạn học" placeholder="Mã bạn học" maxlength="12" required><button>Kết bạn</button></form>
      ${data.friends.map(f=>`<div class="club-row"><span>${esc(f.alias||'Ẩn danh')} · …${f.code.slice(-4)}
        <small>${f.accepted?'Bạn học':f.outgoing?'Đã gửi lời mời':'Muốn kết bạn'}</small></span>
        ${!f.accepted&&!f.outgoing?`<button data-peer="${f.code}" data-act="accept">Đồng ý</button>`:''}
        <button data-peer="${f.code}" data-act="remove">${f.accepted?'Hủy kết bạn':f.outgoing?'Thu hồi':'Từ chối'}</button></div>`).join('')}`;
  }
  function report(){
    const {stats:s,channels:c,me}=data;
    const options=[['off','Chỉ xem trên web'],['email','Email tài khoản'],['telegram','Telegram đã liên kết']];
    return `<h3>Tuần này · ${date(s.start)} – ${date(s.end)}</h3>
      <div class="club-stats">${[[duration(s.seconds),'Thời gian học'],[s.active+'/7','Ngày học'],[s.correct+'/'+s.answered,'Câu đúng / đã làm'],[s.words,'Lượt học từ'],[s.reviews,'Lượt ôn câu sai']].map(([v,n])=>`<div><strong>${v}</strong><small>${n}</small></div>`).join('')}</div>
      <p>Mỗi từ và mỗi câu ôn chỉ được tính một lần mỗi ngày. Tổng kết tuần từ thứ Hai đến Chủ nhật được gửi từ 8 giờ sáng thứ Hai theo giờ Việt Nam nếu bạn đăng ký.</p>
      <form id="club-channel"><select aria-label="Nhận báo cáo tuần">${options.map(([key,label])=>
        `<option value="${key}" ${me.channel===key?'selected':''} ${key!=='off'&&!c[key]?'disabled':''}>${label}${key!=='off'&&!c[key]?' · Chưa hỗ trợ':''}</option>`).join('')}</select>
        <button>Lưu</button></form>
      ${!c.email&&!c.telegram?'<p>Tài khoản chưa có kênh nhận khả dụng. Báo cáo vẫn xem được tại đây.</p>':''}
      ${me.last_sent?`<p>Đã gửi tổng kết tuần kết thúc ngày ${date(me.last_sent)}.</p>`:''}`;
  }
  function draw(notice=''){
    const count=data.friends.filter(f=>!f.outgoing&&!f.accepted).length;
    root().innerHTML=`<div class="club-tabs">${toggle('Xếp hạng','board',tab==='board')}
      ${toggle('Bạn học'+(count?' ('+count+')':''),'peers',tab==='peers')}
      ${toggle('Báo cáo tuần','report',tab==='report')}</div>
      <div id="club-content">${tab==='board'?board():tab==='peers'?peers():report()}</div>
      <p id="club-notice" role="status">${esc(notice)}</p>`;
    for(const [name,field] of [['alias','alias'],['invite','code'],['channel','channel']]){
      const form=el('club-'+name);
      if(form) form.onsubmit=e=>{e.preventDefault();change({action:name,[field]:form.elements[0].value.trim()});};
    }
    for(const b of root().querySelectorAll('[data-peer]')) b.onclick=()=>{
      if(b.textContent==='Hủy kết bạn'&&!confirm('Hủy kết bạn với người học này?')) return;
      change({action:b.dataset.act,code:b.dataset.peer});
    };
    Motion.slide(el('club-content'));
  }
  return {render,reset,load,select,word};
})();

// Absolute deadlines keep the phase accurate when the tab is in the background.
const FocusTimer=(()=>{
  const el=id=>document.getElementById('focus-'+id);
  const initial=()=>({rest:false,remaining:1500000,end:0,started:false});
  let state=initial(),key,timer;
  const length=()=>state.rest?300000:1500000;
  const remaining=()=>state.end?Math.max(0,state.end-Date.now()):state.remaining;
  function store(){
    try{localStorage.setItem(key,JSON.stringify(state));}catch{}
  }
  function close(){if(el('dialog')?.open) el('dialog').close();}
  function restore(){
    close();
    clearInterval(timer);
    state=initial();
    key=currentAuthUser?.id?'mihi_focus_'+currentAuthUser.id:null;
    if(key) {
      try{
        const old=JSON.parse(localStorage.getItem(key));
        if(old && Number.isFinite(old.remaining) && Number.isFinite(old.end)) state=old;
      }catch{}
    }
    sync();
  }
  function sync(){
    clearInterval(timer);
    if(state.end) timer=setInterval(paint,1000);
    paint();
  }
  function paint(){
    if(!el('pill')) return;
    if(state.end && !remaining()){
      clearInterval(timer);
      state={rest:!state.rest,remaining:state.rest?1500000:300000,end:0,started:true};
      store();
    }
    const seconds=Math.ceil(remaining()/1000);
    const time=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    const phase=state.rest?'Nghỉ ngắn':'Tập trung';
    const paused=state.remaining<length() && !state.end;
    const label=state.end?phase+' · '+time:paused?'Tạm dừng · '+time:state.rest?'Đến giờ nghỉ · 5 phút':'Bắt đầu phiên mới';
    el('pill').hidden=!key||!state.started||el('dialog').open;
    el('pill').textContent=label;
    if(el('status')) el('status').textContent=state.started?label:'25 phút học · 5 phút nghỉ';
    if(!el('dialog').open) return;
    el('phase').textContent=phase;
    el('time').textContent=time;
    el('time').closest('.focus-ring').style.setProperty('--done',(100-remaining()/length()*100)+'%');
    el('caption').textContent=state.rest?'Hãy đứng dậy và cho mắt nghỉ ngơi.':'Chọn một bài để học trong 25 phút. Đồng hồ vẫn chạy khi thu nhỏ.';
    el('toggle').textContent=state.end?'Tạm dừng':paused?'Tiếp tục':state.rest?'Bắt đầu nghỉ':'Bắt đầu học';
  }
  function open(){
    if(!requireAuth()) return;
    if(!key) restore();
    el('dialog').onclose=paint;
    el('dialog').showModal();
    paint();
  }
  function toggle(){
    paint();
    if(state.end) {
      state.remaining=remaining();
      state.end=0;
    }else{
      state.started=true;
      state.end=Date.now()+state.remaining;
    }
    store();sync();
  }
  function reset(){state=initial();store();sync();}
  window.addEventListener?.('storage',event=>{if(key && event.key===key) restore();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) paint();});
  return {open,close,toggle,reset,restore,paint,resting:()=>state.rest && !!state.end && remaining()>0};
})();
