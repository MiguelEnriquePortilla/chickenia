'use strict';
const production=require('./production-daily');
const fields=['previousRaw','previousCooked','plan1','done1','plan2','done2','closingCooked','closingRaw','receivedRaw','done3'];
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const validDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
function createStore(call,{sheetId,tab,test=false}){
 async function load(date){
  const result=await call('/values/'+encodeURIComponent("'"+tab.replaceAll("'","''")+"'!A2:F"));
  let latest;
  for(const row of result.values||[]){
   if(row[0]!==date||!row[5])continue;
   const record=JSON.parse(row[5]);
   if(!latest||record.revision>latest.revision)latest=record;
  }
  return latest;
 }
 function service(actor){
  if(!['local-test','production'].includes(actor.environment)||actor.business!=='chicanito')fail('Produccion no disponible.',403);
  async function get(date){
   if(!validDate(date))fail('Fecha invalida.');
   const current=await load(date)||{revision:0,data:production.blank(),finalized:false};
   const data=production.chickens(current.data);
   return {environment:actor.environment,date,revision:current.revision,data,finalized:current.finalized,...(current.updated_at?{updated_at:current.updated_at}:{}),catalog:production.captureCatalog(data),totals:production.calculate(data)};
  }
  async function save({date,revision,data,finalize=false}){
   if(!actor.canWrite)fail('Sin permiso de escritura.',403);
   if(!validDate(date)||!Number.isSafeInteger(revision)||revision<0||typeof finalize!=='boolean')fail('Fecha o version invalida.');
   const parsed=production.schema.parse(production.chickens(data));
   const totals=production.calculate(parsed);
   if(finalize&&!totals.canFinalize)fail('Faltan datos: '+totals.missing.join(', '));
   const current=await load(date);
   if((current?.revision||0)!==revision||current?.finalized)fail('La captura cambio o ya fue finalizada. Recupera la version guardada.',409);
   if(current){
    const previous=production.chickens(current.data);
    for(const line of parsed.lines){
     const old=previous.lines.find(row=>row.id===line.id);
     if(old&&old.unit!==line.unit&&fields.some(key=>old[key]!=null)&&fields.some(key=>line[key]!=null))fail('Para cambiar unidad, vacia primero las cantidades del producto y vuelve a capturarlas con la unidad correcta.');
    }
   }
   const record={date,revision:revision+1,data:parsed,finalized:finalize,actor:actor.id,updated_at:new Date().toISOString()};
   const name='chickenia_production_'+(test?'test_':'')+date.replaceAll('-','_')+'_v'+record.revision;
   const range={sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1};
   const values=[date,record.revision,finalize,actor.id,record.updated_at,JSON.stringify(record)].map(value=>({userEnteredValue:{stringValue:String(value)}}));
   try{await call(':batchUpdate',{requests:[{addNamedRange:{namedRange:{name,range}}},{appendCells:{sheetId,rows:[{values}],fields:'userEnteredValue'}}]});}
   catch(error){if(error.http===400&&(await load(date))?.revision>=record.revision)fail('La captura cambio o ya fue finalizada. Recupera la version guardada.',409);throw error;}
   return {environment:actor.environment,saved:true,date,revision:record.revision,finalized:finalize,data:parsed,catalog:production.captureCatalog(parsed),totals};
  }
  return {get,save};
 }
 return {service};
}
const CUTOVER='2026-11-29';
const sheets=require('./google-sheets').bind(null,'1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
function configured(test=false){return createStore(sheets,test?{sheetId:2606,tab:'Prueba prod diaria',test:true}:{sheetId:2605,tab:'Produccion diaria'});}
module.exports={createStore,configured,CUTOVER};
