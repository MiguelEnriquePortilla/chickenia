'use strict';

const { z } = require('zod');
const { InventoryError } = require('./inventory-domain');
const { suppliers, flour } = require('../js/regular-orders-data');
const sheets = require('./google-sheets').bind(null, '1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
const prefix = 'supplier_order_v1';
const schema = z.object({
  supplier: z.enum(Object.keys(suppliers)),
  requestId: z.uuid(),
  received: z.boolean().default(false),
  correction: z.object({ id: z.uuid(), revision: z.number().int().nonnegative() }).strict().optional(),
  note: z.string().trim().max(1000).default(''),
  lines: z.array(z.object({ id: z.string(), qty: z.number().positive().max(1000000) }).strict()).max(100),
}).strict();

function createStore(call = sheets, { test = false } = {}) {
  const sheetId = test ? 2602 : 2611;
  const tab = test ? 'Pruebas' : 'Listas de pedidos';

  async function read() {
    const result = await call('/values/' + encodeURIComponent(`'${tab}'!A2:F`));
    return (result.values || []).filter(row => row[0] === prefix && row[5]).map(row => JSON.parse(row[5])).reverse();
  }

  function effective(orders) {
    const revisions = new Map();
    for (const order of orders) {
      if (!order.correction) continue;
      const history = revisions.get(order.correction.id) || [];
      history.push(order);
      revisions.set(order.correction.id, history);
    }
    return orders.filter(order => !order.correction).map(order => {
      const history = revisions.get(order.requestId) || [];
      return {
        ...order,
        lines: history[0]?.lines ?? order.lines,
        revision: history.length,
        corrections: history.map(({ actor, at, note, lines }) => ({ actor, at, note, lines })),
      };
    });
  }

  function view(orders) {
    return {
      orders: Object.keys(suppliers).flatMap(supplier => effective(orders).filter(order => order.supplier === supplier).slice(0, 20))
        .map(({ requestId, userId, ...order }) => ({ id: requestId, ...order })),
    };
  }

  async function handle(day, user, body) {
    const orders = await read();
    if (body === undefined) return view(orders);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new InventoryError('Revisa el proveedor y las cantidades.');
    const { supplier, requestId, note, lines, received, correction } = parsed.data;
    const stocked = new Set(require('./cedis-inventory').catalog.filter(item => item.branch).map(item => item.id));
    if ((!correction && !lines.length) || (correction && !note) ||
        (received && (!lines.some(line => stocked.has(line.id)) ||
          lines.some(line => stocked.has(line.id) && Math.abs(Math.round(line.qty * 1000) - line.qty * 1000) > 1e-7)))) {
      throw new InventoryError('Revisa las cantidades, la recepción y el motivo.');
    }
    const products = supplier === 'PEREGRINA' ? [...suppliers[supplier], ...flour] : suppliers[supplier];
    const quantities = new Map(lines.map(line => [line.id, line.qty]));
    const savedLines = products.map(([name], index) => ({ id: `${supplier}:${index}`, name, unit: supplier === 'MERPOL' ? 'pollos' : 'kg' }))
      .filter(line => quantities.has(line.id)).map(line => ({ ...line, qty: quantities.get(line.id) }));
    if (savedLines.length !== lines.length) throw new InventoryError('Revisa los productos del proveedor.');

    const signature = list => JSON.stringify(list.map(({ id, qty }) => [id, qty]));
    function isRetry(records) {
      const previous = records.find(order => order.requestId === requestId);
      if (!previous) return false;
      if (previous.userId !== user.id || previous.supplier !== supplier || previous.note !== note || Boolean(previous.received) !== received || JSON.stringify(previous.correction) !== JSON.stringify(correction) || signature(previous.lines) !== signature(savedLines)) {
        throw new InventoryError('La solicitud ya corresponde a otro pedido.', 409);
      }
      return true;
    }
    if (isRetry(orders)) return view(orders);
    const original = correction && effective(orders).find(order => order.requestId === correction.id);
    if (correction && (!original?.received || original.supplier !== supplier || original.revision !== correction.revision)) {
      throw new InventoryError('La compra cambió. Recarga su historial.', 409);
    }
    const order = { received, ...(correction ? { correction } : {}), requestId, userId: user.id, date: day, at: new Date().toISOString(), actor: user.name, supplier, lines: savedLines, note };
    const range = { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 };
    const name = `chickenia_supplier_${sheetId}_${requestId.replaceAll('-', '_')}`;
    const values = [prefix, day, supplier, user.name, order.at, JSON.stringify(order)]
      .map(value => ({ userEnteredValue: { stringValue: value } }));
    try {
      await call(':batchUpdate', { requests: [
        { addNamedRange: { namedRange: { name, range } } },
        ...(correction ? [{ addNamedRange: { namedRange: {
          name: `chickenia_supplier_revision_${sheetId}_${correction.id.replaceAll('-', '_')}_${correction.revision}`, range,
        } } }] : []),
        { appendCells: { sheetId, rows: [{ values }], fields: 'userEnteredValue' } },
      ] });
    } catch (error) {
      if (error.http === 400) {
        const latest = await read();
        if (isRetry(latest)) return view(latest);
        if (correction && effective(latest).some(order => order.requestId === correction.id && order.revision !== correction.revision)) {
          throw new InventoryError('La compra cambió. Recarga su historial.', 409);
        }
      }
      throw error;
    }
    return view([order, ...orders]);
  }

  return { handle, load: async () => effective(await read()) };
}

module.exports = { createStore };
