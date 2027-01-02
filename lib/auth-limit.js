const {createHash}=require('node:crypto');

// Keep bounded counters per instance. Shared networks get a larger budget.
function limiter(max, windowMs=600000) {
  const buckets=new Map();
  const take=key=>{
    const now=Date.now();
    if(buckets.size>=10000){
      for(const [k,v] of buckets) if(v.until<=now) buckets.delete(k);
      if(buckets.size>=10000&&!buckets.has(key)) return false;
    }
    let bucket=buckets.get(key);
    if(!bucket || bucket.until<=now){
      bucket={until:now+windowMs,count:0};
      buckets.set(key,bucket);
    }
    return ++bucket.count<=max;
  };
  take.clear=key=>buckets.delete(key);
  return take;
}
function protect(app){
  const network=limiter(150), register=limiter(50), attempts=limiter(10), mail=limiter(6);
  app.use('/api/auth',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.method!=='POST') return next();
    const route=req.path.toLowerCase().replace(/\/+$/,'');
    if(!['/register','/login','/change-password','/google','/forgot-password'].includes(route)) return next();
    const reject=()=>res.status(429).set('Retry-After','600').json({error:'Quá nhiều yêu cầu. Vui lòng thử lại sau 10 phút.'});
    if(!network(req.ip)) return reject();
    if(route==='/register' && !register(req.ip)) return reject();
    const key=String(req.body?.identifier||req.body?.email||'').trim().toLowerCase();
    const digest=createHash('sha256').update(key).digest('hex');
    if(route==='/login' || route==='/change-password'){
      const pair=req.ip+':'+(route==='/login'?digest:'cp');
      if(!attempts(pair)) return reject();
      res.once('finish',()=>{if(res.statusCode===200) attempts.clear(pair);});
    }
    if(route==='/forgot-password' && !mail(digest)) return reject();
    next();
  });
}
module.exports={protect,limiter};
