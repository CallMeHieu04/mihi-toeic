/**
 * TOEIC Test Pro 2026 - Modern Application Logic (V2 Accurate Engine)
 */

// Global State
let testsSummary = { full_tests: [], mini_tests: [] };
let practiceSummary = [];
let currentTest = null;
let flatQuestions = []; // Array of { question, group }
let testClusters = []; // Array of clusters (single or group)
let activeClusterIndex = 0;
let activeQuestionIndex = 0;
let userAnswers = {}; // { [questionNumber]: 'A' | 'B' | 'C' | 'D' }
let flaggedQuestions = new Set();
let isPracticeMode = false;
let isSimulationMode = false;
let activeSimulationPart = 1;
let isSimulationPaused = false;
let examTimer = null;
let timeRemaining = 7200;
let totalDurationSeconds = 7200;
let timeSpentSeconds = 0;
let lastResult = null;
let currentReviewFilter = 'all';
let passageFontSize = 14;

const TOEIC_PARTS_INFO = [
  { 
    part: 1, 
    name: 'Part 1: Photographs', 
    shortName: 'Part 1', 
    startQ: 1, 
    endQ: 6, 
    totalQ: 6, 
    directions: 'Directions: For each question in this part, you will hear four statements about a picture on your screen. When you hear the statements, you must select the one statement that best describes what you see in the picture. Then, click on the letter of the answer you want to choose. The statements will not be shown on your screen and will be spoken only once.' 
  },
  { 
    part: 2, 
    name: 'Part 2: Question - Response', 
    shortName: 'Part 2', 
    startQ: 7, 
    endQ: 31, 
    totalQ: 25, 
    directions: 'Directions: You will hear a question or statement and three responses spoken in English. They will not be spoken again and will not appear on your test screen. You must listen carefully and select the best response to the question or statement by choosing (A), (B), or (C).' 
  },
  { 
    part: 3, 
    name: 'Part 3: Conversations', 
    shortName: 'Part 3', 
    startQ: 32, 
    endQ: 70, 
    totalQ: 39, 
    directions: 'Directions: You will hear some conversations between two or more people. You will be asked to answer three questions about what the speakers say in each conversation. Select the best response to each question and mark the letter (A), (B), (C), or (D). The conversations will not be printed on your screen and will be spoken only once.' 
  },
  { 
    part: 4, 
    name: 'Part 4: Short Talks', 
    shortName: 'Part 4', 
    startQ: 71, 
    endQ: 100, 
    totalQ: 30, 
    directions: 'Directions: You will hear some talks given by a single speaker. You will be asked to answer three questions about what the speaker says in each talk. Select the best response to each question and mark the letter (A), (B), (C), or (D). The talks will not be printed on your screen and will be spoken only once.' 
  },
  { 
    part: 5, 
    name: 'Part 5: Incomplete Sentences', 
    shortName: 'Part 5', 
    startQ: 101, 
    endQ: 130, 
    totalQ: 30, 
    directions: 'Directions: A word or phrase is missing in each of the following sentences. Four answer choices are given below each sentence. Select the best answer to complete the sentence by choosing (A), (B), (C), or (D).' 
  },
  { 
    part: 6, 
    name: 'Part 6: Text Completion', 
    shortName: 'Part 6', 
    startQ: 131, 
    endQ: 146, 
    totalQ: 16, 
    directions: 'Directions: Read the texts that follow. A word, phrase, or sentence is missing in parts of each text. Four answer choices for each question are given below the text. Select the best answer to complete the text by choosing (A), (B), (C), or (D).' 
  },
  { 
    part: 7, 
    name: 'Part 7: Reading Comprehension', 
    shortName: 'Part 7', 
    startQ: 147, 
    endQ: 200, 
    totalQ: 54, 
    directions: 'Directions: In this part you will read a selection of texts, such as notices, letters, forms, and newspaper and magazine articles. Each text or set of texts is followed by several questions. Select the best answer for each question and mark the letter (A), (B), (C), or (D).' 
  }
];

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  if (window.lucide) lucide.createIcons();
  initThemeMode();
  Motion.bindSwipe(document.querySelector('.flashcard-scene'));
  const authReady=initAuth();
  initStreak();
  initDailyReminders();
  initStudyTimeTracker();
  loadWrongVocab();
  await loadInitialData();
  setupKeyboardShortcuts();
  await authReady;
  openStudyLink();
});

// ================= VIEW SWITCHER =================
function showView(viewName, catalogNavigation = false) {
  const previousView = document.querySelector(".view-panel:not(.hidden)");
  Studio.close();
  if (previousView?.id === 'view-history' && viewName !== 'history') Journal.leave();
  if (viewName !== 'notebook') Notebook.leave();
  if (viewName !== 'home' && !requireAuth('🔒 Vui lòng đăng nhập tài khoản để vào học, xem Dashboard hoặc Lịch sử!')) {
    return;
  }
  if(viewName!=='settings') Preferences.leave();
  document.querySelectorAll('.view-panel').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));

  const targetView = document.getElementById(`view-${viewName}`);
  if (targetView) targetView.classList.remove('hidden');

  // Hide Main Site Header & Footer in Focus Modes (Flashcard & Exam)
  const mainHeader = document.querySelector('header');
  const mainFooter = document.querySelector('footer');
  if (viewName === 'flashcard' || viewName === 'exam') {
    if (mainHeader) mainHeader.classList.add('hidden');
    if (mainFooter) mainFooter.classList.add('hidden');
  } else {
    if (mainHeader) mainHeader.classList.remove('hidden');
    if (mainFooter) mainFooter.classList.remove('hidden');
  }

  if (viewName !== 'exam') {
    Drafts.leave();
    if (viewName === 'home') Drafts.refresh();
    stopExamTimer();
    if (window._examAudioAutoTimer) {
      clearTimeout(window._examAudioAutoTimer);
      window._examAudioAutoTimer = null;
    }
    ['exam-audio-player', 'exam-audio'].forEach(id => {
      const a = document.getElementById(id);
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    });
    const pIcon = document.getElementById('exam-audio-play-icon');
    if (pIcon) pIcon.setAttribute('data-lucide', 'play');
  }

  if (viewName !== 'flashcard') {
    flashcardLoad++;
    clearTimeout(quizAdvanceTimer);
    if (window._fcAudioAutoTimer) {
      clearTimeout(window._fcAudioAutoTimer);
      window._fcAudioAutoTimer = null;
    }
    if (window._quizAudioAutoTimer) {
      clearTimeout(window._quizAudioAutoTimer);
      window._quizAudioAutoTimer = null;
    }
    ['fc-audio-element', 'quiz-audio-element'].forEach(id => {
      const a = document.getElementById(id);
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    });
  }

  if (viewName === 'home' && typeof loadWrongVocab === 'function') {
    if (document.getElementById('tab-btn-learning-path')?.classList.contains('active')) Learning.load();
    loadWrongVocab();
  }

  const matchingNav = Array.from(document.querySelectorAll('.nav-btn')).find(b =>
    b.getAttribute('onclick')?.includes(viewName)
  );
  if (matchingNav) matchingNav.classList.add('active');

  if (!catalogNavigation) {
    if (previousView !== targetView) {
      window.scrollTo({top:0,behavior:'instant'});
      // Never transform the containing block of a fixed toolbar.
      if (viewName !== 'exam' && viewName !== 'flashcard') Motion.slide(targetView);
    } else window.scrollTo({top:0,behavior:Motion.behavior()});
  }
  if (window.lucide) lucide.createIcons();

  if (viewName === 'history') {
    Journal.load();
  }
  if (viewName === 'dashboard') {
    Learning.load(true);
    renderDashboardView();
  }
  if (viewName === 'settings' && typeof renderSettingsView === 'function') {
    renderSettingsView();
  }
  updateStreakUI();
}

// ================= EXAM ENGINE (V2) =================

async function startTest(testId, testTitle, practiceMode = false, simulationMode = false, draft = null) {
  if (!requireAuth('🔒 Vui lòng đăng nhập để làm bài thi và lưu kết quả!')) return;
  if (document.getElementById('load-toast') || submitting) return;
  if (!draft) {
    const previous = Drafts.find(testId,practiceMode,simulationMode);
    if (previous && confirm('Bạn có bài đang làm. Nhấn OK để tiếp tục hoặc Hủy để bắt đầu lượt mới.')) draft = previous;
  }
  Drafts.leave();
  const learnerId = currentAuthUser.id;
  currentPaletteFilter = 'all';
  toggleExamDrawer(false);
  examAudioCluster = null;
  isPracticeMode = practiceMode;
  isSimulationMode = simulationMode;
  activeSimulationPart = 1;
  isSimulationPaused = false;
  userAnswers = {};
  flaggedQuestions = new Set();
  testClusters = [];
  flatQuestions = [];
  activeClusterIndex = 0;
  activeQuestionIndex = 0;
  timeSpentSeconds = 0;

  // Show loading indicator
  const loadToast = document.createElement('div');
  loadToast.id = 'load-toast';
  loadToast.className = 'fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 text-sm font-bold animate-bounce';
  loadToast.innerHTML = '<span class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span> Đang tải đề thi...';
  document.body.appendChild(loadToast);

  try {
    const resp = await fetch(testId.startsWith('mix-') ? '/api/studio/sets/'+testId : '/api/test/'+testId,
      {headers:{Authorization:'Bearer '+getAuthToken()}});
    if (!resp.ok) throw new Error('Không thể tải dữ liệu đề thi');
    const loadedTest = await resp.json();
    if (currentAuthUser?.id !== learnerId || !getAuthToken()) return;
    currentTest = loadedTest;
    currentTest.title = testTitle || currentTest.title || 'TOEIC Practice Test';

    // Populate testClusters & flatQuestions
    let qCounter = 1;
    for (const item of (currentTest.data || [])) {
      if (item.type === 'single') {
        const q = item.question;
        const qNum = q.questionNumber || qCounter;
        q.questionNumber = qNum;
        const clusterIdx = testClusters.length;

        flatQuestions.push({
          question: q,
          clusterIndex: clusterIdx,
          indexInCluster: 0
        });

        testClusters.push({
          type: 'single',
          id: q.id || `single_${qNum}`,
          audioUrl: q.audioUrl || '',
          imageUrl: q.imageUrl || '',
          passageHtml: '',
          transcriptHtml: q.transcriptHtml || '',
          transcriptViHtml: q.explanationViHtml || q.transcriptViHtml || '',
          startQNum: qNum,
          endQNum: qNum,
          questions: [q]
        });
        qCounter++;
      } else if (item.type === 'group') {
        const subList = item.questions || [];
        if (subList.length === 0) continue;

        const clusterIdx = testClusters.length;
        const startNum = subList[0].questionNumber || qCounter;
        const endNum = subList[subList.length - 1].questionNumber || (startNum + subList.length - 1);

        subList.forEach((sub, subIdx) => {
          if (!sub.questionNumber) sub.questionNumber = qCounter + subIdx;
          flatQuestions.push({
            question: sub,
            clusterIndex: clusterIdx,
            indexInCluster: subIdx
          });
        });

        testClusters.push({
          type: 'group',
          id: item.groupId || `group_${startNum}`,
          audioUrl: item.audioUrl || '',
          imageUrl: item.imageUrl || '',
          passageHtml: item.passageHtml || '',
          transcriptHtml: item.transcriptHtml || '',
          transcriptViHtml: item.transcriptViHtml || '',
          startQNum: startNum,
          endQNum: endNum,
          questions: subList
        });
        qCounter += subList.length;
      }
    }

    if (flatQuestions.length === 0) {
      alert('Đề thi này hiện chưa có câu hỏi.');
      return;
    }

    totalDurationSeconds = currentTest.duration * 60;

    if (draft) {
      userAnswers = {...draft.answers};
      flaggedQuestions = new Set(draft.flags);
      activeQuestionIndex = Math.min(draft.index,flatQuestions.length-1);
      activeClusterIndex = flatQuestions[activeQuestionIndex].clusterIndex;
      activeSimulationPart = flatQuestions[activeQuestionIndex].question.part || 1;
    }

    // Switch view to exam
    showView('exam');
    document.getElementById('exam-floating-next-btn')?.classList.add('hidden');
    toggleBottomDock(false);

    // Setup Header info
    const titleEl = document.getElementById('exam-title');
    if (titleEl) titleEl.textContent = isSimulationMode ? 'Simulation Test' : currentTest.title;

    // Start timer (counts up in practice mode matching EstudyMe)
    beginAttempt(draft);

    const welcomeCard = document.getElementById('simulation-welcome-card');
    const dirCard = document.getElementById('simulation-directions-card');
    const questionCard = document.getElementById('exam-question-card');

    if (isSimulationMode) {
      const welcomeTitle = document.getElementById('sim-welcome-title');
      if (welcomeTitle) welcomeTitle.textContent = currentTest.title || 'TEST 1';
      if (welcomeCard) welcomeCard.classList.remove('hidden');
      if (dirCard) dirCard.classList.add('hidden');
      if (questionCard) questionCard.classList.add('hidden');
      renderSimulationSidebar();
      renderSimulationDock();
      if (draft) jumpToSimulationQuestion(draft.index + 1);
    } else {
      if (welcomeCard) welcomeCard.classList.add('hidden');
      if (dirCard) dirCard.classList.add('hidden');
      if (questionCard) questionCard.classList.remove('hidden');
      const sidebar = document.getElementById('simulation-sidebar');
      if (sidebar) {
        sidebar.classList.add('hidden');
        sidebar.style.display = 'none';
      }
      const expandBtn = document.getElementById('btn-expand-sim-sidebar');
      if (expandBtn) {
        expandBtn.classList.add('hidden');
        expandBtn.style.display = 'none';
      }
      const dockSimulation = document.getElementById('exam-dock-simulation');
      if (dockSimulation && flatQuestions.length < 180) dockSimulation.classList.add('hidden');
      renderActiveCluster();
    }
    if (draft && flatQuestions[draft.index]) {
      activeQuestionIndex = draft.index;
      scrollToQuestion(draft.index+1);
      Drafts.save();
    }

  } catch (err) {
    alert('Lỗi tải bài thi: ' + err.message);
  } finally {
    const toast = document.getElementById('load-toast');
    if (toast) toast.remove();
  }
}

// ================= SIMULATION SIDEBAR & CONTROLLERS =================

function renderSimulationSidebar() {
  const sidebar = document.getElementById('simulation-sidebar');
  const expandBtn = document.getElementById('btn-expand-sim-sidebar');
  const testsContainer = document.getElementById('simulation-sidebar-tests');
  const progressBadge = document.getElementById('sim-sidebar-progress');
  if (!sidebar || !testsContainer) return;

  if (!isSimulationMode) {
    sidebar.classList.add('hidden');
    sidebar.style.display = 'none';
    if (expandBtn) {
      expandBtn.classList.add('hidden');
      expandBtn.style.display = 'none';
    }
    return;
  }

  sidebar.classList.remove('hidden');
  sidebar.style.display = 'flex';
  if (expandBtn) {
    expandBtn.classList.add('hidden');
    expandBtn.style.display = 'none';
  }

  const tests = testsSummary.full_tests || [];
  if (progressBadge) {
    progressBadge.textContent = `0/${tests.length}`;
  }

  testsContainer.innerHTML = tests.map(t => {
    const isCurrent = currentTest && (currentTest.topicId === t.id || currentTest.id === t.id);
    return `
      <div onclick="startSimulationTest('${t.id}', '${t.name.trim()}')" class="px-3 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${isCurrent ? 'bg-indigo-50 text-[#5648ee] border border-indigo-200' : 'text-slate-700 hover:bg-slate-50 border border-transparent'}">
        <span class="truncate">${t.name.trim()}</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isCurrent ? 'bg-[#5648ee] text-white' : 'bg-slate-100 text-slate-500'}">0%</span>
      </div>
    `;
  }).join('');
}

function toggleSimulationSidebar(forceOpen) {
  const sidebar = document.getElementById('simulation-sidebar');
  const expandBtn = document.getElementById('btn-expand-sim-sidebar');
  if (!sidebar) return;

  const isCollapsed = sidebar.classList.contains('hidden') || sidebar.style.display === 'none';
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : isCollapsed;

  if (shouldOpen) {
    sidebar.classList.remove('hidden');
    sidebar.style.display = 'flex';
    if (expandBtn) {
      expandBtn.classList.add('hidden');
      expandBtn.style.display = 'none';
    }
  } else {
    sidebar.classList.add('hidden');
    sidebar.style.display = 'none';
    if (expandBtn) {
      expandBtn.classList.remove('hidden');
      expandBtn.style.display = 'inline-flex';
    }
  }
  if (window.lucide) lucide.createIcons();
}

function dismissSimulationWelcome() {
  const welcomeCard = document.getElementById('simulation-welcome-card');
  if (welcomeCard) welcomeCard.classList.add('hidden');
  switchSimulationPart(1);
}

function dismissSimulationDirections() {
  const dirCard = document.getElementById('simulation-directions-card');
  const questionCard = document.getElementById('exam-question-card');
  if (dirCard) dirCard.classList.add('hidden');
  if (questionCard) questionCard.classList.remove('hidden');

  const pInfo = TOEIC_PARTS_INFO.find(p => p.part === activeSimulationPart) || TOEIC_PARTS_INFO[0];
  jumpToSimulationQuestion(pInfo.startQ);
}

function switchSimulationPart(partNum) {
  clearTimeout(window._examAudioAutoTimer);
  document.getElementById('exam-audio-player')?.pause();
  examAudioCluster = null;
  activeSimulationPart = partNum;
  const pInfo = TOEIC_PARTS_INFO.find(p => p.part === partNum) || TOEIC_PARTS_INFO[0];

  const welcomeCard = document.getElementById('simulation-welcome-card');
  const dirCard = document.getElementById('simulation-directions-card');
  const questionCard = document.getElementById('exam-question-card');

  if (welcomeCard) welcomeCard.classList.add('hidden');
  if (questionCard) questionCard.classList.add('hidden');

  if (dirCard) {
    const titleEl = document.getElementById('sim-directions-part-title');
    const textEl = document.getElementById('sim-directions-text');
    if (titleEl) titleEl.textContent = pInfo.shortName;
    if (textEl) textEl.textContent = pInfo.directions;
    dirCard.classList.remove('hidden');
  }

  renderSimulationDock();
  window.scrollTo({ top: 0, behavior: Motion.behavior() });
  if (window.lucide) lucide.createIcons();
}

function jumpToSimulationQuestion(qNum) {
  const welcomeCard = document.getElementById('simulation-welcome-card');
  const dirCard = document.getElementById('simulation-directions-card');
  const questionCard = document.getElementById('exam-question-card');

  if (welcomeCard) welcomeCard.classList.add('hidden');
  if (dirCard) dirCard.classList.add('hidden');
  if (questionCard) questionCard.classList.remove('hidden');

  const pInfo = TOEIC_PARTS_INFO.find(p => qNum >= p.startQ && qNum <= p.endQ);
  if (pInfo) activeSimulationPart = pInfo.part;

  const clusterIdx = testClusters.findIndex(c => qNum >= c.startQNum && qNum <= c.endQNum);
  if (clusterIdx !== -1) {
    activeClusterIndex = clusterIdx;
    renderActiveCluster();
    const fIdx = flatQuestions.findIndex(f => f.question.questionNumber === qNum);
    if (fIdx !== -1) activeQuestionIndex = fIdx;
    Drafts.save();

    setTimeout(() => {
      scrollToQuestion(qNum);
    }, 100);
  }

  renderSimulationDock();
}

let isDockCollapsed = false;

function toggleBottomDock(forceState) {
  const dock = document.getElementById('exam-bottom-dock');
  const icon = document.getElementById('dock-collapse-icon');
  if (!dock) return;

  isDockCollapsed = typeof forceState === 'boolean' ? forceState : !isDockCollapsed;

  if (isDockCollapsed) {
    dock.classList.add('dock-collapsed');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  } else {
    dock.classList.remove('dock-collapsed');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  }
  if (window.lucide) lucide.createIcons();
}

function renderSimulationDock() {
  const dockSimulation = document.getElementById('exam-dock-simulation');
  const singleDock = document.getElementById('exam-dock-single');
  const clusteredDock = document.getElementById('exam-dock-clustered');
  if (singleDock) singleDock.classList.add('hidden');
  if (clusteredDock) clusteredDock.classList.add('hidden');
  if (!dockSimulation) return;
  dockSimulation.classList.remove('hidden');

  // 1. Render Row 1: The 7 Part tabs
  const tabsContainer = document.getElementById('simulation-parts-tabs');
  if (tabsContainer) {
    tabsContainer.innerHTML = TOEIC_PARTS_INFO.map(p => {
      const isActive = p.part === activeSimulationPart;
      let partAnswered = 0;
      for (let q = p.startQ; q <= p.endQ; q++) {
        if (userAnswers[q]) partAnswered++;
      }
      const isAllDone = partAnswered === p.totalQ;

      return `
        <div onclick="switchSimulationPart(${p.part})" class="flex-shrink-0 px-4 py-2 cursor-pointer flex flex-col justify-center transition border-b-2 select-none ${isActive ? 'bg-indigo-50/90 border-[#5648ee]' : 'border-transparent hover:bg-slate-50'}">
          <div class="flex items-center gap-1.5 text-xs font-black ${isActive ? 'text-[#5648ee]' : 'text-slate-800'}">
            <span>${p.shortName}</span>
            ${isAllDone ? '<span class="text-emerald-500 font-black">✓</span>' : ''}
          </div>
          <div class="text-[11px] font-bold ${isActive ? 'text-[#5648ee]' : 'text-slate-400'} mt-0.5">
            ${partAnswered}/${p.totalQ} questions
          </div>
        </div>
      `;
    }).join('');
  }

  // 2. Render Row 2: Questions strip for activeSimulationPart
  const qBarContainer = document.getElementById('simulation-questions-bar');
  if (qBarContainer) {
    const activePartInfo = TOEIC_PARTS_INFO.find(p => p.part === activeSimulationPart) || TOEIC_PARTS_INFO[0];
    const currentQuestionObj = flatQuestions[activeQuestionIndex];
    const currentQNum = currentQuestionObj ? currentQuestionObj.question.questionNumber : -1;

    let pillsHtml = '';
    for (let qNum = activePartInfo.startQ; qNum <= activePartInfo.endQ; qNum++) {
      const isAnswered = !!userAnswers[qNum];
      const isCurrent = currentQNum === qNum;
      const isFlagged = flaggedQuestions.has(qNum);

      let pillClasses = 'min-w-[36px] h-8 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center relative cursor-pointer select-none border ';
      if (isCurrent) {
        pillClasses += 'ring-2 ring-[#5648ee] border-[#5648ee] text-[#5648ee] bg-indigo-50 font-black shadow-xs ';
      } else if (isAnswered) {
        pillClasses += 'bg-indigo-100 text-[#5648ee] border-indigo-200 font-bold ';
      } else {
        pillClasses += 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50 ';
      }

      pillsHtml += `
        <button onclick="jumpToSimulationQuestion(${qNum})" class="${pillClasses}" title="Câu hỏi ${qNum}">
          ${qNum}
          ${isFlagged ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border border-white"></span>' : ''}
        </button>
      `;
    }
    qBarContainer.innerHTML = pillsHtml;
  }
}

