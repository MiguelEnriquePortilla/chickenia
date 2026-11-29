'use strict';
const {createHash}=require('node:crypto');
const {applyOperation,InventoryError}=require('./inventory-domain');
const hash=value=>createHash('sha256').update(value).digest('hex');
function stable(value){
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
function repository(call,{sheetId,tab}){
 async function read(){
  const response=await call('/values/'+encodeURIComponent("'"+tab.replaceAll("'","''")+"'!A2:E"));
  const grouped=new Map();
  for(const [version,id,index,total,chunk] of response.values||[]){
   if(!id||chunk===undefined)continue;
   const key=version+':'+id;
   if(!grouped.has(key))grouped.set(key,{parts:[],total:Number(total)});
   grouped.get(key).parts[Number(index)]=chunk;
  }
  const records=[];
  for(const group of grouped.values()){
   if(group.parts.length!==group.total||Array.from({length:group.total},(_,i)=>group.parts[i]).some(value=>value===undefined))throw new InventoryError('Registro de inventario incompleto.',503);
   records.push(JSON.parse(group.parts.join('')));
  }
  return records.sort((a,b)=>a.version-b.version);
 }
 async function append(record,locks){
  const encoded=JSON.stringify(record),chunks=encoded.match(/(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]){1,15000}/g)||[''];
  const range={sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1};
  const requests=locks.map(key=>({addNamedRange:{namedRange:{name:'chickenia_inventory_'+sheetId+'_'+key,range}}}));
  const rows=chunks.map((chunk,index)=>({values:[record.version,record.id,index,chunks.length,chunk].map(value=>({userEnteredValue:{stringValue:String(value)}}))}));
  requests.push({appendCells:{sheetId,rows,fields:'userEnteredValue'}});
  await call(':batchUpdate',{requests});
 }
 async function initialize({version,data}){
  if(!Number.isInteger(version)||version<0||!data||!Array.isArray(data.items))throw new InventoryError('Se requiere un inventario inicial verificado.');
  if((await read()).length)throw new InventoryError('El inventario ya fue inicializado.',409);
  try{await append({id:'initial',version,data},['initialized']);}catch(error){if(error.http===400)throw new InventoryError('El inventario ya fue inicializado.',409);throw error;}
 }
 async function snapshot(){
  const records=await read(),latest=records.at(-1);
  if(!latest)throw new InventoryError('Inventario no inicializado.',503);
  return {version:latest.version,data:latest.data};
 }
 async function history(before=2147483647){return (await read()).filter(r=>r.event&&r.version<before).reverse().slice(0,50).map(r=>({version:r.version,data:r.event}));}
 async function dailyEvents(day,version){return (await read()).filter(r=>r.event&&r.event.date===day&&r.version<=version).map(r=>({version:r.version,data:r.event}));}
 async function execute(command,actor){
  if(!command||typeof command.id!=='string'||!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(command.id))throw new InventoryError('Identificador de operacion invalido.');
  if(!Number.isInteger(command.version)||command.version<0)throw new InventoryError('Version invalida.');
  if(Object.keys(command).some(key=>key.startsWith('_')))throw new InventoryError('Campo reservado.');
  const fingerprint=hash(stable(command));
  const repeated=records=>{
   const record=records.find(r=>r.id===command.id);
   if(!record)return null;
   if(record.actor!==actor.id||record.fingerprint!==fingerprint)throw new InventoryError('Identificador ya usado para otro registro.',409);
   return {version:record.version,event:record.event,repeated:true};
  };
  const records=await read(),prior=repeated(records);
  if(prior)return prior;
  const current=records.at(-1);
  if(!current)throw new InventoryError('Inventario no inicializado.',503);
  if(current.version!==command.version)throw new InventoryError('Otra persona actualizo el inventario. Recarga y revisa.',409);
  let target;
  if(command.type==='reverse'){
   target=records.find(r=>r.id===command.target)?.event;
   if(!target||records.some(r=>r.reversed===command.target))throw new InventoryError('Registro inexistente o ya corregido.',409);
  }
  const result=applyOperation(current.data,{...command,_target:target},actor);
  const record={id:command.id,version:current.version+1,data:result.state,event:result.event,actor:actor.id,fingerprint,...(target?{reversed:target.id}:{})};
  try{await append(record,['version_'+record.version,'event_'+hash(command.id)]);}
  catch(error){if(error.http===400){const priorRetry=repeated(await read());if(priorRetry)return priorRetry;throw new InventoryError('El saldo cambio. Actualiza y vuelve a revisar.',409);}throw error;}
  return {version:record.version,event:record.event};
 }
 return {initialize,snapshot,history,dailyEvents,execute};
}
module.exports={repository};
