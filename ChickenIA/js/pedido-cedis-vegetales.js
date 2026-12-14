'use strict';

(() => {
  const { api, el, login } = window.ChicanitoStock;
  const proteins = new URLSearchParams(location.search).get('categoria') === 'proteinas';
  const endpoint = proteins ? 'cedis-proteins' : 'cedis-vegetables';
  if (proteins) {
    document.querySelector('h1').textContent = 'Pedido a CEDIS · Proteínas';
    document.title = 'Pedido a CEDIS · Proteínas | Chicken ChicanIA';
  }
  const history = document.getElementById('cedis-order-history');
  const days = document.getElementById('cedis-order-history-days');
  const date = document.getElementById('vegetable-order-date');
  const auth = document.getElementById('vegetable-order-auth');
  const form = document.getElementById('vegetable-order-form');
  const fields = document.getElementById('vegetable-order-fields');
  const lines = document.getElementById('vegetable-order-lines');
  const save = document.getElementById('vegetable-order-save');
  const result = document.getElementById('vegetable-order-result');
  const saved = document.getElementById('vegetable-order-saved');
  const start = document.getElementById('vegetable-order-new');
  const status = document.getElementById('vegetable-order-status');
  const reload = document.getElementById('vegetable-order-reload');
  const dateFormat = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
  });
  const numberFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
  const products = new Map();
  const hasCapture = () => [...products.values()].some(({ input }) => input.value !== '' || input.validity.badInput);
  let pending, busy = false;

  function showDate(day) {
    date.dateTime = day;
    date.textContent = dateFormat.format(new Date(day + 'T12:00:00Z'));
    date.hidden = false;
  }

  function updateControls() {
    save.disabled = busy || (!pending && !hasCapture());
  }

  function productRow(item, index) {
    const row = el('li');
    row.className = 'inventory-row';
    const label = el('label', item.name);
    const quantity = el('span');
    quantity.className = 'vegetable-order-quantity';
    const input = el('input');
    Object.assign(input, {
      id: 'vegetable-kilos-' + index,
      type: 'number', inputMode: 'decimal', min: '0.001', max: '1000000', step: '0.001'
    });
    label.htmlFor = input.id;
    input.setAttribute('aria-label', 'Cantidad de ' + item.name + ' en ' + item.unit);
    const received = el('output');
    received.htmlFor.add(input.id);
    received.setAttribute('aria-label', 'Recibido de ' + item.name);
    input.oninput = () => {
      received.value = input.value && input.validity.valid ? 'Recibido: ' + numberFormat.format(input.valueAsNumber) : '';
    };
    quantity.append(input, el('span', item.unit), received);
    row.append(label, quantity);
    products.set(item.id, { item, input });
    return row;
  }

  form.oninput = updateControls;
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || (!pending && !hasCapture())) return;
    pending ??= {
      action: 'request-delivered',
      requestId: crypto.randomUUID(),
      lines: [...products].filter(([, { input }]) => input.value !== '').map(([id, { input }]) => ({ id, qty: input.valueAsNumber }))
    };
    busy = true;
    fields.disabled = true;
    updateControls();
    status.textContent = 'Guardando pedido…';
    try {
      const response = await api(endpoint, pending);
      showDate(response.day);
      renderHistory(response);
      saved.replaceChildren(...pending.lines.map(({ id, qty }) => {
        const summary = el('li');
        summary.className = 'inventory-row';
        const item = products.get(id).item;
        summary.append(el('span', item.name), el('strong', numberFormat.format(qty) + ' ' + item.unit));
        return summary;
      }));
      pending = null;
      products.clear();
      form.hidden = true;
      result.hidden = false;
      status.textContent = 'Pedido recibido en Sucursal. Inventario actualizado.';
      start.focus();
    } catch (error) {
      if ([400, 409].includes(error.status)) {
        pending = null;
        status.textContent = error.message;
      } else if (error.status === 401) {
        status.textContent = 'Inicia sesión para reintentar el guardado.';
        showLogin(async () => {
          auth.hidden = true;
          status.textContent = 'Sesión iniciada. Reintenta guardar el mismo pedido.';
          save.focus();
        });
      } else {
        status.textContent = (error.status && error.message ? error.message + ' ' : '')
          + 'No se confirmó el guardado. Reintenta guardar el mismo pedido.';
      }
    } finally {
      busy = false;
      fields.disabled = Boolean(pending);
      updateControls();
    }
  };

  start.onclick = async () => {
    result.hidden = true;
    lines.replaceChildren();
    await load();
    if (!form.hidden) lines.querySelector('input')?.focus();
  };

  function showLogin(ready) {
    auth.hidden = false;
    login(auth, ready, error => { status.textContent = error.message; });
  }

  function correction(order, item) {
    const editor = el('form');
    const fields = el('fieldset');
    const quantityLabel = el('label', 'Cantidad de ' + item.name + ' (' + item.unit + ')');
    const quantity = el('input');
    Object.assign(quantity, { type: 'number', inputMode: 'decimal', min: '0', max: '1000000', step: '0.001', required: true, value: order.actual[item.id] });
    quantityLabel.append(quantity);
    const reason = el('label', 'Motivo de la corrección');
    reason.className = 'inventory-note';
    const note = el('textarea');
    Object.assign(note, { required: true, rows: 2, maxLength: 1000 });
    reason.append(note);
    fields.append(quantityLabel, reason, el('button', 'Guardar corrección'));
    const feedback = el('p');
    feedback.setAttribute('role', 'status');
    editor.append(fields, feedback);
    let pendingCorrection;
    editor.onsubmit = async event => {
      event.preventDefault();
      if (fields.disabled || !note.value.trim()) return;
      const payload = {
        action: 'amend-quantity', orderId: order.id, proteinRevision: order.revision,
        lines: [{ id: item.id, qty: quantity.valueAsNumber }], note: note.value.trim()
      };
      const signature = JSON.stringify(payload);
      if (pendingCorrection?.signature !== signature) pendingCorrection = { signature, requestId: crypto.randomUUID() };
      fields.disabled = true;
      try {
        const updated = await api(endpoint, { ...payload, requestId: pendingCorrection.requestId });
        renderHistory(updated);
        days.querySelector('[data-day="' + order.date + '"]').open = true;
        status.textContent = 'Corrección guardada.';
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        fields.disabled = false;
      }
    };
    return editor;
  }

  function renderHistory({ day, orders, catalog }) {
    const cutoff = new Date(day + 'T12:00:00Z');
    cutoff.setUTCDate(cutoff.getUTCDate() - 6);
    const oldest = cutoff.toISOString().slice(0, 10);
    const groups = new Map();
    for (const order of orders) {
      if (order.date < oldest || order.date > day) continue;
      if (!groups.has(order.date)) groups.set(order.date, { totals: new Map(), orders: [] });
      const group = groups.get(order.date);
      group.orders.push(order);
      const { totals } = group;
      for (const [id, quantity] of Object.entries(order.actual || order.lines)) {
        totals.set(id, (totals.get(id) || 0) + quantity);
      }
    }
    days.replaceChildren();
    for (const orderDate of [...groups.keys()].sort().reverse()) {
      const record = el('details');
      record.className = 'inventory-record';
      record.dataset.day = orderDate;
      const label = dateFormat.format(new Date(orderDate + 'T12:00:00Z'));
      record.append(el('summary', orderDate === day ? 'Hoy · ' + label : label));
      const { totals, orders } = groups.get(orderDate);
      for (const item of catalog) {
        if (!totals.has(item.id)) continue;
        const row = el('div');
        row.className = 'inventory-row';
        row.append(el('span', item.name), el('strong', numberFormat.format(totals.get(item.id)) + ' ' + item.unit));
        record.append(row);
      }
      for (const order of orders) {
        if (!order.actual || !order.revision) continue;
        const edit = el('details');
        edit.className = 'inventory-record';
        const time = new Date(order.movementAt).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
        edit.append(el('summary', 'Corregir pedido · ' + order.actor + ' · ' + time));
        for (const item of catalog) {
          if (Object.hasOwn(order.actual, item.id)) edit.append(correction(order, item));
        }
        record.append(edit);
      }
      days.append(record);
    }
    if (!groups.size) days.append(el('p', 'No hay pedidos de hoy ni de los seis días anteriores.'));
    history.hidden = false;
    if (location.hash === '#cedis-order-history') history.open = true;
  }

  async function load() {
    reload.hidden = true;
    status.textContent = 'Cargando pedido…';
    try {
      const model = await api(endpoint);
      showDate(model.day);
      auth.hidden = true;
      lines.replaceChildren(...model.catalog.map(productRow));
      lines.hidden = !model.catalog.length;
      renderHistory(model);
      form.hidden = false;
      status.textContent = model.catalog.length ? '' : 'El catálogo está vacío.';
      updateControls();
    } catch (error) {
      if (error.status === 401) {
        status.textContent = '';
        showLogin(load);
      } else {
        status.textContent = 'No se pudo cargar el catálogo. ' + (error.status ? error.message : '');
        reload.hidden = false;
      }
    }
  }

  reload.onclick = load;
  window.addEventListener('beforeunload', event => {
    if (pending || hasCapture()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  load();
})();