function pauseSimulationExam() {
  if (!canAnswer()) return;
  elapsedBeforeStart = updateExamTime();
  if (expired) return;
  isSimulationPaused = true;
  stopExamTimer();
  Drafts.save(true);
  clearTimeout(window._examAudioAutoTimer);
  const audio = document.getElementById('exam-audio-player');
  if (audio && !audio.paused) {
    audio.pause();
    const playIcon = document.getElementById('exam-audio-play-icon');
    if (playIcon) playIcon.setAttribute('data-lucide', 'play');
    if (window.lucide) lucide.createIcons();
  }

  // Show pause modal
  let pauseModal = document.getElementById('simulation-pause-modal');
  if (!pauseModal) {
    pauseModal = document.createElement('div');
    pauseModal.id = 'simulation-pause-modal';
    pauseModal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs';
    document.body.appendChild(pauseModal);
  }

  const answered = Object.keys(userAnswers).length;
  const total = flatQuestions.length || 200;

  pauseModal.innerHTML = `
    <div class="bg-white rounded-3xl p-8 max-w-md w-full text-center shadow-2xl animate-in fade-in zoom-in duration-150">
      <div class="w-16 h-16 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-4 border border-amber-200">
        <i data-lucide="pause" class="w-8 h-8 fill-current"></i>
      </div>
      <h3 class="text-xl font-black text-slate-900 mb-2">Đang tạm dừng bài thi</h3>
      <p class="text-xs text-slate-500 mb-6 leading-relaxed">
        Thời gian làm bài đã được tạm dừng. Bạn đã trả lời <strong class="text-slate-800">${answered}/${total}</strong> câu hỏi. Bạn có thể tiếp tục làm bài bất cứ khi nào sẵn sàng.
      </p>
      <div class="flex flex-col gap-3">
        <button onclick="resumeSimulationExam()" class="w-full py-3 rounded-2xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer">
          <i data-lucide="play" class="w-4 h-4 fill-current"></i> Tiếp tục làm bài
        </button>
        <button onclick="confirmSubmitExam()" class="w-full py-2.5 rounded-2xl border-2 border-[#5648ee] text-[#5648ee] hover:bg-indigo-50 font-bold text-xs transition cursor-pointer">
          Nộp bài ngay
        </button>
        <button onclick="confirmExitExam()" class="w-full py-2 rounded-xl text-slate-400 hover:text-slate-700 font-semibold text-xs transition cursor-pointer">
          Lưu và thoát
        </button>
      </div>
    </div>
  `;
  pauseModal.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function resumeSimulationExam() {
  if (!isSimulationPaused || submitting || expired) return;
  const pauseModal = document.getElementById('simulation-pause-modal');
  if (pauseModal) pauseModal.classList.add('hidden');
  isSimulationPaused = false;
  startExamTimer();
  Drafts.save(true);
}

function confirmSubmitExam() {
  if (submitting || expired) return;
  const pauseModal = document.getElementById('simulation-pause-modal');
  if (pauseModal) pauseModal.classList.add('hidden');

  let submitModal = document.getElementById('simulation-submit-modal');
  if (!submitModal) {
    submitModal = document.createElement('div');
    submitModal.id = 'simulation-submit-modal';
    submitModal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs';
    document.body.appendChild(submitModal);
  }

  const answered = Object.keys(userAnswers).length;
  const total = flatQuestions.length || 200;
  const unanswered = total - answered;

  submitModal.innerHTML = `
    <div class="bg-white rounded-3xl p-8 max-w-md w-full text-center shadow-2xl animate-in fade-in zoom-in duration-150">
      <div class="w-16 h-16 rounded-full bg-indigo-50 text-[#5648ee] flex items-center justify-center mx-auto mb-4 border border-indigo-200">
        <i data-lucide="send" class="w-8 h-8"></i>
      </div>
      <h3 class="text-xl font-black text-slate-900 mb-2">Xác nhận nộp bài thi</h3>
      <div class="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 mb-6 text-left">
        <div class="flex justify-between items-center text-xs font-bold text-slate-700 py-1 border-b border-slate-200/60">
          <span>Tổng số câu hỏi:</span>
          <span class="font-extrabold text-slate-900">${total} câu</span>
        </div>
        <div class="flex justify-between items-center text-xs font-bold text-slate-700 py-1 border-b border-slate-200/60">
          <span>Đã hoàn thành:</span>
          <span class="font-extrabold text-emerald-600">${answered} câu</span>
        </div>
        <div class="flex justify-between items-center text-xs font-bold text-slate-700 py-1">
          <span>Chưa trả lời:</span>
          <span class="font-extrabold ${unanswered > 0 ? 'text-rose-500' : 'text-slate-400'}">${unanswered} câu</span>
        </div>
      </div>
      ${unanswered > 0 ? `
        <p class="text-xs text-amber-600 bg-amber-50 p-3 rounded-xl border border-amber-200 mb-6 font-semibold">
          ⚠️ Bạn vẫn còn <strong>${unanswered}</strong> câu chưa chọn đáp án. Bạn có chắc chắn muốn kết thúc bài thi?
        </p>
      ` : `
        <p class="text-xs text-slate-500 mb-6">
          Tuyệt vời! Bạn đã hoàn thành tất cả các câu hỏi trong đề thi. Nhấn xác nhận để tính điểm TOEIC ngay.
        </p>
      `}
      <div class="flex flex-col sm:flex-row gap-3">
        <button onclick="closeModal('simulation-submit-modal'); resumeSimulationExam()" class="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs transition cursor-pointer">
          Tiếp tục làm bài
        </button>
        <button onclick="closeModal('simulation-submit-modal'); submitExam(true)" class="flex-1 py-3 rounded-2xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs shadow-md transition cursor-pointer">
          Xác nhận nộp bài
        </button>
      </div>
    </div>
  `;
  submitModal.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function formatTimerHHMMSS(totalSec) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sanitizeMediaUrl(url) {
  if (!url) return '';
  let clean = String(url).trim();
  if (clean.startsWith('//')) clean = 'https:' + clean;
  if (clean.startsWith('estudyme/')) clean = 'https://storage.googleapis.com/' + clean;
  clean = clean.replace(/storage\.googleapis\.com\/+/g, 'storage.googleapis.com/');
  if (!clean.startsWith('http://') && !clean.startsWith('https://') && !clean.startsWith('data:')) {
    if (clean.startsWith('/')) clean = clean.substring(1);
    clean = 'https://storage.googleapis.com/' + clean;
  }
  return clean;
}

function getCorrectLetter(ans) {
  return String(ans || '').trim().toUpperCase();
}

function normalizeChoices(choices) {
  return Array.isArray(choices) ? choices : [];
}

let examAudioCluster = null;
let examAudioListenersAttached = false;

function setupExamCardAudio(audioUrl) {
  const bar = document.getElementById('exam-card-audio-bar');
  const player = document.getElementById('exam-audio-player');
  const playIcon = document.getElementById('exam-audio-play-icon');
  const timeDisplay = document.getElementById('exam-audio-time-display');
  const scrubber = document.getElementById('exam-audio-scrubber');

  clearTimeout(window._examAudioAutoTimer);
  if (!audioUrl) {
    if (bar) bar.classList.add('hidden');
    if (player) player.pause();
    return;
  }

  if (bar) bar.classList.remove('hidden');
  const cleanUrl = sanitizeMediaUrl(audioUrl);
  if (player && (player.src !== cleanUrl || player.error)) {
    player.src = cleanUrl;
  }
  if (timeDisplay) timeDisplay.textContent = '00:00 / 00:00';
  if (scrubber) scrubber.value = 0;
  if (playIcon) playIcon.setAttribute('data-lucide', 'play');

  if (!examAudioListenersAttached && player) {
    examAudioListenersAttached = true;

    player.addEventListener('loadedmetadata', updateExamAudioTime);
    player.addEventListener('timeupdate', updateExamAudioTime);
    player.addEventListener('ended', () => {
      const pIcon = document.getElementById('exam-audio-play-icon');
      if (pIcon) pIcon.setAttribute('data-lucide', 'play');
      const sc = document.getElementById('exam-audio-scrubber');
      if (sc) sc.value = 0;
      if (window.lucide) lucide.createIcons();
    });
  }

  if (window.lucide) lucide.createIcons();

  // Auto-play audio when entering question/cluster if enabled
  const examView = document.getElementById('view-exam');
  if (examView && !examView.classList.contains('hidden') && getExamSettings().autoAudio && player && player.src) {
    window._examAudioAutoTimer = setTimeout(() => {
      const ev = document.getElementById('view-exam');
      if (ev && !ev.classList.contains('hidden') && player.src === cleanUrl && !isSimulationPaused && !expired) {
        player.currentTime = 0;
        player.play().then(() => {
          const pIcon = document.getElementById('exam-audio-play-icon');
          if (pIcon) pIcon.setAttribute('data-lucide', 'pause');
          if (window.lucide) lucide.createIcons();
        }).catch(err => console.log('Exam audio autoplay prevented:', err));
      }
    }, 150);
  }
}

function updateExamAudioTime() {
  const player = document.getElementById('exam-audio-player');
  const timeDisplay = document.getElementById('exam-audio-time-display');
  const scrubber = document.getElementById('exam-audio-scrubber');
  if (!player) return;

  const cur = formatAudioTime(player.currentTime || 0);
  const dur = formatAudioTime(player.duration || 0);
  if (timeDisplay) timeDisplay.textContent = `${cur} / ${dur}`;

  if (scrubber && player.duration) {
    scrubber.value = Math.floor((player.currentTime / player.duration) * 100);
  }
}

function toggleExamAudio() {
  const player = document.getElementById('exam-audio-player');
  const playIcon = document.getElementById('exam-audio-play-icon');
  if (!player || !player.src) return;

  if (player.paused) {
    player.play().catch(e => console.log('Audio play error:', e));
    if (playIcon) playIcon.setAttribute('data-lucide', 'pause');
  } else {
    player.pause();
    if (playIcon) playIcon.setAttribute('data-lucide', 'play');
  }
  if (window.lucide) lucide.createIcons();
}

function seekExamAudio(val) {
  const player = document.getElementById('exam-audio-player');
  if (player && player.duration) {
    player.currentTime = (val / 100) * player.duration;
  }
}

function toggleExamMute() {
  const player = document.getElementById('exam-audio-player');
  const volIcon = document.getElementById('exam-audio-vol-icon');
  if (!player) return;

  player.muted = !player.muted;
  if (volIcon) {
    volIcon.setAttribute('data-lucide', player.muted ? 'volume-x' : 'volume-2');
    if (window.lucide) lucide.createIcons();
  }
}

// Render active cluster (Exact EstudyMe Layout for both Single and Grouped parts)
function renderActiveCluster() {
  if (!testClusters[activeClusterIndex]) return;

  const cluster = testClusters[activeClusterIndex];

  // Changing an answer or a flag must never rewind the current recording.
  const audioSrc = cluster.audioUrl || (cluster.questions[0] && cluster.questions[0].audioUrl);
  if (cluster !== examAudioCluster) {
    Motion.step(document.getElementById('exam-question-card'),activeClusterIndex);
    examAudioCluster = cluster;
    activeQuestionIndex = flatQuestions.findIndex(f => f.clusterIndex === activeClusterIndex);
    if (!isSimulationMode) activeSimulationPart = cluster.questions[0]?.part || 1;
    window.MediaHelp?.reset();
    setupExamCardAudio(audioSrc);
  }
  Drafts.save();
  applyShortcutHintsVisibility();

  Pace.focus(activeQuestionIndex);
  // 2. Reading Passage (Part 6 & 7)
  const passageWrap = document.getElementById('exam-passage-wrap');
  const passageText = document.getElementById('exam-passage-text');
  if (cluster.passageHtml && passageWrap && passageText) {
    passageWrap.classList.remove('hidden');
    passageText.innerHTML = cluster.passageHtml;
  } else if (passageWrap) {
    passageWrap.classList.add('hidden');
  }

  // 3. Shared Image (e.g. photo for Part 1 or diagram for cluster)
  const imgWrap = document.getElementById('exam-img-wrap');
  const imgEl = document.getElementById('exam-img');
  const cleanClusterImg = sanitizeMediaUrl(cluster.imageUrl || (cluster.type === 'single' ? cluster.questions[0].imageUrl : ''));
  if (cleanClusterImg && imgWrap && imgEl) {
    imgWrap.classList.remove('hidden');
    imgEl.src = cleanClusterImg;
  } else if (imgWrap) {
    imgWrap.classList.add('hidden');
  }

  // 4. Sub-questions Container
  const container = document.getElementById('exam-cluster-questions-container');
  if (!container) return;

  container.innerHTML = cluster.questions.map((subQ, subIdx) => {
    const qNum = subQ.questionNumber;
    const isFlagged = flaggedQuestions.has(qNum);
    const userAns = userAnswers[qNum];
    const correctLetter = getCorrectLetter(subQ.correctAnswer);
    const choicesList = normalizeChoices(subQ.choices);
    const promptText = (subQ.questionText || '').trim();

    // Specific sub-question image if any and different from cluster image
    const cleanSubImg = sanitizeMediaUrl(subQ.imageUrl);
    const showSubImg = cleanSubImg && cleanSubImg !== cleanClusterImg;
    const subImgHtml = showSubImg ? `
      <div class="w-full flex items-center justify-center my-3">
        <div class="inline-flex p-1 rounded-2xl bg-white border border-slate-200/90 shadow-2xs max-w-[420px] max-h-[300px]">
          <img src="${cleanSubImg}" alt="Question Image" class="max-h-64 object-contain rounded-xl">
        </div>
      </div>
    ` : '';

    // Find correct choice text
    let correctText = '';
    const correctChoiceObj = choicesList.find(c => (c.letter || 'A') === correctLetter);
    if (correctChoiceObj && correctChoiceObj.text) {
      correctText = correctChoiceObj.text;
    }

    // Choices HTML
    const choicesHtml = choicesList.length === 1 ? writtenAnswerField(subQ, userAns) : choicesList.map(c => {
      const letter = c.letter || 'A';
      const text = (c.text || '').trim();
      const isSelected = userAns === letter;
      const isAudioOnly = !text;

      let extraClass = '';
      let circleContent = '';

      if (userAns) {
        if (isPracticeMode) {
          extraClass += ' graded';
          if (letter === correctLetter) {
            extraClass += ' correct';
            circleContent = '✓';
          } else if (isSelected && letter !== correctLetter) {
            extraClass += ' wrong';
            circleContent = '✕';
          }
        } else if (isSelected) {
          extraClass += ' selected';
          circleContent = '●';
        }
      }

      const displayLabel = isAudioOnly ? `(${letter})` : `<strong class="font-bold mr-1.5">(${letter})</strong> ${text}`;

      return `
        <div onclick="selectExamChoice(${qNum}, '${letter}')" class="exam-choice-item flex items-center gap-3.5 p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 hover:border-indigo-400 hover:bg-slate-50/80 transition cursor-pointer select-none ${extraClass}">
          <div class="exam-radio-circle w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center flex-shrink-0 text-xs font-black transition">
            ${circleContent}
          </div>
          <span class="text-sm sm:text-base font-semibold text-slate-800">${displayLabel}</span>
        </div>
      `;
    }).join('');

    // Explanations (Practice Mode)
    let explanationHtml = '';
    if (isPracticeMode && userAns) {
      const sections = parseExplanationSections(subQ, cluster);
      let accordionsHtml = '';
      if (sections.length === 0) {
        accordionsHtml = '<p class="text-slate-500 italic text-sm">Không có giải thích chi tiết cho câu hỏi này.</p>';
      } else {
        accordionsHtml = sections.map((sec, idx) => `
          <div class="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
            <button type="button" aria-expanded="${!sec.collapsed}" onclick="toggleAccordion('acc-q-${qNum}-${idx}')" class="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50/70 transition cursor-pointer">
              <div class="flex items-center gap-3">
                <span class="w-6 h-6 rounded-full bg-[#5648ee] text-white flex items-center justify-center text-xs font-black flex-shrink-0">
                  ${sec.num}
                </span>
                <span class="text-sm font-black text-slate-900">${sec.title}</span>
              </div>
              <i id="acc-icon-acc-q-${qNum}-${idx}" data-lucide="${sec.collapsed ? 'chevron-down' : 'chevron-up'}" class="w-4 h-4 text-slate-400 transition-transform"></i>
            </button>
            <div id="acc-body-acc-q-${qNum}-${idx}" class="${sec.collapsed ? 'hidden ' : ''}acc-content px-5 pb-5 pt-1 text-sm text-slate-700 leading-relaxed border-t border-slate-100/60 overflow-x-auto">
              ${sec.content}
            </div>
          </div>
        `).join('');
      }

      explanationHtml = `
        <div id="exam-explanation-${qNum}" class="mt-5 pt-5 border-t border-slate-100">
          <div class="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-2">
            <i data-lucide="users" class="w-4 h-4 text-slate-400"></i>
            <span>Giải thích đáp án</span>
          </div>
          <div class="text-sm font-extrabold text-slate-900 mb-1">
            Đáp án đúng: <span class="text-emerald-600 font-black">${choicesList.length === 1 ? '' : '(' + correctLetter + ')'}</span> <span class="font-medium text-slate-700">${correctText}</span>
          </div>
          <button type="button" onclick="toggleSubQuestionExplanation(${qNum})" class="text-xs font-bold text-[#5648ee] hover:underline flex items-center gap-1 mb-4 cursor-pointer">
            <span id="exam-toggle-explain-text-${qNum}">Ẩn Giải thích</span>
            <i id="exam-toggle-explain-icon-${qNum}" data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </button>
          <div id="exam-accordions-${qNum}" class="flex flex-col gap-3.5 w-full">
            ${accordionsHtml}
          </div>
        </div>
      `;
    }

    return `
      <div onpointerdown="Pace.focus(${qNum}-1)" onfocusin="Pace.focus(${qNum}-1)" id="q-block-${qNum}" class="subquestion-block ${subIdx > 0 ? 'pt-8 border-t border-slate-100/90' : ''}">
        <div class="flex items-center justify-between mb-3">
          <div class="text-base font-extrabold text-slate-900">Câu hỏi ${qNum}.</div>
          <button onclick="toggleFlagQuestion(${qNum})" class="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition cursor-pointer" title="Đánh dấu câu hỏi này">
            <i id="exam-flag-icon-${qNum}" data-lucide="flag" class="w-5 h-5 ${isFlagged ? 'text-rose-500 fill-rose-500' : 'text-slate-400'}"></i>
          </button>
        </div>

        ${promptText ? `<div class="text-base font-bold text-slate-900 mb-4 leading-relaxed">${promptText}</div>` : ''}
        ${subImgHtml}

        <div id="exam-choices-${qNum}" class="flex flex-col gap-3 w-full">
          ${choicesHtml}
        </div>

        ${isPracticeMode ? Portal.issueButton(currentTest.topicId,subQ) : ''}
        ${isPracticeMode ? Studio.noteButton(currentTest.topicId,subQ) : ''}
        ${isPracticeMode && userAns ? Tutor.button(currentTest.topicId, {...subQ,userAnswer:userAns},cluster) : ''}
        ${explanationHtml}
      </div>
    `;
  }).join('');

  // Floating Next Question Button
  updateFloatingNextButton();

  updateExamDock();
  const drawer = document.getElementById('exam-palette-drawer');
  if (drawer && !drawer.classList.contains('hidden')) renderExamPalette();
  if (window.lucide) lucide.createIcons();
}

// Backward compatibility alias
function renderActiveQuestion() {
  renderActiveCluster();
}

function escapeAnswer(text) {
  return String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function writtenAnswerField(q, value) {
  if (!isPracticeMode) {
    return `<label class="block text-xs text-slate-500">
      <input maxlength="500" autocomplete="off" aria-label="Câu trả lời"
        class="block w-full border rounded-xl p-3 mb-2 text-base text-slate-800" placeholder="Nhập câu trả lời…"
        value="${escapeAnswer(value)}" oninput="updateWrittenAnswer(${q.questionNumber}, this.value)">
      Đáp án tự lưu trên trang này khi bạn nhập. Bài được chấm theo đáp án mẫu.
    </label>`;
  }
  const locked = Boolean(value);
  return `<form class="flex flex-wrap gap-2" onsubmit="saveWrittenAnswer(${q.questionNumber}, this.elements.answer.value); return false">
    <input name="answer" required maxlength="500" autocomplete="off" aria-label="Câu trả lời"
      class="min-w-0 flex-1 border rounded-xl p-3 text-slate-800" placeholder="Nhập câu trả lời…"
      value="${escapeAnswer(value)}" ${locked ? 'readonly' : ''}>
    ${locked ? (Study.correct(q, value) ? '✓ Đúng' : '✕ Sai') :
      '<button type="submit" class="rounded-xl bg-indigo-600 font-bold text-white px-4 py-2">Lưu đáp án</button>'}
    <p class="w-full text-xs text-slate-500">Chấm theo đáp án mẫu. Nhấn Enter hoặc Lưu đáp án để xác nhận.</p>
  </form>`;
}

function updateWrittenAnswer(number, value) {
  if (isPracticeMode || !canAnswer()) return;
  const answered = Boolean(userAnswers[number]);
  if (value.trim()) userAnswers[number] = value.trim();
  else delete userAnswers[number];
  Drafts.save();
  if (answered !== Boolean(userAnswers[number])) updateExamDock();
}

function saveWrittenAnswer(number, value) {
  if (!canAnswer() || !value.trim() || (isPracticeMode && userAnswers[number])) return;
  userAnswers[number] = value.trim();
  renderActiveCluster();
}

function selectExamChoice(qNumOrLetter, maybeLetter) {
  if (!canAnswer()) return;
  let qNum, letter;
  if (typeof qNumOrLetter === 'string' && maybeLetter === undefined) {
    const cluster = testClusters[activeClusterIndex];
    if (cluster && cluster.questions[0]) {
      qNum = cluster.questions[0].questionNumber;
      letter = qNumOrLetter;
    } else {
      return;
    }
  } else {
    qNum = qNumOrLetter;
    letter = maybeLetter;
  }

  const q = flatQuestions[qNum - 1]?.question;
  if (!q || q.choices.length === 1 || !q.choices.some(c => c.letter === letter)) return;
  if (isPracticeMode && userAnswers[qNum]) {
    return; // Already answered in practice mode
  }

  userAnswers[qNum] = letter;
  recordStreakActivity('làm bài thi');
  const fIdx = flatQuestions.findIndex(f => f.question.questionNumber === qNum);
  if (fIdx !== -1) activeQuestionIndex = fIdx;

  renderActiveCluster();
}

function toggleFlagQuestion(qNum) {
  if (flaggedQuestions.has(qNum)) {
    flaggedQuestions.delete(qNum);
  } else {
    flaggedQuestions.add(qNum);
  }
  renderActiveCluster();
}

function toggleSubQuestionExplanation(qNum) {
  const container = document.getElementById(`exam-accordions-${qNum}`);
  const textEl = document.getElementById(`exam-toggle-explain-text-${qNum}`);
  const iconEl = document.getElementById(`exam-toggle-explain-icon-${qNum}`);
  if (!container) return;

  const isHidden = container.classList.contains('hidden');
  if (isHidden) {
    container.classList.remove('hidden');
    if (textEl) textEl.textContent = 'Ẩn Giải thích';
    if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-down');
  } else {
    container.classList.add('hidden');
    if (textEl) textEl.textContent = 'Xem Giải thích';
    if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-right');
  }
  if (window.lucide) lucide.createIcons();
}

function scrollToQuestion(qNum) {
  if(flatQuestions[qNum-1]?.clusterIndex===activeClusterIndex) activeQuestionIndex=qNum-1;
  Pace.focus(qNum-1);
  const el = document.getElementById(`q-block-${qNum}`);
  if (el) {
    el.scrollIntoView({ behavior: Motion.behavior(), block: 'center' });
  }
}

function switchCluster(cIdx) {
  if (cIdx < 0 || cIdx >= testClusters.length) return;
  activeClusterIndex = cIdx;
  if (isSimulationMode) {
    const cluster = testClusters[cIdx];
    if (cluster) {
      const qNum = cluster.startQNum;
      const pInfo = TOEIC_PARTS_INFO.find(p => qNum >= p.startQ && qNum <= p.endQ);
      if (pInfo && pInfo.part !== activeSimulationPart) {
        activeSimulationPart = pInfo.part;
      }
    }
  }
  renderActiveCluster();
  window.scrollTo({ top: 0, behavior: Motion.behavior() });
}

function nextExamQuestion() {
  const cluster = testClusters[activeClusterIndex];
  if (!cluster) return;

  // Find first unanswered question in current cluster
  const firstUnanswered = cluster.questions.find(q => !userAnswers[q.questionNumber]);
  if (firstUnanswered) {
    scrollToQuestion(firstUnanswered.questionNumber);
    return;
  }

  // All in current cluster answered, advance to next cluster
  if (activeClusterIndex < testClusters.length - 1) {
    activeClusterIndex++;
    if (isSimulationMode) {
      const nextCluster = testClusters[activeClusterIndex];
      if (nextCluster) {
        const qNum = nextCluster.startQNum;
        const pInfo = TOEIC_PARTS_INFO.find(p => qNum >= p.startQ && qNum <= p.endQ);
        if (pInfo && pInfo.part !== activeSimulationPart) {
          activeSimulationPart = pInfo.part;
        }
      }
    }
    renderActiveCluster();
    window.scrollTo({ top: 0, behavior: Motion.behavior() });
  } else {
    if (isSimulationMode) {
      confirmSubmitExam();
    } else {
      submitExam();
    }
  }
}

function updateFloatingNextButton() {
  const floatingBtn = document.getElementById('exam-floating-next-btn');
  if (!floatingBtn) return;

  const cluster = testClusters[activeClusterIndex];
  if (!cluster) return;

  const isLastCluster = activeClusterIndex === testClusters.length - 1;
  const allAnsweredInCluster = cluster.questions.every(q => !!userAnswers[q.questionNumber]);

  floatingBtn.classList.remove('hidden');
  if (isLastCluster && allAnsweredInCluster) {
    floatingBtn.innerHTML = '<span>Nộp bài & Xem kết quả</span> <i data-lucide="check-circle" class="w-4 h-4"></i>';
  } else {
    floatingBtn.innerHTML = '<span>Câu tiếp theo</span> <i data-lucide="chevron-right" class="w-4 h-4"></i>';
  }
  if (window.lucide) lucide.createIcons();
}

// Keep the original markup and text. Only align unambiguous, matching sequences.
function readingColumn(html, listening) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  // Imported translator IDs repeat across questions. Do not clone those IDs into rows.
  root.querySelectorAll('[id="tw-target-text"]').forEach(el => el.removeAttribute('id'));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const heading = nodes.find(n => n.data.trim());
  if (heading && /^(?:Transcript|Bản dịch|Detailed Explanation|Giải thích chi tiết|Explanation|Giải thích|Bản giải thích tiếng Việt)\s*:?$/i.test(heading.data.trim())) {
    const label = document.createElement('span');
    label.className = 'reading-label reading-original';
    heading.replaceWith(label);
    label.append(heading);
  }
  // CSS :first-child and :last-child ignore text nodes around a line break.
  // Preserve internal breaks in addresses, dialogue and multi-line passages.
  for (const br of root.querySelectorAll('br')) {
    let prev = br.previousSibling;
    while (prev?.nodeType === 3 && !prev.textContent.trim()) prev = prev.previousSibling;
    if (!prev || prev.matches?.('.reading-original') ||
        (heading && prev.contains(heading) && prev.textContent.trim() === heading.data.trim() && heading.parentElement?.classList.contains('reading-original'))) {
      br.classList.add('reading-edge-break');
    }
  }
  for (const node of nodes) {
    if (node.parentElement?.closest('pre,code,script,style')) continue;
    // Add visual breaks only between sentences in long runs of text.
    if (node.length > 430 && typeof Intl.Segmenter === 'function') {
      let start = 0;
      const breaks = [];
      for (const {index} of new Intl.Segmenter('vi',{granularity:'sentence'}).segment(node.data)) {
        if (index - start >= 200 && node.length - index > 90) {
          breaks.push(index);
          start = index;
        }
      }
      for (const index of breaks.reverse()) {
        const rest = node.splitText(index);
        const gap = document.createElement('span');
        gap.className = 'reading-break';
        rest.before(gap);
        nodes.push(rest);
      }
    }
    const pattern = listening
      ? /\bQ\d{1,3}\b|\(\d{1,3}\)|\([A-D]\)|^\s*[A-D]\.(?=\s|$)|(?<!\p{L})(?:[MW]|Man|Woman|Nam|Nữ)\d?\s*:/gu
      : /\([A-D]\)|^\s*[A-D]\.(?=\s|$)/g;
    for (const match of [...node.data.matchAll(pattern)].reverse()) {
      const marker = node.splitText(match.index);
      marker.splitText(match[0].length);
      const span = document.createElement('span');
      span.className = 'reading-marker';
      const cue = match[0].trim().replace(/\s/g,'');
      if (cue.endsWith(':')) span.dataset.turn = cue.replace(/^(Nam|Man)/,'M').replace(/^(Nữ|Woman)/,'W');
      else if (/^Q/.test(cue)) span.dataset.question = cue;
      else if (/[A-D]/.test(cue)) span.dataset.choice = cue.match(/[A-D]/)[0];
      marker.replaceWith(span);
      span.append(marker);
    }
  }
  const marks = [...root.querySelectorAll('.reading-marker')];
  return {root, marks, listening, html:template.innerHTML};
}

function alignedReadings(en, vi) {
  const whole = [[en.html, vi.html]];
  if ([en,vi].some(col => col.root.querySelector('table,ul,ol,pre,img,video,[id]'))) return whole;
  // Prefer whole speaker turns to splitting a conversation mid-sentence.
  for (const key of ['turn','question','choice']) {
    const [left,right] = [en,vi].map(col => col.marks.filter(m => m.dataset[key]));
    if (left.length < 2 && right.length < 2) continue;
    if (left.length !== right.length || left.some((m,i) => m.dataset[key] !== right[i].dataset[key])) return whole;
    if (key === 'choice' && !/^ABC(D)?$/.test(left.map(m=>m.dataset.choice).join(''))) return whole;
    // In reading explanations (A)–(D) may be inline references, not a list.
    if (key === 'choice' && !en.listening) {
      const startsLine = marker => {
        for (let node = marker; node.parentElement; node = node.parentElement) {
          let prev = node.previousSibling;
          while (prev?.nodeType === 3 && !prev.textContent.trim()) prev = prev.previousSibling;
          if (prev) return prev.nodeName === 'BR';
          if (node.parentElement.matches('p,div,li')) return true;
        }
        return true;
      };
      if (![...left,...right].every(startsLine)) return whole;
    }
    // Separate the Part 2 prompt only when both columns have a real lead-in.
    const hasPrompt = (col,mark) => {
      const range = document.createRange();
      range.selectNodeContents(col.root);
      range.setEndBefore(mark);
      return range.toString().replace(/Transcript|Bản dịch|[:\s]/gi,'').length > 0;
    };
    const prompt = key === 'choice' && hasPrompt(en,left[0]) && hasPrompt(vi,right[0]);
    function segments(root, marks) {
      // Keep any introduction with the first cue.
      const range = document.createRange();
      const parts = [];
      for (let i = marks.length - 1; i >= 0; i--) {
        range.selectNodeContents(root);
        if (i || prompt) range.setStartBefore(marks[i]);
        const box = document.createElement('div');
        box.append(range.extractContents());
        parts.unshift(box.innerHTML);
      }
      if (prompt) {
        const lead = document.createElement('div');
        lead.append(root);
        parts.unshift(lead.innerHTML);
      }
      return parts;
    }
    const a = segments(en.root,left), b = segments(vi.root,right);
    return a.map((html,i) => [html,b[i]]);
  }
  return whole;
}

function renderReadings(en, vi, listening = true) {
  const left = listening ? 'Transcript' : 'Giải thích (Tiếng Anh)';
  const right = listening ? 'Bản dịch' : 'Giải thích (Tiếng Việt)';
  if (!en || !vi) {
    const lang = en ? 'en' : 'vi';
    return `<div class="reading-pairs"><div class="reading-cell" lang="${lang}">${readingColumn(en || vi,listening).html}</div></div>`;
  }
  const rows = alignedReadings(readingColumn(en,listening),readingColumn(vi,listening));
  const label = (html,title) => html.includes('reading-original') ? '' : `<div class="reading-label" lang="vi">${title}</div>`;
  return '<div class="reading-pairs">' + rows.map(([a,b]) => `
    <div class="reading-row">
      <div class="reading-cell" lang="en">${label(a,left)}${a}</div>
      <div class="reading-cell" lang="vi">${label(b,right)}${b}</div>
    </div>`).join('') + '</div>';
}

function parseExplanationSections(q, group) {
  const rawVi = typeof (q.explanationViHtml || q.transcriptViHtml || (group && group.transcriptViHtml) || '') === 'string'
    ? (q.explanationViHtml || q.transcriptViHtml || (group && group.transcriptViHtml) || '').trim() : '';
  const rawEn = typeof (q.explanationHtml || q.transcriptHtml || (group && group.transcriptHtml) || '') === 'string'
    ? (q.explanationHtml || q.transcriptHtml || (group && group.transcriptHtml) || '').trim() : '';

  let viData = null;
  let enData = null;

  if (rawVi.startsWith('#json-mode')) {
    try {
      viData = JSON.parse(rawVi.substring(10));
    } catch(e) {}
  }
  if (rawEn.startsWith('#json-mode')) {
    try {
      enData = JSON.parse(rawEn.substring(10));
    } catch(e) {}
  }

  // Canonical 5 sections of EstudyMe (Matches media_1794824421115_8b36f99e.jpg etc.)
  const canonicalOrder = [
    { key: 'Chiến Thuật Làm Bài', altKey: 'Strategy', defaultTitle: 'Chiến Thuật Làm Bài' },
    { key: 'Bản Dịch', altKey: 'Transcript', defaultTitle: 'Bản Dịch & Transcript Song Ngữ' },
    { key: 'Đáp Án & Phân Tích', altKey: 'Answers & Analysis', defaultTitle: 'Đáp Án & Phân Tích' },
    { key: 'Từ Vựng Cần Nhớ', altKey: 'Vocabulary Builder', defaultTitle: 'Từ Vựng Cần Nhớ' },
    { key: 'Ngữ Pháp', altKey: 'Grammar Focus', defaultTitle: 'Ngữ Pháp' }
  ];

  const sections = [];

  if (viData || enData) {
    const dataSource = viData || {};
    const fallbackSource = enData || {};

    let index = 1;
    for (const c of canonicalOrder) {
      if (c.key === 'Bản Dịch') {
        const viTrans = dataSource['Bản Dịch'] || fallbackSource['Bản Dịch'] || '';
        const enTrans = fallbackSource['Transcript'] || dataSource['Transcript'] || '';

        if (viTrans && enTrans) {
          sections.push({
            num: index++,
            title: 'Bản Dịch & Transcript Song Ngữ',
            content: renderReadings(enTrans, viTrans)
          });
          continue;
        } else if (viTrans || enTrans) {
          sections.push({
            num: index++,
            title: viTrans ? 'Bản Dịch' : 'Transcript',
            content: viTrans || enTrans
          });
          continue;
        }
      }

      const content = dataSource[c.key] || dataSource[c.altKey] || fallbackSource[c.key] || fallbackSource[c.altKey];
      if (content) {
        sections.push({
          num: index++,
          title: c.defaultTitle,
          content: content
        });
      }
    }

    // Check for any extra custom keys
    for (const [k, v] of Object.entries(dataSource)) {
      if (!canonicalOrder.some(c => c.key === k || c.altKey === k) && v) {
        sections.push({
          num: index++,
          title: k,
          content: v
        });
      }
    }
  }

  if (!sections.length) {
    const sharedAudio = q.part === 3 || q.part === 4;
    const shared = group || q;
    const speech = sharedAudio ? (shared.transcriptHtml || '').trim() : '';
    const translated = sharedAudio || q.part === 6 ? (shared.transcriptViHtml || '').trim() : '';
    const add = (title, en, vi, listening, collapsed = false) => {
      if (!en && !vi) return;
      sections.push({num:sections.length + 1, title, collapsed, content:renderReadings(en,vi,listening)});
    };
    const explanation = (en,vi) => add(en && vi ? 'Giải thích song ngữ' : en ? 'Giải thích tiếng Anh' : 'Giải thích tiếng Việt', en,vi,false);
    if (speech || translated) {
      // A question may have a separate explanation, a copy of the passage, or both.
      explanation(rawEn === speech ? '' : rawEn, rawVi === translated ? '' : rawVi);
      const title = speech ? (translated ? 'Transcript & Bản dịch' : 'Transcript') : 'Bản dịch đoạn văn';
      add(title, speech, translated, sharedAudio, sections.length > 0);
    } else if (q.part === 1 || q.part === 2 || sharedAudio || (!q.part && (q.audioUrl || group?.audioUrl))) {
      add(rawEn && rawVi ? 'Transcript & Bản dịch' : rawEn ? 'Transcript' : 'Bản dịch', rawEn, rawVi, true);
    } else {
      explanation(rawEn,rawVi);
    }
  }

  return sections;
}

function toggleAccordion(id) {
  const body = document.getElementById(`acc-body-${id}`);
  const icon = document.getElementById(`acc-icon-${id}`);
  if (!body) return;

  const isHidden = body.classList.contains('hidden');
  body.previousElementSibling?.setAttribute('aria-expanded',String(isHidden));
  if (isHidden) {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  } else {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  }
  if (window.lucide) lucide.createIcons();
}

function toggleExamDrawer(forceState) {
  const drawer = document.getElementById('exam-palette-drawer');
  const icon = document.getElementById('exam-drawer-icon');
  if (!drawer) return;

  const isHidden = drawer.classList.contains('hidden');
  const shouldOpen = typeof forceState === 'boolean' ? forceState : isHidden;

  if (shouldOpen) {
    drawer.classList.remove('hidden');
    renderExamPalette();
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    drawer.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
  if (window.lucide) lucide.createIcons();
}

let currentPaletteFilter = 'all';

function renderExamPalette(filterPart) {
  if (filterPart !== undefined) currentPaletteFilter = filterPart;
  const grid = document.getElementById('exam-palette-grid');
  if (!grid) return;

  const isFullOrMini = ['full','mini','placement'].includes(currentTest?.kind) || (currentTest?.kind==='custom' && flatQuestions[0]?.question.part);
  if (!isFullOrMini) {
    grid.className = 'grid grid-cols-6 sm:grid-cols-10 gap-2 max-h-64 overflow-y-auto p-1';
    grid.innerHTML = flatQuestions.map((item, idx) => {
      const qNum = item.question.questionNumber;
      const userAns = userAnswers[qNum];
      const isCurrent = idx === activeQuestionIndex;
      const isFlagged = flaggedQuestions.has(qNum);

      let bg = 'bg-slate-100 text-slate-700 border-slate-200';
      if (userAns) {
        if (isPracticeMode) {
          if (Study.correct(item.question, userAns)) bg = 'bg-emerald-500 text-white border-emerald-600';
          else bg = 'bg-rose-500 text-white border-rose-600';
        } else {
          bg = 'bg-[#5648ee] text-white border-[#5648ee]';
        }
      }
      const ring = isCurrent ? 'ring-2 ring-[#5648ee] ring-offset-2' : '';
      const flagDot = isFlagged ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white"></span>' : '';

      return `
        <button onclick="jumpToExamQuestion(${idx})" class="relative h-9 rounded-xl border font-black text-xs transition flex items-center justify-center ${bg} ${ring}">
          ${idx + 1}
          ${flagDot}
        </button>
      `;
    }).join('');
    return;
  }

  // Multi-part TOEIC Exam: Grouped cleanly by Part!
  grid.className = 'flex flex-col gap-4 max-h-[60vh] overflow-y-auto p-1';

  const indexed = flatQuestions.map((fq, flatIdx) => ({ ...fq, flatIdx }));
  const parts = TOEIC_PARTS_INFO.map(p => {
    const questions = indexed.filter(fq => fq.question.part === p.part);
    const answeredCount = questions.filter(fq => userAnswers[fq.question.questionNumber]).length;
    return { ...p, questions, totalQ: questions.length, answeredCount,
      startQ: questions[0]?.question.questionNumber, endQ: questions.at(-1)?.question.questionNumber };
  }).filter(p => p.totalQ);

  // Top Filter Tabs (Jump or isolate a Part)
  const tabsHtml = `
    <div class="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-100 flex-shrink-0">
      <button onclick="renderExamPalette('all')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${currentPaletteFilter === 'all' ? 'bg-[#5648ee] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
        Tất cả (${flatQuestions.length})
      </button>
      ${parts.map(p => `
        <button onclick="renderExamPalette(${p.part})" class="px-2.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${currentPaletteFilter === p.part ? 'bg-[#5648ee] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
          <span>${p.shortName}</span>
          <span class="text-[10px] font-black ${p.answeredCount === p.totalQ ? 'text-emerald-500' : 'opacity-70'}">(${p.answeredCount}/${p.totalQ})</span>
        </button>
      `).join('')}
    </div>
  `;

  const partsToRender = currentPaletteFilter === 'all' ? parts : parts.filter(p => p.part === currentPaletteFilter);

  const sectionsHtml = partsToRender.map(p => {
    const btns = p.questions.map(item => {
      const qNum = item.question.questionNumber;
      const userAns = userAnswers[qNum];
      const isCurrent = item.flatIdx === activeQuestionIndex;
      const isFlagged = flaggedQuestions.has(qNum);

      let bg = 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300';
      if (userAns) {
        if (isPracticeMode) {
          if (Study.correct(item.question, userAns)) bg = 'bg-emerald-500 text-white border-emerald-600';
          else bg = 'bg-rose-500 text-white border-rose-600';
        } else {
          bg = 'bg-[#5648ee] text-white border-[#5648ee]';
        }
      }
      const ring = isCurrent ? 'ring-2 ring-[#5648ee] ring-offset-2' : '';
      const flagDot = isFlagged ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border border-white"></span>' : '';

      return `
        <button onclick="jumpToExamQuestion(${item.flatIdx})" class="relative h-9 rounded-xl border font-black text-xs transition flex items-center justify-center cursor-pointer ${bg} ${ring}" title="Câu hỏi ${qNum}">
          ${qNum}
          ${flagDot}
        </button>
      `;
    }).join('');

    return `
      <div class="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3">
        <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/60">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-indigo-100 text-[#5648ee]">${p.shortName}</span>
            <span class="text-xs font-black text-slate-800">${p.name} (Câu ${p.startQ} - ${p.endQ})</span>
          </div>
          <span class="text-[11px] font-bold text-slate-500">Đã làm: <strong class="text-[#5648ee] font-black">${p.answeredCount}/${p.totalQ}</strong></span>
        </div>
        <div class="grid grid-cols-6 sm:grid-cols-10 gap-2">
          ${btns}
        </div>
      </div>
    `;
  }).join('');

  grid.innerHTML = tabsHtml + sectionsHtml;
}

function jumpToExamQuestion(idx) {
  if (idx < 0 || idx >= flatQuestions.length) return;
  const item = flatQuestions[idx];
  if (item && item.clusterIndex !== undefined) {
    if (isSimulationMode || flatQuestions.length >= 180) {
      const qNum = item.question.questionNumber;
      jumpToSimulationQuestion(qNum);
      toggleExamDrawer(false);
      return;
    }
    activeClusterIndex = item.clusterIndex;
    renderActiveCluster();
    activeQuestionIndex=idx;
    scrollToQuestion(item.question.questionNumber);
    Drafts.save();
  }
  toggleExamDrawer(false);
}

function updateExamDock() {
  if (isSimulationMode || flatQuestions.length >= 180) {
    renderSimulationDock();
    return;
  }
  const dockSimulation = document.getElementById('exam-dock-simulation');
  if (dockSimulation) dockSimulation.classList.add('hidden');

  if (testClusters.length === 0) return;

  const isMultiQuestionClustered = testClusters.some(c => c.questions.length > 1);
  const clusteredDock = document.getElementById('exam-dock-clustered');
  const singleDock = document.getElementById('exam-dock-single');

  // Compute total counts
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalAnswered = 0;
  const totalQuestions = flatQuestions.length;

  flatQuestions.forEach(item => {
    const q = item.question;
    const u = userAnswers[q.questionNumber];
    if (u) {
      totalAnswered++;
      if (Study.correct(q, u)) totalCorrect++;
      else totalWrong++;
    }
  });
  const totalUnanswered = totalQuestions - totalAnswered;

  if (isMultiQuestionClustered && clusteredDock && singleDock) {
    singleDock.classList.add('hidden');
    clusteredDock.classList.remove('hidden');

    clusteredDock.innerHTML = `
      <div class="flex items-stretch overflow-x-auto divide-x divide-slate-200/80 flex-1 py-1">
        ${testClusters.map((cluster, cIdx) => {
          const isActive = cIdx === activeClusterIndex;
          let cCorrect = 0;
          let cWrong = 0;
          let cAnswered = 0;
          const cTotal = cluster.questions.length;

          cluster.questions.forEach(q => {
            const u = userAnswers[q.questionNumber];
            if (u) {
              cAnswered++;
              if (Study.correct(q, u)) cCorrect++;
              else cWrong++;
            }
          });
          const cUnanswered = cTotal - cAnswered;
          const allDone = cAnswered === cTotal;

          if (isActive) {
            return `
              <div class="flex-shrink-0 px-4 py-1.5 bg-indigo-50/70 border-b-2 border-[#5648ee] min-w-[210px]">
                <div class="flex items-center justify-between text-xs font-black text-slate-900 mb-1">
                  <span>Câu hỏi ${cluster.startQNum}-${cluster.endQNum}</span>
                  ${allDone ? '<span class="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black">✓</span>' : ''}
                </div>
                <div class="flex items-center gap-2.5 text-[11px] font-bold mb-1.5">
                  ${isPracticeMode ? `<span class="text-emerald-700">${cCorrect}/${cTotal} Đúng</span>
                  <span class="text-rose-700">${cWrong}/${cTotal} Sai</span>` :
                  `<span class="text-indigo-700">${cAnswered}/${cTotal} Đã trả lời</span>`}
                  <span class="text-slate-500 flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-slate-300"></span> ${cUnanswered}/${cTotal} Chưa</span>
                </div>
                <div class="flex items-center gap-1.5">
                  ${cluster.questions.map(q => {
                    const u = userAnswers[q.questionNumber];
                    let circleStyle = 'bg-slate-100 text-slate-700 border-slate-300';
                    if (u) {
                      if (!isPracticeMode) circleStyle = 'bg-indigo-600 text-white border-indigo-600';
                      else if (Study.correct(q, u)) circleStyle = 'bg-emerald-500 text-white border-emerald-500';
                      else circleStyle = 'bg-rose-500 text-white border-rose-500';
                    }
                    return `<button onclick="scrollToQuestion(${q.questionNumber})" class="w-6 h-6 rounded-full border text-xs font-black flex items-center justify-center transition cursor-pointer ${circleStyle}">${q.questionNumber}</button>`;
                  }).join('')}
                </div>
              </div>
            `;
          } else {
            return `
              <div onclick="switchCluster(${cIdx})" class="flex-shrink-0 px-4 py-1.5 hover:bg-slate-50 cursor-pointer min-w-[130px] flex flex-col justify-center transition">
                <div class="text-xs font-bold text-slate-700">Câu hỏi ${cluster.startQNum}-${cluster.endQNum}</div>
                <div class="text-[11px] font-medium text-slate-400 mt-1">${cAnswered}/${cTotal} Câu hỏi</div>
              </div>
            `;
          }
        }).join('')}
      </div>

      <!-- Right controls: Drawer toggle + Submit -->
      <div class="flex-shrink-0 flex items-center gap-2 px-3 bg-white ml-auto border-l border-slate-200">
        <button onclick="toggleExamDrawer()" class="p-1.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 transition shadow-2xs" title="Xem bảng câu hỏi">
          <i id="exam-drawer-icon-clustered" data-lucide="chevron-up" class="w-4 h-4"></i>
        </button>
        <button onclick="submitExam()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs transition">
          Nộp bài
        </button>
      </div>
    `;
  } else if (singleDock && clusteredDock) {
    clusteredDock.classList.add('hidden');
    singleDock.classList.remove('hidden');

    const rangeEl = document.getElementById('exam-dock-range');
    const correctEl = document.getElementById('exam-dock-correct');
    const wrongEl = document.getElementById('exam-dock-wrong');
    const unansEl = document.getElementById('exam-dock-unanswered');

    if (rangeEl) rangeEl.textContent = `1-${totalQuestions}`;
    if (correctEl) {
      correctEl.textContent = `${isPracticeMode ? totalCorrect : totalAnswered}/${totalQuestions}`;
      document.getElementById('exam-dock-label').textContent = isPracticeMode ? 'Đúng' : 'Đã trả lời';
    }
    wrongEl?.parentElement.classList.toggle('hidden', !isPracticeMode);
    if (wrongEl) wrongEl.textContent = `${totalWrong}/${totalQuestions}`;
    if (unansEl) unansEl.textContent = `${totalUnanswered}/${totalQuestions}`;
  }

  if (window.lucide) lucide.createIcons();
}

function prevQuestion() {
  if (activeQuestionIndex > 0) {
    activeQuestionIndex--;
    renderActiveQuestion();
  }
}

function nextQuestion() {
  if (activeQuestionIndex < flatQuestions.length - 1) {
    activeQuestionIndex++;
    renderActiveQuestion();
  }
}

function jumpToQuestion(index) {
  if (index >= 0 && index < flatQuestions.length) {
    activeQuestionIndex = index;
    renderActiveQuestion();
  }
}

function rewindAudio(seconds) {
  const a = document.getElementById('exam-audio');
  if (a) a.currentTime = Math.max(0, a.currentTime - seconds);
}

function setAudioSpeed(val) {
  const a = document.getElementById('exam-audio');
  if (a) a.playbackRate = parseFloat(val);
}

function changePassageFontSize(delta) {
  passageFontSize = Math.max(12, Math.min(22, passageFontSize + delta));
  const el = document.getElementById('exam-passage-text');
  if (el) el.style.fontSize = `${passageFontSize}px`;
}

function togglePracticeExplanation() {
  const explainBox = document.getElementById('practice-explanation');
  if (explainBox.classList.contains('hidden')) {
    showPracticeExplanationBox();
  } else {
    explainBox.classList.add('hidden');
  }
}

// Quick jump buttons for Parts
function renderPalettePartsJump() {
  const container = document.getElementById('palette-parts-jump');
  if (!container) return;

  const parts = [
    { label: 'P1', q: 1 },
    { label: 'P2', q: 7 },
    { label: 'P3', q: 32 },
    { label: 'P4', q: 71 },
    { label: 'P5', q: 101 },
    { label: 'P6', q: 131 },
    { label: 'P7', q: 147 },
  ];

  container.innerHTML = parts.map(p => {
    // Check if question exists in this test
    const foundIdx = flatQuestions.findIndex(item => item.question.questionNumber >= p.q);
    if (foundIdx === -1) return '';

    return `
      <button onclick="jumpToQuestion(${foundIdx})" class="px-2 py-1 rounded bg-slate-100 hover:bg-indigo-50 hover:text-[#5648ee] transition">
        ${p.label}
      </button>
    `;
  }).join('');
}

// ================= QUESTION PALETTE =================

function renderQuestionPalette() {
  const grid = document.getElementById('palette-grid');
  if (!grid) return;

  grid.innerHTML = flatQuestions.map((item, idx) => {
    const qNum = item.question.questionNumber;
    return `
      <button onclick="jumpToQuestion(${idx})" id="palette-btn-${qNum}" class="palette-btn">
        ${qNum}
      </button>
    `;
  }).join('');

  updateQuestionPalette();
}

function updateQuestionPalette() {
  const answeredCount = Object.keys(userAnswers).length;
  document.getElementById('palette-answered-count').textContent = answeredCount;
  document.getElementById('palette-total-count').textContent = flatQuestions.length;

  flatQuestions.forEach((item, idx) => {
    const qNum = item.question.questionNumber;
    const btn = document.getElementById(`palette-btn-${qNum}`);
    if (!btn) return;

    btn.className = 'palette-btn';

    if (userAnswers[qNum]) {
      btn.classList.add('answered');
    }
    if (flaggedQuestions.has(qNum)) {
      btn.classList.add('flagged');
    }
    if (idx === activeQuestionIndex) {
      btn.classList.add('active-q');
    }
  });
}

// ================= SUBMIT & RESULT ENGINE =================

function displayResultView(result) {
  showView('result');

  document.getElementById('result-test-title').textContent = result.testTitle;
  const elapsed=result.timeSpentSeconds;
  const duration=[elapsed>=60?Math.floor(elapsed/60)+' phút':'',elapsed%60 || !elapsed ? elapsed%60+' giây':''].filter(Boolean).join(' ');
  document.getElementById('result-date').textContent = new Date(result.date).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · '+duration;
  const totalScoreVal = result.score.totalScore;
  const scaled = typeof totalScoreVal === 'number';
  document.getElementById('result-total-score').textContent = totalScoreVal;
  document.getElementById('result-label').textContent = scaled ? 'Tổng điểm ước tính' : 'Tỷ lệ trả lời đúng';
  document.getElementById('result-scale').textContent = scaled ? 'Thang điểm TOEIC 10 – 990' :
    `Đúng ${result.correctCount}/${result.totalQuestions} câu`;
  const sections = document.getElementById('result-sections');
  sections.classList.toggle('hidden', !scaled);
  document.getElementById('skill-summary').classList.toggle('hidden', !scaled);
  if (scaled) {
    document.getElementById('result-l-score').textContent = result.score.listeningScore + ' pts';
    document.getElementById('result-r-score').textContent = result.score.readingScore + ' pts';
    document.getElementById('result-l-correct').textContent = `${result.listeningCorrect}/${result.listeningTotal} câu`;
    document.getElementById('result-r-correct').textContent = `${result.readingCorrect}/${result.readingTotal} câu`;
  }

  document.getElementById('result-correct-count').textContent = result.correctCount;
  document.getElementById('result-wrong-count').textContent = result.wrongCount;
  document.getElementById('result-skipped-count').textContent = result.skippedCount;

  const pct = Math.round((result.correctCount / result.totalQuestions) * 100);
  document.getElementById('result-accuracy-pct').textContent = `${pct}%`;

  const revisit=document.getElementById('result-revisit');
  revisit.hidden=!result.wrongCount;
  revisit.textContent='Ôn '+result.wrongCount+' câu sai';
  const skips=document.getElementById('result-skips');
  skips.hidden=!result.skippedCount;
  skips.textContent='Xem '+result.skippedCount+' câu bỏ trống';
  renderProPartsBreakdown(result);
  Studio.report(result);

  if (window.lucide) lucide.createIcons();
}

// ================= PRO ANALYSIS FEATURES =================

function renderProPartsBreakdown(result) {
  const container = document.getElementById('pro-parts-breakdown-grid');
  if (!container) return;

  const detailed = result.detailedResults || [];
  const partAdviceMap = {
    1: 'Mẹo: Quan sát kỹ chủ thể, hành động và vị trí đồ vật trung tâm trong ảnh. Cẩn thận bẫy từ đồng âm & thì tiếp diễn bị động.',
    2: 'Mẹo: Nghe kỹ từ để hỏi (Who, Where, When, Why, How). Chú ý các câu trả lời gián tiếp hoặc hỏi ngược lại thường xuất hiện.',
    3: 'Mẹo: Đọc lướt 3 câu hỏi trước khi audio phát. Chú ý các lượt đổi giọng giữa người nói nam và nữ để bắt đúng keyword.',
    4: 'Mẹo: Tập trung vào mục đích bài nói ở câu đầu tiên, chi tiết số liệu, bảng biểu và yêu cầu hành động ở câu cuối.',
    5: 'Mẹo: Xác định từ loại cần điền (danh từ, động từ, tính từ, trạng từ) trước khi dịch nghĩa từ vựng để tiết kiệm thời gian.',
    6: 'Mẹo: Đọc cả câu trước và câu sau chỗ trống để nắm ngữ cảnh liên kết đoạn văn, đặc biệt với dạng câu điền cả câu văn.',
    7: 'Mẹo: Với bài đọc kép và đọc ba, chú ý các thông tin chéo liên kết giữa email, thông báo và hóa đơn hoặc lịch trình.'
  };

  const partSlugMap = {
    1: 'part-1-photos',
    2: 'part-2-question-response',
    3: 'part-3-conversations',
    4: 'part-4-short-talks',
    5: 'part-5-incomplete-sentences',
    6: 'part-6-text-completion',
    7: 'part-7-single-passages'
  };

  const parts = TOEIC_PARTS_INFO.filter(p => detailed.some(d => d.part === p.part));
  if (!parts.length || detailed.some(q=>!q.part)) {
    parts.push({ part: null, name: parts.length?'Ngữ pháp':result.testTitle, shortName: 'bài này' });
  }
  container.innerHTML = parts.map(p => {
    const qList = detailed.filter(d => (d.part || null) === p.part);
    const total = qList.length;
    const practiceAction = p.part ? `switchTab('practice'); openPracticeSubtopicsModal('${result.partSlug || partSlugMap[p.part]}')` : 'retakeCurrentTest()';
    const correct = qList.filter(d => d.isCorrect).length;
    const wrong = qList.filter(d => !d.isCorrect && d.userAnswer).length;
    const skipped = total - correct - wrong;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

    let statusText = 'Cần ôn tập';
    let statusColor = 'text-rose-600 bg-rose-50 border-rose-200';
    let barColor = 'bg-rose-500';
    if (pct >= 80) {
      statusText = 'Thế mạnh';
      statusColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
      barColor = 'bg-emerald-500';
    } else if (pct >= 50) {
      statusText = 'Trung bình';
      statusColor = 'text-amber-700 bg-amber-50 border-amber-200';
      barColor = 'bg-amber-500';
    }

    return `
      <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/90 hover:border-indigo-300 transition flex flex-col justify-between shadow-2xs">
        <div>
          <div class="flex items-center justify-between mb-2">
            <span class="font-extrabold text-xs sm:text-sm text-slate-800">${escapeAnswer(p.name)}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black border ${statusColor}">${statusText}</span>
          </div>
          <div class="flex items-center justify-between text-xs text-slate-600 mb-1.5">
            <span>Đúng <strong>${correct}/${total}</strong> câu (${wrong} sai, ${skipped} bỏ qua)</span>
            <span class="font-black text-slate-900">${pct}%</span>
          </div>
          <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden mb-3">
            <div class="h-full rounded-full transition-all duration-500 ${barColor}" style="width: ${pct}%"></div>
          </div>
          <div class="text-[11px] text-slate-500 leading-relaxed mb-4 bg-white p-2.5 rounded-xl border border-slate-200/60">
            ${partAdviceMap[p.part] || 'Xem lại lời giải cho những câu sai trước khi làm lại bài.'}
          </div>
        </div>
        <button onclick="${practiceAction}" class="w-full py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-[#5648ee] font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer">
          <i data-lucide="zap" class="w-3.5 h-3.5 text-[#5648ee]"></i>
          <span>${p.part ? 'Luyện tập riêng ' + p.shortName : 'Làm lại bài'}</span>
        </button>
      </div>
    `;
  }).join('');
}

function retakeCurrentTest() {
  if (currentTest) {
    if (isSimulationMode) {
      startSimulationTest(currentTest.topicId, currentTest.title);
    } else {
      startTest(currentTest.topicId, currentTest.title, isPracticeMode, false);
    }
  }
}

function confirmExitExam() {
  if (submitting) return;
  const ok = confirm(isPracticeMode || isSimulationPaused ?
    'Lưu và thoát? Khi quay lại, bạn có thể tiếp tục từ vị trí đã lưu.' :
    'Lưu và thoát? Đồng hồ thi vẫn chạy khi bạn rời trang. Nếu hết giờ, bài sẽ được nộp khi mở lại.');
  if (ok) {
    Drafts.leave();
    if (examTimer) {
      clearInterval(examTimer);
      examTimer = null;
    }
    isSimulationMode = false;
    isSimulationPaused = false;
    closeModal('simulation-pause-modal');
    closeModal('submit-retry');
    showView('home');
  }
}

// ================= REVIEW MODE =================

function startReviewMode(filter='all') {
  if (!lastResult) return;
  showView('review');
  document.getElementById('review-title').textContent = `Chi tiết lời giải: ${lastResult.testTitle}`;
  filterReview(filter);
}

function filterReview(filterType) {
  currentReviewFilter = filterType;

  allReviewExplanationsCollapsed=false;
  const label=document.getElementById('text-toggle-all-review');
  if(label) label.textContent='Ẩn lời giải';
  const counts={all:lastResult.totalQuestions,wrong:lastResult.wrongCount,correct:lastResult.correctCount,skipped:lastResult.skippedCount};
  const labels={all:'Tất cả',wrong:'Câu sai',correct:'Câu đúng',skipped:'Bỏ trống'};
  Object.keys(labels).forEach(t => {
    const btn = document.getElementById(`btn-review-${t}`);
    if (btn) {
      btn.textContent=labels[t]+' ('+counts[t]+')';
      btn.setAttribute('aria-pressed',String(t===filterType));
      if (t === filterType) {
        btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[#5648ee] text-white transition';
      } else {
        btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition';
      }
    }
  });

  renderReviewList();
}

let allReviewExplanationsCollapsed = false;

function toggleAllReviewAccordions() {
  allReviewExplanationsCollapsed = !allReviewExplanationsCollapsed;
  const groups = document.querySelectorAll('#review-list-container .review-accordions-group');
  const textEl = document.getElementById('text-toggle-all-review');
  
  groups.forEach(g => {
    if (allReviewExplanationsCollapsed) g.classList.add('hidden');
    else g.classList.remove('hidden');
  });

  const questionButtons = document.querySelectorAll('#review-list-container [id^="review-toggle-text-"]');
  questionButtons.forEach(btn => {
    btn.textContent = allReviewExplanationsCollapsed ? 'Xem giải thích' : 'Ẩn giải thích';
  });

  const questionIcons = document.querySelectorAll('#review-list-container [id^="review-toggle-icon-"]');
  questionIcons.forEach(icon => {
    icon.setAttribute('data-lucide', allReviewExplanationsCollapsed ? 'chevron-right' : 'chevron-down');
  });

  if (textEl) {
    textEl.textContent = allReviewExplanationsCollapsed ? 'Mở tất cả lời giải' : 'Thu gọn tất cả';
  }
  if (window.lucide) lucide.createIcons();
}

function toggleReviewQuestionAccordions(qNum) {
  const group = document.getElementById(`review-accordions-group-${qNum}`);
  const textEl = document.getElementById(`review-toggle-text-${qNum}`);
  const iconEl = document.getElementById(`review-toggle-icon-${qNum}`);
  if (!group) return;

  const isHidden = group.classList.contains('hidden');
  if (isHidden) {
    group.classList.remove('hidden');
    if (textEl) textEl.textContent = 'Ẩn giải thích';
    if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-down');
  } else {
    group.classList.add('hidden');
    if (textEl) textEl.textContent = 'Xem giải thích';
    if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-right');
  }
  if (window.lucide) lucide.createIcons();
}

function renderReviewList(container = document.getElementById('review-list-container'), details = null, sourceId = lastResult?.testId, prefix = '') {
  if (!container || (!details && !lastResult)) return;

  const list = details || lastResult.detailedResults.filter(r => {
    if (currentReviewFilter === 'wrong') return !!r.userAnswer && !r.isCorrect;
    if (currentReviewFilter === 'skipped') return !r.userAnswer;
    if (currentReviewFilter === 'correct') return r.isCorrect;
    return true;
  });

  if (list.length === 0) {
    container.innerHTML = `
      <div class="bg-white p-10 rounded-3xl text-center text-slate-500 font-bold border border-slate-200 shadow-2xs">
        <i data-lucide="check-circle" class="w-12 h-12 mx-auto text-emerald-500 stroke-1 mb-2"></i>
        Không có câu hỏi nào trong danh mục này.
      </div>
    `;
    if (window.lucide) lucide.createIcons();
    return;
  }

  container.innerHTML = list.map(q => {
    const isCorrect = q.isCorrect;
    const correctLetter = getCorrectLetter(q.correctAnswer);
    const written = q.choices.length === 1;
    const userAnsLetter = written ? q.userAnswer : getCorrectLetter(q.userAnswer);
    const isSkipped = !userAnsLetter;

    // Header badge & status
    let badgeClass = 'bg-rose-100 text-rose-800';
    let statusText = '✕ Sai';
    let borderClass = 'border-rose-200/90';

    if (isCorrect) {
      badgeClass = 'bg-emerald-100 text-emerald-800';
      statusText = '✓ Đúng';
      borderClass = 'border-emerald-200/90';
    } else if (isSkipped) {
      badgeClass = 'bg-slate-100 text-slate-600';
      statusText = '○ Chưa làm';
      borderClass = 'border-slate-200/90';
    }

    const userPickDisplay = !userAnsLetter ? 'Chưa chọn' : written ? escapeAnswer(userAnsLetter) : `(${userAnsLetter})`;
    const userPickColor = isCorrect ? 'text-emerald-700 font-black' : (isSkipped ? 'text-slate-400 font-bold' : 'text-rose-600 font-black');

    // Media
    const cleanImg = sanitizeMediaUrl(q.imageUrl);
    const cleanAudio = sanitizeMediaUrl(q.audioUrl);

    const imageHtml = cleanImg ? `
      <div class="mb-5 text-center">
        <div class="inline-block p-1.5 bg-slate-50 border border-slate-200/90 rounded-2xl shadow-2xs">
          <img src="${cleanImg}" class="max-h-72 rounded-xl object-contain mx-auto" alt="TOEIC Question Photo">
        </div>
      </div>
    ` : '';

    const audioHtml = cleanAudio ? `
      <div class="mb-5 bg-slate-50/90 p-3 rounded-2xl border border-slate-200">
        <audio controls src="${cleanAudio}" class="w-full h-8"></audio>
      </div>
    ` : '';

    const passageHtml = q.passageHtml ? `
      <div class="mb-5 p-5 rounded-2xl bg-amber-50/40 border border-amber-200/70 text-slate-800 text-sm leading-relaxed prose max-w-none">
        ${q.passageHtml}
      </div>
    ` : '';

    const promptHtml = q.questionText ? `
      <div class="font-extrabold text-slate-900 mb-4 text-base">${q.questionText}</div>
    ` : '';

    // Choices
    const choicesList = normalizeChoices(q.choices);
    const choicesHtml = written ? '' : choicesList.map(c => {
      const letter = c.letter || 'A';
      const text = (c.text || '').trim();
      const isAudioOnly = !text;
      const isRealAns = letter === correctLetter;
      const isUserPick = letter === userAnsLetter;

      let cardStyle = 'border-slate-200/90 bg-white text-slate-700';
      let tagHtml = '';

      if (isRealAns && isUserPick) {
        cardStyle = 'border-emerald-500 bg-emerald-50/80 text-emerald-950 shadow-2xs';
        tagHtml = '<span class="text-xs font-black text-emerald-700 bg-emerald-100/90 px-2.5 py-1 rounded-xl flex items-center gap-1">✓ Bạn chọn đúng</span>';
      } else if (isRealAns) {
        cardStyle = 'border-emerald-500 bg-emerald-50/50 text-emerald-950 shadow-2xs';
        tagHtml = '<span class="text-xs font-black text-emerald-700 bg-emerald-100/90 px-2.5 py-1 rounded-xl flex items-center gap-1">✓ Đáp án đúng</span>';
      } else if (isUserPick) {
        cardStyle = 'border-rose-400 bg-rose-50/80 text-rose-950 shadow-2xs';
        tagHtml = '<span class="text-xs font-black text-rose-700 bg-rose-100/90 px-2.5 py-1 rounded-xl flex items-center gap-1">✕ Bạn chọn</span>';
      }

      const displayLabel = isAudioOnly ? `(${letter})` : `<strong class="font-black mr-2 text-slate-900">(${letter})</strong> ${text}`;

      return `
        <div class="p-3.5 sm:p-4 rounded-2xl border text-sm flex items-center justify-between transition ${cardStyle}">
          <span class="font-medium">${displayLabel}</span>
          ${tagHtml}
        </div>
      `;
    }).join('');

    // Explanations (5 canonical accordions)
    const sections = parseExplanationSections(q);
    let explanationBlock = '';

    if (sections.length > 0) {
      explanationBlock = `
        <div class="mt-5 pt-4 border-t border-slate-100">
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#5648ee]">
              <i data-lucide="book-open" class="w-4 h-4"></i> Lời giải chi tiết & Phân tích đáp án
            </div>
            <button type="button" onclick="toggleReviewQuestionAccordions('${prefix}${q.questionNumber}')" class="text-xs font-bold text-[#5648ee] hover:underline flex items-center gap-1 cursor-pointer">
              <span id="review-toggle-text-${prefix}${q.questionNumber}">Ẩn giải thích</span>
              <i id="review-toggle-icon-${q.questionNumber}" data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
            </button>
          </div>

          <div id="review-accordions-group-${prefix}${q.questionNumber}" class="review-accordions-group flex flex-col gap-3">
            ${sections.map((sec, idx) => `
              <div class="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
                <button type="button" aria-expanded="${!sec.collapsed}" onclick="toggleAccordion('rev-${prefix}${q.questionNumber}-${idx}')" class="w-full p-3.5 sm:p-4 flex items-center justify-between text-left hover:bg-slate-50/70 transition cursor-pointer">
                  <div class="flex items-center gap-3">
                    <span class="w-6 h-6 rounded-full bg-[#5648ee] text-white flex items-center justify-center text-xs font-black flex-shrink-0">
                      ${sec.num}
                    </span>
                    <span class="text-sm font-black text-slate-900">${sec.title}</span>
                  </div>
                  <i id="acc-icon-rev-${prefix}${q.questionNumber}-${idx}" data-lucide="${sec.collapsed ? 'chevron-down' : 'chevron-up'}" class="w-4 h-4 text-slate-400 transition-transform"></i>
                </button>
                <div id="acc-body-rev-${prefix}${q.questionNumber}-${idx}" class="${sec.collapsed ? 'hidden ' : ''}acc-content px-5 pb-5 pt-1 text-sm text-slate-700 leading-relaxed border-t border-slate-100/60 overflow-x-auto">
                  ${sec.content}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="bg-white p-6 sm:p-7 rounded-3xl shadow-xs border ${borderClass}">
        <!-- Header -->
        <div class="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-slate-100">
          <div class="flex items-center gap-3">
            <span class="px-3.5 py-1 rounded-xl font-bold text-xs ${badgeClass}">
              Câu ${q.questionNumber}
            </span>
            <span class="text-xs font-extrabold ${isCorrect ? 'text-emerald-700' : (isSkipped ? 'text-slate-500' : 'text-rose-700')}">
              ${statusText}
            </span>
          </div>

          <div class="flex items-center gap-3 text-xs font-bold">
            <span class="text-slate-500">Bạn chọn: <b class="${userPickColor}">${userPickDisplay}</b></span>
            <span class="text-emerald-800 bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200/90 font-black">Đáp án đúng: <b>${written ? escapeAnswer(q.choices[0].text) : '(' + correctLetter + ')'}</b></span>
          </div>
        </div>

        ${passageHtml}
        ${promptHtml}
        ${imageHtml}
        ${audioHtml}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          ${choicesHtml}
        </div>

        ${Portal.issueButton(sourceId,q)}
        ${Studio.noteButton(sourceId,q)}
        ${Tutor.button(sourceId,q)}
        ${explanationBlock}
      </div>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons();
}

// ================= STUDY HISTORY & COMPREHENSIVE ACTIVITY LOGGER =================
function recordStudyHistoryActivity(activity) {
  if (activity?.title) Journal.record(activity);
}

function replayExamAudio() {
  const player = document.getElementById('exam-audio-player');
  const playIcon = document.getElementById('exam-audio-play-icon');
  if (!player || !player.src) return;
  player.currentTime = 0;
  player.play().catch(e => console.log('Audio replay error:', e));
  if (playIcon) playIcon.setAttribute('data-lucide', 'pause');
  if (window.lucide) lucide.createIcons();
}

function replayQuizAudio() {
  const audioEl = document.getElementById('quiz-audio-element');
  const playIcon = document.getElementById('quiz-play-icon');
  if (!audioEl || !audioEl.src) return;
  audioEl.currentTime = 0;
  audioEl.play().catch(e => console.log('Quiz audio replay error:', e));
  if (playIcon) playIcon.setAttribute('data-lucide', 'pause');
  if (window.lucide) lucide.createIcons();
}

function navigateExamCluster(delta) {
  if (!Array.isArray(testClusters) || testClusters.length === 0) return;
  const nextIdx = activeClusterIndex + delta;
  if (nextIdx >= 0 && nextIdx < testClusters.length) {
    activeClusterIndex = nextIdx;
    if (isSimulationMode) {
      const targetCluster = testClusters[activeClusterIndex];
      if (targetCluster) {
        const qNum = targetCluster.startQNum;
        const pInfo = TOEIC_PARTS_INFO.find(p => qNum >= p.startQ && qNum <= p.endQ);
        if (pInfo && pInfo.part !== activeSimulationPart) {
          activeSimulationPart = pInfo.part;
        }
      }
    }
    renderActiveCluster();
    window.scrollTo({ top: 0, behavior: Motion.behavior() });
  }
}

// Keyboard shortcuts for Exam & Flashcard
function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (document.getElementById('issue-dialog')?.open || document.getElementById('studio')?.open || document.getElementById('focus-dialog')?.open) return;
    if (document.getElementById('tutor-dialog')) return;
    // Ignore shortcuts if user is typing in an input/textarea
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target && e.target.tagName) || '')) return;

    // 1. Flashcard & Vocab Quiz Mode Shortcuts
    const flashcardView = document.getElementById('view-flashcard');
    if (flashcardView && !flashcardView.classList.contains('hidden')) {
      if (flashcardActiveMode === 'quiz') {
        const key = e.key.toUpperCase();
        const choiceMap = { 'A': 0, 'B': 1, 'C': 2, 'D': 3, '1': 0, '2': 1, '3': 2, '4': 3 };
        if (key in choiceMap) {
          e.preventDefault();
          selectQuizChoice(choiceMap[key]);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          jumpToQuizQuestion(quizCurrentIndex - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          jumpToQuizQuestion(quizCurrentIndex + 1);
        } else if (e.code === 'Space') {
          e.preventDefault();
          toggleQuizAudio();
        } else if (key === 'R' || e.key === 'ArrowUp') {
          e.preventDefault();
          replayQuizAudio();
        }
        return;
      }

      if (e.code === 'Space' || e.key.toUpperCase() === 'F') {
        e.preventDefault();
        flipFlashcard();
      } else if (e.key === 'ArrowLeft' || e.key === '<' || e.key === ',') {
        e.preventDefault();
        prevFlashcard(); // Phím mũi tên trái hoặc < để quay về từ cũ
      } else if (e.key === 'ArrowRight' || e.key === '>' || e.key === '.') {
        e.preventDefault();
        nextFlashcard(); // Phím mũi tên phải hoặc > để sang từ tiếp theo
      } else if (e.key === '1') {
        e.preventDefault();
        markFlashcard(false); // Số 1: Chưa ghi nhớ
      } else if (e.key === '2') {
        e.preventDefault();
        markFlashcard(true); // Số 2: Đã ghi nhớ
      } else if (e.key === 'ArrowUp' || e.key.toUpperCase() === 'R') {
        e.preventDefault();
        playFlashcardAudio();
      }
      return;
    }

    // 2. Exam & Audio Practice Mode Shortcuts
    const examView = document.getElementById('view-exam');
    if (!examView || examView.classList.contains('hidden') || !canAnswer()) return;
    if (document.getElementById('exam-question-card')?.classList.contains('hidden')) return;
    if (document.getElementById('simulation-submit-modal')) return;

    const key = e.key.toUpperCase();
    const numToLetter = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
    const chosenLetter = ['A', 'B', 'C', 'D'].includes(key) ? key : numToLetter[key];

    if (chosenLetter) {
      e.preventDefault();
      const cluster = testClusters[activeClusterIndex];
      if (cluster && Array.isArray(cluster.questions) && cluster.questions.length > 0) {
        const targetQ = cluster.questions.find(q => !userAnswers[q.questionNumber]) || cluster.questions[0];
        if (targetQ) {
          selectExamChoice(targetQ.questionNumber, chosenLetter);
        }
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateExamCluster(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateExamCluster(-1);
    } else if (e.code === 'Space') {
      const bar = document.getElementById('exam-card-audio-bar');
      if (bar && !bar.classList.contains('hidden')) {
        e.preventDefault();
        toggleExamAudio();
      }
    } else if (key === 'R') {
      const bar = document.getElementById('exam-card-audio-bar');
      if (bar && !bar.classList.contains('hidden')) {
        e.preventDefault();
        replayExamAudio();
      }
    }
  });
}

// ================= FLASHCARD & VOCAB QUIZ ENGINE (ESTUDYME MATCH) =================
let currentFlashcardTopicId = null;
let currentFlashcardTopicTitle = '';
let currentFlashcards = [];
let flashcardIndex = 0;
let flashcardStatus = {}; // { [cardId]: boolean (true: learned, false: unlearned) }
let flashcardFlags = new Set();
let flashcardActiveMode = 'study'; // 'study' or 'quiz'

// Vocab Quiz state
let quizQuestions = [];
let quizCurrentIndex = 0;
let quizAnswers = {}; // { [index]: { selectedIdx, isCorrect, chosenText } }
let quizFlags = new Set();
let quizAudioListenersAttached = false;
let quizAdvanceTimer;

const fallbackVocabMeanings = [
  "thỏa thuận", "hợp đồng", "tuân thủ", "sự đảm bảo", "hủy bỏ", "xác định",
  "cam kết", "khẳng định", "bắt buộc", "các bên tham gia", "điều khoản",
  "giải quyết", "cụ thể", "tiến hành", "cung cấp dịch vụ", "đàm phán",
  "thanh toán", "thông báo", "yêu cầu", "sửa đổi, bổ sung", "bồi thường"
];

function switchFlashcardMode(mode) {
  clearTimeout(quizAdvanceTimer);
  const changedMode = flashcardActiveMode !== mode;
  flashcardActiveMode = mode;

  const studyPanel = document.getElementById('fc-study-panel');
  const quizPanel = document.getElementById('fc-quiz-panel');
  const dockStudy = document.getElementById('dock-study-content');
  const dockQuiz = document.getElementById('dock-quiz-content');
  const drawerToggleBtn = document.getElementById('quiz-drawer-toggle-btn');
  const studyBtn = document.getElementById('fc-mode-study-btn');
  const quizBtn = document.getElementById('fc-mode-quiz-btn');

  if (changedMode) Motion.slide(mode === 'study' ? studyPanel : quizPanel, mode === 'study' ? -1 : 1);
  // Pause audio when switching
  const fcAudio = document.getElementById('fc-audio-element');
  if (fcAudio) fcAudio.pause();
  const quizAudio = document.getElementById('quiz-audio-element');
  if (quizAudio) quizAudio.pause();

  if (mode === 'study') {
    if (studyPanel) studyPanel.classList.remove('hidden');
    if (quizPanel) quizPanel.classList.add('hidden');
    if (dockStudy) dockStudy.classList.remove('hidden');
    if (dockQuiz) dockQuiz.classList.add('hidden');
    if (drawerToggleBtn) drawerToggleBtn.classList.add('hidden');
    toggleQuizDrawer(false);

    if (studyBtn) {
      studyBtn.className = 'px-3.5 sm:px-4 py-1.5 rounded-xl bg-white text-[#5648ee] shadow-2xs font-extrabold flex items-center gap-1.5 transition';
    }
    if (quizBtn) {
      quizBtn.className = 'px-3.5 sm:px-4 py-1.5 rounded-xl text-slate-600 hover:text-slate-900 font-extrabold flex items-center gap-1.5 transition';
    }

    updateFlashcardOverview();
    renderCurrentFlashcard();
  } else {
    // Mode is 'quiz'
    if (studyPanel) studyPanel.classList.add('hidden');
    if (quizPanel) {
      quizPanel.classList.remove('hidden');
      quizPanel.classList.add('flex');
    }
    if (dockStudy) dockStudy.classList.add('hidden');
    if (dockQuiz) dockQuiz.classList.remove('hidden');
    if (drawerToggleBtn) drawerToggleBtn.classList.remove('hidden');

    if (studyBtn) {
      studyBtn.className = 'px-3.5 sm:px-4 py-1.5 rounded-xl text-slate-600 hover:text-slate-900 font-extrabold flex items-center gap-1.5 transition';
    }
    if (quizBtn) {
      quizBtn.className = 'px-3.5 sm:px-4 py-1.5 rounded-xl bg-white text-[#5648ee] shadow-2xs font-extrabold flex items-center gap-1.5 transition';
    }

    if (quizQuestions.length === 0) {
      initVocabQuiz();
    } else {
      renderCurrentQuizQuestion();
      updateQuizDock();
    }
  }

  if (window.lucide) lucide.createIcons();
}

async function startVocabQuizDirectly(topicId, topicTitle) {
  return startFlashcardSession(topicId, topicTitle, false, 'quiz');
}

function initVocabQuiz(retestWrongOnly = false) {
  clearTimeout(quizAdvanceTimer);
  let cards = currentFlashcards.slice();
  if (retestWrongOnly) {
    cards = quizQuestions.filter((q, idx) => quizAnswers[idx] && !quizAnswers[idx].isCorrect).map(q => q.sourceCard);
    if (cards.length === 0) cards = currentFlashcards.slice();
  }

  // Collect all distinct Vietnamese meanings available
  const allMeanings = Array.from(new Set(
    currentFlashcards.map(c => (c.meaningVi || c.meaningEn || '').trim()).filter(Boolean)
  ));

  quizQuestions = cards.map((card, idx) => {
    const correctMeaning = (card.meaningVi || card.meaningEn || '').trim();

    // Sample 3 distractors
    const otherMeanings = allMeanings.filter(m => m !== correctMeaning);
    let chosenDistractors = [];

    // Shuffle other meanings
    const shuffledOthers = otherMeanings.sort(() => 0.5 - Math.random());
    chosenDistractors.push(...shuffledOthers.slice(0, 3));

    // Fallback if not enough distractors
    if (chosenDistractors.length < 3) {
      const shuffledFallbacks = fallbackVocabMeanings.filter(m => m !== correctMeaning && !chosenDistractors.includes(m)).sort(() => 0.5 - Math.random());
      for (const fb of shuffledFallbacks) {
        if (chosenDistractors.length >= 3) break;
        chosenDistractors.push(fb);
      }
    }

    // Build 4 choices
    const choices = [
      { text: correctMeaning, isCorrect: true },
      ...chosenDistractors.map(d => ({ text: d, isCorrect: false }))
    ].sort(() => 0.5 - Math.random());

    return {
      index: idx,
      word: card.word,
      phonetic: card.phonetic,
      imageUrl: card.imageUrl,
      audioUrl: card.audioUrl,
      correctMeaning: correctMeaning,
      choices: choices,
      sourceCard: card
    };
  });

  quizCurrentIndex = 0;
  quizAnswers = {};
  quizFlags = new Set();

  renderCurrentQuizQuestion();
  updateQuizDock();
}

function renderCurrentQuizQuestion() {
  if (!quizQuestions[quizCurrentIndex]) return;
  const q = quizQuestions[quizCurrentIndex];

  Motion.step(document.getElementById('fc-quiz-panel')?.firstElementChild,quizCurrentIndex);
  // Question label
  const qNumEl = document.getElementById('quiz-q-num');
  if (qNumEl) qNumEl.textContent = `Câu hỏi ${quizCurrentIndex + 1}.`;

  // Flag button
  const flagBtn = document.getElementById('quiz-flag-btn');
  const flagIcon = document.getElementById('quiz-flag-icon');
  if (flagIcon) {
    if (quizFlags.has(quizCurrentIndex)) {
      flagIcon.setAttribute('fill', '#ef4444');
      flagIcon.classList.add('text-rose-500', 'fill-rose-500');
    } else {
      flagIcon.removeAttribute('fill');
      flagIcon.classList.remove('text-rose-500', 'fill-rose-500');
    }
  }

  // Target word
  const wordEl = document.getElementById('quiz-word');
  if (wordEl) wordEl.textContent = q.word;

  // Illustration image (centered)
  const imgEl = document.getElementById('quiz-img');
  if (imgEl) {
    imgEl.src = q.imageUrl || '';
    imgEl.alt = q.word;
  }

  // Audio player setup
  setupQuizAudioPlayer(q.audioUrl);
  if (flashcardActiveMode === 'quiz' && getVocabSettings().autoPronounce && q.audioUrl) {
    setTimeout(() => {
      if (flashcardActiveMode === 'quiz') {
        const audioEl = document.getElementById('quiz-audio-element');
        const playIcon = document.getElementById('quiz-play-icon');
        if (audioEl && audioEl.src) {
          audioEl.currentTime = 0;
          audioEl.play().then(() => {
            if (playIcon) playIcon.setAttribute('data-lucide', 'pause');
            if (window.lucide) lucide.createIcons();
          }).catch(err => console.log('Quiz audio autoplay prevented:', err));
        }
      }
    }, 150);
  }

  // Render 4 options
  const container = document.getElementById('quiz-options-container');
  if (container) {
    const existingAnswer = quizAnswers[quizCurrentIndex];
    container.innerHTML = q.choices.map((choice, idx) => {
      let stateClass = '';
      let circleContent = '';

      if (existingAnswer) {
        stateClass += ' graded';
        if (choice.isCorrect) {
          stateClass += ' correct';
          circleContent = '✓';
        } else if (existingAnswer.selectedIdx === idx && !choice.isCorrect) {
          stateClass += ' wrong';
          circleContent = '✕';
        }
      }

      return `
        <div onclick="selectQuizChoice(${idx})" class="quiz-choice-item flex items-center gap-3.5 p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 hover:border-indigo-400 hover:bg-slate-50/80 transition cursor-pointer select-none ${stateClass}">
          <div class="quiz-radio-circle w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center flex-shrink-0 text-xs font-black transition">
            ${circleContent}
          </div>
          <span class="text-sm sm:text-base font-semibold text-slate-800">${choice.text}</span>
        </div>
      `;
    }).join('');
  }

  renderQuizPalette();
  applyShortcutHintsVisibility();
  if (window.lucide) lucide.createIcons();
}

function setupQuizAudioPlayer(audioUrl) {
  const audioEl = document.getElementById('quiz-audio-element');
  const playBtn = document.getElementById('quiz-play-btn');
  const playIcon = document.getElementById('quiz-play-icon');
  const timeDisplay = document.getElementById('quiz-time-display');
  const scrubber = document.getElementById('quiz-audio-scrubber');

  if (!audioEl) return;

  // Reset UI
  audioEl.src = audioUrl || '';
  if (timeDisplay) timeDisplay.textContent = '00:00 / 00:00';
  if (scrubber) scrubber.value = 0;
  if (playIcon) playIcon.setAttribute('data-lucide', 'play');

  if (!quizAudioListenersAttached) {
    quizAudioListenersAttached = true;

    audioEl.addEventListener('loadedmetadata', () => {
      updateQuizAudioTime();
    });

    audioEl.addEventListener('timeupdate', () => {
      updateQuizAudioTime();
    });

    audioEl.addEventListener('ended', () => {
      const pIcon = document.getElementById('quiz-play-icon');
      if (pIcon) pIcon.setAttribute('data-lucide', 'play');
      const sc = document.getElementById('quiz-audio-scrubber');
      if (sc) sc.value = 0;
      if (window.lucide) lucide.createIcons();
    });
  }

  if (window.lucide) lucide.createIcons();
}

function updateQuizAudioTime() {
  const audioEl = document.getElementById('quiz-audio-element');
  const timeDisplay = document.getElementById('quiz-time-display');
  const scrubber = document.getElementById('quiz-audio-scrubber');
  if (!audioEl) return;

  const cur = formatAudioTime(audioEl.currentTime || 0);
  const dur = formatAudioTime(audioEl.duration || 0);
  if (timeDisplay) timeDisplay.textContent = `${cur} / ${dur}`;

  if (scrubber && audioEl.duration) {
    scrubber.value = Math.floor((audioEl.currentTime / audioEl.duration) * 100);
  }
}

function formatAudioTime(sec) {
  if (isNaN(sec) || !isFinite(sec)) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toggleQuizAudio() {
  const audioEl = document.getElementById('quiz-audio-element');
  const playIcon = document.getElementById('quiz-play-icon');
  if (!audioEl || !audioEl.src) return;

  if (audioEl.paused) {
    audioEl.play().catch(e => console.log('Audio error:', e));
    if (playIcon) playIcon.setAttribute('data-lucide', 'pause');
  } else {
    audioEl.pause();
    if (playIcon) playIcon.setAttribute('data-lucide', 'play');
  }
  if (window.lucide) lucide.createIcons();
}

function seekQuizAudio(val) {
  const audioEl = document.getElementById('quiz-audio-element');
  if (audioEl && audioEl.duration) {
    audioEl.currentTime = (val / 100) * audioEl.duration;
  }
}

function toggleQuizMute() {
  const audioEl = document.getElementById('quiz-audio-element');
  const volIcon = document.getElementById('quiz-volume-icon');
  if (!audioEl) return;

  audioEl.muted = !audioEl.muted;
  if (volIcon) {
    volIcon.setAttribute('data-lucide', audioEl.muted ? 'volume-x' : 'volume-2');
    if (window.lucide) lucide.createIcons();
  }
}

function toggleQuizFlag() {
  if (quizFlags.has(quizCurrentIndex)) {
    quizFlags.delete(quizCurrentIndex);
  } else {
    quizFlags.add(quizCurrentIndex);
  }
  renderCurrentQuizQuestion();
}

function selectQuizChoice(choiceIdx) {
  if (quizAnswers[quizCurrentIndex]) return; // Already answered

  const q = quizQuestions[quizCurrentIndex];
  const choice = q.choices[choiceIdx];
  const isCorrect = !!choice.isCorrect;

  quizAnswers[quizCurrentIndex] = {
    selectedIdx: choiceIdx,
    isCorrect: isCorrect,
    chosenText: choice.text
  };
  Community.word(q.sourceCard?.word || q.word);
  recordStreakActivity('luyện từ vựng');

  // Only a correct answer on or after the due date advances the review schedule.
  if (!isCorrect && q.sourceCard) {
    recordWrongVocabWord(q.sourceCard);
  } else if (isCorrect && isWrongVocabReviewMode && q.sourceCard) {
    advanceVocabReview(q.sourceCard.id);
  }

  // Immediate visual feedback on items
  const container = document.getElementById('quiz-options-container');
  if (container) {
    const items = container.querySelectorAll('.quiz-choice-item');
    items.forEach((item, idx) => {
      item.classList.add('graded');
      const c = q.choices[idx];
      const circle = item.querySelector('.quiz-radio-circle');

      if (c.isCorrect) {
        item.classList.add('correct');
        if (circle) circle.textContent = '✓';
      } else if (idx === choiceIdx && !isCorrect) {
        item.classList.add('wrong');
        if (circle) circle.textContent = '✕';
      }
    });
  }

  updateQuizDock();
  renderQuizPalette();

  clearTimeout(quizAdvanceTimer);
  quizAdvanceTimer = setTimeout(() => {
    if (flashcardActiveMode !== 'quiz') return;
    if (quizCurrentIndex < quizQuestions.length - 1) {
      quizCurrentIndex++;
      renderCurrentQuizQuestion();
      updateQuizDock();
    } else {
      showQuizSummaryModal();
    }
  }, 1200);
}

function updateQuizDock() {
  const total = quizQuestions.length;
  let correct = 0;
  let wrong = 0;
  let answered = 0;

  Object.values(quizAnswers).forEach(ans => {
    answered++;
    if (ans.isCorrect) correct++;
    else wrong++;
  });

  const unanswered = Math.max(0, total - answered);

  const rangeEl = document.getElementById('quiz-dock-range');
  if (rangeEl) rangeEl.textContent = `1-${total}`;

  const corEl = document.getElementById('quiz-dock-correct');
  if (corEl) corEl.textContent = correct;

  const wrgEl = document.getElementById('quiz-dock-wrong');
  if (wrgEl) wrgEl.textContent = wrong;

  const unansEl = document.getElementById('quiz-dock-unanswered');
  if (unansEl) unansEl.textContent = unanswered;
}

function toggleQuizDrawer(forceState) {
  const drawer = document.getElementById('quiz-palette-drawer');
  const icon = document.getElementById('quiz-drawer-icon');
  if (!drawer) return;

  const isHidden = drawer.classList.contains('hidden');
  const shouldOpen = typeof forceState === 'boolean' ? forceState : isHidden;

  if (shouldOpen) {
    drawer.classList.remove('hidden');
    renderQuizPalette();
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    drawer.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
  if (window.lucide) lucide.createIcons();
}

function renderQuizPalette() {
  const grid = document.getElementById('quiz-palette-grid');
  if (!grid) return;

  grid.innerHTML = quizQuestions.map((q, idx) => {
    const isCurrent = idx === quizCurrentIndex;
    const ans = quizAnswers[idx];
    const isFlagged = quizFlags.has(idx);

    let bg = 'bg-slate-100 text-slate-700 border-slate-200';
    let label = `${idx + 1}`;

    if (ans) {
      if (ans.isCorrect) {
        bg = 'bg-emerald-500 text-white border-emerald-600';
      } else {
        bg = 'bg-rose-500 text-white border-rose-600';
      }
    }

    const ring = isCurrent ? 'ring-2 ring-[#5648ee] ring-offset-2' : '';
    const flagDot = isFlagged ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white"></span>' : '';

    return `
      <button onclick="jumpToQuizQuestion(${idx})" class="relative h-9 rounded-xl border font-black text-xs transition flex items-center justify-center ${bg} ${ring}">
        ${label}
        ${flagDot}
      </button>
    `;
  }).join('');
}

function jumpToQuizQuestion(idx) {
  if (idx < 0 || idx >= quizQuestions.length) return;
  clearTimeout(quizAdvanceTimer);
  quizCurrentIndex = idx;
  renderCurrentQuizQuestion();
  updateQuizDock();
  toggleQuizDrawer(false);
}

function endSessionButtonHandler() {
  if (flashcardActiveMode === 'quiz') {
    endQuizSession();
  } else {
    endFlashcardSession();
  }
}

function endQuizSession() {
  const answeredCount = Object.keys(quizAnswers).length;
  const total = quizQuestions.length;
  if (answeredCount < total) {
    if (!confirm(`Bạn mới làm được ${answeredCount}/${total} câu. Bạn có chắc muốn nộp bài kiểm tra ngay không?`)) {
      return;
    }
  }
  showQuizSummaryModal();
}

function showQuizSummaryModal() {
  clearTimeout(quizAdvanceTimer);
  const total = quizQuestions.length;
  let correct = 0;
  let wrong = 0;

  quizQuestions.forEach((q, idx) => {
    const a = quizAnswers[idx];
    if (a && a.isCorrect) correct++;
    else if (a && !a.isCorrect) wrong++;
  });

  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Record completed vocab quiz
  recordStudyHistoryActivity({
    type: 'vocabulary',
    title: `Kiểm tra từ vựng: ${currentFlashcardTopicTitle || 'Chủ đề từ vựng'}`,
    subtitle: `Quiz: ${correct}/${total} câu đúng (${pct}%)`,
    badge: 'Vocab Quiz',
    score: `${pct}%`,
    accuracy: pct,
    details: {
      topicId: currentFlashcardTopicId,
      topicTitle: currentFlashcardTopicTitle,
      mode: 'quiz',
      correct,
      wrong,
      total
    }
  });

  const modalHtml = `
    <div id="quiz-summary-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl flex flex-col items-center text-center">
        
        <div class="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3 shadow-xs">
          <i data-lucide="award" class="w-8 h-8"></i>
        </div>

        <h3 class="text-2xl font-black text-slate-900">Kết quả Kiểm tra Từ vựng</h3>
        <p class="text-xs text-slate-500 mt-1">${currentFlashcardTopicTitle}</p>

        <!-- Stats Grid -->
        <div class="my-5 p-4 rounded-2xl bg-slate-50 w-full grid grid-cols-3 gap-3 text-center border border-slate-100">
          <div>
            <div class="text-2xl font-black text-emerald-600">${correct}</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">✓ Đúng</div>
          </div>
          <div>
            <div class="text-2xl font-black text-rose-500">${wrong}</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">✕ Sai</div>
          </div>
          <div>
            <div class="text-2xl font-black text-[#5648ee]">${pct}%</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">Chính xác</div>
          </div>
        </div>

        <!-- Words Review List -->
        <div class="w-full max-h-52 overflow-y-auto mb-5 text-left flex flex-col gap-2 p-1">
          ${quizQuestions.map((q, idx) => {
            const a = quizAnswers[idx];
            const isOk = a && a.isCorrect;
            const isWrong = a && !a.isCorrect;
            return `
              <div class="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 text-xs">
                <div>
                  <span class="font-extrabold text-slate-900">${q.word}</span>
                  <span class="text-slate-400 font-mono text-[11px] ml-1">${q.phonetic || ''}</span>
                  <div class="text-slate-500 text-[11px] mt-0.5">${q.correctMeaning}</div>
                </div>
                <div class="text-right">
                  <span class="font-extrabold ${isOk ? 'text-emerald-600' : (isWrong ? 'text-rose-500' : 'text-slate-400')}">
                    ${isOk ? '✓ Đúng' : (isWrong ? '✕ Sai' : '○ Bỏ qua')}
                  </span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Action Buttons -->
        <div class="w-full flex flex-col gap-2.5">
          ${wrong > 0 ? `
            <button onclick="closeModal('quiz-summary-modal'); initVocabQuiz(true);" class="w-full py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-1.5">
              <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Kiểm tra lại ${wrong} câu đã làm sai
            </button>
          ` : ''}
          <button onclick="closeModal('quiz-summary-modal'); initVocabQuiz(false);" class="w-full py-3 rounded-2xl bg-[#5648ee] hover:bg-[#4335df] text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-1.5">
            <i data-lucide="refresh-cw" class="w-4 h-4"></i> Làm lại toàn bộ bài kiểm tra
          </button>
          <button onclick="closeModal('quiz-summary-modal'); switchFlashcardMode('study');" class="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs transition flex items-center justify-center gap-1.5">
            <i data-lucide="layers" class="w-4 h-4"></i> Quay lại học Flashcard
          </button>
          <button onclick="closeModal('quiz-summary-modal'); showView('home'); switchTab('vocabulary');" class="w-full py-2 text-slate-500 hover:text-slate-800 text-xs font-bold transition">
            Quay về kho từ vựng
          </button>
        </div>

      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
  if (window.lucide) lucide.createIcons();
}


function cleanHtmlText(str) {
  if (!str || typeof str !== 'string') return '';
  return str.replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&hellip;/g, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

function flashcardKey(topic) {
  return 'mihi_fc_v2_'+topic;
}

function persistFlashcards() {
  if (!currentFlashcardTopicId || isWrongVocabReviewMode || !getAuthToken()) return;
  try {
    localStorage.setItem(flashcardKey(currentFlashcardTopicId),JSON.stringify({
      status:flashcardStatus,flags:[...flashcardFlags],updated:Date.now()
    }));
  } catch { return; }
  syncStudyTimeToBackend();
}

function restoreFlashcards(topic) {
  flashcardStatus={};
  flashcardFlags=new Set();
  try {
    const record=JSON.parse(localStorage.getItem(flashcardKey(topic)));
    if (record?.status && Array.isArray(record.flags)) {
      flashcardStatus=record.status;
      flashcardFlags=new Set(record.flags);
    }
  } catch {}
}

let flashcardLoad=0;
async function startFlashcardSession(topicId, topicTitle, onlyUnlearned = false, mode='study') {
  if (!requireAuth('🔒 Vui lòng đăng nhập để học từ vựng và lưu tiến trình!')) return;
  if (topicId==='wrong_vocab_review') {
    if (onlyUnlearned) {
      const remaining=currentFlashcards.filter(c=>flashcardStatus[c.id]===false);
      if (!remaining.length) return alert('Bạn đã thuộc hết các thẻ trong lượt này.');
      return startWrongVocabReview(mode,false,remaining);
    }
    return startWrongVocabReview(mode);
  }
  const request=++flashcardLoad, token=getAuthToken();
  // If practiceSummary is not loaded yet, fetch it
  if (!practiceSummary.length) {
    try {
      const psResp = await fetch('/api/practice');
      if (psResp.ok) {
        practiceSummary = await psResp.json();
      }
    } catch (e) {
      console.warn('Could not preload practiceSummary:', e);
    }
  }

  // Resolve topicId if it's a slug, title, localized name or empty
  if (practiceSummary) {
    const vocabData = practiceSummary.find(p => p.slug === 'vocabulary');
    if (vocabData) {
      const allVocabTopics = [...(vocabData.byTopic || []), ...(vocabData.byPart || [])];
      const cleanTitle = (topicTitle || '').replace(/^Từ vựng:\s*/i, '').replace(/\s*\(.*?\)/g, '').trim().toLowerCase();
      const cleanId = (topicId || '').replace(/^Từ vựng:\s*/i, '').replace(/\s*\(.*?\)/g, '').trim().toLowerCase();

      const match = allVocabTopics.find(t=>t.id===topicId) || allVocabTopics.find(t =>
        (t.slug && (t.slug === topicId || t.slug === cleanId)) || 
        (t.name && t.name.toLowerCase() === cleanId) ||
        (t.name && t.name.toLowerCase() === cleanTitle) ||
        (cleanTitle && t.name && cleanTitle.includes(t.name.toLowerCase())) ||
        (cleanTitle && t.name && t.name.toLowerCase().includes(cleanTitle)) ||
        (topicTitle && t.name && topicTitle.toLowerCase().includes(t.name.toLowerCase()))
      );
      if (match) {
        topicId = match.id;
        if (!topicTitle) topicTitle = match.name;
      } else if (!topicId && allVocabTopics.length > 0) {
        // Fallback to first available topic if id is completely missing
        topicId = allVocabTopics[0].id;
        if (!topicTitle) topicTitle = allVocabTopics[0].name;
      }
    }
  }

  if (request!==flashcardLoad || token!==getAuthToken()) return;

  // Show loading indicator
  const loadToast = document.createElement('div');
  loadToast.id = 'loading-toast';
  loadToast.className = 'fixed bottom-8 right-8 bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 z-50 animate-bounce text-xs font-bold';
  loadToast.innerHTML = '<span class="w-2 h-2 rounded-full bg-[#5648ee] animate-ping"></span> Đang mở bộ thẻ flashcard...';
  document.body.appendChild(loadToast);

  try {
    const resp = await fetch(`/api/test/${topicId}`);
    if (!resp.ok) throw new Error('Không thể tải dữ liệu từ vựng');
    const data = await resp.json();

    if (request!==flashcardLoad || token!==getAuthToken()) return;
    let cards = (data.flashcards || []).map((c, idx) => ({
      ...c,
      id: c.id || String(idx),
      word: cleanHtmlText(c.word || ''),
      phonetic: cleanHtmlText(c.phonetic || ''),
      meaningVi: cleanHtmlText(c.meaningVi || ''),
      meaningEn: cleanHtmlText(c.meaningEn || ''),
      exampleEn: cleanHtmlText(c.exampleEn || c.exampleEnHtml || ''),
      exampleVi: cleanHtmlText(c.exampleVi || c.exampleViHtml || '')
    }));

    if (cards.length === 0) {
      cards = (data.data || []).map((item, idx) => {
        const q = item.question || {};
        return {
          id: q.id || String(idx),
          word: cleanHtmlText(q.questionText || ''),
          phonetic: cleanHtmlText(q.phonetic || ''),
          imageUrl: q.imageUrl || '',
          audioUrl: q.audioUrl || '',
          meaningVi: cleanHtmlText(q.meaningVi || (q.choices && q.choices[0] && q.choices[0].text) || ''),
          meaningEn: cleanHtmlText(q.meaningEn || ''),
          exampleEnHtml: q.explanationHtml || '',
          exampleViHtml: q.explanationViHtml || '',
          exampleEn: cleanHtmlText(q.explanationHtml || ''),
          exampleVi: cleanHtmlText(q.explanationViHtml || '')
        };
      });
    }

    restoreFlashcards(topicId);
    if (onlyUnlearned) cards=cards.filter(c=>flashcardStatus[c.id]===false);

    if (cards.length === 0) {
      alert('Không có thẻ nào để học!');
      loadToast.remove();
      return;
    }

    isWrongVocabReviewMode=false;
    currentFlashcardTopicId=topicId;
    currentFlashcardTopicTitle=topicTitle;
    currentFlashcards = cards;
    flashcardIndex = 0;
    quizQuestions = [];
    quizAnswers = {};
    quizFlags = new Set();

    loadToast.remove();
    showView('flashcard');

    if (mode==='study') recordStudyHistoryActivity({
      type: 'vocabulary',
      title: `Từ vựng: ${topicTitle || 'Chủ đề từ vựng'}`,
      subtitle: `Học Flashcard: ${cards.length} từ vựng`,
      badge: 'Flashcard',
      score: 'Đang học',
      accuracy: null,
      details: { topicId, topicTitle, total: cards.length }
    });

    document.getElementById('fc-topic-title').textContent = topicTitle;
    switchFlashcardMode(mode);
  } catch (err) {
    if (loadToast) loadToast.remove();
    if(request===flashcardLoad) alert('Lỗi tải từ vựng: ' + err.message);
  } finally { loadToast.remove(); }
}

function renderCurrentFlashcard() {
  if (!currentFlashcards[flashcardIndex]) return;
  const card = currentFlashcards[flashcardIndex];

  // Un-flip card if flipped
  const cardEl = document.getElementById('flashcard-card-element');
  Motion.card(cardEl,flashcardIndex);

  // Update progress text
  const progEl = document.getElementById('fc-progress-text');
  if (progEl) progEl.textContent = `${flashcardIndex + 1}/${currentFlashcards.length}`;

  // Front Content
  const imgWrap = document.getElementById('fc-front-img-wrap');
  const imgEl = document.getElementById('fc-front-img');
  if (card.imageUrl) {
    imgEl.src = card.imageUrl;
    imgWrap.classList.remove('hidden');
  } else {
    imgWrap.classList.add('hidden');
  }

  document.getElementById('fc-front-word').textContent = cleanHtmlText(card.word);
  document.getElementById('fc-front-phonetic').textContent = cleanHtmlText(card.phonetic);

  // Back Content
  document.getElementById('fc-back-word').textContent = cleanHtmlText(card.word);
  document.getElementById('fc-back-phonetic').textContent = cleanHtmlText(card.phonetic);
  document.getElementById('fc-back-meaning').textContent = cleanHtmlText(card.meaningVi || card.meaningEn || 'Chưa cập nhật nghĩa');

  const exEn = document.getElementById('fc-back-example-en');
  const exVi = document.getElementById('fc-back-example-vi');

  if (card.exampleEnHtml) {
    exEn.innerHTML = card.exampleEnHtml;
  } else if (card.exampleEn) {
    exEn.textContent = `"${card.exampleEn}"`;
  } else {
    exEn.textContent = '';
  }

  if (card.exampleViHtml) {
    exVi.innerHTML = card.exampleViHtml;
  } else if (card.exampleVi) {
    exVi.textContent = `"${card.exampleVi}"`;
  } else {
    exVi.textContent = '';
  }

  // Audio setup & auto preload
  const audioEl = document.getElementById('fc-audio-element');
  if (audioEl) {
    audioEl.src = card.audioUrl || '';
    audioEl.load();
    if (flashcardActiveMode === 'study' && getVocabSettings().autoPronounce && card.audioUrl) {
      setTimeout(() => {
        if (flashcardActiveMode === 'study') {
          playFlashcardAudio();
        }
      }, 150);
    }
  }

  // Flag state
  const flagBtn = document.getElementById('fc-flag-btn');
  if (flagBtn) {
    if (flashcardFlags.has(card.id)) {
      flagBtn.classList.add('text-amber-500');
    } else {
      flagBtn.classList.remove('text-amber-500');
    }
  }

  // Update Prev / Next button states
  const prevBtns = [document.getElementById('fc-btn-prev'), document.getElementById('fc-counter-prev')];
  const nextBtns = [document.getElementById('fc-btn-next'), document.getElementById('fc-counter-next')];
  const isFirst = (flashcardIndex <= 0);
  const isLast = (flashcardIndex >= currentFlashcards.length - 1);

  prevBtns.forEach(btn => {
    if (btn) {
      btn.disabled = isFirst;
      btn.classList.toggle('opacity-30', isFirst);
      btn.classList.toggle('cursor-not-allowed', isFirst);
    }
  });

  nextBtns.forEach(btn => {
    if (btn) {
      btn.disabled = isLast;
      btn.classList.toggle('opacity-30', isLast);
      btn.classList.toggle('cursor-not-allowed', isLast);
    }
  });

  // Update Overview Counters
  updateFlashcardOverview();
  applyShortcutHintsVisibility();

  if (window.lucide) lucide.createIcons();
}

function updateFlashcardOverview() {
  const total = currentFlashcards.length;
  let learned = 0;
  let unlearned = 0;
  currentFlashcards.forEach(c => {
    if (flashcardStatus[c.id] === true) learned++;
    else if (flashcardStatus[c.id] === false) unlearned++;
  });
  const unanswered = total - (learned + unlearned);

  const lEl = document.getElementById('fc-overview-learned');
  const uEl = document.getElementById('fc-overview-unlearned');
  const unEl = document.getElementById('fc-overview-unanswered');

  if (lEl) lEl.textContent = `${learned}/${total}`;
  if (uEl) uEl.textContent = `${unlearned}/${total}`;
  if (unEl) unEl.textContent = `${unanswered}/${total}`;
}

function flipFlashcard(e) {
  if (e) e.stopPropagation();
  const cardEl = document.getElementById('flashcard-card-element');
  if (cardEl) cardEl.classList.toggle('is-flipped');
}

const VOCAB_SETTINGS_KEY = 'mihi_vocab_settings_v1';
const EXAM_SETTINGS_KEY = 'mihi_exam_settings_v1';

function getVocabSettings() {
  try {
    const raw = localStorage.getItem(VOCAB_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          autoPronounce: parsed.autoPronounce !== false,
          showShortcuts: parsed.showShortcuts !== false
        };
      }
    }
  } catch (e) {}
  return { autoPronounce: true, showShortcuts: true };
}

function saveVocabSettings(settings) {
  try {
    localStorage.setItem(VOCAB_SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {}
}

function getExamSettings() {
  try {
    const raw = localStorage.getItem(EXAM_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          autoAudio: parsed.autoAudio !== false,
          showShortcuts: parsed.showShortcuts !== false
        };
      }
    }
  } catch (e) {}
  return { autoAudio: true, showShortcuts: true };
}

function saveExamSettings(settings) {
  try {
    localStorage.setItem(EXAM_SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {}
}

function applyShortcutHintsVisibility() {
  const vocabShow = getVocabSettings().showShortcuts;
  const examShow = getExamSettings().showShortcuts;

  const fcHints = document.getElementById('fc-shortcut-hints');
  const quizHints = document.getElementById('quiz-shortcut-hints');
  const examHints = document.getElementById('exam-shortcut-hints');

  if (fcHints) fcHints.classList.toggle('hidden', !vocabShow);
  if (quizHints) quizHints.classList.toggle('hidden', !vocabShow);
  if (examHints) examHints.classList.toggle('hidden', !examShow);
}

function renderBehaviorSwitch(trackId, knobId, isOn) {
  const track = document.getElementById(trackId);
  const knob = document.getElementById(knobId);
  if (!track || !knob) return;
  if (isOn) {
    track.className = 'w-12 h-7 rounded-full bg-red-600 p-1 transition-colors duration-200 flex items-center cursor-pointer flex-shrink-0';
    knob.className = 'w-5 h-5 rounded-full bg-white shadow-sm transform translate-x-5 transition-transform duration-200';
  } else {
    track.className = 'w-12 h-7 rounded-full bg-slate-300 p-1 transition-colors duration-200 flex items-center cursor-pointer flex-shrink-0';
    knob.className = 'w-5 h-5 rounded-full bg-white shadow-sm transform translate-x-0 transition-transform duration-200';
  }
}

function toggleVocabAutoPronounce() {
  const settings = getVocabSettings();
  settings.autoPronounce = !settings.autoPronounce;
  saveVocabSettings(settings);
  renderBehaviorSwitch('vocab-auto-audio-track', 'vocab-auto-audio-knob', settings.autoPronounce);
}

function toggleVocabShortcuts() {
  const settings = getVocabSettings();
  settings.showShortcuts = !settings.showShortcuts;
  saveVocabSettings(settings);
  renderBehaviorSwitch('vocab-shortcuts-track', 'vocab-shortcuts-knob', settings.showShortcuts);
  applyShortcutHintsVisibility();
}

function toggleExamAutoAudio() {
  const settings = getExamSettings();
  settings.autoAudio = !settings.autoAudio;
  saveExamSettings(settings);
  renderBehaviorSwitch('exam-auto-audio-track', 'exam-auto-audio-knob', settings.autoAudio);
}

function toggleExamShortcuts() {
  const settings = getExamSettings();
  settings.showShortcuts = !settings.showShortcuts;
  saveExamSettings(settings);
  renderBehaviorSwitch('exam-shortcuts-track', 'exam-shortcuts-knob', settings.showShortcuts);
  applyShortcutHintsVisibility();
}

function buildBehaviorSettingsModalHtml(modalId, title, autoState, shortcutState, onToggleAuto, onToggleShortcut, prefix) {
  return `
    <div id="${modalId}" onclick="if(event.target===this) closeModal('${modalId}')" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div class="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative animate-in zoom-in-95 duration-150">
        <div class="flex items-center justify-between mb-5">
          <h3 class="text-xl font-black text-slate-900">${title}</h3>
          <button onclick="closeModal('${modalId}')" class="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer">
            ✕
          </button>
        </div>

        <div class="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3 px-1">
          HÀNH VI
        </div>

        <div class="space-y-3">
          <div onclick="${onToggleAuto}()" class="p-3 px-4 rounded-2xl bg-rose-50/70 hover:bg-rose-50 flex items-center justify-between gap-4 cursor-pointer select-none transition">
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                <i data-lucide="play" class="w-4 h-4"></i>
              </div>
              <span class="text-sm font-bold text-red-900">Tự phát audio khi vào câu</span>
            </div>
            <div id="${prefix}-auto-audio-track" class="w-12 h-7 rounded-full ${autoState ? 'bg-red-600' : 'bg-slate-300'} p-1 transition-colors duration-200 flex items-center cursor-pointer flex-shrink-0">
              <div id="${prefix}-auto-audio-knob" class="w-5 h-5 rounded-full bg-white shadow-sm transform ${autoState ? 'translate-x-5' : 'translate-x-0'} transition-transform duration-200"></div>
            </div>
          </div>

          <div onclick="${onToggleShortcut}()" class="p-3 px-4 rounded-2xl bg-rose-50/70 hover:bg-rose-50 flex items-center justify-between gap-4 cursor-pointer select-none transition">
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                <i data-lucide="file-text" class="w-4 h-4"></i>
              </div>
              <span class="text-sm font-bold text-red-900">Hiển thị phím tắt</span>
            </div>
            <div id="${prefix}-shortcuts-track" class="w-12 h-7 rounded-full ${shortcutState ? 'bg-red-600' : 'bg-slate-300'} p-1 transition-colors duration-200 flex items-center cursor-pointer flex-shrink-0">
              <div id="${prefix}-shortcuts-knob" class="w-5 h-5 rounded-full bg-white shadow-sm transform ${shortcutState ? 'translate-x-5' : 'translate-x-0'} transition-transform duration-200"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function openVocabSettingsModal() {
  const existing = document.getElementById('vocab-settings-modal');
  if (existing) existing.remove();
  const s = getVocabSettings();
  document.body.insertAdjacentHTML('beforeend', buildBehaviorSettingsModalHtml(
    'vocab-settings-modal',
    'Cài đặt học từ vựng',
    s.autoPronounce,
    s.showShortcuts,
    'toggleVocabAutoPronounce',
    'toggleVocabShortcuts',
    'vocab'
  ));
  if (window.lucide) lucide.createIcons();
}

function openExamSettingsModal() {
  const existing = document.getElementById('exam-settings-modal');
  if (existing) existing.remove();
  const s = getExamSettings();
  document.body.insertAdjacentHTML('beforeend', buildBehaviorSettingsModalHtml(
    'exam-settings-modal',
    'Cài đặt làm bài & audio',
    s.autoAudio,
    s.showShortcuts,
    'toggleExamAutoAudio',
    'toggleExamShortcuts',
    'exam'
  ));
  if (window.lucide) lucide.createIcons();
}

function playFlashcardAudio(e) {
  if (e) e.stopPropagation();
  const audioEl = document.getElementById('fc-audio-element');
  if (audioEl && audioEl.src) {
    audioEl.currentTime = 0;
    audioEl.play().catch(err => console.log('Audio autoplay prevented:', err));
  }
}

function toggleFlagFlashcard() {
  const card = currentFlashcards[flashcardIndex];
  if (!card) return;
  if (flashcardFlags.has(card.id)) {
    flashcardFlags.delete(card.id);
  } else {
    flashcardFlags.add(card.id);
  }
  persistFlashcards();
  const flagBtn = document.getElementById('fc-flag-btn');
  if (flagBtn) {
    if (flashcardFlags.has(card.id)) flagBtn.classList.add('text-amber-500');
    else flagBtn.classList.remove('text-amber-500');
  }
}

function prevFlashcard(e) {
  if (e) e.stopPropagation();
  if (flashcardIndex > 0) {
    flashcardIndex--;
    renderCurrentFlashcard();
  }
}

function nextFlashcard(e) {
  if (e) e.stopPropagation();
  if (flashcardIndex < currentFlashcards.length - 1) {
    flashcardIndex++;
    renderCurrentFlashcard();
  }
}

function markFlashcard(isMemorized) {
  const card = currentFlashcards[flashcardIndex];
  if (!card) return;

  Community.word(card.word);
  flashcardStatus[card.id] = isMemorized;
  persistFlashcards();
  recordStreakActivity('học từ vựng');
  updateFlashcardOverview();

  if (flashcardIndex < currentFlashcards.length - 1) {
    flashcardIndex++;
    renderCurrentFlashcard();
  } else {
    showFlashcardSummaryModal();
  }
}

function endFlashcardSession() {
  if (confirm('Bạn có muốn kết thúc phiên học từ vựng này không?')) {
    showFlashcardSummaryModal();
  }
}

function showFlashcardSummaryModal() {
  const total = currentFlashcards.length;
  let learned = 0;
  let unlearned = 0;
  currentFlashcards.forEach(c => {
    if (flashcardStatus[c.id] === true) learned++;
    else if (flashcardStatus[c.id] === false) unlearned++;
  });
  const pct = total > 0 ? Math.round((learned / total) * 100) : 0;

  // Record completed flashcard session
  recordStudyHistoryActivity({
    type: 'vocabulary',
    title: `Từ vựng: ${currentFlashcardTopicTitle || 'Chủ đề từ vựng'}`,
    subtitle: `Flashcard: ${learned}/${total} từ ghi nhớ (${pct}%)`,
    badge: 'Flashcard',
    score: `${learned}/${total} từ`,
    accuracy: pct,
    details: {
      topicId: currentFlashcardTopicId,
      topicTitle: currentFlashcardTopicTitle,
      mode: 'flashcard',
      learned,
      unlearned,
      total
    }
  });

  const modalHtml = `
    <div id="fc-summary-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div class="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl flex flex-col items-center text-center">
        
        <div class="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4 shadow-sm">
          <i data-lucide="award" class="w-8 h-8"></i>
        </div>

        <h3 class="text-2xl font-black text-slate-900">Hoàn thành phiên học!</h3>
        <p class="text-xs text-slate-500 mt-1">${currentFlashcardTopicTitle}</p>

        <!-- Stats Circle / Score -->
        <div class="my-6 p-4 rounded-2xl bg-slate-50 w-full grid grid-cols-3 gap-3 text-center border border-slate-100">
          <div>
            <div class="text-2xl font-black text-emerald-600">${learned}</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">Đã thuộc</div>
          </div>
          <div>
            <div class="text-2xl font-black text-rose-500">${unlearned}</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">Chưa thuộc</div>
          </div>
          <div>
            <div class="text-2xl font-black text-[#5648ee]">${pct}%</div>
            <div class="text-[11px] font-bold text-slate-500 mt-0.5">Ghi nhớ</div>
          </div>
        </div>

        <!-- Words List preview -->
        <div class="w-full max-h-48 overflow-y-auto mb-6 text-left flex flex-col gap-2 p-1">
          ${currentFlashcards.map(c => {
            const isOk = flashcardStatus[c.id] === true;
            const isNotOk = flashcardStatus[c.id] === false;
            return `
              <div class="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 text-xs">
                <span class="font-extrabold text-slate-800">${c.word} <span class="font-normal text-slate-400 font-mono">${c.phonetic || ''}</span></span>
                <span class="font-bold ${isOk ? 'text-emerald-600' : (isNotOk ? 'text-rose-500' : 'text-slate-400')}">
                  ${isOk ? '✓ Đã thuộc' : (isNotOk ? '✗ Chưa thuộc' : '○ Bỏ qua')}
                </span>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Action Buttons -->
        <div class="w-full flex flex-col gap-2.5">
          <button onclick="closeModal('fc-summary-modal'); switchFlashcardMode('quiz')" class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#5648ee] to-indigo-600 hover:brightness-105 text-white font-extrabold text-sm shadow-md shadow-indigo-600/25 transition flex items-center justify-center gap-2">
            <i data-lucide="check-square" class="w-4 h-4"></i> Bắt đầu kiểm tra từ vựng ngay (Quiz)
          </button>
          ${unlearned > 0 ? `
            <button onclick="closeModal('fc-summary-modal'); startFlashcardSession(currentFlashcardTopicId,currentFlashcardTopicTitle,true)" class="w-full py-2.5 rounded-2xl bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 font-extrabold text-xs transition flex items-center justify-center gap-1.5">
              <i data-lucide="rotate-ccw" class="w-4 h-4"></i> Ôn lại ${unlearned} từ chưa thuộc
            </button>
          ` : ''}
          <button onclick="closeModal('fc-summary-modal'); startFlashcardSession(currentFlashcardTopicId,currentFlashcardTopicTitle,false)" class="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs transition flex items-center justify-center gap-1.5">
            <i data-lucide="refresh-cw" class="w-4 h-4"></i> Học lại toàn bộ thẻ
          </button>
          <button onclick="closeModal('fc-summary-modal'); showView('home'); switchTab('vocabulary')" class="w-full py-2 text-slate-500 hover:text-slate-800 text-xs font-bold transition">
            Quay về kho từ vựng
          </button>
        </div>

      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  if (window.lucide) lucide.createIcons();
}

const THEME_STORAGE_KEY = 'mihi_theme_mode_v1';

function initThemeMode() {
  let isDark = false;
  try {
    isDark = localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch (e) {}
  applyThemeMode(isDark);
}

function toggleDarkMode() {
  const isDark = !document.body.classList.contains('dark-mode');
  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch (e) {}
  applyThemeMode(isDark);
}

function applyThemeMode(isDark) {
  document.documentElement.classList.add('switching-theme');
  requestAnimationFrame(()=>requestAnimationFrame(()=>document.documentElement.classList.remove('switching-theme')));
  document.body.classList.toggle('dark-mode', isDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',isDark?'#101729':'#ffffff');

  document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
    btn.innerHTML = `<i data-lucide="${isDark ? 'sun' : 'moon'}" class="w-4 h-4 ${isDark ? 'text-amber-400' : ''}"></i>`;
    btn.title = isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối';
    btn.setAttribute('aria-label',btn.title);
  });
  if (window.lucide) lucide.createIcons();
}

function toggleFullScreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(err => console.log(err));
  } else {
    document.exitFullscreen().catch(err => console.log(err));
  }
}

// ================= DAILY STREAK ENGINE (🔥 MIHI TOEIC) =================
const STREAK_STORAGE_KEY = 'mihi_toeic_streak_v1';
const DEFAULT_STREAK_START_DATE = '2026-11-22';

function getStreakGoalInfo(startDateStr, todayStr = null) {
  const today = todayStr || getLocalDateString();
  const diffDays = Math.max(0, (Date.parse(today) - Date.parse(startDateStr || today)) / 86400000);

  if (diffDays < 14) {
    return {
      requiredMinutes: 15,
      requiredSeconds: 15 * 60,
      stage: 1,
      stageName: 'Giai đoạn 1 (2 tuần đầu)',
      daysElapsed: diffDays + 1
    };
  } else if (diffDays < 28) {
    return {
      requiredMinutes: 30,
      requiredSeconds: 30 * 60,
      stage: 2,
      stageName: 'Giai đoạn 2 (Tuần 3 - 4)',
      daysElapsed: diffDays + 1
    };
  } else {
    return {
      requiredMinutes: 60,
      requiredSeconds: 60 * 60,
      stage: 3,
      stageName: 'Giai đoạn 3 (Duy trì 1 tiếng)',
      daysElapsed: diffDays + 1
    };
  }
}

function getTodayLocalStudySeconds() {
  try {
    const studyData = getStudyTimeData();
    const today = getLocalDateString();
    return (studyData.daily && studyData.daily[today] && studyData.daily[today].total) || 0;
  } catch (e) {
    return 0;
  }
}

function getLocalDateString(date = new Date()) {
  return Study.vnDate(date.getTime());
}

function getStreakData() {
  try {
    const raw = localStorage.getItem(STREAK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.currentStreak === 'number') {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading streak data:', e);
  }

  // Default initial streak for new learner (starts at 0 until they study today's goal)
  const today = getLocalDateString();
  const initial = {
    currentStreak: 0,
    bestStreak: 0,
    totalDays: 0,
    startDate: today,
    lastActiveDate: null,
    history: []
  };
  try {
    localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(initial));
  } catch (e) {}
  return initial;
}

function sanitizeTodayStreak(data) {
  const next = Study.streakForDay(data, getLocalDateString(), getTodayLocalStudySeconds());
  if (JSON.stringify(next) !== JSON.stringify(data)) {
    try { localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(next)); } catch {}
  }
  return next;
}

function initStreak() {
  updateStreakUI();
}

function recordStreakActivity() {
  const previous = getStreakData();
  const data = sanitizeTodayStreak(previous);
  const metGoal = data.lastActiveDate === getLocalDateString();
  updateStreakUI(data);
  if (metGoal && previous.lastActiveDate !== data.lastActiveDate) {
    showStreakToast(data.currentStreak);
    lastStudyTimeSync = 0;
    syncStudyTimeToBackend();
  }
  return metGoal;
}

function checkInStreakManually() {
  const data = getStreakData();
  const today = getLocalDateString();
  const goalInfo = getStreakGoalInfo(data.startDate || today, today);
  const todaySeconds = getTodayLocalStudySeconds();

  if (todaySeconds < goalInfo.requiredSeconds) {
    const studiedMins = Math.floor(todaySeconds / 60);
    const missingMins = Math.max(1, goalInfo.requiredMinutes - studiedMins);
    alert(`⏳ Bạn mới học được ${studiedMins}/${goalInfo.requiredMinutes} phút hôm nay (${goalInfo.stageName})!\n\nHãy học thêm ${missingMins} phút nữa (Flashcard, Ngữ pháp hoặc Luyện đề), ngọn lửa Streak sẽ TỰ ĐỘNG được thắp sáng! 🔥`);
    return;
  }

  recordStreakActivity('điểm danh');
  openStreakModal(); // Re-render modal with updated state
}

function updateStreakUI(data) {
  const isLoggedIn = !!(typeof currentAuthUser !== 'undefined' && currentAuthUser && getAuthToken());
  if (!data) data = getStreakData();
  if (isLoggedIn) data = sanitizeTodayStreak(data);
  const today = getLocalDateString();
  const isTodayActive = isLoggedIn && (data.lastActiveDate === today);
  const displayStreak = isLoggedIn ? (data.currentStreak || 0) : 0;

  // 1. Header Button
  const headerCount = document.getElementById('header-streak-count');
  const headerBtn = document.getElementById('streak-header-btn');
  if (headerCount) headerCount.textContent = displayStreak;
  if (headerBtn) {
    if (isTodayActive) {
      headerBtn.className = "flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-50 to-orange-50 border border-orange-300 text-orange-600 hover:bg-orange-100 font-black text-xs shadow-xs hover:scale-105 active:scale-95 transition-all cursor-pointer group";
    } else {
      headerBtn.className = "flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 hover:bg-slate-200 font-bold text-xs shadow-2xs hover:scale-105 active:scale-95 transition-all cursor-pointer group";
    }
  }

  // 2. Home Page Banner
  const homeDays = document.getElementById('home-streak-days');
  const homeBadge = document.getElementById('home-streak-status-badge');
  const homeSubtitle = document.getElementById('home-streak-subtitle');

  if (homeDays) homeDays.textContent = displayStreak;
  if (homeBadge) {
    homeBadge.textContent = !isLoggedIn ? 'Chưa đăng nhập' : isTodayActive ? 'Đã đạt mục tiêu' : 'Đang học';
    homeBadge.classList.toggle('complete', isLoggedIn && isTodayActive);
  }
  if (homeSubtitle) {
    if (!isLoggedIn) {
      homeSubtitle.textContent = 'Đăng nhập để lưu thời gian học và theo dõi chuỗi ngày của bạn.';
    } else {
      const goalInfo = getStreakGoalInfo(data.startDate || DEFAULT_STREAK_START_DATE, today);
      const studiedMins = Math.floor(getTodayLocalStudySeconds() / 60);
      const userName = Study.learnerName(currentAuthUser);
      if (isTodayActive) {
        homeSubtitle.textContent = `Tuyệt vời ${userName}! Bạn đã học ${studiedMins}/${goalInfo.requiredMinutes} phút & giữ được ngọn lửa hôm nay 🔥.`;
      } else {
        homeSubtitle.textContent = `Hôm nay bạn mới học ${studiedMins}/${goalInfo.requiredMinutes} phút (${goalInfo.stageName}). Học đủ ${goalInfo.requiredMinutes} phút để thắp lửa nhé!`;
      }
    }
  }
}

function showStreakToast(streakCount) {
  const toast = document.getElementById('streak-toast');
  const msg = document.getElementById('streak-toast-msg');
  if (!toast || !msg) return;

  msg.textContent = `Tuyệt vời, ${Study.learnerName(currentAuthUser)}! Bạn vừa duy trì chuỗi học ${streakCount} ngày liên tiếp! 🔥`;
  toast.classList.remove('translate-y-[-150%]', 'opacity-0', 'pointer-events-none');
  toast.classList.add('translate-y-0', 'opacity-100');

  setTimeout(() => {
    toast.classList.remove('translate-y-0', 'opacity-100');
    toast.classList.add('translate-y-[-150%]', 'opacity-0', 'pointer-events-none');
  }, 4000);
}

function openStreakModal() {
  if (!requireAuth('🔒 Vui lòng đăng nhập để xem và điểm danh Streak của bạn!')) return;
  const data = getStreakData();
  const today = getLocalDateString();
  const isTodayActive = (data.lastActiveDate === today);

  // Calculate current week days (Monday -> Sunday)
  const now = new Date();
  const currentDayOfWeek = now.getDay(); // 0 is Sun, 1 is Mon...
  const distanceToMonday = (currentDayOfWeek + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - distanceToMonday);

  const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  let weekDaysHtml = '';

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dateStr = getLocalDateString(d);
    const dayNum = d.getDate();
    const isToday = (dateStr === today);
    const hasLearned = Array.isArray(data.history) && data.history.includes(dateStr);
    const isFuture = (d > now && !isToday);

    let dayBadge = '';
    let dayBorder = isToday ? 'border-2 border-orange-500 bg-orange-50/50 shadow-xs' : 'border border-slate-200 bg-white';

    if (hasLearned) {
      dayBadge = `
        <div class="w-8 h-8 mx-auto rounded-full bg-gradient-to-tr from-amber-400 to-orange-500 text-white flex items-center justify-center text-sm shadow-sm font-black">
          🔥
        </div>
      `;
    } else if (isToday) {
      dayBadge = `
        <div class="w-8 h-8 mx-auto rounded-full bg-orange-100 text-orange-600 border border-orange-300 flex items-center justify-center text-xs font-black">
          ⚡
        </div>
      `;
    } else if (isFuture) {
      dayBadge = `
        <div class="w-8 h-8 mx-auto rounded-full bg-slate-100 text-slate-300 flex items-center justify-center text-xs font-bold">
          •
        </div>
      `;
    } else {
      // Past day missed
      dayBadge = `
        <div class="w-8 h-8 mx-auto rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-xs font-bold">
          -
        </div>
      `;
    }

    weekDaysHtml += `
      <div class="p-2 rounded-2xl flex flex-col items-center gap-1.5 ${dayBorder} transition">
        <span class="text-[10px] font-black ${isToday ? 'text-orange-600' : 'text-slate-400'}">${dayNames[i]}</span>
        ${dayBadge}
        <span class="text-[10px] font-bold ${isToday ? 'text-orange-700 font-black' : 'text-slate-500'}">${dayNum}</span>
      </div>
    `;
  }

  // Remove existing modal if any
  const existing = document.getElementById('streak-modal');
  if (existing) existing.remove();

  const modalHtml = `
    <div id="streak-modal" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div class="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100 relative animate-in zoom-in-95 duration-150">
        <!-- Close button -->
        <button onclick="closeModal('streak-modal')" aria-label="Đóng bảng chuỗi học" class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer">
          ✕
        </button>
        
        <!-- Header Flame -->
        <div class="text-center pt-2 pb-4">
          <div class="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center text-4xl shadow-xl shadow-orange-500/30 mb-3 animate-bounce">
            🔥
          </div>
          <h3 class="text-2xl font-black text-slate-900 tracking-tight">
            ${data.currentStreak} Ngày Liên Tiếp!
          </h3>
          <p class="text-xs text-slate-500 font-medium mt-1 px-4">
            ${isTodayActive 
              ? '🎉 Tuyệt vời, '+escapeAnswer(Study.learnerName(currentAuthUser))+'! Bạn đã thắp sáng ngọn lửa học tập hôm nay.'
              : '⚡ Hôm nay bạn chưa thắp lửa! Hãy học bài hoặc bấm điểm danh để nối dài chuỗi nhé.'}
          </p>
        </div>

        <!-- 7-Day Week Progress -->
        <div class="bg-slate-50/80 rounded-2xl p-3.5 border border-slate-200/70 mb-5">
          <div class="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mb-2.5 text-center">
            Tiến độ tuần này
          </div>
          <div class="grid grid-cols-7 gap-1.5 text-center">
            ${weekDaysHtml}
          </div>
        </div>

        <!-- Stats Row -->
        <div class="grid grid-cols-2 gap-3 mb-5">
          <div class="p-3.5 rounded-2xl bg-orange-50/80 border border-orange-100 text-center">
            <div class="text-[11px] font-extrabold text-orange-600">Kỷ lục cao nhất</div>
            <div class="text-xl font-black text-orange-700 mt-0.5">${data.bestStreak || 1} ngày</div>
          </div>
          <div class="p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-100 text-center">
            <div class="text-[11px] font-extrabold text-[#5648ee]">Tổng ngày đã học</div>
            <div class="text-xl font-black text-[#5648ee] mt-0.5">${data.totalDays || 1} ngày</div>
          </div>
        </div>

        <!-- Motivational Quote -->
        <div class="p-3 rounded-xl bg-amber-50 border border-amber-200/60 text-center mb-4 text-xs text-amber-800 font-medium">
          💡 <em>"Mỗi ngày một chút thói quen nhỏ sẽ tạo nên bước nhảy vọt điểm số TOEIC 600+!"</em>
        </div>

        <!-- Daily Reminder Quick Status inside Streak Modal -->
        <div class="p-3 rounded-2xl bg-indigo-50/80 border border-indigo-100 flex items-center justify-between gap-3 mb-5">
          <div class="flex items-center gap-2.5 text-left">
            <div class="w-8 h-8 rounded-xl bg-indigo-100 text-[#5648ee] flex items-center justify-center text-sm font-black flex-shrink-0">
              🔔
            </div>
            <div>
              <div class="text-xs font-black text-slate-800">Nhắc nhở giữ lửa Streak</div>
              <div class="text-[11px] text-slate-500 font-medium">Bật thông báo lúc 20:00 mỗi tối</div>
            </div>
          </div>
          <button onclick="closeModal('streak-modal'); openReminderSettingsModal()" class="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-[#5648ee] font-black text-xs hover:bg-indigo-50 shadow-2xs transition cursor-pointer flex-shrink-0">
            Cài đặt 🔔
          </button>
        </div>

        <!-- Action Buttons -->
        <div class="space-y-2.5">
          ${(() => {
            const gInfo = getStreakGoalInfo(data.startDate || DEFAULT_STREAK_START_DATE, today);
            const studiedM = Math.floor(getTodayLocalStudySeconds() / 60);
            const pct = Math.min(100, Math.round((studiedM / gInfo.requiredMinutes) * 100));
            return `
              <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 mb-2">
                <div class="flex items-center justify-between text-[11px] font-black mb-1.5">
                  <span class="text-slate-700">${gInfo.stageName}</span>
                  <span class="${studiedM >= gInfo.requiredMinutes ? 'text-emerald-600' : 'text-orange-600'}">${studiedM} / ${gInfo.requiredMinutes} phút</span>
                </div>
                <div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                  <div class="${studiedM >= gInfo.requiredMinutes ? 'bg-emerald-500' : 'bg-orange-500'} h-full rounded-full transition-all duration-300" style="width: ${pct}%"></div>
                </div>
              </div>
            `;
          })()}
          ${!isTodayActive ? `
            <button onclick="checkInStreakManually()" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-105 active:scale-98 text-white font-black text-sm shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer">
              <span class="text-base">🔥</span> Thắp lửa & Điểm danh ngay
            </button>
          ` : `
            <div class="w-full py-3 px-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-black text-xs flex items-center justify-center gap-2">
              <i data-lucide="check-circle" class="w-4 h-4"></i> Đã hoàn thành điểm danh hôm nay!
            </div>
          `}
          <button onclick="closeModal('streak-modal'); switchTab('vocabulary')" class="w-full py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer flex items-center justify-center gap-2">
            <i data-lucide="sparkles" class="w-3.5 h-3.5 text-[#5648ee]"></i> Học từ vựng Flashcard ngay (2 phút)
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
  if (window.lucide) lucide.createIcons();
}

// ================= DAILY REMINDER & WEB NOTIFICATION ENGINE =================
const REMINDER_STORAGE_KEY = 'mihi_reminder_settings_v2';
let swRegistration = null;

function reminderKey() {
  return REMINDER_STORAGE_KEY + ':' + (currentAuthUser?.id || 'guest');
}

// Only the previously signed-in account may inherit the old device schedule.
function migrateReminderSettings() {
  const owner = localStorage.getItem('mihi_progress_owner_v1');
  const legacyKey = 'mihi_reminder_settings_v1';
  const raw = localStorage.getItem(REMINDER_STORAGE_KEY) || localStorage.getItem(legacyKey);
  if (!raw) return;
  const key = REMINDER_STORAGE_KEY + ':' + owner;
  if (owner && !localStorage.getItem(key)) localStorage.setItem(key, raw);
  localStorage.removeItem(REMINDER_STORAGE_KEY);
  localStorage.removeItem(legacyKey);
}

function getReminderSettings() {
  try {
    migrateReminderSettings();
    const raw = localStorage.getItem(reminderKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.enabled === 'boolean' && !('lastNotifiedDate' in parsed)) {
        if (!parsed.morningTime) parsed.morningTime = '08:00';
        if (!parsed.eveningTime) parsed.eveningTime = parsed.reminderTime || '20:00';
        if (!('morningEnabled' in parsed)) parsed.morningEnabled = true;
        if (!('eveningEnabled' in parsed)) parsed.eveningEnabled = true;
        return parsed;
      }
    }
    if (raw) {
      const legacy = JSON.parse(raw);
      return {
        enabled: legacy.enabled ?? true,
        morningEnabled: true,
        morningTime: '08:00',
        lastMorningNotifiedDate: null,
        eveningEnabled: true,
        eveningTime: legacy.reminderTime || '20:00',
        lastEveningNotifiedDate: legacy.lastNotifiedDate || null
      };
    }
  } catch (e) {
    console.error('Error reading reminder settings:', e);
  }

  // Default reminder settings: 8h sáng & 8h tối (20:00)
  const defaults = {
    enabled: true,
    morningEnabled: true,
    morningTime: '08:00',
    lastMorningNotifiedDate: null,
    eveningEnabled: true,
    eveningTime: '20:00',
    lastEveningNotifiedDate: null
  };
  saveReminderSettings(defaults);
  return defaults;
}

function saveReminderSettings(settings) {
  try {
    localStorage.setItem(reminderKey(), JSON.stringify(settings));
  } catch (e) {
    console.error('Error saving reminder settings:', e);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

let webPushSubscribed = false;

async function registerWebPushSubscription(test=false) {
  const token=getAuthToken();
  if (!token || (!test && !getReminderSettings().enabled)) return null;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    console.warn('Web Push is not supported in this browser.');
    return null;
  }

  try {
    const reg = await Promise.race([navigator.serviceWorker.ready,new Promise(resolve=>setTimeout(()=>resolve(null),5000))]);
    if(!reg?.pushManager) return null;
    let sub = await reg.pushManager.getSubscription();

    {
      const keyResp = await fetch('/api/push/public-key');
      if (!keyResp.ok) return null;
      const { publicKey } = await keyResp.json();
      const convertedKey = urlBase64ToUint8Array(publicKey);

      const activeKey = sub?.options?.applicationServerKey;
      if (activeKey && (activeKey.byteLength !== convertedKey.length ||
          new Uint8Array(activeKey).some((b,i)=>b!==convertedKey[i]))) {
        if (getAuthToken()!==token || !await sub.unsubscribe()) return null;
        sub=null;
      }
      if (!sub) sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedKey
      });
    }

    if (sub) {
      if (getAuthToken()!==token) return null;
      const saved=await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type':'application/json',Authorization:'Bearer '+token },
        body: JSON.stringify({...sub.toJSON(),settings:getReminderSettings()})
      });
      if (!saved.ok || getAuthToken()!==token) return null;
      webPushSubscribed = true;
      console.log('MiHi TOEIC Web Push registered with server successfully');
      return sub;
    }
  } catch (err) {
    console.warn('Web push register failed or permission not granted:', err);
  }
  return null;
}

async function unlinkPush() {
  webPushSubscribed=false;
  const token=getAuthToken();
  if (!token || !('serviceWorker' in navigator)) return;
  try {
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=await reg?.pushManager?.getSubscription();
    if(!sub) return;
    const response=await fetch('/api/push/unsubscribe',{method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({endpoint:sub.endpoint})});
    return response.ok;
  } catch { return false; }
}

function updatePushPreferences(){
  if (!getReminderSettings().enabled) return unlinkPush();
  if(window.Notification?.permission==='granted') return registerWebPushSubscription();
}

async function testWebPushFromUI() {
  const hasPerm = ('Notification' in window) && Notification.permission === 'granted';
  if (!hasPerm) {
    const granted = await requestReminderPermission();
    if (!granted) {
      alert('Vui lòng chọn "Cho phép (Allow)" khi trình duyệt hỏi quyền thông báo nhé!');
      return;
    }
  }

  const btn = document.getElementById('webpush-test-btn');
  if (btn) {btn.disabled=true;btn.textContent='Đang gửi…';}

  try {
    const sub = await registerWebPushSubscription(true);
    if (!sub) return alert('Trình duyệt chưa đăng ký được Web Push.');
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json',Authorization:'Bearer '+getAuthToken() },
      body: JSON.stringify({ subscription: sub })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      alert('🎉 Đã gửi thông báo từ trang web MiHi TOEIC! Bạn hãy nhìn góc màn hình máy tính / thanh thông báo điện thoại nhé!');
    } else {
      alert('Lỗi: ' + (data.error || 'Vui lòng kiểm tra lại quyền thông báo'));
    }
  } catch (err) {
    alert('Lỗi gửi Web Push: ' + err.message);
  } finally {
    if (btn) {btn.textContent='Gửi thử';btn.disabled=false;}
  }
}

async function initDailyReminders() {
  // Register Service Worker
  if ('serviceWorker' in navigator) {
    try {
      swRegistration = await navigator.serviceWorker.register('/sw.js');
      console.log('MiHi TOEIC Service Worker registered successfully');

      // Auto-register Web Push subscription if permission already granted
      if (('Notification' in window) && Notification.permission === 'granted') {
        registerWebPushSubscription();
      }
    } catch (err) {
      console.log('Service Worker registration skipped or failed:', err);
    }
  }

  updateReminderBellUI();

  // Check periodically (every 60 seconds)
  checkDailyReminderScheduler();
  setInterval(checkDailyReminderScheduler, 60000);
}

function updateReminderBellUI() {
  const dot = document.getElementById('reminder-bell-dot');
  const btn = document.getElementById('reminder-bell-btn');
  if (!dot || !btn) return;

  const settings = getReminderSettings();
  const hasPermission = ('Notification' in window) && Notification.permission === 'granted';

  if (settings.enabled && hasPermission) {
    dot.classList.remove('hidden');
    btn.classList.add('text-indigo-600', 'bg-indigo-50');
    btn.title = `Giờ nhắc học · ${[settings.morningEnabled && settings.morningTime, settings.eveningEnabled && settings.eveningTime].filter(Boolean).join(' · ') || 'Đã tắt'}`;
  } else {
    dot.classList.add('hidden');
    btn.classList.remove('text-indigo-600', 'bg-indigo-50');
    btn.title = 'Cài đặt thông báo nhắc học (8h Sáng & 8h Tối)';
  }
}

async function requestReminderPermission() {
  if (!('Notification' in window)) return false;
  try {
    return await Notification.requestPermission()==='granted';
  } catch { return false; }
}

async function sendBrowserNotification(title, options = {}) {
  const finalOptions = {
    icon: 'https://estudyme.com/images/icon/estudyme/favicon.png',
    badge: 'https://estudyme.com/images/icon/estudyme/favicon.png',
    vibrate: [200, 100, 200],
    data: { url: '/' },
    ...options
  };

  if (swRegistration && swRegistration.showNotification) {
    return swRegistration.showNotification(title, finalOptions);
  } else if ('Notification' in window && Notification.permission === 'granted') {
    return new Notification(title, finalOptions);
  }
}

async function checkDailyReminderScheduler() {
  const learnerId=currentAuthUser?.id;
  if (!learnerId || !getAuthToken() || webPushSubscribed) return;
  const name=Study.learnerName(currentAuthUser);
  const settings = getReminderSettings();
  if (!settings.enabled) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const today = getLocalDateString();
  const streak = getStreakData();
  const now = new Date(Date.now()+7*3600000);
  const currentTimeStr = now.toISOString().slice(11,16);
  const dayOfWeek = now.getUTCDay();

  let changed = false;

  // 1. Morning Reminder (08:00 AM)
  if (settings.morningEnabled && settings.lastMorningNotifiedDate !== today && currentTimeStr === (settings.morningTime || '08:00')) {
    await sendBrowserNotification('🌅 Chào buổi sáng, '+name+'!', {
      body: `Dành 20-30 phút mở Flashcard học 1 chủ đề từ vựng và ôn từ cũ nhé! 🔥 Chuỗi Streak hiện tại: ${streak.currentStreak} ngày.`,
      tag: 'mihi-morning-reminder'
    });
    if(currentAuthUser?.id!==learnerId) return;
    settings.lastMorningNotifiedDate = today;
    changed = true;
  }

  // 2. Evening Streak Rescue Alert (20:00 PM / 8h Tối)
  if (settings.eveningEnabled && settings.lastEveningNotifiedDate !== today && currentTimeStr === (settings.eveningTime || '20:00')) {
    // ONLY send if user has NOT studied today!
    if (streak.lastActiveDate !== today) {
      let eveningMsg = `Chuỗi Streak ${streak.currentStreak} ngày của bạn sắp tắt rồi!`;
      if (dayOfWeek === 0) {
        eveningMsg = `Chủ Nhật: Dành 90 phút làm đề Mini Test / Full Test và chữa cặn kẽ để giữ chuỗi Streak ${streak.currentStreak} ngày nhé!`;
      } else if (dayOfWeek === 1 || dayOfWeek === 3 || dayOfWeek === 5) {
        eveningMsg = `Thứ ${dayOfWeek + 1} (Listening): Luyện 2-3 bài Part 1/2 hoặc Part 3/4 (60-80 phút) để giữ chuỗi Streak ${streak.currentStreak} ngày nhé!`;
      } else {
        eveningMsg = `Thứ ${dayOfWeek + 1} (Reading): Ôn 1 bài Ngữ pháp & Luyện Reading Part 5/7 (60-80 phút) để giữ chuỗi Streak ${streak.currentStreak} ngày nhé!`;
      }

      await sendBrowserNotification('🔥 '+name+' ơi, cùng giữ chuỗi học tập nhé!', {
        body: eveningMsg,
        tag: 'mihi-evening-streak-alert'
      });
    }

    // Mark as checked today so it doesn't repeatedly notify
    settings.lastEveningNotifiedDate = today;
    changed = true;
  }

  if (changed && currentAuthUser?.id===learnerId) {
    saveReminderSettings(settings);
  }
}

function openReminderSettingsModal() {
  if(!requireAuth()) return;
  Preferences.select('alerts');
  showView('settings');
}

// ================= STUDY TIME TRACKER & DASHBOARD ENGINE =================
const STUDY_TIME_STORAGE_KEY = 'mihi_study_time_v1';
let lastUserInteractionTime = Date.now();
let currentStudyCategory = 'general';

function formatStudyTime(seconds) {
  if (!seconds || seconds <= 0) return '0m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function getStudyTimeData() {
  try {
    const raw = localStorage.getItem(STUDY_TIME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.totalSeconds === 'number') {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading study time data:', e);
  }

  // Initial defaults
  const today = getLocalDateString();
  const defaults = {
    totalSeconds: 0,
    categories: {
      vocabulary: 0,
      grammar: 0,
      listening: 0,
      reading: 0,
      exam: 0,
      general: 0
    },
    daily: {
      [today]: {
        total: 0,
        vocabulary: 0,
        grammar: 0,
        listening: 0,
        reading: 0,
        exam: 0,
        general: 0
      }
    }
  };

  saveStudyTimeData(defaults);
  return defaults;
}

function saveStudyTimeData(data) {
  try {
    localStorage.setItem(STUDY_TIME_STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Error saving study time data:', e);
  }
}

function addStudyTime(seconds, category = 'vocabulary') {
  if (!seconds || seconds <= 0) return;
  const data = getStudyTimeData();
  const today = getLocalDateString();

  if (!data.categories) data.categories = {};
  if (!data.daily) data.daily = {};
  if (!data.daily[today]) {
    data.daily[today] = { total: 0, vocabulary: 0, grammar: 0, listening: 0, reading: 0, exam: 0, general: 0 };
  }

  data.totalSeconds = (data.totalSeconds || 0) + seconds;
  data.categories[category] = (data.categories[category] || 0) + seconds;

  data.daily[today].total = (data.daily[today].total || 0) + seconds;
  data.daily[today][category] = (data.daily[today][category] || 0) + seconds;

  saveStudyTimeData(data);

  // Auto-light streak when reaching today's progressive threshold (15p -> 30p -> 60p)
  const streakData = getStreakData();
  const goalInfo = getStreakGoalInfo(streakData.startDate || DEFAULT_STREAK_START_DATE, today);
  const todaySec = (data.daily && data.daily[today] && data.daily[today].total) || 0;
  if (todaySec >= goalInfo.requiredSeconds && streakData.lastActiveDate !== today) {
    recordStreakActivity('đủ mục tiêu ngày');
  }

  // If dashboard is currently visible, update numbers in real time
  const dbView = document.getElementById('view-dashboard');
  if (dbView && !dbView.classList.contains('hidden')) {
    Dashboard.tick(data, today);
    renderCategoryBreakdown(data, today);
  }

  // Periodic sync to server for 9h target reminder
  syncStudyTimeToBackend();
}

let lastStudyTimeSync = 0;
function syncStudyTimeToBackend() {
  if (Date.now() - lastStudyTimeSync < 15000) return;
  lastStudyTimeSync = Date.now();
  syncAccountProgress(false);
}

function initStudyTimeTracker() {
  const recordInteraction = () => {
    lastUserInteractionTime = Date.now();
  };

  ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
    window.addEventListener(evt, recordInteraction, { passive: true });
  });

  // Track active time every 5 seconds if user is logged in and active
  setInterval(() => {
    if (!currentAuthUser || !getAuthToken() || document.hidden || isSimulationPaused || FocusTimer.resting()) return;
    // Check if user interacted within last 2 minutes (120,000ms)
    const isUserActive = (Date.now() - lastUserInteractionTime) < 120000;
    if (!isUserActive) return;

    // Detect active category based on current UI view
    let activeCategory = 'general';

    const fcView = document.getElementById('view-flashcard');
    const examView = document.getElementById('view-exam');
    const lessonModal = document.getElementById('lesson-reader-modal');

    if (fcView && !fcView.classList.contains('hidden')) {
      activeCategory = 'vocabulary';
    } else if (examView && !examView.classList.contains('hidden')) {
      if (expired || submitting) return;
      const current = testClusters[activeClusterIndex]?.questions[0];
      activeCategory = isSimulationMode ? 'exam' : (current?.section || 'exam');
    } else if (!document.getElementById('view-notebook')?.classList.contains('hidden')) {
      activeCategory = Notebook.category();
    } else if (document.getElementById('tutor-dialog') || !document.getElementById('view-dashboard')?.classList.contains('hidden')) {
      activeCategory = 'general';
    } else if (lessonModal) {
      activeCategory = 'grammar';
    } else {
      const activeTabBtn = document.querySelector('.tab-btn.active');
      const activeTabId = activeTabBtn?.id || '';
      if (activeTabId.includes('grammar')) activeCategory = 'grammar';
      else if (activeTabId.includes('vocabulary')) activeCategory = 'vocabulary';
      else if (activeTabId.includes('simulation') || activeTabId.includes('fulltest') || activeTabId.includes('minitest')) activeCategory = 'exam';
      else if (activeTabId.includes('practice')) activeCategory = 'listening';
      else activeCategory = 'vocabulary';
    }

    currentStudyCategory = activeCategory;
    addStudyTime(5, activeCategory);
  }, 5000);
}

let currentCategoryTimeFilter = 'today';

function setCategoryFilter(filter) {
  currentCategoryTimeFilter = filter;
  const btnToday = document.getElementById('cat-filter-today');
  const btnAll = document.getElementById('cat-filter-all');
  if (btnToday && btnAll) {
    if (filter === 'today') {
      btnToday.className = 'px-2.5 py-1 rounded-md bg-white text-slate-900 shadow-2xs font-black transition';
      btnAll.className = 'px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800 transition font-bold';
    } else {
      btnAll.className = 'px-2.5 py-1 rounded-md bg-white text-slate-900 shadow-2xs font-black transition';
      btnToday.className = 'px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800 transition font-bold';
    }
  }
  const data = getStudyTimeData();
  const today = getLocalDateString();
  renderCategoryBreakdown(data, today);
}

function renderCategoryBreakdown(data, today) {
  const catEl = document.getElementById('db-category-cards');
  if (!catEl) return;
  const source = (currentCategoryTimeFilter === 'today')
    ? ((data.daily && data.daily[today]) || {})
    : (data.categories || {});

  const cats = [
    {
      key: 'vocabulary',
      name: 'Từ vựng (Flashcard & Quiz)',
      icon: 'sparkles',
      color: 'text-orange-600 bg-orange-50 border-orange-100',
      seconds: source.vocabulary || 0,
      sub: '48 chủ đề thông dụng',
      action: "switchTab('vocabulary')"
    },
    {
      key: 'grammar',
      name: 'Ngữ pháp TOEIC',
      icon: 'book-open',
      color: 'text-emerald-700 bg-emerald-50 border-emerald-100',
      seconds: source.grammar || 0,
      sub: '38 chuyên đề lý thuyết & mẹo',
      action: "switchTab('grammar')"
    },
    {
      key: 'listening',
      name: 'Luyện nghe (Part 1 - 4)',
      icon: 'headphones',
      color: 'text-blue-600 bg-blue-50 border-blue-100',
      seconds: source.listening || 0,
      sub: 'Mô tả tranh, Hỏi-đáp, Hội thoại',
      action: "switchTab('practice')"
    },
    {
      key: 'reading',
      name: 'Luyện đọc (Part 5 - 7)',
      icon: 'file-text',
      color: 'text-teal-600 bg-teal-50 border-teal-100',
      seconds: source.reading || 0,
      sub: 'Hoàn thành câu, đoạn văn, bài đọc',
      action: "switchTab('practice')"
    },
    {
      key: 'exam',
      name: 'Đề thi thử (Full & Mini Test)',
      icon: 'award',
      color: 'text-[#5648ee] bg-indigo-50 border-indigo-100',
      seconds: source.exam || 0,
      sub: 'Thi chuẩn format ETS/IIG 200 câu',
      action: "switchTab('fulltest')"
    }
  ];

  catEl.innerHTML = cats.map(c => `
    <div class="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-indigo-200 transition flex items-center justify-between gap-3 group">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl ${c.color} flex items-center justify-center font-black flex-shrink-0">
          <i data-lucide="${c.icon}" class="w-5 h-5"></i>
        </div>
        <div>
          <div class="text-xs font-black text-slate-900 group-hover:text-[#5648ee] transition">${c.name}</div>
          <div class="text-[11px] text-slate-400 mt-0.5">${c.sub}</div>
        </div>
      </div>
      <div class="text-right flex-shrink-0">
        <div class="text-sm font-black text-slate-800">${formatStudyTime(c.seconds)}</div>
        <button onclick="${c.action}" class="text-[10px] font-black text-[#5648ee] hover:underline cursor-pointer mt-0.5 block">Vào học →</button>
      </div>
    </div>
  `).join('');
  if (window.lucide) lucide.createIcons();
}

function renderDashboardView() {
  const data = getStudyTimeData();
  const streakData = getStreakData();
  const today = getLocalDateString();
  const isTodayActive = (streakData.lastActiveDate === today);

  // 1. Date Quote
  const quoteEl = document.getElementById('dashboard-date-quote');
  if (quoteEl) {
    const now = new Date();
    const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = dayNames[now.getDay()];
    const dateFormatted = `${dayName}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    quoteEl.textContent = `${dateFormatted} • Bắt đầu hôm nay — chỉ vài phút mỗi ngày là đủ tạo thói quen.`;
  }

  const now = new Date(today);
  const distanceToMonday = (now.getUTCDay()+6)%7;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate()-distanceToMonday);

  const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  let weeklyTotalSec = 0;
  const weekData = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    const dateStr = getLocalDateString(d);
    const daySec = (data.daily && data.daily[dateStr] && data.daily[dateStr].total) || 0;
    weeklyTotalSec += daySec;
    weekData.push({
      dateStr,
      dayNum: d.getUTCDate(),
      dayLabel: dayLabels[i],
      seconds: daySec,
      minutes: Math.round(daySec / 60),
      isToday: (dateStr === today)
    });
  }

  const weeklyTotalEl = document.getElementById('db-weekly-total-time');
  if (weeklyTotalEl) weeklyTotalEl.textContent = formatStudyTime(weeklyTotalSec);

  // Render weekly chart bars
  const chartEl = document.getElementById('db-weekly-chart');
  if (chartEl) {
    const maxMinutes = Math.max(5, ...weekData.map(w => w.minutes));
    chartEl.innerHTML = weekData.map(w => {
      const heightPct = w.seconds ? Math.max(3, Math.round((w.minutes / maxMinutes) * 80)) : 0;
      const barColor = w.isToday 
        ? 'bg-gradient-to-t from-[#5648ee] to-[#7b6dfc] shadow-sm shadow-indigo-500/20' 
        : (w.minutes > 0 ? 'bg-gradient-to-t from-slate-400 to-slate-300' : 'bg-slate-100');

      return `
        <div class="flex-1 flex flex-col items-center h-full justify-end group">
          <span class="text-[10px] font-bold text-slate-500 mb-1 opacity-0 group-hover:opacity-100 transition">${w.minutes}p</span>
          <div class="w-full max-w-[38px] rounded-t-xl ${barColor} transition-all duration-500 cursor-pointer" style="height: ${heightPct}%;" title="${w.dayLabel} (${w.dayNum}): ${w.minutes} phút"></div>
          <span class="text-[11px] font-black mt-2 ${w.isToday ? 'text-[#5648ee]' : 'text-slate-400'}">${w.dayLabel}</span>
        </div>
      `;
    }).join('');
  }

  // 4. Category Breakdown: Học cái gì bao nhiêu phút
  renderCategoryBreakdown(data, today);

  // 5. Week Attendance (Tuần này)
  const attendRowEl = document.getElementById('db-week-attendance-row');
  const attendStatusEl = document.getElementById('db-attendance-status');

  if (attendStatusEl) {
    if (isTodayActive) {
      attendStatusEl.innerHTML = '<span class="text-emerald-600 font-black">✓ Đã điểm danh!</span>';
    } else {
      attendStatusEl.innerHTML = '<span class="text-amber-500 font-black">⚡ Chưa điểm danh hôm nay</span>';
    }
  }

  if (attendRowEl) {
    attendRowEl.innerHTML = weekData.map(w => {
      const isPastOrToday = (new Date(w.dateStr) <= new Date(today));
      const hasStudied = Array.isArray(streakData.history) && streakData.history.includes(w.dateStr);

      let circleContent = '';
      if (hasStudied) {
        circleContent = `
          <div class="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-xs shadow-xs mx-auto">
            ✓
          </div>
        `;
      } else if (w.isToday) {
        circleContent = `
          <div onclick="openStreakModal()" class="w-8 h-8 rounded-full bg-orange-100 border border-orange-300 text-orange-600 flex items-center justify-center font-black text-xs shadow-xs mx-auto animate-pulse cursor-pointer">
            🔥
          </div>
        `;
      } else {
        circleContent = `
          <div class="w-8 h-8 rounded-full bg-slate-100 text-slate-300 flex items-center justify-center font-bold text-xs mx-auto">
            •
          </div>
        `;
      }

      return `
        <div class="flex flex-col items-center gap-1.5 p-1">
          <span class="text-[10px] font-black text-slate-400">${w.dayLabel}</span>
          ${circleContent}
        </div>
      `;
    }).join('');
  }

  if (window.lucide) lucide.createIcons();
}

// ================= END DASHBOARD =================
// ================= WRONG VOCABULARY SPACED REPETITION ENGINE =================
const WRONG_VOCAB_STORAGE_KEY = 'mihi_wrong_vocab_v1';
let wrongVocabList = [];
let isWrongVocabReviewMode = false;

function getLocalWrongVocab() {
  try {
    const raw = localStorage.getItem(WRONG_VOCAB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function saveLocalWrongVocab(list) {
  try {
    localStorage.setItem(WRONG_VOCAB_STORAGE_KEY, JSON.stringify(list || []));
  } catch (e) {}
}

function wrongVocabHeaders() {
  const h = { 'Content-Type': 'application/json' };
  const t = getAuthToken();
  if (t) h['Authorization'] = `Bearer ${t}`;
  return h;
}

async function loadWrongVocab() {
  if (!currentAuthUser || !getAuthToken()) {
    wrongVocabList = [];
    renderHomeWrongVocabSection();
    return;
  }
  const token = getAuthToken();
  // Render immediately from localStorage so UI never hangs on "Đang tải..."
  wrongVocabList = getLocalWrongVocab();
  renderHomeWrongVocabSection();

  try {
    const res = await fetch('/api/wrong-vocab', { headers: wrongVocabHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.items)) {
        if (token !== getAuthToken()) return;
        wrongVocabList = data.items;
        saveLocalWrongVocab(wrongVocabList);
        renderHomeWrongVocabSection(data.today);
      }
    }
  } catch (e) {
    console.error('Error loading wrong vocab:', e);
  }
}

async function recordWrongVocabWord(card) {
  if (!card || !card.word) return;
  const token = getAuthToken();
  const today = getLocalDateString();
  const dueDate = Study.vnDate(Date.now() + 86400000);

  const payloadCard = {
    id: card.id || String(card.word).trim().toLowerCase(),
    word: card.word,
    phonetic: card.phonetic || '',
    meaningVi: card.meaningVi || card.meaningEn || '',
    audioUrl: card.audioUrl || '',
    imageUrl: card.imageUrl || '',
    exampleEn: card.exampleEn || '',
    exampleVi: card.exampleVi || '',
    topicId: card.topicId || currentFlashcardTopicId || '',
    topicName: card.topicName || currentFlashcardTopicTitle || '',
    wrongDate: today,
    reviewDueDate: dueDate,
    notified: false
  };

  // Update local immediately
  const wordKey = String(payloadCard.word).trim().toLowerCase();
  const localList = getLocalWrongVocab();
  const idx = localList.findIndex(x => (x.id && payloadCard.id && x.id === payloadCard.id) || (x.word && x.word.toLowerCase() === wordKey));
  if (idx >= 0) localList[idx] = { ...payloadCard, wrongCount: (localList[idx].wrongCount || 1) + 1 };
  else localList.unshift({ ...payloadCard, wrongCount: 1 });
  wrongVocabList = localList;
  saveLocalWrongVocab(wrongVocabList);
  renderHomeWrongVocabSection(today);

  try {
    const res = await fetch('/api/wrong-vocab/add', {
      method: 'POST',
      headers: wrongVocabHeaders(),
      body: JSON.stringify({ card: payloadCard })
    });
    if (res.ok) {
      const data = await res.json();
      if (token === getAuthToken() && Array.isArray(data.items)) {
        wrongVocabList = data.items;
        saveLocalWrongVocab(wrongVocabList);
        renderHomeWrongVocabSection(data.today);
      }
    }
  } catch (e) {
    console.error('Error saving wrong vocab:', e);
  }
}

async function advanceVocabReview(id) {
  const token = getAuthToken();
  try {
    const res = await fetch('/api/wrong-vocab/review', {
      method:'POST',headers:wrongVocabHeaders(),body:JSON.stringify({id})
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (token !== getAuthToken()) return;
    wrongVocabList = data.items;
    saveLocalWrongVocab(wrongVocabList);
    renderHomeWrongVocabSection(data.today);
  } catch {
    if (token === getAuthToken()) alert('Chưa lưu được lịch ôn từ. Hãy kiểm tra kết nối.');
  }
}

async function markWrongVocabMastered(id, word, silent = false) {
  const token = getAuthToken();
  const wordKey = word ? String(word).trim().toLowerCase() : '';
  wrongVocabList = getLocalWrongVocab().filter(x => {
    if (id && x.id === id) return false;
    if (wordKey && x.word && x.word.toLowerCase() === wordKey) return false;
    return true;
  });
  saveLocalWrongVocab(wrongVocabList);
  if (!silent) renderHomeWrongVocabSection();

  try {
    const res = await fetch('/api/wrong-vocab/mastered', {
      method: 'POST',
      headers: wrongVocabHeaders(),
      body: JSON.stringify({ id, word })
    });
    if (res.ok) {
      const data = await res.json();
      if (token === getAuthToken() && Array.isArray(data.items)) {
        wrongVocabList = data.items;
        saveLocalWrongVocab(wrongVocabList);
        if (!silent) renderHomeWrongVocabSection();
      }
    }
  } catch (e) {
    console.error('Error removing wrong vocab:', e);
  }
}

function renderHomeWrongVocabSection(todayStr = null) {
  const badgeEl = document.getElementById('home-wrong-vocab-badge');
  const actionsEl = document.getElementById('home-wrong-vocab-actions');
  const bodyEl = document.getElementById('home-wrong-vocab-body');
  if (!bodyEl) return;

  const today = todayStr || getLocalDateString();
  const total = wrongVocabList.length;
  const dueItems = wrongVocabList.filter(w => w.reviewDueDate && today >= w.reviewDueDate);
  document.getElementById('vocab-due-button')?.classList.toggle('hidden',!dueItems.length);

  if (badgeEl) {
    if (dueItems.length > 0) {
      badgeEl.textContent = `${dueItems.length} từ đến hạn ôn!`;
      badgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white animate-pulse';
    } else {
      badgeEl.textContent = `${total} từ chờ ôn`;
      badgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700';
    }
  }

  if (!currentAuthUser || !getAuthToken()) {
    if (actionsEl) actionsEl.classList.add('hidden');
    if (badgeEl) {
      badgeEl.textContent = 'Cần đăng nhập';
      badgeEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600';
    }
    bodyEl.innerHTML = `
      <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-slate-600 text-xs font-semibold flex flex-col sm:flex-row items-center justify-between gap-2">
        <span>🔒 Vui lòng đăng nhập tài khoản để lưu từ sai và nhận lịch ôn tập cá nhân.</span>
        <button onclick="openAuthModal('login')" class="px-3.5 py-1.5 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white font-black text-xs transition cursor-pointer flex-shrink-0">Đăng nhập ngay</button>
      </div>
    `;
    return;
  }

  if (total === 0) {
    if (actionsEl) actionsEl.classList.add('hidden');
    bodyEl.innerHTML = `
      <div class="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-slate-500 text-xs font-medium text-center">
        🎉 Tuyệt vời! Hiện tại bạn chưa có từ vựng nào làm sai cần ôn lại. Khi làm <b>Kiểm tra từ mới</b> bị sai, từ đó sẽ tự động lưu vào đây và hẹn ôn vào ngày mai.
      </div>
    `;
    return;
  }

  if (actionsEl) actionsEl.classList.remove('hidden');

  const cardsHtml = wrongVocabList.slice(0, 8).map((w,index) => {
    const isDue = w.reviewDueDate && today >= w.reviewDueDate;
    let dueLabel = 'Đến hạn ôn!';
    let dueClass = 'bg-rose-600 text-white';
    if (!isDue && w.reviewDueDate) {
      const diff = Math.max(1, Math.ceil((new Date(w.reviewDueDate + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000));
      dueLabel = `Còn ${diff} ngày`;
      dueClass = 'bg-amber-100 text-amber-800';
    }
    return `
      <div class="flex items-center justify-between gap-2 p-2.5 px-3 rounded-2xl bg-slate-50 hover:bg-rose-50/40 border border-slate-200/70 transition">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-black text-slate-900 text-xs">${escapeAnswer(w.word)}</span>
            <span class="text-[11px] font-mono text-slate-400">${escapeAnswer(w.phonetic || '')}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${dueClass}">${dueLabel}</span>
          </div>
          <div class="text-[11px] text-slate-600 truncate mt-0.5">${escapeAnswer(w.meaningVi || '')} · Mốc ${(w.stage||0)+1}/5</div>
        </div>
        <button onclick="markWrongVocabMastered(wrongVocabList[${index}].id,wrongVocabList[${index}].word)" class="w-7 h-7 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-400 hover:text-emerald-600 flex items-center justify-center flex-shrink-0 transition cursor-pointer" title="Đánh dấu đã thuộc & xóa khỏi danh sách">
          ✓
        </button>
      </div>
    `;
  }).join('');

  const moreNotice = wrongVocabList.length > 8
    ? `<div class="text-center text-[11px] text-slate-400 font-semibold mt-2">...và ${wrongVocabList.length - 8} từ khác. Bấm "Kiểm tra lại" để ôn toàn bộ ${wrongVocabList.length} từ!</div>`
    : '';

  bodyEl.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
      ${cardsHtml}
    </div>
    ${moreNotice}
  `;
  if (window.lucide) lucide.createIcons();
}

function startWrongVocabReview(mode = 'quiz', dueOnly = false, subset=null) {
  if (!requireAuth('🔒 Vui lòng đăng nhập để ôn tập từ vựng sai!')) return;
  if (!wrongVocabList || wrongVocabList.length === 0) {
    alert('Hiện tại chưa có từ vựng sai nào để ôn tập!');
    return;
  }

  flashcardLoad++;
  const cards = subset || (dueOnly ? wrongVocabList.filter(w => w.reviewDueDate && w.reviewDueDate <= Study.vnDate()) : wrongVocabList);
  if (!cards.length) return alert('Bạn đã ôn hết từ đến hạn.');
  isWrongVocabReviewMode = true;
  currentFlashcardTopicId = 'wrong_vocab_review';
  currentFlashcardTopicTitle = dueOnly ? 'Từ đến hạn hôm nay' : 'Ôn lại từ sai';

  currentFlashcards = cards.map(w => ({
    id: w.id || w.word,
    topicId:w.topicId,topicName:w.topicName,
    word: w.word,
    phonetic: w.phonetic || '',
    meaningVi: w.meaningVi || '',
    audioUrl: w.audioUrl || '',
    imageUrl: w.imageUrl || '',
    exampleEn: w.exampleEn || '',
    exampleVi: w.exampleVi || ''
  }));

  flashcardIndex = 0;
  flashcardStatus = {};
  flashcardFlags = new Set();
  quizQuestions = [];
  quizAnswers = {};
  quizFlags = new Set();
  quizCurrentIndex = 0;

  const titleEl = document.getElementById('fc-topic-title');
  if (titleEl) titleEl.textContent = currentFlashcardTopicTitle;

  showView('flashcard');
  switchFlashcardMode(mode === 'study' ? 'study' : 'quiz');
}

// ================= USER AUTHENTICATION (LOGIN / REGISTER) =================
const AUTH_TOKEN_KEY = 'mihi_auth_token_v1';
const AUTH_USER_KEY = 'mihi_auth_user_v1';
let currentAuthUser = null;

function getAuthToken() {
  try {
    const ownerId = localStorage.getItem('mihi_progress_owner_v1');
    if (currentAuthUser && ownerId && ownerId !== currentAuthUser.id) return '';
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch { return ''; }
}

window.addEventListener?.('storage', event => {
  if (event.key !== AUTH_TOKEN_KEY && event.key !== null) return;
  Drafts.leave();
  location.reload();
});

function openStudyLink() {
  const url=new URL(location.href);
  const page=url.searchParams.get('study');
  if(!['alerts','plan','words','dashboard','vocabulary'].includes(page)) return;
  if(page!=='vocabulary' && !requireAuth('Đăng nhập để mở mục học tập từ Telegram.')) return;
  url.searchParams.delete('study');
  history.replaceState(history.state,'',url);
  if(page==='alerts') { Preferences.select('alerts');showView('settings'); }
  if(page==='dashboard') showView('dashboard');
  if(page==='plan') switchTab('learning-path',true);
  if(page==='vocabulary') switchTab('vocabulary',true);
  if(page==='words') {
    showView('home');
    loadWrongVocab().then(()=>document.getElementById('home-wrong-vocab-section')?.scrollIntoView({block:'center'}));
  }
}

function setAuthSession(token, user) {
  try {
    // Local progress cache belongs to exactly one account; clear it when the account changes
    const OWNER_KEY = 'mihi_progress_owner_v1';
    migrateReminderSettings();
    if (!user || localStorage.getItem(OWNER_KEY) !== user.id) {
      localStorage.removeItem(STREAK_STORAGE_KEY);
      localStorage.removeItem(STUDY_TIME_STORAGE_KEY);
      localStorage.removeItem(WRONG_VOCAB_STORAGE_KEY);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key.startsWith('mihi_fc_') || key.startsWith('mihi_flashcard_')) localStorage.removeItem(key);
      }
      flashcardLoad++;
      Preferences.leave();
      lastResult=null;
      currentReviewFilter='all';

      currentFlashcards=[];
      currentFlashcardTopicId=null;
      flashcardStatus={};
      flashcardFlags=new Set();
      quizQuestions=[];
      quizAnswers={};
      clearTimeout(quizAdvanceTimer);
      Notebook.reset();
      Studio.close();
      const issue=document.getElementById('issue-dialog');
      if(issue?.open) issue.close();
      Tutor.reset();
      Learning.reset();
      wrongVocabList = [];
      Journal.reset();
      lastStudyTimeSync = 0;
      if (user) localStorage.setItem(OWNER_KEY, user.id);
      else localStorage.removeItem(OWNER_KEY);
    }

    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);

    if (user) localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(AUTH_USER_KEY);
  } catch (e) {}
  if(currentAuthUser?.id !== user?.id) webPushSubscribed=false;
  currentAuthUser = user || null;
  FocusTimer.restore();
  updateReminderBellUI();
  if (user && window.Notification?.permission==='granted') updatePushPreferences();
  Notebook.remind();
  const dashboard=document.getElementById('view-dashboard');
  if (dashboard && !dashboard.classList.contains('hidden')) {
    renderDashboardView();
    Learning.load(true);
  } else if (document.getElementById('tab-btn-learning-path')?.classList.contains('active')) Learning.load();
  Drafts.refresh();
  updateAuthUI();
  if (typeof updateStreakUI === 'function') {
    updateStreakUI();
  }
  if (typeof renderHomeWrongVocabSection === 'function') {
    renderHomeWrongVocabSection();
  }
}

async function initAuth() {
  try {
    const cachedUser = localStorage.getItem(AUTH_USER_KEY);
    if (cachedUser) {
      currentAuthUser = JSON.parse(cachedUser);
      if (currentAuthUser.avatar === '/mihi.jpg') currentAuthUser.avatar = '/avatar.jpg';
      updateAuthUI();
    }
  } catch (e) {}

  const token = getAuthToken();
  if (!token) {
    updateAuthUI();
    return;
  }

  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      if (getAuthToken() !== token) return;
      if (data.authenticated && data.user) {
        setAuthSession(token, data.user);
        syncAccountProgress(true);
      } else {
        setAuthSession('', null);
      }
    }
  } catch (e) {
    console.error('Auth check error:', e);
  }
}

function updateAuthUI() {
  const loginBtn = document.getElementById('header-login-btn');
  const avatarEl = document.getElementById('header-user-avatar');
  const dbGreetingEl = document.getElementById('db-greeting-name');
  const dbAvatarEl = document.getElementById('db-greeting-avatar');
  const otherAvatars = document.querySelectorAll('.auth-only-avatar');

  if (currentAuthUser) {
    if (loginBtn) loginBtn.classList.add('hidden');
    const settingsBtn = document.getElementById('header-settings-btn');
    if (settingsBtn) { settingsBtn.classList.remove('hidden'); settingsBtn.classList.add('flex'); }
    if (avatarEl) {
      avatarEl.classList.remove('hidden');
      avatarEl.title = `${currentAuthUser.fullName} (@${currentAuthUser.username}) — Bấm xem tài khoản`;
      const img = avatarEl.querySelector('img');
      if (img) {
        img.referrerPolicy = 'no-referrer';
        img.onerror = function() { this.onerror = null; this.src = '/avatar.jpg'; };
        img.src = currentAuthUser.avatar || '/avatar.jpg';
      }
    }
    if (dbGreetingEl) {
      dbGreetingEl.textContent = Study.learnerName(currentAuthUser);
    }
    if (dbAvatarEl) {
      dbAvatarEl.innerHTML = `<img src="${escapeAnswer(currentAuthUser.avatar || '/avatar.jpg')}" alt="${escapeAnswer(currentAuthUser.fullName)}" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='/avatar.jpg';" class="w-full h-full object-cover">`;
    }
    otherAvatars.forEach(el => {
      el.classList.remove('hidden');
      const img = el.querySelector('img');
      if (img) {
        img.referrerPolicy = 'no-referrer';
        img.onerror = function() { this.onerror = null; this.src = '/avatar.jpg'; };
        img.src = currentAuthUser.avatar || '/avatar.jpg';
      }
    });
  } else {
    if (loginBtn) loginBtn.classList.remove('hidden');
    const settingsBtn2 = document.getElementById('header-settings-btn');
    if (settingsBtn2) { settingsBtn2.classList.add('hidden'); settingsBtn2.classList.remove('flex'); }
    if (avatarEl) {
      avatarEl.classList.add('hidden');
    }
    if (dbGreetingEl) {
      dbGreetingEl.textContent = 'bạn mới';
    }
    if (dbAvatarEl) {
      dbAvatarEl.innerHTML = 'M';
    }
    otherAvatars.forEach(el => el.classList.add('hidden'));
  }
  if (window.lucide) lucide.createIcons();
}

function requireAuth(message = '🔒 Vui lòng đăng nhập tài khoản để sử dụng tính năng này!') {
  if (currentAuthUser && getAuthToken()) return true;
  openAuthModal('login', message);
  return false;
}

function handleHeaderUserClick() {
  if (currentAuthUser) {
    openAccountModal();
  } else {
    openAuthModal('login');
  }
}

function openAuthModal(defaultTab = 'login', noticeMsg = '') {
  const existing = document.getElementById('auth-modal');
  if (existing) existing.remove();

  const noticeHtml = noticeMsg
    ? `<div class="mb-4 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5648ee] text-xs font-bold text-center">${noticeMsg}</div>`
    : '';

  const modalHtml = `
    <div id="auth-modal" onclick="if(event.target===this) closeModal('auth-modal')" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div class="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100 relative animate-in zoom-in-95 duration-150">
        <button onclick="closeModal('auth-modal')" class="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer">
          ✕
        </button>

        <!-- Brand Header -->
        <div class="text-center mb-5">
          <div class="w-12 h-12 mx-auto rounded-2xl overflow-hidden shadow-lg shadow-indigo-500/25 mb-2.5">
            <img src="/logo.jpg" alt="MiHi TOEIC" class="w-full h-full object-cover">
          </div>
          <h3 class="text-xl font-black text-slate-900">Tài khoản MiHi TOEIC</h3>
          <p class="text-xs text-slate-500 mt-0.5">Đăng nhập hoặc tạo tài khoản để đồng bộ tiến độ học tập</p>
        </div>

        ${noticeHtml}

        <!-- Tabs: Đăng nhập / Đăng ký -->
        <div class="grid grid-cols-2 p-1 bg-slate-100 rounded-2xl mb-5 text-xs font-black">
          <button id="auth-tab-login" onclick="switchAuthTab('login')" class="py-2 rounded-xl transition cursor-pointer">Đăng nhập</button>
          <button id="auth-tab-register" onclick="switchAuthTab('register')" class="py-2 rounded-xl transition cursor-pointer">Đăng ký</button>
        </div>

        <!-- Error / Success Box -->
        <div id="auth-error-box" class="hidden mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold"></div>

        <!-- PANEL 1: LOGIN FORM -->
        <form id="auth-login-form" onsubmit="submitAuthLogin(event)" class="space-y-3.5">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Tên đăng nhập hoặc Email</label>
            <input id="auth-login-id" type="text" required placeholder="VD: minh_hieu hoặc email@gmail.com" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          </div>
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Mật khẩu</label>
            <div class="relative">
              <input id="auth-login-pass" type="password" required placeholder="Nhập mật khẩu..." class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
              <button type="button" onclick="toggleAuthPasswordVisibility('auth-login-pass')" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer">👁️</button>
            </div>
          </div>
          <button type="button" onclick="Recovery.open()" class="block ml-auto text-sm font-bold text-indigo-600 hover:underline">Quên mật khẩu?</button>
          <button type="submit" id="auth-login-submit" class="w-full py-3 rounded-2xl bg-gradient-to-r from-[#5648ee] to-[#4335df] hover:brightness-105 text-white font-black text-sm shadow-lg shadow-indigo-500/25 transition cursor-pointer">
            Đăng nhập ngay
          </button>
        </form>

        <!-- PANEL 2: REGISTER FORM -->
        <form id="auth-register-form" onsubmit="submitAuthRegister(event)" class="space-y-3 hidden">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Họ và tên</label>
            <input id="auth-reg-name" type="text" required placeholder="VD: Nguyễn Minh An" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-extrabold text-slate-700 mb-1">Tên đăng nhập</label>
              <input id="auth-reg-user" type="text" required minlength="3" placeholder="minhhieu" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
            </div>
            <div>
              <label class="block text-xs font-extrabold text-slate-700 mb-1">Email (để khôi phục mật khẩu)</label>
              <input id="auth-reg-email" type="email" placeholder="email@gmail.com" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
            </div>
          </div>
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Mật khẩu (8–128 ký tự)</label>
            <div class="relative">
              <input id="auth-reg-pass" type="password" required minlength="8" maxlength="128" placeholder="••••••" class="w-full px-3.5 py-2 pr-10 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
              <button type="button" onclick="toggleAuthPasswordVisibility('auth-reg-pass')" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer">👁️</button>
            </div>
          </div>
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Xác nhận mật khẩu</label>
            <input id="auth-reg-confirm" type="password" required minlength="8" maxlength="128" placeholder="Nhập lại mật khẩu..." class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          </div>
          <p class="policy-note">Xem <a href="/thong-tin.html#quyen-rieng-tu" target="_blank" rel="noopener">quyền riêng tư</a> và <a href="/thong-tin.html#dieu-khoan" target="_blank" rel="noopener">điều khoản sử dụng</a>.</p>
          <button type="submit" id="auth-reg-submit" class="w-full py-3 rounded-2xl bg-gradient-to-r from-[#ff6b3d] to-[#f59e0b] hover:brightness-105 text-white font-black text-sm shadow-lg shadow-orange-500/25 transition cursor-pointer mt-1">
            Tạo tài khoản mới
          </button>
        </form>

        <!-- Google Sign-In / Sign-Up Section -->
        <div id="google-auth-section" class="mt-4">
          <div class="relative flex items-center justify-center my-4">
            <div class="border-t border-slate-200 w-full"></div>
            <span class="px-3 text-[11px] font-bold text-slate-400 bg-white uppercase whitespace-nowrap">hoặc</span>
            <div class="border-t border-slate-200 w-full"></div>
          </div>
          <div id="google-signin-btn-container" class="flex justify-center"></div>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
  switchAuthTab(defaultTab);
}

let initializedGoogleClient;
async function initGoogleSignInButton(tab = 'login', retryCount = 0) {
  const container = document.getElementById('google-signin-btn-container');
  if (!container) return;

  try {
    if (!window._googleAuthConfig) {
      const res = await fetch('/api/auth/google-config');
      window._googleAuthConfig = res.ok ? await res.json() : { enabled: false, clientId: '' };
    }
  } catch (e) {
    window._googleAuthConfig = { enabled: false, clientId: '' };
  }

  const cfg = window._googleAuthConfig;
  if (cfg && cfg.enabled && cfg.clientId) {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      if (initializedGoogleClient !== cfg.clientId) {
        window.google.accounts.id.initialize({
          client_id: cfg.clientId,
          callback: handleGoogleCredentialResponse
        });
        initializedGoogleClient = cfg.clientId;
      }
      container.innerHTML = '';
      window.google.accounts.id.renderButton(container, {
        theme: document.body.classList.contains('dark-mode') ? 'filled_black' : 'outline',
        size: 'large',
        width: Math.max(200,Math.min(360,container.clientWidth||320)),
        text: tab === 'register' ? 'signup_with' : 'signin_with',
        shape: 'pill',
        locale: 'vi'
      });
    } else if (retryCount < 24) {
      setTimeout(() => initGoogleSignInButton(window._currentAuthTab || tab, retryCount + 1), 250);
    } else {
      container.innerHTML='<button type="button" class="pref-action">Chưa tải được Google · Thử lại</button>';
      container.firstChild.onclick=()=>initGoogleSignInButton(tab);
    }
  } else {
    const label = tab === 'register' ? 'Đăng ký bằng tài khoản Google' : 'Đăng nhập bằng tài khoản Google';
    container.innerHTML = `
      <button type="button" onclick="showAuthError('Đăng nhập Google hiện chưa sẵn sàng. Hãy thử lại sau.')" class="w-full py-2.5 px-4 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm flex items-center justify-center gap-2.5 shadow-2xs transition cursor-pointer">
        <svg class="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
          <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.23 1.15-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.15 7.21 24 12 24z"/>
          <path fill="#FBBC05" d="M5.02 14c-.25-.72-.39-1.49-.39-2.28s.14-1.56.39-2.28V6.3H1.01C.37 7.58 0 9.01 0 10.5s.37 2.92 1.01 4.2l4.01-3.14z"/>
          <path fill="#EA4335" d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.85 1.01 7.01l4.01 3.14C6 6.94 8.75 4.75 12 4.75z"/>
        </svg>
        <span>${label}</span>
      </button>
    `;
  }
}

async function handleGoogleCredentialResponse(response) {
  if (!response || !response.credential) {
    showAuthError('Không nhận được thông tin xác thực từ Google.');
    return;
  }

  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: response.credential })
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthError(data.error || 'Đăng nhập Google thất bại.');
      return;
    }
    setAuthSession(data.token, data.user);
    await syncAccountProgress(true);
    closeModal('auth-modal');
    openStudyLink();
  } catch (err) {
    showAuthError('Lỗi kết nối máy chủ khi đăng nhập Google.');
  }
}

function switchAuthTab(tab) {
  window._currentAuthTab = tab;
  const loginTab = document.getElementById('auth-tab-login');
  const regTab = document.getElementById('auth-tab-register');
  const loginForm = document.getElementById('auth-login-form');
  const regForm = document.getElementById('auth-register-form');
  const errBox = document.getElementById('auth-error-box');
  if (errBox) errBox.classList.add('hidden');

  if (tab === 'register') {
    if (loginForm) loginForm.classList.add('hidden');
    if (regForm) regForm.classList.remove('hidden');
    if (regTab) regTab.className = 'py-2 rounded-xl bg-white text-[#5648ee] shadow-2xs transition cursor-pointer';
    if (loginTab) loginTab.className = 'py-2 rounded-xl text-slate-500 hover:text-slate-800 transition cursor-pointer';
  } else {
    if (regForm) regForm.classList.add('hidden');
    if (loginForm) loginForm.classList.remove('hidden');
    if (loginTab) loginTab.className = 'py-2 rounded-xl bg-white text-[#5648ee] shadow-2xs transition cursor-pointer';
    if (regTab) regTab.className = 'py-2 rounded-xl text-slate-500 hover:text-slate-800 transition cursor-pointer';
  }
  initGoogleSignInButton(tab);
}

function toggleAuthPasswordVisibility(inputId) {
  const inp = document.getElementById(inputId);
  if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
}

function showAuthError(msg) {
  const errBox = document.getElementById('auth-error-box');
  if (errBox) {
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
  }
}

async function submitAuthLogin(e) {
  e.preventDefault();
  const identifier = document.getElementById('auth-login-id')?.value || '';
  const password = document.getElementById('auth-login-pass')?.value || '';
  const btn = document.getElementById('auth-login-submit');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password })
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthError(data.error || 'Đăng nhập thất bại.');
      if (btn) btn.disabled = false;
      return;
    }
    setAuthSession(data.token, data.user);
    await syncAccountProgress(true);
    closeModal('auth-modal');
    openStudyLink();
  } catch (err) {
    showAuthError('Lỗi kết nối máy chủ.');
    if (btn) btn.disabled = false;
  }
}

async function submitAuthRegister(e) {
  e.preventDefault();
  const fullName = document.getElementById('auth-reg-name')?.value || '';
  const username = document.getElementById('auth-reg-user')?.value || '';
  const email = document.getElementById('auth-reg-email')?.value || '';
  const password = document.getElementById('auth-reg-pass')?.value || '';
  const confirm = document.getElementById('auth-reg-confirm')?.value || '';

  if (password !== confirm) {
    showAuthError('Mật khẩu xác nhận không khớp!');
    return;
  }

  const btn = document.getElementById('auth-reg-submit');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, username, email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      showAuthError(data.error || 'Đăng ký thất bại.');
      if (btn) btn.disabled = false;
      return;
    }
    setAuthSession(data.token, data.user);
    await syncAccountProgress(true);
    closeModal('auth-modal');
    openStudyLink();
  } catch (err) {
    showAuthError('Lỗi kết nối máy chủ.');
    if (btn) btn.disabled = false;
  }
}

function openAccountModal() {
  if (!currentAuthUser) return openAuthModal('login');
  const existing = document.getElementById('account-modal');
  if (existing) existing.remove();

  const modalHtml = `
    <div id="account-modal" onclick="if(event.target===this) closeModal('account-modal')" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div class="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 relative animate-in zoom-in-95 duration-150">
        <button onclick="closeModal('account-modal')" class="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer">
          ✕
        </button>

        <div class="text-center mb-5">
          <div class="w-16 h-16 mx-auto rounded-full overflow-hidden ring-4 ring-indigo-100 shadow-md mb-3">
            <img src="${escapeAnswer(currentAuthUser.avatar || '/avatar.jpg')}" alt="${escapeAnswer(currentAuthUser.fullName)}" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='/avatar.jpg';" class="w-full h-full object-cover">
          </div>
          <h3 class="text-lg font-black text-slate-900">${escapeAnswer(currentAuthUser.fullName)}</h3>
          <div class="text-xs text-slate-500 font-semibold">@${escapeAnswer(currentAuthUser.username)}${currentAuthUser.email ? ` • ${escapeAnswer(currentAuthUser.email)}` : ''}</div>
        </div>

        <form onsubmit="submitUpdateProfile(event)" class="space-y-3 mb-4">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Đổi tên hiển thị</label>
            <div class="flex gap-2">
              <input id="account-fullname-input" type="text" required value="${String(currentAuthUser.fullName).replace(/"/g, '&quot;')}" class="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#5648ee]">
              <button type="submit" class="px-3.5 py-2 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white text-xs font-black transition cursor-pointer">Lưu</button>
            </div>
          </div>
        </form>

        <div class="space-y-2">
          <button onclick="closeModal('account-modal'); showView('settings')" class="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs transition cursor-pointer">
            ⚙️ Cài đặt tài khoản & học tập
          </button>
          <button onclick="closeModal('account-modal'); showView('dashboard')" class="w-full py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-[#5648ee] font-black text-xs transition cursor-pointer">
            📊 Xem Dashboard Cá Nhân
          </button>
          ${currentAuthUser.admin?'<a class="pref-primary block text-center" href="/admin.html">Quản trị website</a>':''}
          <button onclick="logoutUser()" class="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-black text-xs transition cursor-pointer">
            🚪 Đăng xuất
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

async function submitUpdateProfile(e) {
  e.preventDefault();
  const fullName = document.getElementById('account-fullname-input')?.value || '';
  const token = getAuthToken();
  if (!token) return;
  try {
    const res = await fetch('/api/auth/update-profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ fullName })
    });
    const data = await res.json();
    if (res.ok && data.user) {
      setAuthSession(token, data.user);
      openAccountModal();
    }
  } catch (err) {}
}

