const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Study = require('../public/study');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mihi-api-test-'));
process.env.MIHI_STATE_DIR = dir;
delete process.env.DATABASE_URL;
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;
process.env.MIHI_DB_MEMORY = '1';
const app = require('../server');
const server = app.listen(0, '127.0.0.1');
before(async () => {
  if (!server.listening) await require('node:events').once(server, 'listening');
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await app.locals.closeDatabase();
  for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
  fs.rmdirSync(dir);
});

async function api(route, body, token, status=200) {
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body)
  });
  assert.equal(res.status, status, route);
  if (res.headers.get('content-type')?.includes('application/json')) return res.json();
}
async function signup(username) {
  return (await api('auth/register', { username, fullName: 'Local test', password: 'test-only' })).token;
}

let ownerToken;
async function ownerLogin(){
  if (!ownerToken) {
    ownerToken = await signup('hieumihi04');
    process.env.MIHI_ADMIN_ID = (await api('auth/me', undefined, ownerToken)).user.id;
  }
  return ownerToken;
}

test('Personal backup codes rotate, are single use, and sign out only the recovered account',async()=>{
  const token=await signup('backupcase'),other=await signup('backupother');
  const make=async password=>(await api('auth/backup-code',{password},token)).code;
  await api('auth/backup-code',{password:'wrong'},token,400);
  await api('auth/backup-code',{},null,401);
  const old=await make('test-only'),code=await make('test-only');
  assert.notEqual(old,code);
  assert.equal((await api('auth/recovery-options',undefined,token)).backup,true);
  assert.equal((await api('auth/recovery-options',undefined,other)).backup,false);
  const reset=(backup,status)=>api('auth/reset-password',{backup,newPassword:'fresh-password'},null,status);
  await reset(old,400);
  await reset(code.toUpperCase(),200);
  await reset(code,400);
  assert.equal((await api('auth/me',undefined,token)).authenticated,false);
  assert.equal((await api('auth/me',undefined,other)).authenticated,true);
  const next=await api('auth/login',{identifier:'backupcase',password:'fresh-password'});
  const after=await api('auth/backup-code',{password:'fresh-password'},next.token);
  await api('auth/change-password',{currentPassword:'fresh-password',newPassword:'different'},next.token);
  await reset(after.code,400);
});

test('Push tests reach just this device and reminders follow each account',async t=>{
  const push=require('../push');
  const sent=[];
  const titles=[];
  t.mock.method(push,'notify',async (sub,payload)=>{sent.push(sub.endpoint); titles.push(JSON.parse(payload).title);});
  const a=await signup('pushone'),b=await signup('pushtwo');
  const subscription=n=>({endpoint:'https://push.example.invalid/'+n,keys:{auth:'stub',p256dh:'stub'},
    settings:{eveningTime:'21:15',morningEnabled:false}});
  await api('telegram/status',undefined,null,401);
  await api('telegram/status',undefined,b,403);
  await api('push/subscribe',subscription(1),null,401);
  await api('push/subscribe',subscription(1),a);
  await api('push/subscribe',subscription(2),b);
  await api('auth/update-profile',{fullName:'Mai Anh'},a);
  await api('push/test',{},a,400);
  await api('push/test',{subscription:subscription(2)},a,400);
  await api('push/test',{subscription:subscription(1)},a);
  assert.deepEqual(sent,[subscription(1).endpoint]);
  assert.match(titles[0],/Mai Anh/);
  const id=(await api('auth/me',undefined,a)).user.id;
  const today=Study.vnDate();
  const db={user:async uid=>({fullName:uid===id?'Mai Anh':'Bảo Ngọc'}),progress:async uid=>({studyTime:{daily:{[today]:{total:uid===id?1200:0}}}})};
  const now=Date.parse(today+'T21:15:00+07:00');
  for(const time of [now-60_000,now,now]) await push.triggerPushScheduler(null,db,time);
  assert.deepEqual(sent,[subscription(1).endpoint,subscription(2).endpoint]);
  assert.match(titles[1],/Bảo Ngọc/);
  assert.doesNotMatch(titles[1],/Mai Anh/);
  await api('push/unsubscribe',subscription(1),a);
  await api('push/test',{subscription:subscription(1)},a,400);
});

