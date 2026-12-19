'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const paper=require('../lib/production-paper');
const {createStore}=require('../lib/production-paper-sheets');
test('paper production revisions are safe and retrievable',async()=>{
 const rows=[],locks=new Set();
 const call=async(path,body)=>{if(!body)return {values:rows};const names=body.requests.filter(r=>r.addNamedRange).map(r=>r.addNamedRange.namedRange.name);if(names.some(name=>locks.has(name)))throw Object.assign(Error('duplicate'),{http:400});names.forEach(name=>locks.add(name));rows.push(body.requests.find(r=>r.appendCells).appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue));return {};};
 const service=createStore(call,{sheetId:90,tab:'Prueba'});
 const draft=await service.get('2026-11-29');assert.equal(draft.revision,0);
 draft.lines[0].initial=8;const saved=await service.save(draft,'NANCY');assert.equal(saved.revision,1);
 await assert.rejects(service.save(draft,'ANA'),{status:409});
 const loaded=await service.get(draft.date);assert.equal(loaded.lines[0].initial,8);
 const updated=await service.save(loaded,'ANA');assert.equal(updated.revision,2);assert.equal(rows.length,2);
 const extra=paper.blank();extra[0].initial=61;await service.save({date:draft.date,revision:2,lines:extra},'ANA');
 assert.equal((await service.get(draft.date)).lines[0].initial,61);
});
test('paper endpoint uses Sheets for new dates',async()=>{
 const auth=require('../lib/inventory-auth'),handler=require('../lib/production-paper-handler'),original=auth.authenticate;
 auth.authenticate=()=>({id:'nancy',name:'NANCY',role:'manager'});
 const sheets={get:async date=>({date,revision:0}),save:async body=>({date:body.date,revision:1})};
 const call=async(method,action,body)=>{let status,data;await handler({method,query:{action,date:'2026-11-29'},body,headers:{host:'test',origin:'https://test','content-type':'application/json'}},{setHeader(){},status(s){status=s;return this;},json(d){data=d;}},undefined,sheets);return {status,data};};
 try{assert.equal((await call('GET','paper-get')).status,200);assert.equal((await call('POST','paper-save',{date:'2026-11-29'})).status,200);}finally{auth.authenticate=original;}
});
test('production source combines preserved earlier records and Sheets after cutover',async()=>{
 const {productionRows}=require('../lib/cedis-inventory');
 const queries=[];const query=async(sql,args)=>{queries.push(args);return [{date:'2026-11-28',data:['old']}];};
 query.paperStore={range:async(from,to)=>[{date:'2026-11-29',data:['new']}]};
 const rows=await productionRows(query,'2026-11-28','2026-11-30');
 assert.deepEqual(queries,[['2026-11-28','2026-11-28']]);assert.deepEqual(rows.map(row=>row.data),[['old'],['new']]);
});
test('the new production screen only accesses Sheets dates', async () => {
  const auth = require('../lib/inventory-auth');
  const handler = require('../lib/production-paper-handler');
  const original = auth.authenticate;
  auth.authenticate = () => ({ name: 'NANCY', role: 'manager' });
  try {
    const query = { action: 'paper-get', date: '2026-11-28', source: 'sheets' };
    let code;
    await handler({ method: 'GET', query }, {
      setHeader() {},
      status(status) { code = status; return this; },
      json() {}
    });
    assert.equal(code, 409);
  } finally {
    auth.authenticate = original;
  }
});
test('historical captures keep IDs, custom rows, zero and blanks across catalog expansion',async()=>{
 const date='2026-12-01';
 const added=['2-5','3-17','3-18','3-19','3-20','3-21'];
 const lines=paper.blank().filter(row=>!added.includes(row.id));
 assert.equal(lines.length,27);
 lines.find(row=>row.id==='3-16').initial=0;
 Object.assign(lines.find(row=>row.id==='other-1'),{name:'Extra',unit:'piezas',previous:2});
 const original=JSON.stringify({date,revision:1,lines});
 const rows=[[date,1,'','','',original]];
 const store=createStore(async(path,body)=>{
  if(!body)return {values:rows};
  rows.push(body.requests[1].appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue));
 },{sheetId:1,tab:'Local'});
 const draft=await store.get(date);
 assert.deepEqual(draft.lines.filter(row=>!added.includes(row.id)),lines);
 await assert.rejects(store.save({...draft,lines},'Local'),/Lista de productos/);
 for(const id of added){
  const row=draft.lines.find(row=>row.id===id);
  assert.deepEqual(row,{id,previous:null,initial:null,additional:null,closing:null});
  Object.assign(row,{previous:0,initial:0.125,closing:0});
 }
 await store.save(draft,'Local');
 assert.deepEqual((await store.get(date)).lines,draft.lines);
 assert.equal(rows[0][5],original);
});
