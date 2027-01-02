// Normalize known source-data typos/casing for UI display without mutating data files
function formatDisplayTitle(text = '') {
  return String(text)
    .replace(/EXCERCISES/g, 'EXERCISES')
    .replace(/Đoạn Hiểu/g, 'Đọc Hiểu')
    .replace(/Phần 4: Bài nói ngắn/g, 'Phần 4: Bài Nói Ngắn')
    .replace(/^Bài nói ngắn$/, 'Bài Nói Ngắn');
}

function normalizeSearchText(text = '') {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

const completedTestsMap = new Map();
const catalogFilter = { simulation: 'all', fulltest: 'all', minitest: 'all' };
let completedTestsTicket = 0;

async function loadCompletedTests() {
  const token = typeof getAuthToken === 'function' ? getAuthToken() : null;
  const ticket = ++completedTestsTicket;
  if (!token) {
    completedTestsMap.clear();
    refreshRenderedTestGrids();
    return;
  }
  try {
    const resp = await fetch('/api/history', { headers: { Authorization: 'Bearer ' + token } });
    if (!resp.ok || ticket !== completedTestsTicket) return;
    const rows = await resp.json();
    if (!Array.isArray(rows) || ticket !== completedTestsTicket) return;
    completedTestsMap.clear();
    for (const h of rows) {
      if (h.type !== 'test' || !h.testId) continue;
      const prev = completedTestsMap.get(h.testId);
      const score = Number.isFinite(h.score) && !h.practice ? h.score : null;
      const accuracy = Number.isFinite(h.accuracy) ? h.accuracy : null;
      if (!prev) {
        completedTestsMap.set(h.testId, { score, accuracy, count: 1 });
      } else {
        prev.count += 1;
        if (score !== null && (prev.score === null || score > prev.score)) prev.score = score;
        if (accuracy !== null && (prev.accuracy === null || accuracy > prev.accuracy)) prev.accuracy = accuracy;
      }
    }
    refreshRenderedTestGrids();
  } catch {}
}

function refreshRenderedTestGrids() {
  if (renderedCatalogs.has('simulation')) renderSimulationGrid();
  if (renderedCatalogs.has('fulltest')) renderFullTestsGrid();
  if (renderedCatalogs.has('minitest')) renderMiniTestsGrid();
}

function renderDoneBadge(testId, isScored = true) {
  const info = completedTestsMap.get(testId);
  if (!info) return '';
  const detail = isScored && info.score !== null ? `${info.score}đ`
    : info.accuracy !== null ? `${info.accuracy}%` : '';
  return `<span class="catalog-done-badge">✓ Đã làm${detail ? ' · ' + detail : ''}</span>`;
}

function setCatalogFilter(tab, mode) {
  catalogFilter[tab] = mode;
  document.querySelectorAll(`.catalog-filter-group[data-filter-tab="${tab}"] .catalog-filter-btn`).forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  if (tab === 'simulation') renderSimulationGrid();
  else if (tab === 'fulltest') renderFullTestsGrid();
  else if (tab === 'minitest') renderMiniTestsGrid();
}

function filterGrammarGrid(query) {
  const q = normalizeSearchText(query);
  const cards = document.querySelectorAll('#grammar-grid > [data-search]');
  let visible = 0;
  cards.forEach(card => {
    const match = !q || card.dataset.search.includes(q);
    card.classList.toggle('hidden', !match);
    if (match) visible++;
  });
  document.getElementById('grammar-search-empty')?.classList.toggle('hidden', visible > 0 || cards.length === 0);
}

function filterVocabularyGrid(query) {
  const q = normalizeSearchText(query);
  const cards = document.querySelectorAll('#vocab-topics-content > [data-search]');
  let visible = 0;
  cards.forEach(card => {
    const match = !q || card.dataset.search.includes(q);
    card.classList.toggle('hidden', !match);
    if (match) visible++;
  });
  document.getElementById('vocab-search-empty')?.classList.toggle('hidden', visible > 0 || cards.length === 0);
}

// Load summary metadata from API
async function loadInitialData() {
  try {
    const [testsResp, practiceResp] = await Promise.all([
      fetch('/api/tests'),
      fetch('/api/practice')
    ]);

    if (testsResp.ok) {
      testsSummary = await testsResp.json();
      renderCatalogTab();
    }

    if (practiceResp.ok) {
      practiceSummary = await practiceResp.json();
      renderCatalogTab();
    }
  } catch (err) {
    console.error('Failed to load initial data:', err);
  }
}

const renderedCatalogs = new Set();
function renderCatalogTab(id = document.querySelector('.tab-btn.active')?.id.replace('tab-btn-', '')) {
  if (renderedCatalogs.has(id)) return;
  const render = {
    fulltest: renderFullTestsGrid, minitest: renderMiniTestsGrid, simulation: renderSimulationGrid,
    grammar: renderGrammarGrid, vocabulary: renderVocabularyGrid, practice: renderPracticeGrid
  }[id];
  const loaded = ['fulltest', 'minitest', 'simulation'].includes(id) ?
    testsSummary.full_tests.length : practiceSummary.length;
  if (render && loaded) {
    render();
    renderedCatalogs.add(id);
  }
}

// Switch Category Tabs in Home View
function switchTab(tabId, scrollToSection = false) {
  const tabs = Array.from(document.querySelectorAll('.tab-btn'));
  const previous = tabs.findIndex(b => b.classList.contains('active'));
  const fromHome = !document.getElementById('view-home')?.classList.contains('hidden');
  tabs.forEach(b => b.classList.remove('active'));
  showView('home', true);
  document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));

  const btn = document.getElementById(`tab-btn-${tabId}`);
  const content = document.getElementById(`tab-${tabId}`);
  if (btn) {
    btn.classList.add('active');
    if (btn.parentElement && btn.parentElement.scrollWidth > btn.parentElement.clientWidth) {
      btn.scrollIntoView({ behavior: Motion.behavior(), block: 'nearest', inline: 'center' });
    }
  }
  if (content) content.classList.remove('hidden');
  renderCatalogTab(tabId);
  if(tabId==='practice') Portal.published();
  if (tabId==='learning-path') Learning.load();

  if (window.lucide) lucide.createIcons();

  if (!content) return;
  const direction = tabs.indexOf(btn) - previous;
  if (direction) Motion.slide(content,direction);
  // Use one destination even when the catalog is opened from a different page.
  const nav = btn?.closest('.catalog-tabs');
  const dest = scrollToSection || !nav || tabId==='learning-path' ? content : nav;
  const top = Math.max(0,window.scrollY + dest.getBoundingClientRect().top - 80);
  window.scrollTo({top,behavior:fromHome ? Motion.behavior() : 'instant'});
}