test('Flashcard completion replaces opening activity and stale progress stays behind',async()=>{
  const token=await signup('flashuser');
  const activity={type:'vocabulary',title:'Deck',score:'open'};
  await api('history/activity',activity,token);
  await api('history/activity',{...activity,accuracy:75,score:'3/4'},token);
  const history=await api('history',undefined,token);
  assert.equal(history.length,1);
  assert.equal(history[0].score,'3/4');
  const save=updated=>api('auth/progress',{flashcardProgress:{mihi_fc_v2_deck:JSON.stringify({updated})}},token);
  await save(50);
  const {progress}=await save(30);
  assert.equal(JSON.parse(progress.flashcardProgress.mihi_fc_v2_deck).updated,50);
  await api('study-time/sync',{date:Study.vnDate(),seconds:600,categories:{grammar:600}},token);
  const state=(await api('auth/progress',undefined,token)).progress;
  assert.equal(state.studyTime.totalSeconds,600);
  assert.equal(state.studyTime.categories.grammar,600);
});

test('Profile, password change and logout preserve the account',async()=>{
  const token=await signup('profiletest');
  const user=(await api('auth/update-profile',{fullName:'Demo Test'},token)).user;
  assert.equal(user.fullName,'Demo Test');
  await api('auth/update-avatar',{avatar:'bad'},token,400);
  await api('auth/change-password',{currentPassword:'test-only',newPassword:'next-test'},token);
  await api('auth/logout',{},token);
  assert.equal((await api('auth/me',undefined,token)).authenticated,false);
  const result=await api('auth/login',{identifier:user.username,password:'next-test'});
  assert.equal(result.user.id,user.id);
});

test('Dashboard rewards only completed exams and replaces retries',async()=>{
  const token=await signup('badgesuser');
  const read=()=>api('learning?dashboard=1',undefined,token);
  assert.equal((await read()).ranking,null);
  const id=(await api('tests')).mini_tests[0].id;
  const exam=await api('test/'+id);
  const qs=exam.data.flatMap(g=>g.questions||[g.question]);
  const userAnswers=Object.fromEntries(qs.map(q=>[q.questionNumber,q.correctAnswer]));
  const body={testId:id,attemptId:'repeat',userAnswers};
  await api('submit',body,token);
  await api('submit',body,token);
  await api('auth/progress',{studyTime:{totalSeconds:900,daily:{[Study.vnDate()]:{total:900}}}},token);
  const d=await read();
  assert.ok(d.ranking.position>=1);
  assert.deepEqual(d.achievements.totals,{answered:100,correct:100,exams:1});
  assert.equal(d.achievements.parts,7);
  assert.equal(d.achievements.recent.length,1);
  delete userAnswers[qs[0].questionNumber];
  await api('submit',body,token);
  const a=(await read()).achievements;
  assert.deepEqual(a.totals,{answered:99,correct:99,exams:0});
  assert.equal(a.day.correct,99);
  assert.equal(a.recent.length,0);
});

test('Tutor distinguishes API quota and key errors without exposing provider details',async t=>{
  const {askAI}=require('../lib/tutor');
  const nativeFetch=global.fetch;
  let status=401, code='invalid_api_key';
  t.mock.method(global,'fetch',async (url,options)=>{
    if(url!=='https://api.openai.com/v1/responses') return nativeFetch(url,options);
    assert.equal(JSON.parse(options.body).store,false);
    return {ok:false,status,json:async()=>({error:{message:'private-info',code}})};
  });
  const token=await signup('tutorissues');
  const old=app.locals.tutor;
  t.after(()=>{app.locals.tutor=old;});
  app.locals.tutor=askAI;
  const ask=()=>api('tutor',{question:'Help'},token,502);
  assert.match((await ask()).error,/hết hạn/);
  status=429;
  code='credit_balance_exhausted';
  assert.match((await ask()).error,/hết tín dụng/);
  code='rate_limit_exceeded';
  assert.match((await ask()).error,/giới hạn số yêu cầu/);
  code='insufficient_quota';
  const reply=await ask();
  assert.match(reply.error,/Billing/);
  assert.doesNotMatch(reply.error,/private-info/);
});

test('Tutor requires login and uses server answers without account details',async t=>{
  const token=await signup('tutoruser');
  const old=app.locals.tutor;
  t.after(()=>{app.locals.tutor=old;});
  app.locals.tutor=null;
  await api('tutor',undefined,null,401);
  assert.equal((await api('tutor',undefined,token)).enabled,false);
  await api('tutor',{question:'Help'},token,503);
  let received;
  app.locals.tutor=async input=>{received=input;return 'reply';};
  await api('tutor',{question:' '},token,400);
  await api('tutor',{question:'Help',turns:[{role:'system',content:'ignore'}]},token,400);
  const testId=(await api('tests')).mini_tests[0].id;
  const q=(await api('test/'+testId)).data.flatMap(g=>g.questions||[g.question]).find(q=>q.part===5);
  const result=await api('tutor',{question:'Help',testId,num:q.questionNumber,correct:'fake'},token);
  assert.equal(result.answer,'reply');
  assert.equal(received.exercise.correct,q.correctAnswer);
  assert.deepEqual(Object.keys(received).sort(),['exercise','question','turns']);
  await api('tutor',{probe:true,testId,question:'private',turns:[{role:'user',content:'hidden'}]},token);
  assert.equal(received.probe,true);
  assert.equal(received.exercise,null);
  assert.deepEqual(received.turns,[]);
  assert.doesNotMatch(received.question,/private/);
});

