const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Reminder names, schedules and daily flags follow the signed-in learner',async()=>{
  const {context,run}=browser();
  const store=new Map([['mihi_auth_token_v1','session'],['mihi_progress_owner_v1','a'],
    ['mihi_reminder_settings_v2',JSON.stringify({enabled:true,morningTime:'07:00'})]]);
  context.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  context.Notification=context.window.Notification={permission:'granted'};
  const titles=[];
  context.recordTitle=title=>titles.push(title);
  run("sendBrowserNotification=recordTitle;currentAuthUser={id:'a',fullName:'  An   Nhiên  '}");
  await run('checkDailyReminderScheduler()');
  await run('checkDailyReminderScheduler()');
  assert.deepEqual(titles,['🌅 Chào buổi sáng, An Nhiên!']);
  store.set('mihi_progress_owner_v1','b');
  run("currentAuthUser={id:'b',username:'linh',fullName:' '}");
  assert.equal(run('getReminderSettings().morningTime'),'08:00');
  run("saveReminderSettings({...getReminderSettings(),morningTime:'07:00'})");
  await run('checkDailyReminderScheduler()');
  assert.equal(titles[1],'🌅 Chào buổi sáng, linh!');
  assert.equal(run('Study.learnerName(null)'),'bạn');
});

test('History groups by Vietnam date, filters without accents, paginates and clears on logout', async () => {
  const {context,run,elements,advance} = browser();
  advance(Date.UTC(2026,3,10,17,10));
  for (const id of ['history-container','journal-query','journal-days','journal-order','journal-count',
    'journal-types','journal-pages','journal-clear','journal-review','journal-main',
    'journal-question','journal-steps','journal-title']) {
    elements.set(id,{value:'',children:[],replaceChildren(){this.innerHTML='';},scrollIntoView(){}});
  }
  const entries = Array.from({length:11},(_,i) => ({
    title:'Đề số ' + i, date:new Date(Date.UTC(2026,3,10,17,i)).toISOString(),
    type:'test',correct:2,answered:3,totalQuestions:10,kind:'mini',score:230
  }));
  entries.unshift({title:'<Lesson>',type:'grammar',date:'2026-03-01T00:00:00Z'});
  context.fetch = async () => ({ok:true,json:async()=>entries});
  run("getAuthToken=()=> 'test'");
  await run('Journal.load()');
  const html = () => elements.get('history-container').innerHTML;
  assert.match(html(),/Hôm nay/);
  assert.match(html(),/2 đúng · 1 sai · 7 bỏ trống/);
  assert.match(html(),/230\/990/);
  assert.equal(html().match(/<article/g).length,10);
  run('Journal.turn(1)');
  assert.match(html(),/&lt;Lesson&gt;/);
  elements.get('journal-query').value = 'DE so 10';
  run('Journal.filter()');
  assert.equal(html().match(/<article/g).length,1);
  run('Journal.clear();Journal.choose(3)');
  assert.match(html(),/&lt;Lesson&gt;/);
  elements.get('journal-days').value = '7';
  run('Journal.filter()');
  assert.match(html(),/Không tìm thấy/);
  run('Journal.reset()');
  assert.equal(html(),'');
});

test('Question pace follows focus, excludes pauses, restores drafts and caps at expiry',()=>{
  const {run,advance,elements}=browser();
  elements.set('st-pace',{textContent:''});
  run('flatQuestions=[{question:{part:5}},{question:{part:7}}];Pace.start()');
  advance(41000);
  run('updateExamTime()');
  assert.match(elements.get('st-pace').textContent,/Câu 1/);
  run('Pace.focus(1);elapsedBeforeStart=updateExamTime();isSimulationPaused=true;stopExamTimer()');
  advance(50000);
  assert.deepEqual(Array.from(run('Pace.snapshot()')),[41000,0]);
  run('isSimulationPaused=false;startExamTimer()');
  advance(3000);
  assert.deepEqual(Array.from(run('Pace.snapshot()')),[41000,3000]);
  run('elapsedBeforeStart=updateExamTime();activeQuestionIndex=1;Pace.start({timings:[41000,3000]});startExamTimer()');
  advance(40000);
  assert.deepEqual(Array.from(run('Pace.snapshot()')),[41000,19000]);
});