async function syncAccountProgress(restoreToUi = false) {
  const token = getAuthToken();
  if (!token) return;

  try {
    const fcProgress = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('mihi_fc_') || k.startsWith('mihi_flashcard_'))) {
        fcProgress[k] = localStorage.getItem(k);
      }
    }

    const payload = {
      streak: getStreakData(),
      studyTime: getStudyTimeData(),
      flashcardProgress: fcProgress
    };

    const res = await fetch(restoreToUi ? '/api/auth/progress' : '/api/auth/progress?brief=1', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = await res.json();
      if (token !== getAuthToken()) return;
      const merged = data.progress;
      if (merged) {
        if (merged.streak) {
          localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(merged.streak));
        }
        if (merged.studyTime && merged.studyTime.totalSeconds >= getStudyTimeData().totalSeconds) {
          localStorage.setItem(STUDY_TIME_STORAGE_KEY, JSON.stringify(merged.studyTime));
        }
        if (Array.isArray(merged.wrongVocab)) {
          wrongVocabList = merged.wrongVocab;
          saveLocalWrongVocab(wrongVocabList);
        }
        if (merged.flashcardProgress && typeof merged.flashcardProgress === 'object') {
          Object.keys(merged.flashcardProgress).forEach(k => {
            if ((k.startsWith('mihi_fc_') || k.startsWith('mihi_flashcard_')) && merged.flashcardProgress[k] !== undefined) {
              if (localStorage.getItem(k)===fcProgress[k] || (!Object.hasOwn(fcProgress,k) && localStorage.getItem(k)===null))
                localStorage.setItem(k, merged.flashcardProgress[k]);
            }
          });
        }
        if (restoreToUi) {
          updateStreakUI();
          renderHomeWrongVocabSection();
          renderDashboardView();
        }
      }
    }
  } catch (e) {
    console.error('Account progress sync error:', e);
  }
}

