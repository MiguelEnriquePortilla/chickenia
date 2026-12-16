'use strict'
function ticketMix(g,r){
 if(!r?.breakdown?.length||r.start!==g.now.start||r.previous!==g.before.start||r.end!==g.now.end||r.total!==g.now.cents)return null
 const products=r.breakdown.map(x=>({...x,d:x.paid/g.now.orders-x.old/g.before.orders})).sort((a,b)=>b.d-a.d)
 const groups={}
 for(const x of products){
  const k=x.cat==='31'?'Guarniciones':['32','35','37'].includes(x.cat)?'Paquetes':'Resto del menú y otros cargos'
  groups[k]=(groups[k]||0)+x.d
 }
 return {products,groups,gap:Math.abs(r.items-g.now.cents)+Math.abs(r.previousItems-g.before.cents)}
}
function ticketTrial(n,extra,cost,recovery=null){
 const cents=x=>/^\d{1,5}([.,]\d{1,2})?$/.test(x)?Math.round(Number(String(x).replace(',','.'))*100):null
 const e=cents(extra),c=cents(cost)
 if(e==null||cost!==''&&c==null||!n.orders)return null
 const exact=recovery>0&&Math.round(recovery/n.orders)===e
 const sales=exact?recovery:n.orders*e
 return {goal:(n.cents+sales)/n.orders,sales,left:c==null?null:sales-n.orders*c,exact}
}
if(typeof module!=='undefined')module.exports={ticketMix,ticketTrial}