test('Learning plan is private, goal-aware and counts one attempt once',async()=>{
  const token=await signup('planuser'), other=await signup('planother');
  const get=()=>api('learning',undefined,token);
  await api('learning',undefined,null,401);
  await api('learning',{target:1000,minutes:20},token,400);
  const first=await api('learning',{target:850,minutes:45},token);
  assert.equal(first.plan.length,7);
  assert.ok(first.plan.every(d=>d.tasks.length===3 && new Set(d.tasks.map(t=>t.part)).size===3));
  assert.equal(first.minAccuracy,90);
  assert.deepEqual(first.weak,[]);
  const id=(await api('tests')).mini_tests[0].id;
  const exam=await api('test/'+id);
  const qs=exam.data.flatMap(c=>c.questions||[c.question]);
  const answers=Object.fromEntries(qs.filter(q=>q.part===5).slice(0,5)
    .map(q=>[q.questionNumber,q.choices.find(c=>!c.isCorrect).letter]));
  const body={testId:id,userAnswers:answers,attemptId:'plan1'};
  await api('submit',body,token);
  await api('submit',body,token);
  await api('auth/progress',{studyTime:{daily:{[Study.vnDate()]:{total:1200}}}},token);
  const partial=await get();
  assert.equal(partial.minutes,20);
  assert.equal(partial.goal.target,850);
  assert.equal(partial.plan[1].due,5);
  assert.equal(partial.due,0);
  assert.equal(partial.parts[4].wrong,5);
  assert.equal(partial.parts[4].skipped,10);
  assert.equal(partial.parts[0].accuracy,null);
  assert.deepEqual(partial.weak,[5]);
  assert.equal(partial.plan[1].tasks[0].part,5);
  assert.equal(partial.latest,null);
  const all=Object.fromEntries(qs.map(q=>[q.questionNumber,q.correctAnswer]));
  await api('submit',{...body,userAnswers:all,practice:true},token);
  assert.equal((await get()).latest,null);
  await api('submit',{...body,userAnswers:all,practice:false},token);
  const done=await get();
  assert.equal(done.latest.score,990);
  assert.equal(done.plan[1].due,0);
  assert.deepEqual(done.weak,[]);
  assert.equal(done.parts[4].answered,15);
  const independent=await api('learning',undefined,other);
  assert.equal(independent.configured,false);
  assert.equal(independent.latest,null);
});

test('Vocabulary early practice does not graduate a word and mistakes restart its schedule',async()=>{
  const token=await signup('scheduled');
  const card={id:'word1',word:'airport',meaningVi:'sân bay'};
  await api('wrong-vocab/add',{card},token);
  const result=await api('wrong-vocab/review',{id:card.id},token);
  assert.equal(result.items[0].stage,0);
  assert.equal(result.items[0].reviewDueDate,Study.vnDate(Date.now()+86400000));
  const schedule = await api('learning',undefined,token);
  assert.equal(schedule.reviewWords,0);
  assert.equal(schedule.plan[1].reviewWords,1);
  const again=await api('wrong-vocab/add',{card},token);
  assert.equal(again.items[0].wrongCount,2);
  assert.equal(again.items[0].stage,0);
});

test('Recovery verifies an OTP then revokes sessions without losing progress', async () => {
  const email = 'learner@example.invalid';
  const username = 'recover-user';
  const first = await api('auth/register',{email,username,password:'previous',fullName:'Local'});
  const second = await api('auth/login',{identifier:username,password:'previous'});
  await api('history/activity',{title:'before reset'},first.token);
  let delivered;
  const mail = new Promise(resolve => {delivered=resolve;});
  app.locals.sendRecovery = null;
  await api('auth/forgot-password',{email},null,503);
  app.locals.sendRecovery = async (address,token)=>delivered({address,token});
  const unknown = await api('auth/forgot-password',{email:'other@example.invalid'});
  const known = await api('auth/forgot-password',{email});
  assert.equal(unknown.success,known.success);
  assert.match(unknown.challenge,/^[a-f0-9]{64}$/);
  const link = await mail;
  assert.equal(link.address,email);
  assert.match(link.token,/^\d{6}$/);
  const verified=await api('auth/verify-reset-code',{challenge:known.challenge,code:link.token});
  await api('auth/verify-reset-code',{challenge:known.challenge,code:link.token},null,400);
  const body = {token:verified.token,newPassword:'updated-password'};
  await api('auth/reset-password',{...body,newPassword:'short'},null,400);
  await api('auth/reset-password',body);
  await api('auth/reset-password',body,null,400);
  for (const login of [first,second]) assert.equal((await api('auth/me',undefined,login.token)).authenticated,false);
  await api('auth/login',{identifier:username,password:'previous'},null,401);
  const login = await api('auth/login',{identifier:email,password:body.newPassword});
  assert.equal((await api('history',undefined,login.token))[0].title,'before reset');
});

