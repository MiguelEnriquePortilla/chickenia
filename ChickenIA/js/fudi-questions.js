'use strict';
const FudiQuestions=(()=>{
 function mount(report,mx,label){
  const root=document.getElementById('questionsFeed')
  const {growth:g,menu:m,cost:c,stock:s}=report.insights||{}
  const last=report.evaluation?.recent?.[0]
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
  const pending=[['ventas',g?.now.end,yesterday],['menú y horarios',m?.end,yesterday],['compras',c?.end,yesterday],['inventario',s?.day,report.target]].filter(([,d,expected])=>d!==expected)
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
     const cuts=r=>[r.target,r.model,r.insights?.growth?.now.end,r.insights?.menu?.end,r.insights?.cost?.end,r.insights?.stock?.day].join('|')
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
  const accuracy='¿Qué tan cerca estuvo Fudi?'
  if(last)card(accuracy,pct(last.error)+' de error',date(last.day)+' · Previsto '+mx(last.cents/100)+'\nVenta real '+mx(last.real.cents/100),
   'Poster registró '+mx(Math.abs(last.diff)/100,2)+' '+dir(last.diff)+' que el pronóstico '+last.model+'. El error se mide sobre la venta real.')
  else card(accuracy)
  const growth='¿Estoy creciendo?',cause='¿Más pedidos o más gasto?',fewer='¿Vendí más con menos pedidos?'
  let comparison,change
  if(g){
   const {before:b,now:n}=g
   const ratio=n.cents/b.cents-1
   const delta=n.orders-b.orders,avg=n.cents/n.orders-b.cents/b.orders
   comparison=date(n.start)+' al '+date(n.end)+' contra '+date(b.start)+' al '+date(b.end)+'. Poster · Dos periodos de 28 días cerrados.'
   change=delta?fmt(Math.abs(delta))+' pedidos '+dir(delta):'Mismos pedidos'
   card(growth,ratio?pct(ratio)+' '+dir(ratio):'Sin cambio',mx(n.cents/100)+' en 28 días\nAntes '+mx(b.cents/100),comparison)
   card(cause,delta>0&&avg>0?'Los dos':delta>0?'Más pedidos':avg>0?'Más por pedido':'Ninguno',
    change+'\n'+(avg?mx(Math.abs(avg)/100,2)+' '+dir(avg)+' por pedido':'Mismo gasto por pedido'),
    'Cada pedido pasó de '+mx(b.cents/b.orders/100,2)+' a '+mx(n.cents/n.orders/100,2)+'. '+comparison)
  }else{card(growth);card(cause)}
  title('Lo que pide tu gente',period+' · Poster')
  const menuQs=['¿Qué vendo más?','¿Qué vendo menos?','¿Qué se compra junto?','¿Qué paquete probaría Fudi?']
  if(m){
   const basis='Se comparan productos vendidos por pieza. Se excluyen desechables identificados por nombre.'
   card(menuQs[0],name(m.top),fmt(m.units)+' unidades vendidas','En pesos lidera '+name(m.leader)+' con '+mx(m.leaderCents/100)+'. '+basis)
   card(menuQs[1],name(m.low),fmt(m.least)+(m.least===1?' unidad':' unidades')+' en el periodo','Revisa si estuvo disponible todos esos días. '+basis+' Aquí no aparecen productos sin ventas.')
   card(menuQs[2],name(m.focus),m.pair?'Con '+name(m.pair)+' en '+fmt(m.both)+' de '+fmt(m.base)+' pedidos':'Sin acompañante registrado',
    'Se cuentan tickets distintos con el paquete. '+(m.pair?'En '+pct(m.both/m.base)+' también aparece '+name(m.pair)+'.':''))
   card(menuQs[3],name(m.focus),mx(m.cents/100)+' en ventas'+(m.pair?'\nPrueba ofrecer '+name(m.pair):''),
    'Es el paquete identificado con más ventas en pesos. Antes de ofrecer un descuento, revisa el costo de ambos productos. La venta por sí sola no indica la ganancia.')
   add(root,'p','fq-period',fmt(m.tickets)+' tickets de venta · '+fmt(m.review)+' fuera del análisis')
  }else menuQs.forEach(q=>card(q))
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
