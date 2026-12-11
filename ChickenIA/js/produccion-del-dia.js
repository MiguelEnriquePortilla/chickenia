'use strict';

(() => {
  const { api, el, login } = window.ChicanitoStock;
  const date = document.querySelector('#production-date');
  const area = document.querySelector('#production-area');
  const status = document.querySelector('#production-status');
  const form = document.querySelector('#production-form');
  const products = document.querySelector('#production-products');
  const submit = document.querySelector('#production-save');
  const reload = document.querySelector('#production-reload');
  const loginHost = document.querySelector('#production-login');
  const params = new URLSearchParams(location.search);
  const test = params.get('test') === '1';
  const endpoint = action => 'paper-' + action + '&source=sheets' + (test ? '&test=1' : '');
  const labels = {
    previous: 'Inventario previo',
    initial: 'Producción inicial',
    additional: 'Producción adicional',
    closing: 'Inventario al cierre'
  };
  const units = ['kg', 'pollos', 'porciones', 'piezas', 'litros'];
  const tones = { Rosticero: 'rosticero', Hornos: 'supervision', Freidoras: 'freidoras', Cocina: 'cocina' };
  let model, busy = false, dirty = false, conflict = false, canWrite = false;

  function message(text) {
    status.textContent = test ? 'Modo de prueba · ' + text : text;
  }

  function updateControls() {
    date.disabled = busy || dirty;
    submit.disabled = busy || !dirty || conflict || !canWrite;
    reload.hidden = !dirty;
    reload.disabled = busy;
  }

  function showArea() {
    for (const group of products.children) group.hidden = group.dataset.area !== area.value;
    document.querySelector('#rosti-note').hidden = area.value !== 'Rosticero';
    form.dataset.areaTone = tones[area.value];
  }

  function render() {
    const selected = area.value;
    const groups = new Map();
    area.replaceChildren();
    products.replaceChildren();
    for (const product of model.catalog) {
      if (!groups.has(product.area)) {
        const group = el('section');
        group.dataset.area = product.area;
        groups.set(product.area, group);
        area.add(new Option(product.area));
        products.append(group);
      }

      const row = model.lines.find(line => line.id === product.id);
      const fieldset = el('fieldset');
      fieldset.className = 'production-product';
      fieldset.disabled = !canWrite;
      fieldset.append(el('legend', product.custom ? 'Otro producto' : product.name + ' · ' + product.unit));
      const fields = el('div');
      fields.className = 'production-quantities';
      if (product.custom) {
        const name = el('input');
        name.maxLength = 100;
        name.value = row.name;
        name.oninput = () => { row.name = name.value; };
        const unit = el('select');
        for (const value of units) unit.add(new Option(value));
        unit.value = row.unit;
        unit.oninput = () => { row.unit = unit.value; };
        addField(fields, 'Nombre del producto', name);
        addField(fields, 'Unidad', unit);
      }
      for (const [key, label] of Object.entries(labels)) {
        const input = el('input');
        input.type = 'number';
        input.min = '0';
        input.max = '1000000';
        input.step = '0.001';
        input.inputMode = 'decimal';
        input.value = row[key] ?? '';
        input.oninput = () => { row[key] = input.value === '' ? null : input.valueAsNumber; };
        addField(fields, label, input);
      }
      fieldset.append(fields);
      groups.get(product.area).append(fieldset);
    }
    if (groups.has(selected)) area.value = selected;
    showArea();
  }

  function addField(fields, text, control) {
    const label = el('label', text);
    label.append(control);
    fields.append(label);
  }

  async function load() {
    if (!date.reportValidity()) return;
    busy = true;
    form.hidden = true;
    area.disabled = true;
    updateControls();
    message('Consultando captura…');
    try {
      model = await api(endpoint('get') + '&date=' + encodeURIComponent(date.value));
      const url = new URL(location.href);
      url.searchParams.set('date', model.date);
      history.replaceState(null, '', url);
      render();
      area.disabled = false;
      form.hidden = false;
      message(model.revision ? 'Captura guardada' : 'Sin captura para esta fecha');
    } catch (error) {
      if (error.status === 401) showLogin();
      else message(error.message);
    } finally {
      busy = false;
      updateControls();
    }
  }

  function showLogin() {
    form.hidden = true;
    date.closest('.production-filters').hidden = true;
    message('Selecciona tu nombre para abrir la captura.');
    login(loginHost, start, error => message(error.message));
  }

  async function start() {
    try {
      const { user } = await api('session');
      canWrite = user.role === 'manager';
      document.querySelector('#production-person').textContent = user.name;
      loginHost.replaceChildren();
      date.closest('.production-filters').hidden = false;
      await load();
    } catch (error) {
      if (error.status === 401) showLogin();
      else message(error.message);
    }
  }

  area.onchange = showArea;
  date.onchange = load;
  form.addEventListener('input', () => {
    if (!dirty) message('Cambios sin guardar');
    dirty = true;
    updateControls();
  });

  reload.onclick = async () => {
    if (!confirm('¿Descartar tus cambios y recuperar la versión guardada?')) return;
    dirty = false;
    conflict = false;
    await load();
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const invalid = products.querySelector(':invalid');
    if (invalid) {
      area.value = invalid.closest('[data-area]').dataset.area;
      showArea();
      invalid.reportValidity();
      message('Revisa la cantidad marcada.');
      return;
    }
    busy = true;
    updateControls();
    products.inert = true;
    area.disabled = true;
    message('Guardando producción…');
    try {
      model = await api(endpoint('save'), { date: model.date, revision: model.revision, lines: model.lines });
      dirty = false;
      render();
      message('Producción guardada');
    } catch (error) {
      conflict = error.status === 409;
      message(conflict ? 'Alguien guardó otra versión. Recarga la captura para continuar.' : error.message);
    } finally {
      area.disabled = false;
      products.inert = false;
      busy = false;
      updateControls();
    }
  };

  window.addEventListener('beforeunload', event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  date.value = params.get('date') || today;
  if (!date.value) date.value = today;
  start();
})();