async function logoutUser() {
  const token = getAuthToken();
  if (token) {
    // Save latest progress to server BEFORE logging out
    await Promise.all([syncAccountProgress(false),unlinkPush()]);
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    }).catch(() => {});
  }
  setAuthSession('', null);
  Journal.reset();
  closeModal('account-modal');

  // Clear local progress cache for guest mode (account progress stays safely on server)
  try {
    localStorage.removeItem(STREAK_STORAGE_KEY);
    localStorage.removeItem(STUDY_TIME_STORAGE_KEY);
    localStorage.removeItem(WRONG_VOCAB_STORAGE_KEY);
  } catch (e) {}

  wrongVocabList = [];
  initStreak();
  renderHomeWrongVocabSection();
  showView('home');
  window.scrollTo({ top: 0, behavior: Motion.behavior() });
}






// ================= SETTINGS PAGE (PROFILE / PASSWORD / LEARNING PREFERENCES) =================
function settingsToggleHtml(label, desc, icon, isOn, onclickFn) {
  return `
    <div role="switch" aria-checked="${isOn}" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}" onclick="${onclickFn}" class="p-3 px-4 rounded-2xl bg-slate-50 hover:bg-slate-100 flex items-center justify-between gap-4 cursor-pointer select-none transition">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-9 h-9 rounded-full bg-[#5648ee] text-white flex items-center justify-center flex-shrink-0 shadow-xs">
          <i data-lucide="${icon}" class="w-4 h-4"></i>
        </div>
        <div class="min-w-0">
          <div class="text-sm font-bold text-slate-900">${label}</div>
          <div class="text-[11px] text-slate-500 font-medium">${desc}</div>
        </div>
      </div>
      <div class="w-12 h-7 rounded-full ${isOn ? 'bg-[#5648ee]' : 'bg-slate-300'} p-1 transition-colors duration-200 flex items-center flex-shrink-0">
        <div class="w-5 h-5 rounded-full bg-white shadow-sm transform ${isOn ? 'translate-x-5' : 'translate-x-0'} transition-transform duration-200"></div>
      </div>
    </div>
  `;
}

