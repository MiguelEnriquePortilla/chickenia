'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createStore } = require('../lib/physical-inventory-sheets');

test('CEDIS protein balance subtracts corrected orders after the original count and leaves uncounted items unknown', () => {
  const { inventoryBalance } = require('../lib/physical-inventory-sheets');
  const count = {
    date: '2026-11-30', countedAt: '2026-11-30T12:53:18Z', at: '2026-11-30T22:00:00Z',
    lines: [{ id: 'MERPOL:0', qty: 346 }, { id: 'MERPOL:1', qty: 115 }],
  };
  const orders = [
    { receivedAtCapture: true, movementAt: '2026-11-30T11:00:00Z', actual: { 'MERPOL:0': 20 } },
    { receivedAtCapture: true, movementAt: '2026-11-30T19:34:28Z', actual: { 'MERPOL:0': 100, 'MERPOL:1': 60 } },
    { receivedAtCapture: true, movementAt: '2026-11-30T21:21:11Z', actual: { 'CPIK:0': 3.2 } },
    { receivedAtCapture: false, movementAt: '2026-11-30T21:21:11Z', actual: { 'MERPOL:1': 10 } },
  ];
  const balance = inventoryBalance('cedis', count, orders);
  assert.equal(balance.countedAt, count.countedAt);
  assert.deepEqual(balance.lines, [
    { id: 'MERPOL:0', qty: 246, counted: 346, sent: 100 },
    { id: 'MERPOL:1', qty: 55, counted: 115, sent: 60 },
  ]);
  assert.equal(inventoryBalance('sucursal', null, orders), null);
  const branch = { ...count, lines: [{ id: 'MERPOL:0', qty: 80 }, { id: 'MERPOL:1', qty: 45 }] };
  const received = inventoryBalance('sucursal', branch, orders);
  assert.deepEqual(received.lines, [
    { id: 'MERPOL:0', qty: 180, counted: 80, received: 100 },
    { id: 'MERPOL:1', qty: 105, counted: 45, received: 60 },
  ]);
});

const user = { id: 'nancy', name: 'NANCY', role: 'manager' };
const day = '2026-11-29';
const id = 'CENTRAL DE ABASTOS:4';

function fakeSheet() {
  const rows = [];
  const locks = new Set();
  async function call(path, body) {
    if (!body) {
      assert.match(decodeURIComponent(path), /Prueba inventario físico/);
      return { values: rows.slice() };
    }
    const names = body.requests.filter(request => request.addNamedRange).map(request => request.addNamedRange.namedRange.name);
    if (names.some(name => locks.has(name))) throw Object.assign(new Error('Duplicate lock'), { http: 400 });
    names.forEach(name => locks.add(name));
    const append = body.requests.find(request => request.appendCells).appendCells;
    assert.equal(append.sheetId, 2610);
    rows.push(append.rows[0].values.map(cell => cell.userEnteredValue.stringValue));
    return {};
  }
  return { rows, store: createStore(call, { test: true }) };
}

