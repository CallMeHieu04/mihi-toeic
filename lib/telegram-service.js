const crypto = require('node:crypto');
const Study = require('../public/study');
const Notifications=require('./telegram-notifications');
const {limiter} = require('./auth-limit');
const minute = 60000;
const slots = ['morning','evening','nightTarget'];
const defaults = {enabled:true,morningEnabled:true,morningTime:'08:00',eveningEnabled:true,
  eveningTime:'20:00',nightTargetEnabled:true,nightTargetTime:'21:00'};
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const random = () => crypto.randomBytes(18).toString('base64url');
const privateChat = chat => /^[1-9]\d{0,15}$/.test(String(chat));
const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const clock = now => new Date(now+7*3600000).toISOString().slice(11,16);
const site = 'https://toeic.minhhieu04.com/';
const route = name => site+'?study='+name;
const validSecret = value => typeof value==='string' && /^[\w-]{32,256}$/.test(value);
function settings(body) {
  const result={};
  for (const key of Object.keys(defaults)) {
    const value=body[key];
    if(value===undefined) continue;
    if (key.endsWith('Time')) {
      if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)||
        (key==='morningTime'?value>='12:00':value<'12:00')) return null;
    } else if(typeof value!=='boolean') return null;
    result[key]=value;
  }
  return result;
}

function progress(profile,p,now) {
  const day=Study.vnDate(now),created=Date.parse(profile.createdAt);
  const since=Number.isFinite(created)?Study.vnDate(created):day;
  const history=Array.isArray(p.streak?.history)?p.streak.history:[];
  let startDate=p.streak?.startDate||since;
  if(startDate<since && !history.some(d=>d<since)) startDate=since;
  const seconds=Number(p.studyTime?.daily?.[day]?.total)||0;
  const streak=Study.streakForDay({...p.streak,startDate,history},day,seconds);
  return {name:escape(Study.learnerName(profile)), minutes:Math.floor(seconds/60),
    target:p.learningGoal?.target||650, goal:p.learningGoal?.minutes||30,
    streak:streak.currentStreak,required:Study.goal(startDate,day)/60,
    words:(p.wrongVocab||[]).filter(w=>w.reviewDueDate && w.reviewDueDate<=day)};
}
function summary(s) {
  return '📊 <b>'+s.name+' · Hôm nay</b>\nĐã học <b>'+s.minutes+' phút</b>\n'+
    '🎯 Lộ trình · '+s.goal+' phút/ngày · TOEIC '+s.target+'\n'+
    '🔥 Chuỗi '+s.streak+' ngày · '+(s.minutes>=s.required?'Đã giữ chuỗi':'Cần thêm '+(s.required-s.minutes)+' phút để giữ chuỗi');
}
function dueSlots(cfg,d,now) {
  const time=clock(now),day=Study.vnDate(now);
  if(!cfg.enabled || d.retryAt>now || d.until>now) return [];
  const due=slots.filter(k=>cfg[k+'Enabled'] && d[k]!==day && time>=cfg[k+'Time'] && (k!=='morning'||time<'12:00'));
  if(d.until && d.until<=now && d.day===day) due.push('snooze');
  return due;
}
function reminder(s,due,now) {
  const morning=due.includes('morning') || (due.includes('snooze')&&clock(now)<'12:00');
  const needStreak=s.minutes<s.required,needGoal=s.minutes<s.goal;
  if(!((morning && (needStreak||needGoal||s.words.length||s.agenda?.due)) ||
       (due.includes('evening') && needStreak) || (due.includes('nightTarget') && needGoal) ||
       (due.includes('snooze') && (needStreak||needGoal)))) return null;
  if(morning && s.agenda) return Notifications.morning(s,s.agenda);
  const lines=[morning?'☀️ <b>Chào buổi sáng, '+s.name+'!</b>':'🌙 <b>'+s.name+' ơi · '+clock(now)+'</b>',
    'TOEIC '+s.target+' · Đã học '+s.minutes+'/'+s.goal+' phút theo lộ trình.',
    needStreak?'🔥 Còn '+(s.required-s.minutes)+' phút để giữ chuỗi.':'🔥 Đã giữ chuỗi '+s.streak+' ngày.'];
  if(needGoal) lines.push('🎯 Còn '+(s.goal-s.minutes)+' phút cho mục tiêu cá nhân.');
  if(morning && s.words.length) {
    lines.push('📚 '+s.words.length+' từ đến hạn ôn');
    for(const w of s.words.slice(0,5)) lines.push('• '+escape(String(w.word||'').slice(0,45))+' — '+escape(String(w.meaningVi||'').slice(0,75)));
  }
  return lines.join('\n');
}

