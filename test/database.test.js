const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {openDatabase} = require('../lib/database');

test('Import JSON once and keep newer data through a PostgreSQL restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mihi-import-'));
  const save = (name, data) => fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(data));
  const users = [{id:'original',username:'learner',createdAt:'2026-12-01'}];
  save('users',users);
  save('sessions',{sample:{userId:'original',createdAt:new Date().toISOString()}});
  save('user_progress_original',{history:[{id:'legacy'}],wrongVocab:[{word:'sample'}]});
  let db;
  try {
    const push=require('../push');
    const keys=require('web-push').generateVAPIDKeys();
    const device={endpoint:'https://push.example.invalid/original',userId:'original',keys:{auth:'sample',p256dh:'sample'}};
    save('vapid',keys);
    save('push_subscriptions',[device]);
    db = await openDatabase(dir);
    await push.init(db,dir);
    assert.equal(push.vapidPublicKey,keys.publicKey);
    assert.deepEqual(push.getSubscriptions(),[device]);
    await push.removeSubscription(device.endpoint,'original');
    const next={...device,endpoint:'https://push.example.invalid/new'};
    await push.saveSubscription(next);
    assert.equal((await db.session('sample')).userId,'original');
    assert.equal((await db.progress('original')).history[0].id,'legacy');
    await db.change('original', p => p.history.push({id:'new'}));
    await db.close();
    db = await openDatabase(dir);
    await push.init(db,dir);
    assert.equal(push.vapidPublicKey,keys.publicKey);
    assert.deepEqual(push.getSubscriptions(),[next]);
    assert.equal((await db.progress('original')).history.length,2);
    assert.equal((await db.progress('original')).wrongVocab[0].word,'sample');
    assert.deepEqual(await db.user('original'),users[0]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'user_progress_original.json'))).history.length,1);
  } finally {
    if (db && !db.closed) await db.close();
    fs.rmSync(dir,{force:true,recursive:true});
  }
});
