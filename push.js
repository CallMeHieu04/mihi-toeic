const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const { stateDir: DATA_DIR } = require('./lib/storage');
let store, vapidKeys;
const devices = new Map();
function legacy(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
async function init(database,dir=DATA_DIR) {
  store = database;
  vapidKeys = await database.transaction(async tx => {
    let result = await tx.query('SELECT keys FROM mihi_push_config WHERE id=1');
    if (!result.rows.length) {
      const keys = legacy(path.join(dir,'vapid.json'),null) || webpush.generateVAPIDKeys();
      const created = await tx.query('INSERT INTO mihi_push_config VALUES(1,$1) ON CONFLICT DO NOTHING RETURNING id',[JSON.stringify(keys)]);
      if (created.rows.length) {
        for (const sub of legacy(path.join(dir,'push_subscriptions.json'),[])) {
          if (!sub?.endpoint || !sub.userId || !sub.keys) continue;
          await tx.query('INSERT INTO mihi_devices SELECT $1,id,$3 FROM mihi_users WHERE id=$2 ON CONFLICT DO NOTHING',
            [sub.endpoint,sub.userId,JSON.stringify(sub)]);
        }
      }
      result = await tx.query('SELECT keys FROM mihi_push_config WHERE id=1');
    }
    return result.rows[0].keys;
  });
  webpush.setVapidDetails('mailto:mihi@minhhieu04.com',vapidKeys.publicKey,vapidKeys.privateKey);
  // Cache the schedule so an idle minute does not wake Neon.
  devices.clear();
  for (const {subscription} of (await store.query('SELECT subscription FROM mihi_devices')).rows)
    devices.set(subscription.endpoint,subscription);
}
function getSubscriptions() { return Array.from(devices.values()); }
let subscriptionVersion=0;
async function saveSubscription(sub) {
  await store.query('INSERT INTO mihi_devices VALUES($1,$2,$3) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,subscription=excluded.subscription',
    [sub.endpoint,sub.userId,JSON.stringify(sub)]);
  devices.set(sub.endpoint,sub);
  subscriptionVersion++;
}
async function removeSubscription(endpoint,userId) {
  const result=await store.query('DELETE FROM mihi_devices WHERE endpoint=$1 AND user_id=$2 RETURNING endpoint',[endpoint,userId]);
  if(result.rows.length && devices.get(endpoint)?.userId===userId) {
    devices.delete(endpoint);
    subscriptionVersion++;
  }
}

async function deliver(subs,payload) {
  if (subs.length === 0) {
    return { count: 0, successful: 0, failed: 0, reason: 'No subscriptions registered' };
  }

  const payloadString = JSON.stringify(payload);
  let successful = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await module.exports.notify(sub, payloadString);
      successful++;
    } catch (err) {
      failed++;
      console.error('[WebPush Error]:', err.statusCode);
      // Remove dead / expired subscriptions
      if (err.statusCode === 404 || err.statusCode === 410) {
        await removeSubscription(sub.endpoint,sub.userId);
      }
    }
  }

  return { count: subs.length, successful, failed };
}

const Study = require('./public/study');
const sent=new Map();

function preferences(settings={}) {
  const time=(s,fallback)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?s:fallback;
  return {enabled:settings.enabled!==false,
    morningEnabled:settings.morningEnabled!==false,eveningEnabled:settings.eveningEnabled!==false,
    morningTime:time(settings.morningTime,'08:00'),eveningTime:time(settings.eveningTime,'20:00')};
}

async function triggerPushScheduler(forceType,db,now=Date.now()) {
  const today=Study.vnDate(now);
  const time=new Date(now+7*3600000).toISOString().slice(11,16);
  const results={successful:0,failed:0};
  for(const [key,date] of sent) if(date!==today) sent.delete(key);
  const version=subscriptionVersion;
  for(const sub of getSubscriptions()) {
    // Older subscriptions are linked to the learner on the next authenticated visit.
    if(!sub.userId || !sub.settings?.enabled) continue;
    for(const type of ['morning','evening']) {
      if(!sub.settings[type+'Enabled'] || (forceType?type!==forceType:time!==sub.settings[type+'Time'])) continue;
      const key=type+':'+sub.userId+':'+sub.endpoint;
      if(sent.get(key)===today) continue;
      sent.set(key,today);
      const evening=type==='evening';
      const user=await db.user(sub.userId);
      if(!user || user.suspended) continue;
      if(evening) {
        const p=await db.progress(sub.userId);
        if((p.studyTime?.daily?.[today]?.total||0)>=Study.goal(p.streak?.startDate,today)) continue;
      }
      // An account may have signed out or switched while the database was queried.
      if(version!==subscriptionVersion && !getSubscriptions().some(s=>s.endpoint===sub.endpoint && s.userId===sub.userId && s.settings?.enabled)) continue;
      const name=Study.learnerName(user);
      const result=await deliver([sub],{
        title:evening?'🔥 '+name+' ơi, cùng giữ chuỗi học tập nhé!':'🌅 Chào buổi sáng, '+name+'!',
        body:evening?'Bạn chưa đạt mục tiêu duy trì chuỗi hôm nay. Hãy dành thêm ít phút luyện tập.':'Mở lộ trình để xem nhiệm vụ và ôn từ đến hạn hôm nay.',
        icon:'/logo.jpg',badge:'/logo.jpg',tag:'mihi-'+type+'-webpush',data:{url:'/'}
      });
      results.successful+=result.successful;
      results.failed+=result.failed;
    }
  }
  return results;
}

module.exports = {
  init, get vapidPublicKey(){return vapidKeys.publicKey;},
  getSubscriptions,
  saveSubscription,
  removeSubscription,
  notify:(sub,payload)=>webpush.sendNotification(sub,payload),
  deliver, preferences,
  triggerPushScheduler
};
