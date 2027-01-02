const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const express=require('express');

test('Weekly checks let Postgres sleep without missing Monday or queued reports',async()=>{
  const {weeklyScheduler}=require('../lib/community');
  const calls=[],env={};
  const check=weeklyScheduler(async now=>{calls.push(now);return calls.length===2?20:0;},
    {getTelegramConfig:()=>({enabled:false})},env);
  const monday=Date.parse('2026-12-28T08:00:00+07:00');
  await check(monday-120000);
  assert.deepEqual(calls,[]);
  Object.assign(env,{RESEND_API_KEY:'mock',MIHI_MAIL_FROM:'test@example.test'});
  for(const minutes of [-1,0,1,2,15,30,31]) await check(monday+minutes*60000);
  assert.deepEqual(calls,[-1,0,1,31].map(n=>monday+n*60000));
});


test('Admin, publication, reports, restored backups and AI caps',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mihi-backup-'));
  process.env.MIHI_STATE_DIR=dir;
  const {openDatabase}=require('../lib/database');
  const ops=require('../lib/operations');
  const db=await openDatabase(dir,null,true);
  const app=express();
  app.use(express.json());
  const server=app.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  t.after(async()=>{
    server.close();
    await db.close();
    for(const name of await fs.readdir(path.join(dir,'backups')).catch(()=>[]))
      await fs.unlink(path.join(dir,'backups',name));
    await fs.rmdir(path.join(dir,'backups')).catch(()=>{});
    await fs.rmdir(dir);
  });
  for(const id of ['owner','student']){
    await db.addUser({id,username:id,fullName:id});
    await db.addSession(id,id);
  }
  process.env.MIHI_ADMIN_ID='owner';
  await ops.init(db);
  const load=async(id,raw)=>{
    const data=await ops.content(db,id);
    return raw?data:ops.apply(db,id,data);
  };
  ops.routes(app,()=>db,req=>db.session(req.headers.authorization),load);
  async function request(url,body,user='owner',status=200){
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+url,{
      headers:{Authorization:user,'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined
    });
    assert.equal(response.status,status,url);
    return response.json();
  }
  await request('admin/summary',null,'student',403);
  const item={questionText:'She ___ here.',options:['work','works','worked','working'],answer:1};
  const form={title:'Set 1',duration:5,items:[item]};
  const {id}=await request('admin/exams',form);
  assert.equal((await request('published'))[0].id,id);
  const report={exam:id,num:1,message:'Check',category:'answer'};
  assert.equal((await request('reports',report,'student')).duplicate,false);
  assert.equal((await request('reports',report,'student')).duplicate,true);
  const reports=await request('admin/reports');
  assert.equal(reports.length,1);
  assert.equal(reports[0].total,1);
  assert.deepEqual(await request('admin/reports?offset=1'),[]);
  assert.equal((await request('admin/reports?offset=-1')).length,1);
  await request('admin/reports',{id:reports[0].id});
  assert.equal((await request('admin/reports')).length,0);
  await request('admin/question',{id,num:1,...item,answer:2,version:0});
  const q=await request('admin/question/'+id+'/1');
  assert.equal(q.q.correctAnswer,'C');
  await request('admin/question',{id,num:1,...item,version:0},'owner',409);
  await request('admin/question',{id,num:1,reset:true,version:1});
  assert.equal((await load(id)).data[0].question.correctAnswer,'B');
  const community=require('../lib/community');
  const bot={getTelegramConfig:()=>({enabled:true,chatId:'demo',botToken:'demo'})};
  community.routes(app,()=>db,req=>db.session(req.headers.authorization),bot);
  await db.update('student',{username:'hieumihi04'});
  await db.query("INSERT INTO mihi_telegram(user_id,chat_id) VALUES('student','10001')");
  const subscription={action:'channel',channel:'telegram'};
  await request('community',subscription,'student');
  await db.query("UPDATE mihi_social SET subscribed='2025-01-01' WHERE user_id='student'");
  await request('community',subscription,'student');
  assert.equal((await db.query("SELECT subscribed FROM mihi_social WHERE user_id='student'")).rows[0].subscribed,'2025-01-01');
  await request('admin/users',{id:'student',suspended:true,quota:1});
  let sent=0;
  await community.dispatch(db,bot,Date.parse('2026-12-23T09:00:00Z'),async()=>{sent++;});
  assert.equal(sent,0);
  assert.equal(await db.session('student'),undefined);
  await request('admin/users',{id:'owner',suspended:true,quota:1},'owner',400);
  assert.equal(await ops.charge(db,'student'),true);
  assert.equal(await ops.charge(db,'student'),false);
  assert.equal((await request('admin/summary')).usage,1);
  await request('admin/exams',{id,published:true,title:'Set 1',duration:25});
  assert.equal((await request('published'))[0].duration,25);
  await request('admin/exams',{id,published:false});
  assert.equal((await request('published')).length,0);
  assert.equal((await request('admin/backup',{})).count,1);
  const folder=path.join(dir,'backups');
  const verified=await fs.readdir(folder);
  const manager=require('../lib/backups').manager(dir);
  let reads=0;
  const badDb={transaction:work=>reads++===0?{mihi_users:[]}:db.transaction(work)};
  await assert.rejects(manager.run(badDb,true),/Missing table/);
  assert.deepEqual(await fs.readdir(folder),verified);
  const bytes=await fs.readFile(path.join(folder,(await fs.readdir(folder))[0]));
  const download=who=>fetch('http://127.0.0.1:'+server.address().port+'/api/admin/backup/download',{headers:{Authorization:who}});
  assert.equal((await download('student')).status,403);
  const file=await download('owner');
  assert.equal(file.headers.get('cache-control'),'no-store');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
  await db.update('student',{fullName:'Updated after backup'});
  await require('../lib/backups').verify(bytes,db);
  assert.equal((await db.user('student')).fullName,'Updated after backup');
  assert.equal((await db.query("SELECT to_regclass('pg_temp.mihi_users') AS tmp")).rows[0].tmp,null);
  const {PGlite}=require('@electric-sql/pglite');
  const zlib=require('node:zlib');
  const legacy=JSON.parse(zlib.gunzipSync(bytes));
  assert.equal(legacy.format,4);
  assert.equal(legacy.data.mihi_telegram_links,undefined);
  assert.ok(Array.isArray(legacy.data.mihi_backup_codes));
  legacy.format=3;
  delete legacy.data.mihi_backup_codes;
  await require('../lib/backups').verify(zlib.gzipSync(JSON.stringify(legacy)),db);
  legacy.format=2;
  delete legacy.data.mihi_telegram;
  await require('../lib/backups').verify(zlib.gzipSync(JSON.stringify(legacy)),db);
  legacy.format=1;
  delete legacy.data.mihi_push_config;
  delete legacy.data.mihi_devices;
  await require('../lib/backups').verify(zlib.gzipSync(JSON.stringify(legacy)),db);
  const target=new PGlite('memory://');
  try {
    await require('../lib/backups').restore(bytes,target);
    assert.equal((await target.query("SELECT chat_id FROM mihi_telegram WHERE user_id='student'")).rows[0].chat_id,'10001');
    assert.equal((await target.query('SELECT id FROM mihi_users')).rows.length,2);
    assert.equal((await target.query('SELECT * FROM mihi_sessions')).rows.length,0);
    assert.equal((await target.query('SELECT * FROM mihi_content')).rows[0].title,'Set 1');
  } finally {await target.close();}
});
