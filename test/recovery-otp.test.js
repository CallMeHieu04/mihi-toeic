const {test}=require('node:test'),assert=require('node:assert/strict'),express=require('express');
test('OTP expiry, resend, lockout and concurrent verification are enforced by PostgreSQL',async()=>{
 const db=await require('../lib/database').openDatabase(require('node:os').tmpdir(),null,true);
 const app=express();app.set('trust proxy',true);app.use(express.json());require('../lib/recovery').routes(app,()=>db,()=>({salt:'test',hash:'test'}),()=>null,()=>true);
 const server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port+'/api/auth/';
 const sent=[];app.locals.sendRecovery=async(email,code)=>sent.push({email,code});
 let source=0;
 // Different clients exercise the durable per-code lockout independently of IP limits.
 async function api(p,b){let r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'192.0.2.'+(++source)},body:JSON.stringify(b)});return {status:r.status,...await r.json()}}
 async function request(id){
  await db.addUser({id,username:id,email:id+'@example.test',passwordHash:'test'});
  const r=await api('forgot-password',{email:id+'@example.test'});
  for(let i=0;i<50&&!sent.some(s=>s.email===id+'@example.test');i++)await new Promise(r=>setTimeout(r,10));
  return {...r,code:sent.find(s=>s.email===id+'@example.test').code};
 }
 try{
 const a=await request('expiry');
 assert.match(a.code,/^[0-9]{6}$/);
 assert.notEqual((await db.query("SELECT digest FROM mihi_reset_codes WHERE user_id='expiry'")).rows[0].digest,a.code);
 await db.query("UPDATE mihi_reset_codes SET issued=now()-interval '11 minutes' WHERE user_id='expiry'");
 assert.equal((await api('verify-reset-code',a)).status,400);
 const b=await request('lockout'),bad=b.code==='000000'?'111111':'000000';
 for(let i=0;i<5;i++)assert.equal((await api('verify-reset-code',{challenge:b.challenge,code:bad})).status,400);
 assert.equal((await api('verify-reset-code',b)).status,400);
 const c=await request('resend');
 await db.query("UPDATE mihi_reset_codes SET issued=now()-interval '2 minutes' WHERE user_id='resend'");
 const fresh=await api('forgot-password',{email:'resend@example.test'});
 for(let i=0;i<50&&sent.filter(s=>s.email==='resend@example.test').length<2;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal((await api('verify-reset-code',c)).status,400);
 const d=await request('race');
 const results=await Promise.all([api('verify-reset-code',d),api('verify-reset-code',d)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
 assert.match(results.find(r=>r.status===200).token,/^[a-f0-9]{64}$/);
 }finally{await new Promise(r=>server.close(r));await db.close()}
});
