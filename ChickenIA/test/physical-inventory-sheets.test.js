'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createStore } = require('../lib/physical-inventory-sheets');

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
  const handler = createHandler(unavailable, unavailable, undefined, undefined, () => store);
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
    assert.equal((await request('POST', command)).status, 200);
    actor = { ...user, role: 'kitchen' };
    assert.equal((await request('GET')).data.canWrite, false);
    assert.equal((await request('POST', command)).status, 403);
  } finally {
    Object.assign(auth, originals);
  }
});
