'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  const receipt = params.get('recepcion');
  const category = params.get('inventario') || receipt;
  const warehouse = params.get('almacen') || (receipt ? 'sucursal' : null);
  const categories = { proteinas: 'Proteínas', vegetales: 'Vegetales / Secos / Limpieza' };
  const warehouses = { cedis: 'CEDIS', sucursal: 'Sucursal' };
  const branch = warehouse === 'sucursal';
  if (!Object.hasOwn(categories, category) || !Object.hasOwn(warehouses, warehouse)) {
    document.body.classList.add('inventory-cover');
    if (params.get('test') === '1') {
      const production = document.querySelector('.inventory-card-action');
      production.href = '/produccion-del-dia.html?test=1';
    }
    return;
  }

  const { api, el, login } = window.ChicanitoStock;
  const host = document.getElementById('inventory-content');
  const status = document.getElementById('inventory-status');
  const title = document.getElementById('inventory-title');
  const back = document.getElementById('inventory-back');
  title.textContent = `${warehouses[warehouse]} · ${categories[category]}`;
  document.title = `${title.textContent} | Chicken ChicanIA`;
  document.getElementById('inventory-cards').hidden = true;
  host.hidden = false;
  back.href = '/manejo-inventario.html';
  back.textContent = 'Volver';
  back.setAttribute('aria-label', 'Volver a Manejo de inventario');
  document.body.classList.add('inventory-section-page');
  const intro = el('div');
  intro.className = 'inventory-section-intro';
  intro.dataset.areaTone = 'rosticero';
  const description = el('p', branch ? 'Inventario del día' : 'Existencias y entradas');
  description.className = 'inventory-section-direction';
  const art = document.querySelector(`#inventory-cards [data-area-tone="${intro.dataset.areaTone}"] .inventory-card-art`).cloneNode(true);
  title.before(intro);
  intro.append(title, description, art);

  const endpoint = `physical-inventory&location=${warehouse}&category=${category}`;
  const quantity = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
  const dateFormat = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const formatDate = date => dateFormat.format(new Date(date + 'T12:00:00Z'));
  let model, period = 'today', dirty = false, busy = false, pending;

  function message(text = '') {
    status.textContent = text;
    status.hidden = !text;
  }

  function movementHistory(item) {
    const history = el('details');
    history.className = 'product-log';
    history.append(el('summary', 'Ver movimientos'));
    const time = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mexico_City' });
    for (const row of model.movements ?? []) {
      if (row.id !== item.id) continue;
      const value = row.qty == null ? '' : ' · ' + (row.qty > 0 ? '+' : '') + quantity.format(row.qty) + ' ' + item.unit;
      const line = el('article');
      line.append(el('strong', row.label + value), el('div', time.format(new Date(row.at)) + ' · ' + row.actor));
      if (row.note) line.append(el('div', row.note));
      history.append(line);
    }
    if (history.children.length === 1) history.append(el('p', 'Sin movimientos registrados.'));
    return history;
  }

  function showBalance(parent, shareable = false) {
    const panel = el('section');
    panel.className = 'inventory-record inventory-balance';
    const label = 'Saldo actual en ' + warehouses[warehouse];
    const canAdd = !shareable && model.canWrite;
    panel.append(el('h3', label));
    if (model.balanceUnavailable) {
      panel.append(el('p', 'No se pudo consultar el saldo actualizado.'));
      if (canAdd) showEntryControl(panel);
      parent.append(panel);
      return;
    }
    const balances = new Map(model.balance?.lines.map(line => [line.id, line]));
    const report = [label + ' · ' + categories[category], formatDate(model.day)];
    const chickens = model.catalog.filter(item => item.unit === 'pollos');
    if (chickens.length && chickens.every(item => balances.has(item.id))) {
      const total = chickens.reduce((sum, item) => sum + balances.get(item.id).qty, 0);
      const totalText = 'Total de pollos: ' + quantity.format(total);
      panel.append(el('p', totalText));
      report.push(totalText);
    }
    const list = el('div');
    panel.append(list);
    const picker = canAdd ? showEntryControl(panel) : null;
    for (const item of model.catalog) {
      const entry = balances.get(item.id);
      const value = entry ? quantity.format(entry.qty) + ' ' + item.unit : 'Sin registro';
      if (branch && !entry) continue;
      const row = el('button');
      row.type = 'button';
      row.className = 'inventory-row product-toggle';
      row.setAttribute('aria-expanded', 'false');
      row.append(el('span', item.name), el('strong', value));
      const tools = el('div');
      tools.hidden = true;
      if (picker) {
        const move = el('button', 'Registrar movimiento');
        move.type = 'button';
        move.onclick = () => picker(item.id);
        tools.append(move);
      }
      row.onclick = () => {
        if (!tools.querySelector('details')) tools.append(movementHistory(item));
        tools.hidden = !tools.hidden;
        row.setAttribute('aria-expanded', String(!tools.hidden));
      };
      list.append(row, tools);
      report.push(item.name + ': ' + value);
    }
    if (!list.children.length) list.append(el('p', 'Sin movimientos registrados hoy.'));
    if (shareable) panel.append(whatsappLink(report));
    parent.append(panel);
  }

  function showEntryControl(panel) {
    const products = model.catalog;
    const open = el('button', 'Agregar inventario');
    open.type = 'button';
    open.setAttribute('aria-controls', 'inventory-entry-form');
    open.setAttribute('aria-expanded', 'false');
    const form = el('form');
    form.id = 'inventory-entry-form';
    form.className = 'inventory-entry-form';
    form.hidden = true;
    const fields = el('fieldset');
    const productLabel = el('label', 'Producto');
    const product = el('select');
    product.required = true;
    const placeholder = el('option', 'Selecciona un producto');
    placeholder.value = '';
    product.append(placeholder);
    for (const item of products) {
      const option = el('option', `${item.name} · ${item.unit}`);
      option.value = item.id;
      product.append(option);
    }
    productLabel.append(product);
    const kindLabel = el('label', 'Movimiento');
    const kind = el('select');
    for (const [value, label] of Object.entries({
      entry: 'Agregar inventario', exit: 'Descontar inventario', waste: 'Registrar merma',
      increase: 'Corrección · sumar', decrease: 'Corrección · restar',
    })) kind.add(new Option(label, value));
    kindLabel.append(kind);
    const amountLabel = el('label', 'Cantidad');
    const amount = el('input');
    Object.assign(amount, { type: 'number', required: true, inputMode: 'decimal', min: '0.001', max: '1000000', step: '0.001' });
    amountLabel.append(amount);
    product.onchange = () => {
      const whole = products.find(item => item.id === product.value)?.unit === 'pollos';
      amount.step = amount.min = whole ? '1' : '0.001';
    };
    const noteLabel = el('label', 'Motivo de la entrada');
    const note = el('textarea');
    Object.assign(note, { rows: 2, required: true, maxLength: 1000 });
    noteLabel.append(note);
    const preview = el('p');
    preview.setAttribute('aria-live', 'polite');
    const submit = el('button', 'Guardar entrada');
    function updatePreview() {
      const item = products.find(row => row.id === product.value);
      const subtract = ['exit','waste','decrease'].includes(kind.value);
      submit.textContent = kind.value === 'entry' ? 'Guardar entrada' : 'Guardar movimiento';
      noteLabel.firstChild.textContent = kind.value === 'entry' ? 'Motivo de la entrada' : 'Motivo del movimiento';
      amountLabel.firstChild.textContent = (['increase', 'decrease'].includes(kind.value) ? 'Diferencia' : 'Cantidad') + (item ? ' · ' + item.unit : '');
      const current = model.balance?.lines.find(row => row.id === product.value)?.qty;
      preview.textContent = '';
      if (!item || !amount.value || !amount.validity.valid) return;
      if (model.balanceUnavailable) return;
      const next = (current ?? 0) + (subtract ? -1 : 1) * amount.valueAsNumber;
      preview.textContent = 'Saldo después del movimiento: ' + quantity.format(next) + ' ' + item.unit;
    }
    fields.append(productLabel, kindLabel, amountLabel, noteLabel, preview, submit);
    form.append(fields);
    function toggleForm(id) {
      if (busy || (dirty && !confirm('¿Descartar los cambios sin guardar?'))) return;
      dirty = false;
      pending = null;
      form.reset();
      product.value = id || '';
      product.onchange();
      updatePreview();
      form.hidden = !id && !form.hidden;
      open.setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) (id ? kind : product).focus();
    }
    open.onclick = () => toggleForm();
    form.oninput = () => { dirty = true; updatePreview(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const payload = { action: 'add-entry', kind: kind.value, id: product.value, qty: amount.valueAsNumber, note: note.value.trim() };
      if (!payload.note) {
        message('Escribe el motivo del movimiento.');
        note.focus();
        return;
      }
      const signature = JSON.stringify(payload);
      if (pending?.signature !== signature) pending = { signature, requestId: crypto.randomUUID() };
      busy = true;
      fields.disabled = true;
      message('Guardando movimiento…');
      try {
        model = await api(endpoint, { ...payload, requestId: pending.requestId });
        dirty = false;
        pending = null;
        render();
        host.querySelector('[aria-controls="inventory-entry-form"]')?.focus();
        message(payload.kind === 'entry' ? 'Entrada guardada.' : 'Movimiento guardado.');
      } catch (error) {
        message(error.message);
      } finally {
        busy = false;
        fields.disabled = false;
      }
    };
    panel.append(open, form);
    return toggleForm;
  }

  function whatsappLink(report) {
    const share = el('a', 'Compartir por WhatsApp');
    share.className = 'inventory-whatsapp';
    share.href = 'https://wa.me/?text=' + encodeURIComponent(report.join('\n'));
    share.target = '_blank';
    share.rel = 'noopener noreferrer';
    return share;
  }

  function render() {
    host.replaceChildren();

    const today = period === 'today';
    const heading = el('h2', today ? 'Hoy' : 'Historial');
    heading.className = 'inventory-section-heading';
    heading.tabIndex = -1;
    const switchView = el('button', today ? 'Historial' : 'Volver a Hoy');
    switchView.type = 'button';
    if (!today) switchView.className = 'inventory-back-link inventory-history-link';
    switchView.onclick = async () => {
      if (busy || (dirty && !confirm('¿Descartar los cambios sin guardar?'))) return;
      if (today) {
        busy = true;
        try {
          model = await api(endpoint);
        } catch (error) {
          message(error.message);
          return;
        } finally {
          busy = false;
        }
      }
      period = today ? 'history' : 'today';
      dirty = false;
      pending = null;
      message();
      render();
      host.querySelector('.inventory-section-heading').focus();
    };
    host.append(heading);
    host.append(el('p', formatDate(model.day)));
    showBalance(host, !today);
    if (!today) {
      if (branch) {
        for (const day of (model.history ?? []).slice(1)) {
          if (!day.lines.length) continue;
          const block = el('details');
          block.className = 'inventory-record';
          block.append(el('summary', formatDate(day.date)));
          for (const line of day.lines) {
            const item = model.catalog.find(product => product.id === line.id);
            if (item) block.append(el('p', item.name + ' · ' + quantity.format(line.qty) + ' ' + item.unit));
          }
          host.append(block);
        }
      }
      host.append(el('h3', 'Movimientos'));
      for (const item of model.catalog) {
        if (!model.movements?.some(row => row.id === item.id)) continue;
        const log = movementHistory(item);
        log.querySelector('summary').textContent = item.name;
        host.append(log);
      }
      for (const record of model.counts ?? []) {
        const panel = el('details');
        panel.className = 'inventory-record';
        panel.append(el('summary', 'Saldo inicial · ' + formatDate(record.date) + ' · ' + record.actor));
        if (record.note) panel.append(el('p', record.note));
        for (const line of record.lines) {
          const item = model.catalog.find(product => product.id === line.id);
          if (item) panel.append(el('p', item.name + ' · ' + quantity.format(line.qty) + ' ' + item.unit));
        }
        host.append(panel);
      }
    }
    host.append(switchView);
    if (branch) {
      const edit = el('a', 'Corregir pedido');
      edit.className = 'inventory-back-link';
      edit.href = '/pedido-cedis-vegetales.html' + (category === 'proteinas' ? '?categoria=proteinas' : '') + '#cedis-order-history';
      const actions = el('div');
      actions.className = 'inventory-count-actions';
      actions.append(switchView, edit);
      host.append(actions);
      const add = host.querySelector('[aria-controls="inventory-entry-form"]');
      if (add) {
        const form = host.querySelector('#inventory-entry-form');
        actions.append(add);
        host.append(form);
      }
    }
  }

  async function load() {
    message('Cargando…');
    model = await api(endpoint);
    message();
    render();
  }

  window.addEventListener('beforeunload', event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = ''; }
  });
  load().catch(error => {
    message(error.status === 401 ? '' : error.message);
    if (error.status === 401) login(host, load, error => message(error.message));
  });
})();
