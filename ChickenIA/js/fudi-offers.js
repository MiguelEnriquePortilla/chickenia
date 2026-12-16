'use strict'
function fudiOffers(pack,tickets,per100=3){
 const rows=pack.sides.map(x=>{
  const rate=x.both/pack.base,other=x.other/(tickets-pack.base)
  const avg=x.paid/x.both,extra=Math.round((pack.base-x.both)*per100/100)
  return {...x,rate,otherRate:other,gap:rate-other,avg,extra,total:Math.round(extra*avg)}
 }).sort((a,b)=>b.both-a.both)
 const favorites=rows.filter(x=>x.both>=20&&x.gap>0).sort((a,b)=>b.gap-a.gap)
 return {rows,favorites}
}
if(typeof module!=='undefined')module.exports={fudiOffers}

function renderFudiOffers(m,q,{card,add,mx,name,fmt,date,yesterday}){
 if(m.end!==yesterday||!m.offers?.length){
  card(q,m.end!==yesterday?'Corte pendiente':'Sin comparación',date(m.start)+' al '+date(m.end),
   'Se requieren paquetes con al menos 100 pedidos, 100 pedidos sin el paquete y guarniciones cobradas en el periodo.')
  return
 }
 const first=m.offers[0]
 const box=card(q,name(first.name),'Consulta las combinaciones',date(m.start)+' al '+date(m.end)+' · Poster')
 box.classList.add('fo')
 const select=add(box,'select','')
 select.setAttribute('aria-label','Elegir paquete')
 m.offers.forEach((p,i)=>{add(select,'option','',name(p.name)+' · '+fmt(p.base)+' pedidos').value=i})
 const nav=add(box,'div','fm-nav')
 const body=add(box,'div','fo-body')
 body.setAttribute('aria-live','polite')
 let view=0,per100=3
 const btns=['Juntos','Favoritos','Oportunidades','En caja'].map((label,i)=>{
  const b=add(nav,'button','',label)
  b.type='button'
  b.onclick=()=>{view=i;draw()}
  return b
 })
 const pct=n=>(n*100).toFixed(1)+'%'
 const cash=c=>mx(c/100,2)
 const note=t=>add(body,'p','fo-note',t)
 function draw(){
  const pack=m.offers[+select.value]
  const {rows,favorites}=fudiOffers(pack,m.tickets,per100)
  const face=box.previousElementSibling
  face.querySelector('.fq-value').textContent=name(pack.name)
  const tied=rows.filter(x=>x.both===rows[0].both)
  face.querySelector('.fq-line').textContent=tied.length>1?tied.length+' guarniciones empatan con '+fmt(rows[0].both)+' pedidos cada una':name(rows[0].name)+' en '+fmt(rows[0].both)+' de '+fmt(pack.base)+' pedidos'
  btns.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===view)))
  body.replaceChildren()
  if(view===0){
   add(body,'h3','','Lo que más agregan')
   for(const x of rows.slice(0,5)){
    const line=add(body,'div','fo-line')
    add(line,'b','',name(x.name))
    add(line,'strong','',fmt(x.both)+' · '+pct(x.rate))
    const track=add(body,'div','fo-track')
    add(track,'i','').style.width=100*x.both/rows[0].both+'%'
   }
   note('De '+fmt(pack.base)+' pedidos con este paquete. Cada guarnición cuenta una vez por pedido, aunque lleven dos porciones.')
  }else if(view===1){
   add(body,'h3','','¿Qué piden más con este paquete?')
   note('Comparamos '+fmt(pack.base)+' pedidos con el paquete y '+fmt(m.tickets-pack.base)+' sin él.')
   for(const x of favorites.slice(0,5)){
    const line=add(body,'div','fo-line')
    add(line,'b','',name(x.name))
    add(line,'strong','',fmt(x.both)+' juntos')
    add(line,'span','','Con paquete '+pct(x.rate)+' · Sin él '+pct(x.otherRate))
   }
   if(!favorites.length)add(body,'p','','Por ahora ninguna destaca con suficientes pedidos.')
   note('Solo mostramos guarniciones que aparecen más seguido con este paquete y se pidieron juntos al menos 20 veces.')
  }else if(view===2){
   add(body,'h3','','¿Cuánto más podría vender?')
   note('Si de cada 100 pedidos que hoy no llevan esa guarnición la agregaran…')
   const options=add(body,'div','fo-options')
   for(const n of [1,3,5]){
    const b=add(options,'button','',n+' de 100')
    b.type='button'
    b.setAttribute('aria-pressed',String(per100===n))
    b.onclick=()=>{per100=n;draw();body.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
   }
   const choices=rows.filter(x=>x.both>=20&&x.extra>0).sort((a,b)=>b.total-a.total)
   note('Escenarios separados de venta en 28 días. Elige una guarnición. Los importes no se suman.')
   if(!choices.length)note('Faltan combinaciones con 20 pedidos o más y espacio para ventas adicionales.')
   for(const x of choices){
    const line=add(body,'div','fo-line')
    add(line,'b','',name(x.name)+(x===favorites[0]?' · En caja':''))
    add(line,'strong','','+'+cash(x.total))
    add(line,'span','',fmt(pack.base-x.both)+' sin esta guarnición · '+fmt(x.extra)+' extras a '+cash(x.avg)+' en promedio')
   }
   note('Suponemos el mismo ritmo de pedidos y cobro promedio, sin sustituir otros extras. Falta descontar costos.')
  }else{
   const pick=favorites[0]||rows.find(x=>x.both>=20)
   if(!pick){note('Aún no hay una guarnición con 20 pedidos junto al paquete. Espera más ventas antes de hacer la prueba.');return}
   add(body,'h3','','Fudi sugiere probar '+name(pick.name))
   add(body,'blockquote','','“¿Le agregamos '+name(pick.name)+' a su pedido?”')
   add(body,'p','','Ya lo pidieron así '+fmt(pick.both)+' veces. '+(favorites.length?'Con este paquete aparece en '+pct(pick.rate)+' de los pedidos y en los demás en '+pct(pick.otherRate)+'.':'Es la guarnición más pedida con este paquete.'))
   note('Confirma existencia y precio. Ofrécela solo si todavía no la pidieron. Alterna turnos similares con y sin sugerencia durante una semana. Compara cuánto se vende en extras por pedido.')
  }
 }
 select.onchange=draw
 draw()
}