test('independent CEDIS entries are audited, idempotent and isolated from counts and other warehouses', async () => {
  const { rows, store } = fakeSheet();
  const { inventoryBalance } = require('../lib/physical-inventory-sheets');
  const args = ['cedis', 'vegetales', day, user];
  const command = { action: 'add-entry', requestId: randomUUID(), id, qty: 2.5, note: 'Entrada de prueba' };

  const initial = await store.handle(...args, {
    date: day, revision: 0, requestId: randomUUID(), lines: [{ id, qty: 10 }],
  });
  const original = rows[0][6];
  await assert.rejects(store.handle(...args, { ...command, note: ' ' }), /motivo/);
  await assert.rejects(store.handle(...args, { ...command, id: 'MERPOL:0' }), /producto/);
  assert.equal((await store.handle('sucursal', 'vegetales', day, user)).entries.length, 0);
  const [result] = await Promise.all([store.handle(...args, command), store.handle(...args, command)]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][6], original);
  assert.deepEqual(result.counts, initial.counts);
  const [entry] = result.entries;
  assert.equal(entry.actor, 'NANCY');
  assert.equal(entry.note, command.note);
  assert.equal(entry.qty, 2.5);
  assert.deepEqual((await store.handle('cedis', 'proteinas', day, user)).entries, []);
  await assert.rejects(store.handle(...args, { ...command, qty: 3 }), { status: 409 });
  const count = { ...result.counts[0], countedAt: new Date(Date.parse(entry.at) - 1).toISOString() };
  assert.equal(inventoryBalance('cedis', count, [], day, [], result.entries).lines[0].qty, 12.5);
  assert.equal(inventoryBalance('sucursal', count, [], day, [], result.entries).lines[0].qty, 10);
  const subsequent = { ...count, countedAt: new Date(Date.parse(entry.at) + 1).toISOString() };
  assert.equal(inventoryBalance('cedis', subsequent, [], day, [], result.entries).lines[0].qty, 10);
});

test('counts preserve zero, isolate warehouse and category, and correct only recent records', async () => {
  const { rows, store } = fakeSheet();
  const capture = { date: day, revision: 0, requestId: randomUUID(), lines: [{ id, qty: 0 }] };
  await store.handle('cedis', 'vegetales', day, user, capture);
  assert.equal((await store.handle('cedis', 'vegetales', day, user, capture)).counts[0].lines[0].qty, 0);
  assert.equal(rows.length, 1);
  assert.deepEqual((await store.handle('sucursal', 'vegetales', day, user)).counts, []);
  assert.deepEqual((await store.handle('cedis', 'proteinas', day, user)).counts, []);

  const correction = { ...capture, revision: 1, requestId: randomUUID(), lines: [{ id, qty: 3.005 }], note: 'Recuento' };
  const next = '2026-12-04';
  const result = await store.handle('cedis', 'vegetales', next, user, correction);
  assert.equal(result.counts[0].revision, 2);
  assert.deepEqual(result.counts[0].lines, correction.lines);
  assert.equal(result.counts[0].note, 'Recuento');
  assert.equal(result.counts[0].actor, 'NANCY');
  assert.equal(rows.length, 2);
  assert.deepEqual((await store.handle('cedis', 'vegetales', '2026-12-05', user)).counts, []);
  await assert.rejects(store.handle('cedis', 'vegetales', '2026-12-05', user, { ...correction, requestId: randomUUID(), revision: 2 }), { status: 400 });
});

test('CEDIS can count flour and restore its uncounted state with an audited correction', async () => {
  const { rows, store } = fakeSheet();
  const args = ['cedis', 'vegetales', day, user];
  const initial = await store.handle(...args);
  assert.equal(initial.catalog.length, 25);
  assert.deepEqual(initial.catalog.slice(-6).map(({ name, unit }) => [name, unit]), [
    ['Arroz', 'kg'], ['Sal', 'kg'], ['Harina', 'kg'],
    ['Leche', 'L'], ['Salsa de soya', 'L'], ['Jabón', 'kg'],
  ]);

  const save = (revision, lines, note = '') => store.handle(...args, {
    date: day, revision, requestId: randomUUID(), lines, note,
  });
  const existing = [{ id, qty: 60 }];
  await save(0, existing);
  const flour = { id: 'cedis:harina', qty: 4 };
  const trial = await save(1, [...existing, flour], 'Conteo de prueba');
  const { inventoryBalance } = require('../lib/physical-inventory-sheets');
  const at = new Date(Date.parse(trial.counts[0].countedAt) + 1000).toISOString();
  const orders = [{ date: day, movementAt: at, receivedAtCapture: true, actual: { [flour.id]: 2 } }];
  const purchases = [{ date: day, at, received: true, lines: [{ ...flour, qty: 3 }] }];
  const balance = result => inventoryBalance('cedis', result.counts[0], orders, day, purchases);
  assert.equal(balance(trial).lines.find(line => line.id === flour.id).qty, 5);
  await assert.rejects(save(2, existing), /motivo/);
  const restored = await save(2, existing, 'Revertir conteo de prueba');
  assert.deepEqual(balance(restored).lines, [{ ...existing[0], counted: 60, sent: 0 }]);
  assert.deepEqual(JSON.parse(rows[1][6]).lines.at(-1), flour);
  assert.equal(restored.counts[0].note, 'Revertir conteo de prueba');
});

