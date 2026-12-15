'use strict';
const { production } = require('../lib/inventory-store');
const auth = require('../lib/inventory-auth');
const { roles, OPENING_TASKS, today, InventoryError } = require('../lib/inventory-domain');

function createHandler(getRepository = production, queryOverride, proteinStore = require('../lib/protein-orders-sheets').createStore(), vegetableStore = require('../lib/protein-orders-sheets').createStore(undefined,{kind:'vegetables'}), physicalStore = require('../lib/physical-inventory-sheets').createStore, supplierStore = require('../lib/supplier-orders-sheets').createStore) {
  let migrated;
  return async (req, res) => {
    if(String(req.query?.action||'').startsWith('paper-'))return require('../lib/production-paper-handler')(req,res,queryOverride);
    if(String(req.query?.action||'').startsWith('daily-'))return require('../lib/daily-handler')(req,res,queryOverride);
    const chicken=require('../lib/chicken-units'),pollos=req.query?.chickenUnit==='pollos';
    const view=value=>pollos?chicken.display(value):value;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      if (!['GET','POST'].includes(req.method)) { res.setHeader('Allow','GET, POST'); throw new InventoryError('Método no permitido.',405); }
      if (req.method === 'POST') {
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new InventoryError('Se requiere JSON.',415);
        if (req.headers['sec-fetch-site'] === 'cross-site') throw new InventoryError('Origen no permitido.',403);
        if (req.headers.origin) {
          let origin; try { origin = new URL(req.headers.origin); } catch { throw new InventoryError('Origen inválido.',403); }
          if (origin.host !== req.headers.host) throw new InventoryError('Origen no permitido.',403);
        }
        if (Buffer.byteLength(JSON.stringify(req.body || {})) > 100000) throw new InventoryError('Solicitud demasiado grande.',413);
      }
      const action = req.query?.action || 'snapshot';
      if (req.method === 'POST' && action === 'logout') { res.setHeader('Set-Cookie',auth.cookie('',req,true)); return res.status(200).json({ok:true}); }
      // Missing credentials fails closed; anonymous requests cannot create tables or read stock.
      if(req.method==='GET'&&action==='people')return res.status(200).json({people:auth.people(auth.settings().users)});
      auth.settings();
      if (req.method === 'POST' && action === 'login') {
        const result = await auth.login(req);
        res.setHeader('Set-Cookie',auth.cookie(result.token,req));
        return res.status(200).json({user:result.user});
      }
      if(req.method==='POST'&&action==='fudi-publish')return await require('../lib/daily-forecast').publish(req,res);
      const user = auth.authenticate(req);
      if(req.method==='GET'&&action==='intelligence')return require('../lib/intelligence').report(req,res);
      if(req.method==='GET'&&action==='session')return res.status(200).json({user});
      if (action === 'supplier-orders' || action === 'supplier-purchase-excel') {
        if (req.method === 'POST' && user.role !== 'manager') throw new InventoryError('Sin permiso de captura.',403);
        if (req.method === 'POST' && !req.headers.origin) throw new InventoryError('Origen no permitido.',403);
        const test = req.query.test === '1';
        if (test && user.name !== 'MIGUEL') throw new InventoryError('Prueba disponible para Dirección.',403);
        const body = req.method === 'POST' ? (req.body || {}) : undefined;
        const store = supplierStore(undefined, { test });
        if (action === 'supplier-purchase-excel') {
          if (!body) throw new InventoryError('Usa POST para descargar el archivo.',405);
          const { orders } = await store.handle(today(new Date()), user);
          const { file, filename } = await require('../lib/supplier-purchase-excel')(orders, body);
          res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
          return res.status(200).send(file);
        }
        if (body && (body.received || body.correction)) {
          throw new InventoryError('La lista de compras ya no mueve inventario. Actualiza la página.', 409);
        }
        const result = await store.handle(today(new Date()), user, body);
        return res.status(200).json({ ...result, canWrite: user.role === 'manager' });
      }
      if (action === 'physical-inventory') {
        if (req.method === 'POST' && user.role !== 'manager') throw new InventoryError('Sin permiso de captura.',403);
        if (req.method === 'POST' && !req.headers.origin) throw new InventoryError('Origen no permitido.',403);
        const test = req.query.test === '1';
        if (test && user.name !== 'MIGUEL') throw new InventoryError('Prueba disponible para Dirección.',403);
        const body = req.method === 'POST' ? (req.body || {}) : undefined;
        if (req.method === 'POST' && body.action !== 'add-entry') {
          throw new InventoryError('Actualiza la página para registrar una entrada de inventario.', 409);
        }
        const inventory = require('../lib/physical-inventory-sheets');
        const currentDay = today(new Date());
        const day = body ? currentDay : req.query.date ?? currentDay;
        if (!inventory.previousDays(currentDay, 7).includes(day)) throw new InventoryError('Fecha fuera del historial de inventario.',422);
        const { balanceCount, balanceEntries, ...result } = await physicalStore(undefined,{ test }).handle(req.query.location, req.query.category, day, user, body);
        result.balance = null;
        const vegetables = req.query.category === 'vegetales';
        const source = test
          ? require('../lib/protein-orders-sheets').createStore(undefined, { test, kind: vegetables ? 'vegetables' : 'proteins' })
          : vegetables ? vegetableStore : proteinStore;
        const inputs = await Promise.all([
          source.load(),
          req.query.location === 'cedis' ? supplierStore(undefined, { test }).load() : [],
        ]).catch(() => null);
        if (inputs) {
          const [movements, purchases] = inputs;
          result.movements = inventory.movementLog(req.query.location, day, result.catalog, movements.orders, purchases, balanceEntries, movements.adjustments);
          if (req.query.location === 'sucursal') {
            result.history = inventory.branchHistory(day, result.movements);
            result.balance = result.history[0];
          } else {
            result.balance = inventory.inventoryBalance('cedis', balanceCount, movements.orders, day, purchases, balanceEntries, new Set(result.catalog.map(item => item.id)));
          }
        } else {
          result.balanceUnavailable = true;
        }
        return res.status(200).json({ ...result, canWrite: user.role === 'manager' });
      }
      if (action === 'rastro-chat') {
        if (req.method !== 'POST') throw new InventoryError('Usa el chat de ChickenIA.',405);
        if (user.role !== 'manager') throw new InventoryError('Sin acceso al chat de Rastro.',403);
        if (!req.headers.origin) throw new InventoryError('Origen no permitido.',403);
        const query = queryOverride || require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
        if(!queryOverride)query.paperStore=require('../lib/production-paper-sheets').configured();
        return res.status(200).json(await require('../lib/rastro-chat').interpret(req,query,user));
      }
      if (action === 'chat-quick-report') {
        if (req.method !== 'GET') throw new InventoryError('Consulta no válida.',405);
        if (user.role !== 'manager') throw new InventoryError('Sin acceso a reportes.',403);
        if(!queryOverride)await require('../lib/supervision/db').ensureTables();
        const query=queryOverride||require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
        return res.status(200).json(await require('../lib/chat-quick-reports').quickReport(query,req.query.view));
      }
      if (action === 'cedis-history') {
        if (req.method !== 'GET') throw new InventoryError('Consulta no válida.',405);
        const query = queryOverride || require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
        if(!queryOverride)query.paperStore=require('../lib/production-paper-sheets').configured();
        return res.status(200).json(await require('../lib/cedis-inventory').history(query,req.query.range));
      }
      if (['cedis-proteins','cedis-vegetables','cedis'].includes(action)) {
        if (req.method === 'POST' && user.role !== 'manager') throw new InventoryError('Sin permiso de captura.',403);
        const body = req.method === 'POST' ? req.body : null;
        const products = require('../lib/cedis-inventory').catalog;
        const vegetables = products.filter(item=>item.branch==='Vegetales');
        const proteins = products.filter(item=>item.branch==='Proteínas');
        const vegetableIds = new Set(vegetables.map(item=>item.id));
        const proteinIds = new Set(proteins.map(item=>item.id));
        const proteinLines = body?.lines?.filter(line=>proteinIds.has(line.id)) || [];
        const vegetableLines = body?.lines?.filter(line=>vegetableIds.has(line.id)) || [];
        const isOrder = body && ['request','request-delivered','dispatch','correct','amend-quantity'].includes(body.action);
        const sheetOrder = action !== 'cedis' || (isOrder && (proteinLines.length || vegetableLines.length));
        if (sheetOrder) {
          if (proteinLines.length && vegetableLines.length) throw new InventoryError('Guarda prote\u00ednas y vegetales por separado.',400);
          const vegetableOrder=action==='cedis-vegetables'||(action==='cedis'&&vegetableLines.length>0);
          const selected=vegetableOrder?vegetableLines:proteinLines;
          if (body && selected.length !== body.lines?.length) throw new InventoryError('Guarda los productos por separado.',400);
          if (body && !['request-delivered','amend-quantity'].includes(body.action)) throw new InventoryError('Usa Pedido a CEDIS para registrar el pedido.',409);
          const day=today(new Date()),test=req.query?.test==='1';
          if(test && user.name!=='MIGUEL') throw new InventoryError('Prueba disponible para Direcci\u00f3n.',403);
          const kind=vegetableOrder?'vegetables':'proteins';
          const store=test?require('../lib/protein-orders-sheets').createStore(undefined,{test:true,kind}):vegetableOrder?vegetableStore:proteinStore;
          const state=body?await store.save({...body,revision:body.proteinRevision},user,day):await store.load();
          const labels = { 'MERPOL:0': 'POLLO ROSTIZADO', 'MERPOL:1': 'POLLO CRUJIENTE' };
          const catalog=vegetableOrder?vegetables:proteins.map(({id,name,unit,place,branch})=>({id,name,unit,place,branch,label:labels[id]||name}));
          const units = new Map(catalog.map(({id,unit})=>[id,unit]));
          const start=new Date(day+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7));
          return res.status(200).json({day,weekStart:start.toISOString().slice(0,10),catalog,orderCatalog:catalog,orders:state.orders,adjustments:state.adjustments.map(row=>({...row,id:row.product,unit:units.get(row.product)??(vegetableOrder?'kg':'pollos')})),counts:[],cedis:{},receivedPending:{},counted:{},branch:vegetableOrder?catalog:[],revision:0});
        }
        const query = queryOverride || require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
        if(!queryOverride)query.paperStore=require('../lib/production-paper-sheets').configured();
        return res.status(200).json(await require('../lib/cedis-inventory').run(query,user,body));
      }
      const repo = getRepository();
      if (!migrated) migrated = repo.migrate().catch(e => { migrated = null; throw e; });
      await migrated;
      if (req.method === 'GET') {
        if (action === 'proteins') {
          const current = await repo.snapshot(), day = today(new Date());
          return res.status(200).json(view(require('../lib/protein-report').proteinReport(current, await repo.dailyEvents(day, current.version), day)));
        }
        if (action === 'history') {
          const before = req.query.before == null ? 2147483647 : Number(req.query.before);
          if (!Number.isInteger(before) || before < 1) throw new InventoryError('Página inválida.');
          return res.status(200).json(view(await repo.history(before)));
        }
        if (action !== 'snapshot') throw new InventoryError('Ruta desconocida.',404);
        return res.status(200).json(view({ ...(await repo.snapshot()), user, permissions:Object.keys(roles).filter(k=>roles[k].includes(user.role)), openingTasks:OPENING_TASKS, today:today(new Date()) }));
      }
      if (action !== 'operation') throw new InventoryError('Ruta desconocida.',404);
      return res.status(200).json(view(await repo.execute(pollos?chicken.command({...req.body,chickenUnit:'pollos'}):req.body,user)));
    } catch (error) {
      const status = error.status || 500;
      if (status === 500) console.error('inventory failed', error.code || error.name);
      return res.status(status).json({error:status===500?'No se pudo guardar o cargar el inventario. Reintenta; no dupliques la captura.':error.message});
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;
