'use strict'
function analyzeHours(m){
 const first=(new Date(m.start).getUTCDay()+6)%7
 const hours=Array.from({length:24},(_,h)=>({h,n:0,cents:0,days:Array(7).fill(0),dates:new Set()}))
 for(const [day,h,n,c] of m.hourly){
  const x=hours[h]
  x.n+=n;x.cents+=c;x.days[(first+day)%7]+=n;x.dates.add(day)
 }
 const peak=hours.reduce((a,b)=>a.n>=b.n?a:b)
 // Compare interior hours only, with sales on both sides on every date.
 const dips=[]
 for(const x of hours.slice(1,-1)){
  if([hours[x.h-1],x,hours[x.h+1]].some(y=>y.dates.size!==28))continue
  x.days.forEach((n,i)=>{
   const ref=(x.n-n)/6
   if(n<ref)dips.push({h:x.h,i,n,ref,gap:ref-n})
  })
 }
 const evening=hours.slice(17,19)
 const count=evening.reduce((a,x)=>a+x.n,0)
 const avg=count?evening.reduce((a,x)=>a+x.cents,0)/count/100:null
 return {hours,peak,dip:dips.sort((a,b)=>b.gap-a.gap)[0],avg,count}
}
function lateTrial({start,end,nights,orders,ticket,food,labor,power,waste,shift}){
 const whole=x=>Number.isInteger(x)&&x>=0
 if(![start,end,nights,orders,shift].every(whole)||orders>9999||ticket>999999||[ticket,food,labor,power,waste].some(x=>x!=null&&(x<0||x>999999||Math.abs(x*100-Math.round(x*100))>0.00001))||start>=end||end>24||!nights||nights>28||
   shift>orders||!Number.isFinite(ticket)||ticket<=0)return null
 const sales=(orders-shift)*ticket
 if(![food,labor,power,waste].every(x=>Number.isFinite(x)&&x>=0))return {sales}
 const fixed=labor*(end-start)+power+waste,each=ticket-food
 return {sales,fixed,net:((orders-shift)*each-fixed)*nights,needed:each>0?Math.floor((fixed*100+1e-7)/Math.round(each*100))+1:null}
}
if(typeof module!=='undefined')module.exports={analyzeHours,lateTrial}

