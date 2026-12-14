'use strict';

const { createHash } = require('node:crypto');
const { z } = require('zod');
const { InventoryError } = require('./inventory-domain');
const sheets = require('./google-sheets').bind(null, '1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
const categories = { proteinas: 'Proteínas', vegetales: 'Vegetales' };
const locations = { cedis: 'CEDIS', sucursal: 'Sucursal' };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const commandSchema = z.object({
  date: z.string().regex(datePattern),
  revision: z.number().int().nonnegative(),
  requestId: z.uuid(),
  note: z.string().trim().max(1000).default(''),
  lines: z.array(z.object({ id: z.string(), qty: z.number().min(0).max(1000000).multipleOf(0.001) }).strict()).min(1).max(100),
}).strict();
const entrySchema = z.object({
  action: z.literal('add-entry'),
  kind: z.enum(['entry','exit','waste','increase','decrease']).default('entry'),
  requestId: z.uuid(),
  id: z.string(),
  qty: z.number().positive().max(1000000).multipleOf(0.001),
  note: z.string().trim().min(1).max(1000),
}).strict();

function previousDays(day, length = 6) {
  const date = new Date(day + 'T12:00:00Z');
  return Array.from({ length }, (_, index) => {
    const value = new Date(date);
    value.setUTCDate(value.getUTCDate() - index);
    return value.toISOString().slice(0, 10);
  });
}

function inventoryBalance(location, count, orders, throughDay, purchases = [], manualEntries = [], catalogIds) {
  const incoming = location === 'sucursal';
  const cutoff = count ? Date.parse(count.countedAt) : -Infinity;
  if (count && !Number.isFinite(cutoff)) return null;
  const stock = new Map((count?.lines ?? []).map(({ id, qty }) => [id, {
    counted: qty, start: cutoff, units: Math.round(qty * 1000), moved: 0,
  }]));
  // A product with no opening balance starts with its first recorded entry.
  function add(id, qty, at) {
    if (!(at > cutoff) || !qty) return;
    const line = stock.get(id) ?? { counted: null, start: at, units: 0, moved: 0 };
    if (line.counted === null) line.start = Math.min(line.start, at);
    line.units += Math.round(qty * 1000);
    stock.set(id, line);
  }
  if (!incoming) {
    for (const purchase of purchases) {
      if (!purchase.received || purchase.date > throughDay) continue;
      for (const { id, inventoryId = id, qty } of purchase.lines) {
        if (stock.has(inventoryId) || catalogIds?.has(inventoryId)) add(inventoryId, qty, Date.parse(purchase.at));
      }
    }
    for (const { date, at, id, qty } of manualEntries) {
      if (throughDay && date > throughDay) continue;
      add(id, qty, Date.parse(at));
    }
  }
  for (const order of orders) {
    if (!order.receivedAtCapture || (throughDay && order.date > throughDay)) continue;
    for (const [id, qty] of Object.entries(order.actual ?? {})) {
      const at = Date.parse(order.movementAt);
      if (!(at > cutoff)) continue;
      // New transfers must debit CEDIS even when the first entry comes later.
      // Older orders retain the historical opening-balance rules.
      const transfer = !incoming && order.transferStock && qty > 0;
      if (transfer && !stock.has(id)) stock.set(id, { counted: null, start: Infinity, units: 0, moved: 0 });
      const line = stock.get(id);
      if (line && (transfer || at > line.start)) line.moved += Math.round(qty * 1000);
    }
  }
  if (!stock.size) return null;
  return {
    countedAt: count?.countedAt ?? null,
    lines: Array.from(stock, ([id, { units, moved, counted }]) => ({
      id, qty: (units + (incoming ? moved : -moved)) / 1000, counted,
      [incoming ? 'received' : 'sent']: moved / 1000,
    })),
  };
}

const movementNames = {
  entry: 'Entrada', exit: 'Salida', waste: 'Merma',
  increase: 'Corrección (+)', decrease: 'Corrección (−)',
};

function movementLog(location, day, catalog, orders, purchases, entries, adjustments = []) {
  const ids = new Set(catalog.map(item => item.id));
  const branch = location === 'sucursal';
  const log = [];
  function push(id, date, at, actor, label, qty, note) {
    if (date <= day && ids.has(id)) log.push({ id, date, at, actor, label, qty, note });
  }
  for (const entry of entries) {
    push(entry.id, entry.date, entry.at, entry.actor, movementNames[entry.kind ?? 'entry'], entry.qty, entry.note);
  }
  for (const order of orders) {
    if (!order.receivedAtCapture) continue;
    for (const [id, qty] of Object.entries(order.actual ?? {})) {
      push(id, order.date, order.movementAt, order.actor, branch ? 'De CEDIS' : 'A Sucursal', branch ? qty : -qty);
    }
  }
  for (const change of adjustments) {
    push(change.product, change.date, change.at, change.actor, 'Pedido corregido', null,
      change.before + ' → ' + change.after + ' · ' + change.note);
  }
  if (!branch) for (const purchase of purchases) {
    if (!purchase.received) continue;
    for (const line of purchase.lines) {
      push(line.inventoryId ?? line.id, purchase.date, purchase.at, purchase.actor, 'Compra anterior · ' + purchase.supplier, line.qty);
    }
  }
  return log.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// Sucursal starts each operational day with that day's deliveries.
function branchHistory(day, movements) {
  return previousDays(day, 7).map(date => {
    const totals = new Map();
    for (const row of movements) {
      if (row.date !== date || row.qty == null) continue;
      totals.set(row.id, (totals.get(row.id) ?? 0) + Math.round(row.qty * 1000));
    }
    return { date, lines: Array.from(totals, ([id, qty]) => ({ id, qty: qty / 1000 })) };
  });
}

function createStore(call = sheets, { test = false } = {}) {
  const sheetId = test ? 2610 : 2609;
  const tab = test ? 'Prueba inventario físico' : 'Inventario físico';

  async function records(location, category, day) {
    const result = await call('/values/' + encodeURIComponent(`'${tab}'!A2:G`));
    const days = previousDays(day, 7);
    return (result.values || [])
      .filter(([date, warehouse, group]) => (location === 'cedis' ? datePattern.test(date) && date <= day : days.includes(date)) && warehouse === locations[location] && group === categories[category])
      .map(row => JSON.parse(row[6]));
  }

  function view(location, category, day, catalog, entries) {
    const latest = new Map();
    const initial = new Map();
    const manualEntries = [];
    for (const record of entries) {
      if (record.action === 'add-entry') {
        const { requestId, fingerprint, action, ...entry } = record;
        manualEntries.push(entry);
        continue;
      }
      if (!latest.has(record.date) || record.revision > latest.get(record.date).revision) latest.set(record.date, record);
      if (!initial.has(record.date) || record.revision < initial.get(record.date).revision) initial.set(record.date, record);
    }
    // The six-day editing window must not expire the CEDIS opening balance.
    const days = previousDays(day);
    const countFor = date => {
      const { requestId, fingerprint, ...count } = latest.get(date);
      return { ...count, countedAt: initial.get(date).at };
    };
    const lastDate = [...latest.keys()].sort().at(-1);
    return {
      day, catalog,
      entries: manualEntries.filter(entry => days.includes(entry.date)).reverse(),
      counts: days.filter(date => latest.has(date)).map(countFor),
      balanceCount: lastDate && countFor(lastDate),
      balanceEntries: manualEntries,
    };
  }

  async function saveEntry(location, category, day, user, body, catalog, entries) {

    const parsed = entrySchema.safeParse(body);
    if (!parsed.success) throw new InventoryError('Revisa el producto, la cantidad y el motivo.');
    const { requestId, id, qty: amount, note, kind } = parsed.data;
    const qty = ['exit','waste','decrease'].includes(kind) ? -amount : amount;
    const product = catalog.find(item => item.id === id);
    if (!product) throw new InventoryError('Selecciona un producto de este almacén.');
    if (product.unit === 'pollos' && !Number.isInteger(qty)) throw new InventoryError('Escribe un número entero de pollos.');
    const fingerprint = createHash('sha256').update(JSON.stringify({ user: user.id, id, qty, note, ...(kind === 'entry' ? {} : { kind }) })).digest('hex');
    function repeated(records) {
      const previous = records.find(record => record.requestId === requestId && record.action === 'add-entry');
      if (previous && previous.fingerprint !== fingerprint) throw new InventoryError('La solicitud ya corresponde a otra entrada.', 409);
      return Boolean(previous);
    }
    if (repeated(entries)) return view(location, category, day, catalog, entries);
    const record = { action: 'add-entry', kind, date: day, requestId, fingerprint, id, qty, note, actor: user.name, at: new Date().toISOString() };
    const range = { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 };
    const name = `chickenia_entry_${sheetId}_${category}_${requestId.replaceAll('-', '_')}`;
    const values = [day, locations[location], categories[category], movementNames[kind], user.name, record.at, JSON.stringify(record)]
      .map(value => ({ userEnteredValue: { stringValue: value } }));
    try {
      await call(':batchUpdate', { requests: [
        { addNamedRange: { namedRange: { name, range } } },
        { appendCells: { sheetId, rows: [{ values }], fields: 'userEnteredValue' } },
      ] });
    } catch (error) {
      if (error.http === 400) {
        const latest = await records(location, category, day);
        if (repeated(latest)) return view(location, category, day, catalog, latest);
      }
      throw error;
    }
    return view(location, category, day, catalog, [...entries, record]);
  }

  async function handle(location, category, day, user, body) {
    if (!Object.hasOwn(locations, location) || !Object.hasOwn(categories, category)) {
      throw new InventoryError('Selecciona un almacén y una categoría.');
    }
    const catalog = require('./cedis-inventory').catalog
      .filter(item => item.branch === categories[category])
      .map(({ id, name, unit }) => ({ id, name, unit }));
    const entries = await records(location, category, day);
    if (body === undefined) return view(location, category, day, catalog, entries);
    if (body.action === 'add-entry') return saveEntry(location, category, day, user, body, catalog, entries);
    const counts = entries.filter(record => record.action !== 'add-entry');

    const parsed = commandSchema.safeParse(body);
    if (!parsed.success) throw new InventoryError('Revisa la fecha, la nota y las cantidades.');
    const { date, revision, requestId, note, lines } = parsed.data;
    if (!previousDays(day).includes(date)) throw new InventoryError('Elige uno de los últimos seis días.');
    const quantities = new Map(lines.map(({ id, qty }) => [id, qty]));
    const counted = catalog.filter(item => quantities.has(item.id));
    if (counted.length !== lines.length) throw new InventoryError('Revisa los productos del conteo.');
    const orderedLines = counted.map(({ id }) => ({ id, qty: quantities.get(id) }));
    const fingerprint = createHash('sha256').update(JSON.stringify({ user: user.id, date, revision, note, lines: orderedLines })).digest('hex');
    const repeated = rows => {
      const record = rows.find(item => item.requestId === requestId);
      if (record && record.fingerprint !== fingerprint) throw new InventoryError('La solicitud ya corresponde a otro conteo.', 409);
      return Boolean(record);
    };
    if (repeated(counts)) return view(location, category, day, catalog, entries);

    const latest = counts.filter(record => record.date === date).sort((a, b) => b.revision - a.revision)[0];
    if ((latest?.revision || 0) !== revision) throw new InventoryError('El conteo cambió. Vuelve a consultar antes de corregirlo.', 409);
    if (!latest && date !== day) throw new InventoryError('Captura los conteos nuevos en Hoy.');
    if (latest && !note) throw new InventoryError('Escribe el motivo de la corrección.');
    if (latest && JSON.stringify(latest.lines) === JSON.stringify(orderedLines)) throw new InventoryError('Cambia al menos una cantidad.');

    const record = { date, revision: revision + 1, requestId, fingerprint, lines: orderedLines, actor: user.name, note, at: new Date().toISOString() };
    const range = { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 };
    const prefix = `chickenia_count_${sheetId}_${location}_${category}_`;
    const locks = [`${date.replaceAll('-', '_')}_v${record.revision}`, requestId.replaceAll('-', '_')];
    const requests = locks.map(key => ({ addNamedRange: { namedRange: { name: prefix + key, range } } }));
    const values = [date, locations[location], categories[category], record.revision, user.name, record.at, JSON.stringify(record)]
      .map(value => ({ userEnteredValue: { stringValue: String(value) } }));
    requests.push({ appendCells: { sheetId, rows: [{ values }], fields: 'userEnteredValue' } });
    try {
      await call(':batchUpdate', { requests });
    } catch (error) {
      if (error.http === 400) {
        const current = await records(location, category, day);
        if (repeated(current.filter(record => record.action !== 'add-entry'))) return view(location, category, day, catalog, current);
        if (current.some(item => item.date === date && item.revision >= record.revision)) {
          throw new InventoryError('El conteo cambió. Vuelve a consultar antes de corregirlo.', 409);
        }
      }
      throw error;
    }
    return view(location, category, day, catalog, [...entries, record]);
  }

  return { handle };
}

module.exports = { movementLog, branchHistory, createStore, inventoryBalance, previousDays };