function renderSettingsView() {
  const container = document.getElementById('view-settings');
  if (!container) return;
  if (!currentAuthUser) {
    container.innerHTML = '';
    return;
  }

  const u = currentAuthUser;
  const vs = getVocabSettings();
  const es = getExamSettings();
  const safeName = escapeAnswer(u.fullName);

  container.innerHTML = `
    ${Preferences.header()}
    <div class="pref-main">
    <div id="settings-msg" role="status" class="hidden mb-4 p-3 rounded-xl text-xs font-bold"></div>
    <div data-page="account">
    <!-- PROFILE -->
    <section class="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 mb-5">
      <h2 class="text-sm font-black uppercase tracking-wider text-slate-500 mb-4">Hồ sơ</h2>
      <div class="flex flex-col sm:flex-row sm:items-center gap-5">
        <div class="w-24 h-24 rounded-full overflow-hidden ring-4 ring-indigo-100 shadow-md flex-shrink-0">
          <img src="${escapeAnswer(u.avatar || '/avatar.jpg')}" alt="Avatar" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='/avatar.jpg';" class="w-full h-full object-cover">
        </div>
        <div class="flex-1 min-w-0">
          <div class="text-xs text-slate-500 font-semibold mb-2">@${escapeAnswer(u.username)}${u.email ? ` • ${escapeAnswer(u.email)}` : ''}</div>
          <div class="flex flex-wrap gap-2">
            <label class="px-3.5 py-2 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white text-xs font-black transition cursor-pointer">
              📷 Đổi ảnh đại diện
              <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" onchange="handleAvatarFileChosen(this)">
            </label>
            <button onclick="resetAvatarToDefault()" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black transition cursor-pointer">Dùng ảnh mặc định</button>
          </div>
        </div>
      </div>

      <form onsubmit="submitSettingsProfile(event)" class="mt-5">
        <label class="block text-xs font-extrabold text-slate-700 mb-1">Tên hiển thị</label>
        <div class="flex gap-2">
          <input id="settings-fullname" type="text" required value="${safeName}" class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          <button type="submit" class="px-4 py-2.5 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white text-xs font-black transition cursor-pointer">Lưu</button>
        </div>
      </form>
    </section>

    <section class="pref-card" id="profile-progress"></section>
    <section class="pref-card op-tools"><h2>Ứng dụng MiHi TOEIC</h2>
      <button class="pref-action" onclick="Portal.install()">Cài ứng dụng</button>
      ${u.admin?'<a class="pref-primary" href="/admin.html">Quản trị website →</a>':''}
      <p id="install-help" role="status"></p></section>
    <button onclick="logoutUser()" class="pref-signout">Đăng xuất khỏi thiết bị này</button>
    </div>
    <div data-page="security">
    <!-- PASSWORD -->
    <section class="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 mb-5">
      <h2 class="text-sm font-black uppercase tracking-wider text-slate-500 mb-4">Đổi mật khẩu</h2>
      <form onsubmit="submitChangePassword(event)" class="space-y-3">
        <div>
          <label class="block text-xs font-extrabold text-slate-700 mb-1">Mật khẩu hiện tại <span class="text-slate-400 font-semibold">(bỏ trống nếu tài khoản đăng ký bằng Google)</span></label>
          <input id="settings-pass-current" type="password" autocomplete="current-password" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Mật khẩu mới (8–128 ký tự)</label>
            <input id="settings-pass-new" type="password" minlength="8" maxlength="128" required autocomplete="new-password" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          </div>
          <div>
            <label class="block text-xs font-extrabold text-slate-700 mb-1">Nhập lại mật khẩu mới</label>
            <input id="settings-pass-confirm" type="password" minlength="8" maxlength="128" required autocomplete="new-password" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#5648ee]">
          </div>
        </div>
        <button type="submit" class="px-4 py-2.5 rounded-xl bg-[#5648ee] hover:bg-[#4335df] text-white text-xs font-black transition cursor-pointer">Cập nhật mật khẩu</button>
      </form>
    </section>

    <div id="backup-panel"></div>
    </div>
    <div data-page="study">
    <!-- VOCAB SETTINGS -->
    <section class="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 mb-5">
      <h2 class="text-sm font-black uppercase tracking-wider text-slate-500 mb-4">Học từ vựng</h2>
      <div class="space-y-3">
        ${settingsToggleHtml('Tự phát âm khi vào từ mới', 'Tự động đọc từ (giọng Anh - Mỹ) mỗi khi chuyển thẻ / câu hỏi.', 'volume-2', vs.autoPronounce, 'toggleSettingsVocabAuto()')}
        ${settingsToggleHtml('Hiển thị phím tắt', 'Hiện thanh gợi ý phím tắt trong màn hình học từ vựng.', 'keyboard', vs.showShortcuts, 'toggleSettingsVocabShortcuts()')}
      </div>
    </section>

    <!-- EXAM SETTINGS -->
    <section class="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 mb-5">
      <h2 class="text-sm font-black uppercase tracking-wider text-slate-500 mb-4">Làm bài thi & nghe audio</h2>
      <div class="space-y-3">
        ${settingsToggleHtml('Tự phát audio khi vào câu', 'Tự động phát audio của phần nghe khi chuyển sang câu mới.', 'play', es.autoAudio, 'toggleSettingsExamAuto()')}
        ${settingsToggleHtml('Hiển thị phím tắt', 'Hiện thanh gợi ý phím tắt trong phòng thi.', 'keyboard', es.showShortcuts, 'toggleSettingsExamShortcuts()')}
      </div>
    </section>

    <section class="pref-card"><h2>Giao diện và trợ giúp</h2>
      <div class="pref-row"><span>Nền tối</span><button class="pref-action" onclick="toggleDarkMode();renderSettingsView()">${document.body.classList.contains('dark-mode')?'Chuyển sang nền sáng':'Chuyển sang nền tối'}</button></div>
      <div class="pref-row"><div>Gia sư TOEIC<p id="tutor-state">Kiểm tra cấu hình…</p></div><button class="pref-action" onclick="Tutor.open()">Mở gia sư</button></div>
      <div id="tutor-probe" hidden><p>Gửi một câu mẫu đến gia sư AI để thử kết nối. Không gửi dữ liệu cá nhân. Có thể phát sinh phí API.</p>
        <button class="pref-action mt-3" type="button">Thử AI với câu mẫu</button><p role="status"></p></div>
    </section>
    </div>
    <div data-page="alerts"></div>
    </div></div>
  `;
  Preferences.mount(container,u);
  Portal.profile();
  if (window.lucide) lucide.createIcons();
}
function showSettingsMessage(msg, ok = true) {
  const el = document.getElementById('settings-msg');
  if (!el) return;
  el.textContent = msg;
  el.className = `mb-4 p-3 rounded-xl text-xs font-bold ${ok ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-rose-50 border border-rose-200 text-rose-700'}`;
  window.scrollTo({ top: 0, behavior: Motion.behavior() });
}