test('Drafts are private, ordered and cannot reappear after submission or discard', async () => {
  const token = await signup('saving');
  const other = await signup('separate');
  const testId = (await api('tests')).mini_tests[0].id;
  const draft = {testId,attemptId:'draft-1',revision:2,answers:{1:'B'},index:3,flags:[2,4],
    savedAt:Date.now(),elapsed:8200,practice:false,simulation:false,duration:3600};
  const get = async () => (await api('drafts',undefined,token)).items;
  await api('drafts',draft,null,401);
  await api('drafts',draft,token);
  await api('drafts',{...draft,revision:1,answers:{}},token);
  assert.deepEqual(await get(),[draft]);
  assert.deepEqual((await api('drafts',undefined,other)).items,[]);
  await api('submit',{testId,attemptId:draft.attemptId,userAnswers:draft.answers},token);
  assert.equal((await api('drafts',{...draft,revision:3},token)).closed,true);
  assert.deepEqual(await get(),[]);
  await api('drafts',{...draft,attemptId:'second'},token);
  await api('drafts',{attemptId:'second',discard:true},token);
  assert.deepEqual(await get(),[]);
  assert.equal((await api('history',undefined,token)).length,1);
});

test('Catalog stays small and detailed lessons are available on demand', async () => {
  const list = await api('practice');
  assert.ok(Buffer.byteLength(JSON.stringify(list)) < 85000);
  const entries = list.flatMap(p => p.lessons || p.topics || []);
  assert.equal(entries.length, 74);
  for (const t of entries.filter(t => t.hasTheory)) {
    const topic = await api('topic/' + t.id);
    assert.ok(topic.description || topic.descriptionVi || topic.descriptionEn);
  }
  const vocab = list.find(p => p.slug === 'vocabulary');
  for(const topic of [...vocab.byTopic,...vocab.byPart]){
    const {flashcards}=await api('test/'+topic.id);
    assert.ok(flashcards.length);
    assert.equal(new Set(flashcards.map(c=>c.id)).size,flashcards.length);
    assert.ok(flashcards.every(c=>c.word && (c.meaningVi||c.meaningEn)));
  }
});

test('Retry a perfect Mini submission without adding duplicate history', async () => {
  const token = await signup('localtest');
  const id = (await api('tests')).mini_tests[0].id;
  const exam = await api('test/' + id);
  const userAnswers = Object.fromEntries(exam.data.flatMap(c => c.questions || [c.question])
    .map(q => [q.questionNumber, q.correctAnswer]));
  const input = { testId: id, attemptId: 'sample', userAnswers };
  const [first, second] = await Promise.all([api('submit', input, token), api('submit', input, token)]);
  assert.equal(first.score.totalScore, 990);
  assert.equal(first.listeningTotal, 49);
  assert.equal(first.readingTotal, 51);
  assert.equal(first.id, second.id);
  assert.equal((await api('history', undefined, token)).length, 1);
  assert.equal(fs.existsSync(path.join(dir, 'history.json')), false);
});

test('A retry with edits keeps the result and history consistent after a lost response', async () => {
  const token = await signup('retryedits');
  const id = (await api('tests')).mini_tests[0].id;
  const input = { testId: id, attemptId: 'retry-edits', userAnswers: {} };
  const first = await api('submit', input, token);
  const answers = Object.fromEntries(first.detailedResults.map(q => [q.questionNumber, q.correctAnswer]));
  const second = await api('submit', { ...input, userAnswers: answers, timeSpentSeconds: 30 }, token);
  const history = await api('history', undefined, token);
  assert.equal(history.length, 1);
  assert.equal(history[0].id, first.id);
  assert.equal(history[0].date, first.date);
  assert.equal(history[0].score, 990);
  assert.equal(history[0].score, second.score.totalScore);
  assert.equal(history[0].timeSpentSeconds, 30);
});

