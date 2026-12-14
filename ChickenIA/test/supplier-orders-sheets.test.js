'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createStore } = require('../lib/supplier-orders-sheets');

test('saves a supplier list once, reads its products and rejects items from another supplier', async () => {
  const rows = [];
  const locks = new Set();
  const store = createStore(async (path, body) => {
    if (!body) return { values: rows.slice() };
    const [lock, append] = body.requests;
    assert.equal(append.appendCells.sheetId, 2602);
    const name = lock.addNamedRange.namedRange.name;
    if (locks.has(name)) throw Object.assign(new Error('Duplicate lock'), { http: 400 });
    locks.add(name);
    rows.push(append.appendCells.rows[0].values.map(cell => cell.userEnteredValue.stringValue));
  }, { test: true });
  const user = { id: 'nancy', name: 'NANCY' };
  const date = '2026-11-29';
  const command = {
    supplier: 'CENTRAL DE ABASTOS', requestId: randomUUID(), note: 'Lista de prueba',
    lines: [{ id: 'CENTRAL DE ABASTOS:4', qty: 2.5 }],
  };
  const saves = await Promise.all([store.handle(date, user, command), store.handle(date, user, command)]);
  assert.deepEqual(saves[0], saves[1]);
  assert.equal(rows.length, 1);
  const reopened = (await store.handle(date, user)).orders[0];
  assert.deepEqual(reopened.lines[0], { id: 'CENTRAL DE ABASTOS:4', name: 'Zanahoria', qty: 2.5, unit: 'kg' });
  assert.equal(reopened.note, command.note);
  assert.equal(reopened.actor, user.name);
  assert.equal(reopened.userId, undefined);
  await assert.rejects(store.handle(date, user, { ...command, note: 'Otra nota' }), { status: 409 });
  await assert.rejects(store.handle(date, user, { ...command, requestId: randomUUID(), supplier: 'SAMS' }), { status: 400 });
  assert.equal(rows.length, 1);
});

test('supplier lists cannot receive or correct inventory via the API',async()=>{
 const auth=require('../lib/inventory-auth');
 const original={settings:auth.settings,authenticate:auth.authenticate};
 auth.settings=()=>({});
 auth.authenticate=()=>({role:'manager',name:'MIGUEL'});
 let writes=0;
 const handler=require('../api/inventory').createHandler(undefined,undefined,undefined,undefined,undefined,
   ()=>({handle:async()=>{writes++;return {orders:[]};}}));
 async function post(body){
  let status;
  await handler({method:'POST',headers:{host:'example.test',origin:'https://example.test','content-type':'application/json'},
    query:{action:'supplier-orders'},body},{status(code){status=code;return this;},json(){},setHeader(){}});
  return status;
 }
 try {
  assert.equal(await post({received:true}),409);
  assert.equal(await post({correction:{id:'old'}}),409);
  assert.equal(writes,0);
  assert.equal(await post({received:false}),200);
  assert.equal(writes,1);
 }finally{Object.assign(auth,original);}
});
