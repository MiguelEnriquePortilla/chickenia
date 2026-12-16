'use strict'
function costReport(c){
 function compare(x){
  const before=x.old/x.prior,after=x.paid/x.qty
  return {...x,before,after,rate:after/before-1,impact:x.paid-before*x.qty}
 }
 const sum={name:'Pollo · todas las presentaciones',unit:'p',id:'all'}
 for(const field of ['old','prior','paid','qty'])sum[field]=c.poultry.reduce((s,x)=>s+x[field],0)
 const chicken=Math.min(sum.old,sum.prior,sum.paid,sum.qty)>0?compare(sum):null
 const rows=c.rows.map(compare).sort((a,b)=>b.impact-a.impact)
 const choices=[...(chicken?[chicken]:[]),...rows]
 return {rows,chicken,choices,lead:choices.filter(x=>x.id==='all'||!chicken||!c.poultry.some(p=>p.id===x.id)).sort((a,b)=>b.impact-a.impact)[0]||rows[0]}
}
function costTrial(x,mode,n,d,loss=0){
 if(mode===0)return x.paid*n/100
 if(mode===1)return x.after*n
 const retained=d.units-Math.round(d.units*loss/100)
 return (d.cents/100/d.units+n)*retained-d.cents/100
}
if(typeof module!=='undefined')module.exports={costReport,costTrial}