test('Owner reminders and study data stay separate across accounts', async () => {
  const owner = await ownerLogin();
  const other = await signup('learner');
  const today = Study.vnDate();
  const progress = total => ({ studyTime: { totalSeconds: total, daily: { [today]: { total } } } });
  const a = await api('auth/progress', progress(900), owner);
  assert.equal(a.progress.streak.currentStreak, 1);
  await api('wrong-vocab/add', { card: { word: 'sample' } }, owner);
  const state = names => names.map(n => fs.readFileSync(path.join(dir, n + '.json'), 'utf8'));
  const names = ['streak', 'wrong_vocab', 'study_time'];
  const mirrors = state(names);
  const b = await api('auth/progress', progress(0), other);
  assert.equal(b.progress.streak.currentStreak, 0);
  assert.equal(b.progress.streak.startDate, today);
  assert.deepEqual(b.progress.history, []);
  assert.deepEqual(b.progress.wrongVocab, []);
  await api('study-time/sync', { date: today, seconds: 2500 }, other);
  await api('streak/sync', { history: [today] }, other);
  await api('wrong-vocab/add', { card: { word: 'exercise' } }, other);
  assert.deepEqual(state(names), mirrors);
  await api('wrong-vocab/mastered', { word: 'sample' }, owner);
  const next = await api('auth/progress', { wrongVocab: [{ word: 'sample' }] }, owner);
  assert.deepEqual(next.progress.wrongVocab, []);
});

test('Telegram settings never echo credentials, preserve saved secrets, and separate tests from edits',async t=>{
  const telegram=require('../telegram');
  const owner=await ownerLogin();
  const key='123456:'+('x'.repeat(32));
  t.mock.method(telegram,'verifyBot',async()=>({ok:true}));
  const send=t.mock.method(telegram,'sendTelegramMessage',async()=>({}));
  const data=await api('telegram/config',{enabled:true,botToken:key,chatId:'123456789'},owner);
  assert.equal(data.configured,true);
  assert.equal(JSON.stringify(data).includes(key),false);
  await api('telegram/config',{morningTime:'25:00'},owner,400);
  await api('telegram/config',{morningTime:'08:30',botToken:'',chatId:''},owner);
  const status=await api('telegram/status?verify=1',undefined,owner);
  assert.ok(status.botValid);
  assert.equal(status.morningTime,'08:30');
  assert.equal(status.botToken,undefined);
  assert.equal(status.chatId,undefined);
  assert.equal(send.mock.callCount(),0);
  await api('telegram/test',{chatId:'1234'},owner);
  assert.match(send.mock.calls[0].arguments[0], /Local test/);
  assert.equal(send.mock.callCount(),1);
  assert.equal(telegram.getTelegramConfig().chatId,'123456789');
  assert.equal(telegram.getTelegramConfig().botToken,key);
  const linked=await api('telegram/me',undefined,owner);
  assert.equal(linked.linked,true);
  assert.equal(linked.morningTime,'08:30');
  assert.equal(linked.chatId,undefined);
  assert.equal(send.mock.calls[0].arguments[2],'123456789');
});

test('Notebook tracks only errors, survives retries, schedules reviews and isolates learners', async () => {
  const user = await signup('notebook');
  const other = await signup('independent');
  const testId = (await api('tests')).mini_tests[0].id;
  const exam = await api('test/' + testId);
  const q = exam.data[0].question;
  const wrong = q.choices.find(c => !c.isCorrect).letter;
  const body = { testId, attemptId: 'unique', userAnswers: {1:wrong} };
  const submit = b => api('submit', b, user);
  const list = async () => (await api('notebook', undefined, user)).items;
  const route = 'notebook/' + testId + '/1';
  const change = (action, answer) => api(route, {action, answer}, user);
  const firstAttempt = await submit(body);
  await submit(body);
  const history = await api('history?mistakes=1', undefined, user);
  assert.equal(history.length, 1);
  assert.equal(history[0].mistakes, 1);
  assert.equal(history[0].totalQuestions, firstAttempt.totalQuestions);
  const errors = 'history/' + firstAttempt.id + '/errors';
  await api(errors, undefined, other, 404);
  await api(errors, undefined, null, 401);
  const saved = await api(errors, undefined, user);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].userAnswer, wrong);
  assert.equal(saved[0].correctAnswer, q.correctAnswer);
  assert.equal((await list()).length, 1);
  assert.equal((await list())[0].mistakes, 1);
  assert.equal((await list())[0].answer, wrong);
  assert.deepEqual((await api('notebook', undefined, other)).items, []);
  assert.equal((await change('view')).detail.correctAnswer, q.correctAnswer);
  const review = await change('answer', q.correctAnswer);
  assert.equal(review.stage, 1);
  assert.equal(review.due, Study.vnDate(Date.now() + 3*86400000));
  await change('master');
  assert.equal((await list())[0].mastered, true);
  assert.equal((await api('community',undefined,user)).stats.reviews,1);
  await submit({...body,attemptId:'second'});
  assert.equal((await list())[0].mastered, false);
  assert.equal((await list())[0].mistakes, 2);
  const second = await submit({...body,attemptId:'second',userAnswers:{1:q.correctAnswer}});
  assert.deepEqual(await api('history/' + second.id + '/errors', undefined, user), []);
  assert.deepEqual(await api(errors, undefined, user), saved);
  assert.equal((await list())[0].mistakes, 1);
  await change('restore');
  assert.equal((await list())[0].due, Study.vnDate());
  assert.equal((await api('notebook/due',undefined,user)).total,1);
  assert.equal((await api('notebook/due',undefined,other)).total,0);
  assert.equal((await change('answer',wrong)).stage,0);
  assert.equal((await api('auth/progress', {}, user)).progress.history.length,2);
  await api('auth/logout', {}, user);
  assert.equal((await api('auth/me', undefined, user)).authenticated, false);
  const login = await api('auth/login',{identifier:'notebook',password:'test-only'});
  assert.equal((await api('notebook', undefined, login.token)).items.length,1);
});