function renderFudiTicket(g,rank,{card,add,mx,fmt,name,root,comparison,yesterday,economics}){
 const q='¿Estoy vendiendo mejor o solamente más?'
 if(!g||g.now.end!==yesterday)return card(q,'Corte pendiente',comparison,'Se necesitan 56 días completos hasta ayer.')
 const {before:b,now:n}=g,{volume,spend,orders,sales}=economics
 const avg=x=>x.cents/x.orders
 const diff=avg(n)-avg(b)
 const cash=c=>mx(c/100,2)
 const sign=c=>(Math.round(Math.abs(c))?(c<0?'−':'+'):'')+cash(Math.abs(c))
 const box=card(q,sign(diff),'Por pedido · '+fmt(Math.abs(orders))+' pedidos '+(orders<0?'menos':orders?'más':'de diferencia')+'\nÚltimos 28 días',comparison)
 box.classList.add('fb','fo','fh','fticket')
 const nav=add(box,'div','fm-nav'),body=add(box,'div','fo-body')
 const days=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado']
 const week=[...g.weekdays].sort((a,b)=>(a.day+6)%7-(b.day+6)%7)
 const weak=week.filter(w=>w.potential>0).sort((a,b)=>b.potential-a.potential)[0]
 const mix=ticketMix(g,rank)
 let scope=weak||g,extra=weak?(weak.potential/weak.now.orders/100).toFixed(2):'5',cost='',active=0
 const when=()=>scope===g?'Todos los días':days[scope.day]
 const note=t=>add(body,'p','fo-note',t)
 const title=t=>add(body,'h3','',t)
 function row(k,v){
  const r=add(body,'div','fb-row')
  add(r,'span','',k);add(r,'b','',v)
 }
 function sum(parent,k,v,t){
  const el=add(parent,'div','fb-sum')
  add(el,'span','',k);add(el,'strong','',v);add(el,'span','',t)
 }
 function button(parent,t,fn,cls='fb-action'){
  const el=add(parent,'button',cls,t);el.type='button';el.onclick=fn;return el
 }
 function go(i){active=i;draw();nav.scrollIntoView({block:'start'})}
 const tabs=['Mi crecimiento','Día por día','¿Qué cambió?','Vender mejor','Plan de Fudi'].map((t,i)=>button(nav,t,()=>go(i),''))
 function jump(id,plan){
  const target=root.querySelector('[data-question="'+id+'"]')
  target.open=true
  target.querySelector('summary').focus({preventScroll:true})
  if(plan)target.querySelector('.fq-info').dispatchEvent(new CustomEvent('ticket-campaign',{detail:plan}))
  else target.scrollIntoView({block:'start'})
 }
 function draw(){
  tabs.forEach((el,i)=>el.setAttribute('aria-pressed',String(active===i)))
  body.replaceChildren()
  if(active===0){
   title(diff>=.5?(orders>0?'Más pedidos y más por pedido':'Subió el gasto por pedido'):diff<=-.5?(sales>0?'Vendiste más, pero bajó el promedio':'Bajó el gasto por pedido'):'El promedio se mantuvo')
   sum(body,'Cambio en ventas',sign(sales),fmt(b.orders)+' pedidos antes · '+fmt(n.orders)+' ahora')
   row('Por cantidad de pedidos',sign(volume))
   row('Por gasto por pedido',sign(spend))
   if(volume*spend>0)note(Math.round(100*volume/sales)+' de cada 100 pesos '+(sales>0?'extra':'de caída')+' se explican por la cantidad de pedidos.')
   row('Promedio anterior',cash(avg(b)))
   row('Promedio actual',cash(avg(n)))
   note('Primero contamos los pedidos de diferencia al promedio anterior. El resto viene del gasto por pedido. Son ventas, falta descontar costos.')
   button(body,'Ver en qué días cambió',()=>go(1))
  }else if(active===1){
   title('Gasto promedio por pedido')
   note('Cuatro semanas contra las cuatro anteriores.')
   const table=add(body,'table','fh-map')
   const head=add(table,'tr','')
   for(const h of ['Día','Antes','Ahora','Cambio'])add(head,'th','',h)
   for(const w of week){
    const r=add(table,'tr',w===weak?'fh-mark':'')
    const d=avg(w.now)-avg(w.before)
    for(const t of [days[w.day].slice(0,3),cash(avg(w.before)),cash(avg(w.now)),sign(d)])add(r,'td','',t)
    r.lastChild.style.background=d<0?'#ffe4ce':'#cbf8ec'
   }
   if(weak){
    sum(body,days[weak.day]+' · Si recuperas el promedio anterior',cash(weak.potential),'de venta adicional con los mismos '+fmt(weak.now.orders)+' pedidos en cuatro semanas.')
    button(body,'Simular esa recuperación',()=>{scope=weak;extra=(weak.potential/weak.now.orders/100).toFixed(2);cost='';go(3)})
   }else note('Ningún día quedó por debajo de su promedio anterior.')
  }else if(active===2){
   if(!mix){note('Falta el desglose de productos del mismo periodo.');return}
   title('¿Qué movió el promedio?')
   note('Dividimos las ventas de cada producto entre todos los pedidos de cada periodo, incluso los que no lo llevan.')
   for(const [k,d] of Object.entries(mix.groups))row(k,sign(d))
   for(const up of [true,false]){
    const list=mix.products.filter(x=>(up?x.d:-x.d)>=.5)
    if(!list.length)continue
    title(up?'Los que más sumaron':'Los que más restaron')
    for(const x of (up?list:list.reverse()).slice(0,3))row(name(x.name),sign(x.d))
   }
   note('Son los 28 días completos. Puede cambiar el precio, la cantidad o lo que eligen los clientes.')
   if(mix.gap)note('Por conciliar entre productos y cortes de Poster · '+cash(mix.gap)+'.')
  }else if(active===3)simulate()
  else{
   const t=ticketTrial(scope.now,extra,cost,scope.potential)
   if(!t){note('Revisa los importes del simulador.');button(body,'Ajustar meta',()=>go(3));return}
   title(when()+' · Prueba de cuatro semanas')
   sum(body,'Meta por pedido',cash(t.goal),'Hoy promedias '+cash(avg(scope.now))+' en '+fmt(scope.now.orders)+' pedidos del periodo.')
   note(t.left==null?'Confirma el costo extra antes de lanzar la prueba.':t.left<=0?'Con ese costo no queda ganancia extra. Ajusta la oferta.':'Después del costo indicado quedarían '+cash(t.left)+' adicionales.')
   button(body,'Ajustar meta y costo',()=>go(3))
   title('En caja')
   note('Prueba una sola oferta. Si el pedido ya incluye guarnición, evita repetirla. Compara pedidos, promedio y cuánto quedó después de costos con los mismos días.')
   button(body,'Ofrecer complementos',()=>jump(7))
   button(body,'Diseñar un paquete',()=>jump(8))
   if(root.querySelector('[data-question="10"] .fh'))button(body,'Crear campaña',()=>jump(10,{when:when(),goal:cash(t.goal)}))
   else note('Campaña pendiente del corte de horarios.')
  }
 }
 function simulate(){
  title('¿Y si sube el promedio?')
  const select=add(body,'select','')
  select.setAttribute('aria-label','Días para simular')
  const scopes=[g,...week]
  scopes.forEach((w,i)=>{const o=add(select,'option','',i?days[w.day]:'Todos los días');o.selected=w===scope})
  select.onchange=()=>{scope=scopes[select.selectedIndex];update()}
  const base=note('')
  function field(t,v,fn){
   const input=add(add(body,'label','fb-field',t),'input','')
   input.inputMode='decimal';input.value=v;input.placeholder='Sin confirmar'
   input.oninput=()=>{fn(input.value.trim());update()}
  }
  field('Pesos extra por pedido',extra,v=>extra=v)
  field('Costo extra promedio por pedido',cost,v=>cost=v)
  note('Reparte el costo adicional entre todos los pedidos, aunque solo algunos lleven el extra.')
  const out=add(body,'div','')
  out.setAttribute('aria-live','polite')
  const next=button(body,'Preparar mi prueba',()=>go(4))
  function update(){
   const n=scope.now,t=ticketTrial(n,extra,cost,scope.potential)
   base.textContent=fmt(n.orders)+' pedidos · '+cash(avg(n))+' en promedio · 4 semanas'+(t?.exact?' · Recuperación calculada con el promedio anterior sin redondear.':'')
   out.replaceChildren();next.disabled=!t
   if(!t){add(out,'p','','Usa importes positivos o cero, con hasta dos decimales.');return}
   sum(out,'Nuevo promedio · '+cash(t.goal),sign(t.sales),'en ventas con los mismos pedidos. '+(t.left==null?'Falta el costo para estimar cuánto queda.':'Después del costo extra quedarían '+sign(t.left)+'.'))
  }
  update()
  note('Escenario editable en pesos redondeados a centavos. No cambia precios en Poster.')
 }
 draw()
}