// ================= RENDER HOMEPAGE GRIDS =================

function renderSimulationGrid() {
  const container = document.getElementById('simulation-grid');
  const countBadge = document.getElementById('simulation-count');
  if (!container) return;

  const allTests = testsSummary.full_tests || [];
  const tests = catalogFilter.simulation === 'todo' ? allTests.filter(t => !completedTestsMap.has(t.id)) : allTests;
  if (countBadge) countBadge.textContent = `${tests.length} đề thi mô phỏng`;

  if (!tests.length) {
    container.innerHTML = '<div class="col-span-full text-center text-sm text-slate-500 py-10 bg-white rounded-3xl border border-slate-200">Bạn đã hoàn thành tất cả đề thi mô phỏng!</div>';
    return;
  }

  container.innerHTML = tests.map((t, idx) => `
    <div class="bg-white rounded-3xl p-6 shadow-sm hover:shadow-xl border border-slate-200 transition-all flex flex-col justify-between group">
      <div>
        <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-purple-50 text-[#5648ee]">
              Mô phỏng máy tính
            </span>
            ${renderDoneBadge(t.id, true)}
          </div>
          <span class="text-xs font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900 group-hover:text-[#5648ee] transition mb-3">
          ${escapeAnswer(t.name)}
        </h3>
        <p class="text-xs text-slate-500 mb-4 leading-relaxed">
          Đầy đủ 7 Part (200 câu hỏi), thời gian 120 phút. Trải nghiệm giao diện thi thật trên máy tính chuẩn ETS TOEIC.
        </p>
        <div class="flex items-center gap-4 text-xs font-bold text-slate-500 mb-6">
          <span class="flex items-center gap-1.5"><i data-lucide="help-circle" class="w-4 h-4 text-slate-400"></i> ${t.questionsNum || 200} câu</span>
          <span class="flex items-center gap-1.5"><i data-lucide="clock" class="w-4 h-4 text-slate-400"></i> ${t.duration || 120} phút</span>
          <span class="flex items-center gap-1.5"><i data-lucide="monitor" class="w-4 h-4 text-[#5648ee]"></i> Thi máy</span>
        </div>
      </div>
      <div class="pt-4 border-t border-slate-100">
        <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name.trim())}" onclick="startSimulationTest(this.dataset.id, this.dataset.title)" class="w-full py-3 px-4 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs shadow-md shadow-indigo-500/20 transition flex items-center justify-center gap-2 cursor-pointer">
          <i data-lucide="play" class="w-4 h-4 fill-current"></i> Bắt đầu thi mô phỏng
        </button>
      </div>
    </div>
  `).join('');

  if (window.lucide) lucide.createIcons({ root: container });
}

async function startSimulationTest(testId, testTitle) {
  await startTest(testId, testTitle, false, true);
}

function renderFullTestsGrid() {
  const container = document.getElementById('fulltest-grid');
  const countBadge = document.getElementById('fulltest-count');
  if (!container) return;

  const allTests = testsSummary.full_tests || [];
  const tests = catalogFilter.fulltest === 'todo' ? allTests.filter(t => !completedTestsMap.has(t.id)) : allTests;
  if (countBadge) countBadge.textContent = `${tests.length} đề thi`;

  if (!tests.length) {
    container.innerHTML = '<div class="col-span-full text-center text-sm text-slate-500 py-10 bg-white rounded-3xl border border-slate-200">Bạn đã hoàn thành tất cả đề Full Test!</div>';
    return;
  }

  container.innerHTML = tests.map((t, idx) => `
    <div class="bg-white rounded-3xl p-6 shadow-sm hover:shadow-xl border border-slate-200 transition-all flex flex-col justify-between group">
      <div>
        <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-50 text-[#5648ee]">
              Full Test
            </span>
            ${renderDoneBadge(t.id, true)}
          </div>
          <span class="text-xs font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900 group-hover:text-[#5648ee] transition mb-3">
          ${escapeAnswer(t.name)}
        </h3>
        <div class="flex items-center gap-4 text-xs font-bold text-slate-500 mb-6">
          <span class="flex items-center gap-1.5"><i data-lucide="help-circle" class="w-4 h-4 text-slate-400"></i> ${t.questionsNum || 200} câu</span>
          <span class="flex items-center gap-1.5"><i data-lucide="clock" class="w-4 h-4 text-slate-400"></i> ${t.duration || 120} phút</span>
          <span class="flex items-center gap-1.5"><i data-lucide="headphones" class="w-4 h-4 text-slate-400"></i> LC & RC</span>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100">
        <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startTest(this.dataset.id, this.dataset.title, false)" class="py-2.5 px-4 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs shadow-md shadow-indigo-500/20 transition flex items-center justify-center gap-1.5">
          <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i> Thi thử
        </button>
        <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startTest(this.dataset.id, this.dataset.title, true)" class="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1.5">
          <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Luyện tập
        </button>
      </div>
    </div>
  `).join('');

  if (window.lucide) lucide.createIcons({ root: container });
}

