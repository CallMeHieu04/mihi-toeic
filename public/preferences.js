const Preferences=(()=>{
  const pages=[
    ['account','user-round','Hồ sơ'],
    ['security','shield-check','Bảo mật'],
    ['study','book-open','Học tập'],
    ['alerts','bell','Nhắc học']
  ];
  let page='account';
  const el=id=>document.getElementById(id);
  const icons=()=>window.lucide?.createIcons();
  function leave(){
    page='account';
    el('view-settings')?.replaceChildren();
  }
  let direction=0;
  function select(id){
    direction=pages.findIndex(([key])=>key===id)-pages.findIndex(([key])=>key===page);
    page=id;
  }
  function header(){
    return `<div class="pref-top"><h1>Cài đặt</h1><button class="pref-action" onclick="showView('home')">Về trang chủ</button></div>
      <div class="pref-layout"><nav aria-label="Mục cài đặt" class="pref-nav">${pages.map(([id,icon,name])=>`
        <button data-tab="${id}" onclick="Preferences.select('${id}');renderSettingsView()" aria-pressed="${page===id}"><i data-lucide="${icon}"></i>${name}</button>`).join('')}</nav>`;
  }
  async function request(path,body) {
    const token=getAuthToken();
    const response=await fetch('/api/'+path,{method:body?'POST':'GET',cache:'no-store',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if(token!==getAuthToken() || response.status===401) throw Error('Hãy đăng nhập lại.');
    if(!response.ok) throw Error(data.error||'Không thể xử lý yêu cầu. Hãy thử lại sau.');
    return data;
  }
  function note(box,message,error=false) {
    const line=box.querySelector('[role=status]');
    line.textContent=message;
    line.className=error?'pref-error':'pref-ok';
  }
  async function security(host) {
    host.innerHTML='<section class="pref-card">Đang tải tùy chọn khôi phục…</section>';
    let state;
    try{state=await request('auth/recovery-options');}
    catch{host.textContent='Không tải được tùy chọn khôi phục. Hãy mở lại Bảo mật.';return;}
    if(!host.isConnected) return;
    if(!state.password){
      host.innerHTML='<section class="pref-card"><h2>Khôi phục tài khoản</h2><p>Đăng nhập bằng Google hoặc tạo mật khẩu ở trên để dùng mã dự phòng.</p></section>';return;
    }
    host.innerHTML=`<section class="pref-card"><div class="pref-row"><h2>Mã dự phòng</h2>
      <span class="pref-pill" data-on="${state.backup}">${state.backup?'Đã tạo':'Chưa tạo'}</span></div>
      <p>Dùng một lần tại mục Quên mật khẩu. Mã sẽ hết hiệu lực khi bạn đổi mật khẩu hoặc tạo mã mới.</p>
      <form><label class="pref-field">Xác nhận mật khẩu hiện tại<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="pref-primary">${state.backup?'Thay mã cũ bằng mã mới':'Tạo mã dự phòng'}</button></form>
      <p role="status"></p>
      <div class="pref-secret" hidden><strong>Lưu mã ở nơi riêng tư. Bạn chỉ xem được một lần.</strong>
        <code></code><button class="pref-action" type="button">Đã lưu, ẩn mã</button></div>
      <div class="pref-row"><div>Khôi phục bằng email<p>${!state.mail?'Máy chủ chưa bật gửi thư.':state.testOnly?'Đang thử nghiệm, chỉ gửi đến email của chủ tài khoản Resend.':currentAuthUser?.email?'Liên kết có hiệu lực 15 phút.':'Tài khoản chưa có email.'}</p></div></div></section>`;
    const form=host.querySelector('form');
    form.onsubmit=async e=>{
      e.preventDefault();
      const submit=form.querySelector('button');
      submit.disabled=true;
      try {
        const data=await request('auth/backup-code',{password:form.elements.password.value});
        if(!host.isConnected) return;
        form.hidden=true;
        const secret=host.querySelector('.pref-secret');
        const pill=host.querySelector('.pref-pill');
        pill.dataset.on='true';pill.textContent='Đã tạo';
        note(host,'');
        secret.hidden=false;
        secret.querySelector('code').textContent=data.code;
        secret.querySelector('button').onclick=()=>security(host);
      } catch(err){note(host,err.message,true);}
      finally{form.reset();submit.disabled=false;}
    };
  }
  const slots=[['morning','Buổi sáng','Ôn từ và xem nhiệm vụ'],['evening','Buổi tối','Nhắc khi chưa đủ thời gian giữ chuỗi'],['nightTarget','Cuối ngày','Nhắc khi chưa đạt mục tiêu lộ trình']];
  function toggle(key,label,desc,on){
    return `<label class="pref-switch"><span>${label}<small>${desc}</small></span>
      <input name="${key}" type="checkbox" ${on?'checked':''}></label>`;
  }
  function schedule(settings,bot) {
    return `${toggle('enabled',bot?'Nhận qua Telegram':'Nhắc trên thiết bị này','Theo giờ Việt Nam',settings.enabled)}
      <div class="pref-times">${slots.slice(0,bot?3:2).map(([id,title,hint])=>`<div>
        ${toggle(id+'Enabled',title,hint,settings[id+'Enabled'])}
        <input type="time" aria-label="Giờ ${title.toLowerCase()}" name="${id}Time" required value="${escapeAnswer(settings[id+'Time'])}" ${id==='morning'?'max="11:59"':'min="12:00"'}></div>`).join('')}</div>`;
  }
  function bindSchedule(form){
    const fields=form.elements;
    function update(){
      for(const [key] of slots) if(fields[key+'Time']){
        fields[key+'Enabled'].disabled=!fields.enabled.checked;
        fields[key+'Time'].disabled=!fields.enabled.checked||!fields[key+'Enabled'].checked;
      }
    }
    form.onchange=update;
    update();
    return ()=>{
      const values={enabled:fields.enabled.checked};
      for(const [key] of slots) if(fields[key+'Time']){
        values[key+'Enabled']=fields[key+'Enabled'].checked;
        if(fields[key+'Time'].value) values[key+'Time']=fields[key+'Time'].value;
      }
      return values;
    };
  }
  function browserAlerts(host) {
    const permission=window.Notification?.permission;
    const settings=getReminderSettings();
    host.innerHTML=`<form class="pref-card"><div class="pref-row"><h2>Thông báo trình duyệt</h2>
      <span class="pref-pill" data-on="${permission==='granted'}">${permission==='granted'?'Đã cho phép':permission==='denied'?'Đang chặn':permission?'Chưa cấp quyền':'Chưa hỗ trợ'}</span></div>
      ${schedule(settings,false)}
      <div class="pref-actions"><button class="pref-primary">Lưu lịch nhắc</button><button type="button" class="pref-action" id="webpush-test-btn">Gửi thử</button></div>
      <p role="status"></p></form>`;
    const form=host.querySelector('form'), read=bindSchedule(form);
    form.querySelector('[type=button]').onclick=async()=>{
      await testWebPushFromUI();
      const pill=form.querySelector('.pref-pill'), permission=window.Notification?.permission;
      if(permission==='granted'||permission==='denied'){
        pill.dataset.on=String(permission==='granted');
        pill.textContent=permission==='granted'?'Đã cho phép':'Đang chặn';
      }
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      const values=read();
      const button=form.querySelector('.pref-primary');
      button.disabled=true;
      try {
        if(values.enabled && (!window.Notification || (Notification.permission!=='granted' && await Notification.requestPermission()!=='granted'))){
          note(host,'Hãy cho phép thông báo trong cài đặt trình duyệt.',true);return;
        }
        saveReminderSettings({...getReminderSettings(),...values});
        updateReminderBellUI();
        const result=await updatePushPreferences();
        if(!host.isConnected) return;
        browserAlerts(host);
        if(!values.enabled && result===false) return note(host,'Đã tắt trên máy, chưa đồng bộ được với máy chủ. Hãy thử lại khi có mạng.',true);
        note(host,!values.enabled?'Đã tắt lịch nhắc trên máy này.':result?'Đã lưu lịch nhắc cho thiết bị này.':'Đã lưu trên máy. Chưa đăng ký được Web Push, hãy mở trang để nhận nhắc học.',values.enabled&&!result);
      }catch{note(host,'Chưa lưu được lịch. Vui lòng thử lại.',true);}
      finally{button.disabled=false;}
    };
  }
  async function telegram(host,user,state) {
    const owner=user.username==='hieumihi04';
    if(!state) {
      host.textContent='Đang tải lịch Telegram…';
      try {state=await request('telegram/me');}
      catch {
        host.innerHTML='<section class="pref-card"><p>Không tải được lịch Telegram.</p><button class="pref-action">Thử lại</button></section>';
        host.querySelector('button').onclick=()=>telegram(host,user);
        return;
      }
    }
    if(!host.isConnected) return;
    const linked=state.linked;
    const hint=linked?'Đã liên kết '+escapeAnswer(state.hint):'Chưa liên kết';
    const until=state.until>Date.now()?new Date(state.until).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'}):'';
    host.innerHTML=`<section class="pref-card tg-card">
      <div class="pref-row tg-head">
        <div class="tg-name"><span><i data-lucide="send" aria-hidden="true"></i></span><h2>Telegram</h2></div>
        <span class="pref-pill" data-on="${linked}">${hint}</span>
      </div>
      ${!state.ready?`<p class="tg-warning">${owner?'Cần cấu hình token và webhook trên máy chủ để nhận lệnh.':'Bot chưa sẵn sàng nhận lệnh. Vui lòng thử lại sau.'}</p>`:''}
      ${linked?`
        <div class="tg-goal"><div><strong>${escapeAnswer(String(state.goal))} phút mỗi ngày</strong><small>Mục tiêu TOEIC ${escapeAnswer(String(state.target))} · Theo lộ trình</small></div>
          <button type="button" class="pref-action" data-goal>Đổi mục tiêu</button></div>
        ${until?`<p>Đã hoãn lời nhắc đến ${until} theo giờ Việt Nam.</p>`:''}
        <form>${schedule(state,true)}
          <p>Bot gộp các lời nhắc trùng giờ. Khi nhận tin, bạn có thể hoãn 15 hoặc 30 phút.</p>
          <div class="pref-actions"><button class="pref-primary">Lưu lịch Telegram</button>
            <button type="button" class="pref-action" data-action="test">Gửi thử</button></div>
        </form>
        <details><summary>Quản lý liên kết</summary>
          <p>Để nhận báo cáo tuần, chọn Telegram trong mục Báo cáo tuần. Ngắt liên kết sẽ dừng cả lời nhắc và báo cáo qua Telegram. Tiến độ học được giữ nguyên.</p>
          <button type="button" class="pref-signout" data-action="unlink">Ngắt liên kết</button>
        </details>`:`
        <p>Nhận lịch ôn từ, nhắc giữ chuỗi và xem tiến độ học trong cuộc trò chuyện riêng.</p>
        <ol class="tg-steps"><li>Tạo liên kết và mở bot trên Telegram.</li><li>Nhấn Start để nhận mã 6 số.</li><li>Quay lại đây và nhập mã xác nhận.</li></ol>
        <div class="pref-actions"><button class="pref-primary" data-action="connect" ${state.ready?'':'disabled'}>Liên kết Telegram</button></div>
        <form class="tg-code" hidden>
          <a class="pref-primary" target="_blank" rel="noopener noreferrer">Mở bot Telegram ↗</a>
          <p>Liên kết và mã chỉ dùng một lần, có hiệu lực 10 phút. Không chia sẻ với người khác.</p>
          <label class="pref-field">Mã từ bot<input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="000000"></label>
          <button class="pref-primary">Xác nhận liên kết</button>
        </form>`}
      ${owner?'<button type="button" class="tg-check" data-action="check">Kiểm tra kết nối bot</button>':''}
      <div class="tg-preview"><button type="button" class="pref-action" data-action="preview">Xem trước lời nhắc buổi sáng</button>
        <p>Dựa trên tiến độ hiện tại của bạn. Nhiệm vụ sẽ cập nhật khi đến giờ nhắc.</p>
        <pre hidden aria-label="Nội dung thông báo mẫu" tabindex="0"></pre></div>
      <details class="tg-classroom"><summary>Học TOEIC ngay trong Telegram</summary>
        <p>Gõ lệnh trong chat riêng với bot sau khi liên kết tài khoản.</p>
        <div class="tg-commands">
          <span><code>/today</code> Nhiệm vụ hôm nay</span><span><code>/quiz</code> Trắc nghiệm A/B/C/D</span>
          <span><code>/review</code> Ôn câu sai đến hạn</span><span><code>/vocab</code> 5 từ mỗi ngày</span>
          <span><code>/score</code> Bài thi gần nhất</span><span><code>/progress</code> Tiến độ học</span>
          <span><code>/weak</code> Part cần tập trung</span><span><code>/plan</code> Lộ trình cá nhân</span>
          <span><code>/ai câu hỏi</code> Hỏi gia sư TOEIC</span><span><code>/settings</code> Cài đặt nhắc học</span>
        </div>
        <p>Câu luyện trong chat được thống kê riêng. Câu trả lời sai xuất hiện trong sổ tay trên web. Gia sư dùng chung hạn mức AI của tài khoản.</p>
      </details>
      <p role="status" aria-live="polite"></p>
    </section>`;
    icons();
    const form=host.querySelector('form');
    const read=linked?bindSchedule(form):null;
    if(linked) host.querySelector('[data-goal]').onclick=()=>switchTab('learning-path',true);
    let busy=false;
    async function run(action){
      if(busy || (action==='unlink'&&!confirm('Ngắt liên kết Telegram và dừng báo cáo qua bot?'))) return;
      busy=true;
      const controls=[...host.querySelectorAll('button:enabled')];
      controls.forEach(b=>b.disabled=true);
      note(host,'Đang xử lý…');
      try{
        if(action==='check'){
          const data=await request('telegram/status?verify=1');
          note(host,data.message,!data.botValid);
          return;
        }
        const data=await request('telegram/me',{action,...(action==='save'?read():action==='confirm'?{code:form.elements.code.value}:{})});
        if(!host.isConnected)return;
        if(action==='preview'){
          const box=host.querySelector('.tg-preview pre');
          box.textContent=data.preview;box.hidden=false;
          note(host,'Đây là bản xem trước.');
        }else if(action==='connect'){
          form.hidden=false;
          const link=form.querySelector('a');
          link.href=data.url;
          const button=host.querySelector('[data-action=connect]');
          button.textContent='Tạo liên kết mới';
          button.className='pref-action';
          link.focus();
          note(host,'Đã tạo liên kết. Mở bot và nhấn Start để tiếp tục.');
        }else if(action==='test') note(host,'Đã gửi tin thử đến cuộc trò chuyện đã liên kết.');
        else{
          await telegram(host,user,data);
          note(host,action==='unlink'?'Đã ngắt liên kết.':action==='confirm'?'Liên kết thành công. Kiểm tra giờ nhắc bên dưới.':'Đã lưu lịch Telegram.');
        }
      }catch(err){if(host.isConnected)note(host,err.message,true);}
      finally{busy=false;controls.forEach(b=>b.disabled=false);}
    }
    form.onsubmit=e=>{e.preventDefault();run(linked?'save':'confirm');};
    for(const btn of host.querySelectorAll('[data-action]')) btn.onclick=()=>run(btn.dataset.action);
  }
  function mount(container,user) {
    for(const panel of container.querySelectorAll('[data-page]')) panel.hidden=panel.dataset.page!==page;
    if (direction) Motion.slide(container.querySelector('[data-page="'+page+'"]'),direction);
    direction=0;
    if(page==='security') security(el('backup-panel'));
    if(page==='study'){
      const line=el('tutor-state');
      const probe=el('tutor-probe');
      request('tutor').then(d=>{
        line.textContent=d.enabled?'Đã cấu hình '+(d.providers?.join(' → ')||'AI'):'Tra cứu tại máy';
        if(d.enabled && user.username==='hieumihi04') probe.hidden=false;
      }).catch(()=>line.textContent='Chưa kết nối');
      const test=probe.querySelector('button');
      test.onclick=async()=>{
        test.disabled=true;
        note(probe,'Đang kiểm tra…');
        try {
          const data=await request('tutor',{probe:true});
          note(probe,'Đã nhận phản hồi từ '+(data.provider||'AI')+'. Dạng quá khứ của “go” theo gia sư là “'+data.answer+'”.');
        } catch(err) {note(probe,err.message,true);}
        finally{test.disabled=false;}
      };
    }
    if(page==='alerts'){
      const panel=container.querySelector('[data-page="alerts"]');
      panel.innerHTML='<div id="device-prefs"></div><div id="bot-prefs"></div>';
      browserAlerts(el('device-prefs'));
      telegram(el('bot-prefs'),user);
    }
    icons();
  }
  return {select,leave,mount,header};
})();
