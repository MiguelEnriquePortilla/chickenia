'use strict';
const FudiCover=(()=>{
 const $=id=>document.getElementById(id)
 const slot='chickenia:private-study'
 const valid=s=>/^[a-f0-9]{64}$/i.test(s)
 let key=location.hash.slice(1)
 if(valid(key))history.replaceState(null,'',location.pathname+location.search)
 else key=''
 // Carry the private fragment across the existing same-tab sign-in only.
 try{
  const saved=JSON.parse(sessionStorage.getItem(slot))
  sessionStorage.removeItem(slot)
  if(!key && saved?.until>Date.now() && valid(saved.key))key=saved.key
 }catch{}
 function login(){
  if(key)try{sessionStorage.setItem(slot,JSON.stringify({key,until:Date.now()+300000}))}catch{}
 }
 function mount({target,series,estimate:[orders,sales]},mx,label,draw,today){
  if(target!==today)throw Error('Fecha incorrecta')
  const average=sales/orders
  $('forecastSales').textContent=mx(sales)
  $('forecastOrders').textContent=orders+' pedidos'
  $('perOrder').textContent=mx(average,2)
  const weekday=label(target,{weekday:'long'})
  $('weekTitle').textContent='Ventas de los '+weekday+(weekday.endsWith('s')?'':'s')
  const missing=Math.ceil((40000-sales)/average)
  $('receipt').textContent=missing>0?missing+(missing===1?' pedido más':' pedidos más')+' para llegar a $40,000':'El pronóstico alcanza los $40,000'
  const past=series.slice(-4)
  const names=past.map(r=>label(r[0]).replace(/ de |\./g,' ').trim()).concat('Hoy')
  const values=past.map(r=>r[2]).concat(sales)
  const high=Math.max(...values),range=Math.max(high-Math.min(...values),high*.25,1)
  const points=values.map((v,i)=>[62+i*672/(values.length-1),30+80*(high-v)/range])
  const line=points.map(p=>p.join(','))
  $('trend').innerHTML=`<svg viewBox="0 0 796 210" role="img" aria-label="${names.map((n,i)=>n+' '+mx(values[i])).join(', ')}">
   <defs><linearGradient id="aqua" x2="0" y2="1"><stop stop-color="#00f4e6" stop-opacity=".56"/><stop offset="1" stop-color="#00f4e6" stop-opacity="0"/></linearGradient></defs>
   <polygon points="62,179 ${line.join(' ')} 734,179" fill="url(#aqua)"/>
   <polyline points="${line.slice(0,-1).join(' ')}" stroke="#00ffff" stroke-width="7" stroke-linejoin="round" fill="none"/>
   <polyline points="${line.slice(-2).join(' ')}" stroke="#ff8900" stroke-width="6" stroke-dasharray="13 12" stroke-linecap="round"/>
   ${points.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===past.length?16:13}" fill="${i===past.length?'#ff8700':'cyan'}"/><text x="${x}" y="165" text-anchor="middle" font-size="28" fill="${i===past.length?'#ff9000':'white'}">${names[i]}</text>`).join('')}
  </svg>`
  const sheet=$('sheet')
  function show(button){
   const panel=button.dataset.panel
   for(const child of sheet.children)if(child.id)child.hidden=child.id!==panel
   $('sheetTitle').textContent=button.getAttribute('aria-label')||button.textContent
   if(panel==='prices' && key && !$('prices').querySelector('iframe')){
    const frame=document.createElement('iframe')
    frame.title='Fudi Simulator · Noviembre'
    frame.src='/simulador.html#'+key
    $('prices').replaceChildren(frame)
   }
   sheet.showModal()
   sheet.scrollTop=0
   if(panel==='compare')draw()
  }
  document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>show(b))
  $('closeSheet').onclick=()=>sheet.close()
  if(location.hash==='#race'){
   show(document.querySelector('[data-panel="compare"]'))
   $('race').scrollIntoView()
  }
  $('quantity').max=orders
  $('quantity').value=Math.round(orders/10)
  function calculate(){
   const [price,cost,n,old,next,units]=['extraPrice','extraCost','quantity','oldPrice','newPrice','pieces'].map(id=>$(id).valueAsNumber)
   $('extraCount').textContent=n
   $('extraResult').textContent=price>=0&&cost>=0?'Después del costo te quedan '+mx((price-cost)*n,2):'Revisa el precio y el costo.'
   $('priceResult').textContent=old>=1&&next>=1&&units>0&&Number.isInteger(units)?
    'Para vender los mismos '+mx(old*units,2)+' necesitas '+Math.ceil(Math.round(old*100)*units/Math.round(next*100))+' unidades.':'Revisa los precios y la cantidad.'
  }
  sheet.addEventListener('input',calculate)
  calculate()
  window.addEventListener('pagehide',()=>{sheet.close();$('prices').replaceChildren();key=''})
 }
 return {mount,login}
})()