function renderMiniTestsGrid() {
  const container = document.getElementById('minitest-grid');
  const countBadge = document.getElementById('minitest-count');
  if (!container) return;

  const allTests = testsSummary.mini_tests || [];
  const tests = catalogFilter.minitest === 'todo' ? allTests.filter(t => !completedTestsMap.has(t.id)) : allTests;
  if (countBadge) countBadge.textContent = `${tests.length} đề thi`;

  if (!tests.length) {
    container.innerHTML = '<div class="col-span-full text-center text-sm text-slate-500 py-10 bg-white rounded-3xl border border-slate-200">Bạn đã hoàn thành tất cả đề Mini Test!</div>';
    return;
  }

  container.innerHTML = tests.map((t, idx) => `
    <div class="bg-white rounded-3xl p-6 shadow-sm hover:shadow-xl border border-slate-200 transition-all flex flex-col justify-between group">
      <div>
        <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-orange-50 text-orange-700">
              Mini Test
            </span>
            ${renderDoneBadge(t.id, true)}
          </div>
          <span class="text-xs font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900 group-hover:text-orange-600 transition mb-3">
          ${escapeAnswer(t.name)}
        </h3>
        <div class="flex items-center gap-4 text-xs font-bold text-slate-500 mb-6">
          <span class="flex items-center gap-1.5"><i data-lucide="help-circle" class="w-4 h-4 text-slate-400"></i> ${t.questionsNum || 100} câu</span>
          <span class="flex items-center gap-1.5"><i data-lucide="clock" class="w-4 h-4 text-slate-400"></i> ${t.duration || 60} phút</span>
          <span class="flex items-center gap-1.5"><i data-lucide="zap" class="w-4 h-4 text-orange-500"></i> Nhanh</span>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100">
        <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startTest(this.dataset.id, this.dataset.title, false)" class="py-2.5 px-4 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs shadow-md shadow-orange-500/20 transition flex items-center justify-center gap-1.5">
          <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i> Thi thử
        </button>
        <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startTest(this.dataset.id, this.dataset.title, true)" class="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1.5">
          <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Luyện tập
        </button>
      </div>
    </div>
  `).join('');

  if (window.lucide) lucide.createIcons({ root: container });
}

