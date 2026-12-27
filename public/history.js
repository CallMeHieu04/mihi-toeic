const Journal = (() => {
  const $ = id => document.getElementById('journal-' + id);
  const list = () => document.getElementById('history-container');
  const types = [
    ['all','Tất cả','history'], ['test','Bài thi & luyện tập','clipboard-list'],
    ['vocabulary','Từ vựng','layers'], ['grammar','Ngữ pháp','book-open']
  ];
  const size = 10;
  let rows = [], category = 0, page = 1, ready = false;
  let request, pending = Promise.resolve(), review = [], origin;
  const normalize = value => String(value).toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d').trim();
  const icon = name => `<i data-lucide="${name}"></i>`;
  const icons = () => window.lucide?.createIcons({root:$('main')});
  const day = n => Study.vnDate(Date.now() - n * 86400000);
  const dateLabel = date => !date ? 'Chưa rõ ngày' : date === day(0) ? 'Hôm nay'
    : date === day(1) ? 'Hôm qua' : date.split('-').reverse().join('/');

  function prepare(item) {
    const time = Date.parse(item.date);
    const stamp = Number.isFinite(time) ? new Date(time + 7*3600000).toISOString() : '';
    const title = item.title || item.testTitle || 'Hoạt động học tập';
    const badge = ({full:'Full Test',mini:'Mini Test',placement:'Đầu vào',custom:'Đề tự chọn',errors:'Ôn câu sai'})[item.kind] || item.badge || 'Bài tập';
    return {item, title, badge, type:item.type || 'test', time, date:stamp.slice(0,10), hour:stamp.slice(11,16),
      search:normalize([title,badge,item.badge,item.subtitle].join(' '))};
  }

  function record(activity) {
    const token = getAuthToken();
    if (!token) return;
    pending = pending.then(async () => {
      const response = await fetch('/api/history/activity', {
        method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify(activity)
      });
      if (!response.ok) throw Error(response.status);
    }).catch(error => console.error('Không lưu được lịch sử', error));
  }

  function leave() {
    request?.abort();
    review = [];
    if (!$('review')) return;
    $('review').hidden = true;
    $('main').hidden = false;
    $('question').replaceChildren();
    $('steps').replaceChildren();
    $('title').textContent = '';
  }

  function reset() {
    leave();
    pending = Promise.resolve();
    rows = [];
    ready = false;
    origin = null;
    if (!list()) return;
    clear();
    list().replaceChildren();
    $('count').textContent = '';
    $('pages').replaceChildren();
    $('types').replaceChildren();
  }

  async function load() {
    leave();
    const token = getAuthToken();
    const controller = request = new AbortController();
    ready = false;
    $('count').textContent = 'Đang tải lịch sử…';
    $('types').replaceChildren();
    $('pages').replaceChildren();
    list().replaceChildren();
    try {
      await pending;
      if (controller.signal.aborted) return;
      const res = await fetch('/api/history?mistakes=1', {
        signal:controller.signal, headers:{Authorization:'Bearer ' + token}
      });
      if (!res.ok) throw Error(res.status);
      const data = await res.json();
      if (controller.signal.aborted || token !== getAuthToken()) return;
      rows = data.map(prepare).sort((a,b) => (b.time || 0) - (a.time || 0));
      ready = true;
      $('types').innerHTML = types.map(([key,label,symbol],i) => `
        <button onclick="Journal.choose(${i})" aria-pressed="${i === category}">
          ${icon(symbol)}<span>${label}</span><strong>${i ? rows.filter(r => r.type === key).length : rows.length}</strong>
        </button>`).join('');
      render();
    } catch (error) {
      if (controller.signal.aborted || token !== getAuthToken()) return;
      $('count').textContent = 'Chưa tải được lịch sử.';
      list().innerHTML = '<button class="journal-btn" onclick="Journal.load()">Thử lại</button>';
    }
  }

  function choose(index) {
    const direction = index - category;
    category = index;
    Array.from($('types').children).forEach((button,i) => button.setAttribute('aria-pressed', i === index));
    filter();
    if (direction) Motion.slide(list(), direction);
  }
  function filter() {
    page = 1;
    if (ready) render();
  }
  function clear() {
    $('query').value = '';
    $('days').value = '0';
    $('order').value = 'new';
    choose(0);
  }

  function summary({type,item:h}) {
    if (type === 'grammar') return 'Đã xem bài học';
    if (type !== 'test') return h.subtitle || '';
    const parts = Object.values(h.breakdown || {});
    const total = h.totalQuestions ?? parts.reduce((n,p) => n+p.correct+p.wrong+p.skipped,0);
    const result = [];
    if (Number.isInteger(h.correct) && Number.isInteger(h.answered)) {
      result.push(h.correct + ' đúng', (h.answered - h.correct) + ' sai');
      if (total > h.answered) result.push((total - h.answered) + ' bỏ trống');
    } else if (h.subtitle) result.push(h.subtitle);
    const t = Math.floor(h.timeSpentSeconds);
    if (t > 0) result.push(t < 60 ? t+' giây' : Math.floor(t/60)+' phút '+(t%60 ? t%60+' giây' : ''));
    return result.join(' · ');
  }

  function rowHtml(row) {
    const {item:h,type,title,hour,badge} = row;
    const index = rows.indexOf(row);
    const id = h.testId || h.details?.testId;
    const action = type === 'test' ? (id ? 'Làm lại' : 'Chọn đề') :
      type === 'grammar' ? 'Đọc lại' : h.details?.mode === 'quiz' ? 'Làm lại' : 'Ôn lại';
    const score = typeof h.score === 'number' && ['mini','full','placement'].includes(h.kind) ? h.score + '/990' : h.score;
    return `<article class="journal-row">
      <div class="journal-info">
        <div><span class="journal-badge">${escapeAnswer(badge)}</span> ${hour} ${h.simulation ? '· Thi mô phỏng' : ''}</div>
        <h3>${escapeAnswer(title)}</h3><p>${escapeAnswer(summary(row))}</p>
        ${type==='test' && Number.isFinite(h.accuracy) ? `<button class="journal-link" onclick="Journal.compare(${index})">Thời gian &amp; so sánh →</button>` : ''}
      </div>
      <div class="journal-score">${type === 'grammar' ? '' : escapeAnswer(score)}
        ${type === 'test' && typeof h.score === 'number' && Number.isFinite(h.accuracy) ? `<small>${Math.round(h.accuracy)}% đúng</small>` : ''}
      </div>
      <div class="journal-actions">
        ${Number.isInteger(h.mistakes) && h.mistakes > 0 ? `<button class="journal-wrong" onclick="Journal.inspect(${index},this)">Xem ${h.mistakes} câu sai</button>` : ''}
        <button class="journal-btn" onclick="Journal.resume(${index})">${icon('rotate-ccw')}${action}</button>
      </div></article>`;
  }

  function controls(current,total,handler) {
    return `<button class="journal-btn" onclick="Journal.${handler}(-1)" ${current <= 1 ? 'disabled' : ''}>Trước</button>
      <span>${current} / ${total}</span>
      <button class="journal-btn" onclick="Journal.${handler}(1)" ${current >= total ? 'disabled' : ''}>Tiếp</button>`;
  }

  function render() {
    const query = normalize($('query').value);
    const days = Number($('days').value);
    const since = days ? day(days-1) : '';
    const today = day(0);
    const matches = rows.filter(r => (!category || r.type === types[category][0]) &&
      r.search.includes(query) && (!days || (r.date >= since && r.date <= today)));
    const oldest = $('order').value === 'old';
    if (oldest) matches.reverse();
    const pages = Math.ceil(matches.length/size);
    page = Math.max(1,Math.min(page,pages));
    const start = (page-1)*size;
    $('clear').hidden = !(category || query || days || oldest);
    $('count').textContent = matches.length ? `${start+1}–${Math.min(start+size,matches.length)} trong ${matches.length} hoạt động` : '0 hoạt động';
    let lastDate;
    list().innerHTML = matches.slice(start,start+size).map(row => {
      const heading = row.date !== lastDate ? `<h2>${dateLabel(row.date)}</h2>` : '';
      lastDate = row.date;
      return heading + rowHtml(row);
    }).join('') || (rows.length
      ? '<p class="journal-empty">Không tìm thấy hoạt động phù hợp. Hãy thử từ khóa hoặc khoảng thời gian khác.</p>'
      : `<div class="journal-empty">Bạn chưa có hoạt động học tập.<button class="journal-btn" onclick="switchTab('practice',true)">Bắt đầu luyện tập</button></div>`);
    $('pages').innerHTML = pages > 1 ? controls(page,pages,'turn') : '';
    icons();
  }

  function turn(delta) {
    page += delta;
    render();
    $('count').scrollIntoView({block:'start'});
    Motion.slide(list(),delta);
  }

  function resume(index) {
    const {item:h,type,title} = rows[index];
    const d = h.details || {};
    if (type === 'grammar') return d.lessonId ? openLessonReader(d.lessonId,d.lessonTitle || title) : switchTab('grammar',true);
    if (type === 'vocabulary') {
      if (!d.topicId) return switchTab('vocabulary',true);
      return (d.mode === 'quiz' ? startVocabQuizDirectly : startFlashcardSession)(d.topicId,d.topicTitle || title);
    }
    const id = h.testId || d.testId;
    return id ? startTest(id,h.testTitle || title,!!h.practice,!!h.simulation) : switchTab('practice',true);
  }

  let position, source;
  async function inspect(index,button) {
    const {item,title} = rows[index];
    const token = getAuthToken();
    const controller = request = new AbortController();
    origin = button;
    $('main').hidden = true;
    $('review').hidden = false;
    $('title').textContent = title;
    $('question').textContent = 'Đang tải câu sai…';
    $('review').querySelector('button').focus();
    window.scrollTo(0,0);
    try {
      const res = await fetch('/api/history/'+encodeURIComponent(item.id)+'/errors', {
        signal:controller.signal,headers:{Authorization:'Bearer '+token}
      });
      if (!res.ok) throw Error(res.status);
      const data = await res.json();
      if (controller.signal.aborted || token !== getAuthToken()) return;
      if (!data.length) {
        $('question').textContent = 'Không còn câu sai khớp với đề hiện tại.';
        return;
      }
      review = data;
      source = item.testId;
      position = 0;
      step(0);
    } catch {
      if (!controller.signal.aborted) $('question').textContent = 'Không tải được câu sai. Vui lòng quay lại và thử lại.';
    }
  }

  function step(delta) {
    position += delta;
    $('steps').innerHTML = controls(position+1,review.length,'step');
    renderReviewList($('question'),[review[position]],source,'journal-');
    $('steps').scrollIntoView({block:'nearest'});
    Motion.slide($('question'),delta);
  }
  function closeReview() {
    leave();
    origin?.focus({preventScroll:true});
    origin?.scrollIntoView({block:'center'});
  }
  function compare(index) {
    Studio.compare(rows[index].item,rows.map(r=>r.item).filter(h=>h.type==='test' && Number.isFinite(h.accuracy)));
  }
  return {compare,load,leave,record,reset,choose,filter,clear,turn,resume,inspect,step,closeReview};
})();