function renderFudiCosts(c,{card,add,mx,fmt,date,day,yesterday,name}){
 const q='¿Qué se está comiendo mi ganancia?'
 if(!c?.rows||c.end!==yesterday)return card(q,'Corte pendiente',c?'Último corte · '+date(c.end):'Esperando compras','Hace falta actualizar las dos semanas de compras.')
 const {rows,chicken,choices,lead}=costReport(c)
 if(!lead)return card(q,'Sin comparación','Hasta '+date(c.end),'No hay compras comparables en ambas semanas.')
 const money=v=>(v<-.005?'−':'')+mx(Math.abs(v),2)
 const change=v=>money(Math.abs(v))+(v<-.005?' menos':v>=.005?' más':' sin cambio')
 const unit=x=>x.unit==='p'?'pieza':x.unit
 const week=date(day(c.end,-6))+' al '+date(c.end)
 const box=card(q,lead.impact>=.005?change(lead.impact):'Sin aumentos',lead.impact>=.005?(lead===chicken?'Pollo · mezcla de compras':name(lead.name))+'\n'+week:week,
  'Poster · '+date(c.start)+' al '+date(day(c.start,6))+' frente al '+week)
 box.classList.add('fb','fo','fc')
 const nav=add(box,'div','fm-nav')
 const body=add(box,'div','fo-body')
 let tab=0,mode=0,item=lead,dish=c.dishes[0]
 const note=t=>add(body,'p','fo-note',t)
 function line(root,label,value){
  const row=add(root,'div','fb-row')
  add(row,'span','',label)
  add(row,'b','',value)
 }
 function hero(root,label,value,detail){
  const h=add(root,'div','fb-sum')
  add(h,'span','',label)
  add(h,'strong','',value)
  add(h,'span','',detail)
 }
 function btn(root,label,click,cls=''){
  const b=add(root,'button',cls,label)
  b.type='button';b.onclick=click
  return b
 }
 function select(label,options,current,onChange){
  const el=add(body,'select','')
  el.setAttribute('aria-label',label)
  options.forEach((x,i)=>{const o=add(el,'option','',name(x.name));o.value=i;o.selected=x===current})
  el.onchange=()=>{onChange(options[+el.value]);draw();body.querySelector('select').focus({preventScroll:true})}
 }
 const tabs=['¿Qué subió?','¿Cuánto me cuesta?','¿Qué platillos afecta?','¿Qué hago?'].map((t,i)=>btn(nav,t,()=>{tab=i;draw()}))
 function draw(){
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)))
  body.replaceChildren()
  if(tab===0){
   add(body,'h3','','El cambio en tus compras')
   note('Comparamos el precio promedio por unidad al volumen de esta semana.')
   for(const x of [...(chicken?[chicken]:[]),...rows]){
    const button=btn(body,'',()=>{item=x;tab=1;draw()},'fb-choice')
    button.setAttribute('aria-pressed',String(x===lead))
    line(button,name(x.name),change(x.impact))
    add(button,'small','',money(x.before)+' antes · '+money(x.after)+' por '+unit(x)+' ahora')
    const scale=Math.max(x.before,x.after)
    for(const n of [x.before,x.after]){
     const bar=add(button,'div','fo-track')
     add(bar,'i','').style.width=100*n/scale+'%'
    }
    add(button,'small','',(x.rate>0?'+':'')+(x.rate*100).toFixed(2)+'% por '+unit(x))
   }
   if(chicken)note('El total del pollo incluye las claves de crudo, rostizado y crujiente. No sumes esos renglones. Puede cambiar por la mezcla que compraste.')
   note(fmt(rows.length)+' insumos con la misma clave y unidad en ambas semanas · '+fmt(c.skipped)+' ajustes excluidos.')
  }else if(tab===1){
   select('Insumo a comparar',choices,item,x=>item=x)
   hero(body,'Por la misma cantidad comprada',change(item.impact),'En siete días · '+week)
   line(body,'Cantidad actual',fmt(item.qty)+' '+(item.unit==='p'?'pzas':item.unit))
   line(body,'Al precio anterior',money(item.before*item.qty))
   line(body,'Compra registrada',money(item.paid))
   line(body,'En 30 días al mismo ritmo',change(item.impact*30/7))
   if(item===chicken){
    add(body,'h3','','El pollo por presentación')
    for(const x of c.poultry.filter(x=>x.qty>0)){
     line(body,name(x.name),money(x.paid/x.qty)+'/pza')
     note(fmt(x.qty)+' piezas · '+money(8*x.paid/x.qty)+' por 8 piezas')
    }
    note('El promedio combina presentaciones. Revisa cuánto compraste de cada una antes de negociar.')
   }
   note('Esto afecta tus compras. Para saber cuánto bajó la ganancia hay que comprobar cuánto usaste y cuánto sigue en inventario.')
   btn(body,'Simular un ahorro',()=>{tab=3;mode=0;draw()},'fb-action')
  }else if(tab===2){
   add(body,'h3','','¿Qué platillos afecta el pollo?')
   if(!chicken||!c.dishes.length){note('Faltan precios comparables o ventas de paquetes.');return}
   note('Si cada pieza costara el promedio de la mezcla, te quedaría esto por paquete al mismo precio de venta.')
   for(const d of c.dishes){
    const b=btn(body,'',()=>{tab=3;mode=2;dish=d;draw()},'fb-choice')
    const delta=(chicken.after-chicken.before)*d.pieces
    line(b,name(d.name),change(-delta))
    add(b,'small','',fmt(d.pieces)+' piezas · '+fmt(d.units)+' vendidos · '+change(-delta*d.units)+' en la semana')
   }
   note('Estimación por tamaño de paquete, con 8 piezas por pollo. No incluye mermas ni otros ingredientes. Solo cubre paquetes identificados. Toca uno para probar precios.')
  }else{
   const menu=add(body,'div','fo-options')
   ;['Negociar','Desperdicio','Precios'].forEach((label,i)=>{
    btn(menu,label,()=>{mode=i;draw()}).setAttribute('aria-pressed',String(i===mode))
   })
   if(mode===2){
    if(!dish){note('Faltan ventas verificadas de paquetes.');return}
    select('Platillo',c.dishes,dish,d=>dish=d)
    line(body,'Cobro promedio',money(dish.cents/100/dish.units))
    line(body,'Vendidos en la semana',fmt(dish.units))
   }else{
    select('Insumo para simular',choices,item,x=>item=x)
    line(body,'Comprado en siete días',money(item.paid))
   }
   function slider(text,max,value,step=1){
    const label=add(body,'label','fb-field')
    const caption=add(label,'span','',text(value))
    const input=add(label,'input','')
    Object.assign(input,{type:'range',min:0,max,step,value})
    input.oninput=()=>{caption.textContent=text(+input.value);update()}
    return input
   }
   const max=item.unit==='p'?Math.min(Math.floor(item.qty),Math.ceil(item.qty/10)):Math.floor(item.qty*10)/100
   const control=mode===0?slider(n=>'Descuento del proveedor · '+n+'%',20,3,0.01):
    mode===1?slider(n=>'Evitar desperdiciar '+fmt(n)+' '+(item.unit==='p'?'pzas':item.unit)+' por semana',max,Math.floor(max*.1),item.unit==='p'?1:0.01):
    slider(n=>'Subir '+money(n)+' por paquete',30,5,0.5)
   const loss=mode===2?slider(n=>'Si vendo '+n+'% menos paquetes',100,0):null
   const output=add(body,'div','')
   output.setAttribute('aria-live','polite')
   function update(){
    const result=costTrial(item,mode,+control.value,dish,loss?+loss.value:0)
    output.replaceChildren()
    hero(output,mode===2?'Cambio en ventas semanales':'Gasto semanal estimado frente al actual',change(mode===2?result:-result),
     change((mode===2?result:-result)*30/7)+' en 30 días al mismo ritmo')
    if(mode===2){
     if(chicken){
      const impact=(chicken.after-chicken.before)*dish.pieces*dish.units
      if(impact>0)line(output,'Mayor costo estimado del pollo',money(impact))
     }
     line(output,'Nuevo cobro promedio',money(dish.cents/100/dish.units+Number(control.value)))
     line(output,'Paquetes estimados',fmt(dish.units-Math.round(dish.units*loss.value/100)))
    }else if(item.impact>0){
     line(output,'Por recuperar esta semana',money(Math.max(0,item.impact-result)))
     line(output,mode===0?'Descuento para cubrirlo':'Cantidad para cubrirlo',mode===0?(Math.ceil(item.impact*10000/item.paid)/100)+'%':fmt(Math.ceil(item.impact/item.after*(item.unit==='p'?1:100))/(item.unit==='p'?1:100))+' '+(item.unit==='p'?'pzas':item.unit))
    }
   }
   update()
   note(['Pide una cotización con el mismo volumen, calidad y entrega. El descuento se aplica al importe de compra seleccionado.',
    'Es una meta, no una merma registrada. Mide lo que se tira y confirma si puedes comprar menos sin perder ventas.',
    'Es un escenario de ventas, antes de costos. Tú eliges la caída de pedidos. No modifica Poster.'][mode])
   if(mode===2)btn(body,'Abrir simulador de precios completo',()=>document.querySelector('[data-panel="prices"]').click(),'fb-action')
  }
 }
 draw()
}
