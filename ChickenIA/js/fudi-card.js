'use strict';
(()=>{
  const card=document.querySelector('#fudi-card');
  const line=card.querySelector('b'),note=card.querySelector('small');
  function clear(){line.hidden=true;line.replaceChildren();note.hidden=true;note.textContent='';}
  async function refresh(){
    clear();
    try{
      const response=await fetch('/api/inventory?action=intelligence',{cache:'no-store'});
      if(!response.ok)return;
      const {target,cents,tickets,model}=await response.json();
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
      if(today!==target||!Number.isFinite(cents)||!Number.isFinite(tickets))return;
      const amount=document.createElement('span'),count=document.createElement('span');
      amount.textContent='$'+Math.round(cents/100).toLocaleString('es-MX');
      count.textContent=tickets.toLocaleString('es-MX')+(tickets===1?' ticket':' tickets');
      note.textContent=model==='FI-001'?'Estimado de respaldo':'Pronóstico de hoy';
      line.replaceChildren(amount,count);
      note.hidden=false;line.hidden=false;
    }catch{clear();}
  }
  let last=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Mexico_City'});
  setInterval(()=>{
    const now=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Mexico_City'});
    if(!document.hidden && (now!==last || line.hidden)){last=now;refresh();}
  },60000);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('pagehide',clear);
  document.addEventListener('visibilitychange',()=>document.hidden?clear():refresh());
})();
