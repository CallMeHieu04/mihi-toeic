const {test}=require('node:test');
const assert=require('node:assert/strict');
const {openDatabase}=require('../lib/database');
const N=require('../lib/telegram-notifications');
const {progress,reminder}=require('../lib/telegram-service');
const now=Date.parse('2026-12-28T08:00:00+07:00');
test('Smart morning uses real personal tasks, latest graded score and sufficient Part evidence',async t=>{
 const db=await openDatabase('',null,true);t.after(()=>db.close());
 await db.addUser({id:'a',username:'a',fullName:'Lan <Anh>',createdAt:'2026-12-01'});
 await db.addUser({id:'b',username:'b',fullName:'Other',createdAt:'2026-12-01'});
 await db.query("INSERT INTO mihi_errors(user_id,test_id,attempt,num,answer,part,prompt,happened) VALUES('a','test','attempt',1,'A',5,'Question','2026-12-25')");
 const p={learningGoal:{minutes:30,target:750},wrongVocab:[{word:'one',reviewDueDate:'2026-12-27'},{word:'future',reviewDueDate:'2027-01-01'}],history:[
 {type:'test',date:'2026-12-26',kind:'full',practice:false,score:600,breakdown:{5:{correct:2,wrong:8,skipped:0}}},
 {type:'test',date:'2026-12-27',kind:'full',practice:false,score:685,breakdown:{5:{correct:1,wrong:9,skipped:0}}},
 {type:'test',date:'2026-12-28',kind:'full',practice:true,score:990,breakdown:{5:{correct:10,wrong:0,skipped:0}}}
 ]};
 const model=await N.agenda(db,'a',p,now),s=progress(await db.user('a'),p,now);s.agenda=model;
 const text=reminder(s,['morning'],now);
 assert.match(text,/Lan &lt;Anh&gt;/);assert.match(text,/685\/990/);assert(!text.includes('990/990'));
 assert.match(text,/Ôn 1 từ/);assert.match(text,/Làm lại 1 câu/);assert.match(text,/Part 5 có tỷ lệ đúng thấp nhất/);
 assert.equal(N.text(text).includes('<b>'),false);
 const other=await N.agenda(db,'b',{},now);assert.equal(other.due,0);assert.equal(other.latest,null);
 const empty=reminder({...progress(await db.user('b'),{},now),agenda:other},['morning'],now);
 assert.match(empty,/Chưa có điểm/);assert(!empty.includes('thấp nhất'));
 assert.equal(reminder({...s,minutes:60,words:[],agenda:{...model,due:0}},['morning'],now),null);
 assert.match(reminder({...s,minutes:60,words:[],agenda:model},['morning'],now),/Làm lại 1 câu/);
 assert.equal(reminder({...s,minutes:60},['nightTarget'],now),null);
});
