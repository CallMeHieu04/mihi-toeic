const Portal=(()=>{
  const el=id=>document.getElementById(id);
  let prompt;
  window.addEventListener?.('beforeinstallprompt',event=>{
    event.preventDefault();
    prompt=event;
  });
  window.addEventListener?.('appinstalled',()=>{
    prompt=null;
    if(el('install-help')) el('install-help').textContent='Đã cài MiHi TOEIC.';
  });
  async function install(){
    const help=el('install-help');
    if(matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
      help.textContent='Bạn đang sử dụng ứng dụng MiHi TOEIC.';return;
    }
    if(!prompt){
      help.textContent='Trong trình duyệt, mở menu và chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính. Trên iPhone, dùng Chia sẻ trong Safari. Cần HTTPS hoặc localhost.';
      return;
    }
    const event=prompt;prompt=null;
    await event.prompt();
    help.textContent=(await event.userChoice).outcome==='accepted'?'Đang cài đặt…':'Đã hủy cài đặt.';
  }
  async function profile(){
    const host=el('profile-progress');
    if(!host||host.closest('[hidden]')) return;
    const token=getAuthToken();
    host.textContent='Đang đọc thành tích…';
    try {
      const res=await fetch('/api/learning?dashboard=1',{headers:{Authorization:'Bearer '+token}});
      const data=await res.json();
      if(!host.isConnected || token!==getAuthToken()) return;
      const a=data.achievements,goal=data.goal;
      const {badges,count,xp}=Dashboard.rewards(a,Math.floor(a.seconds/60),a.best);
      host.innerHTML=`<h2>Tiến độ cá nhân</h2><div class="op-stats">
        <span><b>${goal.target}</b>Mục tiêu</span><span><b>${goal.examDate?goal.examDate.split('-').reverse().join('/'):'Chưa đặt'}</b>Ngày thi</span>
        <span><b>${xp} XP</b>Cấp ${1+Math.floor(xp/500)}</span><span><b>${count}/${badges.length}</b>Huy hiệu</span></div>
        <button class="pref-action" onclick="switchTab('learning-path',true)">Sửa mục tiêu</button>
        <button class="pref-action" onclick="showView('dashboard')">Xem thành tích</button>`;
    }catch{host.textContent='Chưa tải được tiến độ.';}
  }
  function issueButton(id,q){
    const exam=q.source||id,num=q.sourceNum||q.questionNumber;
    if(!/^[a-f0-9]{24}$/i.test(exam)||!Number.isInteger(num)) return '';
    return `<button type="button" class="op-issue" onclick="Portal.report('${exam}',${num},${Number(q.questionNumber)})">Báo lỗi câu hỏi</button>`;
  }
  function report(exam,num,display){
    const dialog=el('issue-dialog'),form=el('issue-form'),line=form.querySelector('p'),submit=form.querySelector('.op-primary');
    const token=getAuthToken();
    form.reset();line.textContent='';submit.disabled=false;
    el('issue-title').textContent='Báo lỗi câu '+display;
    dialog.showModal();
    const handle=async e=>{
      e.preventDefault();
      const message=form.elements.message.value.trim();
      if(!message){line.textContent='Hãy mô tả lỗi.';return;}
      submit.disabled=true;
      try{
        const res=await fetch('/api/reports',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({exam,num,category:form.elements.category.value,message})});
        if(!res.ok) throw Error();
        const data=await res.json();
        if(form.onsubmit===handle) line.textContent=data.duplicate?'Câu này đã được bạn báo lỗi và đang chờ xử lý.':'Đã gửi cho quản trị viên. Cảm ơn bạn!';
      }catch{if(form.onsubmit===handle){submit.disabled=false;line.textContent='Chưa gửi được. Hãy thử lại.';}}
    };
    form.onsubmit=handle;
  }
  async function published(){
    const host=el('published-sets');
    if(!host) return;
    try {
      const sets=await (await fetch('/api/published')).json();
      host.hidden=!sets.length;
      host.innerHTML='<h2>Bài luyện do MiHi biên soạn</h2><div></div>';
      for(const item of sets){
        const btn=document.createElement('button');
        btn.textContent=item.title+' · '+item.count+' câu · '+item.duration+' phút →';
        btn.onclick=()=>startTest(item.id,item.title,true);
        host.lastChild.append(btn);
      }
    }catch{host.hidden=true;}
  }
  return {install,profile,issueButton,report,published};
})();
