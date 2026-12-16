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
const stockTasks={
 negative:['Saldos negativos','Cuenta por almacén. Coteja las recepciones y los traspasos con sus comprobantes antes de ajustar.'],
 transfer:['Envíos sin salida reciente','Comprueba la recepción en sucursal. En una venta reciente revisa qué almacén y qué ingrediente descontó la receta.'],
 units:['Unidades y producción','Verifica la unidad de compra, la de receta y el rendimiento al transformar producto.'],
 duplicate:['Fichas en desuso','Busca la ficha activa. Verifica que compras y recetas usen el mismo ingrediente.'],
 purchase:['Compras sin salida reciente','Coteja la factura con la entrada. Revisa si las recetas descuentan otra ficha.'],
 irregular:['Salidas irregulares','Separa ventas, ajustes y mermas. Compara los dos bloques de tres días con los conteos físicos.'],
 excess:['Cobertura inusual','Revisa la equivalencia del empaque en Poster y la cantidad por porción antes de reponer.'],
 still:['Existencias sin salida','Cuenta y revisa caducidades. Si sí se utilizó, verifica el ingrediente y la cantidad en la receta.'],
 history:['Falta actividad o historial','Comprueba si sigue en uso. Si los registros son correctos, espera nuevas salidas reales.'],
 data:['Datos incompletos','Verifica que Poster tenga movimientos para esas fechas y revisa el próximo corte.']
}
function stockTask(x){
 if(x.rate)return null
 if(/no usar/i.test(x.name))return 'duplicate'
 if(x.qty<0)return 'negative'
 if(!x.unit||['84','267','268'].includes(x.id)||(/soya/i.test(x.name)&&x.unit==='kg'))return 'units'
 if([x.six,x.three,x.out,x.week,x.close,x.sent].some(v=>v==null))return 'data'
 if(x.six<=0){
  if(x.sent>0)return 'transfer'
  if(x.bought>0)return 'purchase'
  return x.qty>0?'still':'history'
 }
 return x.qty*6/x.six>90?'excess':'irregular'
}
function idleChart(rows){
 return [15,30,60,90].map(days=>{
  const {list,total,missing}=stockDistribution(rows,days)
  return {days,count:list.length,total,missing}
 })
}
function stockDistribution(rows,days){
 const list=rows.filter(x=>x.idleDays>=days).sort((a,b)=>b.value-a.value)
 const total=list.reduce((n,x)=>n+x.value,0)
 const priced=list.filter(x=>x.value>0)
 const top=priced.slice(0,2)
 const share=total?Math.round(100*top.reduce((n,x)=>n+x.value,0)/total):0
 return {list,total,top,share,missing:list.length-priced.length}
}
if(typeof module!=='undefined')module.exports={idleChart,stockCheck,purchasePlan,stockTask,stockDistribution}
function renderFudiStock(r,{card,add,mx,fmt,name,date,day,yesterday,orders,g,s}){
 const q='¿Qué tengo de más y qué me hace falta?'
 if(!r?.rows?.length||r.end!==yesterday||r.day!==day(yesterday,1)){
  return card(q,'Corte pendiente',s?.count?fmt(s.count)+' negativos · '+date(s.day):'Esperando inventario','Espera el nuevo corte antes de calcular un pedido.')
 }
 const all=r.rows.map(stockCheck)
 const factor=g?.now.end===yesterday&&g.now.orders&&orders>0?28*orders/g.now.orders:1
 const plan=(x,days=3)=>purchasePlan({qty:x.qty,rate:x.rate,days,extra:0,lead:0,pending:0,price:x.price,factor})
 const candidates=all.filter(x=>x.rate).sort((a,b)=>plan(a).cover-plan(b).cover)
 const idle=!r.moves||!r.buys?[]:all.filter(x=>x.idleDays).sort((a,b)=>b.value-a.value)
 const issues=all.filter(x=>!x.rate).sort((a,b)=>Number(b.sent>0&&!b.six)-Number(a.sent>0&&!a.six)||b.value-a.value)
 const urgent=candidates.filter(x=>plan(x).buy>0)
 const qty=(v,x)=>fmt(+v.toFixed(3))+' '+(x.unit==='p'?'pzas':x.unit)
 const money=v=>mx(v,2)
 const box=card(q,urgent.length?urgent.length+' por revisar':!r.moves||!r.buys?'Corte parcial':idle.length+' sin salida',urgent.length?'Para cubrir 3 días':!r.moves||!r.buys?'Falta confirmar movimientos':'En 15 días o más',
  'Poster · Todos los almacenes · '+date(r.day)+' a las '+new Date(r.updated).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit',timeZone:'America/Mexico_City'})+' · Movimientos hasta '+date(r.end))
 box.classList.add('fb','fo','fh','fsupply')
 const nav=add(box,'div','fm-nav'),body=add(box,'div','fo-body')
 let active=0,filter=30,mode=issues.some(x=>stockTask(x)==='transfer')?'transfer':issues.length?stockTask(issues[0]):null,chosen=urgent[0]||candidates[0]||all[0]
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
  if(x.counted)add(b,'small','',counted(x)+' · Confirmado ese día')
 }
 function fold(parent,label,detail){
  const d=add(parent,'details','fs-fold')
  add(d,'summary','',label)
  if(detail)add(d,'p','fo-note',detail)
  return d
 }
 function facts(x){
  return [qty(x.qty,x)+' en Poster',x.sent>0&&qty(x.sent,x)+' enviados en 30 días',x.bought>0&&qty(x.bought,x)+' comprados en 28 días',x.six!=null&&qty(x.six,x)+' de salida en 6 días',counted(x)].filter(Boolean).join(' · ')
 }
 function advice(x){
  if(['84','267','268'].includes(x.id))return 'Compara pollos y piezas en Rastro con el rendimiento de cada preparación.'
  if(/soya/i.test(x.name)&&x.unit==='kg')return 'Confirma la equivalencia entre kg en Poster y litros en ChickenIA.'
  return stockTasks[stockTask(x)]?.[1]
 }
 function audit(){
  title('¿Qué revisar en Poster?')
  note(candidates.length+' de '+all.length+' con cálculo · '+issues.length+' por revisar')
  const first=issues.find(x=>stockTask(x)===mode)
  const preview=first&&add(body,'p','fs-tip')
  if(first){
   add(preview,'strong','','Fudi · Empieza por '+name(first.name)+'. ')
   add(preview,'span','',mode==='transfer'?qty(first.sent,first)+' enviados en 30 días y sin salida en 6. Revisa una venta y confirma qué ficha descuenta la receta.':advice(first))
  }
  const find=add(body,'input','fs-find')
  find.type='search';find.placeholder='Buscar insumo';find.setAttribute('aria-label',find.placeholder)
  const groups=add(body,'div','')
  const clean=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  function show(){
   groups.replaceChildren()
   if(preview)preview.hidden=!!find.value.trim()
   const term=clean(find.value.trim())
   for(const [k,[label,tip]] of Object.entries(stockTasks)){
    const list=issues.filter(x=>stockTask(x)===k&&clean(x.name).includes(term))
    if(!list.length)continue
    const d=fold(groups,label,tip)
    add(d.firstChild,'b','',list.length)
    d.open=!!term||k===mode
    for(const x of list){
     const action=btn(d,'',()=>choose(x),'fb-choice')
     add(action,'strong','',name(x.name))
     add(action,'small','',facts(x))
     if(k==='units')add(action,'small','',advice(x))
    }
   }
   if(!groups.childElementCount)add(groups,'p','fo-note','Sin coincidencias entre los insumos pendientes.')
  }
  find.oninput=show;show()
  fold(body,'¿Cuándo se podrá calcular?','Cada día revisamos seis días de salidas. Buscamos actividad en ambos bloques de tres días, saldo válido y unidades compatibles. Corregir una ficha puede requerir varios cierres. Nunca registres salidas ficticias.')
 }
 function inventory(){
  title('¿Dónde está el dinero?')
  if(!r.moves||!r.buys){note('Faltan datos para descartar compras o traspasos.');return}
  const chart=idleChart(idle)
  if(!chart[0].count){note('Sin insumos detenidos por 15 días o más.');return}
  note('Días sin movimiento · Toca una barra para ver los insumos')
  const graph=add(body,'div','fs-age')
  for(const item of chart){
   const row=btn(graph,'',()=>{filter=item.days;draw()},'fs-period')
   row.setAttribute('aria-pressed',String(filter===item.days))
   add(row,'span','',item.days+'+ días')
   const track=add(row,'span','fs-rail')
   add(track,'i','').style.width=100*item.count/chart[0].count+'%'
   add(row,'b','',item.count+'')
   row.setAttribute('aria-label',item.days+' días o más · '+item.count+' insumos')
  }
  const {list,total,top,share,missing}=stockDistribution(idle,filter)
  if(!list.length){note('Sin candidatos para este periodo.');return}
  const hero=add(body,'div','fs-total')
  const copy=add(hero,'div','')
  add(copy,'span','fs-caption','Valor de '+(list.length-missing)+' de '+list.length+' insumos')
  add(copy,'strong','',total?money(total):'Sin costo')
  if(top.length){
   add(copy,'span','fs-caption',top.length===2?'En los 2 principales':'En el primero')
   const ring=add(hero,'b','fs-donut',share+'%')
   ring.style.setProperty('--share',share+'%')
  }
  note('Cada barra incluye los plazos mayores. Confirma el saldo físico antes de asumir una pérdida.')
  if(top.length)add(body,'p','fs-tip','Fudi · Cuenta primero '+top.map(x=>name(x.name)).join(' y ')+'. Revisa caducidades antes de surtir.')
  if(missing)fold(body,'Sin costo en Poster · '+missing,'Verifica la última compra y su unidad antes de valorar '+list.filter(x=>!x.cost).map(x=>name(x.name)).join(', ')+'.')
  const more=list.length>5?fold(body,'Ver otros '+(list.length-5)+' insumos'):null
  list.forEach((x,i)=>{
   const item=add(i<5?body:more,'details','fs-item')
   if(i<5&&more)body.insertBefore(item,more)
   const summary=add(item,'summary','')
   const line=add(summary,'div','fb-row')
   add(line,'span','',name(x.name));add(line,'b','',x.cost?money(x.value):'Sin costo')
   if(total&&x.cost){
    const track=add(summary,'div','fo-track')
    const bar=add(track,'i','')
    bar.style.width=100*x.value/top[0].value+'%'
    if(i<2)bar.className='fs-lead'
   }
   add(item,'p','fo-note',qty(x.qty,x)+' · Al menos '+x.idleDays+' días sin salida'+(x.cost?' · '+money(x.cost)+' por '+x.unit:''))
   add(item,'p','fo-note',advice(x))
   btn(item,'Simular con conteo físico',()=>choose(x))
  })
  fold(body,'Cómo se calcula','Saldo positivo sin cambios, entradas ni salidas durante al menos '+filter+' días. Se excluyen compras de 28 días y envíos de CEDIS de 30 días. Valor al costo de cierre, sin fichas sin precio. Las barras se comparan con el mayor importe. No indica pérdida ni edad del lote.')
 }

 function draw(){
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)))
  body.replaceChildren()
  if(active===0){
   sum(body,'Cobertura de 3 días',urgent.length?urgent.length+' posibles faltantes':candidates.length?'Alcanza para 3 días':'Falta información','Estimación para '+candidates.length+' de '+all.length+' insumos')
   note('Entrega inmediata · Sin pedidos en camino')
   for(const x of urgent){
    const p=plan(x)
    line(x,qty(p.buy,x),'Tienes '+qty(x.qty,x)+' · '+(p.total==null?'Cotización pendiente':money(p.total)+' aprox.'),'Estimado')
   }
   if(!urgent.length&&candidates.length){
    const first=candidates[0]
    line(first,plan(first).cover.toFixed(1)+' días','Es lo primero que se agotaría','Estimado')
   }
   btn(body,'Simular compra',()=>go(4))
   title('Antes de surtir')
   btn(body,'Revisar en Poster · '+issues.length,()=>go(3),'fb-choice')
   if(idle.length)btn(body,'Sin movimiento · '+idle.length+' en 15 días',()=>{filter=15;go(2)},'fb-choice')
  }else if(active===1){
   title('¿Para cuántos días alcanza?')
   note('Barras a 14 días · Toca para simular')
   if(!candidates.length)note('Sin ritmos comparables. Puedes capturar un consumo en el simulador.')
   for(const x of candidates){
    const p=plan(x),days=p.cover
    line(x,days>99?'Más de 99 días':days.toFixed(1)+' días',qty(x.qty,x)+' disponibles · '+qty(x.rate,x)+' al día · '+(days<1?'Revisar hoy':days<3?'Reponer pronto':days>14?'Revisar exceso':'Cubre 3 días'),'Estimado')
    const bar=add(body,'div','fo-track')
    const fill=add(bar,'i','')
    fill.style.width=Math.min(100,100*days/14)+'%'
    fill.style.background=days<1?'#c54937':days<3?'#d98815':days>14?'#2865a1':'#007f7c'
   }
   fold(body,'Cómo se estima','Seis días de salidas. '+(factor!==1?'Hoy ajustamos por los pedidos previstos frente al promedio de 28 días. ':'')+'Puede haber ajustes o mermas.')
  }else if(active===2)inventory()
  else if(active===3)audit()
  else simulator()
  if(!r.counts||!r.moves||!r.buys)note('Pendiente de verificar · '+[!r.counts&&'conteos CEDIS',!r.moves&&'traspasos',!r.buys&&'compras'].filter(Boolean).join(', '))
 }
 function simulator(){
  title('Simula tu siguiente pedido')
  const x=chosen,u=x.unit==='p'?'pzas':x.unit
  const select=add(body,'select','')
  select.setAttribute('aria-label','Insumo a simular')
  all.forEach(item=>{const o=add(select,'option','',name(item.name)+' · '+item.unit);o.value=item.id;o.selected=x===item})
  select.onchange=()=>{chosen=all.find(i=>i.id===select.value);draw()}
  if(!x.rate)note('Requiere revisión · '+advice(x))
  fold(body,'Ver movimientos y costo',facts(x)+(x.price>0?' · Precio medio de compra de 28 días.':' · Falta cotización.'))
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
  title('Cobertura tras la entrega')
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
   if(!p){add(output,'p','fo-note','Confirma existencias y uso diario. Entrega de 0 a 90 días. Precio opcional.');return}
   const total=p.total==null?'Falta cotización':money(p.total)
   sum(output,p.buy?'Para pedir hoy · '+total:'Alcanza para este periodo',p.buy?qty(p.buy,x):'No reponer',p.short?'No alcanza hasta la entrega. Revisa traspasos o adelanta el surtido.':p.wait?'Último día estimado para pedir sin reserva · '+date(day(r.day,p.wait)):'Se agotaría antes de poder esperar otro día.')
   add(output,'p','fo-note','Uso estimado · '+qty(p.demand,x)+' en '+(a.lead+a.days)+' días')
   if(p.buy){
    current={line:name(x.name)+' · '+qty(p.buy,x)+' · '+total+' · entrega en '+a.lead+' días · cubrir '+a.days+' días',total:p.total}
    save.disabled=false;save.textContent=saved.has(x.id)?'Actualizar borrador':'Agregar al borrador'
   }
  }
  update()
  note('Solo simulación · No se envía a proveedores.')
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