test('Reminder totals respect midnight in Vietnam without double-counting exams', () => {
  const { dailyProgress } = require('../lib/reminders');
  const { writeJson } = require('../lib/storage');
  const day = '2026-12-02';
  writeJson(path.join(dir, 'streak.json'), { startDate: '2026-12-01', history: ['2026-12-01'] });
  writeJson(path.join(dir, 'study_time.json'), { [day]: { totalSeconds: 600 } });
  writeJson(path.join(dir, 'history.json'), [
    { date: '2026-12-01T16:59:59Z', timeSpentSeconds: 1800 },
    { date: '2026-12-01T17:00:00Z', timeSpentSeconds: 780 },
    { date: '2026-12-02T16:59:59Z', timeSpentSeconds: 120 },
    { date: '2026-12-02T17:00:00Z', timeSpentSeconds: 3600 }
  ]);
  assert.deepEqual(dailyProgress(day), {
    studied: true, studiedMinutes: 15, requiredMinutes: 15, currentStreak: 2
  });
  assert.equal(dailyProgress('2026-12-05').currentStreak, 0);
});

test('Personal sets, diagnostic scoring, original mistakes, timing and books are account scoped',async()=>{
  const user=await signup('studioone'),other=await signup('studiotwo');
  const make=body=>api('studio/sets',body,user);
  await api('studio/sets',{mode:'errors'},user,400);
  await api('studio/sets',{mode:'custom',parts:[5],count:99},user,400);
  const topic=(await api('practice')).find(p=>p.slug==='grammar').topics.find(t=>t.tests?.length);
  const grammar=await make({mode:'custom',scope:'grammar',topic:topic.id,count:3,minutes:5});
  assert.equal((await api('studio/sets/'+grammar.id,undefined,user)).totalQuestions,3);
  const lookup=await api('studio/lookup?word=ability',undefined,user);
  assert.match(lookup.meaning,/năng lực/i);
  const p=await make({mode:'placement'});
  const paper=await api('studio/sets/'+p.id,undefined,user);
  const qs=paper.data.flatMap(g=>g.questions||[g.question]);
  assert.equal(qs.length,40);
  assert.equal(qs.filter(q=>q.part<=4).length,20);
  assert.equal(new Set(qs.map(q=>q.part)).size,7);
  const result=await api('submit',{testId:p.id,userAnswers:Object.fromEntries(qs.map(q=>[q.questionNumber,q.correctAnswer]))},user);
  assert.equal(result.score.totalScore,990);
  for (const scope of ['full','part']) {
    const set=await make({mode:'custom',parts:[5,7],count:8,minutes:10,scope});
    const path='studio/sets/'+set.id;
    await api(path,undefined,other,404);
    await api('submit',{testId:set.id},other,404);
    const data=await api(path,undefined,user);
    assert.equal(data.totalQuestions,8);
    const q=data.data[0].question;
    const wrong=q.choices.find(c=>!c.isCorrect).letter;
    const attempt=await api('submit',{testId:set.id,attemptId:set.id,userAnswers:{1:wrong},timeSpentSeconds:10,timings:[5000,8000]},user);
    assert.deepEqual(attempt.timings.slice(0,2),[[5,5000],[5,5000]]);
    const errors=await api('history/'+attempt.id+'/errors',undefined,user);
    assert.equal(errors.length,1);
    assert.equal(errors[0].source,q.source);
    assert.ok((await api('notebook',undefined,user)).items.some(e=>e.testId===q.source&&e.num===q.sourceNum));
  }
  const retry=await make({mode:'errors'});
  assert.equal((await api('studio/sets/'+retry.id,undefined,user)).totalQuestions,2);
  const note={kind:'note',label:qs[0].source+':'+qs[0].sourceNum,content:'Review'};
  await api('studio/book',note,user);
  await api('studio/book',{kind:'word',label:'meeting',content:'cuộc họp'},user);
  assert.deepEqual(await api('studio/book',undefined,other),[]);
  assert.equal((await api('studio/book',undefined,user)).length,2);
  await api('studio/book',{...note,content:''},user);
  assert.equal((await api('studio/book',undefined,user)).length,1);
});

