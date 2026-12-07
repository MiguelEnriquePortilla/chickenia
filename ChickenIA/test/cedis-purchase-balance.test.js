'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { inventoryBalance } = require('../lib/physical-inventory-sheets');

test('confirmed purchases enter CEDIS after the count and can be reversed', () => {
  const ids = ['MERPOL:0', 'MERPOL:1', 'CPIK:0'];
  const day = '2026-12-07';
  const count = { countedAt: day + 'T12:00:00Z', lines: ids.map((id, i) => ({ id, qty: [186, 95, 26][i] })) };
  const purchase = { date: day, at: day + 'T13:00:00Z', received: true, lines: [{ id: ids[0], qty: 100 }, { id: ids[1], qty: 50 }] };
  const order = { date: day, movementAt: day + 'T14:00:00Z', receivedAtCapture: true, actual: { [ids[0]]: 10, [ids[1]]: 10 } };
  const balance = (orders, purchases, location = 'cedis') => inventoryBalance(location, count, orders, day, purchases).lines.map(line => line.qty);
  assert.deepEqual(balance([], [{ ...purchase, received: false }, { ...purchase, at: count.countedAt }]), [186, 95, 26]);
  assert.deepEqual(balance([], [purchase]), [286, 145, 26]);
  assert.deepEqual(balance([order], [purchase]), [276, 135, 26]);
  assert.deepEqual(balance([{ ...order, actual: {} }], [{ ...purchase, lines: [] }]), [186, 95, 26]);
  assert.deepEqual(balance([], [purchase], 'sucursal'), [186, 95, 26]);
});

test('Sheets appends a correction with audit fields and keeps the original movement time', async () => {
  const { randomUUID } = require('node:crypto');
  const { createStore } = require('../lib/supplier-orders-sheets');
  const rows = [];
  const store = createStore(async (path, body) => {
    if (!body) return { values: rows.slice() };
    const append = body.requests.at(-1).appendCells;
    assert.equal(append.sheetId, 2602);
    rows.push(append.rows[0].values.map(cell => cell.userEnteredValue.stringValue));
  }, { test: true });
  const day = '2026-12-07';
  const user = { id: 'miguel', name: 'MIGUEL' };
  const original = { supplier: 'MERPOL', received: true, requestId: randomUUID(), lines: [
    { id: 'MERPOL:0', qty: 100 }, { id: 'MERPOL:1', qty: 50 },
  ] };
  await store.handle(day, user, original);
  const [purchase] = await store.load();
  const correction = { supplier: original.supplier, requestId: randomUUID(), correction: { id: original.requestId, revision: 0 }, lines: [] };
  await assert.rejects(store.handle(day, user, correction), { status: 400 });
  const command = { ...correction, note: 'Revertir prueba de Merpol' };
  await store.handle(day, user, command);
  await store.handle(day, user, command);
  const [revised] = await store.load();
  assert.equal(rows.length, 2);
  assert.equal(JSON.parse(rows[0][5]).lines[0].qty, 100);
  assert.deepEqual(revised.lines, []);
  assert.equal(revised.at, purchase.at);
  assert.equal(revised.corrections[0].actor, user.name);
  assert.equal(revised.corrections[0].note, command.note);
  assert.ok(Number.isFinite(Date.parse(revised.corrections[0].at)));
  await assert.rejects(store.handle(day, user, { ...command, requestId: randomUUID() }), { status: 409 });
});