function toggleSettingsVocabAuto() {
  const s = getVocabSettings();
  s.autoPronounce = !s.autoPronounce;
  saveVocabSettings(s);
  renderSettingsView();
}

function toggleSettingsVocabShortcuts() {
  const s = getVocabSettings();
  s.showShortcuts = !s.showShortcuts;
  saveVocabSettings(s);
  if (typeof applyShortcutHintsVisibility === 'function') applyShortcutHintsVisibility();
  renderSettingsView();
}

function toggleSettingsExamAuto() {
  const s = getExamSettings();
  s.autoAudio = !s.autoAudio;
  saveExamSettings(s);
  renderSettingsView();
}

function toggleSettingsExamShortcuts() {
  const s = getExamSettings();
  s.showShortcuts = !s.showShortcuts;
  saveExamSettings(s);
  if (typeof applyShortcutHintsVisibility === 'function') applyShortcutHintsVisibility();
  renderSettingsView();
}

async function submitSettingsProfile(e) {
  e.preventDefault();
  const token = getAuthToken();
  if (!token) return;
  const fullName = (document.getElementById('settings-fullname')?.value || '').trim();
  if (!fullName) return;
  try {
    const res = await fetch('/api/auth/update-profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ fullName })
    });
    const data = await res.json();
    if (res.ok && data.user) {
      setAuthSession(token, data.user);
      renderSettingsView();
      showSettingsMessage('✅ Đã cập nhật tên hiển thị.');
    } else {
      showSettingsMessage(data.error || 'Không thể cập nhật tên.', false);
    }
  } catch (err) {
    showSettingsMessage('Lỗi kết nối máy chủ.', false);
  }
}

