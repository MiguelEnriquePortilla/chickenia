'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const handler=require('../api/inventory');
const auth=require('../lib/inventory-auth');
process.env.INVENTORY_SESSION_SECRET=require('crypto').randomBytes(32).toString('hex');
const key=process.env.FUDI_REPORT_KEY||require('crypto').randomBytes(32).toString('base64');
const productionKey=!!process.env.FUDI_REPORT_KEY;
process.env.FUDI_REPORT_KEY=key;
function run(method,access,cookie='',view='home'){
  const req={method,query:{action:'intelligence',view},headers:{cookie,'content-type':'application/json'},body:{access}};
  const res={headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},json(body){this.body=body;return this}};
  return handler(req,res);
}
test('report uses the existing inventory session',async()=>{
  assert.equal((await run('GET')).code,401);
  const {token}=await auth.login({body:{username:'nancy'}});
  const cookie='chickenia_inventory='+token;
  assert.equal((await run('GET',null,cookie+'0')).code,401);
  for(const view of ['brief','home','lab']){
    const response=await run('GET',null,cookie,view);
    assert.equal(response.code,productionKey?200:503);
    assert.match(response.headers['Cache-Control'],/no-store/);
    if(productionKey){
      if(view==='home')assert.equal(response.body.questions.length,6);
      if(view==='lab')assert.equal(Object.keys(response.body.days).length,183);
      if(view==='brief')assert.equal(response.body.target,day);
    }
  }
});

const day=require('../lib/inventory-domain').today(new Date());
const offset=n=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const sample={through:offset(-2),rows:Array.from({length:63},(_,i)=>[offset(i-64),100,100000]),forecasts:[[day,115,120000]]};
const engine=require('../lib/daily-forecast');
engine.latest=async()=>sample;
engine.history=async()=>[{packet:sample,stamp:new Date()}];
test('daily model and weekday fallback',()=>{
  assert.equal(engine.daily(sample,day).tickets,115);
  assert.equal(engine.daily(sample,offset(1)).model,'FI-001');
  assert.throws(()=>engine.checked({payload:'{}',signature:'bad'},day));
});