function browser() {
  const elements = new Map();
  const timers = new Set();
  let now = 10000;
  const handlers = {};
  const visible = { classList: { contains: () => false } };
  const document = {
    addEventListener: (name, fn) => { handlers[name] = fn; },
    getElementById: id => elements.get(id) || null,
    querySelector: () => null,
    createElement: () => ({}),
    body: { appendChild(el) { elements.set(el.id, el); el.remove = () => elements.delete(el.id); } }
  };
  const context = vm.createContext({
    document, window: {}, AbortController, console, alert() {},
    localStorage: { getItem: () => null, setItem() {} },
    Date: class extends Date { static now() { return now; } },
    setInterval: fn => fn, clearInterval() {},
    setTimeout: fn => { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
    fetch: async () => { throw Error('offline'); }
  });
  const run = s => vm.runInContext(s, context);
  const source = file => fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
  for (const [, file] of source('index.html').matchAll(/<script src="([\w-]+\.js)"/g)) run(source(file));
  run("currentTest={topicId:'mock',title:'mock'};totalDurationSeconds=60;beginAttempt()");
  return { context, run, elements, handlers, visible, timers, advance: ms => { now += ms; } };
}

test('Reopening a flashcard deck restores flags and status without changing decks',async()=>{
  const {run,context,elements}=browser();
  const store=new Map([['mihi_auth_token_v1','session']]);
  context.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  elements.set('fc-topic-title',{});
  run(`currentAuthUser={id:'demo'};
    requireAuth=()=>true;showView=switchFlashcardMode=recordStudyHistoryActivity=syncStudyTimeToBackend=()=>{};
    practiceSummary=[{slug:'vocabulary',byTopic:[{id:'other',name:'Business'},{id:'right',name:'Business English'}]}];
    currentFlashcardTopicId='right';flashcardStatus={a:false,b:true};flashcardFlags=new Set(['b']);persistFlashcards();
    restoreFlashcards('other');`);
  assert.equal(run('flashcardFlags.size'),0);
  let url;
  context.fetch=async path=>{url=path;return {ok:true,json:async()=>({flashcards:[{id:'a'},{id:'b'}]})}};
  run('cleanHtmlText=s=>s');
  await run("startFlashcardSession('right','Business English',true)");
  assert.equal(url,'/api/test/right');
  assert.equal(run('currentFlashcards.length'),1);
  assert.equal(run('flashcardFlags.has("b")'),true);
  run("wrongVocabList=[{id:'c',word:'hello'}]");
  await run("startFlashcardSession('wrong_vocab_review','Review')");
  assert.equal(run('currentFlashcards[0].id'),'c');
  assert.equal(url,'/api/test/right');
});

test('XP starts at zero and bonuses follow milestones',()=>{
  const {run}=browser();
  assert.equal(run('Dashboard.rewards({totals:{answered:0,correct:0,exams:0},parts:0},0,0).xp'),0);
  assert.equal(run('Dashboard.rewards({totals:{answered:100,correct:100,exams:1},parts:7},60,7).xp'),420);
});

test('Draft time includes time away only in active timed exams and offline changes stay local', async () => {
  const {context,run,advance} = browser();
  const store = new Map();
  context.localStorage = {getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  run("currentAuthUser={id:'learner'};beginAttempt();userAnswers={1:'B'};flaggedQuestions=new Set([3]);activeQuestionIndex=4");
  advance(17500);
  await run('Drafts.save(true)');
  const d = JSON.parse([...store.values()][0]);
  assert.deepEqual(d.answers,{1:'B'});
  assert.deepEqual(d.flags,[3]);
  assert.equal(d.index,4);
  context.saved = d;
  advance(5000);
  assert.equal(run('Drafts.elapsed(saved)'),22500);
  assert.equal(run('Drafts.elapsed({...saved,paused:true})'),17500);
  assert.equal(run('Drafts.elapsed({...saved,practice:true})'),17500);
  run('beginAttempt(saved)');
  assert.equal(run('timeRemaining'),38);
  run('Drafts.finish()');
  assert.equal(store.size,0);
});

test('Switching accounts in another tab cannot post the previous learner’s draft', async () => {
  const {context,run} = browser();
  const store = new Map([['mihi_auth_token_v1','other-session'],['mihi_progress_owner_v1','second']]);
  context.localStorage = {getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  let sent = false;
  context.fetch = async () => {sent = true;};
  run("currentAuthUser={id:'first'};beginAttempt();userAnswers={1:'D'}");
  await run('Drafts.save(true)');
  assert.equal(sent,false);
  assert.ok([...store.keys()].some(k=>k.startsWith('mihi_draft_v1_first_')));
});

test('Failed submit keeps running, locks answers on expiry and retries once', async () => {
  const { run, advance, context, elements } = browser();
  run("userAnswers={1:'C'}");
  advance(10000);
  await run('submitExam(true)');
  assert.equal(run('timeRemaining'), 50);
  assert.equal(run('canAnswer()'), true);
  advance(55000);
  run('updateExamTime()');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run('canAnswer()'), false);
  assert.equal(run('timeSpentSeconds'), 60);
  assert.ok(elements.has('submit-retry'));
  const requests = [];
  context.fetch = async (_, opts) => {
    requests.push(JSON.parse(opts.body));
    return { ok: true, json: async () => ({}) };
  };
  run('displayResultView = () => {}');
  await Promise.all([run('submitExam(true)'), run('submitExam(true)')]);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].userAnswers, { 1: 'C' });
  assert.equal(elements.has('submit-retry'), false);
});

