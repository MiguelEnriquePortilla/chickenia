'use strict'
function menuActions(mix){
 const push=[],modify=[],review=[],research=[]
 const products=new Map()
 for(const x of mix.rows){
  products.set(x.id,x)
  if(x.promo||!x.was||!x.n){research.push(x);continue}
  if(x.n<=8&&x.was<=8)review.push(x)
  else if(x.n<=28&&x.n>x.was&&x.paid>x.old)push.push(x)
  else if(x.n<x.was&&x.paid<x.old)modify.push(x)
 }
 const gain=x=>x.paid-x.old
 push.sort((a,b)=>gain(b)-gain(a))
 modify.sort((a,b)=>gain(a)-gain(b))
 review.sort((a,b)=>a.paid-b.paid)
 research.sort((a,b)=>Number(b.promo)-Number(a.promo)||Math.abs(gain(b))-Math.abs(gain(a)))
 const families=[]
 for(const f of mix.families){
  const rows=f.ids.map(id=>products.get(id))
  if(rows.some(x=>!x||x.promo))continue
  const up=rows.filter(x=>x.n>x.was)
  const down=rows.filter(x=>x.n<x.was&&x.n>0)
  if(!up.length||!down.length)continue
  const sum=k=>rows.reduce((t,x)=>t+x[k],0)
  families.push({...f,rows,before:sum('was'),now:sum('n'),old:sum('old'),paid:sum('paid'),
   shift:Math.min(up.reduce((t,x)=>t+x.n-x.was,0),down.reduce((t,x)=>t+x.was-x.n,0))})
 }
 families.sort((a,b)=>b.shift-a.shift)
 return {push,modify,review,research,families}
}
if(typeof module!=='undefined')module.exports={menuActions}

