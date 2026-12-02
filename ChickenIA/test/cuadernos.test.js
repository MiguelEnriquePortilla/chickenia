
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {scryptSync} = require('node:crypto');
const {createHandler,createStore} = require('../lib/supervision/cuadernos');
const catalog = require('../js/cuadernos-catalog');

test('Miguel direction password override preserves Lilian’s configured password', async t => {
  const salt = '0'.repeat(32);
  const hash = password => `scrypt$${salt}$${scryptSync(password,salt,64).toString('hex')}`;
  const lilian = {id:'lilian',name:'LILIAN',role:'manager'};
  const env = {
    INVENTORY_SESSION_SECRET:'test-session-secret-only'.repeat(2),
    INVENTORY_USERS_JSON:JSON.stringify([
      {...miguel,hash:hash('miguel-old-fixture')},
      {...lilian,hash:hash('lilian-fixture-password')}
    ]),
    MIGUEL_DIRECTION_PASSWORD_HASH:hash('miguel-new-fixture')
  };
  const previous = new Map(Object.keys(env).map(key => [key, process.env[key]]));
  previous.set('LILIAN_PAYROLL_PASSWORD_HASH',process.env.LILIAN_PAYROLL_PASSWORD_HASH);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env,env);
  delete process.env.LILIAN_PAYROLL_PASSWORD_HASH;
  const call = fakeSheets();
  const handle = createHandler({clock,storeFor:test=>createStore(call,test),authenticate:req=>req.user});
  const review = {action:'verify',area:'supervision',revision:0,operation:'check-rotation',data:{status:'verified'}};
  assert.equal((await request(handle,miguel,{...review,password:'miguel-old-fixture'})).code,403);
  assert.equal((await request(handle,lilian,{...review,password:'miguel-new-fixture'})).code,403);
  for (const [user,password] of [[miguel,'miguel-new-fixture'],[lilian,'lilian-fixture-password']]) {
    const result = await request(handle,user,{...review,password});
    assert.equal(result.code,409);
    assert.match(result.data.error,/Primero guarda la captura/);
  }
});

function fakeSheets({dropWrites = false} = {}) {
  let tab;
  const locks = new Set(), rows = [];
  const bad = () => Object.assign(new Error('Sheets HTTP 400'),{http:400});
  return async (path,body) => {
    if (path.startsWith('/values/')) {
      if (!tab) throw bad();
      return {values:rows};
    }
    if (path.startsWith('?')) return {sheets:tab ? [{properties:tab}] : []};
    for (const request of body.requests) {
      if (request.addSheet) {
        if (tab) throw bad();
        tab=request.addSheet.properties;
      }
      if (request.addNamedRange) {
        const name=request.addNamedRange.namedRange.name;
        if (locks.has(name)) throw bad();
        locks.add(name);
      }
      if (request.appendCells && !dropWrites) rows.push(request.appendCells.rows[0].values.map(cell=>cell.userEnteredValue.stringValue));
    }
    return {};
  };
}
const day = '2026-12-01';
const clock = () => new Date(day+'T16:00:00Z');
const headers = {host:'chicania.test',origin:'https://chicania.test','content-type':'application/json'};
const nancy = {id:'nancy',name:'NANCY',role:'manager'};
const miguel = {id:'miguel',name:'MIGUEL',role:'manager'};
function handler(call) {
  return createHandler({clock,storeFor:test=>createStore(call,test),authenticate:req=>req.user,
    authorizeDirection:(user,password)=>{
      if(user.id!=='miguel'||password!=='verified-for-test') throw Object.assign(Error('Dirección requerida.'),{status:403});
    }});
}
function request(handle, user, body, date=day, query={}) {
  const req = {method:body?'POST':'GET',headers,query:{date,...query},user,body:body?{date,...body}:undefined};
  const response = {code:0,setHeader(){},status(code){this.code=code;return this;},json(data){return {code:this.code,data};}};
  return handle(req,response);
}
test('nine notebooks, saved Sheets revisions, direction review and weekly agreement', async () => {
  const call = fakeSheets(), handle = handler(call);
  assert.equal(catalog.length,9);
  assert.equal((await request(handle,nancy)).data.revision,0);
  const order = {id:'pollos',area:'rosticero',title:'Pollo',quantity:4,unit:'pollos',due:'10:30'};
  const plan = {action:'plan',revision:0,operation:'plan-1',data:[order]};
  const first = await request(handle,nancy,plan);
  assert.equal(first.code,200);
  assert.equal(first.data.receipt.operation,'plan-1');
  assert.equal(first.data.receipt.sheet,'Cuadernos diarios');
  assert.equal((await request(handler(call),nancy,plan)).data.revision,1);
  const capture = {action:'capture',area:'rosticero',revision:1,operation:'captura-1',
    data:{person:'Operador de prueba',checked:['1-1'],fields:{},results:{pollos:{quantity:3,at:'10:30'}}}};
  assert.equal((await request(handle,nancy,capture)).code,200);
  assert.equal((await request(handler(call),nancy)).data.captures.rosticero.data.results.pollos.quantity,3);
  assert.equal((await request(handle,nancy,{...plan,operation:'plan-2',revision:2,data:[{...order,due:'11:00'}]})).code,409);
  const supervisor = {action:'capture',area:'supervision',revision:2,operation:'super-1',
    data:{person:'Nancy',checked:[],fields:{followup:'Turno revisado'},results:{}}};
  assert.equal((await request(handle,nancy,supervisor)).code,200);
  const verify = {action:'verify',area:'supervision',revision:3,operation:'verify-1',data:{status:'verified'}};
  assert.equal((await request(handle,nancy,verify)).code,403);
  assert.equal((await request(handle,miguel,{...verify,password:'verified-for-test'})).code,200);
  assert.equal((await request(handle,miguel,{action:'agreement',area:'supervision',revision:4,operation:'agreement-1',
    data:{agreement:'Avisar antes de agotar el producto.'},password:'verified-for-test'})).code,200);
  const reopened = (await request(handler(call),nancy)).data;
  assert.equal(reopened.reviews.supervision.actor,'MIGUEL');
  assert.equal(reopened.agreements.supervision.data.agreement,'Avisar antes de agotar el producto.');
  assert.equal(reopened.week,'2026-11-30');
  assert.equal((await request(handle,nancy,{...capture,operation:'stale',revision:1})).code,409);
});

