const Drafts = (() => {
  let owner, revision, timer, refreshId = 0;
  let rows = [];
  const user = () => currentAuthUser?.id;
  const key = (id, uid) => 'mihi_draft_v1_' + uid + '_' + id;
  function label(message) {
    const el = document.getElementById('draft-status');
    if (el) el.textContent = message;
  }
  function removeLocal(id, uid, rev = Infinity) {
    try {
      const k = key(id,uid);
      if ((JSON.parse(localStorage.getItem(k))?.revision || 0) <= rev) localStorage.removeItem(k);
    } catch {}
  }
  async function sync(d, uid, keepalive = false) {
    if (!uid || uid !== user() || !getAuthToken()) return;
    try {
      const r = await fetch('/api/drafts', {method:'POST',keepalive,
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + getAuthToken()},body:JSON.stringify(d)});
      if (!r.ok) throw Error();
      const result = await r.json();
      removeLocal(d.attemptId,uid,d.revision);
      if (owner===uid && attemptId===d.attemptId && revision===d.revision)
        label(result.closed?'Bài đã kết thúc ở nơi khác':'Đã lưu');
      return result;
    } catch {
      if (owner===uid && attemptId===d.attemptId && revision===d.revision)
        label('Chưa đồng bộ · thử lại khi có mạng');
    }
  }
  function save(immediate = false) {
    if (!owner || owner!==user() || !attemptId || !currentTest) return;
    const now = Date.now();
    const elapsed = expired ? totalDurationSeconds*1000 : elapsedBeforeStart +
      (isSimulationPaused ? 0 : Math.max(0,now-examStartedAt));
    const d = {attemptId, testId:currentTest.topicId, title:currentTest.title,
      practice:isPracticeMode, simulation:isSimulationMode, paused:isSimulationPaused,
      answers:{...userAnswers}, flags:[...flaggedQuestions], index:Math.max(0,activeQuestionIndex),
      timings:Pace.snapshot(), elapsed, savedAt:now, duration:totalDurationSeconds, revision:++revision};
    try {
      localStorage.setItem(key(attemptId,owner),JSON.stringify(d));
      label('Đã lưu trên máy');
    } catch { label('Đang lưu…'); }
    clearTimeout(timer);
    const uid = owner;
    if (immediate) return sync(d,uid,true);
    timer = setTimeout(()=>sync(d,uid),600);
  }
  function start(d) {
    owner = user();
    revision = d?.revision || 0;
    refreshId++;
  }
  function finish() {
    clearTimeout(timer);
    if (owner && attemptId) removeLocal(attemptId,owner);
    rows = rows.filter(d=>d.attemptId!==attemptId);
    owner = null;
    attemptId = null;
  }
  function leave() {
    if (!owner || !attemptId) return;
    save(true);
    owner = null;
    attemptId = null;
    stopExamTimer();
  }
  function pending(uid) {
    const result = [];
    try {
      for (let i=0;i<localStorage.length;i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(key('',uid))) result.push(JSON.parse(localStorage.getItem(k)));
      }
    } catch {}
    return result.filter(Boolean);
  }
  async function refresh() {
    const host = document.getElementById('draft-list');
    if (!host) return;
    const uid = user(), ticket = ++refreshId;
    host.replaceChildren();
    rows = [];
    if (!uid || !getAuthToken()) return;
    const map = new Map();
    let offline = false;
    try {
      const res = await fetch('/api/drafts',{cache:'no-store',headers:{Authorization:'Bearer '+getAuthToken()}});
      if (!res.ok) throw Error();
      for (const d of (await res.json()).items) map.set(d.attemptId,d);
    } catch { offline = true; }
    if (ticket!==refreshId || uid!==user()) return;
    for (const d of pending(uid)) {
      if ((map.get(d.attemptId)?.revision || 0) >= d.revision) {
        removeLocal(d.attemptId,uid,d.revision);
        continue;
      }
      const response = !offline && await sync(d,uid);
      if (response?.closed) map.delete(d.attemptId);
      else map.set(d.attemptId,d);
    }
    if (ticket!==refreshId || uid!==user()) return;
    rows = [...map.values()].sort((a,b)=>b.savedAt-a.savedAt);
    if (!rows.length && !offline) return;
    host.innerHTML = `<div class="px-4 max-w-5xl mx-auto mt-5"><div class="rounded-2xl border border-indigo-200 bg-white shadow-sm overflow-hidden">
      <div class="px-5 py-3 bg-indigo-50 text-indigo-700 text-sm font-extrabold">Bài đang làm · ${rows.length}
        ${offline?'<button onclick="Drafts.refresh()" class="underline ml-2">Chưa đồng bộ · Thử lại</button>':''}</div>
      <div class="max-h-64 overflow-auto divide-y divide-slate-100">${rows.map((d,i)=>{
        const over = !d.practice && elapsed(d) >= d.duration*1000;
        const mode = d.practice?'Luyện tập':d.simulation?'Mô phỏng':'Thi thử';
        const when = d.practice?'Đã làm '+formatTimerHHMMSS(Math.floor(d.elapsed/1000)) :
          over?'Đã hết giờ':d.paused?'Đang tạm dừng':'Hết giờ lúc '+new Date(d.savedAt+d.duration*1000-d.elapsed).toLocaleString('vi-VN');
        return `<div class="flex flex-wrap gap-3 px-5 py-4 items-center">
          <div class="flex-1 min-w-[180px]"><h3 class="font-bold text-slate-900">${escapeAnswer(d.title)}</h3>
          <p class="text-xs text-slate-500 mt-1">${mode} · Đã trả lời ${Object.keys(d.answers).length} câu · ${when}</p></div>
          <button class="px-3 py-2 text-sm text-slate-500" onclick="Drafts.discard(${i})">Bỏ bài</button>
          <button class="rounded-xl bg-[#5648ee] text-white text-sm font-bold px-4 py-2" onclick="Drafts.resume(${i})">${over?'Nộp bài đã hết giờ':'Tiếp tục làm bài'} →</button></div>`;
      }).join('')}</div></div></div>`;
  }
  function elapsed(d) {
    return d.elapsed + (d.practice || d.paused ? 0 : Math.max(0,Date.now()-d.savedAt));
  }
  function resume(index) {
    const d = rows[index];
    if (d) startTest(d.testId,d.title,d.practice,d.simulation,d);
  }
  async function discard(index) {
    const d = rows[index];
    if (!d || !confirm('Bỏ bài đang làm? Bạn sẽ mất đáp án đã lưu của lần làm này.')) return;
    const result = await sync({attemptId:d.attemptId,discard:true},user());
    if (!result?.closed) return alert('Chưa bỏ được bài. Vui lòng kiểm tra kết nối.');
    refresh();
  }
  function find(id,practice,simulation) {
    return rows.find(d=>d.testId===id && d.practice===practice && d.simulation===simulation);
  }
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) save(true); });
  window.addEventListener?.('pagehide',()=>save(true));
  window.addEventListener?.('online',()=>owner?save(true):refresh());
  return {start,save,finish,leave,refresh,elapsed,resume,discard,find};
})();
