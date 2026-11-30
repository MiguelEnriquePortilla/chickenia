'use strict';

const writeExcelFile = require('write-excel-file/node');
const { z } = require('zod');
const { InventoryError } = require('./inventory-domain');

const request = z.object({
  id: z.uuid(),
  lines: z.array(z.object({
    id: z.string(),
    unit: z.string().trim().min(1).max(40),
    price: z.number().nonnegative().max(10000000),
  })).min(1).max(100),
});

module.exports = async function supplierPurchaseExcel(orders, input) {
  const parsed = request.safeParse(input);
  if (!parsed.success) throw new InventoryError('Revisa las unidades y los precios.');
  const order = orders.find(candidate => candidate.id === parsed.data.id);
  if (!order) throw new InventoryError('No se encontró la compra.', 404);
  const values = new Map(parsed.data.lines.map(line => [line.id, line]));
  if (values.size !== order.lines.length || values.size !== parsed.data.lines.length || order.lines.some(line => !values.has(line.id))) {
    throw new InventoryError('Revisa los productos de la compra.');
  }
  const headings = ['Producto', 'Cantidad', 'Unidad', 'Precio unitario', 'Proveedor', 'Fecha'];
  const rows = [headings.map(value => ({ value, fontWeight: 'bold' }))];
  for (const { id, name, qty } of order.lines) {
    const { unit, price } = values.get(id);
    const posterName = id === 'CPIK:0' ? 'Costilla Kg' : name;
    rows.push([posterName, qty, unit, { value: price, format: '0.00##' }, order.supplier, order.date]);
  }
  const supplier = order.supplier.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const file = await writeExcelFile(rows, { sheet: 'Compra', columns: [42, 13, 16, 20, 25, 15].map(width => ({ width })) }).toBuffer();
  return { file, filename: 'compra-' + supplier + '-' + order.date + '.xlsx' };
};