function resizeImageFileToDataUrl(file, size = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Ảnh không hợp lệ.'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function saveAvatar(avatarValue) {
  const token = getAuthToken();
  if (!token) return;
  try {
    const res = await fetch('/api/auth/update-avatar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ avatar: avatarValue })
    });
    const data = await res.json();
    if (res.ok && data.user) {
      setAuthSession(token, data.user);
      renderSettingsView();
      showSettingsMessage('✅ Đã cập nhật ảnh đại diện.');
    } else {
      showSettingsMessage(data.error || 'Không thể cập nhật ảnh.', false);
    }
  } catch (err) {
    showSettingsMessage('Lỗi kết nối máy chủ.', false);
  }
}

async function handleAvatarFileChosen(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  try {
    const dataUrl = await resizeImageFileToDataUrl(file);
    await saveAvatar(dataUrl);
  } catch (err) {
    showSettingsMessage(err.message || 'Không thể xử lý ảnh.', false);
  }
  input.value = '';
}

function resetAvatarToDefault() {
  saveAvatar('');
}

async function submitChangePassword(e) {
  e.preventDefault();
  const token = getAuthToken();
  if (!token) return;
  const currentPassword = document.getElementById('settings-pass-current')?.value || '';
  const newPassword = document.getElementById('settings-pass-new')?.value || '';
  const confirmPassword = document.getElementById('settings-pass-confirm')?.value || '';
  if (newPassword !== confirmPassword) {
    showSettingsMessage('Mật khẩu nhập lại không khớp.', false);
    return;
  }
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await res.json();
    if (res.ok) {
      ['settings-pass-current', 'settings-pass-new', 'settings-pass-confirm'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      renderSettingsView();
      showSettingsMessage('Đã đổi mật khẩu. Hãy tạo mã dự phòng mới nếu cần.');
    } else {
      showSettingsMessage(data.error || 'Không thể đổi mật khẩu.', false);
    }
  } catch (err) {
    showSettingsMessage('Lỗi kết nối máy chủ.', false);
  }
}
