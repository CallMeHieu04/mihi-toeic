const {test}=require('node:test');
const assert=require('node:assert/strict');
const {openDatabase}=require('../lib/database');
const {prepareExam}=require('../lib/exams');
const catalog=require('../lib/catalog');
const {create}=require('../lib/telegram-learning');
test('Telegram classroom isolates accounts and grades a persisted answer exactly once',async t=>{
 const db=await openDatabase('',null,true);t.after(()=>db.close());
 for(const id of ['a','b'])await db.addUser({id,username:id,createdAt:new Date().toISOString()});
 const sent=[];const bot={sendTelegramMessage:async(text,keys,chat)=>sent.push({text,keys,chat}),answerCallback:async()=>{}};
 const load=async id=>{const exam=JSON.parse(require('fs').readFileSync('data/'+id+'.json','utf8'));prepareExam(exam,catalog.exams.get(id));return exam;};
 const app=create(()=>db,bot,load),user={user_id:'a'};
 const msg=text=>({message:{text,chat:{id:11}}});
 assert.equal(await app.handle(msg('/today'),null),true);assert.match(sent.at(-1).text,/liên kết/);
 for(const cmd of ['today','score','progress','weak','plan','settings','ai','vocab']) {await app.handle(msg('/'+cmd),user);assert(!sent.at(-1).text.includes('Chưa xử lý'));}
 const words=await db.progress('a');await app.handle(msg('/vocab'),user);assert.deepEqual((await db.progress('a')).telegramVocab,words.telegramVocab);
 await app.handle(msg('/quiz'),user);assert.equal(sent.at(-1).keys.inline_keyboard[0].length,4);
 const {rows:[session]}=await db.query('SELECT * FROM mihi_telegram_quiz WHERE user_id=$1',['a']);
 const q=session.payload.exam.data[0].questions[0];
 const wrong=q.choices.find(c=>c.letter!==q.correctAnswer).letter;
 const cb={callback_query:{id:'cb',data:'answer:'+session.token+':'+wrong,message:{chat:{id:11}}}};
 await app.handle(cb,{user_id:'b'});assert.match(sent.at(-1).text,/hết hạn/);
 const before=sent.length;await create(()=>db,bot,load).handle(cb,user);assert.match(sent.slice(before).map(m=>m.text).join('\n'),/Đáp án/);
 assert.equal((await db.query('SELECT * FROM mihi_errors WHERE user_id=$1',['a'])).rows.length,1);
 await app.handle(cb,user);assert.match(sent.at(-1).text,/đã chấm/);
 assert.equal((await db.progress('a')).telegramStudy.answered,1);
 await db.query("UPDATE mihi_errors SET happened=clock_timestamp()-interval '2 days' WHERE user_id='a'");
 await app.handle(msg('/review'),user);
 const {rows:[review]}=await db.query('SELECT * FROM mihi_telegram_quiz WHERE user_id=$1',['a']);assert(review.payload.review);
 const answer=review.payload.exam.data[0].questions[0].correctAnswer;
 await app.handle({callback_query:{id:'review',data:'answer:'+review.token+':'+answer,message:{chat:{id:11}}}},user);
 assert(sent.some(m=>m.text.includes('Chính xác')));
 assert.equal((await db.query("SELECT stage FROM mihi_reviews WHERE user_id='a'")).rows[0].stage,1);
 assert.equal((await db.progress('a')).telegramStudy.correct,1);
});

test('Telegram keeps long questions intact and splits escaped explanations safely',async t=>{
 const db=await openDatabase('',null,true);t.after(()=>db.close());
 await db.addUser({id:'long',username:'long'});
 const sent=[],bot={sendTelegramMessage:async(text,keys)=>sent.push({text,keys}),answerCallback:async()=>{}};
 const q={questionNumber:1,questionText:'X'.repeat(2450),choices:['A','B','C','D'].map(letter=>({letter,text:letter})),correctAnswer:'A',part:5,section:'reading',explanationViHtml:'&'.repeat(4000)};
 const load=async()=>({kind:'part',data:[{type:'single',question:q}],totalQuestions:1});
 const app=create(()=>db,bot,load),user={user_id:'long'};
 await app.handle({message:{text:'/quiz',chat:{id:11}}},user);
 assert(sent.at(-1).text.includes(q.questionText));
 const callback=sent.at(-1).keys.inline_keyboard[0][0].callback_data;
 await app.handle({callback_query:{id:'cb',data:callback,message:{chat:{id:11}}}},user);
 assert(sent.every(m=>m.text.length<4096));
 assert.equal(sent.slice(2).map(m=>m.text.replaceAll('&amp;','&')).join(''),q.explanationViHtml);
});


test('Telegram AI renders the provider answer object as escaped text',async t=>{
 const db=await openDatabase('',null,true);t.after(()=>db.close());
 await db.addUser({id:'ai',username:'ai'});
 const previous=process.env.GROQ_API_KEY;process.env.GROQ_API_KEY='test-only';
 t.after(()=>{if(previous===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=previous;});
 const answer='Since <2020> & for three years. '.repeat(35);
 t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:answer}}]})}));
 const messages=[],bot={sendTelegramMessage:async text=>messages.push(text)};
 await create(()=>db,bot,async()=>{}).handle({message:{text:'/ai Explain since and for',chat:{id:11}}},{user_id:'ai'});
 assert(!messages.join('').includes('[object Object]'));
 assert.equal(messages.join('').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'),answer.trim());
 assert(messages.every(m=>m.length<4096));
 assert.equal((await db.query("SELECT requests FROM mihi_ai_usage WHERE user_id='ai'")).rows[0].requests,1);
});
