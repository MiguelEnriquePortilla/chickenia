'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createStore } = require('../lib/supplier-orders-sheets');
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

const purchaseData = require('../js/regular-orders-data');
const { suppliers, flour } = purchaseData;

for (const [supplier, name, inventoryId, unit] of [
  ['SAMS', 'Arroz', 'cedis:arroz', 'kg'],
  ['SAMS', 'Salsa de soya', 'cedis:salsa-de-soya', 'L'],
  ['SAMS', 'Leche', 'cedis:leche', 'L'],
  ['PEREGRINA', 'Sal fina', 'cedis:sal', 'kg'],
  ['PEREGRINA', 'Harina', 'cedis:harina', 'kg'],
  ['PLÁSTICOS', 'Jabón', 'cedis:jabon', 'kg'],
]) {
  test(`receives and reverses ${name} in ${unit} without changing the original count`, async () => {
    const rows = [];
    const store = createStore(async (_, body) => {
      if (!body) return { values: rows.slice() };
      const append = body.requests.at(-1).appendCells;
      assert.equal(append.sheetId, 2602);
      rows.push(append.rows[0].values.map(cell => cell.userEnteredValue.stringValue));
    }, { test: true });
    const day = '2026-12-08';
    const count = { countedAt: day + 'T10:00:00Z', lines: [{ id: inventoryId, qty: 10 }] };
    const user = { id: 'tester', name: 'Prueba' };
    const index = purchaseData.purchaseRows(supplier).findIndex(line => line[0] === name);
    assert.ok(index >= 0);
    const id = `${supplier}:${index}`;
    const legacyRows = suppliers[supplier].concat(supplier === 'PEREGRINA' ? flour : []);
    const oldIndex = legacyRows.findIndex(line => line[0] === name);
    if (oldIndex >= 0) assert.equal(index, oldIndex);
    const line = { id, qty: 2.5 };
    const balance = async () => {
      const purchases = (await store.load()).map(purchase => ({ ...purchase, at: day + 'T11:00:00Z' }));
      return inventoryBalance('cedis', count, [], day, purchases).lines[0].qty;
    };
    const legacyPurchase = { date: day, at: day + 'T11:00:00Z', received: true, lines: [line] };
    assert.equal(inventoryBalance('cedis', count, [], day, [legacyPurchase]).lines[0].qty, 10);
    const command = { supplier, lines: [line], requestId: randomUUID() };
    await store.handle(day, user, command);
    assert.equal(await balance(), 10);
    const purchase = { ...command, requestId: randomUUID(), received: true };
    await store.handle(day, user, purchase);
    const [saved] = await store.load();
    assert.deepEqual(saved.lines, [{ ...line, name, unit, inventoryId }]);
    assert.equal(await balance(), 12.5);

    const correction = {
      supplier, lines: [], requestId: randomUUID(), correction: { id: purchase.requestId, revision: 0 },
    };
    await assert.rejects(store.handle(day, user, correction), { status: 400 });
    await store.handle(day, user, { ...correction, note: 'Reversión de prueba' });
    assert.equal(await balance(), 10);
    assert.equal(count.lines[0].qty, 10);
    assert.equal(JSON.parse(rows[1][5]).lines[0].qty, 2.5);
    assert.equal((await store.load())[0].corrections[0].note, 'Reversión de prueba');
  });
}
