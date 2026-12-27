const test=require('node:test');
const assert=require('node:assert/strict');
const {configured,tutorReply}=require('../lib/tutor');
const env={GEMINI_API_KEY:'google-test',GROQ_API_KEY:'groq-test',OPENAI_API_KEY:'unused'};
const input={question:'She ___ every day. (A) work (B) works',turns:[]};
const success={ok:true,json:async()=>({choices:[{message:{content:'B. works'}}]})};

test('Free mode never falls back to paid OpenAI',()=>{
  assert.deepEqual(configured(env),['Gemini','Groq']);
  assert.deepEqual(configured({MIHI_TUTOR_MODE:'free',OPENAI_API_KEY:'unused'}),[]);
  assert.deepEqual(configured({GROQ_API_KEY:'key'}),['Groq']);
});

test('Gemini answers without contacting Groq',async t=>{
  const f=t.mock.method(global,'fetch',async()=>success);
  assert.equal((await tutorReply(input,configured(env),env)).provider,'Gemini');
  assert.equal(f.mock.callCount(),1);
});

test('Gemini quota sends the same exercise to Groq using separate keys',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async(url,opts)=>{
    calls.push([new URL(url).hostname,opts.headers.Authorization,JSON.parse(opts.body).messages.at(-1).content]);
    return calls.length===1?{ok:false,status:429}:success;
  });
  assert.deepEqual(await tutorReply(input,configured(env),env),{provider:'Groq',answer:'B. works'});
  const body=JSON.stringify({question:input.question});
  assert.deepEqual(calls,[['generativelanguage.googleapis.com','Bearer google-test',body],['api.groq.com','Bearer groq-test',body]]);
});

test('No retry after a content filter and no leaking raw network errors',async t=>{
  const f=t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({choices:[{finish_reason:'content_filter'}]})}));
  await assert.rejects(tutorReply(input,configured(env),env),/không thể/);
  assert.equal(f.mock.callCount(),1);
  f.mock.mockImplementation(async()=>{throw Error('secret')});
  await assert.rejects(tutorReply(input,configured(env),env),err=>!err.message.includes('secret')&&err.message.includes('tra cứu'));
});

test('Malformed structured coaching can retry on the next configured provider',async t=>{
  const valid={choices:[{message:{content:'{"meaning":"đặt","why":"động từ","example":"book a flight"}'}}]};
  const f=t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>valid}));
  f.mock.mockImplementationOnce(async()=>success);
  const {parse}=require('../lib/coach');
  const response=await tutorReply({...input,validate:text=>parse('word',text,{})},configured(env),env);
  assert.equal(response.provider,'Groq');
  assert.equal(parse('word',response.answer,{}).meaning,'đặt');
  assert.equal(f.mock.callCount(),2);
});
