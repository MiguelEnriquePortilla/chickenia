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
    ['sucursal', 'proteinas', 'Sucursal · Proteínas'],
    ['cedis', 'vegetales', 'CEDIS · Vegetales / Secos / Limpieza'],
    ['sucursal', 'vegetales', 'Sucursal · Vegetales / Secos / Limpieza'],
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

  function production(data, flags) {
    if (!data) {
      flags.push('Producción: datos no disponibles.');
      return 'Datos no disponibles';
    }
    const record = data.production;
    if (!record?.revision) {
      flags.push('Producción: sin captura.');
      return 'Sin captura';
    }
    const { active, pendingBatches, missing } = record.totals;
    if (pendingBatches) flags.push('Producción: ' + pendingBatches + ' tandas pendientes.');
    if (missing?.length) flags.push('Producción: ' + missing.length + ' datos o revisiones pendientes.');
    return (record.finalized ? 'Finalizada' : 'En captura') + ' · ' + active + ' productos';
  }

  async function inventorySection([warehouse, category, name], day) {
    const cedis = warehouse === 'cedis';
    const isToday = day === dateInMexico.format(new Date());
    const query = 'physical-inventory&location=cedis&category=' + category + '&date=' + day;
    const orderAction = category === 'proteinas' ? 'cedis-proteins' : 'cedis-vegetables';
    try {
      const data = await api(cedis ? query : orderAction);
      if (!cedis) {
        const earliest = new Date(data.day + 'T12:00:00Z');
        earliest.setUTCDate(earliest.getUTCDate() - 5);
        if (day < earliest.toISOString().slice(0, 10) || day > data.day) {
          return { name, status: 'Fuera del historial de inventario' };
        }
      }
      if (data.balanceUnavailable) return { name, status: 'Datos no disponibles', isToday };
      const values = cedis
        ? new Map(data.balance?.lines.map(line => [line.id, line.qty]))
        : orderTotals(data.orders, day);
      if (!values.size) return { name, status: 'Sin captura', isToday };
      const lines = data.catalog.filter(item => cedis || values.has(item.id))
        .map(item => ({ ...item, qty: values.get(item.id) ?? null }));
      return { name, lines, isToday, countedAt: data.balance?.countedAt };
    } catch (error) {
      return { name, status: error.status === 422 ? 'Fuera del historial de inventario' : 'Datos no disponibles' };
    }
  }

  function renderInventory(records, flags) {
    detail.replaceChildren();
    const text = [];
    let available = 0;
    records.forEach(({ name, lines, status, isToday, countedAt }, index) => {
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
      const [warehouse, category] = sections[index];
      if (isToday) {
        const link = el('a', 'Abrir en Manejo de inventario');
        link.href = '/manejo-inventario.html?almacen=' + warehouse + '&inventario=' + category;
        box.append(link);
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

  async function load(day) {
    if (!day) return;
    const request = ++revision;
    share.disabled = true;
    report = null;
    detail.replaceChildren(el('p', 'Consultando inventario…'));
    for (const id of ['overview-supervision', 'overview-production', 'overview-inventory']) byId(id).textContent = 'Consultando…';
    const [checks, productionData, records] = await Promise.all([
      read('summary?calibre=1&date=' + encodeURIComponent(day)).catch(() => null),
      read('inventory?action=daily-overview&date=' + encodeURIComponent(day)).catch(() => null),
      Promise.all(sections.map(section => inventorySection(section, day))),
    ]);
    if (request !== revision) return;
    const supervisionFlags = [];
    const productionFlags = [];
    const inventoryFlags = [];
    const checksText = supervision(checks, day, supervisionFlags);
    const productionText = production(productionData, productionFlags);
    const inventory = renderInventory(records, inventoryFlags);
    const status = (text, detail) => detail ? text + ' \u00b7 ' + detail : text;
    const supervisionPending = supervisionFlags.filter(text => !text.endsWith('datos no disponibles.'))
      .map(text => text.replace(/^Supervisi\u00f3n: /, '').replace(/\.$/, ''));
    byId('overview-supervision').textContent = status(checksText, supervisionPending.join(' \u00b7 '));
    byId('overview-production').textContent = status(productionText,
      productionData?.production?.revision && productionFlags.map(text => text.replace(/^Producci\u00f3n: /, '').replace(/\.$/, '')).join(' \u00b7 '));
    byId('overview-inventory').textContent = status(inventory.summary, inventoryFlags.length
      ? inventoryFlags.length + (inventoryFlags.length === 1 ? ' observaci\u00f3n' : ' observaciones') : '');
    const flags = [...supervisionFlags, ...productionFlags, ...inventoryFlags];
    const priorities = flags.length ? flags : ['Sin pendientes detectados en los reportes consultados.'];
    report = {
      date: day,
      text: ['Resumen del día · Chicken ChicanIA', day, '', 'Pendientes del día', ...priorities.map(text => '• ' + text),
        '', 'Supervisión: ' + checksText, 'Producción: ' + productionText, '', 'Inventario y pedidos', ...inventory.text].join('\n'),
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
