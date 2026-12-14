'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createStore}=require('../lib/protein-orders-sheets');
test('saves and corrects protein orders and handles retries',async()=>{
 const rows=[],locks=new Set();
 const call=async(path,body)=>{
  if(!body)return {values:rows};
  const names=body.requests.filter(x=>x.addNamedRange).map(x=>x.addNamedRange.namedRange.name);
  if(names.some(name=>locks.has(name)))throw Object.assign(Error('duplicate'),{http:400});
  names.forEach(name=>locks.add(name));
  const cells=body.requests.find(x=>x.appendCells).appendCells.rows[0].values;
  rows.push(cells.map(cell=>cell.userEnteredValue.stringValue));return {};
 };
 const store=createStore(call),user={name:'NANCY'};
 const a={action:'request-delivered',requestId:'c95aa5c9-1fbb-4b14-9a06-d592ab7f6f65',lines:[{id:'MERPOL:0',qty:20}]};
 let result=await store.save(a,user,'2026-11-28');
 assert.equal(result.orders[0].actual['MERPOL:0'],20);
 await store.save(a,user,'2026-11-28');assert.equal(rows.length,1);
 const order=result.orders[0];
 const {inventoryBalance, movementLog, branchHistory}=require('../lib/physical-inventory-sheets');
 const balance=entries=>inventoryBalance('cedis',null,result.orders,order.date,[],entries).lines[0].qty;
 const branch=()=>branchHistory(order.date,movementLog('sucursal',order.date,[{id:'MERPOL:0'}],result.orders,[],[],result.adjustments))[0].lines[0].qty;
 assert.equal(balance([]),-20);
 assert.equal(branch(),20);
 assert.equal(balance([{id:'MERPOL:0',qty:30,date:order.date,at:new Date(Date.parse(order.movementAt)+1000).toISOString()}]),10);
 result=await store.save({action:'amend-quantity',requestId:'b7d707b7-1fbb-4b14-9a06-d592ab7f6f65',orderId:order.id,revision:order.revision,lines:[{id:'MERPOL:0',qty:18}],note:'Conteo corregido'},user,'2026-11-28');
 assert.equal(balance([]),-18);assert.equal(branch(),18);
 assert.equal(result.orders[0].actual['MERPOL:0'],18);assert.equal(result.adjustments[0].before,20);
 await assert.rejects(store.save({action:'amend-quantity',requestId:'8b9ee1b1-1fbb-4b14-9a06-d592ab7f6f65',orderId:order.id,revision:1,lines:[{id:'MERPOL:0',qty:17}],note:'corregir'},user,'2026-11-28'),{status:409});
});
test('API routes protein orders and amendments to Sheets without passing commands to Neon',async()=>{
 const auth=require('../lib/inventory-auth'),cedis=require('../lib/cedis-inventory');
 const originalAuth=auth.authenticate,originalSettings=auth.settings,originalRun=cedis.run;
 auth.settings=()=>({});auth.authenticate=()=>({name:'NANCY',role:'manager'});
 const calls=[];cedis.run=async(query,user,body)=>{calls.push(body);return {orders:[],adjustments:[]};};
 const stored=[];const sheet={save:async(body)=>{stored.push(body);return {orders:[],adjustments:[]};},load:async()=>({orders:[],adjustments:[]})};
 const handler=require('../api/inventory').createHandler(()=>{},()=>{},sheet);
 const call=async body=>{const req={method:'POST',query:{action:'cedis'},body,headers:{'content-type':'application/json',host:'localhost'}};let status,data;await handler(req,{setHeader(){},status(s){status=s;return this;},json(d){data=d;return this;}});return {status,data};};
 try{
  assert.equal((await call({action:'request-delivered',lines:[{id:'MERPOL:0',qty:5}]})).status,200);
  assert.equal((await call({action:'amend-quantity',proteinRevision:1,lines:[{id:'MERPOL:0',qty:3}]})).status,200);
  assert.equal(stored.length,2);assert.deepEqual(calls,[]);
  assert.equal((await call({action:'request-delivered',lines:[{id:'MERPOL:0',qty:5},{id:'vegetable',qty:1}]})).status,400);
  assert.equal(stored.length,2);
 }finally{auth.authenticate=originalAuth;auth.settings=originalSettings;cedis.run=originalRun;}
});
test('test records use the isolated test tab',async()=>{
 let batch;const store=createStore(async(path,body)=>{if(body){batch=body;return {}; }return {values:[]};},{test:true});
 await store.save({action:'request-delivered',requestId:'ad1b9e4c-9fda-4a92-ac7a-9698488dc882',lines:[{id:'MERPOL:1',qty:1}]},{name:'MIGUEL'},'2026-11-28');
 assert.equal(batch.requests.find(x=>x.appendCells).appendCells.sheetId,2602);
 assert.match(batch.requests[0].addNamedRange.namedRange.name,/^chickenia_test_protein_/);
});
test('vegetable orders and corrections stay separate from proteins',async()=>{
 const rows=[],locks=new Set();let sheetId;
 const call=async(path,body)=>{
  if(!body)return {values:rows};
  const names=body.requests.filter(x=>x.addNamedRange).map(x=>x.addNamedRange.namedRange.name);
  if(names.some(name=>locks.has(name)))throw Object.assign(Error('duplicate'),{http:400});
  names.forEach(name=>locks.add(name));let append=body.requests.find(x=>x.appendCells).appendCells;sheetId=append.sheetId;
  rows.push(append.rows[0].values.map(cell=>cell.userEnteredValue.stringValue));return {};
 };
 const store=createStore(call,{kind:'vegetables'}),user={name:'NANCY'};
 const body={action:'request-delivered',requestId:'3bc15792-17f1-41fa-a6c2-a43c06389284',lines:[{id:'CENTRAL DE ABASTOS:4',qty:8},{id:'CENTRAL DE ABASTOS:0',qty:2}]};
 let result=await store.save(body,user,'2026-11-28');assert.equal(sheetId,2604);assert.equal(result.orders[0].actual['CENTRAL DE ABASTOS:4'],8);
 await store.save(body,user,'2026-11-28');assert.equal(rows.length,1);
 const newItems = ['arroz', 'sal', 'harina', 'leche', 'salsa-de-soya', 'jabon']
   .map(name => ({ id: 'cedis:' + name, qty: 1.5 }));
 const added = await store.save({
   action: 'request-delivered', requestId: '332cba29-2dfb-4b68-84e7-44cf91a7c7a2', lines: newItems,
 }, user, '2026-11-28');
 assert.deepEqual(added.orders[0].actual, Object.fromEntries(newItems.map(({id,qty}) => [id,qty])));
 let order=result.orders[0];result=await store.save({action:'amend-quantity',requestId:'f6f2a127-4bc2-49bb-b61b-dc9dcce6a5c4',orderId:order.id,revision:1,lines:[{id:'CENTRAL DE ABASTOS:4',qty:6.5}],note:'Correccion'},user,'2026-11-28');
 assert.equal(result.orders.find(item => item.id === order.id).actual['CENTRAL DE ABASTOS:4'],6.5);assert.equal(result.adjustments[0].before,8);
 await assert.rejects(store.save({...body,requestId:'56334647-0842-4140-bc6d-0b5f3478b0aa',lines:[{id:'MERPOL:0',qty:1}]},user,'2026-11-28'),{status:400});
});
test('vegetable API routes new orders and corrections without Neon',async()=>{
 const auth=require('../lib/inventory-auth'),cedis=require('../lib/cedis-inventory');
 const originalAuth=auth.authenticate,originalSettings=auth.settings,originalRun=cedis.run;
 auth.settings=()=>({});auth.authenticate=()=>({name:'NANCY',role:'manager'});
 cedis.run=async()=>{throw Error('Neon was accessed');};
 const saved=[];const sheet={save:async body=>{saved.push(body);return {orders:[],adjustments:[]};},load:async()=>({orders:[],adjustments:[]})};
 const handler=require('../api/inventory').createHandler(()=>{},()=>{throw Error('Neon was accessed');},sheet,sheet);
 const call=async(method,action,body)=>{let status,data;await handler({method,query:{action},body,headers:{'content-type':'application/json',host:'localhost'}},{setHeader(){},status(s){status=s;return this;},json(d){data=d;return this;}});return {status,data};};
 try{
  let view=await call('GET','cedis-vegetables');assert.equal(view.status,200);assert.ok(view.data.catalog.find(x=>x.id==='CENTRAL DE ABASTOS:4'));
  assert.equal((await call('POST','cedis',{action:'request-delivered',lines:[{id:'CENTRAL DE ABASTOS:4',qty:5}]})).status,200);
  assert.equal((await call('POST','cedis',{action:'amend-quantity',proteinRevision:1,lines:[{id:'CENTRAL DE ABASTOS:4',qty:3}]})).status,200);
  assert.equal(saved.length,2);
  assert.equal((await call('POST','cedis',{action:'request-delivered',lines:[{id:'MERPOL:0',qty:1},{id:'CENTRAL DE ABASTOS:4',qty:3}]})).status,400);
 }finally{auth.authenticate=originalAuth;auth.settings=originalSettings;cedis.run=originalRun;}
});