test('first weekly report starts Wednesday and is printable after its Sunday close', () => {
  const {weeklyReport} = require('../lib/supervision/cuadernos');
  const capture = (date, person, revision) => ({
    date,revision,action:'capture',area:'cocina',actor:'NANCY',at:date+'T16:00:00Z',
    data:{person,checked:['1-1'],fields:{},results:{}}
  });
  const events = [
    capture('2026-12-01','Fuera del corte',1),
    capture('2026-12-02','Ana',1),
    capture('2026-12-04','ANA',1),
    capture('2026-12-06','Otra persona',1),
    {date:'2026-12-02',revision:2,action:'verify',area:'cocina',actor:'NANCY',
      at:'2026-12-02T17:00:00Z',data:{status:'verified',note:''}},
    {date:'2026-12-07',week:'2026-11-30',revision:1,action:'agreement',area:'cocina',
      actor:'NANCY',at:'2026-12-07T18:00:00Z',data:{agreement:'Preparar insumos de la primera tanda.'}}
  ];
  assert.throws(() => weeklyReport(events,'2026-12-06','2026-12-06'),{status:409});
  const report = weeklyReport(events,'2026-12-06','2026-12-07');
  assert.equal(report.from,'2026-12-02');
  assert.equal(report.to,'2026-12-06');
  assert.equal(report.delivery,'2026-12-07');
  assert.equal(report.dates.length,5);
  const cocina=report.areas.find(area=>area.code==='cocina');
  assert.deepEqual(cocina.people.map(person=>[person.name,person.days.length]),[['Ana',2],['Otra persona',1]]);
  assert.equal(cocina.people[0].days[0].review.data.status,'verified');
  assert.equal(cocina.agreement.data.agreement,'Preparar insumos de la primera tanda.');
});

