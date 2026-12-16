'use strict'
// Monetary inputs are cents. Compare switching existing buyers with selling new add-ons.
function bundleMath({base,side,price,cost,mainCost,extra,existing}){
 const discount=base+side-price
 const each=cost==null?null:price-base-cost
 const lost=existing*discount
 return {discount,each,lost,unit:cost==null||mainCost==null?null:price-mainCost-cost,
  net:each==null?null:extra*each-lost,
  minimum:each>0?Math.ceil(lost/each):null}
}
if(typeof module!=='undefined')module.exports={bundleMath}

function renderFudiBundles(m,q,{card,add,mx,name,fmt,date,yesterday}){
 const groups=(m.offers||[]).filter(p=>p.quote&&p.sides.some(x=>x.quote&&x.both>=20))
 if(m.end!==yesterday||!groups.length){
  card(q,'Sin propuesta',date(m.start)+' al '+date(m.end),'Falta un corte reciente con precios y al menos 20 pedidos juntos.')
  return
 }
 const money=n=>n==null?'Falta costo':(n<0?'−':'')+mx(Math.abs(n)/100,n%100?2:0)
 const box=card(q,name(groups[0].name),'Comparar paquetes',date(m.start)+' al '+date(m.end)+' · Poster · Solo simulación')
 const face=box.previousElementSibling
 box.classList.add('fo','fb')
 const chooser=(parent,title,labels)=>{
  const el=add(parent,'select','')
  el.setAttribute('aria-label',title)
  labels.forEach((x,i)=>{add(el,'option','',x).value=i})
  return el
 }
 const main=chooser(box,'Paquete base',groups.map(p=>name(p.name)+' · '+money(p.quote.price)))
 const nav=add(box,'div','fm-nav')
 const body=add(box,'div','fo-body')
 let tab=0,pack,choices,side,grams,price,rate,switchRate,cost,mainCost,verified
 const base=()=>pack.quote.price
 const portion=v=>v==null?null:Math.round(v*grams/100)
 const full=()=>base()+portion(side.quote.price)
 const possible=()=>pack.base-side.both
 const simulate=value=>bundleMath({base:base(),side:portion(side.quote.price),price:value,cost,mainCost,
  extra:Math.round(possible()*rate/100),existing:Math.round(side.both*switchRate/100)})
 const note=(parent,msg)=>add(parent,'p','fo-note',msg)
 const button=(parent,label,fn,active)=>{
  const b=add(parent,'button','',label)
  b.type='button'
  b.onclick=fn
  if(active!=null)b.setAttribute('aria-pressed',String(active))
  return b
 }
 const tabs=['Paquetes','Precio ideal','¿Cuánto gano?','Pruébalo'].map((x,i)=>button(nav,x,()=>{tab=i;draw()}))
 function reset(){
  cost=portion(side.quote.cost)
  mainCost=pack.quote.cost
  verified=false
  price=full()-Math.min(500,Math.floor(portion(side.quote.price)/2))
 }
 function change(){
  pack=groups[+main.value]
  const {rows,favorites}=fudiOffers(pack,m.tickets)
  choices=[...new Set([...favorites,...rows])].filter(x=>x.both>=20&&x.quote)
  side=choices[0]
  grams=250
  rate=3
  switchRate=100
  reset()
  draw()
 }
 function line(parent,label,value){
  const el=add(parent,'div','fb-row')
  add(el,'span','',label)
  add(el,'b','',value)
 }
 function result(parent){
  const v=simulate(price)
  const extra=Math.round(possible()*rate/100),existing=Math.round(side.both*switchRate/100)
  parent.replaceChildren()
  const hero=add(parent,'div','fb-sum')
  add(hero,'span','','En 28 días · '+(verified?'Costos confirmados por ti':'Costos de ficha sin validar'))
  add(hero,'strong','',v.net==null?'Valida el costo':money(Math.abs(v.net))+(v.net>0?' más':v.net<0?' menos':' de cambio'))
  add(hero,'span','','Después de costos directos, antes de gastos fijos')
  line(parent,fmt(extra)+' extras nuevos',money(v.each==null?null:extra*v.each))
  line(parent,'Descuento en '+fmt(existing)+' pedidos habituales',money(-v.lost))
  note(parent,'Suponemos que cada pedido lleva una porción de '+grams+' g y que no desplaza otros extras.')
 }
 function inputs(parent,label,value){
  const wrap=add(parent,'label','fb-field',label)
  const input=add(wrap,'input','')
  input.type='text'
  input.inputMode='decimal'
  input.value=value==null?'':(value/100).toFixed(2)
  return input
 }
 function cents(input){
  const s=input.value.trim().replace(',','.')
  return /^\d{1,5}(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):null
 }
 function draw(){
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
  face.querySelector('.fq-value').textContent=name(pack.name)
  face.querySelector('.fq-line').textContent='+ '+name(side.name)+' · '+grams+' g\nPrueba a '+money(price)
  body.replaceChildren()
  add(body,'h3','',tab===0?'Elige la guarnición':name(side.name)+' · '+grams+' g · '+money(price))
  if(tab===0){
   note(body,'Primero las que destacan con este paquete. Mínimo 20 pedidos juntos.')
   for(const x of choices){
    const row=button(body,'',()=>{if(side!==x){side=x;reset()}tab=1;draw()},x===side)
    row.className='fb-choice'
    line(row,name(x.name),money(base()+portion(x.quote.price)))
    add(row,'small','',fmt(x.both)+' juntos · '+(100*x.rate).toFixed(1)+'% con este paquete y '+(100*x.otherRate).toFixed(1)+'% sin él')
   }
   note(body,'Precios por separado con '+grams+' g de guarnición. Toca una para simular.')
   return
  }
  if(tab===1){
   const portionBox=add(body,'div','fo-options')
   for(const g of [200,250,300])button(portionBox,g+' g',()=>{if(grams!==g){grams=g;reset();draw()}},grams===g)
   note(body,'Cambiar porción o producto restablece precio y costos de ficha.')
   line(body,'Por separado',money(base())+' + '+money(portion(side.quote.price))+' = '+money(full()))
   const input=inputs(body,'Precio de prueba en pesos',price)
   const compare=add(body,'div','fo-options')
   for(const d of [0,500,1000])if(full()-d>=base())button(compare,money(full()-d),()=>{price=full()-d;draw()},price===full()-d)
   const feedback=add(body,'div','')
   function slider(title,max,current,set){
    const wrap=add(body,'label','fb-field')
    const label=add(wrap,'span','',title(current))
    const bar=add(wrap,'input','')
    Object.assign(bar,{type:'range',min:0,max,value:current})
    bar.oninput=()=>{set(+bar.value);label.textContent=title(+bar.value);update()}
   }
   slider(n=>n+' de cada 100 que hoy no lo piden lo agregan',100,rate,n=>rate=n)
   slider(n=>n+'% de los '+side.both+' que ya compran ambos toma la oferta',100,switchRate,n=>switchRate=n)
   const preview=add(body,'div','')
   preview.setAttribute('aria-live','polite')
   function update(){
    const value=cents(input)
    if(value==null||value<base()||value>full()){
     feedback.textContent='Usa un precio entre '+money(base())+' y '+money(full())+'. Conservamos el último precio válido.'
     preview.replaceChildren()
     return
    }
    price=value
    feedback.textContent='Ahorro por pedido · '+money(full()-price)
    body.querySelector('h3').textContent=name(side.name)+' · '+grams+' g · '+money(price)
    face.querySelector('.fq-line').textContent='+ '+name(side.name)+' · '+grams+' g\nPrueba a '+money(price)
    for(const b of compare.children)b.setAttribute('aria-pressed',String(b.textContent===money(price)))
    result(preview)
   }
   input.oninput=update
   update()
   const table=add(body,'div','')
   function comparePrices(){
    table.replaceChildren()
    if(!preview.childElementCount)return
    add(table,'b','','Con los mismos pedidos en 28 días')
    for(const n of [...new Set([full(),full()-500,full()-1000,price])].sort((a,b)=>b-a)){
     if(n>=base())line(table,(n===price?'Tu precio · ':'')+money(n),money(simulate(n).net))
    }
   }
   comparePrices()
   for(const field of body.querySelectorAll('input'))field.addEventListener('input',comparePrices)
   note(body,'Es un escenario. El precio por sí solo no predice cuántos clientes aceptarán.')
   button(body,'Revisar costos',()=>{tab=2;draw()}).className='fb-action'
  }else if(tab===2){
   note(body,'Revisa la receta, mermas, envase y demás costos por pedido. La ficha de Poster puede diferir del costo real.')
   const a=inputs(body,'Costo del paquete base ($)',mainCost)
   const b=inputs(body,'Costo de '+grams+' g de guarnición con extras ($)',cost)
   const msg=add(body,'p','fo-note',(verified?'Costos confirmados por ti. ':'')+'Los cambios solo aplican aquí y se pierden al recargar.')
   msg.setAttribute('role','status')
   const save=button(body,'Confirmar costos para esta prueba',()=>{
    if(!cents(a)||!cents(b)){msg.textContent='Escribe ambos costos mayores a cero, con hasta dos decimales.';return}
    mainCost=cents(a);cost=cents(b);verified=true;draw()
   })
   save.className='fb-action'
   button(body,'Volver a costos de ficha',()=>{const keep=price;reset();price=keep;draw()}).className='fb-reset'
   const totals=add(body,'div','')
   a.oninput=b.oninput=()=>{msg.textContent='Pendiente de confirmar. Si cambias de pestaña se descartan estas ediciones.';totals.hidden=true}
   const v=simulate(price)
   line(totals,'Por paquete completo',money(v.unit))
   line(totals,'Extra sobre vender solo la base',money(v.each))
   result(totals)
  }else{
   const v=simulate(price)
   const target=v.minimum==null?null:Math.floor(v.lost/v.each)+1
   const hero=add(body,'div','fb-sum')
   add(hero,'strong','',cost==null?'Falta el costo':target==null||target>possible()?'Revisa el precio':target+(target===1?' pedido más con guarnición':' pedidos más con guarnición'))
   add(hero,'span','',cost==null?'Captúralo en ¿Cuánto gano?':target==null?'El extra no cubre su costo.':target>possible()?'No alcanza con los pedidos actuales.':'Para ganar más en 28 días con este descuento.')
   if(!verified)note(body,'Estimación con costos de ficha sin confirmar.')
   if(target&&target<=possible()){
    line(body,'Pedidos que hoy no llevan el extra',fmt(possible()))
    line(body,'Para cubrir el descuento',fmt(v.minimum)+' extras')
    add(body,'blockquote','','“¿Le agregamos '+grams+' g de '+name(side.name)+' por '+money(price-base())+' más?”')
    add(body,'p','','Prueba una semana en turnos comparables, unos con la oferta y otros sin ella. Mide cuánto queda por pedido después de costos y si bajan las demás guarniciones.')
   }
   note(body,'No cambia precios en Poster.')
  }
 }
 main.onchange=change
 change()
}
