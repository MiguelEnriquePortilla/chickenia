'use strict';

(() => {
  const { api, el, orderTotals } = window.ChicanitoStock;
  const byId = id => document.getElementById(id);
  const share = byId('overview-share');
  const detail = byId('overview-inventory-detail');
  const number = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
  const shortDate = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' });
  const dateInMexico = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Mexico_City' });
  const read = async path => {
    const response = await fetch('/api/' + path, { cache: 'no-store' });
    if (!response.ok) throw new Error('No disponible');
    return response.json();
  };
  const sections = [
    ['cedis', 'proteinas', 'CEDIS · Proteínas'],
    ['sucursal', 'proteinas', 'Remanente en Sucursal · Proteínas'],
    ['cedis', 'vegetales', 'CEDIS · Vegetales / Secos / Limpieza'],
    ['sucursal', 'vegetales', 'Remanente en Sucursal · Vegetales / Secos / Limpieza'],
  ];
  let revision = 0;
  let report;

  function supervision(data, day, flags) {
    if (!data) {
      flags.push('Supervisión: datos no disponibles.');
      return 'Datos no disponibles';
    }
    const areas = data.weekly?.areas ?? [];
    const reviewed = areas.map(area => area.days.find(record => record.date === day))
      .filter(record => record?.score != null);
    for (const { spec, data: record } of data.areas ?? []) {
      for (const incident of record.incidents ?? []) {
        if (incident.critical && !incident.resolvedAt) flags.push(spec.name + ': ' + incident.description);
      }
      for (const point of spec.points ?? []) {
        const state = (record.checklistPoints ?? record.points)?.[point.id];
        if (point.critical && state?.status === 'issue') flags.push(spec.name + ': ' + (point.text ?? point.title ?? point.name ?? point.id));
      }
    }
    if (areas.length > reviewed.length) flags.push('Supervisión: ' + (areas.length - reviewed.length) + ' áreas sin revisión.');
    const pending = reviewed.reduce((sum, area) => sum + Math.max(0, area.total - area.done), 0);
    if (pending) flags.push('Supervisión: ' + pending + ' actividades pendientes en las áreas revisadas.');
    return reviewed.length + ' de ' + areas.length + ' áreas revisadas';
  }

  async function productionForDay(day) {
    const date = encodeURIComponent(day);
    const response = await fetch('/api/inventory?action=paper-get&source=sheets&date=' + date, { cache: 'no-store' });
    // Only dates before the Sheets cutover use the archived production log.
    if (response.status === 409) {
      const data = await read('inventory?action=daily-overview&date=' + date);
      return { ...data.production, archived: true };
    }
    return response.ok ? response.json() : null;
  }

  function production(data, flags, text) {
    const host = byId('daily-captures');
    host.replaceChildren();
    if (!data || !data.revision) {
      const status = data ? 'Sin captura' : 'Datos no disponibles';
      flags.push('Producción: ' + status.toLowerCase() + '.');
      host.append(el('p', status));
      return status;
    }
    if (data.archived) {
      const totals = data.totals;
      const summary = 'Archivo · ' + totals.active + ' productos · ' + totals.pendingBatches + ' tandas pendientes';
      const quantities = 'Pollo producido: ' + (totals.chickenTotal ?? 'Pendiente') + ' pollos · Costilla: ' + (totals.costillaKg ?? 'Pendiente') + ' kg';
      host.append(el('p', quantities));
      text.push(quantities);
      return summary;
    }
    const rows = new Map(data.lines.map(row => [row.id, row]));
    const totals = new Map();
    let active = 0, pending = 0, area;
    for (const item of data.catalog) {
      const row = rows.get(item.id);
      if (!row || [row.previous, row.initial, row.additional, row.closing].every(v => v == null)) continue;
      if (item.area !== area) {
        area = item.area;
        host.append(el('h3', area));
        text.push(area);
      }
      active++;
      const unit = item.custom ? row.unit : item.unit;
      const name = item.custom ? row.name : item.name;
      const qty = value => value == null ? 'Sin dato' : number.format(value) + ' ' + unit;
      const made = row.initial == null && row.additional == null ? null : (row.initial ?? 0) + (row.additional ?? 0);
      if (made != null) totals.set(unit, (totals.get(unit) ?? 0) + made);
      if (row.closing == null) pending++;
      const title = name + ' · Producción registrada: ' + qty(made);
      const detail = 'Previo: ' + qty(row.previous) + ' · Inicial: ' + qty(row.initial)
        + ' · Adicional: ' + qty(row.additional) + ' · Cierre: ' + (row.closing == null ? 'Pendiente' : qty(row.closing));
      const card = el('article');
      card.append(el('strong', title), el('p', detail));
      host.append(card);
      text.push(title, detail);
    }
    if (!active) host.append(el('p', 'Sin cantidades registradas.'));
    if (pending) flags.push('Producción: ' + pending + ' productos sin cierre.');
    const amounts = Array.from(totals, ([unit, value]) => number.format(value) + ' ' + unit);
    return [active + (active === 1 ? ' producto' : ' productos'), ...amounts].join(' · ');
  }

  async function inventorySection([warehouse, category, name], day) {
    const cedis = warehouse === 'cedis';
    const query = 'physical-inventory&location=cedis&category=' + category + '&date=' + day;
    const orderAction = category === 'proteinas' ? 'cedis-proteins' : 'cedis-vegetables';
    try {
      const data = await api(cedis ? query : orderAction);
      if (!cedis) {
        const earliest = new Date(data.day + 'T12:00:00Z');
        earliest.setUTCDate(earliest.getUTCDate() - 6);
        if (day < earliest.toISOString().slice(0, 10) || day > data.day) {
          return { name, status: 'Fuera del historial de inventario' };
        }
      }
      if (data.balanceUnavailable) return { name, status: 'Datos no disponibles' };
      const values = cedis
        ? new Map(data.balance?.lines.map(line => [line.id, line.qty]))
        : orderTotals(data.orders, day);
      if (!values.size) return { name, status: cedis ? 'Sin conteo' : 'Sin entregas registradas' };
      const lines = data.catalog.filter(item => cedis || values.has(item.id))
        .map(item => ({ ...item, qty: values.get(item.id) ?? null }));
      return { name, lines, countedAt: data.balance?.countedAt };
    } catch (error) {
      return { name, status: error.status === 422 ? 'Fuera del historial de inventario' : 'Datos no disponibles' };
    }
  }

  function renderInventory(records, flags) {
    detail.replaceChildren();
    const note = 'El remanente de Sucursal corresponde a lo recibido de CEDIS en la fecha seleccionada.';
    const text = [note];
    detail.append(el('p', note));
    let available = 0;
    records.forEach(({ name, lines, status, countedAt }) => {
      const box = el('section');
      const title = el('h3', name);
      box.append(title);
      text.push(name);
      if (status) {
        box.append(el('p', status));
        text.push(status);
        flags.push(name + ': ' + status.toLowerCase() + '.');
      } else {
        available++;
        if (countedAt) {
          const source = 'Saldo calculado desde el conteo del ' + shortDate.format(new Date(countedAt));
          box.append(el('p', source));
          text.push(source);
        }
        const list = el('dl');
        for (const item of lines) {
          const value = item.qty == null ? 'Sin conteo' : number.format(item.qty) + ' ' + item.unit;
          const row = el('div');
          row.append(el('dt', item.name), el('dd', value));
          list.append(row);
          text.push(item.name + ': ' + value);
        }
        if (lines.some(item => item.qty < 0)) flags.push(name + ': hay un saldo negativo para revisar.');
        const missing = lines.filter(item => item.qty == null).length;
        if (missing) flags.push(name + ': ' + missing + (missing === 1 ? ' producto sin conteo.' : ' productos sin conteo.'));
        box.append(list);
      }
      detail.append(box);
    });
    const headline = records.slice(0, 2).flatMap(({ name, lines }) => {
      const chickens = lines?.filter(item => item.unit === 'pollos') ?? [];
      if (!chickens.length || chickens.some(item => item.qty == null)) return [];
      return [name.split(' · ')[0] + ': ' + number.format(chickens.reduce((sum, item) => sum + item.qty, 0)) + ' pollos'];
    });
    return { summary: headline.length ? headline.join(' · ') : available + ' de 4 secciones con datos', text };
  }

  function renderWeek(day) {
    const nav = byId('overview-week');
    const today = dateInMexico.format(new Date());
    const label = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' });
    nav.replaceChildren();
    for (let offset = 6; offset >= 0; offset--) {
      const value = new Date(today + 'T12:00:00Z');
      value.setUTCDate(value.getUTCDate() - offset);
      const iso = value.toISOString().slice(0, 10);
      const button = el('button', offset ? label.format(value).replace('.', '') : 'Hoy');
      button.type = 'button';
      button.append(el('strong', value.getUTCDate()));
      button.setAttribute('aria-label', shortDate.format(value));
      if (iso === day) button.setAttribute('aria-current', 'date');
      button.onclick = () => {
        date.value = iso;
        date.dispatchEvent(new Event('change', { bubbles: true }));
      };
      nav.append(button);
    }
  }

  async function load(day, refresh = false) {
    if (!day) return;
    const request = ++revision;
    share.disabled = true;
    report = null;
    if (!refresh) {
      renderWeek(day);
      byId('daily-captures').replaceChildren(el('p', 'Consultando producción…'));
      detail.replaceChildren(el('p', 'Consultando inventario…'));
      for (const id of ['overview-supervision', 'overview-production', 'overview-inventory']) byId(id).textContent = 'Consultando…';
    }
    const [checks, productionData, records] = await Promise.all([
      read('summary?calibre=1&date=' + encodeURIComponent(day)).catch(() => null),
      productionForDay(day).catch(() => null),
      Promise.all(sections.map(section => inventorySection(section, day))),
    ]);
    if (request !== revision) return;
    const supervisionFlags = [];
    const productionFlags = [];
    const inventoryFlags = [];
    const checksText = supervision(checks, day, supervisionFlags);
    const products = [];
    const productionText = production(productionData, productionFlags, products);
    const inventory = renderInventory(records, inventoryFlags);
    const status = (text, detail) => detail ? text + ' \u00b7 ' + detail : text;
    const supervisionPending = supervisionFlags.filter(text => !text.endsWith('datos no disponibles.'))
      .map(text => text.replace(/^Supervisi\u00f3n: /, '').replace(/\.$/, ''));
    byId('overview-supervision').textContent = status(checksText, supervisionPending.join(' \u00b7 '));
    byId('overview-production').textContent = status(productionText,
      productionData?.revision && productionFlags.map(text => text.replace(/^Producci\u00f3n: /, '').replace(/\.$/, '')).join(' \u00b7 '));
    byId('overview-inventory').textContent = status(inventory.summary, inventoryFlags.length
      ? inventoryFlags.length + (inventoryFlags.length === 1 ? ' observaci\u00f3n' : ' observaciones') : '');
    const flags = [...supervisionFlags, ...productionFlags, ...inventoryFlags];
    const priorities = flags.length ? flags : ['Sin pendientes detectados en los reportes consultados.'];
    report = {
      date: day,
      text: ['Resumen del día · Chicken ChicanIA', day, '', 'Pendientes del día', ...priorities.map(text => '• ' + text),
        '', 'Supervisión: ' + checksText, 'Producción: ' + productionText, ...products, '', 'Inventario y pedidos', ...inventory.text].join('\n'),
    };
    share.disabled = false;
  }

  share.onclick = () => {
    if (report) window.DashboardReports?.shareOverview(report);
  };
  const date = byId('date-input');
  date.addEventListener('change', () => load(date.value));
  window.DashboardOverview = { load };
  if (date.value) load(date.value);
})();
