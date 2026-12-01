
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const date = byId('weekly-date'), area = byId('weekly-area'), person = byId('weekly-person');
  const status = byId('weekly-status'), report = byId('weekly-report'), print = byId('weekly-print');
  const test = new URLSearchParams(location.search).get('test') === '1';
  if (test) byId('weekly-back').href += '?test=1';
  let state, sequence = 0;
  const dayFormat = new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',dateStyle:'long'});
  const format = day => dayFormat.format(new Date(day+'T00:00:00Z'));
  function node(tag,text,attributes={}) {
    const element = document.createElement(tag);
    if (text) element.textContent=text;
    for (const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
    return element;
  }
  function options(select,entries,placeholder) {
    const old=select.value;
    select.replaceChildren(node('option',placeholder,{value:''}),...entries.map(([id,label])=>node('option',label,{value:id})));
    if (entries.some(([id])=>id===old)) select.value=old;
  }
  function dayDetails(day,spec) {
    const section=node('section',null,{class:'weekly-day'});
    section.append(node('h3',format(day.date)));
    if (day.review) section.append(node('p',(day.review.data.status==='verified'?'Verificado':'Por corregir')+' · '+day.review.actor
      +(day.review.data.note?' · '+day.review.data.note:'')));
    else section.append(node('p','Pendiente de verificación.'));
    const tasks=spec.groups.flatMap(group=>group.tasks).filter(task=>day.checked.includes(task.id));
    if (tasks.length) {
      const list=node('ul');
      for (const task of tasks) list.append(node('li',task.label));
      section.append(list);
    }
    for (const goal of day.goals) {
      section.append(node('p',(goal.support?goal.support+' · ':'')+goal.title+' · Meta: '
        +(goal.quantity===undefined?'':goal.quantity+' '+goal.unit+' ')+'para las '+goal.due
        +' · '+cuadernosResultText(spec,goal,day.results[goal.id])));
    }
    for (const [key,label] of spec.fields) if (day.fields[key]) section.append(node('p',label+': '+day.fields[key]));
    return section;
  }
  function render() {
    report.replaceChildren();
    print.disabled=true;
    if (!state) return;
    const selected=state.areas.filter(item=>!area.value||area.value===item.code);
    for (const item of selected) {
      const spec=cuadernosCatalog.find(value=>value.code===item.code);
      for (const collaborator of item.people.filter(value=>!person.value||value.name===person.value)) {
        const page=node('article',null,{class:'weekly-person'});
        page.append(node('p',test?'Chicken ChicanIA · MODO DE PRUEBA':'Chicken ChicanIA'),
          node('h2',collaborator.name),node('p',spec.name),
          node('p','Periodo: '+format(state.from)+' – '+format(state.to)),
          node('p','Entrega: '+format(state.delivery)),
          node('p','Capturas registradas: '+collaborator.days.length+' · Verificadas: '
            +collaborator.days.filter(day=>day.review?.data.status==='verified').length+' · Por corregir: '
            +collaborator.days.filter(day=>day.review?.data.status==='correction').length));
        const sales = state.salesWeek;
        if (spec.kind === 'supervision' && sales && (sales.target !== null || sales.days.length)) {
          const money = value => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value);
          page.append(node('h3','Ventas de la semana'),
            node('p',sales.target === null ? 'Meta semanal sin confirmar.' : 'Meta semanal: '+money(sales.target)+' MXN.'),
            node('p',sales.days.length ? 'Venta registrada: '+money(sales.total)+' MXN · '+sales.days.length+' día(s) capturado(s).' : 'Sin ventas diarias registradas.'));
        }
        for (const day of collaborator.days) page.append(dayDetails(day,spec));
        if (item.agreement?.data.agreement) page.append(node('h3','Acuerdo de mejora del área'),node('p',item.agreement.data.agreement));
        report.append(page);
      }
    }
    print.disabled=!report.children.length;
    status.textContent=report.children.length
      ? report.children.length+' reporte(s) del '+format(state.from)+' al '+format(state.to)+'.'
      : 'No hay capturas para emitir un reporte con esta selección.';
  }
  function selectPeople() {
    const names=[...new Set(state.areas.filter(item=>!area.value||area.value===item.code)
      .flatMap(item=>item.people.map(value=>value.name)))].sort((a,b)=>a.localeCompare(b,'es'));
    options(person,names.map(name=>[name,name]),'Todos los colaboradores');
    render();
  }
  async function load() {
    if (!date.value) return;
    const id=++sequence;
    state=undefined;
    render();
    status.textContent='Consultando el cierre semanal…';
    const params=new URLSearchParams({cuadernos:'1',report:date.value});
    if (test) params.set('test','1');
    try {
      const response=await fetch('/api/summary?'+params,{cache:'no-store'});
      if (response.status===401) {
        location.replace('/inventario.html?next='+encodeURIComponent(location.pathname+location.search));
        return;
      }
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'No se pudo consultar el reporte.');
      if (id!==sequence) return;
      state=result;
      options(area,cuadernosCatalog.map(spec=>[spec.code,spec.name]),'Todas las áreas');
      selectPeople();
    } catch (error) {if (id===sequence)status.textContent=error.message;}
  }
  area.onchange=()=>{if(state)selectPeople();};
  person.onchange=render;
  date.onchange=load;
  print.onclick=()=>window.print();
  const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',dateStyle:'short'}).format(new Date());
  const last=new Date(now+'T00:00:00Z');
  last.setUTCDate(last.getUTCDate()-(last.getUTCDay()||7));
  date.value=last.toISOString().slice(0,10)>'2026-12-06'?last.toISOString().slice(0,10):'2026-12-06';
  load();
})();
