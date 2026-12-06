'use strict';
(function(root){
  const products = [
    {id:'merpol',label:'MERPOL (ROSTIZADO)',column:'ROSTIZADO R4',kind:'POLLO',supplier:'MERPOL',unit:'pollos'},
    {id:'bachoco',label:'BACHOCO (CRUJIENTE)',column:'CRUJIENTE',kind:'POLLO',supplier:'MERPOL',unit:'pollos'},
    {id:'cpik',label:'COSTILLA · CPIK',column:'COSTILLA',kind:'COSTILLA',supplier:'CPIK',unit:'kg'}
  ];
  const dayLabels=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
  const addDay=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
  const fromMilli=v=>Math.round(v*1000)/1000;
  function calculate(row,carry){
    const previous=row.previous??carry??null;
    const total=row.morning!=null&&row.noon!=null?fromMilli(row.morning+row.noon):null;
    const balance=total===null||previous===null||row.incoming==null?null:fromMilli(previous+row.incoming-total);
    return {previous,total,balance};
  }
  function closing(rows,product){
    let carry=null, previousDate;
    for(const row of rows.filter(r=>r.product===product).sort((a,b)=>a.date.localeCompare(b.date))){
      if(previousDate&&row.date!==addDay(previousDate,1))carry=null;
      carry=calculate(row,carry).balance;previousDate=row.date;
    }
    return carry;
  }
  if(typeof module==='object'&&module.exports){module.exports={calculate,closing,addDay};return;}
  const d=root.document, el=(tag,text)=>{const e=d.createElement(tag);if(text!=null)e.textContent=text;return e;};
  const status=d.getElementById('cuaderno-status'), login=d.getElementById('cuaderno-login');
  const controls=d.getElementById('cuaderno-controls'), date=d.getElementById('cuaderno-date'), save=d.getElementById('cuaderno-save'), label=d.getElementById('cuaderno-week'), form=d.getElementById('cuaderno-form');
  const fmt=new Intl.NumberFormat('es-MX',{maximumFractionDigits:3});
  const fmtDay=new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'UTC'});
  const pretty=day=>fmtDay.format(new Date(day+'T12:00:00Z'));
  let model, slots=[], dirty=false, busy=false, pending;
  const setStatus=s=>{status.textContent=s;};
  async function api(day,body){
    const r=await fetch('/api/inventory?action=rastro-cuaderno'+(day?'&date='+encodeURIComponent(day):''),body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    if(!r.ok)throw Object.assign(Error(data.error||'No se pudo abrir el cuaderno.'),{status:r.status});
    return data;
  }
  function figure(value){return value===null?'—':fmt.format(value);}
  function refresh(){
    for(const product of products){
      let carry= model.priorRows.some(row=>row.product===product.id&&row.date===addDay(model.monday,-1))?closing(model.priorRows,product.id):null;
      for(const slot of slots.filter(s=>s.row.product===product.id)){
        const row=readSlot(slot);
        const data=calculate(row,carry);
        slot.fields.previous.placeholder=carry==null?'':String(carry);
        slot.total.textContent=figure(data.total);
        slot.balance.textContent=figure(data.balance);
        carry=data.balance;
      }
    }
  }
  function readSlot({row,fields}){
    const read=k=>fields[k].value===''?null:fields[k].valueAsNumber;
    return {...row,loose:fields.loose?read('loose'):null,previous:read('previous'),incoming:read('incoming'),morning:read('morning'),noon:read('noon'),rastro:fields.rastro.value,chicanito:fields.chicanito.value};
  }
  function render(){
    controls.hidden=false;login.hidden=true;save.hidden=!model.canWrite;
    date.max=model.today;
    label.textContent=pretty(model.monday)+' al '+pretty(addDay(model.monday,6));
    slots=[];form.replaceChildren();
    for(const p of products){
      const sec=el('section'),title=el('h2',p.label),scroll=el('div'),table=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');
      sec.className='cuaderno-block';sec.dataset.product=p.id;title.append(el('small',p.unit));sec.append(title);
      scroll.className='cuaderno-scroll';scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',p.label);
      const cols=[
       p.id==='cpik'?'DÍA':'PIEZAS SUELTAS',p.id==='cpik'?'FECHA':p.column,p.kind+' ANTERIOR',p.kind+(p.kind==='POLLO'?' NUEVO':' NUEVA')+' DE '+p.supplier,
       'LLEGADA A CHICANITO POR LA MAÑANA','LLEGADA A CHICANITO MEDIO DÍA','TOTAL '+p.kind+' A CHICANITO','TOTAL '+p.kind+' EN RASTRO','FIRMA DE RASTRO','FIRMA DE CHICANITO'
      ];
      for(const name of cols){const th=el('th',name);th.scope='col';tr.append(th);}head.append(tr);
      for(const [i,day] of dayLabels.entries()){
        const iso=addDay(model.monday,i), existing=model.rows.find(r=>r.product===p.id&&r.date===iso);
        const row={product:p.id,date:iso}, r=el('tr'),th=el('th',day);th.scope='row';
        const fields={};
        function field(key,col){
          const cell=el('td'), input=el('input');
          if(col<8)Object.assign(input,{type:'number',min:'0',max:'1000000',step:'.001',inputMode:'decimal'});
          else Object.assign(input,{type:'text',maxLength:100,autocomplete:'off'});
          input.disabled=!model.canWrite||iso>model.today;
          input.value=existing?.[key]??'';
          input.setAttribute('aria-label',p.label+' · '+day+' · '+cols[col]);
          fields[key]=input;cell.append(input);r.append(cell);
        }
        if(p.id==='cpik')r.append(th,el('td',pretty(iso)));
        else {field('loose',0);r.append(th);}
        field('previous',2);field('incoming',3);field('morning',4);field('noon',5);
        const total=el('td','—'),balance=el('td','—');total.className=balance.className='cuaderno-total';r.append(total,balance);
        field('rastro',8);field('chicanito',9);
        slots.push({row,fields,total,balance});body.append(r);
      }
      table.append(head,body);scroll.append(table);sec.append(scroll);form.append(sec);
    }
    refresh();
  }
  async function open(day){
    busy=true;setStatus('Abriendo cuaderno…');
    try {model=await api(day);date.value=day||model.today;dirty=false;pending=null;render();setStatus('');}
    catch(error){
      if(error.status===401){
        login.hidden=false;controls.hidden=true;form.replaceChildren();setStatus('');
        root.ChicanitoStock.login(login,()=>open(day),e=>setStatus(e.message));
      }else{setStatus(error.message);}
    }finally{busy=false;}
  }
  form.oninput=()=>{dirty=true;refresh();};
  form.onsubmit=async e=>{
    e.preventDefault();if(busy||!model?.canWrite||!dirty)return;
    const rows=slots.filter(s=>s.row.date<=model.today).map(readSlot);
    const payload={rows,revision:model.revision};
    const json=JSON.stringify(payload);
    if(json!==pending?.json)pending={json,id:root.crypto.randomUUID()};
    busy=true;save.disabled=true;date.disabled=true;setStatus('Guardando…');
    const inputs=[...form.querySelectorAll('input:not(:disabled)')];inputs.forEach(input=>input.disabled=true);
    try {model=await api(model.monday,{...payload,requestId:pending.id});dirty=false;pending=null;render();setStatus('Cuaderno guardado.');}
    catch(error){setStatus(error.message);inputs.forEach(input=>input.disabled=false);}
    finally {busy=false;save.disabled=false;date.disabled=false;}
  };
  date.onchange=()=>{
    if(busy||!date.value)return;
    if(dirty&&!root.confirm('Hay cambios sin guardar. ¿Abrir otra semana?')){date.value=model.monday;return;}
    open(date.value);
  };
  root.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  open(new URLSearchParams(location.search).get('date'));
})(typeof window==='object'?window:globalThis);
