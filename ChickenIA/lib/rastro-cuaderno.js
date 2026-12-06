'use strict';
const { randomUUID } = require('node:crypto');
const { InventoryError, today } = require('./inventory-domain');
const source = require('./google-sheets').bind(null, '1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
const title = 'Cuaderno semanal de Rastro', sheetId = 2618;
const products = ['merpol','bachoco','cpik'];
const numbers = ['loose','previous','incoming','morning','noon'];
const signatures = ['rastro','chicanito'];
const fail = (message, status = 422) => { throw new InventoryError(message, status); };
function week(day){
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) fail('Elige una fecha válida.');
  const d = new Date(day+'T12:00:00Z');
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10)!==day) fail('Elige una fecha válida.');
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}
function validate(input, monday, currentDay){
  if (!Array.isArray(input) || input.length > 21) fail('Revisa los renglones del cuaderno.');
  const used = new Set();
  return input.map(row=>{
    if (!row || typeof row !== 'object' || !products.includes(row.product) || week(row.date)!==monday || row.date>currentDay) fail('Revisa el producto y la fecha.');
    const key = row.product + row.date;
    if (used.has(key)) fail('El mismo día y producto no pueden repetirse.');
    used.add(key);
    const out={product:row.product,date:row.date};
    for (const field of numbers){
      const v = row[field];
      if (v == null){ out[field] = null; continue; }
      if (field==='loose' && row.product==='cpik') fail('Costilla se registra en kilos.');
      if (typeof v!=='number' || !Number.isFinite(v) || v<0 || v>1000000 || Math.abs(Math.round(v*1000)-v*1000)>0.000001) fail('Usa cantidades positivas o cero, con hasta tres decimales.');
      out[field]=v;
    }
    for(const field of signatures){
      const v=row[field]??'';
      if(typeof v!=='string'||v.trim().length>100) fail('Revisa las firmas capturadas.');
      out[field]=v.trim();
    }
    return out;
  }).filter(row=>numbers.some(k=>row[k]!==null)||signatures.some(k=>row[k]))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.product.localeCompare(b.product));
}
function createStore(call=source){
  const headers=['Semana','Versión','Registro','Fecha de captura','Capturó','Datos'];
  const stringCell=value=>({userEnteredValue:{stringValue:String(value)}});
  const tab = async ()=>((await call('?fields=sheets(properties(sheetId,title)')).sheets||[]).find(s=>s.properties.title===title)?.properties;
  async function ensure(){
    let s = await tab();
    if(s) return s;
    try{
      await call(':batchUpdate',{requests:[
        {addSheet:{properties:{sheetId,title}}},
        {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:headers.map(stringCell)}],fields:'userEnteredValue'}}
      ]});
    }catch(err){ s=await tab();if(!s)throw err; }
    return s || { sheetId };
  }
  async function load(monday,s){
    if(!s)return [];
    const result=await call('/values/'+encodeURIComponent("'"+title+"'!A2:F"));
    return (result.values||[]).filter(row=>row[0]===monday).map(row=>({
      revision:Number(row[1]), requestId:row[2], rows:JSON.parse(row[5])
    })).sort((a,b)=>a.revision-b.revision);
  }
  const view=(monday,record)=>({monday,revision:record?.revision??0,rows:record?.rows??[]});
  async function handle(day,user,body,clock=today(new Date())){
    const monday=week(day||clock);
    if(monday>clock)fail('La semana todavía no empieza.');
    const existing=await tab();
    const versions=await load(monday,existing);
    const current=versions.at(-1);
    const before=await load(week(new Date(Date.parse(monday)-86400000).toISOString().slice(0,10)),existing);
    function result(record){
      return {...view(monday,record),priorRows:before.at(-1)?.rows??[],today:clock};
    }
    if(body===undefined)return result(current);
    if(!Number.isSafeInteger(body.revision)||body.revision<0||typeof body.requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.requestId))fail('Vuelve a abrir el cuaderno.');
    const rows=validate(body.rows,monday,clock);
    const isRetry=items=>{
      const old=items.find(item=>item.requestId===body.requestId);
      if(old&&JSON.stringify(rows)!==JSON.stringify(old.rows))fail('La solicitud ya fue usada.',409);
      return old;
    };
    if(isRetry(versions))return result(current);
    if((current?.revision??0)!==body.revision)fail('Otra persona guardó cambios. Recarga el cuaderno antes de guardar.',409);
    if(JSON.stringify(rows)===JSON.stringify(current?.rows??[]))return result(current);
    const s=existing||await ensure();
    const revision=body.revision+1;
    const range={sheetId:s.sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1};
    const names=[monday.replaceAll('-','_')+'_v'+revision,body.requestId.replaceAll('-','_')];
    try{
      await call(':batchUpdate',{requests:[
        ...names.map(name=>({addNamedRange:{namedRange:{name:'chickenia_rastro_cuaderno_'+name,range}}})),
        {appendCells:{sheetId:s.sheetId,rows:[{values:[monday,revision,body.requestId,new Date().toISOString(),user.name,JSON.stringify(rows)].map(stringCell)}],fields:'userEnteredValue'}}
      ]});
    }catch(err){
      if(err.http===400){
        const updated=await load(monday,s);
        if(isRetry(updated))return result(updated.at(-1));
        if(updated.at(-1)?.revision>=revision)fail('Otra persona guardó cambios. Recarga el cuaderno antes de guardar.',409);
      }
      throw err;
    }
    return result({revision,rows});
  }
  return {handle};
}
module.exports={createStore,week,validate};
