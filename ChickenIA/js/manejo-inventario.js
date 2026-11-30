'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  const receipt = params.get('recepcion');
  const category = params.get('inventario');
  const warehouse = params.get('almacen');
  const categories = { proteinas: 'Proteínas', vegetales: 'Vegetales' };
  const warehouses = { cedis: 'CEDIS', sucursal: 'Sucursal' };
  const receiptMode = Object.hasOwn(categories, receipt);
  const countMode = Object.hasOwn(categories, category) && Object.hasOwn(warehouses, warehouse);
  const branchOrderMode = !receiptMode && countMode && warehouse === 'sucursal';
  if (!receiptMode && !countMode) {
    document.body.classList.add('inventory-cover');
    return;
  }

  const { api, el, login } = window.ChicanitoStock;
  const host = document.getElementById('inventory-content');
  const status = document.getElementById('inventory-status');
  const title = document.getElementById('inventory-title');
  const back = document.getElementById('inventory-back');
  const labels = { proteinas: 'Recepción de CEDIS · Proteínas', vegetales: 'Recepción de CEDIS · Vegetales' };
  title.textContent = receiptMode ? labels[receipt] : `${warehouses[warehouse]} · ${categories[category]}`;
  document.title = `${title.textContent} | Chicken ChicanIA`;
  document.getElementById('inventory-cards').hidden = true;
  host.hidden = false;
  back.href = '/manejo-inventario.html';
  back.textContent = 'Volver';
  back.setAttribute('aria-label', 'Volver a Manejo de inventario');
  document.body.classList.add('inventory-section-page');
  const intro = el('div');
  intro.className = 'inventory-section-intro';
  intro.dataset.areaTone = receiptMode ? 'cocina' : 'rosticero';
  const description = el('p', receiptMode ? 'De CEDIS a Sucursal' : branchOrderMode ? 'Pedido a CEDIS' : 'Conteo físico');
  description.className = 'inventory-section-direction';
  const art = document.querySelector(`#inventory-cards [data-area-tone="${intro.dataset.areaTone}"] .inventory-card-art`).cloneNode(true);
  title.before(intro);
  intro.append(title, description, art);

  const endpoint = receiptMode || branchOrderMode
    ? ((receiptMode ? receipt : category) === 'proteinas' ? 'cedis-proteins' : 'cedis-vegetables')
    : `physical-inventory&location=${warehouse}&category=${category}`;
  const quantity = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
  const dateFormat = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const formatDate = date => dateFormat.format(new Date(date + 'T12:00:00Z'));
  const countHint = 'Deja en blanco lo que aún no contaste. Escribe 0 para registrar que no hay existencias.';
  let model, period = 'today', dirty = false, busy = false, pending;

  function message(text = '') {
    status.textContent = text;
    status.hidden = !text;
  }

  function showLines(parent, lines) {
    for (const { id, qty } of lines) {
      const item = model.catalog.find(product => product.id === id);
      if (!item) continue;
      const row = el('div');
      row.className = 'inventory-row';
      row.append(el('span', item.name), el('strong', `${quantity.format(qty)} ${item.unit}`));
      parent.append(row);
    }
  }

  function showBalance(parent, shareable = false) {
    const panel = el('section');
    panel.className = 'inventory-record inventory-balance';
    const label = 'Saldo actual en ' + warehouses[warehouse];
    panel.append(el('h3', label));
    if (!model.balance) {
      panel.append(el('p', model.balanceUnavailable
        ? 'No se pudo consultar el saldo actualizado.'
        : 'Aún no hay un conteo reciente para calcular el saldo.'));
      parent.append(panel);
      return;
    }
    const balances = new Map(model.balance.lines.map(line => [line.id, line]));
    const source = new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mexico_City'
    }).format(new Date(model.balance.countedAt));
    const movement = warehouse === 'cedis' ? ' menos los pedidos posteriores.' : ' más las entradas posteriores desde CEDIS.';
    const basis = 'Conteo del ' + source + movement;
    panel.append(el('p', basis));
    const report = [label + ' · ' + categories[category], basis];
    const chickens = model.catalog.filter(item => item.unit === 'pollos');
    if (chickens.length && chickens.every(item => balances.has(item.id))) {
      const total = chickens.reduce((sum, item) => sum + balances.get(item.id).qty, 0);
      const totalText = 'Total de pollos: ' + quantity.format(total);
      panel.append(el('p', totalText));
      report.push(totalText);
    }
    for (const item of model.catalog) {
      const entry = balances.get(item.id);
      const value = entry ? quantity.format(entry.qty) + ' ' + item.unit : 'Sin conteo';
      const row = el('div');
      row.className = 'inventory-row';
      row.append(el('span', item.name), el('strong', value));
      panel.append(row);
      report.push(item.name + ': ' + value);
    }
    if (shareable) panel.append(whatsappLink(report));
    parent.append(panel);
  }

  function whatsappLink(report) {
    const share = el('a', 'Compartir por WhatsApp');
    share.className = 'inventory-whatsapp';
    share.href = 'https://wa.me/?text=' + encodeURIComponent(report.join('\n'));
    share.target = '_blank';
    share.rel = 'noopener noreferrer';
    return share;
  }

  function showReceipts() {
    const oldest = new Date(model.day + 'T12:00:00Z');
    oldest.setUTCDate(oldest.getUTCDate() - 5);
    const cutoff = oldest.toISOString().slice(0, 10);
    const totalsByDay = new Map();
    for (const order of model.orders) {
      if (!order.receivedAtCapture || !order.actual || order.date < cutoff || order.date > model.day) continue;
      if (!totalsByDay.has(order.date)) totalsByDay.set(order.date, new Map());
      const totals = totalsByDay.get(order.date);
      for (const [id, qty] of Object.entries(order.actual)) {
        totals.set(id, (totals.get(id) || 0) + Math.round(qty * 1000));
      }
    }

    const linesFor = day => [...(totalsByDay.get(day) || [])].map(([id, qty]) => ({ id, qty: qty / 1000 }));
    function receiptDay(day, label, open = false) {
      const record = el('details');
      record.className = 'inventory-record';
      record.open = open;
      record.append(el('summary', label));
      const lines = linesFor(day);
      if (lines.length) showLines(record, lines);
      else record.append(el('p', branchOrderMode ? 'Aún no hay pedidos a CEDIS hoy.' : 'Aún no hay recepciones hoy.'));
      return record;
    }

    const dates = [...totalsByDay.keys()].filter(day => day !== model.day).sort().reverse();
    if (branchOrderMode) {
      const today = period === 'today';
      const heading = el('h2', today ? 'Hoy' : 'Historial');
      heading.className = 'inventory-section-heading';
      heading.tabIndex = -1;
      const current = receiptDay(model.day, formatDate(model.day), true);
      const controls = el('div');
      controls.className = 'inventory-count-actions';
      const switchView = el('button', today ? 'Historial' : 'Volver a Hoy');
      switchView.type = 'button';
      switchView.onclick = async () => {
        if (busy) return;
        busy = true;
        try {
          model = await api(endpoint);
          period = today ? 'history' : 'today';
          message();
          render();
          host.querySelector('.inventory-section-heading').focus();
        } catch (error) {
          message(error.message);
        } finally {
          busy = false;
        }
      };
      const edit = el('a', 'Corregir pedido');
      edit.className = 'inventory-back-link';
      edit.href = '/pedido-cedis-vegetales.html' + (category === 'proteinas' ? '?categoria=proteinas' : '') + '#cedis-order-history';
      controls.append(switchView, edit);
      host.append(heading, current);
      if (!today) {
        const lines = linesFor(model.day);
        if (lines.length) {
          const report = ['Inventario de Sucursal · ' + categories[category], formatDate(model.day)];
          for (const { id, qty } of lines) {
            const item = model.catalog.find(product => product.id === id);
            if (item) report.push(item.name + ': ' + quantity.format(qty) + ' ' + item.unit);
          }
          current.classList.add('inventory-balance');
          current.append(whatsappLink(report));
        }
        for (const day of dates) host.append(receiptDay(day, formatDate(day)));
        if (!dates.length) host.append(el('p', 'Aún no hay pedidos en los cinco días anteriores.'));
      }
      host.append(controls);
      return;
    }

    const history = el('details');
    history.className = 'inventory-card cedis-order-history';
    const link = el('summary', 'Historial');
    link.className = 'inventory-back-link';
    history.append(link);
    for (const day of dates) history.append(receiptDay(day, formatDate(day)));
    if (!dates.length) history.append(el('p', 'Aún no hay recepciones de los cinco días anteriores.'));
    host.append(receiptDay(model.day, 'Hoy · ' + formatDate(model.day), true), history);
  }

  function countForm(record, date) {
    const form = el('form');
    const fields = el('fieldset');
    const counts = new Map(record?.lines.map(({ id, qty }) => [id, qty]));
    const inputs = model.catalog.map(item => {
      const label = el('label');
      label.className = 'inventory-row';
      const name = el('span', item.name);
      const unit = el('small', item.unit);
      unit.className = 'inventory-unit';
      name.append(unit);
      const input = el('input');
      Object.assign(input, { type: 'number', inputMode: 'decimal', min: '0', max: '1000000', step: '0.001', value: counts.get(item.id) ?? '' });
      label.append(name, input);
      fields.append(label);
      return { id: item.id, input };
    });

    let note;
    if (record) {
      const label = el('label', 'Motivo de la corrección');
      label.className = 'inventory-note';
      note = el('textarea');
      Object.assign(note, { rows: 2, required: true, maxLength: 1000 });
      label.append(note);
      fields.append(label);
    }
    fields.append(el('button', record ? 'Guardar corrección' : 'Guardar conteo'));
    form.append(fields);
    form.oninput = () => { dirty = true; };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const lines = inputs.filter(({ input }) => input.value !== '').map(({ id, input }) => ({ id, qty: input.valueAsNumber }));
      if (!lines.length) {
        message('Captura al menos una cantidad. Escribe 0 si contaste que no hay existencias.');
        inputs[0].input.focus();
        return;
      }
      const payload = { date, revision: record?.revision || 0, note: note?.value.trim() || '', lines };
      const signature = JSON.stringify(payload);
      if (pending?.signature !== signature) pending = { signature, requestId: crypto.randomUUID() };
      busy = true;
      fields.disabled = true;
      message('Guardando…');
      try {
        model = await api(endpoint, { ...payload, requestId: pending.requestId });
        dirty = false;
        pending = null;
        render();
        const savedPanel = host.querySelector(`[data-date="${date}"]`);
        if (savedPanel) savedPanel.open = true;
        message(record ? 'Corrección guardada.' : 'Conteo guardado.');
      } catch (error) {
        message(error.message);
        if (error.status === 409) {
          const refresh = el('button', 'Consultar versión guardada');
          refresh.type = 'button';
          refresh.onclick = () => {
            if (!confirm('¿Descartar los cambios sin guardar y consultar la última versión?')) return;
            dirty = false;
            pending = null;
            load().catch(error => message(error.message));
          };
          status.append(' ', refresh);
        }
      } finally {
        busy = false;
        fields.disabled = false;
      }
    };
    return form;
  }

  function showLatestCount(record, historyButton) {
    const actions = el('div');
    actions.className = 'inventory-count-actions';
    const view = el('button', 'Último registro de ' + record.actor);
    const edit = el('button', 'Corregir conteo');
    const details = el('section');
    details.id = 'inventory-latest-count';
    details.className = 'inventory-record inventory-balance';
    details.hidden = true;
    let active;
    for (const button of [view, edit]) {
      button.type = 'button';
      button.setAttribute('aria-controls', details.id);
      button.setAttribute('aria-expanded', 'false');
      button.onclick = () => {
        if (busy || (dirty && !confirm('¿Descartar los cambios sin guardar?'))) return;
        dirty = false;
        pending = null;
        message();
        active = active === button ? null : button;
        view.setAttribute('aria-expanded', String(active === view));
        edit.setAttribute('aria-expanded', String(active === edit));
        details.hidden = !active;
        details.replaceChildren();
        if (active === view) {
          if (record.note) details.append(el('p', record.note));
          showLines(details, record.lines);
        }
        if (active === edit) {
          details.append(el('p', countHint), countForm(record, record.date));
          details.querySelector('input')?.focus();
        }
      };
    }
    actions.append(view);
    if (model.canWrite) actions.append(edit);
    actions.append(historyButton);
    host.append(actions, details);
  }

  function render() {
    host.replaceChildren();
    if (receiptMode || branchOrderMode) return showReceipts();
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
    if (today) {
      host.append(el('p', formatDate(model.day)));
      showBalance(host);
      const record = model.counts.find(count => count.date === model.day);
      if (record) {
        showLatestCount(record, switchView);
        return;
      }
      if (model.canWrite) {
        host.append(el('p', countHint), countForm(record, model.day));
      } else host.append(el('p', 'Aún no hay conteo de hoy.'));
      host.append(switchView);
      return;
    }
    showBalance(host, true);
    const history = model.counts.filter(count => count.date !== model.day);
    if (!history.length) host.append(el('p', 'Aún no hay conteos en los cinco días anteriores.'));
    for (const record of history) {
      const panel = el('details');
      panel.className = 'inventory-record';
      panel.dataset.date = record.date;
      panel.append(el('summary', `${formatDate(record.date)} · ${record.actor}`));
      if (record.note) panel.append(el('p', record.note));
      showLines(panel, record.lines);
      if (model.canWrite) {
        const edit = el('button', 'Corregir conteo');
        edit.type = 'button';
        edit.onclick = () => {
          const cancel = el('button', 'Volver al historial');
          cancel.type = 'button';
          cancel.onclick = () => {
            if (busy || (dirty && !confirm('¿Descartar los cambios sin guardar?'))) return;
            dirty = false;
            pending = null;
            message();
            render();
          };
          for (const other of host.querySelectorAll('details')) other.hidden = other !== panel;
          panel.replaceChildren(el('summary', formatDate(record.date)), countForm(record, record.date), cancel);
          panel.open = true;
        };
        panel.append(edit);
      }
      host.append(panel);
    }
    host.append(switchView);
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