test('Pausing excludes paused time, even after a failed submit', async () => {
  const { run, advance } = browser();
  advance(6500);
  run('elapsedBeforeStart = updateExamTime(); isSimulationPaused = true; stopExamTimer()');
  advance(100000);
  await run('submitExam(true)');
  advance(1500);
  assert.equal(run('canAnswer()'), true);
  assert.equal(run('timeRemaining'), 52);
});

test('Choosing or flagging a question does not replay audio', () => {
  const { run, elements, visible, timers } = browser();
  const audio = { play: async () => {}, pause() {}, addEventListener() {} };
  elements.set('exam-audio-player', audio);
  elements.set('view-exam', visible);
  run(`recordStreakActivity = () => {};
    testClusters = [{ audioUrl:'https://example.invalid/first', questions: [
      {questionNumber:1, choices:[{letter:'A'}, {letter:'B'}]}, {questionNumber:2, choices:[{letter:'A'}, {letter:'B'}]} ] }];
    flatQuestions = testClusters[0].questions.map(question=>({ question, clusterIndex:0 }));
    renderActiveCluster()`);
  assert.equal(timers.size, 1);
  for (const fn of timers) fn();
  timers.clear();
  audio.currentTime = 12;
  run("selectExamChoice(1, 'A'); toggleFlagQuestion(2)");
  assert.equal(timers.size, 0);
  assert.equal(audio.currentTime, 12);
  assert.equal(run('userAnswers[1]'), 'A');
});

test('Results switch from real Mini section counts to one Part with percentage only', () => {
  const { run, elements, context } = browser();
  const { prepareExam, gradeExam } = require('../lib/exams');
  const catalog = require('../lib/catalog');
  const template = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  for (const [, id] of template.matchAll(/id="((?:result-|pro-|skill-summary)[\w-]*)"/g)) {
    const el = {};
    el.classList = { toggle: (key, active) => { el[key] = active; } };
    elements.set(id, el);
  }
  function show(metaMatch, take) {
    const [id, meta] = [...catalog.exams].find(([, m]) => metaMatch(m));
    const exam = prepareExam(JSON.parse(fs.readFileSync(path.join(catalog.contentDir, id + '.json'), 'utf8')), meta);
    const qs = exam.data.flatMap(c => c.questions || [c.question]);
    const answers = Object.fromEntries(qs.filter(take).map(q => [q.questionNumber, q.correctAnswer]));
    context.result = { ...gradeExam(exam, answers), testTitle: meta.name,
      totalQuestions: qs.length, timeSpentSeconds: 60, date: '2026-12-01' };
    run('showView = () => {}; displayResultView(result)');
  }
  show(m => m.kind === 'mini', q => q.questionNumber <= 24 || q.questionNumber > 74);
  assert.equal(elements.get('result-l-correct').textContent, '24/49 câu');
  assert.equal(elements.get('result-r-correct').textContent, '26/51 câu');
  // 24/49 and 26/51 round to 49 and 51 correct out of 100 in the two lookup tables.
  assert.equal(elements.get('result-l-score').textContent, '245 pts');
  assert.equal(elements.get('result-r-score').textContent, '235 pts');
  assert.equal(elements.get('result-total-score').textContent, 480);
  assert.equal(elements.get('result-sections').hidden, false);
  context.result.timeSpentSeconds=14;
  run('displayResultView(result)');
  assert.match(elements.get('result-date').textContent,/14 giây$/);
  assert.equal(elements.get('result-skips').textContent,'Xem 50 câu bỏ trống');
  assert.equal(elements.get('result-revisit').hidden,true);
  const breakdown = elements.get('pro-parts-breakdown-grid');
  assert.match(breakdown.innerHTML, /Part 7/);
  show(m => m.part === 5, () => true);
  assert.equal(elements.get('result-total-score').textContent, '100%');
  assert.equal(elements.get('result-sections').hidden, true);
  assert.equal(elements.get('skill-summary').hidden, true);
  assert.match(breakdown.innerHTML, /Part 5/);
  assert.doesNotMatch(breakdown.innerHTML, /Part [123467]/);
});