test('a Sheets write acknowledgment without a readback never returns success', async () => {
  const call = fakeSheets({dropWrites:true});
  const handle = handler(call);
  const plan = {action:'plan',revision:0,operation:'missing-write',data:[],test:'1'};
  assert.equal((await request(handle,miguel,plan)).code,409);
  const unconfirmed = await request(handle,miguel,plan,day,{test:'1'});
  assert.equal(unconfirmed.code,503);
  assert.match(unconfirmed.data.error,/todavía no devuelve este registro/);
  assert.equal((await request(handler(call),miguel,null,day,{test:'1'})).data.revision,0);
});
test('successful retries return the original receipt in the same test partition', async () => {
  const call = fakeSheets(), handle = handler(call);
  const plan = {action:'plan',revision:0,operation:'same-operation',data:[],test:'1'};
  const original = await request(handle,miguel,plan,day,{test:'1'});
  const retry = await request(handler(call),miguel,plan,day,{test:'1'});
  assert.equal(retry.code,200);
  assert.deepEqual(retry.data.receipt,original.data.receipt);
  assert.equal(retry.data.receipt.mode,'test');
  assert.equal(retry.data.receipt.sheet,'Prueba cuadernos diarios');
  assert.equal(retry.data.revision,1);
});

test('Supervisión keeps a weekly target and sums the latest daily sale once per date', async () => {
  const call = fakeSheets(), handle = handler(call);
  const sell = {id:'ventas-supervision',area:'supervision',quantity:1000,unit:'MXN',due:'21:00'};
  const plan = {action:'plan',revision:0,operation:'daily-sale',data:[sell]};
  const savedPlan = await request(handle,nancy,plan);
  assert.equal(savedPlan.data.goals[0].title,'Venta total del día');
  const weekly = await request(handle,nancy,{action:'sales-week',area:'supervision',revision:1,
    operation:'weekly-sales-goal',data:{quantity:5000}});
  assert.equal(weekly.data.salesWeek.target,5000);
  for (const [revision, quantity] of [[2,400.15],[3,450.25]]) {
    const result = await request(handle,nancy,{action:'capture',area:'supervision',revision,
      operation:'sale-'+revision,data:{person:'Nancy',checked:[],fields:{},
        results:{'ventas-supervision':{quantity,at:'20:50'}}}});
    assert.equal(result.code,200);
  }
  const state = (await request(handler(call),nancy)).data;
  assert.equal(state.salesWeek.total,450.25);
  assert.equal(state.salesWeek.days.length,1);
  assert.equal(state.salesWeek.target,5000);
  const days = [
    {date:'2026-12-01',revision:1,action:'sales-week',data:{quantity:5000}},
    {date:'2026-12-02',revision:1,action:'capture',area:'supervision',data:{results:{'ventas-supervision':{quantity:300.10,at:'20:45'}}}},
    {date:'2026-12-03',revision:1,action:'capture',area:'supervision',data:{results:{'ventas-supervision':{quantity:100.20,at:'20:50'}}}},
    {date:'2026-12-03',revision:2,action:'capture',area:'supervision',data:{results:{'ventas-supervision':{quantity:101.25,at:'20:55'}}}}
  ];
  const {makeView} = require('../lib/supervision/cuadernos');
  assert.equal(makeView(days,'2026-12-03').salesWeek.total,401.35);
});

test('Dirección can save without a password only in the Miguel test partition', async () => {
  const call = fakeSheets(), handle = handler(call), query = {test:'1'};
  const capture = {action:'capture',area:'supervision',test:'1',revision:0,operation:'test-supervision',
    data:{person:'Nancy de prueba',checked:[],fields:{},results:{}}};
  assert.equal((await request(handle,nancy,capture,day,query)).code,403);
  assert.equal((await request(handle,miguel,capture,day,query)).data.directionPasswordRequired,false);
  const review = {action:'verify',area:'supervision',test:'1',revision:1,operation:'test-review',data:{status:'verified'}};
  assert.equal((await request(handle,miguel,review)).code,409);
  const verified = await request(handle,miguel,review,day,query);
  assert.equal(verified.data.receipt.mode,'test');
  assert.equal(verified.data.reviews.supervision.data.status,'verified');
  const saved = await request(handle,miguel,{action:'agreement',area:'supervision',test:'1',revision:2,operation:'test-direction-agreement',data:{agreement:'Acuerdo de prueba.'}},day,query);
  assert.equal(saved.data.receipt.mode,'test');
  const reread = (await request(handler(call),miguel,null,day,query)).data;
  assert.equal(reread.reviews.supervision.actor,'MIGUEL');
  assert.equal(reread.agreements.supervision.data.agreement,'Acuerdo de prueba.');
});