function renderPracticeGrid() {
  const container = document.getElementById('practice-grid');
  if (!container) return;

  const parts = (practiceSummary || []).filter(p => p.slug && p.slug.startsWith('part-'));

  container.innerHTML = parts.map(p => {
    const testsCount = p.testsCount || (p.tests && p.tests.length) || (p.subTopics && p.subTopics.length) || 25;
    const lessonsCount = p.lessonsCount || (p.lessons && p.lessons.length) || 4;
    const partName = formatDisplayTitle(p.name);
    const partBadge = formatDisplayTitle(p.badge || 'TOEIC');

    return `
      <div class="bg-white rounded-3xl p-6 sm:p-7 shadow-sm border border-slate-200 hover:border-indigo-300 hover:shadow-xl transition-all flex flex-col justify-between group">
        <div>
          <div class="flex items-center justify-between mb-4">
            <div class="w-12 h-12 rounded-2xl bg-indigo-50 text-[#5648ee] flex items-center justify-center font-black text-base shadow-xs group-hover:bg-[#5648ee] group-hover:text-white transition">
              ${p.partNumber ? `P${p.partNumber}` : (p.slug.split('-')[1]?.toUpperCase() || 'P')}
            </div>
            <span class="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-600">
              ${partBadge}
            </span>
          </div>
          <h3 class="text-xl font-black text-slate-900 mb-2 group-hover:text-[#5648ee] transition">${partName}</h3>
          <p class="text-xs text-slate-500 leading-relaxed mb-5 line-clamp-2">${p.description}</p>
          <div class="flex items-center gap-2 text-xs font-bold text-slate-600 mb-5 bg-slate-50 p-3 rounded-2xl border border-slate-100">
            <span class="flex items-center gap-1 text-[#5648ee]"><i data-lucide="award" class="w-3.5 h-3.5"></i> ${testsCount} đề</span> •
            <span class="flex items-center gap-1 text-emerald-600"><i data-lucide="book-open" class="w-3.5 h-3.5"></i> ${lessonsCount} bài lý thuyết</span>
          </div>
        </div>
        <button onclick="openPracticeSubtopicsModal('${p.slug}')" class="w-full py-3 rounded-2xl bg-indigo-50 hover:bg-[#5648ee] hover:text-white text-[#5648ee] font-extrabold text-xs transition flex items-center justify-center gap-2 shadow-xs">
          Vào luyện tập phần này <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </button>
      </div>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons();
}

function renderGrammarGrid() {
  const container = document.getElementById('grammar-grid');
  if (!container) return;

  const grammar = (practiceSummary || []).find(p => p.slug === 'grammar');
  const topics = grammar ? (grammar.topics || grammar.subTopics || []) : [];

  container.innerHTML = topics.map((g, idx) => {
    const testCount = (g.tests && g.tests.length) || g.practiceCount || 4;
    const qCount = g.totalQuestions || (testCount * 20);
    const topicName = formatDisplayTitle(g.name);

    return `
      <div data-search="${escapeAnswer(normalizeSearchText(topicName))}" class="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 hover:shadow-xl hover:border-emerald-300 transition-all flex flex-col justify-between group">
        <div>
          <div class="flex items-center justify-between mb-3">
            <span class="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">Chuyên đề ${idx + 1}</span>
            <span class="text-xs font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
          </div>
          <h4 class="font-extrabold text-base text-slate-900 group-hover:text-emerald-700 transition leading-tight mb-3">${escapeAnswer(topicName)}</h4>

          <div class="flex items-center gap-2 text-xs font-bold text-slate-600 mb-4 bg-emerald-50/70 p-2.5 rounded-2xl border border-emerald-100">
            <span class="flex items-center gap-1 text-emerald-700"><i data-lucide="award" class="w-3.5 h-3.5"></i> ${testCount} bài tập</span> •
            <span class="flex items-center gap-1 text-slate-600"><i data-lucide="check-circle" class="w-3.5 h-3.5"></i> ${qCount} câu hỏi</span>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
          <button data-id="${escapeAnswer(g.id)}" data-title="${escapeAnswer(topicName)}" onclick="openLessonReader(this.dataset.id, this.dataset.title)" class="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-extrabold text-xs transition flex items-center justify-center gap-1">
            <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Lý thuyết
          </button>
          <button data-id="${escapeAnswer(g.id)}" onclick="openGrammarTopicModal(this.dataset.id)" class="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition flex items-center justify-center gap-1 shadow-xs">
            <i data-lucide="check-circle" class="w-3.5 h-3.5"></i> Luyện tập
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons({ root: container });
}

function renderVocabularyGrid() {
  const container = document.getElementById('vocabulary-grid');
  if (!container) return;

  const vocabData = (practiceSummary || []).find(p => p.slug === 'vocabulary');
  const byTopic = (vocabData && vocabData.byTopic) || [];
  const byPart = (vocabData && vocabData.byPart) || [];

  container.innerHTML = `
    <div class="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 col-span-full">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 mb-6">
        <div>
          <h3 class="text-2xl font-black text-slate-900">Kho Từ Vựng TOEIC Ăn Điểm 2026</h3>
          <p class="text-xs sm:text-sm text-slate-500 mt-1">Đầy đủ 48 chủ đề kinh doanh/đời sống cốt lõi và 6 bộ từ vựng phân loại theo từng Part.</p>
        </div>
        <div class="inline-flex rounded-xl bg-slate-100 p-1 self-start sm:self-auto">
          <button id="vocab-tab-topics-btn" onclick="switchVocabSubTab('topics')" class="px-4 py-2 rounded-lg text-xs font-extrabold bg-white text-[#5648ee] shadow-xs transition">
            48 Chủ đề (${byTopic.length})
          </button>
          <button id="vocab-tab-parts-btn" onclick="switchVocabSubTab('parts')" class="px-4 py-2 rounded-lg text-xs font-extrabold text-slate-600 hover:text-slate-900 transition">
            Theo Part (${byPart.length})
          </button>
        </div>
      </div>

      <!-- Search bar for 48 Topics -->
      <div id="vocab-search-bar" class="catalog-search-wrap mb-5">
        <i data-lucide="search" class="w-4 h-4"></i>
        <input id="vocab-search" type="search" aria-label="Tìm chủ đề từ vựng" placeholder="Tìm nhanh chủ đề từ vựng (vd: Contracts, Banking, Travel)..." oninput="filterVocabularyGrid(this.value)">
      </div>

      <!-- 48 Topics Grid -->
      <div id="vocab-topics-content" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        ${byTopic.map((t, idx) => `
          <div data-search="${escapeAnswer(normalizeSearchText(t.name))}" class="p-4 rounded-2xl bg-slate-50/80 hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-300 transition flex flex-col justify-between group">
            <div>
              <div class="flex items-center justify-between text-[11px] font-black text-slate-400 mb-2">
                <span>#${String(idx + 1).padStart(2, '0')}</span>
                <span class="text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">${t.questionsNum || 12} từ</span>
              </div>
              <div class="font-extrabold text-base text-slate-900 group-hover:text-[#5648ee] transition mb-1">${escapeAnswer(t.name)}</div>
            </div>
            <div class="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-slate-100">
              <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startFlashcardSession(this.dataset.id, this.dataset.title)" class="py-2.5 px-2 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs transition flex items-center justify-center gap-1.5 shadow-xs shadow-indigo-500/20" title="Lật thẻ xem nghĩa, phát âm & ví dụ">
                <i data-lucide="layers" class="w-3.5 h-3.5"></i> Flashcard
              </button>
              <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(t.name)}" onclick="startVocabQuizDirectly(this.dataset.id, this.dataset.title)" class="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1" title="Làm bài kiểm tra từ vựng">
                <i data-lucide="check-square" class="w-3.5 h-3.5 text-[#5648ee]"></i> Kiểm tra
              </button>
            </div>
          </div>
        `).join('')}
      </div>
      <p id="vocab-search-empty" class="hidden text-center text-sm text-slate-500 py-8">Không tìm thấy chủ đề từ vựng phù hợp.</p>

      <!-- By Part Grid -->
      <div id="vocab-parts-content" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 hidden">
        ${byPart.map((p, idx) => `
          <div class="p-6 rounded-2xl bg-slate-50/80 hover:bg-orange-50/70 border border-slate-200 hover:border-orange-300 transition flex flex-col justify-between group">
            <div>
              <span class="inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-orange-100 text-orange-800 mb-3">Từ vựng TOEIC</span>
              <div class="font-black text-xl text-slate-900 group-hover:text-orange-600 transition mb-2">${escapeAnswer(p.name)}</div>
              <div class="text-xs font-bold text-slate-500 mb-4">${p.questionsNum || 200} câu hỏi trắc nghiệm từ vựng chuyên sâu</div>
            </div>
            <div class="grid grid-cols-2 gap-3 mt-2">
              <button data-id="${escapeAnswer(p.id)}" data-title="${escapeAnswer('Từ vựng ' + p.name)}" onclick="startFlashcardSession(this.dataset.id, this.dataset.title)" class="py-2.5 px-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-105 text-white font-extrabold text-xs transition flex items-center justify-center gap-1.5 shadow-xs">
                <i data-lucide="layers" class="w-3.5 h-3.5"></i> Flashcard
              </button>
              <button data-id="${escapeAnswer(p.id)}" data-title="${escapeAnswer('Từ vựng ' + p.name)}" onclick="startVocabQuizDirectly(this.dataset.id, this.dataset.title)" class="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1">
                <i data-lucide="check-square" class="w-3.5 h-3.5 text-orange-600"></i> Kiểm tra
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  if (window.lucide) lucide.createIcons({ root: container });
}

function switchVocabSubTab(tab) {
  const topicsBtn = document.getElementById('vocab-tab-topics-btn');
  const partsBtn = document.getElementById('vocab-tab-parts-btn');
  const topicsContent = document.getElementById('vocab-topics-content');
  const partsContent = document.getElementById('vocab-parts-content');
  const searchBar = document.getElementById('vocab-search-bar');
  const searchEmpty = document.getElementById('vocab-search-empty');

  if (tab === 'topics') {
    if (topicsBtn) topicsBtn.className = 'px-4 py-2 rounded-lg text-xs font-extrabold bg-white text-[#5648ee] shadow-xs transition';
    if (partsBtn) partsBtn.className = 'px-4 py-2 rounded-lg text-xs font-extrabold text-slate-600 hover:text-slate-900 transition';
    if (topicsContent) topicsContent.classList.remove('hidden');
    if (partsContent) partsContent.classList.add('hidden');
    if (searchBar) searchBar.classList.remove('hidden');
  } else {
    if (partsBtn) partsBtn.className = 'px-4 py-2 rounded-lg text-xs font-extrabold bg-white text-[#ff7733] shadow-xs transition';
    if (topicsBtn) topicsBtn.className = 'px-4 py-2 rounded-lg text-xs font-extrabold text-slate-600 hover:text-slate-900 transition';
    if (partsContent) partsContent.classList.remove('hidden');
    if (topicsContent) topicsContent.classList.add('hidden');
    if (searchBar) searchBar.classList.add('hidden');
    if (searchEmpty) searchEmpty.classList.add('hidden');
  }
  if (window.lucide) lucide.createIcons();
}

// Modal for Part Subtopics (Lessons & Practice tests)
function openPracticeSubtopicsModal(partSlug) {
  if (!requireAuth('🔒 Vui lòng đăng nhập để luyện tập các phần TOEIC!')) return;
  const part = (practiceSummary || []).find(p => p.slug === partSlug);
  if (!part) return;

  const tests = part.tests || part.subTopics || [];
  const lessons = part.lessons || [];
  const partName = formatDisplayTitle(part.name);
  const partBadge = formatDisplayTitle(part.badge || 'TOEIC');

  const modalHtml = `
    <div id="practice-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in duration-150">

        <!-- Header -->
        <div class="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-50 text-[#5648ee]">${partBadge}</span>
              <h3 class="text-xl font-black text-slate-900">${partName}</h3>
            </div>
            <p class="text-xs text-slate-500">${part.description}</p>
          </div>
          <button onclick="closeModal('practice-modal')" class="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition">
            ✕
          </button>
        </div>

        <!-- Sub Tabs: Đề Luyện Tập & Bài Học -->
        <div class="flex items-center gap-2 pt-4 pb-3">
          <button id="modal-tab-tests-btn" onclick="switchModalSubTab('tests')" class="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#5648ee] text-white shadow-xs transition flex items-center gap-1.5">
            <i data-lucide="award" class="w-3.5 h-3.5"></i> Đề luyện tập (${tests.length})
          </button>
          ${lessons.length > 0 ? `
          <button id="modal-tab-lessons-btn" onclick="switchModalSubTab('lessons')" class="px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5">
            <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Lý thuyết & Mẹo (${lessons.length})
          </button>
          ` : ''}
        </div>

        <!-- Content: Tests List -->
        <div id="modal-content-tests" class="overflow-y-auto py-2 flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${tests.map((t, idx) => `
            <div class="p-4 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 hover:shadow-md transition flex flex-col justify-between group">
              <div>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <span class="text-xs font-black text-[#5648ee]">${escapeAnswer(t.name)}</span>
                  <div class="flex items-center gap-1.5">
                    ${renderDoneBadge(t.id, false)}
                    <span class="text-[11px] font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
                  </div>
                </div>
                <div class="flex items-center gap-3 text-xs font-semibold text-slate-500 mb-4">
                  <span>${t.questionsNum || 6} câu hỏi</span> • <span>${t.duration || 10} phút</span>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(partName + ' - ' + t.name)}" onclick="closeModal('practice-modal'); startTest(this.dataset.id, this.dataset.title, false)" class="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1">
                  <i data-lucide="play" class="w-3 h-3"></i> Thi thử
                </button>
                <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(partName + ' - ' + t.name)}" onclick="closeModal('practice-modal'); startTest(this.dataset.id, this.dataset.title, true)" class="py-2 px-3 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs transition flex items-center justify-center gap-1 shadow-xs">
                  <i data-lucide="check-circle" class="w-3 h-3"></i> Luyện tập
                </button>
              </div>
            </div>
          `).join('')}
        </div>

        <!-- Content: Lessons List -->
        <div id="modal-content-lessons" class="overflow-y-auto py-2 flex-1 flex flex-col gap-3 hidden">
          ${lessons.map((l, idx) => `
            <div class="p-4 rounded-2xl bg-slate-50 hover:bg-indigo-50/50 border border-slate-200 transition flex items-center justify-between">
              <div>
                <div class="text-[11px] font-black uppercase text-indigo-600 mb-0.5">Bài ${idx + 1}</div>
                <div class="font-extrabold text-sm text-slate-900">${escapeAnswer(l.name)}</div>
              </div>
              <button data-id="${escapeAnswer(l.id)}" data-title="${escapeAnswer(l.name)}" onclick="openLessonReader(this.dataset.id, this.dataset.title)" class="px-4 py-2 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs transition flex items-center gap-1.5 shadow-xs">
                <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Đọc bài học
              </button>
            </div>
          `).join('')}
        </div>

      </div>
    </div>
  `;
  closeModal('practice-modal');
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = document.getElementById('practice-modal');
  if (window.lucide) lucide.createIcons(modal ? { root: modal } : undefined);
}

