'use strict';
// Decompose at the forecast ticket value, then apply the change in spend to actual orders.
function fudiTrust(evaluation){
 const through=Date.parse(evaluation.through)
 const items=evaluation.recent.filter(r=>r.tickets>0&&r.real?.tickets>0&&r.real.cents>0&&r.cents>0)
  .map(r=>({...r,age:(through-Date.parse(r.day))/86400000,diff:r.real.cents-r.cents,error:Math.abs(r.real.cents-r.cents)/r.real.cents}))
  .filter(r=>r.age>=0).sort((a,b)=>a.age-b.age)
 if(!items.length)return null
 const last=items[0],orders=last.real.tickets-last.tickets
 const volume=Math.round(orders*last.cents/last.tickets)
 const spend=last.diff-volume
 const comparable=items.filter(r=>r.model==='FI-006'&&r.advance)
 function windowScore(days,offset=0){
  const rows=comparable.filter(r=>r.age>=offset&&r.age<offset+days)
  const actual=rows.reduce((s,r)=>s+r.real.cents,0)
  return {days,count:rows.length,error:actual?rows.reduce((s,r)=>s+Math.abs(r.diff),0)/actual:null}
 }
 const windows=[7,15,30].map(n=>windowScore(n))
 const previous=windowScore(7,7)
 const change=windows[0].count===7&&previous.count===7?windows[0].error-previous.error:null
 return {last,orders,volume,spend,windows,change,points:items.filter(r=>r.age<30).reverse()}
}
function fudiEconomics(g,margin){
 const {before:b,now:n}=g
 const sales=n.cents-b.cents,orders=n.orders-b.orders
 const volume=Math.round(orders*b.cents/b.orders),spend=sales-volume
 const opportunities=(g.weekdays||[]).filter(w=>w.potential>0&&w.now.orders>=w.before.orders)
  .sort((x,y)=>y.potential-x.potential)
 const valid=margin&&margin.end===n.end&&margin.now.sales===n.cents&&margin.before.sales===b.cents
 const flagged=valid?[margin.now,margin.before].find(p=>p.cost>p.items||p.productCost>2*p.productSales||p.missing||p.items!==p.sales):null
 const gross=valid&&!flagged?sales-(margin.now.cost-margin.before.cost):null
 return {sales,orders,volume,spend,opportunities,valid,flagged,gross}
}
if(typeof module!=='undefined')module.exports={fudiTrust,fudiEconomics}
const FudiQuestions=(()=>{
 function mount(report,mx,label){
  const root=document.getElementById('questionsFeed')
  const {ranking:rank,growth:g,menu:m,cost:c,stock:s}=report.insights||{}
  const fmt=n=>n.toLocaleString('es-MX')
  const date=d=>label(d).replaceAll(' de ',' ').replaceAll('.','')
  const period=m?date(m.start)+' al '+date(m.end):'Últimos 28 días cerrados'
  const pct=n=>(100*Math.abs(n)).toFixed(2)+'%'
  const dir=n=>n>0?'más':n<0?'menos':'igual'
  const name=n=>n===n.toUpperCase()?n.slice(0,1)+n.slice(1).toLowerCase():n
  const hour=h=>(h%12||12)+(h%24<12?' a. m.':' p. m.')
  const day=(iso,n)=>new Date(Date.parse(iso)+86400000*n).toISOString().slice(0,10)
  function add(parent,tag,cls,txt){
   const el=document.createElement(tag)
   el.className=cls
   if(txt!=null)el.textContent=txt
   parent.append(el)
   return el
  }
  let i=0
  function title(txt,sub){
   add(root,i?'h2':'h1','fq-title',txt)
   add(root,'p','fq-period',sub)
  }
  function card(q,a,sub,detail){
   const panel=add(root,'details','fq fq-'+i%4)
   const summary=add(panel,'summary','fq-face')
   add(summary,'span','fq-question',q)
   add(summary,'strong','fq-value'+((a||'').length>15?' long':''),a??'Sin corte')
   add(summary,'span','fq-line',sub||'Faltan datos para responder.')
   const art=add(summary,'i','fq-art')
   art.setAttribute('aria-hidden','true')
   art.style.backgroundPosition=(i%4)*100/3+'% '+Math.floor(i/4)*50+'%'
   i++
   const info=add(panel,'div','fq-info')
   add(info,'p','',detail||'Esta respuesta se actualizará cuando haya un corte verificado.')
   return info
  }
  title('Así va tu negocio',label(report.target,{dateStyle:'long'})+' · Toca cada tarjeta para ver más')
  const yesterday=day(report.target,-1)
  const pending=[['ventas',g?.now.end,yesterday],['costos de producto',report.insights?.margin?.end,yesterday],['productos',rank?.end,yesterday],['menú y horarios',m?.end,yesterday],['compras',c?.end,yesterday],['inventario',s?.day,report.target]].filter(([,d,expected])=>d!==expected)
  if(pending.length)add(root,'p','fq-period','Pendiente de actualizar · '+pending.map(([k,d])=>k+(d?' ('+date(d)+')':'')).join(', '))
  if(pending.length){
   const sheet=document.getElementById('sheet')
   let next=Date.now()+300000
   async function refresh(){
    if(document.hidden||sheet.open||Date.now()<next)return
    next=Date.now()+300000
    try{
     const response=await fetch('/api/inventory?action=intelligence&view=home',{cache:'no-store'})
     if(!response.ok)return
     const fresh=await response.json()
     const cuts=r=>[r.target,r.model,r.insights?.growth?.now.end,r.insights?.margin?.end,r.insights?.menu?.end,r.insights?.ranking?.end,r.insights?.cost?.end,r.insights?.stock?.day].join('|')
     if(!sheet.open&&!document.hidden&&cuts(fresh)!==cuts(report))location.reload()
    }catch{/* Keep the dated report while offline. */}
   }
   setInterval(refresh,60000)
   document.addEventListener('visibilitychange',refresh)
   sheet.addEventListener('close',refresh)
  }
  const [orders,sales]=report.estimate
  const first=card('¿Cuánto podría vender hoy?',mx(sales),fmt(orders)+' pedidos\n'+mx(sales/orders,2)+' por pedido',
    (report.model==='FI-001'?'Promedio de respaldo de cuatro días comparables':'Pronóstico de ChickenIA')+' · '+report.model+'. La línea naranja muestra la estimación de hoy.')
  const graph=document.querySelector('.forecast')
  graph.querySelector('.headline').hidden=true
  graph.querySelector('.fudi').hidden=true
  document.getElementById('receipt').hidden=true
  first.prepend(graph)
  const accuracy='¿Qué tanto puedo confiar en Fudi?'
  const trust=report.evaluation&&fudiTrust(report.evaluation)
  if(!trust)card(accuracy,'Falta el primer cierre','Cuando cierre el día, compararé mi pronóstico con Poster.')
  else{
   const {last:r,orders:delta,volume,spend,windows,points,change}=trust
   const money=cents=>mx(cents/100,2)
   const signed=cents=>(cents>0?'+':cents<0?'−':'')+money(Math.abs(cents))
   const when=r.day===yesterday?'Ayer':date(r.day)
   const caption=r.diff?money(Math.abs(r.diff))+' '+dir(r.diff):'Venta exacta'
   const panel=card(accuracy,caption,when+' vendiste '+money(r.real.cents)+'\nFudi estimó '+money(r.cents),
    r.diff?'Por cada $100 que vendiste, Fudi calculó '+mx(100*r.cents/r.real.cents,2)+'. La diferencia fue de '+pct(r.error)+' sobre la venta real.':'Fudi acertó el total de ventas. El error fue de 0%.')
   panel.classList.add('ft')
   const orderLine=delta?fmt(Math.abs(delta))+(Math.abs(delta)===1?' pedido ':' pedidos ')+dir(delta):'Mismos pedidos'
   const avgDiff=r.real.cents/r.real.tickets-r.cents/r.tickets
   const spendLine=Math.abs(avgDiff)<.5?'Gasto similar':money(Math.abs(avgDiff))+' '+dir(avgDiff)+' por pedido'
   const main=Math.abs(volume)>=Math.abs(spend)?orderLine:spendLine
   if(!windows[0].count)add(panel,'p','ft-note','Un solo cierre no basta para saber qué tan confiable será el pronóstico de hoy.')
   const heading=add(panel,'h3','ft-main',main)
   panel.prepend(heading)
   const line=(a,b,c)=>{
    const row=add(panel,'div','ft-row')
    add(row,'b','',a)
    add(row,'strong','',signed(b))
    add(row,'small','',c)
   }
   line('Por cantidad de pedidos',volume,'Previstos '+fmt(r.tickets)+' · Reales '+fmt(r.real.tickets))
   line('Por gasto por pedido',spend,'Previsto '+money(r.cents/r.tickets)+' · Real '+money(r.real.cents/r.real.tickets))
   add(panel,'p','ft-note','Primero calculamos los pedidos de diferencia al gasto previsto. El resto corresponde al cambio en el gasto promedio.')
   add(panel,'h3','ft-title','¿Fudi se acerca más?')
   const chart=add(panel,'div','ft-chart')
   const peak=Math.max(0.05,...points.map(x=>x.error))
   const scale=Math.ceil(peak*20)/20
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
   svg.setAttribute('viewBox','0 0 320 118')
   svg.setAttribute('role','img')
   svg.setAttribute('aria-label',points.map(x=>date(x.day)+' · '+pct(x.error)+' de error · '+x.model).join(', ')||'Aún sin cierres en este periodo')
   chart.append(svg)
   function shape(tag,props,text){
    const node=document.createElementNS(svg.namespaceURI,tag)
    for(const [k,v] of Object.entries(props))node.setAttribute(k,v)
    if(text!=null)node.textContent=text
    svg.append(node)
   }
   const span=Math.max(6,points[0]?.age||0)
   for(const f of [0,.5,1]){
    const y=86-68*f
    shape('line',{x1:48,x2:307,y1:y,y2:y,stroke:'#cde4e6'})
    shape('text',{x:41,y:y+4,'text-anchor':'end'},+(scale*f*100).toFixed(1)+'%')
   }
   let prev
   for(const x of points){
    const cx=306-254*x.age/span,cy=86-68*x.error/scale
    const comparable=x.advance&&x.model==='FI-006'
    if(prev?.comparable&&comparable&&prev.age===x.age+1)shape('line',{x1:prev.cx,x2:cx,y1:prev.cy,y2:cy,stroke:'#007576','stroke-width':2.5})
    shape('circle',{cx,cy,r:4.5,fill:comparable?'#007576':'#e26712',stroke:'white','stroke-width':1})
    prev={cx,cy,age:x.age,comparable}
   }
   shape('text',{x:48,y:106},date(day(report.evaluation.through,-span)))
   shape('text',{x:309,y:106,'text-anchor':'end'},date(report.evaluation.through))
   add(chart,'p','ft-key','Error por día · Más cerca de cero es mejor.')
   if(points.some(x=>!x.advance||x.model!=='FI-006'))add(chart,'p','ft-key','Naranja · Modelo anterior o pronóstico del mismo día. Queda fuera de los promedios.')
   const trend=change===null?'Para comparar necesitamos 14 cierres consecutivos.':Math.abs(change)<.00005?'El error se mantuvo estable.':'El error '+(change<0?'bajó ':'subió ')+(Math.abs(change)*100).toFixed(2)+' puntos frente a la semana anterior.'
   add(panel,'p','ft-trend',trend)
   const tiles=add(panel,'div','ft-tiles')
   for(const w of windows){
    const tile=add(tiles,'div','')
    add(tile,'b','',w.days+' días')
    add(tile,'strong','',w.count===w.days?pct(w.error):w.count+' de '+w.days)
    add(tile,'small','',w.count===w.days?'de error':'cierres')
   }
   add(panel,'p','ft-note','Usamos pronósticos anticipados del modelo actual. Al completar cada periodo, dividimos las diferencias en pesos, sin compensar unas con otras, entre las ventas reales.')
  }
  const growth='¿Estoy creciendo?',profit='¿Estoy vendiendo más o también estoy ganando más?',fewer='¿Vendí más con menos pedidos?'
  let comparison,change
  if(g){
   const {before:b,now:n}=g
   const margin=report.insights.margin
   const {sales:gap,orders:delta,volume,spend,opportunities,valid,flagged,gross}=fudiEconomics(g,margin)
   const cash=c=>mx(c/100,2)
   const signed=c=>(c<0?'−':c>0?'+':'')+cash(Math.abs(c))
   const ratio=gap/b.cents
   comparison=date(n.start)+' al '+date(n.end)+' contra '+date(b.start)+' al '+date(b.end)+' · Poster'
   change=delta?fmt(Math.abs(delta))+' pedidos '+dir(delta):'Mismos pedidos'
   const stats=card(growth,gap?mx(Math.abs(gap)/100)+' '+dir(gap):'Sin cambio',
    (ratio?pct(ratio)+' '+dir(ratio)+' en ventas':'Misma venta')+'\n'+mx(n.cents/100)+' en 28 días',comparison)
   stats.classList.add('fe')
   add(stats,'h3','','¿De dónde viene el cambio?')
   const chart=add(stats,'div','fe-chart')
   const total=Math.abs(volume)+Math.abs(spend)
   const share=total?Math.round(100*Math.abs(volume)/total):0
   const split=total&&volume*spend>=0
   if(split){
    const ring=add(chart,'i','fe-ring')
    ring.setAttribute('aria-hidden','true')
    ring.style.setProperty('--share',share+'%')
   }else chart.classList.add('fe-bars')
   const legend=add(chart,'div','fe-legend')
   for(const [key,amount,part] of [['Pedidos',volume,share],['Gasto por pedido',spend,100-share]]){
    const line=add(legend,'div','fe-entry')
    add(line,'span','',(split?part+'% · ':'')+key)
    add(line,'strong','',signed(amount))
    if(!split&&total){
     const bar=add(line,'i','fe-bar')
     bar.style.width=100*Math.abs(amount)/Math.max(Math.abs(volume),Math.abs(spend))+'%'
    }
   }
   const details=add(stats,'div','fe-table')
   for(const row of [['','Antes','Ahora'],['Ventas',cash(b.cents),cash(n.cents)],['Pedidos',fmt(b.orders),fmt(n.orders)],['Por pedido',cash(b.cents/b.orders),cash(n.cents/n.orders)]]){
    for(const text of row)add(details,'span','',text)
   }
   add(stats,'p','fe-note','Calculamos el cambio en pedidos al gasto promedio anterior. El resto viene del cambio en el gasto por pedido.')
   for(const w of opportunities.slice(0,2)){
    const dayName=label(w.now.end,{weekday:'long'}),weekday=dayName.endsWith('s')?dayName:dayName+'s'
    const box=add(stats,'div','fe-box')
    add(box,'b','','Oportunidad · '+weekday)
    add(box,'strong','',cash(w.potential)+' de venta posible')
    add(box,'p','','En cuatro '+weekday+', los pedidos pasaron de '+fmt(w.before.orders)+' a '+fmt(w.now.orders)+'. El gasto por pedido bajó de '+cash(w.before.cents/w.before.orders)+' a '+cash(w.now.cents/w.now.orders)+'.')
    add(box,'p','','Si mantienes '+fmt(w.now.orders)+' pedidos y recuperas el promedio anterior, esa sería la venta extra. '+(w===opportunities[0]?'Prueba ofrecer una guarnición y mide cuánto deja después de su costo.':'Revisa qué extras se vendían antes y cuáles dejaron de pedir.'))
   }
   const result=card(profit,gross===null?(valid?'Revisa costos':'Faltan costos'):gross?mx(Math.abs(gross)/100)+' '+dir(gross):'Sin cambio',
    (gap?'Ventas '+pct(ratio)+' '+dir(ratio):'Ventas iguales')+'\n'+(gross===null?'Ganancia por confirmar':'Tras el costo de producto'),comparison)
   result.classList.add('fe')
   if(gap>0)add(result,'h3','',cash(gap)+' más en ventas')
   if(!valid)add(result,'p','fe-box','Falta un corte de costos que coincida con las ventas de ambos periodos.')
   else if(flagged){
    const box=add(result,'div','fe-box')
    add(box,'b','',flagged===margin.now?'Últimos 28 días':'Periodo anterior')
    if(flagged.productCost>2*flagged.productSales){
     add(box,'strong','',name(flagged.name))
     add(box,'p','','Poster registra '+cash(flagged.productSales)+' en ventas. El costo que se deduce de su reporte es '+cash(flagged.productCost)+'.')
     add(box,'p','','Revisa la receta, las unidades y el costo de los ingredientes en Poster antes de tomar esta cifra como pérdida.')
    }else add(box,'p','',flagged.missing?'Hay productos vendidos sin costo positivo registrado. Revisa sus recetas en Poster.':flagged.items!==flagged.sales?'El desglose de productos no coincide con la venta total. Revisa los cargos y ajustes en Poster.':'Los costos registrados superan las ventas. Verifica las unidades y recetas en Poster.')
   }else{
    add(result,'h3','','Después de pagar el producto')
    add(result,'p','','Antes quedaban '+cash(b.cents-margin.before.cost)+'. Ahora quedan '+cash(n.cents-margin.now.cost)+'.')
   }
   add(result,'h3','','¿Qué tendría que pasar para ganar más?')
   add(result,'p','',gap>0?'Si tus costos y gastos juntos subieron menos de '+cash(gap)+', ganaste más. Si subieron justo eso, quedaste igual.':gap<0?'Tendrías que haber reducido tus costos y gastos en más de '+cash(-gap)+'.':'Con las mismas ventas, ganarías más si bajaron tus costos y gastos.')
   add(result,'p','fe-note','Para confirmar la ganancia neta hay que conciliar también nómina, renta, comisiones, impuestos y demás gastos de ambos periodos.')
  }else{card(growth);card(profit)}
  title('Lo que pide tu gente',period+' · Poster')
  const menuQs=['¿Qué vendo más?','¿Qué vendo menos?','¿Qué se compra junto?','¿Qué paquete probaría Fudi?']
  if(rank?.units?.length){
   const lead=rank.units[0],leader=rank.sales[0]
   const board=card(menuQs[0],name(lead.name),fmt(lead.n)+' unidades vendidas',date(rank.start)+' al '+date(rank.end)+' · Poster')
   board.classList.add('fr')
   const cash=c=>mx(c/100,2)
   if(leader)add(board,'p','fr-lead','En pesos lidera '+name(leader.name)+' con '+cash(leader.n)+', el '+pct(leader.n/rank.total)+' de la venta total.')
   const nav=add(board,'div','fr-nav')
   nav.setAttribute('role','group')
   nav.setAttribute('aria-label','Comparar productos')
   const lists=[
    ['Unidades',rank.units,'Más vendidos por unidad','Cada paquete cuenta como una unidad. Se excluyen productos a granel.'],
    ['Ventas',rank.sales,'Más vendidos en pesos','Incluye productos a granel. Las ventas no indican la ganancia.'],
    ['Crecimiento',rank.gains,'Mayor aumento en pesos','Contra '+date(rank.previous)+' al '+date(day(rank.start,-1))+'. Solo productos vendidos en ambos periodos.']
   ]
   const sections=lists.map(([title,rows,heading,note],index)=>{
    const button=add(nav,'button','',title)
    button.type='button'
    const section=add(board,'div','fr-list')
    section.id='fr-list-'+index
    button.setAttribute('aria-controls',section.id)
    add(section,'h3','',heading)
    if(!rows.length)add(section,'p','','Sin productos comparables con aumento de ventas.')
    const amount=x=>index===2?x.n-x.was:x.n
    for(const x of rows){
     const row=add(section,'div','fr-row')
     add(row,'b','',name(x.name))
     add(row,'strong','',index===0?fmt(x.n):(index===2?'+':'')+cash(amount(x)))
     const bar=add(row,'i','')
     bar.style.width=100*amount(x)/amount(rows[0])+'%'
     if(index===2)add(row,'small','',cash(x.was)+' antes · '+cash(x.n)+' ahora · +'+pct(amount(x)/x.was))
    }
    add(section,'p','fr-note',note)
    button.onclick=()=>show(index)
    return {button,section}
   })
   function show(index){
    sections.forEach(({button,section},j)=>{
     section.hidden=j!==index
     button.setAttribute('aria-pressed',String(j===index))
    })
   }
   show(0)
   const cuts=rank.cuts.filter(x=>x.name!=='SIN ESPECIFICAR')
   if(cuts.length){
    const box=add(board,'div','fr-cuts')
    add(box,'h3','','¿Cómo aprovechar mejor el pollo?')
    add(box,'p','fr-note','Pieza crujiente suelta · Dos periodos de 28 días')
    const table=add(box,'div','fr-table')
    for(const text of ['Corte','Antes','Ahora','Cambio'])add(table,'b','',text)
    for(const x of rank.cuts){
     for(const text of [name(x.name),fmt(x.was),fmt(x.n),(x.n>x.was?'+':'')+fmt(x.n-x.was)])add(table,'span','',text)
    }
    const breast=rank.breast[0]
    if(breast)add(box,'p','fr-note',name(breast.name)+' se vende aparte · '+fmt(breast.n)+' ahora y '+fmt(breast.was)+' antes.')
    const best=cuts[0],low=cuts.at(-1)
    if(best.n>low.n&&low.n>0){
     const difference=best.n-best.was
     if(difference>0)add(box,'p','',name(best.name)+' aumentó en '+fmt(difference)+' unidades. Revisa si se agota antes de terminar el turno.')
     add(box,'strong','fr-callout','Por cada '+name(low.name).toLowerCase()+' se vendieron '+(best.n/low.n).toFixed(1)+' '+name(best.name).toLowerCase()+'s.')
     add(box,'p','','Los paquetes no están en este conteo. Revisa cuántas piezas llevan y cuántas quedan al cierre.')
     add(box,'p','','Si sobran piezas de '+name(low.name).toLowerCase()+', prueba ofrecerlas como extra. Compara cuántas sobran y cuánto dejan en días similares.')
    }else add(box,'p','','Compara las piezas sueltas con las usadas en paquetes y revisa si algún corte se agotó durante el turno.')
   }
   add(board,'p','fr-note','Poster · Ventas por producto, agrupadas por presentación principal, sin bolsas ni desechables.'+(rank.items!==rank.total?' El desglose difiere en '+cash(Math.abs(rank.total-rank.items))+' del total de ventas.':''))
  }else if(m)card(menuQs[0],name(m.top),fmt(m.units)+' unidades vendidas','Clasificación completa pendiente de actualizar.')
  else card(menuQs[0])
  if(m){
   const basis='Se comparan productos vendidos por pieza. Se excluyen desechables identificados por nombre.'

   card(menuQs[1],name(m.low),fmt(m.least)+(m.least===1?' unidad':' unidades')+' en el periodo','Revisa si estuvo disponible todos esos días. '+basis+' Aquí no aparecen productos sin ventas.')
   card(menuQs[2],name(m.focus),m.pair?'Con '+name(m.pair)+' en '+fmt(m.both)+' de '+fmt(m.base)+' pedidos':'Sin acompañante registrado',
    'Se cuentan tickets distintos con el paquete. '+(m.pair?'En '+pct(m.both/m.base)+' también aparece '+name(m.pair)+'.':''))
   card(menuQs[3],name(m.focus),mx(m.cents/100)+' en ventas'+(m.pair?'\nPrueba ofrecer '+name(m.pair):''),
    'Es el paquete identificado con más ventas en pesos. Antes de ofrecer un descuento, revisa el costo de ambos productos. La venta por sí sola no indica la ganancia.')
   add(root,'p','fq-period',fmt(m.tickets)+' tickets de venta · '+fmt(m.review)+' fuera del análisis')
  }else menuQs.slice(1).forEach(q=>card(q))
  title('Lo que conviene revisar','Compras, horarios e inventario')
  const cost='¿Qué insumo subió más?',w=c?.winner
  if(w){
   const rate=w.after/w.before-1,unit=w.unit==='p'?'pieza':w.unit
   card(cost,rate>0?name(w.name):'Ninguno',(rate>0?pct(rate)+' más por '+unit:'Sin aumentos')+'\n'+date(day(c.end,-6))+' al '+date(c.end),
   'Poster · '+c.matched+' insumos comprados en ambas semanas. '+name(w.name)+' pasó de '+mx(w.before,2)+' por '+unit+' ('+date(c.start)+' al '+date(day(c.start,6))+') a '+mx(w.after,2)+'. Se divide el gasto entre la cantidad comprada.')
  }else card(cost,undefined,c?'Sin compras comparables al '+date(c.end):'')
  const timing='¿Qué hora podría aprovechar?'
  if(m)card(timing,hour(m.slot)+' a '+hour(m.slot+1),fmt(m.orders)+' tickets cerrados\n'+period,
    'La hora más fuerte comenzó a las '+hour(m.peak)+' con '+fmt(m.peakOrders)+' cierres. Prueba ofrecer un extra y mide el resultado. Poster registra aquí la hora de cierre del ticket.')
  else card(timing)
  if(g)card(fewer,(g.now.cents>g.before.cents&&g.now.orders<g.before.orders?'Sí':'No')+' · '+change,
    fmt(g.now.orders)+' pedidos en 28 días\nHasta el '+date(g.now.end),'Antes hubo '+fmt(g.before.orders)+' pedidos. '+comparison)
  else card(fewer)
  const stock='¿Qué reviso antes de comprar?'
  if(s)card(stock,s.count?name(s.name):'Sin negativos',(s.count?'Poster marca '+fmt(s.qty)+' '+s.unit:'Saldo registrado')+'\n'+date(s.day)+' · '+new Date(s.updated).toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit',timeZone:'America/Mexico_City'}),
   'Poster · '+s.count+' saldos negativos. Se prioriza el saldo más bajo en kilos. Confirma existencias físicas y recepciones antes de pedir.')
  else card(stock)
 }
 return {mount}
})()
