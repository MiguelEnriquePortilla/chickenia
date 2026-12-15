'use strict';
const forecastModels=[
 ['Promedio de 4 semanas','Para estimar un miércoles normal, por ejemplo, promedia los cuatro miércoles anteriores.','Promedio móvil'],
 ['Efecto del calendario','Estima cuánto cambia la venta en quincena, fin de mes o fechas especiales, tomando en cuenta el nivel reciente.','Regresión Ridge'],
 ['Un día típico','Busca el valor central de los últimos ocho días comparables. Una venta extraordinaria pesa menos.','Mediana de 8 semanas'],
 ['Tres referencias','Promedia las tres primeras estimaciones para equilibrar la venta reciente, el calendario y un día típico.','Mezcla fija'],
 ['Días parecidos','Busca días con ventas y fechas parecidas. Promedia lo que estiman muchos árboles de decisión.','Random Forest'],
 ['Patrones recientes','Cuando la venta cambia de ritmo, combina el calendario y las últimas semanas con árboles que corrigen los errores de los anteriores.','XGBoost'],
 ['Ritmo semanal','Parte del mismo día de la semana pasada y estima si los cambios recientes podrían continuar.','SARIMA'],
 ['Festivos y tendencia','Separa la tendencia del negocio, el ritmo semanal y el efecto de fechas como Navidad o el Día de las Madres.','Prophet'],
 ['Casos especiales','Busca grupos de días donde más se equivoca y afina la estimación para combinaciones concretas de calendario y venta reciente.','LightGBM'],
 ['Consenso','Combina los otros nueve. Da más peso a quienes se acercaron más en fechas recientes y días comparables.','Ensamble adaptativo']
];
function renderRace(race){
 if(!race)return
 const el=id=>document.getElementById(id)
 const cash=c=>(c/100).toLocaleString('es-MX',{style:'currency',currency:'MXN'})
 const date=d=>new Date(d+'T12:00Z').toLocaleDateString('es-MX',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})
 const rounds=[race.current,race.next,...race.closed].filter(Boolean)
 const names=ids=>ids.map(i=>forecastModels[i][0]).join(' y ')
 const last=race.closed[0]
 const best=Math.min(...race.scores.map(r=>r.wape))
 const leaders=race.scores.flatMap((r,i)=>r.wape===best?[i]:[])
 el('raceNote').textContent=last?
   date(last.target)+' · '+(last.winners.length>1?'Empate entre ':'Ganó ')+names(last.winners)+'. Diferencia de '+cash(Math.abs(last.predictions[last.winners[0]][1]-last.actual[1]))+'.':
   rounds.length?'Primer cierre pendiente. Ya guardamos los diez pronósticos para el '+date(rounds[0].target)+'.':'Esperando los pronósticos del próximo día.'
 el('leader').textContent=race.count?'Menor error acumulado en '+race.count+' cierres · '+names(leaders)+' ('+(100*best).toFixed(2)+'%).':'El ganador será quien se acerque más a la venta real, por arriba o por abajo.'
 const scenarios=[
   ['¿Cómo sería un día normal?',0],['¿Y si hubo una venta extraordinaria?',2],
   ['¿Qué cambia en quincena?',1],['¿Y si es festivo?',7],
   ['¿Se repetirá el ritmo de la semana pasada?',6],['¿Qué pasa si las ventas cambian de ritmo?',5],
   ['¿Qué pasó en días parecidos?',4],['¿Y si coinciden varios factores?',8],
   ['¿Cómo equilibro las referencias básicas?',3],['¿Qué opinan los nueve en conjunto?',9]
 ]
 const scenario=el('scenario')
 for(const [question,id] of scenarios)scenario.add(new Option(question,id))
 const picker=el('raceDay')
 rounds.forEach((r,i)=>picker.add(new Option(date(r.target)+(r.actual?' · cierre':' · pronóstico'),i)))
 picker.hidden=!rounds.length
 function render(){
   const r=rounds[Number(picker.value)]
   el('raceActual').textContent=r?.actual?'Venta real '+cash(r.actual[1]):'Venta prevista y tickets'
   const order=forecastModels.map((_,i)=>i)
   if(r?.actual)order.sort((i,j)=>Math.abs(r.predictions[i][1]-r.actual[1])-Math.abs(r.predictions[j][1]-r.actual[1]))
   el('scenarioHint').textContent=scenario.value===''?'':forecastModels[+scenario.value][0]+' · '+forecastModels[+scenario.value][1]
   el('raceList').replaceChildren()
   for(const i of order){
     const [name,why,method]=forecastModels[i],score=race.scores[i]
     const card=document.createElement('div')
     card.className='contender'
     if(scenario.value===String(i)){
       card.classList.add('suggested')
       el('scenarioHint').textContent=name+(r?' · '+cash(r.predictions[i][1]):'')+'. '+why
     }
     card.innerHTML='<div><b></b><small></small></div><div><strong></strong><small></small></div><p></p><small></small>'
     const [tech,detail,stats]=card.querySelectorAll('small')
     card.querySelector('b').textContent=name
     tech.textContent='FI-'+String(i+1).padStart(3,'0')+' · '+method+(i===5?' · Principal':'')
     card.querySelector('p').textContent=why
     if(r){
       const [n,c]=r.predictions[i]
       card.querySelector('strong').textContent=cash(c)
       detail.textContent=n+' tickets'+(r.actual?' · Diferencia '+cash(Math.abs(c-r.actual[1])):'')
       if(r.winners?.includes(i)){card.classList.add('winner');tech.textContent+=' · Más cercano'}
     }
     if(race.count)stats.textContent='En total · '+score.wins+' victorias · '+(score.wape*100).toFixed(2)+'% de error en ventas'
     el('raceList').append(card)
   }
 }
 scenario.onchange=render
 picker.onchange=render
 render()
 el('race').hidden=false
}