function switchModalSubTab(tab) {
  const testsBtn = document.getElementById('modal-tab-tests-btn');
  const lessonsBtn = document.getElementById('modal-tab-lessons-btn');
  const testsContent = document.getElementById('modal-content-tests');
  const lessonsContent = document.getElementById('modal-content-lessons');

  if (tab === 'tests') {
    if (testsBtn) testsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-[#5648ee] text-white shadow-xs transition flex items-center gap-1.5';
    if (lessonsBtn) lessonsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5';
    if (testsContent) testsContent.classList.remove('hidden');
    if (lessonsContent) lessonsContent.classList.add('hidden');
  } else {
    if (lessonsBtn) lessonsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-[#5648ee] text-white shadow-xs transition flex items-center gap-1.5';
    if (testsBtn) testsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5';
    if (lessonsContent) lessonsContent.classList.remove('hidden');
    if (testsContent) testsContent.classList.add('hidden');
  }
  if (window.lucide) lucide.createIcons();
}

// Modal for Grammar Topic (Practice tests & Theory)
function openGrammarTopicModal(topicId) {
  if (!requireAuth('🔒 Vui lòng đăng nhập để học chuyên đề ngữ pháp!')) return;
  const grammar = (practiceSummary || []).find(p => p.slug === 'grammar');
  if (!grammar) return;
  const topics = grammar.topics || grammar.subTopics || [];
  const topic = topics.find(t => t.id === topicId);
  if (!topic) return;

  const tests = topic.tests || [];
  const hasTheory = topic.hasTheory || !!topic.description;
  const topicName = formatDisplayTitle(topic.name);

  const modalHtml = `
    <div id="grammar-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in duration-150">

        <!-- Header -->
        <div class="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700">Ngữ pháp TOEIC</span>
              <h3 class="text-xl font-black text-slate-900">${topicName}</h3>
            </div>
            <p class="text-xs text-slate-500">${tests.length} bài luyện tập trắc nghiệm • ${topic.totalQuestions || (tests.length * 20)} câu hỏi có giải thích chi tiết</p>
          </div>
          <button onclick="closeModal('grammar-modal')" class="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition">
            ✕
          </button>
        </div>

        <!-- Sub Tabs: Đề Luyện Tập & Bài Học -->
        <div class="flex items-center gap-2 pt-4 pb-3">
          <button id="grammar-tab-tests-btn" onclick="switchGrammarModalTab('tests')" class="px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white shadow-xs transition flex items-center gap-1.5">
            <i data-lucide="award" class="w-3.5 h-3.5"></i> Đề luyện tập (${tests.length})
          </button>
          ${hasTheory ? `
          <button id="grammar-tab-theory-btn" onclick="switchGrammarModalTab('theory')" class="px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5">
            <i data-lucide="book-open" class="w-3.5 h-3.5"></i> Lý thuyết trọng tâm
          </button>
          ` : ''}
        </div>

        <!-- Content: Tests List -->
        <div id="grammar-content-tests" class="overflow-y-auto py-2 flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${tests.map((t, idx) => `
            <div class="p-4 rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 hover:shadow-md transition flex flex-col justify-between group">
              <div>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <span class="text-xs font-black text-emerald-700">${escapeAnswer(formatDisplayTitle(t.name))}</span>
                  <div class="flex items-center gap-1.5">
                    ${renderDoneBadge(t.id, false)}
                    <span class="text-[11px] font-bold text-slate-400">#${String(idx + 1).padStart(2, '0')}</span>
                  </div>
                </div>
                <div class="flex items-center gap-3 text-xs font-semibold text-slate-500 mb-4">
                  <span>${t.questionsNum || 20} câu hỏi</span> • <span>${t.duration || 15} phút</span>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(topicName + ' - ' + formatDisplayTitle(t.name))}" onclick="closeModal('grammar-modal'); startTest(this.dataset.id, this.dataset.title, false)" class="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition flex items-center justify-center gap-1">
                  <i data-lucide="play" class="w-3 h-3"></i> Thi thử
                </button>
                <button data-id="${escapeAnswer(t.id)}" data-title="${escapeAnswer(topicName + ' - ' + formatDisplayTitle(t.name))}" onclick="closeModal('grammar-modal'); startTest(this.dataset.id, this.dataset.title, true)" class="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition flex items-center justify-center gap-1 shadow-xs">
                  <i data-lucide="check-circle" class="w-3 h-3"></i> Luyện tập
                </button>
              </div>
            </div>
          `).join('')}
        </div>

        <!-- Content: Theory -->
        <div id="grammar-content-theory" data-topic="${escapeAnswer(topic.id)}" class="overflow-y-auto py-4 px-2 flex-1 hidden">
          <div class="prose max-w-none text-slate-800 text-sm leading-relaxed lesson-content">${topic.description || 'Chưa có nội dung lý thuyết.'}</div>
        </div>

      </div>
    </div>
  `;
  closeModal('grammar-modal');
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = document.getElementById('grammar-modal');
  if (window.lucide) lucide.createIcons(modal ? { root: modal } : undefined);
}

async function loadTheory(topic) {
  if (topic.description || topic.descriptionVi || topic.descriptionEn) return topic;
  const resp = await fetch('/api/topic/' + topic.id);
  if (!resp.ok) throw new Error('Không tải được bài học.');
  Object.assign(topic, await resp.json());
  return topic;
}

async function switchGrammarModalTab(tab) {
  const testsBtn = document.getElementById('grammar-tab-tests-btn');
  const theoryBtn = document.getElementById('grammar-tab-theory-btn');
  const testsContent = document.getElementById('grammar-content-tests');
  const theoryContent = document.getElementById('grammar-content-theory');

  if (tab === 'tests') {
    if (testsBtn) testsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white shadow-xs transition flex items-center gap-1.5';
    if (theoryBtn) theoryBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5';
    if (testsContent) testsContent.classList.remove('hidden');
    if (theoryContent) theoryContent.classList.add('hidden');
  } else {
    if (theoryBtn) theoryBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white shadow-xs transition flex items-center gap-1.5';
    if (testsBtn) testsBtn.className = 'px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1.5';
    if (theoryContent) {
      theoryContent.classList.remove('hidden');
      const topic = practiceSummary.find(p => p.slug === 'grammar')?.topics.find(t => t.id === theoryContent.dataset.topic);
      if (!topic) return;
      theoryContent.textContent = 'Đang tải lý thuyết…';
      try {
        await loadTheory(topic);
        theoryContent.innerHTML = '<div class="prose max-w-none text-slate-800 text-sm leading-relaxed lesson-content">' +
          (topic.descriptionVi || topic.description || topic.descriptionEn || 'Chưa có nội dung.') + '</div>';
      } catch {
        theoryContent.textContent = 'Chưa tải được lý thuyết. Chọn lại tab để thử lại.';
      }
    }
    if (testsContent) testsContent.classList.add('hidden');
  }
  if (window.lucide) lucide.createIcons();
}

// Modal for Reading Lessons & Grammar
let lessonReaderTicket = 0;
async function openLessonReader(lessonId, lessonTitle) {
  if (!requireAuth('🔒 Vui lòng đăng nhập để đọc lý thuyết bài học!')) return;
  const ticket = ++lessonReaderTicket;
  let contentVi = '';
  let contentEn = '';
  let activeTopic = null;

  // Check in practiceSummary first
  for (const p of (practiceSummary || [])) {
    const l = (p.lessons || []).find(x => x.id === lessonId);
    if (l) {
      activeTopic = l;
      contentVi = l.descriptionVi || l.description || '';
      contentEn = l.descriptionEn || '';
      break;
    }
    const g = (p.topics || p.subTopics || []).find(x => x.id === lessonId);
    if (g) {
      activeTopic = g;
      contentVi = g.descriptionVi || g.description || '';
      contentEn = g.descriptionEn || '';
      break;
    }
  }

  // If not found in memory, fetch from /api/topic/:id
  if (!contentVi && !contentEn) {
    try {
      activeTopic = await loadTheory(activeTopic || { id: lessonId });
      contentVi = activeTopic.descriptionVi || activeTopic.description || '';
      contentEn = activeTopic.descriptionEn || '';
    } catch (e) {
      console.error(e);
    }
  }

  if (ticket !== lessonReaderTicket) return;

  window._currentLessonVi = contentVi || '<p class="text-slate-500">Chưa có bài viết lý thuyết chi tiết cho phần này.</p>';
  window._currentLessonEn = contentEn || contentVi;

  const partForLesson = practiceSummary.find(p => p.lessons?.some(l => l.id === lessonId));
  const displayTitle = formatDisplayTitle((activeTopic && activeTopic.titleVi) ? activeTopic.titleVi : lessonTitle);
  const initialContent = contentVi || contentEn || '<p class="text-slate-500">Chưa có bài viết lý thuyết chi tiết cho phần này.</p>';

  // Log grammar study activity
  recordStudyHistoryActivity({
    type: 'grammar',
    title: `Ngữ pháp: ${displayTitle || lessonTitle}`,
    subtitle: 'Đã hoàn thành xem lý thuyết & phương pháp làm bài',
    badge: 'Lý thuyết',
    score: 'Đã xem',
    accuracy: 100,
    details: {
      lessonId,
      lessonTitle: displayTitle || lessonTitle
    }
  });

  const modalHtml = `
    <div id="lesson-reader-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs">
      <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in duration-150">

        <div class="flex items-center justify-between pb-4 border-b border-slate-100 gap-4">
          <div class="min-w-0 flex-1">
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700">Lý thuyết và cách làm bài</span>
            <h3 class="text-lg sm:text-xl font-black text-slate-900 mt-1 truncate" title="${escapeAnswer(displayTitle)}">${escapeAnswer(displayTitle)}</h3>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            ${(contentVi && contentEn) ? `
              <div class="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200/60 shadow-2xs">
                <button id="btn-lesson-lang-vi" onclick="switchLessonLanguage('vi')" class="px-3 py-1 rounded-lg text-xs font-black transition bg-white text-[#5648ee] shadow-xs">
                  🇻🇳 Tiếng Việt
                </button>
                <button id="btn-lesson-lang-en" onclick="switchLessonLanguage('en')" class="px-3 py-1 rounded-lg text-xs font-bold transition text-slate-500 hover:text-slate-800">
                  🇺🇸 English
                </button>
              </div>
            ` : ''}
            <button aria-label="Đóng bài học" onclick="closeModal('lesson-reader-modal')" class="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition">
              ✕
            </button>
          </div>
        </div>

        <div id="lesson-reader-content" lang="${contentVi ? 'vi' : 'en'}" class="overflow-y-auto py-6 flex-1 prose max-w-none text-slate-700 text-sm sm:text-base leading-relaxed lesson-content">
          ${initialContent}
        </div>

        <div class="pt-4 border-t border-slate-100 flex items-center justify-between">
          <button onclick="closeModal('lesson-reader-modal')" class="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition">
            Đóng
          </button>
          <button onclick="closeModal('lesson-reader-modal'); closeModal('practice-modal'); ${partForLesson ? `openPracticeSubtopicsModal('${partForLesson.slug}')` : `openGrammarTopicModal('${lessonId}')`}" class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition flex items-center gap-1.5 shadow-md shadow-emerald-500/20">
            <i data-lucide="check-circle" class="w-3.5 h-3.5"></i> Luyện chuyên đề
          </button>
        </div>

      </div>
    </div>
  `;
  closeModal('lesson-reader-modal');
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  const modal = document.getElementById('lesson-reader-modal');
  if (window.lucide) lucide.createIcons(modal ? { root: modal } : undefined);
}

function switchLessonLanguage(lang) {
  const container = document.getElementById('lesson-reader-content');
  const btnVi = document.getElementById('btn-lesson-lang-vi');
  const btnEn = document.getElementById('btn-lesson-lang-en');
  if (!container) return;

  if (container.lang !== lang) Motion.slide(container,lang === 'vi' ? -1 : 1);
  container.scrollTo(0, 0);
  container.lang = lang === 'vi' ? 'vi' : 'en';
  if (lang === 'vi') {
    container.innerHTML = window._currentLessonVi || '<p class="text-slate-500">Chưa có bài viết tiếng Việt.</p>';
    if (btnVi) {
      btnVi.className = "px-3 py-1 rounded-lg text-xs font-black transition bg-white text-[#5648ee] shadow-xs";
    }
    if (btnEn) {
      btnEn.className = "px-3 py-1 rounded-lg text-xs font-bold transition text-slate-500 hover:text-slate-800";
    }
  } else {
    container.innerHTML = window._currentLessonEn || '<p class="text-slate-500">No English description available.</p>';
    if (btnEn) {
      btnEn.className = "px-3 py-1 rounded-lg text-xs font-black transition bg-white text-[#5648ee] shadow-xs";
    }
    if (btnVi) {
      btnVi.className = "px-3 py-1 rounded-lg text-xs font-bold transition text-slate-500 hover:text-slate-800";
    }
  }
  if (window.lucide) lucide.createIcons();
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.remove();
}
