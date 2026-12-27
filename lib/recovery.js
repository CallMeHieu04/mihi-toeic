const crypto = require('node:crypto');

const digest = token => crypto.createHash('sha256').update(token).digest('hex');
const invalid = 'Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.';

async function issue(db, id) {
  const token = crypto.randomBytes(32).toString('hex');
  const result = await db.query(`INSERT INTO mihi_resets(user_id,digest) VALUES($1,$2)
    ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,issued=now()
    WHERE mihi_resets.issued < now() - interval '1 minute' RETURNING user_id`,[id,digest(token)]);
  return result.rows.length ? token : null;
}

function mailer() {
  const { RESEND_API_KEY, MIHI_MAIL_FROM, MIHI_PUBLIC_URL } = process.env;
  if (!RESEND_API_KEY || !MIHI_MAIL_FROM || !MIHI_PUBLIC_URL) return null;
  const testOnly=/@resend\.dev>?$/i.test(MIHI_MAIL_FROM.trim());
  const permitted=testOnly?process.env.MIHI_RESEND_TEST_EMAIL?.trim().toLowerCase():null;
  if(testOnly && !permitted) return null;
  let site;
  try { site = new URL(MIHI_PUBLIC_URL); } catch { return null; }
  if (site.protocol !== 'https:' && !(site.protocol==='http:' && ['localhost','127.0.0.1'].includes(site.hostname))) return null;
  const send=async (email, token) => {
    if(permitted && email.toLowerCase()!==permitted) return;
    const link = site.origin + '/#reset=' + token;
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { Authorization:'Bearer ' + RESEND_API_KEY, 'Content-Type':'application/json' },
      body: JSON.stringify({ from: MIHI_MAIL_FROM, to: [email], subject: 'MiHi TOEIC · Đặt lại mật khẩu',
        text: 'Mở liên kết sau trong 15 phút để đặt lại mật khẩu MiHi TOEIC.\n\n' + link +
          '\n\nLiên kết chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.' })
    });
    if (!result.ok) throw Error('Mail delivery failed');
  };
  send.testEmail=permitted;
  return send;
}

function routes(app, database, hashPassword, sessionFor, verifyPassword) {
  app.locals.sendRecovery = mailer();
  const limits = new Map();
  function allowed(ip) {
    const now = Date.now();
    if (limits.size >= 1000) for (const [key, bucket] of limits) if (bucket.end <= now) limits.delete(key);
    let b = limits.get(ip);
    if (!b || b.end <= now) {
      if (limits.size >= 10000) return false;
      b = { end: now + 600000, count: 0 };
      limits.set(ip,b);
    }
    return ++b.count <= 12;
  }
  app.get('/api/auth/recovery-options',async (req,res)=>{
    res.set('Cache-Control','no-store');
    const session=await sessionFor(req);
    const result={mail:!!app.locals.sendRecovery,testOnly:!!app.locals.sendRecovery?.testEmail};
    if(session) {
      const db=database();
      result.password=!!(await db.user(session.userId))?.passwordHash;
      result.backup=!!(await db.query('SELECT 1 FROM mihi_backup_codes WHERE user_id=$1',[session.userId])).rows.length;
    }
    res.json(result);
  });

  app.post('/api/auth/backup-code',async(req,res)=>{
    res.set('Cache-Control','no-store');
    const session=await sessionFor(req);
    if(!session) return res.status(401).json({error:'Vui lòng đăng nhập lại.'});
    if(!allowed(req.ip)) return res.status(429).json({error:'Hãy thử lại sau 10 phút.'});
    const code=crypto.randomBytes(16).toString('hex');
    const ok=await database().transaction(async tx=>{
      const {rows}=await tx.query('SELECT profile FROM mihi_users WHERE id=$1 FOR UPDATE',[session.userId]);
      const user=rows[0]?.profile;
      const password=req.body?.password;
      if(!user?.passwordHash || typeof password!=='string' || !verifyPassword(password,user.salt,user.passwordHash)) return false;
      await tx.query(`INSERT INTO mihi_backup_codes(user_id,digest) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest`,[session.userId,digest(code)]);
      return true;
    });
    if(!ok) return res.status(400).json({error:'Hãy kiểm tra mật khẩu hiện tại.'});
    res.json({code:code.match(/.{4}/g).join('-')});
  });

  app.post('/api/auth/forgot-password', async (req,res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!app.locals.sendRecovery) return res.status(503).json({ error:
      'Máy chủ chưa cấu hình gửi email. Hãy dùng Google nếu đã liên kết hoặc liên hệ quản trị viên.' });
    if (!allowed(req.ip)) return res.status(429).json({error:'Bạn đã yêu cầu nhiều lần. Vui lòng thử lại sau 10 phút.'});
    if (email.length > 254 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(email))
      return res.status(400).json({error:'Địa chỉ email chưa hợp lệ.'});
    res.json({ success:true });
    if (app.locals.sendRecovery.testEmail && app.locals.sendRecovery.testEmail!==email) return;
    // Stable response for registered and unregistered addresses.
    try {
      const db = database();
      const user = await db.find(null,email);
      if (!user?.passwordHash) return;
      const token = await issue(db,user.id);
      if (token) await app.locals.sendRecovery(email,token);
    } catch { console.error('Không gửi được email khôi phục MiHi. Kiểm tra cấu hình gửi thư.'); }
  });
  app.post('/api/auth/reset-password', async (req,res) => {
    const {token,newPassword,backup}=req.body||{};
    const useBackup=backup!==undefined;
    const key=useBackup?String(backup).toLowerCase().replace(/[-\s]/g,''):token;
    const fail=useBackup?'Mã dự phòng không hợp lệ hoặc đã được dùng.':invalid;
    if(useBackup && !allowed(req.ip)) return res.status(429).json({error:'Hãy thử lại sau 10 phút.'});
    if(typeof key!=='string'||!(useBackup?/^[a-f0-9]{32}$/:/^[a-f0-9]{64}$/).test(key))
      return res.status(400).json({error:fail});
    if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128)
      return res.status(400).json({error:'Mật khẩu mới cần từ 8 đến 128 ký tự.'});
    const ok = await database().transaction(async tx => {
      const table=useBackup?'mihi_backup_codes':'mihi_resets';
      const age=useBackup?'':" AND issued > now() - interval '15 minutes'";
      const args=[digest(key)];
      const {rows}=await tx.query(`SELECT user_id FROM ${table} WHERE digest=$1${age}`,args);
      if(!rows.length) return false;
      const id=rows[0].user_id;
      await tx.query('SELECT id FROM mihi_users WHERE id=$1 FOR UPDATE',[id]);
      const used=await tx.query(`DELETE FROM ${table} WHERE digest=$1${age} RETURNING user_id`,args);
      if(!used.rows.length) return false;
      await tx.query('DELETE FROM mihi_resets WHERE user_id=$1',[id]);
      await tx.query('DELETE FROM mihi_backup_codes WHERE user_id=$1',[id]);
      const {salt,hash} = hashPassword(newPassword);
      await tx.query('UPDATE mihi_users SET profile=profile || $2::jsonb WHERE id=$1',
        [id,JSON.stringify({salt,passwordHash:hash})]);
      await tx.query('DELETE FROM mihi_sessions WHERE user_id=$1',[id]);
      return true;
    });
    if (!ok) return res.status(400).json({error:fail});
    res.json({success:true});
  });
}

module.exports = { routes, issue, mailer };
