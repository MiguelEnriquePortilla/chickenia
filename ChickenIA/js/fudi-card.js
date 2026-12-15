'use strict';
(()=>{
  const card=document.querySelector('#fudi-card');
  const line=card.querySelector('b'),note=card.querySelector('small');
  function clear(){line.textContent='Pronósticos y escenarios';note.textContent='Explorar inteligencia →';}
  async function refresh(){
    clear();
    try{
      const response=await fetch('/api/inventory?action=intelligence',{cache:'no-store'});
      if(!response.ok)return;
      const {target,cents,tickets,model}=await response.json();
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
      const date=new Date(target+'T12:00:00Z').toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
      if(today!==target)return;
      line.textContent='$'+Math.round(cents/100).toLocaleString('es-MX')+' · '+tickets+' tickets';
      note.textContent=(model==='FI-001'?'Estimado de respaldo':today>target?'Pronóstico histórico':'Pronóstico')+' · '+date+' →';
    }catch{clear();}
  }
  let last=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Mexico_City'});
  setInterval(()=>{
    const now=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Mexico_City'});
    if(!document.hidden && (now!==last || !line.textContent.startsWith('$'))){last=now;refresh();}
  },60000);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('pagehide',clear);
  document.addEventListener('visibilitychange',()=>document.hidden?clear():refresh());
})();
