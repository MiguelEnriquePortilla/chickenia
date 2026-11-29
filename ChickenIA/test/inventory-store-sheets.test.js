'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {freshState}=require('../lib/inventory-domain');
const {repository}=require('../lib/inventory-store-sheets');
test('inventory Sheets store requires an explicit opening snapshot and saves audited operations exactly once',async()=>{
 const rows=[],locks=new Set();
 const call=async(path,body)=>{if(!body)return {values:rows};const names=body.requests.filter(x=>x.addNamedRange).map(x=>x.addNamedRange.namedRange.name);if(names.some(n=>locks.has(n)))throw Object.assign(Error('duplicate'),{http:400});names.forEach(n=>locks.add(n));for(const row of body.requests.find(x=>x.appendCells).appendCells.rows)rows.push(row.values.map(c=>c.userEnteredValue.stringValue));return {};};
 const repo=repository(call,{sheetId:77,tab:'Inventario prueba'}),actor={id:'nancy',name:'Nancy',role:'manager'};
 await assert.rejects(repo.snapshot(),{status:503});
 await repo.initialize({version:0,data:freshState()});
 const id=randomUUID(),command={id,version:0,type:'initial',location:'cedis',lines:[{item:'pollo-enhielado',qty:10}]};
 const result=await repo.execute(command,actor);assert.equal(result.version,1);
 assert.equal((await repo.snapshot()).data.balances['cedis:pollo-enhielado'],10000);
 assert.equal((await repo.execute(command,actor)).repeated,true);
 await assert.rejects(repo.execute({...command,lines:[{item:'pollo-enhielado',qty:5}]},actor),{status:409});
 assert.equal((await repo.history()).length,1);
});
test('large inventory records preserve unicode across chunks',async()=>{
 const rows=[];const call=async(path,body)=>{if(!body)return {values:rows};for(const row of body.requests.find(x=>x.appendCells).appendCells.rows)rows.push(row.values.map(c=>c.userEnteredValue.stringValue));return {};};
 const store=repository(call,{sheetId:77,tab:'Prueba'}),data=freshState();data.note='🍗'.repeat(17000);
 await store.initialize({version:4,data});assert.ok(rows.length>1);assert.equal((await store.snapshot()).data.note,data.note);
});
test('concurrent inventory captures do not overwrite each other',async()=>{
 const rows=[],locks=new Set();
 const call=async(path,body)=>{if(!body)return {values:rows.map(row=>[...row])};const names=body.requests.filter(x=>x.addNamedRange).map(x=>x.addNamedRange.namedRange.name);if(names.some(n=>locks.has(n)))throw Object.assign(Error('duplicate'),{http:400});names.forEach(n=>locks.add(n));for(const row of body.requests.find(x=>x.appendCells).appendCells.rows)rows.push(row.values.map(c=>c.userEnteredValue.stringValue));return {};};
 const repo=repository(call,{sheetId:77,tab:'Prueba'}),actor={id:'nancy',name:'Nancy',role:'manager'};await repo.initialize({version:0,data:freshState()});
 const command=()=>({id:randomUUID(),version:0,type:'initial',location:'cedis',lines:[{item:'pollo-enhielado',qty:10}]});
 const results=await Promise.allSettled([repo.execute(command(),actor),repo.execute(command(),actor)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.find(x=>x.status==='rejected').reason.status,409);assert.equal((await repo.history()).length,1);
});
