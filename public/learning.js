const Learning = (() => {
  const titles = ['','Mô tả tranh','Hỏi đáp','Hội thoại','Bài nói ngắn','Hoàn thành câu','Hoàn thành đoạn','Đọc hiểu'];
  const tips = ['','Tìm chủ thể, hành động và vị trí trong tranh trước khi nghe.',
    'Nghe từ để hỏi đầu câu và chú ý các câu trả lời gián tiếp.',
    'Đọc trước ba câu hỏi và ghi lại vai trò của từng người nói.',
    'Xác định mục đích bài nói rồi nghe các mốc thời gian và con số.',
    'Xác định từ loại cần điền trước khi so sánh các đáp án.',
    'Đọc câu trước và sau chỗ trống để kiểm tra mạch ý.',
    'Đọc câu hỏi trước, sau đó tìm bằng chứng trong từng đoạn văn.'];
  const primary = 'bg-[#5648ee] hover:bg-indigo-700 text-white rounded-xl px-4 py-2.5 font-bold text-sm transition';
  const link = 'font-bold text-indigo-600 text-sm hover:underline';
  const card = 'bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-sm';
  const panel = mini => document.getElementById(mini?'learning-dashboard':'tab-learning-path');
  const date = s => s.slice(5).split('-').reverse().join('/');
  let current, ticket=0;
  function reset() {
    ticket++;
    current=null;
    Dashboard.reset();
    for (const mini of [true,false]) panel(mini)?.replaceChildren();
  }
  async function load(mini=false, goal=null) {
    const box=panel(mini), token=getAuthToken(), id=++ticket;
    if (!box) return;
    if (!token) {
      box.innerHTML=`<div class="${card} text-center"><h2 class="text-xl font-black mb-3">Lộ trình học cá nhân</h2>
        <p class="text-slate-500 mb-4">Đăng nhập để đặt mục tiêu, xem điểm yếu và nhận bài luyện mỗi ngày.</p>
        <button class="${primary}" onclick="openAuthModal()">Đăng nhập</button></div>`;
      return;
    }
    if (!goal) box.innerHTML='<p class="text-sm text-slate-500 p-5">Đang cập nhật lộ trình…</p>';
    try {
      const res=await fetch(mini?'/api/learning?dashboard=1':'/api/learning',{method:goal?'POST':'GET',cache:'no-store',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:goal?JSON.stringify(goal):undefined});
      const data=await res.json();
      if (id!==ticket || token!==getAuthToken()) return;
      if (!res.ok) throw Error(data.error);
      if (mini) {
        Dashboard.render(data);
        return;
      }
      current=data;
      draw(0,!!goal);
    } catch(e) {
      if (id!==ticket || token!==getAuthToken()) return;
      box.innerHTML=`<div class="${card}">Chưa cập nhật được lộ trình. <button class="${link}" onclick="Learning.load(${mini})">Thử lại</button></div>`;
    }
  }
  function headline(d) {
    if (d.weak.length) return 'Ưu tiên '+d.weak.slice(0,2).map(n=>'Part '+n).join(' và ');
    return d.parts.every(p=>p.answered>=5)?'Cả 7 Part đều đạt ngưỡng luyện tập':'Làm thêm bài để đánh giá từng Part';
  }
  function save(form) {
    form.querySelector('button').disabled=true;
    load(false,{target:Number(form.elements.points.value),minutes:Number(form.elements.minutes.value),examDate:form.elements.examDate.value});
  }
  function launch(day,index) {
    const task=current.plan[day].tasks[index];
    startTest(task.id,task.name,true);
  }
  async function words() {
    await loadWrongVocab();
    startWrongVocabReview('quiz',true);
  }
  function draw(index,saved=false) {
    const d=current, g=d.goal, selected=d.plan[index];
    const measured=d.parts.filter(p=>p.answered>=5).length;
    const score=d.latest;
    const focus=d.weak[0];
    const days=['CN','T2','T3','T4','T5','T6','T7'];
    const pct=Math.min(100,100*d.minutes/g.minutes);
    panel(false).innerHTML=`<div class="max-w-6xl mx-auto space-y-5 pb-12">
      <div class="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-indigo-700 to-violet-600 text-white shadow-lg">
        <div class="flex flex-wrap gap-6 justify-between items-center">
          <div><p class="text-xs uppercase font-bold tracking-widest text-indigo-100">Lộ trình cá nhân · ${date(d.today)}</p>
          <h2 class="text-2xl sm:text-3xl font-black mt-2">${d.configured?'Mục tiêu':'Gợi ý mục tiêu'} TOEIC ${g.target}</h2>
          <p class="mt-2 text-sm text-indigo-100">${score?`${score.kind==='mini'?'Mini':'Full'} Test ngày ${date(score.day)} · ${score.score} điểm ước tính · ${score.score>=g.target?'Đã đạt mục tiêu':'Còn '+(g.target-score.score)+' điểm'}`:'Hoàn thành một đề thi thử để có điểm tham chiếu.'}</p></div>
          <form class="flex flex-wrap items-end gap-3" onsubmit="event.preventDefault(); Learning.save(this)">
            <label class="text-xs font-bold">Điểm mục tiêu<input class="block mt-1 text-slate-900 bg-white rounded-xl w-28 px-3 py-2.5 text-sm" type="number" name="points" required min="10" max="990" step="5" value="${g.target}"></label>
            <label class="text-xs font-bold">Mỗi ngày<select class="block mt-1 text-slate-900 bg-white rounded-xl px-3 py-2.5 text-sm" name="minutes">
              ${[15,30,45,60].map(n=>`<option value="${n}" ${n===g.minutes?'selected':''}>${n} phút</option>`).join('')}</select></label>
            <label class="text-xs font-bold">Ngày thi<input type="date" class="block mt-1 text-slate-900 bg-white rounded-xl px-3 py-2.5 text-sm" name="examDate" min="${Study.vnDate(Date.now()+86400000)}" value="${g.examDate>d.today?escapeAnswer(g.examDate):''}"></label>
            <button class="rounded-xl px-4 py-2.5 text-sm font-extrabold goal-save">Lưu mục tiêu</button>
          </form>
        </div>
        <div class="mt-6 flex justify-between text-xs font-bold"><span>Thời gian học hôm nay</span><span>${d.minutes} / ${g.minutes} phút</span></div>
        <div class="h-2 rounded-full bg-white/20 mt-2 overflow-hidden"><div class="h-full rounded-full bg-amber-300" style="width:${pct}%"></div></div>
        <p role="status" class="mt-2 text-xs text-indigo-100">${saved?'Đã lưu mục tiêu. ':''}Thời lượng này không thay đổi điều kiện giữ chuỗi ngày học.</p>
      </div>
      <div id="ai-plan"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section class="${card} min-w-0">
          <h2 class="text-xl font-black text-slate-900">Kế hoạch 7 ngày</h2>
          <p class="text-xs text-slate-500 mt-2">Mỗi 15 phút tương ứng một bài gợi ý. Lịch các ngày tới cập nhật theo kết quả mới.</p>
          <div class="grid grid-cols-7 gap-1 my-5">${d.plan.map((p,i)=>`<button class="rounded-xl py-3 text-xs font-bold ${index===i?'text-white bg-[#5648ee]':'bg-slate-50 text-slate-600 hover:bg-indigo-50'}" aria-pressed="${i===index}" onclick="Learning.draw(${i})">${i?days[new Date(p.date).getUTCDay()]:'Nay'}<span class="block mt-1 text-[11px]">${date(p.date)}</span></button>`).join('')}</div>
          <h3 class="font-bold text-slate-900 mb-2">${index?'Dự kiến ngày '+date(selected.date):'Nhiệm vụ hôm nay'}</h3>
          ${selected.tasks.map((t,i)=>`<div class="py-4 border-b border-slate-100 flex items-center gap-3 justify-between">
            <div><div class="font-extrabold text-sm text-slate-900">Part ${t.part} · ${titles[t.part]}</div>
            <div class="text-xs text-slate-500 mt-1">${escapeAnswer(t.name)}</div>
            <div class="mt-2 text-xs font-bold text-indigo-600">${index?'Mục tiêu '+t.count+' câu':t.completed===t.count?'✓ Đã hoàn thành':t.completed+'/'+t.count+' câu đã trả lời'}</div></div>
            <button class="${primary} shrink-0" onclick="Learning.launch(${index},${i})">${t.completed===t.count?'Làm thêm':'Luyện ngay'}</button></div>`).join('')}
          <p class="mt-3 text-xs text-slate-500">Tính các câu đã trả lời trong bài nộp cùng Part hôm nay. Bạn có thể làm nhiều hơn mục tiêu.</p>
          <div class="bg-indigo-50 rounded-2xl mt-5 p-4"><h3 class="text-sm font-black text-indigo-800 mb-2">Ôn tập đến hạn ${index?date(selected.date):'hôm nay'}</h3>
            ${index ? `<p class="text-sm text-indigo-800">${selected.due} câu trong sổ tay · ${selected.reviewWords} từ vựng</p>` : `<div class="flex flex-wrap gap-3">
              <button class="${link}" onclick="Notebook.open('${d.due?'due':'active'}')">${d.due?d.due+' câu đến hạn':'Mở sổ tay câu sai'} →</button>
              <button class="${link}" onclick="${d.reviewWords?'Learning.words()':"switchTab('vocabulary',true)"}">${d.reviewWords?d.reviewWords+' từ đến hạn':'Học từ vựng'} →</button>
            </div>
            ${d.reviewWords+d.due===0?'<p class="text-xs text-slate-500 mt-2">Bạn không có câu hoặc từ nào đến hạn.</p>':''}`}
          </div>
        </section>
        <section class="${card}">
          <p class="text-xs font-bold text-indigo-600 uppercase tracking-wide">Phân tích 30 ngày · ${measured}/7 Part đủ dữ liệu</p>
          <h2 class="text-lg font-black text-slate-900 mt-2">${headline(d)}</h2>
          <p class="text-sm leading-relaxed text-slate-600 mt-2">${focus?tips[focus]:measured<7?'Hãy trả lời ít nhất 5 câu mỗi Part. Chỉ bài nộp sau khi có tính năng này mới có thống kê từng phần.':'Thử làm đề có giới hạn thời gian để đánh giá tốc độ.'}</p>
          <div class="my-4">${d.parts.map(p=>{
            const enough=p.answered>=5, low=d.weak.includes(p.part);
            return `<div class="py-2.5"><div class="flex justify-between gap-2 text-sm font-bold">
              <span>Part ${p.part} · ${titles[p.part]}</span><span class="${low?'text-orange-600':'text-slate-600'}">${p.accuracy===null?'—':p.accuracy+'%'}</span></div>
              <div class="h-2 my-1.5 rounded-full overflow-hidden bg-slate-100"><div class="h-full rounded-full ${!enough?'bg-slate-400':low?'bg-orange-400':'bg-emerald-500'}" style="width:${p.accuracy||0}%"></div></div>
              <div class="flex justify-between items-center gap-2 text-xs text-slate-500"><span>${p.correct} đúng · ${p.wrong} sai · ${p.skipped} bỏ qua</span>
              <button class="text-indigo-600 font-bold" onclick="Learning.part(${p.part})">${!enough?'Lấy thêm mẫu':low?'Cần ôn':'Luyện thêm'} →</button></div></div>`;
          }).join('')}</div>
          <p class="text-xs leading-relaxed text-slate-500">Tỷ lệ đúng tính trên câu đã trả lời, gồm cả luyện tập. Ngưỡng gợi ý ${d.minAccuracy}% theo mục tiêu hiện tại. Điểm tham chiếu chỉ lấy từ đề Mini hoặc Full thi thử đã trả lời đủ.</p>
          <button class="${link} mt-4" onclick="switchTab('minitest',true)">Làm Mini Test đánh giá →</button>
        </section>
      </div></div>`;
    Coach.plan(document.getElementById('ai-plan'),d);
  }
  function part(n) {
    const parts=practiceSummary.filter(p=>p.partNumber===n);
    if (!parts.length) return switchTab('practice',true);
    const suggested = current.plan.flatMap(p=>p.tasks).find(t=>t.part===n);
    const group = parts.find(p=>p.tests.some(t=>t.id===suggested?.id)) || parts[0];
    openPracticeSubtopicsModal(group.slug);
  }
  return {load,save,draw,launch,part,words,reset};
})();
