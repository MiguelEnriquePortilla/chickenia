'use strict';

(() => {
  const { api, el, login } = window.ChicanitoStock;
  const endpoint = 'cedis-vegetables';
  const date = document.getElementById('vegetable-order-date');
  const auth = document.getElementById('vegetable-order-auth');
  const form = document.getElementById('vegetable-order-form');
  const fields = document.getElementById('vegetable-order-fields');
  const picker = document.getElementById('vegetable-order-picker');
  const pickerButton = picker.querySelector('summary');
  const catalog = document.getElementById('vegetable-order-catalog');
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
  const drafts = new Map();
  let pending, busy = false;

  function showDate(day) {
    date.dateTime = day;
    date.textContent = dateFormat.format(new Date(day + 'T12:00:00Z'));
    date.hidden = false;
  }

  function updateControls() {
    picker.hidden = Boolean(pending) || [...catalog.children].every(button => button.hidden);
    lines.hidden = !drafts.size;
    save.disabled = busy || !drafts.size;
  }

  function addProduct(item, option, index) {
    const row = el('li');
    row.className = 'inventory-row';
    const label = el('label', item.name);
    const quantity = el('span');
    quantity.className = 'vegetable-order-quantity';
    const input = el('input');
    Object.assign(input, {
      id: 'vegetable-kilos-' + index,
      type: 'number', inputMode: 'decimal', min: '0.001', max: '1000000', step: '0.001', required: true
    });
    label.htmlFor = input.id;
    input.setAttribute('aria-label', 'Kilos de ' + item.name);
    quantity.append(input, el('span', 'kg'));
    const remove = el('button', 'Quitar');
    remove.type = 'button';
    remove.className = 'vegetable-order-remove';
    remove.setAttribute('aria-label', 'Quitar ' + item.name);
    remove.onclick = () => {
      drafts.delete(item.id);
      row.remove();
      option.hidden = false;
      updateControls();
      pickerButton.focus();
    };
    row.append(label, quantity, remove);
    lines.append(row);
    drafts.set(item.id, { item, input });
    option.hidden = true;
    picker.open = false;
    status.textContent = '';
    updateControls();
    input.focus();
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || !drafts.size) return;
    pending ??= {
      action: 'request-delivered',
      requestId: crypto.randomUUID(),
      lines: [...drafts].map(([id, { input }]) => ({ id, qty: input.valueAsNumber }))
    };
    busy = true;
    picker.open = false;
    fields.disabled = true;
    updateControls();
    status.textContent = 'Guardando pedido…';
    try {
      const response = await api(endpoint, pending);
      showDate(response.day);
      saved.replaceChildren(...pending.lines.map(({ id, qty }) => {
        const summary = el('li');
        summary.className = 'inventory-row';
        summary.append(el('span', drafts.get(id).item.name), el('strong', numberFormat.format(qty) + ' kg'));
        return summary;
      }));
      pending = null;
      drafts.clear();
      form.hidden = true;
      result.hidden = false;
      status.textContent = 'Pedido guardado.';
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
    if (!form.hidden) pickerButton.focus();
  };

  function showLogin(ready) {
    auth.hidden = false;
    login(auth, ready, error => { status.textContent = error.message; });
  }

  async function load() {
    reload.hidden = true;
    status.textContent = 'Cargando pedido…';
    try {
      const model = await api(endpoint);
      showDate(model.day);
      auth.hidden = true;
      catalog.replaceChildren(...model.catalog.map((item, index) => {
        const option = el('button', item.name);
        option.type = 'button';
        option.onclick = () => addProduct(item, option, index);
        return option;
      }));
      form.hidden = false;
      status.textContent = model.catalog.length ? '' : 'El catálogo de vegetales está vacío.';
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
    if (drafts.size) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  load();
})();
