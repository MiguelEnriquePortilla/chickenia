'use strict';
const paper=require('./production-paper');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const validDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
function createStore(call,{sheetId,tab,test=false}){
 async function load(){
  const result=await call('/values/'+encodeURIComponent("'"+tab.replaceAll("'","''")+"'!A2:F"));
  return (result.values||[]).filter(row=>row[0]&&row[5]).map(row=>JSON.parse(row[5]));
 }
 async function get(date){
  if(!validDate(date))fail('Fecha invalida.');
  const records=(await load()).filter(row=>row.date===date).sort((a,b)=>b.revision-a.revision);
  return {date,revision:records[0]?.revision||0,lines:paper.readLines(records[0]?.lines),catalog:paper.catalog};
 }
 async function save({date,revision,lines},actor){
  if(!validDate(date)||!Number.isSafeInteger(revision)||revision<0)fail('Fecha o version invalida.');
  const parsed=paper.validate(lines);
  const current=await get(date);
  if(current.revision!==revision)fail('La captura cambio. Recarga antes de continuar.',409);
  const record={date,revision:revision+1,lines:parsed,actor,updated_at:new Date().toISOString()};
  const name='chickenia_paper_'+(test?'test_':'')+date.replaceAll('-','_')+'_v'+record.revision;
  const range={sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1};
  const values=[date,record.revision,'produccion',actor,record.updated_at,JSON.stringify(record)].map(value=>({userEnteredValue:{stringValue:String(value)}}));
  try{await call(':batchUpdate',{requests:[{addNamedRange:{namedRange:{name,range}}},{appendCells:{sheetId,rows:[{values}],fields:'userEnteredValue'}}]});}
  catch(error){if(error.http===400&&(await get(date)).revision>=record.revision)fail('La captura cambio. Recarga antes de continuar.',409);throw error;}
  return {date,revision:record.revision,lines:parsed,catalog:paper.catalog};
 }
 async function range(from,to){
  if(!validDate(from)||!validDate(to)||from>to)fail('Fechas invalidas.');
  const latest=new Map();
  for(const record of await load())if(record.date>=from&&record.date<=to&&(!latest.has(record.date)||latest.get(record.date).revision<record.revision))latest.set(record.date,record);
  return [...latest.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(record=>({date:record.date,data:record.lines}));
 }
 return {get,save,range};
}
const CUTOVER='2026-11-29';
const sheets=require('./google-sheets').bind(null,'1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
function configured(test=false){return createStore(sheets,test?{sheetId:2608,tab:'Prueba prod areas',test:true}:{sheetId:2607,tab:'Produccion areas'});}
module.exports={createStore,configured,CUTOVER};
