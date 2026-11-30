'use strict';

(() => {
  const { api, el, login } = window.ChicanitoStock;
  const endpoint = 'cedis-vegetables';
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
    input.setAttribute('aria-label', 'Kilos de ' + item.name);
    quantity.append(input, el('span', 'kg'));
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
      saved.replaceChildren(...pending.lines.map(({ id, qty }) => {
        const summary = el('li');
        summary.className = 'inventory-row';
        summary.append(el('span', products.get(id).item.name), el('strong', numberFormat.format(qty) + ' kg'));
        return summary;
      }));
      pending = null;
      products.clear();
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
    if (!form.hidden) lines.querySelector('input')?.focus();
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
      lines.replaceChildren(...model.catalog.map(productRow));
      lines.hidden = !model.catalog.length;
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
    if (pending || hasCapture()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  load();
})();
