
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root = $('cuadernos-app');
  if (!root) return;
  const test = new URLSearchParams(location.search).get('test') === '1';
  const content = $('cuaderno-content'), date = $('cuaderno-date'), status = $('cuaderno-status');
  const retry = $('cuaderno-retry');
  let state, view = 'plan', selected = 'rosticero', busy = false, dirty = false;
  let attempt, feedback;
  const agreementWeeks = new Map();
  const salesId = 'ventas-supervision';
  if (test) {
    $('cuaderno-back').href += '?test=1';
    $('cuaderno-weekly').href += '?test=1';
  }

  function node(tag, value = '', attributes = {}) {
    const result = document.createElement(tag);
    result.textContent = value;
    for (const [name,value] of Object.entries(attributes)) result.setAttribute(name,value);
    return result;
  }
  function field(label, value, {type = 'text', max, required = false, min, step} = {}) {
    const wrapper = node('label',label);
    const input = node(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') input.type = type;
    input.value = value ?? '';
    input.required = required;
    if (max) input.maxLength = max;
    if (min !== undefined) input.min = min;
    if (step !== undefined) input.step = step;
    wrapper.append(input);
    return {wrapper,input};
  }
  function button(label, handler) {
    const result = node('button',label,{type:handler?'button':'submit'});
    if (handler) result.onclick = handler;
    return result;
  }
  function group(title, tone, open = false) {
    const details = node('details','',{class:'cuaderno-group','data-area-tone':tone});
    details.open = open;
    const body = node('div','',{class:'cuaderno-group-body'});
    details.append(node('summary',title),body);
    return {details,body};
  }
  const taskKind = spec => ['cleaning','support'].includes(spec.kind);
  const titleFor = spec => ({cleaning:'Qué se pidió limpiar',support:'Qué apoyo se pidió',sales:'Producto o promoción',order:'Producto pedido'}[spec.kind] || 'Producto');
  const areaGoals = spec => state.goals.filter(goal => goal.area === spec.code);
  const goalName = goal => (goal.support ? goal.support+' · ' : '')+goal.title;
  const assignment = goal => goal.quantity === undefined ? 'Solicitado para las '+goal.due : goal.quantity+' '+goal.unit+' para las '+goal.due;
  const viewButtons = [...root.querySelectorAll('[data-view]')];

  async function request(body) {
    const params = new URLSearchParams({cuadernos:'1'});
    if (test) params.set('test','1');
    if (date.value) params.set('date',date.value);
    const response = await fetch('/api/summary?'+params,{
      cache:'no-store',
      ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
    });
    const result = await response.json();
    if (response.status === 401) location.replace('/inventario.html?next='+encodeURIComponent(location.pathname+location.search));
    if (!response.ok) throw Object.assign(new Error(result.error || 'No se pudo guardar o consultar.'),{status:response.status});
    return result;
  }
  function disable(value) {
    busy = value;
    date.disabled = value;
    for (const control of root.querySelectorAll('button')) control.disabled = value;
  }
  function discard() {
    return !dirty || window.confirm('Hay cambios sin guardar. ¿Quieres salir de esta captura?');
  }
  async function load() {
    if (busy) return;
    disable(true);
    status.textContent = 'Cargando cuadernos…';
    retry.hidden = true;
    try {
      state = await request();
      date.value = state.date;
      date.max = state.today;
      dirty = false;
      attempt = undefined;
      feedback = undefined;
      render();
      status.textContent = test ? 'Modo de prueba.' : state.canWrite ? '' : 'Historial de solo lectura.';
    } catch (error) {
      if (state) date.value = state.date;
      status.textContent = error.message;
      retry.hidden = false;
    } finally { disable(false); }
  }
  async function save(action, area, data, password, inline, week) {
    if (busy || !state.canWrite) return;
    const fingerprint = JSON.stringify({action,area,data,week,revision:state.revision,date:state.date});
    if (attempt?.fingerprint !== fingerprint) attempt = {fingerprint,id:crypto.randomUUID()};
    disable(true);
    (inline || status).textContent = 'Guardando en ChicanIA…';
    retry.hidden = true;
    try {
      const pending = {action,area,data,password,week,operation:attempt.id,date:state.date,revision:state.revision,...(test?{test:'1'}:{})};
      const stored = await request(pending);
      const receipt = stored.receipt;
      if (receipt?.operation !== pending.operation || receipt.action !== action || receipt.date !== pending.date
          || receipt.area !== (area || '') || receipt.mode !== (test ? 'test' : 'live')
          || (week && receipt.week !== week)) {
        throw new Error('Falta el comprobante de Google Sheets. Vuelve a intentar el mismo guardado.');
      }
      state = stored;
      attempt = undefined;
      dirty = false;
      const message = {plan:'Metas confirmadas.', 'sales-week':'Meta semanal de ventas guardada.',capture:'Captura guardada.',verify:'Verificación guardada.',agreement:'Mejora semanal guardada.'}[action];
      const confirmation = message+' Sheets: '+receipt.sheet+' · revisión '+receipt.revision+'.';
      feedback = inline ? {action,area,message:confirmation} : undefined;
      render();
      if (!inline) status.textContent = confirmation;
    } catch (error) {
      (inline || status).textContent = error.message;
      if (inline && error.status === 409) {
        inline.append(' ',button('Volver a cargar',retry.onclick));
      }
      retry.hidden = error.status !== 409;
    } finally { disable(false); }
  }
  function editable(form, handler) {
    const fields = node('fieldset');
    fields.disabled = !state.canWrite;
    form.append(fields);
    form.onsubmit = event => {event.preventDefault();handler();};
    return fields;
  }
  root.addEventListener('input',event => {
    if (event.target.closest('form') && event.target.type !== 'password') dirty = true;
  });
  root.addEventListener('invalid',event => {
    let parent = event.target.parentElement;
    while (parent && parent !== root) {
      if (parent.tagName === 'DETAILS') parent.open = true;
      parent = parent.parentElement;
    }
  },true);
  date.onchange = () => {
    if (!date.value || !discard()) { if (state) date.value = state.date;return; }
    load();
  };
  retry.onclick = () => {if (discard()) load();};
  for (const control of viewButtons) control.onclick = () => {
    if (!state || control.dataset.view === view || !discard()) return;
    view = control.dataset.view;
    dirty = false;
    render();
  };

  function salesOverview(container) {
    const {details,body} = group('Ventas de Supervisión','supervision',true);
    const weekly = state.salesWeek;
    const todayGoal = state.goals.find(goal => goal.id === salesId);
    const todaySales = state.captures.supervision?.data.results[salesId];
    const money = value => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value);
    body.append(node('p',todayGoal ? 'Meta diaria: '+money(todayGoal.quantity)+' para las '+todayGoal.due : 'Meta diaria sin confirmar.'));
    if (todayGoal) body.append(node('p',cuadernosResultText({kind:'supervision'},todayGoal,todaySales)));
    body.append(node('p','Semana del '+weekly.week+' · '+(weekly.target===null?'Sin meta semanal':'Meta: '+money(weekly.target)+' MXN')));
    body.append(node('p',weekly.days.length
      ? 'Venta acumulada: '+money(weekly.total)+' MXN · '+weekly.days.length+' día(s) capturado(s).'
      : 'Todavía no hay ventas diarias capturadas.'));
    if (weekly.target !== null && weekly.days.length) {
      body.append(node('p',weekly.total>=weekly.target?'Meta semanal alcanzada.':'Faltan '+money(weekly.target-weekly.total)+' para la meta semanal.'));
    }
    container.append(details);
  }
  function weeklySalesForm(container) {
    const {details,body} = group('Meta semanal de ventas','supervision');
    const form = node('form'), qty = field('Meta semanal (MXN)',state.salesWeek.target,{type:'number',min:0.01,step:'0.01',required:true});
    const fields = editable(form,() => save('sales-week','supervision',{quantity:Number(qty.input.value)}));
    fields.append(node('p','Semana del '+state.salesWeek.week+' · lunes a domingo.'),qty.wrapper,button('Guardar meta semanal'));
    body.append(form);container.append(details);
  }
  function plan() {
    const form = node('form'), rows = [];
    const daily = state.goals.find(goal => goal.id === salesId);
    const amount = field('Meta diaria (MXN)',daily?.quantity,{type:'number',min:0.01,step:'0.01'});
    const due = field('Hora de corte de la meta diaria',daily?.due,{type:'time'});
    const fields = editable(form,() => {
      const goals = rows.filter(row => row.element.isConnected).map(({id,spec,inputs}) => {
        const fields = Object.fromEntries(Object.entries(inputs).map(([key,item]) => [key,item.input.value.trim()]));
        return {id,area:spec.code,...fields,...(taskKind(spec)?{}:{quantity:Number(fields.quantity)})};
      });
      if (amount.input.value || due.input.value) {
        if (!amount.input.value || !due.input.value) {
          status.textContent = 'Completa la cantidad en pesos y la hora de corte de la meta diaria.';
          dailyGroup.details.open = true;
          return;
        }
        goals.push({id:salesId,area:'supervision',title:'Venta total del día',quantity:Number(amount.input.value),unit:'MXN',due:due.input.value});
      }
      save('plan',null,goals);
    });
    const dailyGroup = group('Meta diaria de ventas','supervision',true);
    if (state.captures.supervision?.data.results[salesId]) {
      amount.input.readOnly = true;
      due.input.readOnly = true;
    }
    dailyGroup.body.append(amount.wrapper,due.wrapper);
    fields.append(dailyGroup.details);
    fields.append(node('p',state.suggestionDate && !state.confirmed
      ? 'Sugerencias del mismo día de la semana: '+state.suggestionDate+'.'
      : 'Confirma las metas de producción, venta, entrega o apoyo de cada área.'));
    for (const spec of cuadernosCatalog.filter(area => area.kind !== 'supervision')) {
      const {details,body} = group(spec.name,spec.code,spec.code === selected);
      function add(goal = {}) {
        const row = node('div','',{class:'cuaderno-row'});
        const inputs = {};
        function addField(key,label,value,options) {
          inputs[key] = field(label,value,{required:true,...options});
          row.append(inputs[key].wrapper);
        }
        if (spec.kind === 'support') addField('support','Área que recibe el apoyo',goal.support,{max:80});
        addField('title',titleFor(spec),goal.title,{max:120});
        if (!taskKind(spec)) {
          addField('quantity','Cantidad',goal.quantity,{type:'number',min:0.01,step:'0.01'});
          addField('unit','Unidad',goal.unit,{max:30});
        }
        addField('due','Para las',goal.due,{type:'time'});
        rows.push({id:goal.id || crypto.randomUUID(),spec,inputs,element:row});
        if (!state.captures[spec.code]?.data.results[goal.id]) {
          row.append(button('Quitar meta',() => {row.remove();dirty = true;}));
        } else for (const {input} of Object.values(inputs)) input.readOnly = true;
        body.insertBefore(row,addButton);
        return Object.values(inputs)[0].input;
      }
      const addButton = button('Agregar meta',() => {dirty = true;add().focus();});
      body.append(addButton);
      for (const goal of (state.confirmed ? state.goals : state.suggestions).filter(goal => goal.area === spec.code)) add(goal);
      fields.append(details);
    }
    fields.append(button('Confirmar metas'));
    weeklySalesForm(content);
    content.append(form);
  }

  function comparisons(container) {
    salesOverview(container);
    for (const spec of cuadernosCatalog.filter(area => area.kind !== 'supervision')) {
      const {details,body} = group(spec.name,spec.code);
      const goals = areaGoals(spec);
      if (!goals.length) body.append(node('p','Sin metas confirmadas.'));
      for (const goal of goals) body.append(node('h3',goalName(goal)),node('p',assignment(goal)),
        node('p',cuadernosResultText(spec,goal,state.captures[spec.code]?.data.results[goal.id])));
      container.append(details);
    }
  }

  function capture(spec,container) {
    const saved = state.captures[spec.code]?.data;
    const form = node('form');
    const checks = [], detailFields = {}, resultFields = {};
    const person = field(spec.kind === 'supervision' ? 'Responsable de Supervisión':'Asociado',saved?.person,{max:100,required:true});
    const fields = editable(form,() => {
      const results = {};
      for (const [id,value] of Object.entries(resultFields)) {
        const raw = Object.fromEntries(Object.entries(value).map(([key,item]) => [key,item.value.trim()]));
        if (!Object.values(raw).some(Boolean)) continue;
        if (!raw.at || (taskKind(spec)?!raw.status:raw.quantity==='')) {
          status.textContent = 'Completa el resultado y la hora de cada meta que registres.';
          return;
        }
        results[id] = taskKind(spec) ? raw : {...raw,quantity:Number(raw.quantity)};
      }
      save('capture',spec.code,{person:person.input.value,checked:checks.filter(item=>item.checked).map(item=>item.value),
        fields:Object.fromEntries(Object.entries(detailFields).map(([key,item])=>[key,item.value])),results});
    });
    fields.append(person.wrapper);
    if (spec.kind === 'supervision') {
      const summary = group('Metas y resultados por área',spec.code);
      comparisons(summary.body);
      fields.append(summary.details);
    }
    spec.groups.forEach(({title,tasks},index) => {
      const {details,body} = group(title,spec.code,index===0);
      for (const task of tasks) {
        const label = node('label',task.label,{class:'cuaderno-check'});
        const input = node('input','',{type:'checkbox',value:task.id});
        input.checked = saved?.checked.includes(task.id) || false;
        label.prepend(input);body.append(label);checks.push(input);
      }
      fields.append(details);
    });
    const details = group('Notas del cuaderno',spec.code);
    for (const [key,label,max] of spec.fields) {
      const entry = field(label,saved?.fields[key],{type:'textarea',max});
      details.body.append(entry.wrapper);detailFields[key]=entry.input;
    }
    fields.append(details.details);
    for (const goal of areaGoals(spec)) {
      const result = saved?.results[goal.id] || {};
      const resultGroup = group(goalName(goal),spec.code,true);
      const body = resultGroup.body;
      body.append(node('p',assignment(goal)));
      const values = {};
      if (taskKind(spec)) {
        const label = node('label','Resultado');
        const select = node('select');
        select.append(node('option','Selecciona',{value:''}),node('option','Listo',{value:'ready'}),node('option','Pendiente',{value:'pending'}));
        select.value = result.status || '';label.append(select);body.append(label);values.status = select;
      } else {
        const quantity = field({sales:'Cantidad vendida',supervision:'Venta total del día (MXN)',order:'Cantidad entregada'}[spec.kind] || 'Cantidad producida',result.quantity,{type:'number',min:0,step:'0.01'});
        body.append(quantity.wrapper);values.quantity = quantity.input;
      }
      const at = field({order:'Hora de entrega',cleaning:'Hora del registro',support:'Hora del registro'}[spec.kind] || 'Hora del corte',result.at,{type:'time'});
      body.append(at.wrapper);values.at = at.input;
      if (!taskKind(spec)) {
        const completed = field('Hora en que se completó la meta, si fue distinta',result.completedAt,{type:'time'});
        body.append(completed.wrapper);values.completedAt = completed.input;
      }
      const note = field(taskKind(spec)?'Qué quedó listo o pendiente':'Observaciones',result.note,{max:700});
      body.append(note.wrapper);values.note = note.input;
      resultFields[goal.id] = values;
      fields.append(resultGroup.details);
    }
    fields.append(button('Guardar captura'));
    container.append(form);
  }

  function directionField(fields,spec) {
    if (spec.kind !== 'supervision') return null;
    if (!state.direction) {
      fields.disabled = true;
      fields.prepend(node('p','Dirección confirma la revisión y el acuerdo de Supervisión.'));
      return null;
    }
    if (!state.directionPasswordRequired && test) {
      fields.prepend(node('p','Modo de prueba: puedes guardar con la sesión de Miguel.'));
      return null;
    }
    const password = field('Contraseña individual de Dirección','',{type:'password',required:true,max:128});
    password.input.autocomplete = 'current-password';
    fields.append(password.wrapper);
    return password.input;
  }
  function savedTime(at) {
    return new Intl.DateTimeFormat('es-MX',{
      timeZone:'America/Mexico_City',dateStyle:'short',timeStyle:'short'
    }).format(new Date(at));
  }
  function saveNotice(spec,action) {
    const value = feedback?.area === spec.code && feedback.action === action ? feedback.message : '';
    return node('p',value,{class:'cuaderno-save-notice',role:'status','aria-live':'polite'});
  }
  function verification(spec,container) {
    const capture = state.captures[spec.code], review = state.reviews[spec.code];
    if (!capture) {container.append(node('p','Guarda la captura para verificar el turno.'));return;}
    container.append(node('p',capture.data.person+' · Capturó '+capture.actor));
    container.append(node('p',review
      ? 'Estado guardado: '+(review.data.status==='verified'?'Verificado':'Por corregir')+' · '+review.actor+' · '+savedTime(review.at)
      : 'Pendiente de verificación.',{class:'cuaderno-record-status'}));
    for (const group of spec.groups) for (const task of group.tasks) {
      if (capture.data.checked.includes(task.id)) container.append(node('p','✓ '+task.label));
    }
    for (const [key,label] of spec.fields) if (capture.data.fields[key]) container.append(node('p',label+': '+capture.data.fields[key]));
    for (const goal of areaGoals(spec)) {
      container.append(node('h3',goalName(goal)),node('p',assignment(goal)),
        node('p',cuadernosResultText(spec,goal,capture.data.results[goal.id])));
    }
    if (spec.kind === 'supervision') {
      const summary = group('Metas y resultados por área',spec.code);
      comparisons(summary.body);container.append(summary.details);
    }
    const form = node('form'), selection = node('select'), label = node('label','Resultado de la revisión');
    selection.append(node('option','Elige un resultado',{value:''}),
      node('option','Verificado',{value:'verified'}),node('option','Por corregir',{value:'correction'}));
    selection.required = true;
    selection.value = review?.data.status || '';
    label.append(selection);
    const note = field('Qué queda por corregir',review?.data.note,{type:'textarea',max:700});
    let password;
    const notice = saveNotice(spec,'verify');
    const fields = editable(form,() => save('verify',spec.code,{status:selection.value,note:note.input.value},password?.value,notice));
    fields.append(label,note.wrapper);
    password = directionField(fields,spec);
    fields.append(button('Guardar verificación'),notice);container.append(form);
  }

  function agreement(spec,container) {
    const activeWeek = agreementWeeks.get(spec.code) === state.previousWeek ? state.previousWeek : state.week;
    const saved = (activeWeek === state.week ? state.agreements : state.previousAgreements)[spec.code];
    const weekPicker = node('select','',{'aria-label':'Semana de la mejora'});
    for (const week of [state.week,state.previousWeek]) weekPicker.append(node('option','Semana del '+week,{value:week}));
    weekPicker.value = activeWeek;
    weekPicker.onchange = () => {
      if (!discard()) {weekPicker.value=activeWeek;return;}
      agreementWeeks.set(spec.code,weekPicker.value);
      dirty=false;
      container.replaceChildren();
      agreement(spec,container);
    };
    container.append(weekPicker);
    const savedLabel = saved?.data.agreement ? 'Acuerdo guardado' : 'Nota de mejora guardada';
    container.append(node('p',saved
      ? savedLabel+' · '+saved.actor+' · '+savedTime(saved.at)
      : 'Todavía no hay nota ni acuerdo guardados.',{class:'cuaderno-record-status'}));
    const form = node('form'), inputs = {};
    let password;
    const notice = saveNotice(spec,'agreement');
    const fields = editable(form,() => save('agreement',spec.code,Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value])),password?.value,notice,activeWeek));
    for (const [key,label] of [['seen','Lo que vi'],['proposal','Lo que propongo probar'],['agreement','Lo que acordamos hacer']]) {
      const item = field(label,saved?.data[key],{type:'textarea',max:700});fields.append(item.wrapper);inputs[key]=item.input;
    }
    password = directionField(fields,spec);
    fields.append(button('Guardar nota o acuerdo'),notice);container.append(form);
  }

  function notebooks() {
    const label = node('label','Área'), select = node('select','',{'aria-label':'Área'});
    for (const area of cuadernosCatalog) select.append(node('option',area.name,{value:area.code}));
    select.value = selected;
    select.onchange = () => {
      if (!discard()) {select.value=selected;return;}
      selected = select.value;dirty=false;render();
    };
    label.append(select);content.append(label);
    const spec = cuadernosCatalog.find(area => area.code === selected);
    for (const [title,section,open] of [
      ['Captura del cuaderno',capture,true],
      [spec.kind === 'supervision'?'Verificación de Dirección':'Verificación',verification,false],
      ['Mejora semanal',agreement,false]
    ]) {
      const savedHere = feedback?.area === spec.code && ((feedback.action === 'verify' && section === verification)
        || (feedback.action === 'agreement' && section === agreement));
      const layout = group(title,spec.code,open || savedHere);section(spec,layout.body);content.append(layout.details);
    }
  }

  function render() {
    content.replaceChildren();
    for (const control of viewButtons) control.setAttribute('aria-pressed',String(control.dataset.view===view));
    if (view==='plan') plan();
    if (view==='capture') notebooks();
    if (view==='compare') comparisons(content);
  }
  load();
})();