test('concurrent revisions cannot overwrite each other and reject reuse with changed data', async () => {
  const { rows, store } = fakeSheet();
  const command = { date: day, revision: 0, requestId: randomUUID(), lines: [{ id, qty: 1 }] };
  const competing = { ...command, requestId: randomUUID(), lines: [{ id, qty: 2 }] };
  const results = await Promise.allSettled([command, competing].map(body => store.handle('sucursal', 'vegetales', day, user, body)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.status, 409);
  assert.equal(rows.length, 1);
  const winner = JSON.parse(rows[0][6]);
  await assert.rejects(store.handle('sucursal', 'vegetales', day, user, { ...command, requestId: winner.requestId, lines: [{ id, qty: 3 }] }), { status: 409 });
});

test('the physical inventory route uses Sheets and requires permission for writes', async () => {
  const auth = require('../lib/inventory-auth');
  const { createHandler } = require('../api/inventory');
  const originals = { settings: auth.settings, authenticate: auth.authenticate };
  let actor = user;
  auth.settings = () => ({});
  auth.authenticate = () => actor;
  const unavailable = () => assert.fail('Unexpected database access');
  const { store } = fakeSheet();
  const vegetableStore = { load: async () => ({ orders: [] }) };
  const handler = createHandler(unavailable, unavailable, { load: unavailable }, vegetableStore, () => store, () => ({ load: async () => [] }));
  const request = async (method, body, origin = 'https://example.test') => {
    let status, data;
    await handler({
      method, query: { action: 'physical-inventory', location: 'cedis', category: 'vegetales' },
      headers: { host: 'example.test', 'content-type': 'application/json', origin }, body,
    }, { setHeader() {}, status(code) { status = code; return this; }, json(value) { data = value; } });
    return { status, data };
  };
  try {
    const initial = await request('GET');
    assert.equal(initial.status, 200);
    const command = { date: initial.data.day, revision: 0, requestId: randomUUID(), lines: [{ id, qty: 1 }] };
    assert.equal((await request('POST', command, null)).status, 403);
    assert.equal((await request('POST', command)).status, 409);
    const entry = { action: 'add-entry', requestId: randomUUID(), id, qty: 1, note: 'Llegó mercancía' };
    const saved = await request('POST', entry);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data.balance.lines, [{ id, qty: 1, counted: null, sent: 0 }]);
    assert.deepEqual((await request('POST', entry)).data.balance, saved.data.balance);
    assert.deepEqual((await request('GET')).data.balance, saved.data.balance);
    actor = { ...user, role: 'kitchen' };
    assert.equal((await request('GET')).data.canWrite, false);
    assert.equal((await request('POST', entry)).status, 403);
  } finally {
    Object.assign(auth, originals);
  }
});

