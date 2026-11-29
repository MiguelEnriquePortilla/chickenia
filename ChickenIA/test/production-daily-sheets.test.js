'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const production=require('../lib/production-daily');
const {createStore}=require('../lib/production-daily-sheets');
test('daily production saves drafts, prevents concurrent overwrite and preserves revisions',async()=>{
 const rows=[],locks=new Set();
 const call=async(path,body)=>{
  if(!body)return {values:rows};
  const names=body.requests.filter(r=>r.addNamedRange).map(r=>r.addNamedRange.namedRange.name);
  if(names.some(name=>locks.has(name)))throw Object.assign(Error('duplicate'),{http:400});
  names.forEach(name=>locks.add(name));
  rows.push(body.requests.find(r=>r.appendCells).appendCells.rows[0].values.map(x=>x.userEnteredValue.stringValue));
  return {};
 };
 const service=createStore(call,{sheetId:88,tab:'Prueba'}).service({environment:'production',business:'chicanito',canWrite:true,id:'nancy'});
 const first=await service.get('2026-11-28');assert.equal(first.revision,0);
 const saved=await service.save(first);assert.equal(saved.revision,1);assert.equal(rows.length,1);
 await assert.rejects(service.save(first),{status:409});
 const latest=await service.get(first.date);assert.equal(latest.revision,1);
 assert.deepEqual(latest.data,production.chickens(first.data));
 await service.save(latest);assert.equal(rows.length,2);
 await assert.rejects(service.save({...latest,revision:2,finalize:true}),/Faltan/);
});
test('production endpoint uses Sheets after cutover without touching Neon',async()=>{
 const auth=require('../lib/inventory-auth'),handler=require('../lib/daily-handler'),original=auth.authenticate;
 auth.authenticate=()=>({id:'nancy',name:'NANCY',role:'manager'});
 let calls=0;const sheets={service:()=>({get:async date=>({date,revision:1}),save:async body=>{calls++;return {date:body.date,revision:2};}})};
 const call=async(method,action,body)=>{let status,data;await handler({method,query:{action,mode:'production',date:'2026-11-29'},body,headers:{host:'test',origin:'https://test','content-type':'application/json'}},{setHeader(){},status(s){status=s;return this;},json(d){data=d;}},undefined,sheets);return {status,data};};
 try{assert.equal((await call('GET','daily-get')).status,200);assert.equal((await call('POST','daily-save',{mode:'production',date:'2026-11-29'})).status,200);assert.equal(calls,1);}finally{auth.authenticate=original;}
});
test('daily summary uses Sheets for new production',async()=>{
 const summary=require('../lib/daily-summary');let queried=false;
 const sql=()=>{queried=true;throw Error('Neon was accessed');};
 const data=production.blank();
 const result=await summary.snapshot(sql,'2026-11-29',{service:()=>({get:async()=>({revision:1,data,finalized:false})})});
 assert.equal(queried,false);assert.equal(result.production.revision,1);
});
test('KPI production source reads new dates from Sheets',async()=>{
 const production=require('../lib/production-daily'),data=production.blank();
 data.lines.find(line=>line.id==='rosti').done1=3;
 const sheet={service:()=>({get:async()=>({revision:2,finalized:false,data})})};
 const query=async()=>{throw Error('Neon was accessed');};
 const source=await require('../lib/supervision/kpi-store').store(query,sheet).sources('2026-11-29');
 assert.equal(source.productionRevision,2);assert.equal(source.products.find(x=>x.id==='rosti').produced,3);
});
