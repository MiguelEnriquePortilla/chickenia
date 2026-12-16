'use strict'
function stockCheck(x){
 const reasons=[]
 if(x.qty<0)reasons.push('Saldo negativo. Cuenta antes de pedir.')
 if(/no usar/i.test(x.name))reasons.push('Ficha marcada como inactiva. Revisa duplicados.')
 if(/soya/i.test(x.name)&&x.unit==='kg')reasons.push('Soya en kg y en litros en ChickenIA. Confirma la presentación.')
 if(x.week==null||x.out==null||x.six==null||x.three==null||x.close==null)reasons.push('Faltan movimientos comparables.')
 else if(x.out<=0||x.six<=0){
  if(x.sent>0)reasons.push('Hay envíos desde CEDIS sin salida reciente. Revisa recetas y sucursal.')
  else if(x.bought>0)reasons.push('Hay compras sin salida reciente. Revisa existencias.')
  else if(x.qty>0)reasons.push('Sin salidas recientes. Revisa conteo y recetas.')
 }else if(x.three<=0||x.three>=x.six||x.three/x.six<.15||x.three/x.six>.85||x.close<0||x.six>x.week+.001||x.week>x.out+.001)
  reasons.push('Movimiento irregular. Separa ajustes y consumo real.')
 if(x.sent==null)reasons.push('Faltan traspasos.')
 if(['84','267','268'].includes(x.id))reasons.push('Confirma pollos, piezas y transformaciones en Rastro antes de calcular.')
 if(x.six>0&&x.qty*6/x.six>90)reasons.push('Más de 90 días al ritmo reciente. Comprueba unidades y conteo.')
 if(!x.unit)reasons.push('Falta unidad.')
 const rate=!reasons.length&&x.out>0&&x.week>0?x.six/6:null
 const idle=x.idle>=15&&x.qty>0&&x.sent===0&&x.bought===0&&!/no usar/i.test(x.name)
 return {...x,reasons,rate,idleDays:idle?x.idle:0,value:x.cost*x.qty}
}
function purchasePlan({qty,rate,days,extra,lead,pending,price,factor,pieces=false}){
 if(![qty,rate,days,extra,lead,pending,factor].every(Number.isFinite)||qty<0||rate<=0||days<1||lead<0||pending<0||factor<=0||extra<=-100||price!==null&&(!Number.isFinite(price)||price<0))return null
 const daily=rate*(1+extra/100),today=daily*factor
 const free=qty+pending
 const cover=free<today?free/today:1+(free-today)/daily
 const demand=today+daily*(lead+days-1)
 const scale=pieces?1:1000
 const buy=Math.max(0,Math.ceil((demand-free)*scale-1e-8)/scale)
 return {cover,buy,demand,wait:Math.max(0,Math.floor(cover-lead)),short:cover<lead,total:price==null?null:price*buy}
}
if(typeof module!=='undefined')module.exports={stockCheck,purchasePlan}
function renderFudiStock(r,{card,add,mx,fmt,name,date,day,yesterday,orders,g,s}){
 const q='¿Qué tengo de más y qué me hace falta?'
 if(!r?.rows?.length||r.end!==yesterday||r.day!==day(yesterday,1)){
  return card(q,'Corte pendiente',s?.count?fmt(s.count)+' negativos · '+date(s.day):'Esperando inventario','Espera el nuevo corte antes de calcular un pedido.')
 }
 const all=r.rows.map(stockCheck)
 const factor=g?.now.end===yesterday&&g.now.orders&&orders>0?28*orders/g.now.orders:1
 const plan=(x,days=3)=>purchasePlan({qty:x.qty,rate:x.rate,days,extra:0,lead:0,pending:0,price:x.price,factor})
 const candidates=all.filter(x=>x.rate).sort((a,b)=>plan(a).cover-plan(b).cover)
 const idle=all.filter(x=>x.idleDays).sort((a,b)=>b.value-a.value)
 const issues=all.filter(x=>x.reasons.length).sort((a,b)=>Number(b.sent>0&&!b.six)-Number(a.sent>0&&!a.six)||b.value-a.value)
 const urgent=candidates.filter(x=>plan(x).buy>0)
 const qty=(v,x)=>fmt(+v.toFixed(3))+' '+(x.unit==='p'?'pzas':x.unit)
 const money=v=>mx(v,2)
 const box=card(q,urgent.length?urgent.length+' por revisar':idle.length+' sin salida',urgent.length?'Para cubrir 3 días\n'+idle.length+' sin rotación aparente':'Revisa antes de surtir',
  'Poster · Todos los almacenes · '+date(r.day)+' a las '+new Date(r.updated).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit',timeZone:'America/Mexico_City'})+' · Movimientos hasta '+date(r.end))
 box.classList.add('fb','fo','fh','fsupply')
 const nav=add(box,'div','fm-nav'),body=add(box,'div','fo-body')
 let active=0,filter=30,mode=0,chosen=urgent[0]||candidates[0]||all[0]
 const saved=new Map(),forms=new Map()
 function btn(p,t,fn,cls='fb-action'){
  const b=add(p,'button',cls,t);b.type='button';b.onclick=fn;return b
 }
 function go(i){active=i;draw();nav.scrollIntoView({block:'start'})}
 const tabs=['¿Qué compro hoy?','¿Cuánto dura?','Inventario muerto','¿Algo no cuadra?','Plan de compras'].map((t,i)=>btn(nav,t,()=>go(i),''))
 const note=t=>add(body,'p','fo-note',t)
 const title=t=>add(body,'h3','',t)
 function sum(parent,k,v,t){
  const el=add(parent,'div','fb-sum')
  add(el,'span','',k);add(el,'strong','',v);add(el,'span','',t)
 }
 function options(labels,index,handler){
  const group=add(body,'div','fo-options')
  labels.forEach((t,i)=>btn(group,t,()=>{handler(i);draw()},'').setAttribute('aria-pressed',String(i===index)))
 }
 function choose(x){chosen=x;go(4)}
 const counted=x=>x.counted?'Conteo CEDIS · '+date(x.counted)+' · '+qty(x.physical,x):''
 function line(x,headline,desc,level='Requiere revisión'){
  const b=btn(body,'',()=>choose(x),'fb-choice')
  const h=add(b,'div','fb-row')
  add(h,'span','',name(x.name));add(h,'b','',headline)
  add(b,'small','',desc)
  add(b,'span','fs-level '+(level==='Estimado'?'estimate':''),level)
  if(x.counted)add(b,'small','',counted(x)+' · Confirmado solo en esa fecha')
 }
 function when(p){return p.wait?'Pedir en '+p.wait+' días':'Revisar hoy'}
 function draw(){
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)))
  body.replaceChildren()
  if(active===0){
   title('Antes de surtir')
   sum(body,'Para los próximos 3 días',urgent.length+' de '+candidates.length+' insumos','con posible faltante entre los que tienen un ritmo de salida calculable.')
   note('Entrega inmediata, sin pedidos en camino. Toca un insumo para revisar cantidades y tiempos.')
   for(const x of urgent){
    const p=plan(x)
    line(x,qty(p.buy,x),'Tienes '+qty(x.qty,x)+' · '+(p.total==null?'Cotización pendiente':money(p.total)+' aprox.'),'Estimado')
   }
   if(!urgent.length)note('Sin faltantes estimados en este grupo. Los demás insumos requieren verificación.')
   btn(body,'Simular otro insumo',()=>go(4))
   title('Antes de volver a comprar')
   for(const x of idle.slice(0,2))line(x,qty(x.qty,x),x.idleDays+' días sin salida registrada. Cuenta primero.')
   btn(body,'Revisar inventario muerto',()=>go(2))
   note('De '+all.length+' fichas, '+(all.length-candidates.length)+' quedan fuera del cálculo. Un saldo negativo no equivale a una compra.')
   btn(body,'Revisar diferencias',()=>go(3))
  }else if(active===1){
   title('¿Para cuántos días alcanza?')
   note('Usamos las salidas de los últimos 6 días en dos bloques de 3. Hoy ajustamos por los pedidos previstos frente al promedio de 28 días. Después usamos el ritmo diario reciente.')
   if(!candidates.length)note('Sin ritmos comparables. Puedes capturar un consumo en el simulador.')
   for(const x of candidates){
    const p=plan(x),days=p.cover
    line(x,days>99?'Más de 99 días':days.toFixed(1)+' días',qty(x.qty,x)+' disponibles · '+qty(x.rate,x)+' al día · '+(days<1?'Revisar hoy':days<3?'Reponer pronto':days>14?'Revisar exceso':'Cubre 3 días'),'Estimado')
    const bar=add(body,'div','fo-track')
    const fill=add(bar,'i','')
    fill.style.width=Math.min(100,100*days/14)+'%'
    fill.style.background=days<1?'#c54937':days<3?'#d98815':days>14?'#2865a1':'#007f7c'
   }
   note('Barras a 14 días. Las salidas pueden incluir ajustes y mermas. Verifica existencias, caducidad y entregas antes de decidir.')
  }else if(active===2){
   title('¿Dónde tengo dinero parado?')
   options(['15 días','30 días','60 días','90 días'],[15,30,60,90].indexOf(filter),i=>filter=[15,30,60,90][i])
   const list=idle.filter(x=>x.idleDays>=filter)
   sum(body,list.length+' posibles inmovilizados',list.some(x=>x.cost)?money(list.reduce((a,x)=>a+x.value,0)):'Sin valuación','Saldo por costo de cierre de Poster. Falta confirmar físicamente. No es pérdida ni ahorro.')
   note('Saldo positivo sin cambios, entradas ni salidas durante al menos '+filter+' días. Excluimos compras detectadas en 28 días y envíos desde CEDIS en 30. No conocemos la edad de cada lote.')
   if(!r.moves||!r.buys)note('Sin clasificación hasta tener compras y traspasos.')
   note('Cuenta, verifica caducidades y revisa la receta antes de repetir el pedido.')
   for(const x of list)line(x,x.cost?money(x.value):'Sin costo',qty(x.qty,x)+' · '+x.idleDays+' días o más')
  }else if(active===3){
   const negative=issues.filter(x=>x.qty<0)
   title('¿Qué necesito contar?')
   note('Confirmado se refiere al conteo de CEDIS en su fecha. Estimado usa salidas registradas. Requiere revisión indica que faltan datos o hay diferencias.')
   options(['Envíos','Negativos','Otros'],mode,i=>mode=i)
   const list=mode===0?issues.filter(x=>x.sent>0&&!x.six):mode===1?negative:issues.filter(x=>x.qty>=0&&!(x.sent>0&&!x.six))
   note(list.length+' fichas · '+['Envíos de CEDIS en 30 días sin salidas en los últimos 6.','Confirma conteos y entradas pendientes.','Revisa unidades, ajustes y recetas.'][mode])
   for(const x of list)line(x,qty(x.qty,x),(x.sent>0?'Enviado desde CEDIS · '+qty(x.sent,x)+'. ':'')+x.reasons.join(' '))
  }else simulator()
  if(!r.counts||!r.moves||!r.buys)note('Pendiente de verificar · '+[!r.counts&&'conteos CEDIS',!r.moves&&'traspasos',!r.buys&&'compras'].filter(Boolean).join(', '))
 }
 function simulator(){
  title('Simula tu siguiente pedido')
  const x=chosen,u=x.unit==='p'?'pzas':x.unit
  const select=add(body,'select','')
  select.setAttribute('aria-label','Insumo a simular')
  all.forEach(item=>{const o=add(select,'option','',name(item.name)+' · '+item.unit);o.value=item.id;o.selected=x===item})
  select.onchange=()=>{chosen=all.find(i=>i.id===select.value);draw()}
  note('Poster · '+qty(x.qty,x)+' en total. '+(x.counted?counted(x)+' (solo ese almacén). ':'')+(x.bought>0?'Compras en 28 días · '+qty(x.bought,x)+'. ':'')+(x.sent>0?'Traspasos de CEDIS en 30 días · '+qty(x.sent,x)+'.':''))
  if(!x.rate)note('Requiere revisión · '+(x.reasons.join(' ')||'Sin salidas suficientes.')+' Captura existencias y uso diario para simular.')
  else note('Estimado · '+qty(x.six,x)+' de salida en 6 días. Ajusta si hubo mermas o correcciones.')
  if(!forms.has(x.id))forms.set(x.id,{qty:x.rate?+x.qty.toFixed(5):'',rate:x.rate?+x.rate.toFixed(5):'',price:x.price&&!['84','267','268'].includes(x.id)?+x.price.toFixed(2):'',pending:0,days:3,lead:0,extra:0})
  const v=forms.get(x.id)
  const grid=add(body,'div','fh-fields')
  function field(k,t){
   const input=add(add(grid,'label','fb-field',t),'input','')
   input.inputMode='decimal';input.placeholder='Por confirmar';input.value=v[k]
   input.oninput=()=>{v[k]=input.value.trim();update()}
  }
  field('qty','Disponible ('+u+')');field('rate','Uso diario ('+u+')')
  field('pending','Por recibir hoy ('+u+')');field('lead','Días de entrega')
  field('price','Precio por '+u+' ($)');field('extra','Cambio en consumo (%)')
  note('Precio promedio de compras registradas en 28 días si está disponible. Campos editables solo para esta prueba.')
  title('Días a cubrir tras la entrega')
  options(['3 días','5 días','7 días'],[3,5,7].indexOf(v.days),i=>v.days=[3,5,7][i])
  const output=add(body,'div','')
  output.setAttribute('aria-live','polite')
  let current
  const save=btn(body,'Agregar al borrador',()=>{if(current){saved.set(x.id,current);draw()}})
  function update(){
   const number=a=>/^-?\d{1,8}([.,]\d{1,6})?$/.test(a)?Number(String(a).replace(',','.')):null
   const values=Object.fromEntries(Object.entries(v).map(([k,t])=>[k,number(t)]))
   const a=values
   const p=Number.isInteger(a.lead)&&a.lead<=90&&(v.price===''||a.price>0)&&a.extra<=500&&purchasePlan({...a,factor,pieces:u==='pzas'})
   output.replaceChildren();current=null;save.disabled=true
   if(!p){add(output,'p','fo-note','Falta un dato válido. Usa un consumo mayor a cero, entrega de 0 a 90 días enteros y un cambio mayor a −100% y hasta 500%. El precio es opcional.');return}
   const total=p.total==null?'Falta cotización':money(p.total)
   sum(output,p.buy?'Para pedir hoy · '+total:'Alcanza para este periodo',p.buy?qty(p.buy,x):'No reponer',p.short?'No alcanza hasta la entrega. Revisa traspasos o adelanta el surtido.':p.wait?'Último día estimado para pedir sin reserva · '+date(day(r.day,p.wait)):'Se agotaría antes de poder esperar otro día.')
   add(output,'p','fo-note','Uso previsto · '+qty(p.demand,x)+' en '+(a.lead+a.days)+' días. Descontamos lo disponible y lo que recibes hoy. '+(factor!==1?'Hoy se ajusta por '+fmt(orders)+' pedidos previstos. ':'')+'Desde mañana usamos el ritmo diario indicado.')
   if(p.buy){
    current={line:name(x.name)+' · '+qty(p.buy,x)+' · '+total+' · entrega en '+a.lead+' días · cubrir '+a.days+' días',total:p.total}
    save.disabled=false;save.textContent=saved.has(x.id)?'Actualizar borrador':'Agregar al borrador'
   }
  }
  update()
  note('El borrador solo guarda los escenarios que agregues. Confirma conteo, presentación y costo antes de pedir.')
  if(saved.size){
   title('Borrador de compra')
   const lines=[]
   for(const [id,item] of saved){
    lines.push(item.line)
    add(body,'p','',item.line)
    btn(body,'Quitar '+name(all.find(i=>i.id===id).name),()=>{saved.delete(id);draw()},'fh-link')
   }
   const missing=[...saved.values()].filter(x=>x.total==null).length
   const total=(missing?'Subtotal cotizado':'Total estimado')+' · '+money([...saved.values()].reduce((a,x)=>a+(x.total||0),0))+(missing?' · Sin cotizar '+missing:'')
   add(body,'p','',total)
   const a=add(body,'a','fh-link','Guardar borrador (.txt)')
   a.download='Chicanito-compras-'+r.day+'.txt'
   a.href='data:text/plain;charset=utf-8,'+encodeURIComponent(['Chicken Chicanito · Escenario de compra · '+r.day,...lines,total,'Validar conteos y proveedores. No enviado.'].join('\n'))
   note('Guarda antes de salir. No se envía a proveedores ni se modifica Poster.')
  }
 }
 draw()
}
