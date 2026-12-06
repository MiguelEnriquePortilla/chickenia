'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calculate,closing}=require('../js/rastro-cuaderno');
const {createStore,week,validate}=require('../lib/rastro-cuaderno');
const date='2026-11-30', today='2026-12-06';
test('semana natural, año nuevo y fechas inválidas',()=>{
  assert.equal(week(today),date);
  assert.equal(week('2027-01-01'),'2026-12-28');
  assert.throws(()=>week('2026-11-31'));
});
test('saldo del lunes pasa al martes cuando hay cantidades de ambos turnos',()=>{
  assert.deepEqual(calculate({previous:120,incoming:0,morning:30,noon:0},null),{previous:120,total:30,balance:90});
  assert.deepEqual(calculate({previous:null,incoming:55,morning:25,noon:0},90),{previous:90,total:25,balance:120});
});
test('suma ambos turnos; preserva kilos, piezas sueltas y faltantes',()=>{
  assert.equal(calculate({previous:75,incoming:2,morning:15,noon:5},null).balance,57);
  assert.equal(calculate({previous:1.111,incoming:5.522,morning:2.5,noon:2.4},null).balance,1.733);
  assert.equal(calculate({previous:75,incoming:0,morning:15,noon:null},null).balance,null);
  assert.equal(closing([{product:'merpol',date,previous:120,incoming:0,morning:30,noon:0},{product:'merpol',date:'2026-12-02',incoming:0,morning:0,noon:0}],'merpol'),null);
  assert.equal(validate([{product:'bachoco',date,loose:0}],date,today)[0].loose,0);
  assert.throws(()=>validate([{product:'cpik',date,loose:1}],date,today));
});
test('valida unicidad, precisión, ámbito y no inventa filas vacías',()=>{
  assert.throws(()=>validate([{product:'merpol',date},{product:'merpol',date}],date,today));
  assert.throws(()=>validate([{product:'cpik',date,incoming:4.7381}],date,today));
  assert.throws(()=>validate([{product:'cpik',date:'2026-12-07',incoming:4}],date,today));
  assert.deepEqual(validate([{product:'cpik',date}],date,today),[]);
});
test('cuaderno aislado: lectura sin crear, primera carga, relectura, retry y bloqueo de revisión',async()=>{
  let exists=false, values=[];
  const call=async(path,body)=>{
    if(path.startsWith('?'))return {sheets:exists?[{properties:{title:'Cuaderno semanal de Rastro',sheetId:2618}}]:[]};
    if(path.startsWith('/values/'))return {values};
    if(body.requests[0].addSheet){exists=true;return {};}
    values.push(body.requests.at(-1).appendCells.rows[0].values.map(x=>x.userEnteredValue.stringValue));
    return {};
  };
  const store=createStore(call), user={name:'ENSAYO'};
  assert.equal((await store.handle(date,user,undefined,today)).revision,0);
  assert.equal(exists,false);
  const body={revision:0,requestId:'26d3b0ca-ec22-4d4a-bb61-000000000000',rows:[{product:'cpik',date,noon:0}]};
  assert.equal((await store.handle(date,user,body,today)).revision,1);
  assert.equal((await store.handle(date,user,body,today)).revision,1);
  assert.equal(values.length,1);
  const got=await store.handle(date,user,undefined,today);
  assert.equal(got.rows[0].noon,0);
  assert.equal(got.rows[0].morning,null);
  await assert.rejects(store.handle(date,user,{...body,requestId:'26d3b0ca-ec22-4d4a-bb61-000000000001'},today),{status:409});
});
