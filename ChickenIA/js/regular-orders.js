"use strict";
(()=>{
 const $=id=>document.getElementById(id),data=window.RegularOrdersData,key='chickenia_orders_2026_v1';
 const params=new URLSearchParams(location.search);
 const fromInventory=params.get('desde')==='inventario';
 const suppliersByLink=new Map([['cuautla','CENTRAL DE ABASTOS'],['sams','SAMS'],['plasticos','PLÁSTICOS'],['peregrina','PEREGRINA'],['merpol','MERPOL'],['cpik','CPIK']]);
 let supplier=fromInventory?(suppliersByLink.get(params.get('proveedor'))||'SAMS'):'SAMS',draft={},preview=false,inventory,busy=false,pending;
 const cedisSuppliers = new Set(["MERPOL", "CENTRAL DE ABASTOS", "CPIK", ...Object.keys(data.cedisPurchaseLinks)]);
 const integration=window.ChicanitoStock;
 const itemId=i=>supplier+':'+i;
 const existence=i=>inventory?.cedis?.[inventory.aliases?.[itemId(i)]||itemId(i)] ?? null;
 const supplierHost=$('supplier-orders');
 const historyHost=document.createElement('section');
 const endpoint=fromInventory?'supplier-orders':'cedis';
 const supplierLabels=new Map([['CENTRAL DE ABASTOS','Cuautla · Central de Abastos'],['SAMS','Sam’s'],['PLÁSTICOS','Plásticos'],['PEREGRINA','Peregrina']]);
 const supplierLabel=name=>fromInventory?(supplierLabels.get(name)||name):(name==='CENTRAL DE ABASTOS'?'Cuautla / Central de Abastos':name);
 if(fromInventory){
  const page=document.querySelector('main');
  delete document.body.dataset.sharedStandalone;
  document.body.classList.add('home-page','inventory-section-page');
  for(const stylesheet of ['home','supervision-workspace','manejo-inventario']){
   const style=document.createElement('link');
   style.rel='stylesheet';
   style.href='/css/'+stylesheet+'.css';
   document.head.append(style);
  }
  const shell=document.createElement('div');
  shell.className='home-screen';
  const header=document.createElement('header');
  header.className='home-header daily-header';
  header.innerHTML='<div class="home-brand"><img src="/icons/sello-2026.png" width="42" height="42" alt=""><div class="chicania-wordmark"><span>Chicken Chican<strong class="brand-ia">IA</strong></span><span class="chicania-credit">powered by <strong>fudiGPT</strong></span></div></div>';
  page.before(shell);
  shell.append(header,page);
  page.classList.add('orders-supplier-mode','home-content');
  const intro=page.querySelector('header');
  intro.className='inventory-section-intro';
  intro.dataset.areaTone='ayudante_general';
  intro.querySelector('h1').textContent=supplierLabel(supplier);
  const section=intro.querySelector('p');
  section.className='inventory-section-direction';
  section.textContent=supplier==='CPIK'?'Lista de compras · Destino: CEDIS · Proteínas':'Lista de compras';
  const art=document.createElement('span');
  art.className='inventory-card-art';
  art.setAttribute('aria-hidden','true');
  art.innerHTML='<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 38h64l-6 36a8 8 0 0 1-8 7H30a8 8 0 0 1-8-7zM29 38l12-21M67 38L55 17M37 53v13M48 53v13M59 53v13"/></svg>';
  intro.append(art);
  document.title=supplierLabel(supplier)+' · Lista de compras | Chicken ChicanIA';
  $('suppliers').hidden=true;
  const back=document.createElement('a');
  back.className='orders-return';
  back.href='/manejo-inventario.html';
  back.textContent='Manejo de inventario';
  header.append(back);
  document.querySelector('.orders-hint').hidden=true;
  $('note').closest('label').after(supplierHost);
  page.querySelector('.orders-actions').after(historyHost);
 }
 async function loadInventory(){
  inventory=await integration.api(endpoint);
  render();
 }
 function purchaseExcel(order){
  const {el}=integration;
  const options=el('details');
  options.className='purchase-export';
  options.append(el('summary','Generar Excel para Poster'));
  const form=el('form');
  const fields=el('fieldset');
  const inputs=order.lines.map(line=>{
   const row=el('div');
   row.className='purchase-export-row';
   const name=el('strong',line.name+' · '+line.qty);
   const unitLabel=el('label','Unidad');
   const unit=el('input');
   Object.assign(unit,{type:'text',required:true,maxLength:40,value:line.unit});
   unit.setAttribute('aria-label','Unidad de '+line.name);
   unitLabel.append(unit);
   const priceLabel=el('label','Precio unitario · MXN');
   const price=el('input');
   Object.assign(price,{type:'number',inputMode:'decimal',required:true,min:'0',max:'10000000',step:'any'});
   price.setAttribute('aria-label','Precio unitario de '+line.name);
   priceLabel.append(price);
   row.append(name,unitLabel,priceLabel);
   fields.append(row);
   return {id:line.id,unit,price};
  });
  fields.append(el('button','Descargar Excel'));
  const feedback=el('p');
  feedback.setAttribute('role','status');
  form.append(fields,feedback);
  form.onsubmit=async event=>{
   event.preventDefault();
   fields.disabled=true;
   feedback.textContent='Generando Excel…';
   try{
    const response=await fetch('/api/inventory?action=supplier-purchase-excel',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({id:order.id,lines:inputs.map(({id,unit,price})=>({id,unit:unit.value.trim(),price:price.valueAsNumber}))})
    });
    if(!response.ok)throw Error((await response.json()).error);
    const link=el('a');
    link.href=URL.createObjectURL(await response.blob());
    link.download=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'compra.xlsx';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    feedback.textContent='Excel descargado.';
   }catch(error){
    feedback.textContent=error.message||'No se pudo descargar el Excel.';
   }finally{
    fields.disabled=false;
   }
  };
  options.append(form);
  return options;
 }
 async function saveOrder(body){
  if(busy)return;
  busy=true;
  const serialized=JSON.stringify(body);
  if(pending?.serialized!==serialized)pending={serialized,id:crypto.randomUUID()};
  if(fromInventory){$('editor').inert=true;$('note').disabled=true;}
  try {
   inventory=await integration.api(endpoint,{...body,...(fromInventory?{}:{revision:inventory.revision}),requestId:pending.id});
   pending=null;
   if((fromInventory&&!body.correction)||body.action==='purchase'){
    for(const [index,row] of rows().entries())delete current()[draftIndex(index,row)];
    delete current().note;delete current().received;save();
   }
   render();
   status(fromInventory?(body.correction?'Corrección guardada.':body.received?'Compra recibida guardada.':'Compra guardada.'):(body.action==='purchase'?'Pedido guardado. Abre el pedido cuando llegue.':'Recepción guardada en Inventario CEDIS.'));
  } catch(error){status(error.message);if(error.status===409)await loadInventory().catch(()=>{});}
  finally{
   busy=false;
   if(fromInventory){$('editor').inert=false;$('note').disabled=false;}
   renderOrders();
  }
 }
 function purchaseCorrection(order){
  const {el}=integration;
  const details=el('details'),form=el('form');
  details.append(el('summary','Corregir compra recibida'),form);
  const inputs=rows().map(([name,unit],index)=>{
   const id=itemId(index), previous=order.lines.find(line=>line.id===id);
   const label=el('label',`${name} · ${previous?.unit ?? unit}`),input=el('input');
   input.type='number';
   input.min='0';
   input.max='1000000';
   input.step='0.001';
   input.value=previous?.qty??'';
   label.append(input);
   form.append(label);
   return {id,input};
  });
  const label=el('label','Motivo de la corrección'),note=el('textarea');
  note.required=true;
  note.maxLength=1000;
  label.append(note);
  form.append(label,el('button','Guardar corrección'));
  form.onsubmit=event=>{
   event.preventDefault();
   const lines=inputs.map(({id,input})=>({id,qty:Number(input.value)})).filter(line=>line.qty>0);
   saveOrder({supplier,note:note.value,lines,correction:{id:order.id,revision:order.revision}});
  };
  return details;
 }
 function renderOrders(){
  if(!inventory || !supplierHost)return;
  const {el,orderPanel}=integration;
  const button=el('button',fromInventory?'Guardar compra':'Guardar pedido');
  button.type='button';
  button.disabled=busy||!selected().length||(fromInventory&&!inventory.canWrite);
  button.id='save-supplier-order';
  const received = el('input');
  received.type = 'checkbox';
  received.checked = Boolean(current().received);
  received.onchange = () => { current().received = received.checked; };
  button.onclick=()=>{button.disabled=true;saveOrder({...(fromInventory && received.checked ? {received:true} : {}),...(fromInventory?{}:{action:'purchase'}),supplier,note:current().note||'',lines:selected().map(x=>({id:itemId(x.index),qty:x.qty}))});};
  if(fromInventory){
   supplierHost.replaceChildren();
   historyHost.replaceChildren();
   if(inventory.canWrite){
    if(cedisSuppliers.has(supplier)){
     const label=el('label');
     label.append(received, ' Ya recibida en CEDIS');
     supplierHost.append(label);
    }
    supplierHost.append(button);
   }
   const orders=inventory.orders.filter(order=>order.supplier===supplier);
   const saved=el('details');
   saved.className='orders-saved';
   saved.append(el('summary','Historial'));
   if(!orders.length)saved.append(el('p','Aún no hay compras guardadas para este proveedor.'));
   for(const order of orders){
    const panel=el('details');
    panel.append(el('summary',`${order.date} · ${order.actor}`));
    for(const line of order.lines)panel.append(el('p',`${line.qty} ${line.unit} · ${line.name}`));
    if(order.note)panel.append(el('p',order.note));
    if(order.received){
     panel.append(el('p',order.lines.length?'Recibida en CEDIS':'Entrada revertida'));
     for(const correction of order.corrections){
      const at=new Date(correction.at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'});
      panel.append(el('p',`${at} · ${correction.actor} · ${correction.note}`));
     }
     if(inventory.canWrite)panel.append(purchaseCorrection(order));
    }
    const formatDate=new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'long',timeZone:'UTC'});
    const savedDate=formatDate.format(new Date(order.date+'T12:00:00Z'));
    const copyButton=el('button','Copiar pedido guardado');
    copyButton.type='button';
    copyButton.onclick=()=>copy(supplierText(order.supplier,order.lines,order.note,savedDate));
    if(order.lines.length)panel.append(copyButton);
    if(inventory.canWrite&&order.id&&order.lines.length)panel.append(purchaseExcel(order));
    saved.append(panel);
   }
   historyHost.append(saved);
   return;
  }
  supplierHost.replaceChildren(button,el('h2','Pedidos guardados'));
  for(const order of inventory.orders.filter(order=>order.type==='purchase'&&order.supplier===supplier)){
   supplierHost.append(orderPanel(order,inventory.catalog,saveOrder,()=>{}));
  }
 }

 try{const saved=JSON.parse(localStorage.getItem(key)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))draft=saved;}catch{}
 if(!draft.peregrinaExpanded20261011){
  const previous=draft.PEREGRINA;
  if(previous&&typeof previous==='object')for(let i=22;i>=17;i--){if(Object.prototype.hasOwnProperty.call(previous,i))previous[i+2]=previous[i];else delete previous[i+2];delete previous[i];}
  draft.peregrinaExpanded20261011=true;
  try{localStorage.setItem(key,JSON.stringify(draft));}catch{}
 }
 if(!draft.centralReduced20261013){
  const previous=draft['CENTRAL DE ABASTOS'];
  if(previous&&typeof previous==='object'){
   const retained={...previous,stock:{}};
   for(let i=0;i<27;i++)delete retained[i];
   [0,1,2,3,4,5,7,11,12,13,14,15,16,17,18,19,20].forEach((oldIndex,newIndex)=>{
    if(Object.prototype.hasOwnProperty.call(previous,oldIndex))retained[newIndex]=previous[oldIndex];
    if(previous.stock&&Object.prototype.hasOwnProperty.call(previous.stock,oldIndex))retained.stock[newIndex]=previous.stock[oldIndex];
   });
   draft['CENTRAL DE ABASTOS']=retained;
  }
  draft.centralReduced20261013=true;
  try{localStorage.setItem(key,JSON.stringify(draft));}catch{}
 }
 if(!draft.centralCambrayRemoved20261013){
  const previous=draft['CENTRAL DE ABASTOS'];
  if(previous&&typeof previous==='object'){
   const retained={...previous,stock:{}};
   for(let i=0;i<17;i++)delete retained[i];
   [0,1,2,4,5,6,7,8,9,10,11,12,13,14,15,16].forEach((oldIndex,newIndex)=>{
    if(Object.prototype.hasOwnProperty.call(previous,oldIndex))retained[newIndex]=previous[oldIndex];
    if(previous.stock&&Object.prototype.hasOwnProperty.call(previous.stock,oldIndex))retained.stock[newIndex]=previous.stock[oldIndex];
   });
   draft['CENTRAL DE ABASTOS']=retained;
  }
  draft.centralCambrayRemoved20261013=true;
  try{localStorage.setItem(key,JSON.stringify(draft));}catch{}
 }
 const supplierRows=name=>[...data.suppliers[name],...(name==='PEREGRINA'?data.flour:[])];
 if(!draft.inventoryKilos){
  const previous={};
  for(const name of Object.keys(data.suppliers)){
   const values=draft[name];
   if(!values||name==='MERPOL')continue;
   supplierRows(name).forEach(([,unit],i)=>{
    if((unit||'kg')==='kg')return;
    if(Object.hasOwn(values,i)){
     (previous[name]??={})[i]={qty:values[i],unit};
     delete values[i];
    }
   });
  }
  draft.previousUnits=previous;draft.inventoryKilos=true;
  try{localStorage.setItem(key,JSON.stringify(draft));}catch{}
 }
 const rows=()=>(fromInventory?data.purchaseRows(supplier):supplierRows(supplier)).map(([name,,...rest])=>
  [name,(fromInventory && data.cedisPurchaseLinks[supplier]?.[name]?.[1]) || (supplier==='MERPOL'?'pollos':'kg'),...rest]);
 const draftIndex=(index, row=rows()[index])=>row[1]==='L'?`${index}:L`:index;
 const current=()=>{if(!draft[supplier]||typeof draft[supplier]!=='object')draft[supplier]={};return draft[supplier];};
 const stock=()=>{if(!current().stock||typeof current().stock!=='object')current().stock={};return current().stock;};
 const stockQuantity=v=>{if(String(v??'').trim()==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)&&n>=0&&n<=1000000?n:null;};
 const status=text=>$('orders-status').textContent=text;
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(draft));status('Borrador guardado en este dispositivo.');}catch{status('No se pudo guardar el borrador en este dispositivo. Puedes copiarlo antes de salir.');}};
 const quantity=v=>{const n=Number(String(v??'').replace(',','.'));return Number.isFinite(n)&&n>0&&n<=1000000?n:null;};
 const selected=()=>rows().map((row,i)=>({row,index:i,qty:quantity(current()[draftIndex(i,row)]),existing:existence(i)})).filter(x=>x.qty!==null);
 const date=()=>new Date().toLocaleDateString('es-MX',{timeZone:'America/Mexico_City',day:'numeric',month:'long'}).replace(/de (\p{L})/u,(_,letter)=>'de '+letter.toUpperCase());
 function supplierText(name,lines,note,orderDate){return ['🛒 *LISTA DE PEDIDOS*','📦 *'+supplierLabel(name)+'*','📅 '+orderDate,'',...lines.map(({name,qty,unit})=>`• *${qty} ${unit}* - ${name}`),...(note?['','📝 *Nota:* '+note]:[])].join('\n');}
 function text(){
  if(fromInventory)return supplierText(supplier,selected().map(({row,qty})=>({name:row[0],unit:row[1],qty})),current().note,date());
  return ['🛒 *LISTA DE PEDIDOS*','📦 *'+supplier+'*','📅 '+date(),'',...selected().map(({row,qty,existing})=>`• *${qty}${row[1]?" "+row[1]:""}* - ${row[0]}\n  Existencia: ${existing===null?"sin conteo":existing+(row[1]?" "+row[1]:"")}`),...(current().note?['','📝 *Nota:* '+current().note]:[])].join('\n');
 }
 function update(){const count=selected().length;if($('save-supplier-order'))$('save-supplier-order').disabled=busy||!count;for(const id of ['copy','share','whatsapp'])$(id).disabled=!count;$('capture-title').textContent='LISTA DE PEDIDOS · '+supplier;$('capture-date').textContent=date();$('capture-lines').replaceChildren();for(const {row,qty} of selected()){const p=document.createElement('p');p.textContent=`${qty}${row[1]?" "+row[1]:""} · ${row[0]}`;$('capture-lines').append(p);}if(!count)$('capture-lines').textContent='Escribe cantidades para preparar el pedido.';$('capture-note').textContent=current().note?'Nota: '+current().note:'';}
 function render(){
  $('suppliers').replaceChildren();if(!fromInventory)for(const name of Object.keys(data.suppliers)){const b=document.createElement('button');b.type='button';b.textContent=supplierLabel(name);if(name===supplier)b.setAttribute('aria-current','page');b.onclick=()=>{if(busy)return;supplier=name;$('product-search').value='';status('');$('manual-copy').hidden=true;render();};$('suppliers').append(b);}
  $('products').replaceChildren();rows().forEach((row,i)=>{if(supplier==='PEREGRINA'&&i===data.suppliers.PEREGRINA.length){const h=document.createElement('h2');h.textContent='Harina para crujiente · pedido especial';$('products').append(h);}
   const label=document.createElement('div');label.className='orders-row';label.dataset.index=i;const input=document.createElement('input');input.type='number';input.min='0';input.max='1000000';input.step='any';input.inputMode='decimal';input.placeholder='—';const key=draftIndex(i,row);input.value=stockQuantity(current()[key])===null?'':current()[key];input.setAttribute('aria-label','Cantidad de '+row[0]+(row[1]?' en '+row[1]:''));input.oninput=()=>{current()[key]=input.value;save();update();};input.addEventListener('blur',applyFilters);input.className='order-quantity';const requested=document.createElement('label');requested.className='orders-field';const requestedTitle=document.createElement('span');requestedTitle.textContent='A pedir';requested.append(requestedTitle,input);const existing=document.createElement('label');existing.className='orders-field';const existingTitle=document.createElement('span');existingTitle.textContent='Existencia';const existingInput=document.createElement('input');existingInput.className='order-stock';existingInput.type='number';existingInput.min='0';existingInput.max='1000000';existingInput.step='any';existingInput.inputMode='decimal';existingInput.placeholder='?';existingInput.value=existence(i)??'';existingInput.readOnly=true;existingInput.setAttribute('aria-label','Existencia de '+row[0]+(row[1]?' en '+row[1]:''));existing.append(existingTitle,existingInput);const desc=document.createElement('span'),title=document.createElement('strong'),detail=document.createElement('small');title.textContent=row[0];detail.textContent=row[1];desc.append(title);if(row[1])desc.append(detail);desc.className='orders-product';label.append(requested,desc);if(!fromInventory)label.append(existing);$('products').append(label);});
  $('note').value=current().note||'';update();applyFilters();renderOrders();
 }
 const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function applyFilters(){const query=normalize($('product-search').value.trim()),only=$('requested-only').checked;let visible=0;const products=rows();for(const row of $('products').querySelectorAll('.orders-row')){const i=Number(row.dataset.index);row.hidden=!(normalize(products[i].join(' ')).includes(query)&&(!only||quantity(current()[draftIndex(i,products[i])])!==null));if(!row.hidden)visible++;}for(const heading of $('products').querySelectorAll('h2')){let next=heading.nextElementSibling,hasVisible=false;while(next&&next.tagName!=='H2'){if(!next.hidden)hasVisible=true;next=next.nextElementSibling;}heading.hidden=!hasVisible;}$('orders-results').textContent=visible?`${visible} de ${rows().length} productos`:'No hay productos con estos filtros. Prueba otro nombre o muestra todas las cantidades.';}
 $('product-search').oninput=applyFilters;$('requested-only').onchange=applyFilters;
 $('note').oninput=()=>{current().note=$('note').value;save();update();};
 $('clear').onclick=()=>{if(!confirm('¿Limpiar las cantidades y la nota de '+supplier+'?'))return;const retainedStock={...stock()};draft[supplier]={stock:retainedStock};save();render();status('Pedido limpio. Las existencias se conservaron.');};
 $('preview').onclick=()=>{preview=!preview;$('editor').classList.toggle('orders-preview',preview);$('products').hidden=preview;document.querySelector('.orders-filters').hidden=preview;$('orders-results').hidden=preview;$('clear').hidden=preview;$('capture').hidden=!preview;document.querySelector('main').classList.toggle('capture-mode',preview);$('preview').textContent=preview?'Volver a editar':'Ver pedido para captura';update();};
 async function copy(value=text()){try{await navigator.clipboard.writeText(value);status('Pedido copiado. Pégalo en el chat de WhatsApp.');}catch{$('manual-copy').hidden=false;$('order-text').value=value;$('order-text').focus();$('order-text').select();status('Selecciona y copia el texto del pedido.');}}
 $('copy').onclick=()=>copy();
 $('share').onclick=async()=>{if(!navigator.share){await copy();return;}try{await navigator.share({title:'LISTA DE PEDIDOS · '+supplier,text:text()});status('Pedido compartido con la aplicación elegida.');}catch(e){if(e.name!=='AbortError')await copy();}};
 $('whatsapp').onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(text()),'_blank','noopener,noreferrer');
 render();
 if(integration&&supplierHost)loadInventory().catch(error=>{
  if(error.status===401)integration.login(supplierHost,loadInventory,error=>status(error.message));
  else status(error.message);
 });
})();
