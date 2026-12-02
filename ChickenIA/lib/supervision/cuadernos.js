
'use strict';

const {isDeepStrictEqual} = require('node:util');
const {scryptSync, timingSafeEqual} = require('node:crypto');
const {setTimeout: wait} = require('node:timers/promises');
const auth = require('../inventory-auth');
const sheets = require('../google-sheets').bind(null, '1wt9X9si6vuDK9Q1HX43BdHgOzuH5zrU5tBO0DjyBjG4');
const catalog = require('../../js/cuadernos-catalog');
const salesGoalId = 'ventas-supervision';
const formatter = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Mexico_City', dateStyle:'short'});

function fail(message, status = 400) {
  throw Object.assign(new Error(message), {status});
}
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const validTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const validId = value => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
function text(value, max = 700) {
  if (typeof value !== 'string' || value.length > max) fail('Revisa la longitud de los campos.');
  return value.trim();
}
function required(value, max) {
  const result = text(value, max);
  if (!result) fail('Completa los campos indicados.');
  return result;
}
function number(value, min = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > 1000000) fail('Captura una cantidad válida.');
  return value;
}
function weekStart(date) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0,10);
}
function cleanGoals(goals) {
  if (!Array.isArray(goals) || goals.length > 64) fail('Puedes confirmar hasta 64 metas por día.');
  const ids = new Set();
  return goals.map(goal => {
    if (!goal || !validId(goal.id) || ids.has(goal.id) || !validTime(goal.due)) fail('Revisa la meta y la hora.');
    ids.add(goal.id);
    const spec = catalog.find(area => area.code === goal.area);
    if (!spec) fail('Área de meta inválida.');
    if (spec.kind === 'supervision') {
      if (goal.id !== salesGoalId || goal.unit !== 'MXN') fail('Registra una sola meta diaria de venta en pesos.');
      return {id:salesGoalId,area:spec.code,title:'Venta total del día',due:goal.due,quantity:number(goal.quantity,0.01),unit:'MXN'};
    }
    if (goal.id === salesGoalId) fail('Esta meta corresponde a Supervisión.');
    const task = ['cleaning','support'].includes(spec.kind);
    return {id:goal.id, area:spec.code, title:required(goal.title,120), due:goal.due,
      ...(task ? {} : {quantity:number(goal.quantity,0.01), unit:required(goal.unit,30)}),
      ...(spec.kind === 'support' ? {support:required(goal.support,80)} : {})};
  });
}
function cleanCapture(raw, spec, goals) {
  if (!raw || !raw.results || Array.isArray(raw.results) || typeof raw.results !== 'object') fail('Captura inválida.');
  const tasks = spec.groups.flatMap(group => group.tasks.map(task => task.id));
  if (!Array.isArray(raw.checked) || raw.checked.some(task => !tasks.includes(task))) fail('Actividad inválida.');
  const fields = Object.fromEntries(spec.fields.map(([key,label,size]) => [key,text(raw.fields?.[key] ?? '',size)]));
  const results = {};
  for (const [id,result] of Object.entries(raw.results)) {
    const goal = goals.find(goal => goal.id === id && goal.area === spec.code);
    if (!goal || !result || !validTime(result.at)) fail('Revisa el resultado y la hora.');
    const note = text(result.note ?? '');
    if (['cleaning','support'].includes(spec.kind)) {
      if (!['ready','pending'].includes(result.status)) fail('Selecciona el estado de la tarea.');
      results[id] = {status:result.status, at:result.at, note};
    } else {
      const quantity = number(result.quantity);
      const completedAt = result.completedAt || '';
      if (completedAt && (!validTime(completedAt) || completedAt > result.at || quantity < goal.quantity)) fail('Revisa la hora en que se alcanzó la meta.');
      results[id] = {quantity, at:result.at, completedAt, note};
    }
  }
  return {person:required(raw.person,100), checked:[...new Set(raw.checked)], fields, results};
}
function directionPassword(user, password) {
  if (!['miguel','lilian'].includes(user.id)) fail('Esta acción corresponde a Dirección.',403);
  const account = auth.settings().users.find(item => item.id === user.id);
  const configuredHash = account && user.id === 'miguel'
    ? process.env.MIGUEL_DIRECTION_PASSWORD_HASH || account.hash
    : account?.hash;
  const hash = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(configuredHash || '');
  if (!hash) fail('Hace falta configurar la contraseña individual de esta cuenta de Dirección.',503);
  if (typeof password !== 'string' || password.length < 12 || password.length > 128
      || !timingSafeEqual(scryptSync(password,hash[1],64),Buffer.from(hash[2],'hex'))) {
    fail('Confirma la contraseña individual de Dirección.',403);
  }
}
const tabs = {
  live:{id:2621, title:'Cuadernos diarios'},
  test:{id:2622, title:'Prueba cuadernos diarios'}
};