test('CEDIS carries the corrected balance past six days without reopening history', async () => {
  const { rows, store } = fakeSheet();
  const load = date => store.handle('cedis', 'vegetales', date, user);
  const add = (date, fields) => rows.push([date, 'CEDIS', 'Vegetales', '', '', '', JSON.stringify({
    date, at: date + 'T12:00:00Z', ...fields,
  })]);
  add('2026-12-08', { revision: 1, lines: [{ id, qty: 10 }] });
  add('2026-12-08', { action: 'add-entry', at: '2026-12-08T13:00:00Z', id, qty: 4 });
  add('2026-12-08', { revision: 2, at: '2026-12-08T14:00:00Z', lines: [{ id, qty: 12 }] });
  add('2026-12-15', { revision: 1, lines: [{ id, qty: 0 }] });
  const result = await load('2026-12-14');
  assert.deepEqual(result.counts, []);
  assert.deepEqual(result.entries, []);
  const { inventoryBalance } = require('../lib/physical-inventory-sheets');
  const orders = [{ date: '2026-12-10', movementAt: '2026-12-10T12:00:00Z', receivedAtCapture: true, actual: { [id]: 3 } }];
  const balance = inventoryBalance('cedis', result.balanceCount, orders, result.day, [], result.balanceEntries);
  assert.equal(balance.lines[0].qty, 13);
  assert.equal((await load('2026-12-15')).balanceCount.lines[0].qty, 0);
  assert.equal((await load('2026-12-07')).balanceCount, undefined);
});

test('CEDIS starts balances with manual entries or receipts, and only subtracts later shipments', () => {
  const { inventoryBalance } = require('../lib/physical-inventory-sheets');
  const stamp = hour => day + 'T' + hour + ':00:00Z';
  const purchases = [{ received: true, date: day, at: stamp(11), lines: [
    { id: 'other-category', qty: 2 }, { id: 'supplier', inventoryId: id, qty: 5 },
  ] }];
  const orders = [10,12].map(hour => ({ receivedAtCapture: true, date: day, movementAt: stamp(hour), actual: { [id]: 2 } }));
  const entries = [{ id, qty: 3.5, date: day, at: stamp(13) }];
  const balance = inventoryBalance('cedis', null, orders, day, purchases, entries, new Set([id]));
  assert.deepEqual(balance.lines, [{ id, counted: null, sent: 2, qty: 6.5 }]);
  assert.equal(inventoryBalance('cedis', null, orders, day, [], entries).lines[0].qty, 3.5);
});

test('CEDIS accepts whole chickens without a prior balance and keeps the note', async () => {
  const { store } = fakeSheet();
  const add = qty => store.handle('cedis', 'proteinas', day, user, {
    action: 'add-entry', id: 'MERPOL:0', qty, note: 'Entrega', requestId: randomUUID(),
  });
  await assert.rejects(add(1.5), /entero/);
  const result = await add(5);
  assert.equal(result.entries[0].note, 'Entrega');
  assert.deepEqual(result.counts, []);
});

test('manual movements stay separate and branch balance includes only the selected day', async () => {
  const { store } = fakeSheet();
  const { movementLog, inventoryBalance, branchHistory } = require('../lib/physical-inventory-sheets');
  const order = { date: day, movementAt: day+'T14:00:00Z', receivedAtCapture:true, actual:{[id]:6} };
  for (const location of ['sucursal','cedis']) {
    let result;
    for (const [kind,qty] of [['entry',10],['exit',2],['waste',1],['increase',0.5],['decrease',1]]) {
      const command = {action:'add-entry', kind, qty, requestId:randomUUID(), id, note:'Prueba'};
      await store.handle(location,'vegetales',day,user,command);
      result = await store.handle(location,'vegetales',day,user,command);
      await assert.rejects(store.handle(location,'vegetales',day,user,{...command,qty:20}),{status:409});
    }
    assert.equal(result.entries.length,5);
    const log = movementLog(location,day,result.catalog,[order],[],result.balanceEntries);
    assert.equal(log.length,6);
    assert.equal(log.find(row=>row.label==='Merma').qty,-1);
    if (location==='sucursal') {
      assert.equal(branchHistory(day,log)[0].lines[0].qty,12.5);
      assert.equal(branchHistory('2026-11-30',log)[0].lines.length,0);
    } else {
      const count = {countedAt:day+'T01:00:00Z',lines:[{id,qty:10}]};
      const entries = result.balanceEntries.map(row=>({...row,at:day+'T12:00:00Z'}));
      assert.equal(inventoryBalance(location,count,[order],day,[],entries).lines[0].qty,10.5);
    }
  }
});
