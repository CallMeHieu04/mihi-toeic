const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const { stateDir: DATA_DIR, writeJson } = require('./lib/storage');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SUBS_FILE = path.join(DATA_DIR, 'push_subscriptions.json');

// Initialize VAPID Keys
let vapidKeys = null;
if (fs.existsSync(VAPID_FILE)) {
  try {
    vapidKeys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf-8'));
  } catch (e) {
    console.error('Error reading vapid.json:', e);
  }
}

if (!vapidKeys || !vapidKeys.publicKey || !vapidKeys.privateKey) {
  vapidKeys = webpush.generateVAPIDKeys();
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  writeJson(VAPID_FILE, vapidKeys);
}

webpush.setVapidDetails(
  'mailto:contact@mihitoeic.com',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

function getSubscriptions() {
  if (fs.existsSync(SUBS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf-8'));
      if (Array.isArray(data)) return data;
    } catch (e) {}
  }
  return [];
}

let subscriptionVersion=0;
function saveSubscription(sub) {
  if (!sub || !sub.endpoint) return;
  const subs = getSubscriptions();
  const existsIdx = subs.findIndex(s => s.endpoint === sub.endpoint);
  if (existsIdx !== -1) {
    subs[existsIdx] = sub;
  } else {
    subs.push(sub);
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  writeJson(SUBS_FILE, subs);
  subscriptionVersion++;
  return subs;
}

function removeSubscription(endpoint) {
  let subs = getSubscriptions();
  subs = subs.filter(s => s.endpoint !== endpoint);
  writeJson(SUBS_FILE, subs);
  subscriptionVersion++;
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
      console.error('[WebPush Error]:', err.statusCode, err.message);
      // Remove dead / expired subscriptions
      if (err.statusCode === 404 || err.statusCode === 410) {
        removeSubscription(sub.endpoint);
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
      if(!user) continue;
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
  vapidPublicKey: vapidKeys.publicKey,
  getSubscriptions,
  saveSubscription,
  removeSubscription,
  notify:(sub,payload)=>webpush.sendNotification(sub,payload),
  deliver, preferences,
  triggerPushScheduler
};
