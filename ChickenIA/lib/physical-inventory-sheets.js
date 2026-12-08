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

function previousDays(day) {
  const date = new Date(day + 'T12:00:00Z');
  return Array.from({ length: 6 }, (_, index) => {
    const value = new Date(date);
    value.setUTCDate(value.getUTCDate() - index);
    return value.toISOString().slice(0, 10);
  });
}

function inventoryBalance(location, count, orders, throughDay, purchases = []) {
  if (!count || !Number.isFinite(Date.parse(count.countedAt))) return null;
  const transfers = new Map();
  const incoming = location === 'sucursal';
  const countedAt = Date.parse(count.countedAt);
  for (const order of orders) {
    if (!order.receivedAtCapture || (throughDay && order.date > throughDay) || !(Date.parse(order.movementAt) > countedAt)) continue;
    for (const [id, qty] of Object.entries(order.actual ?? {})) {
      transfers.set(id, (transfers.get(id) || 0) + Math.round(qty * 1000));
    }
  }
  const entries = new Map();
  if (!incoming) {
    for (const purchase of purchases) {
      if (!purchase.received || purchase.date > throughDay || !(Date.parse(purchase.at) > countedAt)) continue;
      for (const { id, inventoryId = id, qty } of purchase.lines) {
        entries.set(inventoryId, (entries.get(inventoryId) || 0) + Math.round(qty * 1000));
      }
    }
  }
  return {
    countedAt: count.countedAt,
    lines: count.lines.map(({ id, qty }) => {
      const movement = transfers.get(id) || 0;
      const balance = Math.round(qty * 1000) + (incoming ? movement : (entries.get(id) || 0) - movement);
      return { id, qty: balance / 1000, counted: qty, [incoming ? 'received' : 'sent']: movement / 1000 };
    }),
  };
}

function createStore(call = sheets, { test = false } = {}) {
  const sheetId = test ? 2610 : 2609;
  const tab = test ? 'Prueba inventario físico' : 'Inventario físico';

  async function records(location, category, day) {
    const result = await call('/values/' + encodeURIComponent(`'${tab}'!A2:G`));
    const days = previousDays(day);
    return (result.values || [])
      .filter(([date, warehouse, group]) => days.includes(date) && warehouse === locations[location] && group === categories[category])
      .map(row => JSON.parse(row[6]));
  }

  function view(location, category, day, catalog, entries) {
    const latest = new Map();
    const initial = new Map();
    for (const record of entries) {
      if (!latest.has(record.date) || record.revision > latest.get(record.date).revision) latest.set(record.date, record);
      if (!initial.has(record.date) || record.revision < initial.get(record.date).revision) initial.set(record.date, record);
    }
    return {
      day, catalog,
      counts: previousDays(day).filter(date => latest.has(date)).map(date => {
        const { requestId, fingerprint, ...count } = latest.get(date);
        return { ...count, countedAt: initial.get(date).at };
      }),
    };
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
    if (repeated(entries)) return view(location, category, day, catalog, entries);

    const latest = entries.filter(record => record.date === date).sort((a, b) => b.revision - a.revision)[0];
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
        if (repeated(current)) return view(location, category, day, catalog, current);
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

module.exports = { createStore, inventoryBalance, previousDays };
