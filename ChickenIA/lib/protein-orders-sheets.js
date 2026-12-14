'use strict';
const {randomUUID,createHash}=require('node:crypto');
const sheets=require('./google-sheets').bind(null,'1YdwszFfzWVH5N_Tp6g4jkBc-y4pguoJfOzPfz0AVFQo');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const lock=value=>createHash('sha256').update(value).digest('hex');
function createStore(call=sheets,{test=false,kind='proteins'}={}){
 const vegetables=kind==='vegetables';
 const branch=vegetables?'Vegetales':'Proteínas';
 const ids=new Set(require('./cedis-inventory').catalog.filter(item=>item.branch===branch).map(item=>item.id));
 const prefix=vegetables?'vegetable_order_v1':'protein_order_v1';
 const sheet=test?2602:vegetables?2604:2603;
 const tab=test?'Pruebas':vegetables?"'Pedidos Vegetales'":"'Pedidos Prote\u00ednas'";
 async function load(){
  const result=await call('/values/'+encodeURIComponent(tab+'!A2:F'));
  const events=(result.values||[]).filter(row=>row[0]===prefix&&row[5]).map(row=>JSON.parse(row[5]));
  const byId=new Map(),adjustments=[];
  for(const event of events){
   if(event.kind==='create')byId.set(event.order.id,event.order);
   if(event.kind==='amend'){
    const order=byId.get(event.orderId);
    if(order){order.actual[event.product]=event.after;order.lines[event.product]=event.after;order.revision=event.revision;adjustments.unshift(event);}
   }
  }
  return {events,orders:[...byId.values()].reverse(),adjustments};
 }
 async function save(input,user,day){
  if(!/^[0-9a-f-]{36}$/i.test(input.requestId||''))fail('Solicitud inválida.');
  const state=await load();
  if(state.events.some(event=>event.requestId===input.requestId))return state;
  if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>ids.size||input.lines.some(line=>!ids.has(line.id)||!Number.isFinite(line.qty)||line.qty<0||line.qty>1000000||Math.abs(Math.round(line.qty*1000)-line.qty*1000)>1e-7)||new Set(input.lines.map(line=>line.id)).size!==input.lines.length)fail('Revisa los productos y cantidades.');
  let event,versionLock;
  if(input.action==='request-delivered'){
   if(!input.lines.some(line=>line.qty>0))fail('Escribe una cantidad mayor a cero.');
   const lines=Object.fromEntries(input.lines.map(({id,qty})=>[id,qty]));
   const order={id:randomUUID(),type:'request',date:day,movementDate:day,movementAt:new Date().toISOString(),movedBy:user.name,actor:user.name,receivedAtCapture:true,transferStock:true,actual:{...lines},lines,revision:1};
   event={kind:'create',requestId:input.requestId,order};
  }else if(input.action==='amend-quantity'){
   const order=state.orders.find(item=>item.id===input.orderId),line=input.lines[0];
   if(!order||order.revision!==input.revision)fail('El pedido cambió. Recarga y revisa.',409);
   if(input.lines.length!==1||!Object.hasOwn(order.actual,line.id)||!input.note?.trim()||input.note.length>1000||order.actual[line.id]===line.qty)fail('Revisa la cantidad y escribe el motivo.');
   versionLock='version_'+lock(order.id+'_'+order.revision);
   event={kind:'amend',requestId:input.requestId,orderId:order.id,product:line.id,before:order.actual[line.id],after:line.qty,date:order.date,at:new Date().toISOString(),actor:user.name,note:input.note.trim(),revision:order.revision+1};
  }else fail('Operación no válida.');
  const range={sheetId:sheet,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1};
  const names=['request_'+lock(input.requestId),...(versionLock?[versionLock]:[])];
  const requests=names.map(name=>({addNamedRange:{namedRange:{name:('chickenia_'+(test?'test_':'')+(vegetables?'vegetable_':'protein_'))+name,range}}}));
  const values=[prefix,day,event.kind,user.name,new Date().toISOString(),JSON.stringify(event)].map(value=>({userEnteredValue:{stringValue:value}}));
  requests.push({appendCells:{sheetId:sheet,rows:[{values}],fields:'userEnteredValue'}});
  try{await call(':batchUpdate',{requests});}catch(error){
   if(error.http===400){const latest=await load();if(latest.events.some(row=>row.requestId===input.requestId))return latest;fail('El pedido cambió. Recarga y revisa.',409);}
   throw error;
  }
  return load();
 }
 return {load,save};
}
module.exports={createStore};
