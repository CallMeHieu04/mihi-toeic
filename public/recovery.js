const Recovery = (() => {
  let resetToken;
  if (typeof location !== 'undefined' && location.hash.startsWith('#reset=')) {
    resetToken = location.hash.slice(7);
    history.replaceState(null, '', location.pathname + location.search);
    document.addEventListener('DOMContentLoaded', () => open(true));
  }
  function open(reset = false) {
    const prev = document.getElementById('auth-login-id')?.value || '';
    closeModal('auth-modal');
    closeModal('recovery-modal');
    const panel = document.createElement('div');
    panel.id = 'recovery-modal';
    panel.innerHTML=`<form role="dialog" aria-modal="true" aria-labelledby="recover-heading">
      <h2 id="recover-heading">${reset?'Đặt mật khẩu mới':'Khôi phục tài khoản'}</h2>
      ${reset?'':`<div class="pref-nav"><button type="button" data-mode="backup">Mã dự phòng</button><button type="button" data-mode="email">Email</button></div>`}
      <div id="recovery-fields"></div>
      <p role="status"></p>
      <button class="pref-primary" type="submit" disabled>Đang tải…</button>
      <button type="button" class="pref-back">Quay lại đăng nhập</button>
    </form>`;
    document.body.appendChild(panel);
    const form=panel.querySelector('form'), status=form.querySelector('[role=status]');
    const submit=form.querySelector('[type=submit]'), fields=form.querySelector('#recovery-fields');
    const tabs=form.querySelectorAll('[data-mode]');
    let mail=null,testOnly=false,mode,waiting=false,nextMail=0;
    function back(){
      resetToken=null;
      panel.remove();
      openAuthModal();
    }
    form.querySelector('.pref-back').onclick=back;
    form.onkeydown=e=>{if(e.key==='Escape')back();};
    function choose(next){
      if(waiting) return;
      mode=next;
      status.textContent='';
      for(const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode));
      const email=mode==='email';
      submit.hidden=email && !mail;
      submit.disabled=submit.hidden || (email && Date.now()<nextMail);
      submit.textContent=email?'Gửi liên kết khôi phục':'Lưu mật khẩu mới';
      if(email) {
        fields.innerHTML=mail?`<p>${testOnly?'Chế độ thử chỉ gửi đến email của chủ tài khoản Resend. Các tài khoản khác vui lòng dùng mã dự phòng hoặc Google.':'Liên kết có hiệu lực trong 15 phút. Nếu đã dùng Google, hãy đăng nhập bằng Google.'}</p>
          <label class="pref-field">Email đã đăng ký<input type="email" name="email" autocomplete="email" maxlength="254" required></label>`:
          '<p>Máy chủ chưa bật gửi thư. Hãy dùng mã dự phòng đã lưu, đăng nhập bằng Google nếu đã liên kết hoặc liên hệ quản trị viên.</p>';
        if(form.elements.email && prev.includes('@')) form.elements.email.value=prev;
      }else{
        fields.innerHTML=`${mode==='backup'?`<p>Nhập mã dùng một lần đã lưu trong Cài đặt → Bảo mật. Nếu không có mã, chọn Email để xem cách khác.</p>
          <label class="pref-field">Mã dự phòng<input type="password" name="backup" autocomplete="one-time-code" placeholder="8 nhóm, mỗi nhóm 4 ký tự" required maxlength="48"></label>`:'<p>Liên kết chỉ dùng được một lần.</p>'}
          <label class="pref-field">Mật khẩu mới<input type="password" name="password" autocomplete="new-password" placeholder="Từ 8 đến 128 ký tự" minlength="8" maxlength="128" required></label>
          <label class="pref-field">Xác nhận mật khẩu<input type="password" name="repeat" autocomplete="new-password" required></label>
          <p>Sau khi đổi mật khẩu, mọi thiết bị sẽ đăng xuất.</p>`;
      }
      (fields.querySelector('input')||form.querySelector('.pref-back')).focus();
    }
    if(reset) choose('link');
    else{
      for(const tab of tabs) tab.onclick=()=>choose(tab.dataset.mode);
      fetch('/api/auth/recovery-options',{cache:'no-store'}).then(r=>r.json()).then(data=>{
        mail=data.mail;
        testOnly=data.testOnly;
        if(panel.isConnected && (!mode||mode==='email')) choose(mode|| (mail?'email':'backup'));
      }).catch(()=>{if(!mode) choose('backup');});
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      if(waiting||submit.disabled||submit.hidden) return;
      const email=mode==='email';
      status.className='pref-error';
      if(!email && form.elements.password.value!==form.elements.repeat.value){
        status.textContent='Hai mật khẩu chưa khớp.';return;
      }
      const payload=email?{email:form.elements.email.value.trim()}:{
        newPassword:form.elements.password.value,...(mode==='link'?{token:resetToken}:{backup:form.elements.backup.value})
      };
      waiting=submit.disabled=true;
      status.textContent='Đang xử lý…';
      try{
        const response=await fetch('/api/auth/'+(email?'forgot-password':'reset-password'),{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
        });
        const data=await response.json();
        if(!response.ok) throw Error(data.error);
        if(!email){
          resetToken=null;
          panel.remove();
          setAuthSession('',null);
          showView('home');
          openAuthModal('login','Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.');
          return;
        }
        status.className='pref-ok';
        status.textContent='Nếu email khớp tài khoản, hãy kiểm tra hộp thư và thư rác. Có thể yêu cầu lại sau một phút.';
        nextMail=Date.now()+60000;
        setTimeout(()=>{if(mode==='email'&&!waiting)submit.disabled=false;},60000);
      }catch(e){status.textContent=e.message||'Không kết nối được với máy chủ.';}
      finally{waiting=false;submit.disabled=email && Date.now()<nextMail;}
    };
  }
  return {open};
})();
