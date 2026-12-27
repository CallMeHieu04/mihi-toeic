// Track wall time, including slow network requests, but exclude explicit pauses.
let attemptId;
let examStartedAt;
let elapsedBeforeStart;
let submitting = false;
let expired = false;

function beginAttempt(draft) {
  attemptId = draft?.attemptId || globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
  Drafts.start(draft);
  expired = submitting = false;
  elapsedBeforeStart = draft ? Drafts.elapsed(draft) : 0;
  timeSpentSeconds = 0;
  timeRemaining = totalDurationSeconds;
  closeModal('submit-retry');
  Pace.start(draft);
  startExamTimer();
  Drafts.save();
}

function stopExamTimer() {
  clearInterval(examTimer);
  examTimer = null;
}

function updateExamTime() {
  const elapsed = elapsedBeforeStart + Math.max(0, Date.now() - examStartedAt);
  const seconds = Math.floor(elapsed / 1000);
  if (isPracticeMode && Math.floor(seconds/15) > Math.floor(timeSpentSeconds/15)) Drafts.save();
  timeSpentSeconds = isPracticeMode ? seconds : Math.min(seconds, totalDurationSeconds);
  timeRemaining = Math.max(0, totalDurationSeconds - timeSpentSeconds);
  Pace.tick();
  const display = document.getElementById('exam-timer');
  if (display) display.textContent = formatTimerHHMMSS(isPracticeMode ? timeSpentSeconds : timeRemaining);
  if (!isPracticeMode && !timeRemaining && !expired) {
    expired = true;
    stopExamTimer();
    closeModal('simulation-submit-modal');
    document.getElementById('exam-audio-player')?.pause();
    clearTimeout(window._examAudioAutoTimer);
    if (!submitting) submitExam(true);
  }
  return elapsed;
}

function startExamTimer() {
  stopExamTimer();
  examStartedAt = Date.now();
  examTimer = setInterval(updateExamTime, 1000);
  updateExamTime();
}

function canAnswer() {
  if (isSimulationPaused || expired || submitting || !examTimer) return false;
  updateExamTime();
  return !expired;
}

function showRetry() {
  closeModal('submit-retry');
  const box = document.createElement('div');
  box.id = 'submit-retry';
  box.className = 'fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4';
  box.innerHTML = `<div role="alertdialog" class="max-w-sm bg-white rounded-3xl p-6 shadow-xl">
    <h3 class="font-bold text-slate-900">Đã hết giờ, chưa gửi được bài</h3>
    <p class="text-sm text-slate-600 my-4">Đáp án đã khóa. Kiểm tra kết nối rồi nộp lại hoặc lưu và thoát.</p>
    <button class="w-full bg-indigo-600 text-white font-bold p-3 rounded-xl" onclick="submitExam(true)">Nộp lại</button>
    <button class="w-full mt-3 text-sm text-slate-500" onclick="confirmExitExam()">Lưu và thoát</button>
  </div>`;
  document.body.appendChild(box);
}

async function submitExam(force = false) {
  if (submitting || !currentTest || !attemptId) return;
  const missing = flatQuestions.length - Object.keys(userAnswers).length;
  if (!force && missing > 0 && !confirm(`Bạn còn ${missing} câu chưa làm. Bạn có chắc muốn nộp bài?`)) return;
  submitting = true;
  Drafts.save(true);
  if (examTimer) updateExamTime();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const retryButton = document.querySelector('#submit-retry button');
  if (retryButton) retryButton.disabled = true;
  try {
    const token = getAuthToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const resp = await fetch('/api/submit', {
      method: 'POST', headers, signal: controller.signal,
      body: JSON.stringify({ testId: currentTest.topicId, testTitle: currentTest.title,
        userAnswers, timings:Pace.snapshot(), timeSpentSeconds, attemptId, practice:isPracticeMode, simulation:isSimulationMode })
    });
    if (resp.status === 401) {
      Drafts.leave();
      closeModal('submit-retry');
      setAuthSession('', null);
      showView('home');
      openAuthModal('login', 'Phiên đã hết hạn. Đăng nhập lại cùng tài khoản để tiếp tục từ bài đã lưu.');
      return;
    }
    if (!resp.ok) throw new Error('Máy chủ chưa nhận được bài.');
    lastResult = await resp.json();
  } catch (err) {
    if (examTimer) updateExamTime();
    submitting = false;
    if (expired) showRetry();
    else {
      if (isSimulationPaused) resumeSimulationExam();
      alert('Chưa gửi được bài. Đáp án vẫn được giữ trên trang này. Hãy kiểm tra mạng và nộp lại.');
    }
    return;
  } finally {
    clearTimeout(timeout);
    submitting = false;
  }
  stopExamTimer();
  Drafts.finish();
  closeModal('submit-retry');
  isSimulationPaused = false;
  displayResultView(lastResult);
}