function createService(getDb,bot,loadTopic) {
  const classroom=loadTopic?require('./telegram-learning').create(getDb,bot,loadTopic):null;
  let next=0,running=false,cleanup=0;
  const auto=process.env.RENDER==='true' && process.env.TELEGRAM_REGISTER_WEBHOOK==='1';
  let registered=process.env.RENDER!=='true';
  async function registerWebhook() {
    if(!auto) return;
    const token=process.env.TELEGRAM_BOT_TOKEN,secret=process.env.TELEGRAM_WEBHOOK_SECRET;
    if(!token || !validSecret(secret)) {const error=Error('Telegram configuration missing');error.code=!token?'MISSING_BOT_TOKEN':'INVALID_WEBHOOK_SECRET';throw error;}
    for(let attempt=0;attempt<3;attempt++) {
      try {
        const res=await fetch('https://api.telegram.org/bot'+token+'/setWebhook',{
          method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
          signal:AbortSignal.timeout(10000),body:JSON.stringify({
            url:site+'api/telegram/webhook',secret_token:secret,
            allowed_updates:['message','callback_query'],drop_pending_updates:false
          })
        });
        const result=await res.json();
        if(!res.ok || !result.ok) {
          const error=Error('Webhook registration rejected');error.code='HTTP_'+res.status;throw error;
        }
        registered=true;break;
      } catch(error) {
        if(attempt===2){const failed=Error('Webhook registration failed');failed.code=/^[A-Z0-9_]+$/.test(error.code||error.cause?.code||'')?(error.code||error.cause.code):error.name;throw failed;}
        await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
      }
    }
    console.log('Telegram webhook ready');
  }
  const refresh=()=>{next=0;};
  const connected=()=>!!bot.getTelegramConfig().botToken;
  const paired=async id=>(await getDb().query('SELECT * FROM mihi_telegram WHERE user_id=$1',[id])).rows[0];
  const active=async chat=>(await getDb().query(`SELECT t.*,u.profile,u.progress FROM mihi_telegram t
    JOIN mihi_users u ON u.id=t.user_id WHERE chat_id=$1 AND coalesce(u.profile->>'suspended','false')<>'true'`,[chat])).rows[0];
  async function migrate() {
    const c=bot.getTelegramConfig();
    if(!privateChat(c.chatId)) return;
    const adminId=process.env.MIHI_ADMIN_ID?.trim() ||
      (await getDb().query("SELECT id FROM mihi_users WHERE profile->>'siteOwner'='true' LIMIT 1")).rows[0]?.id;
    const owner=adminId ? await getDb().user(adminId) : null;
    if(!owner) return;
    const delivery={morning:c.lastMorningNotifiedDate, evening:c.lastEveningNotifiedDate,nightTarget:c.lastNightNotifiedDate};
    // An unlinked row is retained so that restarting cannot reconnect a revoked chat.
    await getDb().query(`INSERT INTO mihi_telegram(user_id,chat_id,settings,delivery)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[owner.id,String(c.chatId),JSON.stringify(settings(c)||defaults),JSON.stringify(delivery)]);
    refresh();
  }
  async function unlink(id) {
    await getDb().transaction(async tx=>{
      await tx.query('DELETE FROM mihi_telegram_links WHERE user_id=$1',[id]);
      await tx.query('DELETE FROM mihi_telegram_quiz WHERE user_id=$1',[id]);
      await tx.query(`INSERT INTO mihi_telegram(user_id) VALUES($1) ON CONFLICT(user_id)
        DO UPDATE SET chat_id=NULL,delivery='{}'`,[id]);
      await tx.query("UPDATE mihi_social SET channel='off' WHERE user_id=$1 AND channel='telegram'",[id]);
    });
    refresh();
  }
  async function begin(id) {
    const info=await bot.verifyBot(bot.getTelegramConfig().botToken);
    if(!info.ok || !/^[a-zA-Z0-9_]{5,32}$/.test(info.bot?.username||'')) return null;
    await getDb().query('DELETE FROM mihi_telegram_links WHERE expires<=$1',[Date.now()]);
    const token=random(),expires=Date.now()+10*minute;
    await getDb().query(`INSERT INTO mihi_telegram_links(user_id,digest,expires) VALUES($1,$2,$3)
      ON CONFLICT(user_id) DO UPDATE SET digest=$2,expires=$3,attempts=0,pending_chat=NULL,code_hash=NULL`,[id,hash(token),expires]);
    return {url:'https://t.me/'+info.bot.username+'?start='+token,expires};
  }
  async function challenge(token,chat) {
    const code=String(crypto.randomInt(100000,1000000));
    const result=await getDb().query(`UPDATE mihi_telegram_links SET pending_chat=$1,code_hash=$2
      WHERE digest=$3 AND expires>$4 AND pending_chat IS NULL
      AND NOT EXISTS(SELECT 1 FROM mihi_telegram WHERE chat_id=$1) RETURNING user_id`,
      [chat,hash(hash(token)+code),hash(token),Date.now()]);
    // Store only a verifier derived from the random challenge and the short code.
    if(!result.rows.length) return bot.sendTelegramMessage('Liên kết đã hết hạn, đã dùng hoặc chat đã liên kết. Hãy kiểm tra Cài đặt trên web.',null,chat);
    return bot.sendTelegramMessage('Mã liên kết MiHi TOEIC · <code>'+code+'</code>\nChỉ nhập mã trong Cài đặt → Nhắc học trên website của bạn. Không chia sẻ mã này.',null,chat);
  }
  async function confirm(id,code) {
    if(!/^\d{6}$/.test(code)) return false;
    const ok=await getDb().transaction(async tx=>{
      const {rows:[link]}=await tx.query('SELECT * FROM mihi_telegram_links WHERE user_id=$1 FOR UPDATE',[id]);
      if(!link?.pending_chat || Number(link.expires)<=Date.now() || link.attempts>=5) return false;
      if(link.code_hash!==hash(link.digest+code)) {
        await tx.query('UPDATE mihi_telegram_links SET attempts=attempts+1 WHERE user_id=$1',[id]);
        return false;
      }
      const result=await tx.query(`INSERT INTO mihi_telegram(user_id,chat_id) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET chat_id=$2,delivery='{}' WHERE mihi_telegram.chat_id IS NULL RETURNING user_id`,[id,link.pending_chat]);
      await tx.query('DELETE FROM mihi_telegram_links WHERE user_id=$1',[id]);
      return !!result.rows.length;
    }).catch(e=>{if(e.code==='23505') return false;throw e;});
    refresh();
    return ok;
  }
  async function tick(now=Date.now()) {
    if(running || now<next || !connected()) return {sent:0};
    running=true;
    let sent=0,attempts=0;
    // Cache the nearest due time. Settings, links and snoozes invalidate it immediately.
    next=Math.min(now+30*minute,Date.parse(Study.vnDate(now)+'T00:00:00+07:00')+1440*minute);
    try {
      const db=getDb(),day=Study.vnDate(now);
      const {rows}=await db.query('SELECT * FROM mihi_telegram WHERE chat_id IS NOT NULL');
      for(const row of rows) {
        const cfg={...defaults,...row.settings},d=row.delivery;
        if(!cfg.enabled) continue;
        const due=dueSlots(cfg,d,now);
        for(const k of slots) if(cfg[k+'Enabled']) {
          const at=Date.parse(day+'T'+cfg[k+'Time']+':00+07:00');
          if(at>now) next=Math.min(next,at);
        }
        for(const at of [d.until,d.retryAt]) if(at>now) next=Math.min(next,at);
        if(!due.length) continue;
        if(attempts>=20) {refresh();break;}
        const account=await active(row.chat_id);
        if(!account || account.user_id!==row.user_id) continue;
        const s=progress(account.profile,account.progress,now);
        if(due.includes('morning') || (due.includes('snooze') && clock(now)<'12:00'))
          s.agenda=await Notifications.agenda(db,row.user_id,account.progress,now);
        const text=reminder(s,due,now);
        const state={...d,until:null,retryAt:null,day};
        for(const slot of due) if(slot!=='snooze') state[slot]=day;
        const deliver=text && (due.includes('snooze') || !d.last || now-d.last>=30*minute);
        if(deliver) Object.assign(state,{last:now,nonce:random()});
        // Claim before calling Telegram, including across overlapping workers.
        const claim=await db.query(`UPDATE mihi_telegram SET delivery=$1 WHERE user_id=$2 AND chat_id=$3
          AND delivery=$4 AND settings=$5 RETURNING user_id`,
          [JSON.stringify(state),row.user_id,row.chat_id,JSON.stringify(d),JSON.stringify(row.settings)]);
        if(!claim.rows.length || !deliver) continue;
        attempts++;
        const keyboard=[[{text:'🚀 Bắt đầu học',url:route('plan')},{text:'📚 Ôn từ',url:route('words')}]];
        const buttons=[15,30].filter(m=>Study.vnDate(now+m*minute)===day).map(m=>({
          text:'Nhắc sau '+m+' phút',callback_data:'later:'+m+':'+state.nonce}));
        keyboard.push([...buttons,{text:'📊 Tiến độ',url:route('dashboard')}]);
        try {
          await bot.sendTelegramMessage(text,{inline_keyboard:keyboard},row.chat_id);
          sent++;
        } catch(error) {
          // Retry explicit rejections only. A network timeout may already have delivered.
          if(error.retryAfter) {
            const retryAt=now+Math.max(5*minute,error.retryAfter*1000);
            await db.query('UPDATE mihi_telegram SET delivery=$1 WHERE user_id=$2 AND delivery=$3',
              [JSON.stringify({...d,retryAt}),row.user_id,JSON.stringify(state)]);
            next=Math.min(next,retryAt);
          }
          console.warn('Không gửi được lời nhắc Telegram.');
        }
      }
      return {sent};
    } catch(error) {refresh();throw error;}
    finally {running=false;}
  }

  const inbound=limiter(24,minute),issuance=limiter(5),tests=limiter(3,minute);
  async function incoming(update) {
    const cb=update?.callback_query,msg=cb?.message||update?.message;
    const chat=String(msg?.chat?.id),from=cb?.from||msg?.from;
    if(msg?.chat?.type!=='private'||!privateChat(chat)||String(from?.id)!==chat||from?.is_bot||!inbound(chat)) return;
    if(Number.isSafeInteger(update.update_id)) {
      if(Date.now()>cleanup){await getDb().query('DELETE FROM mihi_telegram_updates WHERE expires<$1',[Date.now()]);cleanup=Date.now()+86400000;}
      const claim=await getDb().query('INSERT INTO mihi_telegram_updates VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[update.update_id,Date.now()+7*86400000]);
      if(!claim.rows.length)return;
    }
    const text=typeof msg.text==='string'?msg.text.trim():'';
    if(classroom && await classroom.handle(update,await active(chat))) return;
    if(cb) {
      const match=/^later:(15|30):([\w-]{24})$/.exec(cb.data||'');
      let ok=false;
      if(match) {
        const now=Date.now(),until=now+Number(match[1])*minute;
        if(Study.vnDate(until)===Study.vnDate(now)) {
          const result=await getDb().query(`UPDATE mihi_telegram SET delivery=(delivery-'nonce')||$1::jsonb
            WHERE chat_id=$2 AND delivery->>'nonce'=$3 AND delivery->>'day'=$4
            AND coalesce(settings->>'enabled','true')='true' RETURNING user_id`,
            [JSON.stringify({until}),chat,match[2],Study.vnDate(now)]);
          ok=!!result.rows.length;
          if(ok) refresh();
        }
      }
      return bot.answerCallback(cb.id,ok?'Sẽ nhắc lại lúc '+clock(Date.now()+Number(match[1])*minute)+'.':'Nút đã hết hiệu lực.');
    }
    if(!text || text.length>160) return;
    const match=/^\/start ([\w-]{24})$/.exec(text);
    if(match) return challenge(match[1],chat);
    if(text.startsWith('/start ')) return;
    const cmd=text.toLowerCase();
    if(['/time','/streak','/stop','/unlink','/start','/help'].includes(cmd)) {
      const user=await active(chat);
      const reply=(text,buttons)=>bot.sendTelegramMessage(text,buttons,chat);
      if(cmd==='/help'||cmd==='/start') {
        const name=escape(Study.learnerName(user?.profile||{fullName:from.first_name}));
        return reply('Xin chào, <b>'+name+'</b>!\nGửi một từ tiếng Anh để tra nghĩa và nghe phát âm.\n/random · Từ ngẫu nhiên\n/time · Mục tiêu hôm nay\n/streak · Chuỗi học\n/stop · Tắt nhắc hằng ngày\n/unlink · Ngắt liên kết\n/today · Nhiệm vụ hôm nay\n/quiz · Trắc nghiệm\n/review · Ôn câu sai\n/vocab · 5 từ mỗi ngày\n/score · Điểm gần nhất\n/progress · Tiến độ\n/weak · Part yếu\n/plan · Lộ trình\n/ai câu hỏi · Gia sư AI\n/settings · Cài đặt\n/help · Trợ giúp',
          {inline_keyboard:[[{text:user?'Cài đặt nhắc học':'Liên kết với MiHi TOEIC',url:route('alerts')}]]});
      }
      if(!user) return reply('Hãy đăng nhập MiHi TOEIC và liên kết Telegram trong Cài đặt → Nhắc học.');
      if(cmd==='/unlink') {await unlink(user.user_id);return reply('Đã ngắt liên kết và dừng báo cáo Telegram.');}
      if(cmd==='/stop') {
        await save(user.user_id,{enabled:false});
        return reply('Đã tắt nhắc hằng ngày. Bạn có thể bật lại trong Cài đặt → Nhắc học.');
      }
      return reply(summary(progress(user.profile,user.progress,Date.now())),{inline_keyboard:[[{text:'Xem tiến độ',url:route('dashboard')}]]});
    }
    if(cmd.startsWith('/')&&cmd!=='/random') return bot.sendTelegramMessage('Dùng /help để xem các lệnh.',null,chat);
    return bot.handleIncomingTelegramMessage(msg);
  }
  async function save(id,patch) {
    await getDb().query(`UPDATE mihi_telegram SET settings=settings||$1::jsonb,
      delivery=delivery-'until'-'nonce' WHERE user_id=$2`,[JSON.stringify(patch),id]);
    refresh();
  }
  async function state(id) {
    const row=await paired(id),p=await getDb().progress(id);
    return {...defaults,...row?.settings,linked:!!row?.chat_id,
      ready:registered&&connected()&&validSecret(process.env.TELEGRAM_WEBHOOK_SECRET),
      hint:row?.chat_id?'•••'+row.chat_id.slice(-3):'',goal:p.learningGoal?.minutes||30,
      target:p.learningGoal?.target||650,until:row?.delivery?.until||null};
  }
  function routes(app,sessionFor) {
    app.all('/api/telegram/me',async(req,res)=>{
      res.set('Cache-Control','no-store');
      const id=(await sessionFor(req))?.userId;
      if(!id) return res.sendStatus(401);
      const error=(status,error)=>res.status(status).json({error});
      if(req.method==='GET') return res.json(await state(id));
      if(req.method!=='POST') return res.sendStatus(405);
      const body=req.body||{},row=await paired(id);
      if(body.action==='preview') {
        const now=Date.now(),p=await getDb().progress(id),s=progress(await getDb().user(id),p,now);
        const model=await Notifications.agenda(getDb(),id,p,now);
        return res.json({preview:Notifications.text(Notifications.morning(s,model))});
      }
      if(body.action==='unlink') await unlink(id);
      else if(body.action==='connect') {
        if(row?.chat_id) return error(409,'Bạn đã liên kết Telegram.');
        if(!issuance(id)) return error(429,'Vui lòng chờ 10 phút trước khi tạo liên kết mới.');
        if(!(await state(id)).ready) return error(503,'Máy chủ chưa cấu hình Telegram.');
        const result=await begin(id);
        return result?res.json(result):error(503,'Chưa kết nối được bot. Vui lòng thử lại.');
      } else if(body.action==='confirm') {
        if(!await confirm(id,String(body.code||''))) return error(400,'Mã sai, hết hạn hoặc chat đã liên kết. Sau 5 lần sai, hãy tạo liên kết mới.');
      } else if(!row?.chat_id) return error(409,'Hãy liên kết Telegram trước.');
      else if(body.action==='save') {
        const patch=settings(body);
        if(!patch) return error(400,'Hãy chọn giờ sáng trước 12 giờ và giờ tối từ 12 giờ.');
        await save(id,patch);
      } else if(body.action==='test') {
        if(!tests(id)) return error(429,'Vui lòng chờ một phút.');
        try{await bot.sendTelegramMessage('Chào '+escape(Study.learnerName(await getDb().user(id)))+'! Đã kết nối MiHi TOEIC.',null,row.chat_id);}
        catch{return error(502,'Chưa gửi được. Kiểm tra xem bạn có chặn bot không.');}
      } else return error(400,'Thao tác không hợp lệ.');
      res.json(await state(id));
    });
    app.post('/api/telegram/webhook',async(req,res)=>{
      const secret=process.env.TELEGRAM_WEBHOOK_SECRET;
      const supplied=req.get('X-Telegram-Bot-Api-Secret-Token');
      if(!validSecret(secret)|| !validSecret(supplied) || !crypto.timingSafeEqual(Buffer.from(hash(secret)),Buffer.from(hash(supplied)))) return res.sendStatus(403);
      try {await incoming(req.body);res.sendStatus(200);}catch{console.warn('Không xử lý được tin nhắn Telegram.');res.sendStatus(503);}
    });
    app.all('/api/telegram/cron',async(req,res)=>{
      const key=process.env.TELEGRAM_CRON_SECRET;
      if(!validSecret(key)||req.get('Authorization')!=='Bearer '+key) return res.sendStatus(403);
      await tick();
      res.json({ok:true});
    });
  }
  return {registerWebhook,migrate,paired,save,tick,incoming,routes,refresh};
}
module.exports={createService,progress,settings,dueSlots,reminder,validSecret};