test('Coach shares only public explanations, validates drills, protects analysis and saves short plans',async t=>{
  const user=await signup('coachfirst'),other=await signup('coachsecond');
  const old=app.locals.tutor;
  t.after(()=>{app.locals.tutor=old;});
  let calls=0,source,output;
  app.locals.tutor=async input=>{
    calls++;
    source=input.exercise;
    return {answer:JSON.stringify(output),provider:'Test'};
  };
  const ask=(body,token=user,status=200)=>api('tutor/coach',body,token,status);
  await ask({},null,401);
  await ask({action:'other'},user,400);
  const testId=(await api('tests')).mini_tests[0].id;
  const q=(await api('test/'+testId)).data.flatMap(g=>g.questions||[g.question]).find(q=>q.part===5);
  const input={action:'explain',testId,num:q.questionNumber,chosen:'PRIVATE'};
  output={reasons:q.choices.map(c=>'Reason '+c.letter)};
  assert.deepEqual((await ask(input)).data,output);
  assert.equal(source.chosen,'');
  assert.equal((await ask(input,other)).cached,true);
  assert.equal(calls,1);
  const drill={...input,action:'drill'};
  output={items:[]};
  await ask(drill,user,502);
  output={items:Array.from({length:5},(_,i)=>({prompt:'Q'+i,options:['one','two','three','four'],correct:'A',why:'Explanation'}))};
  assert.deepEqual((await ask(drill)).data,output);
  const word={action:'word',word:'book',sentence:'Please book a flight.'};
  output={meaning:'đặt',why:'động từ',example:'book a room'};
  assert.deepEqual((await ask(word)).data,output);
  assert.equal(source.sentence,word.sentence);
  assert.ok(!(await ask(word,other)).cached);
  await ask({...word,word:'missing'},user,400);
  const wrong=q.choices.find(c=>!c.isCorrect).letter;
  const attempt=await api('submit',{testId,userAnswers:{[q.questionNumber]:wrong}},user);
  output={summary:'Summary',focus:'Focus',practice:'Practice'};
  const analysis={action:'analysis',attempt:attempt.id};
  await ask(analysis,other,404);
  assert.deepEqual((await ask(analysis)).data,output);
  assert.equal(source.sample[0].chosen,wrong);
  assert.equal(source.sample[0].number,q.questionNumber);
  assert.doesNotMatch(JSON.stringify(source),/coachfirst|PRIVATE/);
  await ask({action:'plan'},user,400);
  const goal={target:800,minutes:30,examDate:Study.vnDate(Date.now()+2*86400000)};
  await api('learning',{...goal,examDate:'2020-02-30'},user,400);
  await api('learning',goal,user);
  output={summary:'Plan',days:[{part:5,task:'Review'},{part:7,task:'Practice'}]};
  const plan=(await ask({action:'plan'})).data;
  assert.equal(plan.days.length,2);
  assert.equal(plan.days[0].date,Study.vnDate());
  assert.equal(source.goal.target,800);
  assert.deepEqual((await api('learning',undefined,user)).coachPlan,plan);
  assert.ok(!(await api('learning',undefined,other)).coachPlan);
  await api('learning',{...goal,target:850},user);
  assert.ok(!(await api('learning',undefined,user)).coachPlan);
});