function renderMenuActions(mix,question,{card,add,mx,name,date,fmt,day}){
 if(!mix)return card(question,undefined,'Pendiente de actualizar')
 const {push,modify,review,research,families}=menuActions(mix)
 const cash=n=>mx(n/100,2)
 const money=n=>(n>0?'+':n<0?'−':'')+cash(Math.abs(n))
 const range=date(mix.start)+' al '+date(mix.end)
 const intro=card(question,(push.length+modify.length+review.length)+' sugerencias',
  push.length+' para impulsar · '+modify.length+' para ajustar\n'+review.length+' para evaluar retiro',
  range+' contra '+date(mix.previous)+' al '+date(day(mix.start,-1))+' · Poster')
 intro.classList.add('fm')
 add(intro,'p','fm-note','Además, '+research.length+' por investigar entre promociones y productos sin ventas en uno de los periodos.')
 const shortcut=add(intro,'button','fm-jump','Ver qué productos compiten')
 shortcut.type='button'
 const nav=add(intro,'div','fm-nav')
 nav.setAttribute('role','group')
 nav.setAttribute('aria-label','Acciones para el menú')
 const tabs=[
  ['Impulsar',push,'Hasta una unidad diaria en promedio, con más piezas y más ventas que antes.','Dale más visibilidad sin descuento. Mide si crecen las ventas del grupo y cuánto queda después del costo.'],
  ['Modificar',modify,'Cayeron tanto las unidades como los pesos. Primero revisa disponibilidad y cambios en el menú.','Prueba cambiar cómo lo presentas y compara el grupo completo durante cuatro semanas.'],
  ['Evaluar retiro',review,'Ocho unidades o menos en cada periodo. Confirma que estuvieron disponibles las cuatro semanas.','Revisa margen, merma e ingredientes exclusivos. Si comparte insumos y deja ganancia, puede convenir conservarlo.'],
  ['Investigar',research,'Promociones y productos que solo aparecen en uno de los dos periodos.','Confirma las fechas, la disponibilidad y si cambió la clave en Poster.']
 ]
 const panels=tabs.map(([title,rows,why,action],index)=>{
  const btn=add(nav,'button','',title)
  btn.type='button'
  const panel=add(intro,'div','fm-panel')
  panel.id='menu-action-'+index
  btn.setAttribute('aria-controls',panel.id)
  add(panel,'p','fm-note',why)
  if(rows.length)add(panel,'p','fm-label',index<2?'Cambio en ventas · De mayor a menor impacto':'Ventas de los últimos 28 días')
  if(!rows.length)add(panel,'p','','Sin productos que cumplan estas condiciones.')
  for(const [i,x] of rows.entries()){
   const box=add(panel,'details','fm-item')
   box.open=i===0
   const face=add(box,'summary','')
   add(face,'b','',name(x.name))
   add(face,'strong','',index===2||index===3?cash(x.paid):money(x.paid-x.old))
   add(face,'small','',(x.promo?'Promoción · ':'')+(x.was?'Antes '+fmt(x.was):'Sin venta anterior')+' · '+(x.n?'Ahora '+fmt(x.n):'Sin venta actual'))
   add(box,'p','',cash(x.old)+' antes · '+cash(x.paid)+' ahora')
   add(box,'p','',x.days?'Aparece en tickets de '+x.days+' de 28 días.':'Sin tickets válidos en el periodo actual.')
   const peer=families.find(f=>f.ids.includes(x.id))
   if(peer&&index===1)add(box,'p','','Revisa también '+peer.rows.filter(y=>y.n>y.was).map(y=>name(y.name)).join(' y ')+'. El grupo cambió '+money(peer.paid-peer.old)+'.')
   if(index===3)add(box,'p','',x.promo?'Verifica si la promoción seguía vigente.':!x.was?'Puede ser un lanzamiento o un cambio de clave.':'Verifica si seguía en la carta y en caja.')
  }
  if(rows.length)add(panel,'p','fm-tip',action)
  btn.onclick=()=>activate(index)
  return {btn,panel}
 })
 function activate(index){
  panels.forEach(({btn,panel},j)=>{
   panel.hidden=j!==index
   btn.setAttribute('aria-pressed',String(j===index))
  })
 }
 activate(Math.max(0,tabs.findIndex(t=>t[1].length)))
 const heading=add(intro,'h3','','¿Qué productos compiten entre sí?')
 heading.tabIndex=-1
 shortcut.onclick=()=>{heading.focus({preventScroll:true});heading.scrollIntoView({block:'start'})}
 if(!families.length)add(intro,'p','','Sin movimientos opuestos en los grupos comparados.')
 for(const [i,f] of families.entries()){
  const box=add(intro,'details','fm-family')
  box.open=i===0
  const face=add(box,'summary','')
  add(face,'b','',f.name)
  add(face,'strong','',money(f.paid-f.old))
  add(face,'small','','Ventas del grupo · '+fmt(f.before)+' unidades antes y '+fmt(f.now)+' ahora')
  const matrix=add(box,'div','fm-matrix')
  for(const text of ['Producto','Antes','Ahora','Diferencia'])add(matrix,'b','',text)
  for(const x of f.rows){
   for(const text of [name(x.name),fmt(x.was),fmt(x.n),(x.n>x.was?'+':'')+fmt(x.n-x.was)])add(matrix,'span','',text)
  }
  add(box,'p','',cash(f.old)+' antes · '+cash(f.paid)+' ahora')
  const additions=f.rows.filter(x=>x.n>x.was).map(x=>name(x.name))
  const falls=f.rows.filter(x=>x.was>x.n&&x.n).map(x=>name(x.name))
  add(box,'p','','Suben en unidades · '+additions.join(', ')+'. Bajan · '+falls.join(', ')+'.')
  if(f.count)add(box,'p','',fmt(f.shared)+' de '+fmt(f.count)+' tickets del grupo incluyeron dos o más opciones distintas en el último periodo.')
  if(f.rows.some(x=>!x.was||!x.n))add(box,'p','','Un cero indica que no hubo ventas registradas. Confirma cuándo estuvo disponible cada opción.')
  add(box,'p','',f.now<f.before&&f.paid>f.old?'Se vendieron menos unidades, pero entró más dinero. Revisa el costo de cada opción antes de cambiar precios.':f.paid<f.old?'El grupo perdió ventas. Confirma disponibilidad y prueba destacar la opción que cayó, sin bajar el precio.':'Antes de cambiar la oferta, compara el margen de las opciones que subieron y las que bajaron.')
 }
 add(intro,'p','fm-note','Se comparan productos por pieza o paquete. Se revisan grupos de Cruji, Chicanito y costillas cuando unos suben y otros bajan. Los tickets no demuestran que un cliente haya sustituido un producto por otro.')
}