test('Timed written answers are saved as typed, can be cleared and lock at expiry', () => {
  const { run, advance } = browser();
  run("updateWrittenAnswer(1, ' Hello '); updateWrittenAnswer(2, 'draft'); updateWrittenAnswer(2, ' ')");
  assert.equal(run("userAnswers[1]"), 'Hello');
  assert.equal(run("Object.hasOwn(userAnswers, 2)"), false);
  advance(60000);
  run("updateWrittenAnswer(1, 'late change')");
  assert.equal(run("userAnswers[1]"), 'Hello');
});

test('Quiz arrow navigation cancels pending auto-advance and respects bounds', () => {
  const { run, elements, visible, handlers, timers } = browser();
  elements.set('view-flashcard', visible);
  run(`flashcardActiveMode='quiz'; quizQuestions=[{},{}];
    renderCurrentQuizQuestion=updateQuizDock=toggleQuizDrawer=()=>{};
    setupKeyboardShortcuts(); quizAdvanceTimer=setTimeout(()=>{},1200);`);
  const key = key => handlers.keydown({ key, preventDefault() {} });
  key('ArrowRight');
  key('ArrowRight');
  assert.equal(run('quizCurrentIndex'), 1);
  assert.equal(timers.size, 0);
  key('ArrowLeft');
  key('ArrowLeft');
  assert.equal(run('quizCurrentIndex'), 0);
});

test('Slides follow navigation direction, interrupt old motion, and respect reduced motion',()=>{
  const {run,context}=browser();
  const effects=[];
  context.panel={animate(frames){
    const effect={frames,cancel(){this.cancelled=true;this.oncancel?.()}};
    effects.push(effect);
    return effect;
  }};
  run('Motion.step(panel,0);Motion.step(panel,1);Motion.step(panel,1);Motion.step(panel,0)');
  assert.equal(effects.length,2);
  assert.equal(effects[0].cancelled,true);
  assert.match(effects[0].frames[0].transform,/\(18px/);
  assert.match(effects[1].frames[0].transform,/\(-18px/);
  const reduced=vm.createContext({window:{matchMedia:()=>({matches:true})},panel:context.panel});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','public','motion.js'),'utf8'),reduced);
  assert.equal(vm.runInContext('Motion.slide(panel);Motion.behavior()',reduced),'instant');
  assert.equal(effects.length,2);
});

test('Flashcard swipes ignore taps, vertical scrolling, controls and multitouch',()=>{
  const {run,context}=browser();
  const events={},moves=[];
  context.scene={addEventListener:(type,fn)=>events[type]=fn};
  context.moves=moves;
  run("prevFlashcard=()=>moves.push(-1);nextFlashcard=()=>moves.push(1);Motion.bindSwipe(scene)");
  function swipe(x,y,button=false,count=1){
    events.touchstart({target:{closest:()=>button},touches:Array(count).fill({clientX:100,clientY:100})});
    let prevented=false;
    events.touchend({changedTouches:[{clientX:x,clientY:y}],cancelable:true,preventDefault(){prevented=true}});
    return prevented;
  }
  assert.equal(swipe(20,110),true);
  assert.equal(swipe(160,90),true);
  assert.equal(swipe(97,103),false);
  assert.equal(swipe(28,210),false);
  assert.equal(swipe(27,110,true),false);
  assert.equal(swipe(27,110,false,2),false);
  assert.deepEqual(moves,[1,-1]);
});

test('Focus sessions pause, restore per account and stop for a five minute break',()=>{
  const {context,elements,run,advance}=browser();
  const store=new Map();
  context.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  elements.set('focus-dialog',{open:false});
  const pill={};
  elements.set('focus-pill',pill);
  run("currentAuthUser={id:'first'};FocusTimer.restore();FocusTimer.toggle()");
  assert.match(pill.textContent,/25:00/);
  advance(60000);
  run('FocusTimer.toggle()');
  advance(60000);
  run('FocusTimer.restore()');
  assert.match(pill.textContent,/24:00/);
  run("currentAuthUser={id:'other'};FocusTimer.restore()");
  assert.equal(pill.hidden,true);
  run("currentAuthUser={id:'first'};FocusTimer.restore();FocusTimer.toggle()");
  advance(1440000);
  run('FocusTimer.paint()');
  assert.match(pill.textContent,/nghỉ/);
  run('FocusTimer.toggle()');
  assert.equal(run('FocusTimer.resting()'),true);
  advance(300000);
  run('FocusTimer.paint()');
  assert.equal(run('FocusTimer.resting()'),false);
  assert.match(pill.textContent,/phiên mới/);
  run('FocusTimer.reset()');
  assert.equal(pill.hidden,true);
});