function createStore(call = sheets, test = false) {
  const tab = test ? tabs.test : tabs.live;
  const range = '/values/' + encodeURIComponent("'" + tab.title + "'!A2:F");
  async function read() {
    try {
      const response = await call(range);
      return (response.values || []).filter(row => row[5]).map(row => JSON.parse(row[5]));
    } catch (error) {
      if (error.http !== 400) throw error;
      const metadata = await call('?fields=sheets.properties(title,sheetId)');
      if (metadata.sheets?.some(sheet => sheet.properties.title === tab.title)) throw error;
      return [];
    }
  }
  async function ensureTab() {
    const metadata = await call('?fields=sheets.properties(title,sheetId)');
    const saved = metadata.sheets?.find(sheet => sheet.properties.title === tab.title);
    if (saved?.properties.sheetId === tab.id) return;
    if (saved || metadata.sheets?.some(sheet => sheet.properties.sheetId === tab.id)) fail('La pestaña de Cuadernos necesita revisión.',503);
    const values = ['Fecha','Revisión','Evento','Responsable','Hora','Registro']
      .map(stringValue => ({userEnteredValue:{stringValue}}));
    try {
      await call(':batchUpdate',{requests:[
        {addSheet:{properties:{sheetId:tab.id,title:tab.title,gridProperties:{frozenRowCount:1}}}},
        {updateCells:{start:{sheetId:tab.id,rowIndex:0,columnIndex:0},rows:[{values}],fields:'userEnteredValue'}}
      ]});
    } catch (error) {
      if (error.http !== 400 || !(await call('?fields=sheets.properties(title,sheetId)')).sheets?.some(sheet =>
        sheet.properties.sheetId === tab.id && sheet.properties.title === tab.title)) throw error;
    }
  }
  async function append(event) {
    await ensureTab();
    const name = 'chicania_cuaderno_' + (test ? 'test_' : '') + event.date.replaceAll('-','_') + '_v' + event.revision;
    const values = [event.date,event.revision,event.action,event.actor,event.at,JSON.stringify(event)]
      .map(value => ({userEnteredValue:{stringValue:String(value)}}));
    try {
      await call(':batchUpdate',{requests:[
        {addNamedRange:{namedRange:{name,range:{sheetId:tab.id,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},
        {appendCells:{sheetId:tab.id,rows:[{values}],fields:'userEnteredValue'}}
      ]});
    } catch (error) {
      const written = (await read()).find(row => row.date === event.date && row.revision === event.revision);
      if (written?.operation === event.operation && written.actorId === event.actorId) return;
      if (written) fail('Otra persona modificó el día. Recarga antes de guardar.',409);
      throw error;
    }
  }
  async function confirm(event) {
    for (const delay of [0,150,450]) {
      if (delay) await wait(delay);
      const records = await read();
      const written = records.find(row => row.date === event.date && row.revision === event.revision);
      if (written && isDeepStrictEqual(written,event)) return records;
      if (written) fail('Otra persona modificó el día. Recarga antes de guardar.',409);
    }
    fail('Google Sheets todavía no devuelve este registro. Reintenta el mismo guardado.',503);
  }
  return {read,append,confirm};
}

const evaluationStart = '2026-12-02';
function shiftDay(date, offset) {
  const value = new Date(date+'T00:00:00Z');
  value.setUTCDate(value.getUTCDate()+offset);
  return value.toISOString().slice(0,10);
}
function weeklySales(events,date) {
  const week = weekStart(date);
  const entries = events.filter(event => event.date >= week && event.date <= date)
    .sort((a,b) => a.date.localeCompare(b.date) || a.revision-b.revision);
  const target = entries.findLast(event => event.action === 'sales-week')?.data.quantity ?? null;
  const daily = new Map();
  for (const event of entries) {
    if (event.action !== 'capture' || event.area !== 'supervision') continue;
    const result = event.data.results[salesGoalId];
    if (result) daily.set(event.date,{quantity:result.quantity,at:result.at});
    else daily.delete(event.date);
  }
  const days = [...daily].map(([date,result]) => ({date,...result}));
  const cents = days.reduce((sum,day) => sum+Math.round(day.quantity*100),0);
  return {week,through:date,target,total:cents/100,days};
}
function weeklyReport(events, sunday, today) {
  if (!validDate(sunday) || new Date(sunday+'T00:00:00Z').getUTCDay() !== 0 || sunday < evaluationStart) {
    fail('Selecciona un domingo de cierre válido.');
  }
  if (sunday >= today) fail('El reporte se puede emitir a partir del lunes siguiente.',409);
  const monday = weekStart(sunday);
  const from = monday < evaluationStart ? evaluationStart : monday;
  const dates = [];
  for (let day=from; day<=sunday; day=shiftDay(day,1)) dates.push(day);
  const scoped = events.filter(event => event.date >= from && event.date <= sunday
    || event.action === 'agreement' && event.week === monday
    || event.action === 'sales-week' && event.date <= sunday && weekStart(event.date) === monday);
  const days = dates.map(date => makeView(scoped,date));
  const agreements = days.at(-1).agreements;
  return {from,to:sunday,delivery:shiftDay(sunday,1),dates,salesWeek:weeklySales(scoped,sunday),areas:catalog.map(spec => {
    const people = new Map();
    const missing = [];
    for (const day of days) {
      const capture = day.captures[spec.code];
      if (!capture) {missing.push(day.date);continue;}
      const person = capture.data.person;
      const key = person.toLocaleLowerCase('es-MX').replace(/\s+/g,' ');
      if (!people.has(key)) people.set(key,{name:person,days:[]});
      people.get(key).days.push({date:day.date,checked:capture.data.checked,fields:capture.data.fields,
        results:capture.data.results,goals:day.goals.filter(goal=>goal.area===spec.code),
        review:day.reviews[spec.code] || null});
    }
    return {code:spec.code,missing,people:[...people.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')),
      agreement:agreements[spec.code] || null};
  })};
}

function makeView(events,date) {
  const byDate = events.filter(event => event.date === date).sort((a,b) => a.revision-b.revision);
  const goals = byDate.findLast(event => event.action === 'plan')?.data || [];
  const captures = {}, reviews = {}, agreements = {};
  const week = weekStart(date);
  for (const event of byDate) {
    if (event.action === 'capture') {
      if (!isDeepStrictEqual(captures[event.area]?.data,event.data)) delete reviews[event.area];
      captures[event.area] = {data:event.data,actor:event.actor,at:event.at};
    }
    if (event.action === 'verify') reviews[event.area] = {data:event.data,actor:event.actor,at:event.at};
  }
  for (const event of events) {
    if (event.action === 'agreement' && (event.week || weekStart(event.date)) === week) {
      const old = agreements[event.area];
      if (!old || event.date > old.date || (event.date === old.date && event.revision > old.revision)) {
        agreements[event.area] = {data:event.data,actor:event.actor,at:event.at,date:event.date,revision:event.revision};
      }
    }
  }
  const lastPlan = events.filter(event => event.action === 'plan' && event.date < date
    && new Date(event.date).getUTCDay() === new Date(date).getUTCDay())
    .sort((a,b) => b.date.localeCompare(a.date) || b.revision-a.revision)[0];
  return {date,week,salesWeek:weeklySales(events,date),revision:byDate.at(-1)?.revision || 0,confirmed:byDate.some(event => event.action === 'plan'),
    goals,captures,reviews,agreements,suggestions:lastPlan?.data || [], suggestionDate:lastPlan?.date || null};
}

function createHandler({clock = () => new Date(), storeFor = test => createStore(sheets,test),
  authenticate = auth.authenticate, authorizeDirection = directionPassword} = {}) {
  return async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      if (!['GET','POST'].includes(req.method)) fail('Método no permitido.',405);
      const user = authenticate(req);
      if (user.role !== 'manager') fail('Acceso reservado a Supervisión.',403);
      const body = req.body || {};
      if (req.method === 'POST') {
        let origin;
        try { origin = new URL(req.headers.origin); } catch {}
        if (origin?.host !== req.headers.host || req.headers['sec-fetch-site'] === 'cross-site') fail('Origen no permitido.',403);
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) fail('Se requiere JSON.',415);
        if (Buffer.byteLength(JSON.stringify(body)) > 30000) fail('El registro supera el tamaño permitido.',413);
      }
      const test = req.query?.test === '1';
      if (req.method === 'POST' && test !== (body.test === '1')) {
        fail('El modo del formulario cambió. Recarga antes de guardar.',409);
      }
      if (test && user.id !== 'miguel') fail('Prueba disponible para Dirección.',403);
      const now = clock();
      const today = formatter.format(now);
      const date = (req.method === 'GET' ? req.query?.date : body.date) || today;
      if (!validDate(date) || date > today) fail('Elige una fecha válida.');
      const store = storeFor(test);
      const events = await store.read();
      if (req.method === 'GET' && req.query?.report) {
        return res.status(200).json(weeklyReport(events,req.query.report,today));
      }
      const view = makeView(events,date);
      const response = (state, records = events) => ({...state,previousWeek:shiftDay(state.week,-7),
        previousAgreements:makeView(records,shiftDay(state.week,-7)).agreements,today,actor:user.name,direction:['miguel','lilian'].includes(user.id),directionPasswordRequired:!test,canWrite:date === today || test});
      if (req.method === 'GET') return res.status(200).json(response(view));
      if (!(date === today || test)) fail('El historial es de consulta. Registra el turno actual.',409);
      if (!validId(body.operation) || !Number.isSafeInteger(body.revision) || body.revision < 0) fail('Registro o revisión inválidos.');
      function saved(records,event) {
        // A receipt is only built from a record read out of the same Sheets partition as GET.
        const mode = test ? 'test' : 'live';
        const receipt = {mode, sheet:tabs[mode].title, date:event.date, revision:event.revision,
          operation:event.operation, area:event.area, action:event.action, at:event.at, week:event.week || null};
        console.info('Cuadernos confirmado en Sheets:',mode,event.date,event.action,event.area,event.operation);
        return res.status(200).json({...response(makeView(records,date),records),receipt});
      }
      const previous = events.find(event => event.date === date && event.operation === body.operation && event.actorId === user.id);
      if (previous) {
        if (previous.action !== body.action || previous.area !== (body.area || '')) fail('La operación ya se usó.',409);
        return saved(events,previous);
      }
      if (body.revision !== view.revision) fail('Otra persona modificó el día. Recarga antes de guardar.',409);
      const spec = catalog.find(area => area.code === body.area);
      if (body.action !== 'plan' && !spec) fail('Área inválida.');
      let data, week;
      switch (body.action) {
        case 'plan':
          data = cleanGoals(body.data);
          for (const old of view.goals) {
            if (view.captures[old.area]?.data.results[old.id]
              && !isDeepStrictEqual(data.find(item => item.id === old.id),old)) {
              fail('Una meta con resultado capturado ya no se puede modificar.',409);
            }
          }
          break;
        case 'sales-week':
          if (spec.kind !== 'supervision') fail('La meta de venta semanal corresponde a Supervisión.');
          data = {quantity:number(body.data?.quantity,0.01)};
          break;
        case 'capture':
          data = cleanCapture(body.data,spec,view.goals);
          break;
        case 'verify':
          if (spec.kind === 'supervision' && !test) authorizeDirection(user,body.password);
          if (!view.captures[spec.code]) fail('Primero guarda la captura del cuaderno.',409);
          if (!['verified','correction'].includes(body.data?.status)) fail('Selecciona un resultado válido.');
          data = {status:body.data.status,note:text(body.data.note ?? '')};
          if (data.status === 'correction' && !data.note) fail('Escribe qué queda por corregir.');
          break;
        case 'agreement':
          week = body.week || weekStart(date);
          if (![weekStart(date),shiftDay(weekStart(date),-7)].includes(week)) fail('Selecciona esta semana o la anterior.');
          if (spec.kind === 'supervision' && !test) authorizeDirection(user,body.password);
          data = {seen:text(body.data?.seen ?? ''),proposal:text(body.data?.proposal ?? ''),agreement:text(body.data?.agreement ?? '')};
          if (!Object.values(data).some(Boolean)) fail('Escribe una nota o el acuerdo de la charla.');
          break;
        default:
          fail('Acción inválida.');
      }
      const event = {date,revision:view.revision+1,operation:body.operation,area:spec?.code || '',action:body.action,
        data,...(week?{week}:{}),actor:user.name,actorId:user.id,at:now.toISOString()};
      await store.append(event);
      return saved(await store.confirm(event),event);
    } catch (error) {
      if (!error.status) console.error('Cuadernos Sheets request failed:',error.http || error.name);
      return res.status(error.status || 503).json({error:error.status ? error.message : 'No se pudo conectar con Drive. Conserva tu captura y vuelve a intentar.'});
    }
  };
}
module.exports = {createHandler,createStore,makeView,weeklyReport};