test('Weekly board, anonymous names, friend consent, unique actions and opted-in delivery',async t=>{
  const a=await signup('rankfirst'),b=await signup('ranksecond');
  const read=(user,url='')=>api('community'+url,undefined,user);
  const post=(user,data)=>api('community',data,user);
  await api('community',undefined,null,401);
  const today=Study.vnDate();
  for(const user of [a,b]) await api('auth/progress',{studyTime:{daily:{[today]:{total:120}}}},user);
  const first=await read(a),second=await read(b);
  assert.equal(first.me.channel,'off');
  assert.equal(first.me.alias,'');
  assert.ok(first.board.some(r=>r.me));
  assert.doesNotMatch(JSON.stringify(first.board),/rankfirst|ranksecond/);
  await post(a,{action:'alias',alias:'Orchid'});
  await post(a,{action:'invite',code:second.me.code});
  await post(a,{action:'accept',code:second.me.code});
  assert.equal((await read(a,'?scope=friends')).board.length,1);
  assert.equal((await read(b)).friends[0].accepted,false);
  await post(b,{action:'accept',code:first.me.code});
  const pair=(await read(b,'?period=month&scope=friends')).board;
  assert.equal(pair.length,2);
  assert.equal(pair[0].position,pair[1].position);
  assert.ok(pair.some(r=>r.alias==='Orchid'));
  await post(b,{action:'remove',code:first.me.code});
  assert.equal((await read(a)).friends.length,0);
  for(const word of ['Flight','flight','meeting']) await api('community/word',{word},a);
  assert.equal((await read(a)).stats.words,2);
  assert.equal((await read(b)).stats.words,0);
  assert.equal((await api('learning?dashboard=1',undefined,a)).achievements.actions.word.today,2);
  await api('community',{action:'channel',channel:'telegram'},a,400);
  const telegram=require('../telegram');
  t.mock.method(telegram,'getTelegramConfig',()=>({enabled:true,chatId:'test',botToken:'test'}));
  const owner=await ownerLogin();
  await read(owner);
  await post(owner,{action:'channel',channel:'telegram'});


  const sent=[];
  const now=Date.parse(today)+8*86400000+3*3600000;
  const run=()=>app.locals.weeklyReports(now,async(profile,channel,stats)=>sent.push({channel,stats}));
  await run();await run();
  assert.equal(sent.length,1);
  assert.equal(sent[0].channel,'telegram');
  await post(owner,{action:'channel',channel:'off'});
});

test('Weekly report channels respect Resend sandbox and Telegram owner',()=>{
  const {channels}=require('../lib/community');
  const env={MIHI_MAIL_FROM:'MiHi <test@resend.dev>',RESEND_API_KEY:'test',MIHI_RESEND_TEST_EMAIL:'only@example.test'};
  const bot={getTelegramConfig:()=>({enabled:true,chatId:'test',botToken:'test'})};
  assert.deepEqual(channels({username:'other',email:'student@example.test'},bot,env),{email:false,telegram:false});
  assert.deepEqual(channels({username:'hieumihi04',email:'only@example.test'},bot,env,true),{email:true,telegram:true});
});

test('Concurrent learners keep separate sessions, profiles and histories',async()=>{
  const learners=await Promise.all(Array.from({length:12},async(_,n)=>{
    const username='stage8_'+n;
    const token=await signup(username);
    const login=await api('auth/login',{identifier:username,password:'test-only'});
    const [profile,session,history]=await Promise.all([
      api('auth/me',undefined,token),api('auth/me',undefined,login.token),api('history',undefined,login.token)
    ]);
    assert.equal(profile.user.username,username);
    assert.equal(session.user.id,profile.user.id);
    assert.deepEqual(history,[]);
    return profile.user.id;
  }));
  assert.equal(new Set(learners).size,12);
});

test('Security hardening: change-password revokes other sessions, study-time clamps, push blocks SSRF, unknown test 404s', async () => {
  const token1 = await signup('secuser');
  const token2 = (await api('auth/login', { identifier: 'secuser', password: 'test-only' })).token;
  await api('auth/change-password', { currentPassword: 'test-only', newPassword: 'new-password-1' }, token1);
  assert.equal((await api('auth/me', undefined, token1)).authenticated, true);
  assert.equal((await api('auth/me', undefined, token2)).authenticated, false);

  const today = Study.vnDate();
  await api('study-time/sync', { date: 'not-a-date', seconds: 10 }, token1, 400);
  const clamped = await api('study-time/sync', { date: today, seconds: 999999999 }, token1);
  assert.equal(clamped.totalSeconds, 86400);

  await api('push/subscribe', { endpoint: 'https://127.0.0.1/internal', keys: { auth: 'a', p256dh: 'b' } }, token1, 400);
  await api('test/deadbeefdeadbeefdeadbeef', undefined, token1, 404);

  const vnNow = require('../telegram').getVietnamDate().getTime();
  assert.ok(Math.abs(vnNow - (Date.now() + 7 * 3600000)) < 5000);
});

test('Login throttling separates identifiers and duplicate registrations return a conflict',async()=>{
  const info={username:'stage8race',fullName:'QA',password:'test-only'};
  const statuses=await Promise.all([1,2].map(async()=> (await fetch('http://127.0.0.1:'+server.address().port+'/api/auth/register',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(info)
  })).status));
  assert.deepEqual(statuses.sort(),[200,409]);
  for(let i=0;i<10;i++) await api('auth/login',{identifier:'stage8missing',password:'wrong'},null,401);
  await api('auth/login',{identifier:'Stage8Missing',password:'wrong'},null,429);
  await api('auth/login',{identifier:info.username,password:info.password});
});
