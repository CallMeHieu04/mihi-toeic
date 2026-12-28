const crypto = require('node:crypto');

const digest = token => crypto.createHash('sha256').update(token).digest('hex');
const invalid = 'Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.';

async function issue(db, id, force=false) {
  const token = crypto.randomBytes(32).toString('hex');
  const result = await db.query(`INSERT INTO mihi_resets(user_id,digest) VALUES($1,$2)
    ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,issued=now()
    WHERE $3::boolean OR mihi_resets.issued < now() - interval '1 minute' RETURNING user_id`,[id,digest(token),force]);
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
  const send=async (email, code) => {
    if(permitted && email.toLowerCase()!==permitted) return;
    if(!/^\d{6}$/.test(code)) throw Error('Invalid recovery code');
    const logo = new URL('/logo.jpg',site.origin).href;
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { Authorization:'Bearer ' + RESEND_API_KEY, 'Content-Type':'application/json' },
      body: JSON.stringify({ from: MIHI_MAIL_FROM, to: [email], subject: 'MiHi TOEIC · Mã xác nhận khôi phục mật khẩu',
        text: 'Mã xác nhận MiHi TOEIC của bạn là '+code+'.\n\nNhập mã trên website để đặt mật khẩu mới. Mã có hiệu lực 10 phút và dùng một lần. Không chia sẻ mã với người khác. Nếu không yêu cầu, hãy bỏ qua email này.',
        html: `<!doctype html><html lang="vi"><body style="margin:0;background:#f5f3fb;font-family:Arial,sans-serif;color:#24203f">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px">
        <table role="presentation" width="480" cellspacing="0" cellpadding="0" style="width:100%;max-width:480px;background:#ffffff;border:1px solid #e7e2f2;border-radius:24px"><tr><td style="padding:32px">
        <img src="${logo}" width="64" height="64" alt="Logo lục giác MiHi TOEIC" style="display:block;border:0;margin:0 0 16px">
        <p style="font-size:15px;font-weight:bold;color:#6d28d9;margin:0 0 24px">MiHi TOEIC</p>
        <h1 style="font-size:25px;line-height:1.3;margin:0 0 14px">Đặt lại mật khẩu</h1>
        <p style="font-size:15px;line-height:1.7;color:#625c78">Nhập mã dưới đây trên website để tiếp tục đặt mật khẩu mới.</p>
        <div style="background:#f3edff;border:1px solid #dfd0fc;border-radius:16px;text-align:center;padding:22px 10px;margin:24px 0;font-family:monospace;font-size:36px;font-weight:bold;letter-spacing:8px;color:#6d28d9">${code}</div>
        <p style="font-size:14px;line-height:1.7;color:#625c78">Mã có hiệu lực <strong>10 phút</strong> và chỉ dùng một lần. Không chia sẻ mã này với bất kỳ ai.</p>
        <hr style="border:0;border-top:1px solid #eee9f5;margin:24px 0">
        <p style="font-size:12px;line-height:1.7;color:#817a94;margin:0">Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này. Mật khẩu hiện tại của bạn vẫn được giữ nguyên.</p>
        </td></tr></table></td></tr></table></body></html>` })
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
    res.set('Cache-Control','no-store');
    const challenge=crypto.randomBytes(32).toString('hex');
    res.json({ success:true,challenge });
    if (app.locals.sendRecovery.testEmail && app.locals.sendRecovery.testEmail!==email) return;
    // Stable response for registered and unregistered addresses.
    try {
      const db = database();
      const user = await db.find(null,email);
      if (!user?.passwordHash) return;
      const code=String(crypto.randomInt(0,1000000)).padStart(6,'0');
      const hashed=crypto.scryptSync(code,challenge,32).toString('hex');
      const result=await db.query(`INSERT INTO mihi_reset_codes(user_id,challenge,digest) VALUES($1,$2,$3)
        ON CONFLICT(user_id) DO UPDATE SET challenge=excluded.challenge,digest=excluded.digest,issued=now(),attempts=0
        WHERE mihi_reset_codes.issued < now() - interval '1 minute' RETURNING user_id`,[user.id,challenge,hashed]);
      if(result.rows.length) await app.locals.sendRecovery(email,code);
    } catch { console.error('Không gửi được email khôi phục MiHi. Kiểm tra cấu hình gửi thư.'); }
  });
  app.post('/api/auth/verify-reset-code',async(req,res)=>{
    res.set('Cache-Control','no-store');
    if(!allowed(req.ip)) return res.status(429).json({error:'Bạn đã thử nhiều lần. Hãy thử lại sau 10 phút.'});
    const {challenge,code}=req.body||{};
    const fail=()=>res.status(400).json({error:'Mã không đúng, đã hết hạn hoặc đã dùng. Hãy kiểm tra lại hoặc gửi mã mới.'});
    if(typeof challenge!=='string'||!/^([a-f0-9]{64})$/.test(challenge)||typeof code!=='string'||!/^\d{6}$/.test(code)) return fail();
    const token=await database().transaction(async tx=>{
      const found=await tx.query('SELECT user_id FROM mihi_reset_codes WHERE challenge=$1',[challenge]);
      if(!found.rows.length) return null;
      const id=found.rows[0].user_id;
      await tx.query('SELECT id FROM mihi_users WHERE id=$1 FOR UPDATE',[id]);
      const {rows}=await tx.query(`SELECT digest FROM mihi_reset_codes WHERE user_id=$1 AND challenge=$2
        AND attempts<5 AND issued>now()-interval '10 minutes' FOR UPDATE`,[id,challenge]);
      if(!rows.length) return null;
      await tx.query('UPDATE mihi_reset_codes SET attempts=attempts+1 WHERE user_id=$1',[id]);
      const match=crypto.timingSafeEqual(Buffer.from(rows[0].digest,'hex'),crypto.scryptSync(code,challenge,32));
      if(!match) return null;
      await tx.query('DELETE FROM mihi_reset_codes WHERE user_id=$1',[id]);
      return issue(tx,id,true);
    });
    if(!token) return fail();
    res.json({token});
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
      await tx.query('DELETE FROM mihi_reset_codes WHERE user_id=$1',[id]);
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
