const $=id=>document.getElementById(id);
const host=$('ops-body');
const token=localStorage.getItem('mihi_auth_token_v1');
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const message=s=>$('ops-message').textContent=s;
let page='reports',epoch=0,summary,status='open',query='',offset=0,filter='';
const categories={answer:'Đáp án',audio:'Âm thanh / ảnh',translation:'Lời giải',other:'Khác'};
async function api(path,body){
  const current=epoch;
  const res=await fetch('/api/admin/'+path,{method:body?'POST':'GET',cache:'no-store',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(current!==epoch) throw new DOMException('Closed','AbortError');
  if(!res.ok) throw Error(data.error||'Không xử lý được yêu cầu.');
  return data;
}
function run(fn){
  return async e=>{
    e?.preventDefault();
    const control=e?.currentTarget;
    if(control?.tagName==='BUTTON') control.disabled=true;
    message('');
    try{await fn(e);}
    catch(err){if(err.name!=='AbortError') message(err.message);}
    finally{if(control)control.disabled=false;}
  };
}
function each(selector,fn){host.querySelectorAll(selector).forEach(b=>b.onclick=run(()=>fn(b)));}
async function stats(){
  summary=await api('summary');
  $('ops-stats').innerHTML=[[summary.users,'Tài khoản'],[summary.exams,'Đề trong kho'],[summary.reports,'Lỗi chờ xử lý'],[summary.usage,'Lượt AI hôm nay']]
    .map(([n,text])=>`<span><b>${n}</b>${text}</span>`).join('');
}
async function view(key){
  epoch++;page=key;
  host.textContent='Đang tải…';
  for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',b.dataset.page===key);
  await stats();
  document.querySelector('nav').hidden=false;
  await ({reports,users,exams,backup})[key]();
}
let examStart=0,reportStart=0;
const size=20;
function pager(start,total){
  if(!total) return '';
  return `<div class="op-pager"><button data-prev ${start?'':'disabled'}>← Trước</button>
    <small aria-live="polite">${start+1}–${Math.min(start+size,total)} / ${total}</small>
    <button data-next ${start+size>=total?'disabled':''}>Tiếp →</button></div>`;
}
function paginate(start,change){
  each('[data-prev]',()=>change(Math.max(0,start-size)));
  each('[data-next]',()=>change(start+size));
}
async function reports(){
  epoch++;
  const rows=await api('reports?status='+status+'&offset='+reportStart);
  if(!rows.length && reportStart){reportStart=0;return reports();}
  host.innerHTML=`<div class="op-row"><h2>Phản hồi học viên</h2><button id="op-switch">${status==='open'?'Đã xử lý':'Chờ xử lý'} →</button></div>
    ${pager(reportStart,rows[0]?.total)}${rows.map((r,i)=>`<article><div class="op-row"><b>${esc(r.title)} · Câu ${r.num}</b><small>${categories[r.category]} · ${new Date(r.created).toLocaleDateString('vi-VN')}</small></div>
      <p>${esc(r.message)}</p><button data-review="${i}">Kiểm tra câu hỏi</button>
      ${status==='open'?`<button data-done="${i}" class="op-primary">Đánh dấu đã xử lý</button>`:''}</article>`).join('')||'<p>Chưa có phản hồi trong mục này.</p>'}`;
  paginate(reportStart,start=>{reportStart=start;return reports();});
  $('op-switch').onclick=run(()=>{reportStart=0;status=status==='open'?'done':'open';return reports();});
  each('[data-review]',b=>{const r=rows[b.dataset.review];return editor(r.exam,r.num);});
  each('[data-done]',async b=>{await api('reports',{id:rows[b.dataset.done].id});await view(page);});
}
async function users(){
  epoch++;
  const rows=await api('users?q='+encodeURIComponent(query)+'&offset='+offset);
  const total=rows[0]?.total||0;
  host.innerHTML=`<h2>Tài khoản và sử dụng AI</h2>
    <p>Giới hạn theo lượt yêu cầu, đặt 0 để tắt yêu cầu AI mới. Mỗi người vẫn có tối đa 30 lượt mỗi giờ. Nội dung lưu sẵn được xem miễn phí.</p>
    <form id="op-search" class="op-row"><input name="search" placeholder="Tên hoặc tài khoản" aria-label="Tìm học viên" value="${esc(query)}"><button>Tìm</button></form>
    ${rows.map((u,i)=>`<form class="op-row account" data-index="${i}"><div><b>${esc(u.name)}</b><small>@${esc(u.username)} · ${u.used} lượt hôm nay ${u.admin?'· Quản trị viên':''}</small></div>
      <label>Lượt AI/ngày<input name="quota" type="number" min="0" max="1000" value="${u.quota}" required></label>
      <label>Trạng thái<select name="state" ${u.admin?'disabled':''}><option value="active">Hoạt động</option><option value="paused" ${u.suspended?'selected':''}>Tạm khóa</option></select></label>
      <button>Lưu</button></form>`).join('')||'<p>Không có kết quả.</p>'}
    <div class="op-row"><button id="op-prev" ${offset?'':'disabled'}>Trước</button><small>${total} tài khoản</small><button id="op-next" ${offset+15>=total?'disabled':''}>Tiếp</button></div>`;
  $('op-search').onsubmit=run(e=>{query=e.target.elements.search.value;offset=0;return users();});
  $('op-prev').onclick=run(()=>{offset-=15;return users();});
  $('op-next').onclick=run(()=>{offset+=15;return users();});
  for(const form of host.querySelectorAll('.account')) form.onsubmit=run(async()=>{
    const u=rows[form.dataset.index],suspended=form.elements.state.value==='paused';
    if(suspended&&!u.suspended&&!confirm('Tạm khóa @'+u.username+' và đăng xuất các thiết bị?')) return;
    await api('users',{id:u.id,quota:Number(form.elements.quota.value),suspended});
    await users();message('Đã lưu tài khoản.');
  });
}
async function exams(){
  const rows=await api('exams');
  host.innerHTML=`<div class="op-row"><h2>Kho đề</h2><button class="op-primary" id="op-new">＋ Tạo đề Part 5</button></div>
    <input id="op-filter" aria-label="Tìm đề" placeholder="Tìm tên, Part hoặc mã đề…" value="${esc(filter)}"><div id="op-list"></div>`;
  const draw=()=>{
    const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d').trim();
    const term=normalize(filter);
    const all=rows.filter(r=>normalize(r.group+' '+r.title+' '+r.id).includes(term));
    if(examStart>=all.length) examStart=0;
    const matches=all.slice(examStart,examStart+size);
    $('op-list').innerHTML=(pager(examStart,all.length)||'<p>Không tìm thấy đề phù hợp.</p>')+matches.map((r,i)=>`
      <div class="op-row account"><div><b>${esc(r.title)}</b><small>${esc(r.group)} · ${r.id}</small></div>
      ${r.custom?`<button data-meta="${i}">Tên & thời lượng</button><button data-hide="${i}">${r.published?'Ẩn đề':'Đăng lại'}</button>`:''}
      <button data-edit="${i}">Chỉnh câu hỏi</button></div>`).join('');
    paginate(examStart,start=>{examStart=start;draw();});
    each('[data-edit]',b=>editor(matches[b.dataset.edit].id,1));
    each('[data-meta]',b=>{
      const r=matches[b.dataset.meta];
      const form=document.createElement('form');
      form.className='op-row';
      form.innerHTML='<label>Tên đề<input name="title" maxlength="120" required></label><label>Phút<input name="minutes" type="number" min="1" max="120" required></label><button>Lưu</button>';
      form.elements.title.value=r.title;
      form.elements.minutes.value=r.duration;
      b.parentElement.replaceWith(form);
      form.onsubmit=run(async()=>{
        await api('exams',{id:r.id,title:form.elements.title.value,duration:Number(form.elements.minutes.value),published:r.published});
        await exams();message('Đã lưu thông tin đề.');
      });
    });
    each('[data-hide]',async b=>{
      const r=matches[b.dataset.hide];
      await api('exams',{id:r.id,published:!r.published});await exams();
    });
  };
  $('op-filter').oninput=e=>{examStart=0;filter=e.target.value;draw();};
  $('op-new').onclick=create;
  draw();
}
function fields(q,i){
  const choices=q?.choices||Array.from({length:4},(_,j)=>({letter:'ABCD'[j]}));
  return `<fieldset><legend>Câu ${i}</legend>
    <label>Nội dung<textarea name="prompt" rows="3" maxlength="5000" ${!q?'required':''}>${esc(q?.questionText)}</textarea></label>
    <div class="op-options">${choices.map(c=>`<label>${esc(c.letter)}<input name="option" value="${esc(c.text)}" maxlength="1000" ${q&&!c.text?'':'required'}></label>`).join('')}</div>
    <label>Đáp án đúng<select name="answer">${choices.map((c,j)=>`<option value="${j}" ${c.isCorrect?'selected':''}>${esc(c.letter)}</option>`).join('')}</select></label>
    <label>Giải thích tiếng Việt<textarea name="why" rows="3" maxlength="5000">${esc(q?.explanationViHtml)}</textarea></label>
    <details><summary>Âm thanh và hình ảnh</summary>
      <label>Audio HTTPS<input name="audio" value="${esc(q?.audioUrl)}"></label>
      <label>Ảnh HTTPS<input name="image" value="${esc(q?.imageUrl)}"></label></details>
    ${q?'':'<button type="button" data-delete>Bỏ câu này</button>'}</fieldset>`;
}
function read(box){
  const e=box.elements;
  return {questionText:e.prompt.value,options:Array.from(box.querySelectorAll('[name=option]'),o=>o.value),
    answer:Number(e.answer.value),explanationViHtml:e.why.value,audioUrl:e.audio.value,imageUrl:e.image.value};
}

function create(){
  host.innerHTML=`<h2>Tạo đề điền câu · Part 5</h2><p>Nhập từ 1 đến 60 câu. Đề xuất hiện trong mục Luyện tập sau khi đăng.</p>
    <form id="op-form"><label>Tên đề<input name="title" maxlength="120" required></label>
    <label>Số phút<input name="minutes" type="number" min="1" max="120" value="15" required></label>
    <div id="op-items"></div><div class="op-row"><button type="button" id="op-add">＋ Thêm câu</button><button class="op-primary">Đăng đề</button></div></form>`;
  const items=$('op-items');
  const add=()=>{
    if(items.children.length>=60) return;
    items.insertAdjacentHTML('beforeend',fields(null,items.children.length+1));
    const box=items.lastElementChild;
    box.querySelector('button').onclick=()=>{
      if(items.children.length>1){
        box.remove();
        Array.from(items.children).forEach((f,i)=>f.firstChild.textContent='Câu '+(i+1));
      }
    };
  };
  add();$('op-add').onclick=add;
  $('op-form').onsubmit=run(async e=>{
    const e1=e.target.elements,btn=e.target.querySelector('.op-primary');
    btn.disabled=true;
    try{
      await api('exams',{title:e1.title.value,duration:Number(e1.minutes.value),items:Array.from(items.children,read)});
      filter='';await view('exams');message('Đã đăng đề mới.');
    }finally{btn.disabled=false;}
  });
}
async function editor(id,num){
  const data=await api('question/'+id+'/'+num);
  host.innerHTML=`<div class="op-row"><h2>${esc(data.title)}</h2><button id="op-back">← Danh sách</button></div>
    <form id="op-jump" class="op-row"><label>Câu số<input name="num" type="number" min="1" max="${data.count}" value="${num}" required></label>
      <span>/ ${data.count}</span><button>Mở câu</button></form>
    <p>Chỉ chỉnh văn bản thường. Đáp án mới áp dụng cho các lượt chấm tiếp theo. Điểm đã lưu giữ nguyên.</p>
    ${data.passage?`<details><summary>Đoạn đọc chung</summary><p>${esc(data.passage.replace(/<[^>]*>/g,' '))}</p></details>`:''}
    ${data.first===num?`<label>Audio HTTPS dùng chung cho cả nhóm<input id="group-audio" value="${esc(data.audio)}"></label>`:data.first?`<p>Chỉnh audio chung tại câu ${data.first}.</p>`:''}
    <form id="op-form">${fields(data.q,num)}
    <div class="op-row"><button type="button" id="op-reset" ${data.version?'':'disabled'}>Khôi phục bản gốc</button><button class="op-primary">Lưu thay đổi</button></div></form>`;
  $('op-back').onclick=run(()=>view(page));
  $('op-jump').onsubmit=run(e=>editor(id,Number(e.target.elements.num.value)));
  const save=async reset=>{
    if(reset&&!confirm('Khôi phục nội dung và đáp án gốc của câu này?')) return;
    await api('question',{id,num,version:data.version,reset,groupAudio:$('group-audio')?.value,...read(host.querySelector('fieldset'))});
    await editor(id,num);message('Đã lưu câu '+num+'.');
  };
  $('op-form').onsubmit=run(()=>save(false));
  $('op-reset').onclick=run(()=>save(true));
}
function backup(){
  const b=summary.backup;
  host.innerHTML=`<h2>Sao lưu dữ liệu</h2><p>Máy chủ kiểm tra khôi phục trước khi lưu. Tệp trên Render Free có thể mất khi khởi động lại. Hãy tải bản mới nhất về nơi riêng tư.</p>
    <article><b>${b.latest?'Đã xác minh · '+new Date(b.latest).toLocaleString('vi-VN'):'Chưa có bản được xác minh'}</b>
    <p>${b.count} bản trên máy chủ · Không lưu phiên đăng nhập và mã khôi phục.</p>
    <button id="op-copy" class="op-primary">Tạo và kiểm tra bản sao</button> <button id="op-download" ${b.latest?"":"disabled"}>Tải bản đã kiểm tra</button><p>Tệp chứa dữ liệu cá nhân, mật khẩu đã băm và khóa thông báo. Không chia sẻ hoặc đưa lên GitHub.</p></article>`;
  $('op-download').onclick=run(async()=>{
    const res=await fetch('/api/admin/backup/download',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    if(!res.ok || !res.headers.get('content-type')?.includes('application/gzip')) throw Error('Không tải được bản sao. Hãy tạo lại.');
    const link=document.createElement('a');
    link.href=URL.createObjectURL(await res.blob());
    link.download=res.headers.get('content-disposition')?.match(/mihi-[0-9-]+\.json\.gz/)?.[0]||'mihi-backup.json.gz';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  });
  $('op-copy').onclick=run(async()=>{message('Đang sao lưu và kiểm tra…');await api('backup',{});await view(page);message('Đã kiểm tra khôi phục thành công.');});
}
for(const b of document.querySelectorAll('nav button')) b.onclick=run(()=>view(b.dataset.page));
window.addEventListener('storage',e=>{if(!e.key||e.key==='mihi_auth_token_v1') location.replace('/');});
run(()=>view(page))();