function renderFudiHours(m,{card,add,mx,fmt,date,period,yesterday,hour,name}){
 const q='¿A qué hora estamos dejando de vender?'
 if(!m?.hourly||m.end!==yesterday)return card(q,'Corte pendiente',period,'Esperando los cierres de los últimos 28 días.')
 const {hours,peak,dip,avg,count}=analyzeHours(m)
 const days=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
 const hh=h=>String(h).padStart(2,'0')+':00'
 const range=h=>hh(h)+' a '+hh(h+1)
 const box=card(q,dip?days[dip.i]:range(peak.h),dip?range(dip.h)+'\n'+fmt(dip.n)+' cierres en 4 semanas':'Hora con más cierres',period+' · Hora de cierre en Poster')
 box.classList.add('fb','fo','fh')
 const nav=add(box,'div','fm-nav'),body=add(box,'div','fo-body')
 let campaign=null
 box.addEventListener('ticket-campaign',e=>{
  campaign=e.detail
  go(4)
 })
 let tab=0,metric=0,product=m.focus,draft=''
 const model={start:19,end:21,nights:8,orders:5,ticket:avg==null?'':+avg.toFixed(2),shift:0,food:'',labor:'',power:'',waste:''}
 const values=()=>Object.fromEntries(Object.entries(model).map(([k,v])=>[k,v===''?null:Number(v)]))
 const note=t=>add(body,'p','fo-note',t)
 const money=n=>(n<0?'−':'')+mx(Math.abs(n),2)
 function button(parent,title,fn,cls=''){
  const b=add(parent,'button',cls,title);b.type='button';b.onclick=fn;return b
 }
 function go(i){if(i!==4)campaign=null;tab=i;draw();nav.scrollIntoView({block:'start'})}
 const tabs=['Mis horarios','Horas flojas','Fudi Radar','Abrir más tiempo','Plan de Fudi'].map((t,i)=>button(nav,t,()=>go(i)))
 const action=(t,i)=>button(body,t,()=>go(i),'fb-action')
 function link(title,url){
  const a=add(body,'a','fh-link',title)
  a.href=url;a.target='_blank';a.rel='noopener noreferrer'
 }
 function draw(){
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
  body.replaceChildren()
  if(tab===0){
   add(body,'h3','','Tu hora más movida · '+range(peak.h))
   note(fmt(peak.n)+' tickets · '+money(peak.cents/100)+' en 28 días')
   const group=add(body,'div','fo-options')
   ;['Tickets','Ventas','Por pedido'].forEach((t,i)=>button(group,t,()=>{metric=i;draw()}).setAttribute('aria-pressed',String(metric===i)))
   const value=x=>[x.n,x.cents/100,x.n?x.cents/100/x.n:0][metric]
   const max=Math.max(...hours.map(value))
   for(const x of hours.filter(x=>x.n)){
    const row=add(body,'div','fh-bar')
    add(row,'span','',hh(x.h))
    add(add(row,'div','fo-track'),'i','').style.width=100*value(x)/max+'%'
    add(row,'b','',metric?money(value(x)):fmt(x.n))
   }
   note('Cada fila cubre una hora. Sin cierres no sabemos si estaba abierto o si faltó producto.')
   action('Comparar por día',1)
  }else if(tab===1){
   add(body,'h3','',dip?days[dip.i]+' · '+range(dip.h):'Cierres por día')
   note(dip?'En cuatro '+days[dip.i].toLowerCase()+' hubo '+dip.n+' cierres. Los demás días promediaron '+dip.ref.toFixed(1)+' por cada cuatro fechas a esa hora.':'Faltan horas interiores con registros en los 28 días.')
   const table=add(body,'table','fh-map')
   const tr=add(table,'tr','')
   for(const label of ['Hora','Lu','Ma','Mi','Ju','Vi','Sá','Do'])add(tr,'th','',label)
   const max=Math.max(...hours.flatMap(x=>x.days))
   for(const x of hours.filter(x=>x.n)){
    const row=add(table,'tr','')
    add(row,'th','',hh(x.h))
    x.days.forEach((n,i)=>{
     const cell=add(row,'td',dip?.h===x.h&&dip.i===i?'fh-mark':'',n||'–')
     cell.style.background='rgba(0,126,120,'+(n/max*.85)+')'
     if(n/max>.67)cell.style.color='white'
    })
   }
   note('Más oscuro significa más cierres. El guion indica que no hay registros. Resaltamos la mayor diferencia frente a otros días, solo en horas con cierres antes, durante y después en las 28 fechas.')
   note('Revisa agotados y turnos antes de atribuirlo a falta de clientes.')
   if(dip)button(body,'Preparar campaña para esta hora',()=>{
    Object.assign(model,{start:dip.h,end:dip.h+1,nights:4,ticket:+(hours[dip.h].cents/hours[dip.h].n/100).toFixed(2),food:'',labor:'',waste:'',power:''})
    draft='';go(4)
   },'fb-action')
   action('Ver qué hace la industria',2)
  }else if(tab===2){
   add(body,'h3','','¿Vale la pena probar la cena?')
   const late=hours.slice(19,23).reduce((n,x)=>n+x.n,0)
   note('Chicanito · '+fmt(late)+' cierres de 19:00 a 23:00 en 28 días. Falta medir cuánto tiempo hubo servicio.')
   add(body,'p','','En México, DiDi Food reportó 33 millones de pedidos entre las 19:00 y las 23:00, de unos 130 millones en total. Es una pista para probar entregas.')
   link('El Financiero · 29 oct 2026','https://www.elfinanciero.com.mx/opinion/colaborador-invitado/2026/10/29/la-mesa-digital-nuevas-formas-de-conectar-con-la-comida/')
   add(body,'p','','En EE. UU., Building H estimó que la cena representaba entre 30% y 40% de las ventas de Chick-fil-A. Raising Cane’s en Inglewood anuncia servicio de madrugada. El horario no revela sus ventas.')
   link('Chick-fil-A · Building H, 2024','https://www.buildingh.org/index/2024/profiles/chick-fil-a')
   link('Raising Cane’s · Horario de Inglewood','https://locations.raisingcanes.com/ca/inglewood/3895-w-century-blvd')
   note('Referencias revisadas el 15 dic 2026. El simulador usa tus tickets, sin trasladar porcentajes de otras marcas.')
   add(body,'h3','','Radar de noticias · '+date(m.day))
   if(m.news?.length){
    for(const x of m.news){link(x.title,x.url);note(x.source+' · '+date(x.date))}
    note('Selección automática de Google Noticias. Verifica cada nota antes de tomar decisiones.')
   }else note(m.news?'Sin nuevos titulares relevantes en la búsqueda.':'No se pudo consultar el flujo de noticias en este corte.')
   button(body,'Simular la cena',()=>{if(model.start<17){Object.assign(model,{start:19,end:21,nights:8,ticket:avg==null?'':+avg.toFixed(2)});draft=''}go(3)},'fb-action')
  }else if(tab===3)simulate()
  else plan()
 }
 function simulate(){
  add(body,'h3','','¿Cuánto dejaría abrir más tiempo?')
  note(model.start<17?'Escenario de día. Usa el ticket de la hora elegida y ajusta los gastos por turno.':avg?'Ticket de referencia · '+money(avg)+' en '+fmt(count)+' cierres de 17:00 a 19:00. Ajusta los supuestos.':'Ingresa tu ticket estimado. No hay cierres de 17:00 a 19:00.')
  const summary=add(body,'div','')
  summary.setAttribute('aria-live','polite')
  const fields=add(body,'div','fh-fields')
  const inputs=[]
  for(const [key,title,max] of [['start','Inicio (hora)',23],['end','Fin (hora)',24],['nights','Turnos',28],['orders','Pedidos por turno',9999],['shift','Ya vendías antes',9999],['ticket','Ticket ($)'],['food','Costo por pedido ($)'],['labor','Personal por hora ($)'],['power','Energía por turno ($)'],['waste','Merma por turno ($)']]){
   const label=add(fields,'label','fb-field',title)
   const el=add(label,'input','')
   inputs.push(el)
   Object.assign(el,{type:'number',min:0,step:max?1:0.01,max:max||999999,inputMode:max?'numeric':'decimal',value:model[key],placeholder:'Por confirmar'})
   el.oninput=()=>{model[key]=el.value;draft='';update()}
  }
  note('Usa horas de 0 a 24. En “Ya vendías antes” pon los pedidos por turno que solo cambiarían de horario. Incluye empaque y comisión en el costo por pedido. Escribe 0 si el gasto no aplica.')
  const bottom=add(body,'div','')
  bottom.setAttribute('aria-live','polite')
  const next=button(body,'Preparar prueba y campaña',()=>go(4),'fb-action')
  function update(){
   summary.replaceChildren();bottom.replaceChildren()
   const v=values(),r=inputs.every(x=>x.validity.valid)?lateTrial(v):null
   next.disabled=!r
   if(!r){add(summary,'p','','Revisa las horas, el ticket y los pedidos. El fin debe ser posterior al inicio y los pedidos trasladados no pueden superar el total.');return}
   const h=add(summary,'div','fb-sum')
   add(h,'span','',hh(v.start)+' a '+hh(v.end)+' · '+v.nights+' turnos')
   add(h,'strong','',money((r.net??r.sales*v.nights)))
   add(h,'span','',r.net==null?'Venta adicional estimada. Completa los cuatro costos para ver cuánto queda.':'Después de costos adicionales, antes de impuestos y publicidad.')
   add(bottom,'p','',fmt(v.orders-v.shift)+' pedidos nuevos por turno · '+money(r.sales)+' de venta adicional.')
   if(r.net!=null){
    add(bottom,'p','',r.needed==null?'El ticket no cubre el costo por pedido.':r.needed+' pedidos nuevos por turno para ganar dinero.')
    add(bottom,'p','fo-note','Gasto adicional por turno sin alimentos · '+money(r.fixed))
   }
  }
  update()
 }
 function plan(){
  if(campaign){
   add(body,'h3','','Campaña · '+campaign.when)
   note('Borrador privado. Confirma disponibilidad y fechas antes de compartir.')
   const area=add(body,'textarea','')
   area.setAttribute('aria-label','Campaña de ticket promedio')
   area.rows=11
   area.value=campaign.text||('Chicken Chicanito · '+campaign.when+'\nMeta por pedido: '+campaign.goal+'\n\nTexto para clientes\n¿Hoy toca '+name(m.focus)+'? Pregunta por las guarniciones para compartir. ¡Te esperamos en Chicanito!\n\nEn caja · Ofrecer una opción por pedido compatible. Medir pedidos, gasto promedio y costo extra durante cuatro semanas.')
   area.oninput=()=>{campaign.text=area.value}
   const save=add(body,'a','fh-link','Guardar borrador (.txt)')
   save.download='Chicanito-ticket-'+m.end+'.txt'
   save.href='#'
   save.onclick=()=>{save.href='data:text/plain;charset=utf-8,'+encodeURIComponent(area.value)}
   button(body,'Volver al plan de horarios',()=>{campaign=null;go(4)},'fb-action')
   return
  }
  const v=values(),r=lateTrial(v)
  const weak=dip&&v.start===dip.h&&v.end===dip.h+1
  add(body,'h3','',weak?'Prueba de los '+days[dip.i].toLowerCase():'Prueba de horario extendido')
  if(!r){note('Completa el horario y los pedidos para preparar tu prueba.');action('Ajustar escenario',3);return}
  const span=hh(v.start)+' a '+hh(v.end)
  add(body,'p','',span+' · '+v.nights+' turnos · Meta de '+fmt(v.orders-v.shift)+' pedidos nuevos por turno.')
  note(r.net==null?'Falta confirmar costos antes de decidir.':r.net>0?'Quedarían '+money(r.net)+' después de costos adicionales, antes de impuestos y publicidad.':'Con estos supuestos no queda ganancia. Revisa los costos y la meta.')
  add(body,'p','','Alterna días de prueba y días con horario normal. Compara los mismos días de la semana y registra pedidos, faltantes, merma y gasto extra. Revisa cuánto quedó en el día completo.')
  action('Ajustar horario y costos',3)
  add(body,'h3','','Producto para anunciar')
  const select=add(body,'select','')
  select.setAttribute('aria-label','Producto de campaña')
  const products=[...new Set([m.focus,...(m.offers||[]).map(x=>x.name)])]
  products.forEach((p,i)=>{const o=add(select,'option','',name(p));o.value=i;o.selected=p===product})
  note('Paquetes vendidos en el periodo. Confirma existencias y fechas antes de compartir.')
  const create=button(body,'Crear campaña',()=>{
   draft='Chicken Chicanito · Borrador privado\n'+v.nights+' turnos de prueba · '+(weak?days[dip.i]+' ':'')+span+'\nObjetivo diario: '+(v.orders-v.shift)+' pedidos nuevos.\nCanales sugeridos: WhatsApp e Instagram.\n\nTexto para clientes\n'+(v.start>=17?'Hoy descansa de la cocina.':'¡Hoy se antoja pollo!')+' Disfruta '+name(product)+' en Chicken Chicanito. Te esperamos de '+span+' los días [fechas]. Escríbenos para hacer tu pedido.\n\nControl interno · Revisar existencias, personal y horario. Comparar ventas y costos del día completo con días similares.'
   show()
  },'fb-action')
  const draftBox=add(body,'div','')
  select.onchange=()=>{product=products[+select.value];draft='';show()}
  function show(){
   draftBox.replaceChildren()
   create.hidden=!!draft
   if(!draft)return
   const area=add(draftBox,'textarea','')
   area.rows=12;area.value=draft;area.setAttribute('aria-label','Borrador editable')
   area.oninput=()=>{draft=area.value}
   const download=add(draftBox,'a','fh-link','Guardar borrador (.txt)')
   download.download='Chicanito-campana-'+m.end+'.txt'
   download.href='#'
   download.onclick=()=>{download.href='data:text/plain;charset=utf-8,'+encodeURIComponent(area.value)}
   add(draftBox,'p','fo-note','Solo en esta pantalla. Guarda el borrador antes de cambiar el escenario o salir. Nada se publica.')
  }
  show()
 }
 draw()
}
