const Notebook = (() => {
  const root = () => document.getElementById('view-notebook');
  const el = id => document.getElementById('nb-' + id);
  const primary = 'rounded-xl bg-[#5648ee] hover:bg-indigo-700 text-white font-bold px-5 py-3 text-sm disabled:opacity-50';
  const secondary = 'rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-indigo-400 px-4 py-2 font-bold text-sm';
  const date = day => day.split('-').reverse().join('/');
  const topic = item => item.part ? 'Part ' + item.part : item.topic || 'Ngữ pháp';
  const source = item => escapeAnswer(topic(item) + ' · ' + item.title + ' · Câu ' + item.num);
  let items, today, filter, part, page, session, version = 0;
  let category = 'exam';
  function badge(count) {
    const label = el('badge');
    if (!label) return;
    label.textContent = count ? count + ' đến hạn' : '';
    label.classList.toggle('hidden', !count);
  }
  async function remind() {
    const token = getAuthToken();
    if (!token) return badge(0);
    try {
      const res = await fetch('/api/notebook/due', {headers:{Authorization:'Bearer '+token},cache:'no-store'});
      if (!res.ok) return;
      const { total } = await res.json();
      if (token === getAuthToken()) badge(total);
    } catch { /* The notebook itself can retry when opened. */ }
  }
  function leave() {
    version++;
    root()?.querySelectorAll('audio').forEach(a => a.pause());
    session = null;
  }
  function reset() {
    leave();
    items = [];
    badge(0);
    if (root()) root().replaceChildren();
  }
  async function request(item, action, answer) {
    const options = { headers: { Authorization: 'Bearer ' + getAuthToken() }, cache: 'no-store' };
    let url = '/api/notebook';
    if (item) {
      url += '/' + item.testId + '/' + item.num;
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({ action, answer });
    }
    const res = await fetch(url, options);
    if (!res.ok) throw Error(res.status === 401 ? 'Phiên đăng nhập đã hết hạn.' : 'Không tải được dữ liệu. Hãy thử lại.');
    return res.json();
  }
  async function open(status = 'active', group = '') {
    if (!requireAuth()) return;
    showView('notebook');
    reset();
    const ticket = version;
    category = 'exam';
    root().innerHTML = '<p class="text-center py-12">Đang mở sổ tay…</p>';
    try {
      const data = await request();
      if (ticket !== version) return;
      items = data.items;
      today = data.today;
      filter = status;
      part = group;
      page = 0;
      list();
    } catch (e) {
      if (ticket === version) root().innerHTML = `<p class="mb-4">${escapeAnswer(e.message)}</p>
        <button class="${secondary}" onclick="Notebook.open()">Thử lại</button>`;
    }
  }
  function select(status, group, offset = 0) {
    const delta = offset - page;
    filter = status ?? filter;
    part = group ?? part;
    page = offset;
    list();
    Motion.slide(root(),delta);
  }
  const due = item => !item.mastered && item.due <= today;
  function matches(item, status) {
    if (part && (part === 'grammar' ? item.part : String(item.part) !== part && item.topic !== part)) return false;
    return status === 'due' ? due(item) : item.mastered === (status === 'mastered');
  }
  const filtered = () => items.filter(item => matches(item, filter));
  function list() {
    leave();
    badge(items.filter(due).length);
    const rows = filtered();
    const perPage = 10;
    const pages = Math.max(1, Math.ceil(rows.length / perPage));
    page = Math.min(page, pages - 1);
    const tabs = [['active','Cần ôn'],['due','Đến hạn'],['mastered','Đã thuộc']];
    const groups = [['','Tất cả các phần'], ...Array.from({length:7},(_,i)=>[String(i+1),'Part '+(i+1)]),
      ['grammar','Ngữ pháp'], ...[...new Set(items.map(i=>i.topic).filter(Boolean))].map(t=>[t,t])];
    root().innerHTML = `<div class="mb-5 flex items-center justify-between gap-3">
      <button class="text-sm font-bold text-slate-500" onclick="showView('home')">← Trang chủ</button>
      <button class="text-sm font-bold text-indigo-600" onclick="showView('history')">Lịch sử làm bài →</button></div>
      <section class="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="p-5 sm:p-8 bg-gradient-to-r from-indigo-50 to-white">
          <div class="flex flex-wrap gap-4 justify-between items-center">
            <div><h1 class="text-2xl font-extrabold text-slate-900">Sổ tay câu sai</h1>
            <p class="text-slate-600 text-sm mt-2">Ôn lại sau 1, 3, 7, 14 và 30 ngày. Trả lời đúng 5 lần liên tiếp để đánh dấu đã thuộc.</p></div>
            <button class="${primary}" onclick="Notebook.start()" ${rows.length ? '' : 'disabled'}>Luyện lại ${Math.min(rows.length,20)} câu →</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-3 justify-between items-center p-4 sm:px-8 border-b border-slate-100">
          <div class="flex flex-wrap gap-2">${tabs.map(([key,label])=>`<button aria-pressed="${filter===key}" class="rounded-xl px-3 py-2 text-sm font-bold ${filter===key?'bg-indigo-100 text-indigo-700':'text-slate-500 hover:bg-slate-100'}" onclick="Notebook.select('${key}')">${label} · ${items.filter(i=>matches(i,key)).length}</button>`).join('')}</div>
          <select class="${secondary} max-w-full" aria-label="Lọc theo phần" onchange="Notebook.select(null,this.value)">
            ${groups.map(([key,label])=>`<option value="${escapeAnswer(key)}" ${key===part?'selected':''}>${escapeAnswer(label)}</option>`).join('')}
          </select>
        </div>
        <div class="divide-y divide-slate-100">${rows.slice(page*perPage,(page+1)*perPage).map((item,i)=>{
          const idx = page*perPage+i;
          return `<article class="flex flex-wrap gap-4 items-center p-5 sm:px-8">
            <div class="flex-1 min-w-[190px]">
              <p class="text-xs text-indigo-600 font-bold mb-1">${source(item)}</p>
              <h3 class="text-slate-900 font-bold break-words">${escapeAnswer(item.prompt || (item.part <= 4 && item.part ? 'Nghe và chọn đáp án' : 'Xem nội dung câu hỏi'))}</h3>
              <div class="text-xs mt-2 flex flex-wrap gap-3 text-slate-500"><span>Sai ${item.mistakes} lần khi làm bài</span>
                <span class="${due(item)?'text-orange-600 font-bold':''}">${item.mastered?'Đã thuộc':due(item)?'Đến hạn ôn':'Ôn ngày '+date(item.due)}</span></div>
            </div>
            <div class="flex gap-2 flex-wrap"><button class="${secondary}" onclick="Notebook.start(${idx},true)">Lời giải</button>
            <button class="${secondary}" onclick="Notebook.start(${idx})">Làm lại</button>
            <button class="text-xs font-bold text-indigo-600 px-2" onclick="Notebook.mark(${idx},this)">${item.mastered?'Ôn lại':'Đã thuộc'}</button></div>
          </article>`;
        }).join('') || `<div class="text-center px-5 py-14"><h2 class="text-lg font-bold text-slate-800">${items.length?'Không có câu nào trong mục này':'Sổ tay của bạn đang trống'}</h2>
          <p class="text-sm text-slate-500 mt-2">Câu trả lời sai sẽ tự lưu khi bạn nộp bài. Câu bỏ trống không được thêm vào sổ tay.</p>
          <button class="${primary} mt-6" onclick="switchTab('practice',true)">Bắt đầu luyện tập</button></div>`}</div>
        ${pages>1?`<div class="p-5 border-t flex justify-center gap-4 items-center text-sm">
          <button class="${secondary}" ${page?'':'disabled'} onclick="Notebook.select(null,null,${page-1})">Trước</button>${page+1} / ${pages}
          <button class="${secondary}" ${page+1<pages?'':'disabled'} onclick="Notebook.select(null,null,${page+1})">Sau</button></div>`:''}
      </section>`;
  }
  async function mark(i, button) {
    const item = filtered()[i], ticket = version;
    button.disabled = true;
    try {
      const data = await request(item, item.mastered?'restore':'master');
      if (ticket !== version) return;
      Object.assign(item,data);
      list();
    } catch(e) { if(ticket===version){button.disabled=false;alert(e.message);} }
  }
  function start(index, solution = false) {
    const rows = filtered();
    leave();
    session = {queue: index == null ? rows.slice(0,20) : [rows[index]], pos:0, correct:0, solution};
    next();
  }
  const back = `<button class="text-sm text-indigo-600 font-bold mb-5" onclick="Notebook.list()">← Sổ tay câu sai</button>`;
  async function next() {
    const s = session;
    const item = s.queue[s.pos];
    const ticket = ++version;
    window.scrollTo(0,0);
    root().innerHTML = back + '<p>Đang tải câu hỏi…</p>';
    try {
      const {detail:q} = await request(item,'view');
      if (ticket !== version) return;
      category = q.section;
      root().innerHTML = back + `<p class="mb-4 text-sm font-bold text-indigo-600">${s.solution?'Lời giải':(s.pos+1)+' / '+s.queue.length} · ${source(item)}</p><div id="nb-content"></div>`;
      if (s.solution) return renderReviewList(el('content'),[q],item.testId);
      el('content').innerHTML = `<form id="nb-form" class="rounded-3xl bg-white border border-slate-200 p-6 space-y-5">
        ${q.passageHtml?`<div class="passage-body overflow-auto bg-slate-50 rounded-xl p-4">${q.passageHtml}</div>`:''}
        ${q.imageUrl?`<img class="mx-auto max-h-72" src="${escapeAnswer(sanitizeMediaUrl(q.imageUrl))}" alt="Hình minh họa">`:''}
        ${q.audioUrl?`<audio class="w-full" controls src="${escapeAnswer(sanitizeMediaUrl(q.audioUrl))}"></audio>`:''}
        <div class="font-bold">${q.questionText || 'Chọn đáp án đúng'}</div>
        ${q.choices.length===1?`<input name="answer" required maxlength="500" class="w-full border p-4 rounded-xl" placeholder="Nhập câu trả lời">`:
          q.choices.map(c=>`<label class="flex items-center gap-3 border border-slate-200 p-4 rounded-xl cursor-pointer hover:border-indigo-400 has-[:checked]:bg-indigo-50">
            <input type="radio" name="answer" required value="${c.letter}"><b>${c.letter}</b> ${escapeAnswer(c.text)}</label>`).join('')}
        <button class="${primary}">Kiểm tra đáp án</button></form>`;
      el('form').onsubmit = async event => {
        event.preventDefault();
        const form = event.currentTarget, btn = form.querySelector('button');
        const value = form.elements.answer.value.trim();
        if (!value || btn.disabled) return;
        btn.disabled = true;
        try {
          const { detail, ...progress } = await request(item,'answer',value);
          if(ticket!==version) return;
          Object.assign(item,progress);
          badge(items.filter(due).length);
          if(detail.isCorrect) s.correct++;
          s.pos++;
          const end = s.pos === s.queue.length;
          el('content').innerHTML = `<div class="mb-4 flex flex-wrap gap-3 items-center justify-between">
            <p class="font-bold text-sm">${end?'Đúng '+s.correct+'/'+s.pos+' câu · ':''}${progress.mastered?'Đã thuộc':'Ôn lại ngày '+date(progress.due)}</p>
            <button class="${primary}" onclick="Notebook.${end?'list':'next'}()">${end?'Hoàn tất':'Câu tiếp theo →'}</button></div><div id="nb-review"></div>`;
          renderReviewList(el('review'),[detail],item.testId);
          window.scrollTo(0,0);
        } catch(e) { if(ticket===version){btn.disabled=false;alert(e.message);} }
      };
    } catch(e) { if(ticket===version) root().innerHTML = back + '<p>'+escapeAnswer(e.message)+'</p>'; }
  }
  return { open, remind, leave, reset, list, select, start, mark, next, category:()=>category };
})();
