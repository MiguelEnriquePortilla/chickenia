/* Shared navigation: one set of destinations, grouped by task. */
(()=>{
  const definitions = [
    ['general','Vista general','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    ['rastro','Rastro','M4 5h16v15H4z M8 2v6 M16 2v6 M4 11h16'],
    ['sucursal_apertura','Apertura de Sucursal','M3 10l9-7 9 7 M5 9v12h14V9 M9 21v-8h6v8'],
    ['almacen','Almacén','M3 8l9-5 9 5v12H3z M8 20v-8h8v8'],
    ['cocina','Cocina','M4 10h16v9H4z M7 6V3 M12 6V3 M17 6V3 M2 10h20'],
    ['rosticero','Rosticero','M3 7h18v13H3z M7 12h10 M8 3v2 M16 3v2 M7 16h10'],
    ['freidoras','Freidoras','M5 10h14l-2 10H7z M19 10l2-5 M8 7V3 M12 7V3 M16 7V3'],
    ['ventas_barras','Ventas / Barras','M3 7h18l-2 5H5z M5 12v8h14v-8 M8 4h8'],
    ['caja','Caja','M3 8h18v12H3z M7 8V3h10v5 M7 12h4 M7 16h4 M15 12h2 M15 16h2'],
    ['trastes','Lavado de trastes','M3 12h18l-3 8H6z M8 12V6a4 4 0 018 0 M16 6v3'],
    ['ayudante_general','Ayudante General','M6 5h12v16H6z M9 3h6v4H9z M9 12l2 2 4-4'],
    ['supervision','Supervisión','M6 5h12v16H6z M9 3h6v4H9z M9 12l2 2 4-4'],
  ];

  document.addEventListener('click',e=>{
    const link=e.target.closest('a[href]');if(!link)return;
    const url=new URL(link.href,location.origin);
    if(url.origin===location.origin&&['/','/index.html'].includes(url.pathname))try{sessionStorage.setItem('chickenia_internal_home',String(Date.now()));}catch{}
  });
  const params=new URLSearchParams(location.search);
  let selected=params.get('area')||'general', callback, mounted=false;
  if(!definitions.some(a=>a[0]===selected))selected='general';
  const evaluationAreas=definitions.filter(([code])=>!['general','sucursal_apertura','almacen'].includes(code)).map(([code,name,path])=>[code,code==='rastro'?'Rastro y Apertura de Sucursal':code==='ventas_barras'?'Barras / Ventas':name,path]);
  const isEvaluation=location.pathname==='/evaluacion-equipo.html';
  const groups=[['Operación',['home','opening','sales']],['Inventario',['stock','proteins','counts','receipts','catalog','history']],['Abastecimiento',['supply','weeklyPurchases','requestForm','incoming']],['Producción',['production','kitchenPlanning','kitchenProduction']]];
  const names={home:'Control del día',opening:'Apertura',sales:'Ventas del día',stock:'Existencias',proteins:'Existencias de pollo',counts:'Conteos',receipts:'Entradas e insumos',catalog:'Catálogo',history:'Historial',supply:'Abastecimiento',weeklyPurchases:'Compras semanales',requestForm:'Solicitudes',incoming:'Recepción',production:'Producción',kitchenPlanning:'Órdenes de producción',kitchenProduction:'Preparaciones en kg'};
  const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const folder=icon('M3 7V5h6l2 2h10v13H3z');
  function inventoryMenu(entries,active,links=false){
    const available=new Map(entries);
    return groups.map(([name,keys])=>{
      const list=keys.filter(k=>available.has(k)); if(!list.length)return '';
      return `<details class="nav-group" ${list.includes(active)?'open':''}><summary>${folder}<span>${name}</span></summary><div>${list.map(k=>links?`<a data-module-path="/inventario.html?tab=${k}" href="/inventario.html?tab=${k}&area=${selected}">${available.get(k)}</a>`:`<button type="button" data-tab="${k}" ${k===active?'aria-current="page"':''}>${available.get(k)}</button>`).join('')}</div></details>`;
    }).join('');
  }
  function select(code,notify=true){
    if(notify&&isEvaluation&&window.ChickenEquipoCanShare&&!window.ChickenEquipoCanShare())return;
    if(!definitions.some(a=>a[0]===code))return;
    selected=code;
    const url=new URL(location.href);url.searchParams.set('area',code);history.replaceState(null,'',url);
    document.querySelectorAll('[data-nav-area]').forEach(b=>{if(b.dataset.navArea===code)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    document.querySelectorAll('[data-module-path]').forEach(a=>{const target=new URL(a.dataset.modulePath,location.origin);target.searchParams.set('area',code);if(target.pathname==='/dashboard.html'&&location.pathname==='/dashboard.html'){const day=document.getElementById('date-input')?.value||new URLSearchParams(location.search).get('date');if(day)target.searchParams.set('date',day);}a.href=target.pathname+target.search+target.hash;});
    const title=document.getElementById('selected-area-title');if(title)title.textContent=definitions.find(a=>a[0]===code)[1];
    if(notify&&callback)callback(code);
  }
  function mount(container,onSelect){
    callback=onSelect;if(mounted){select(selected);return;}mounted=true;
    container.classList.add('area-shell');
    const aside=document.createElement('aside');aside.className='area-sidebar';aside.setAttribute('aria-label','Navegación principal');
    const inventoryLinks=[
      ['/abastecimiento.html','Pedidos e inventario'],
      ['/rastro.html?view=rastro','Pedido de prote\u00ednas'],
      ['/rastro.html?view=capture','Registrar llegada a Sucursal'],
      ['/proteinas.html','Ver existencias'],
      ['/cedis.html','Contar mercancía en CEDIS'],
      ['/proteinas.html?view=adjustments','Historial y correcciones']
    ];
    const supplyLinks=[['/rastro.html','Pedido a CEDIS'],['/rastro.html?view=rastro','Pedido a Rastro'],['/rastro.html?view=history','Historial de pedidos'],['/chat-rastro.html?apartado=rastro','Consultar pedidos en el chat'],['/pedidos.html','Lista de Pedidos']];
    const current=href=>{
      const destination=new URL(href,location.origin);
      return destination.pathname===location.pathname &&
        ['view','apartado'].every(key=>destination.searchParams.get(key)===params.get(key));
    };
    const group=(label,path,links,open=false)=>`<details class="nav-group" ${open||links.some(([href])=>current(href))?'open':''}><summary>${icon(path)}<span>${label}</span></summary><div>${links.map(([href,name])=>`<a data-module-path="${href}">${name}</a>`).join('')}</div></details>`;
    const destinations=[['/','Inicio','M3 10l9-7 9 7 M5 9v12h14V9'],['/chat-rastro.html','Chat ChickenIA','M3 4h18v13H9l-5 4v-4H3z'],['inventory','Inventario','M3 8l9-5 9 5v12H3z'],['/chat-rastro.html?apartado=ayuda','Preguntas frecuentes','M3 4h18v13H9l-5 4v-4H3z'],['/evaluacion-equipo.html','Chicanito en Acción','M6 5h12v16H6z M9 3h6v4H9z M9 12l2 2 4-4'],['/chat-rastro.html?apartado=operacion','Operación','M4 20V10 M12 20V4 M20 20v-7'],['/asistencias.html','Asistencias','M6 5h12v16H6z M9 3h6v4H9z M9 12l2 2 4-4'],['/produccion-diaria.html','Producción Diaria','M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h8'],['supply','Abastecimiento','M4 5h16v15H4z M8 2v6 M16 2v6'],['/dashboard.html','Resumen del día','M4 20V10 M12 20V4 M20 20v-7']];
    aside.innerHTML=`<div class="sidebar-top"><a href="/" class="sidebar-brand">Chicken <span>ChicanIA</span></a><button type="button" class="sidebar-toggle" aria-label="Contraer menú" aria-expanded="true">${icon('M3 4h18v16H3z M9 4v16')}</button></div><nav class="primary-navigation" aria-label="Apartados">${destinations.map(([href,label,path])=>href==='inventory'?group(label,path,inventoryLinks):href==='supply'?group(label,path,supplyLinks):href==='/asistencias.html'?group(label,path,[[href,'Ver asistencias'],['/chat-rastro.html?apartado=asistencias','Consultar en el chat']]):href==='/evaluacion-equipo.html'?`<details class="nav-group evaluation-tree" ${isEvaluation?'open':''}><summary>${icon(path)}<span>${label}</span></summary><div>${evaluationAreas.map(([code,name])=>isEvaluation?`<button type="button" data-nav-area="${code}">${name}</button>`:`<a href="/evaluacion-equipo.html?area=${code}">${name}</a>`).join('')}</div></details>`:href==='/dashboard.html'?`<details class="nav-group summary-tree" ${location.pathname==='/dashboard.html'?'open':''}><summary>${icon(path)}<span>${label}</span></summary><div>${[['evaluation','Evaluaciones'],['proteins','Proteínas'],['production','Producción'],['cedis','Pedido a Rastro']].map(([key,name])=>`<a data-module-path="/dashboard.html#resumen-${key}" href="/dashboard.html#resumen-${key}">${name}</a>`).join('')}</div></details>`:`<a data-module-path="${href}">${icon(path)}<span>${label}</span></a>`).join('')}${location.pathname==='/chat-rastro.html'?'<details class="nav-group" id="chat-shortcut-group" hidden><summary>'+icon('M4 20V10 M12 20V4 M20 20v-7')+'<span>Opciones del apartado</span></summary><div id="chat-shortcuts"></div></details>':''}</nav><div id="sidebar-inventory"></div>${location.pathname==='/inventario.html'?`<details class="sidebar-areas"><summary>Áreas de inventario</summary><nav aria-label="Áreas">${definitions.filter(([code])=>code!=='ayudante_general').map(([code,name,path])=>`<button type="button" data-nav-area="${code}" title="${name}">${icon(path)}<span>${name}</span></button>`).join('')}</nav></details>`:''}<div class="sidebar-footer"><img src="/icons/welcome-mascot.webp" width="48" height="72" alt="" loading="lazy"><span>Chicken Chicanito</span></div>`;
    container.prepend(aside);

    aside.querySelectorAll('a[data-module-path]').forEach(a=>{
      const destination=new URL(a.dataset.modulePath,location.origin);
      const active=current(a.dataset.modulePath)&&(!destination.hash||destination.hash===(location.hash||'#resumen-evaluation'));
      if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    });
    const attendanceGroup=aside.querySelector('[data-module-path="/asistencias.html"]').closest('details');
    async function updatePayrollLink(){
      let canOpen=false;
      try{
        const response=await fetch('/api/inventory?action=session',{cache:'no-store'});
        canOpen=response.ok&&(await response.json()).user?.name==='LILIAN';
      }catch{}
      const existing=aside.querySelector('[data-module-path="/nomina.html"]');
      if(!canOpen){existing?.remove();return;}
      if(existing)return;
      const payrollLink=document.createElement('a');
      payrollLink.dataset.modulePath='/nomina.html';
      payrollLink.href='/nomina.html?area='+encodeURIComponent(selected);
      payrollLink.innerHTML=icon('M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h8')+'<span>Nómina</span>';
      if(current('/nomina.html'))payrollLink.setAttribute('aria-current','page');
      attendanceGroup.after(payrollLink);
    }
    window.addEventListener('chickenia:session',updatePayrollLink);
    updatePayrollLink();
    const holder=aside.querySelector('#sidebar-inventory'),nav=document.getElementById('nav');
    if(nav)holder.append(nav);else holder.remove();
    const header=container.querySelector('.app-header,.inv-header');
    if(header){const context=document.createElement('div');context.className='area-context';context.innerHTML='<span class="context-eyebrow">Área</span><span id="selected-area-title"></span>';header.after(context);}
    let compact=matchMedia('(max-width:760px)').matches;
    try{const saved=localStorage.getItem('chickenia_sidebar_v2');if(saved!==null)compact=saved==='compact';}catch{}
    if(matchMedia('(max-width:760px)').matches)compact=true;
    const toggle=aside.querySelector('.sidebar-toggle');toggle.innerHTML=icon('M4 6h16 M4 12h16 M4 18h16');
    const backdrop=document.createElement('button');backdrop.type='button';backdrop.className='sidebar-backdrop';backdrop.setAttribute('aria-label','Cerrar menú');backdrop.hidden=true;backdrop.tabIndex=-1;container.append(backdrop);
    const apply=()=>{const overlay=!compact&&matchMedia('(max-width:760px)').matches;container.classList.toggle('sidebar-compact',compact);toggle.setAttribute('aria-expanded',String(!compact));toggle.setAttribute('aria-label',compact?'Expandir menú':'Contraer menú');toggle.innerHTML=icon(compact?'M4 6h16 M4 12h16 M4 18h16':'M6 6l12 12 M18 6L6 18');backdrop.hidden=!overlay;aside.querySelectorAll('nav,.sidebar-areas,.sidebar-footer').forEach(el=>el.inert=compact);[...container.children].filter(el=>el!==aside&&el!==backdrop&&!['SCRIPT','LINK','STYLE'].includes(el.tagName)).forEach(el=>el.inert=overlay);};
    backdrop.addEventListener('click',()=>{compact=true;apply();toggle.focus();});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!compact){compact=true;apply();toggle.focus();}});
    aside.addEventListener('keydown',e=>{if(e.key!=='Tab'||compact||!matchMedia('(max-width:760px)').matches)return;const items=[...aside.querySelectorAll('a[href],button:not([disabled]),summary')].filter(el=>el.checkVisibility()&&!el.closest('[inert]')&&![...aside.querySelectorAll('details:not([open])')].some(d=>d.contains(el)&&el!==d.querySelector(':scope>summary')));const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
    toggle.addEventListener('click',()=>{compact=!compact;apply();try{localStorage.setItem('chickenia_sidebar_v2',compact?'compact':'expanded');}catch{}});
    matchMedia('(max-width:760px)').addEventListener('change',e=>{compact=e.matches;apply();});apply();
    aside.addEventListener('click',e=>{const button=e.target.closest('[data-nav-area]');if(button)select(button.dataset.navArea);if(e.target.closest('[data-tab],[data-nav-area],[data-chat-shortcut],a')&&matchMedia('(max-width:760px)').matches){compact=true;apply();}});
    if(isEvaluation){aside.querySelector('.evaluation-tree > summary').setAttribute('aria-current','true');}
    if(location.pathname==='/dashboard.html')aside.querySelector('.summary-tree > summary').setAttribute('aria-current','true');
    select(selected);window.dispatchEvent(new Event('chickenia:shell'));
  }
  function guardChanges({hasChanges,isSaving,discard}){
    document.addEventListener('click',event=>{
      const link=event.target.closest('.area-sidebar a[href]');
      if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const destination=new URL(link.href);
      if(destination.origin!==location.origin||destination.href===location.href)return;
      if(isSaving()){
        event.preventDefault();
        alert('Espera a que termine el guardado antes de cambiar de apartado.');
      }else if(hasChanges()){
        if(confirm('Hay una captura sin guardar. ?Quieres descartarla y cambiar de apartado?')){
          discard();
        }else{
          event.preventDefault();
        }
      }
    },true);
  }
  window.AreaNavigation={mount,select,inventoryMenu,guardChanges,get selected(){return selected;}};
})();
