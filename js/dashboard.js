// Dashboard, impresión y limpiar caché.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   DASHBOARD
══════════════════════════════════════════════ */
/* ── Dashboard (auditoría M-03: antes una sola función de 291 líneas) ──
   cargarDashboard lee el período y los cambios sin orden; _calcularDashboard
   saca todos los números sin tocar la pantalla (se prueba sola), y cada
   función _pintar…/_graficas… dibuja una parte. */
const DASH_TIPOS     = ['Preventivo','Correctivo','Predictivo','Mejora'];
/** Los tipos de orden de la sede: los del sistema y los que se agregaron en
 *  Configuración → Listas (ver _tiposOrdenSede). */
function _dashTipos() { return typeof _tiposOrdenSede === 'function' ? _tiposOrdenSede() : DASH_TIPOS; }
const DASH_ESTADOS   = ['Pendiente','En ejecución','Cerrada'];
const DASH_PRIORIDAD = ['Baja','Media','Alta','Urgente'];
// Colores — paleta corporativa (tonos más saturados y serios, no
// pastel), una tonalidad distinta por categoría en las gráficas del Dashboard.
const DASH_COLORES = {
  Preventivo: '#1F4E79', Correctivo: '#B15A2E',
  Predictivo: '#0F7A82', Mejora: '#2E7D4F', Otro: '#52606D'
};
const DASH_COL_ESTADO = {
  Pendiente: '#B8860B', Aprobada: '#2E7D4F',
  'En ejecución': '#1F4E79', Cerrada: '#52606D', Rechazada: '#922B3E'
};
const DASH_COL_PRIO = { Baja: '#2E7D4F', Media: '#B8860B', Alta: '#B15A2E', Urgente: '#922B3E' };

/** Lo que suma una lista de repuestos, insumos o servicios (cantidad × costo). */
function _sumaCostos(lista) {
  return (Array.isArray(lista) ? lista : []).reduce((s, r) => s + Number(r.cantidad || 0) * Number(r.costoUnitario || r.costoUnit || 0), 0);
}

/** Todos los números del Dashboard, sin tocar la pantalla. Los costos son
 *  SOLO de órdenes ya CERRADAS (lo Pendiente o En ejecución todavía no se ha
 *  usado ni contratado de verdad), más los repuestos cambiados sin orden
 *  (salidas a la Hoja de Vida), que cuentan como repuesto o insumo según el
 *  producto. */
function _calcularDashboard(ordenes, directos) {
  const cerradas = ordenes.filter(o => o.Estado === 'Cerrada');
  const esInsumo = c => String(c.tipoProducto).toLowerCase() === 'insumos';
  const d = {
    total: ordenes.length,
    // "Pendientes" = todo lo que no se ha cerrado, igual que en Inicio, para
    // que las dos pantallas den el mismo número.
    pend: ordenes.filter(o => ['Pendiente', 'Aprobada', 'En ejecución', 'Borrador'].includes(o.Estado)).length,
    cerradas: cerradas.length,
    urgentes: ordenes.filter(o => o.Prioridad === 'Urgente' && o.Estado !== 'Cerrada').length,
    costoRep: 0, costoIns: 0, costoServ: 0, hayDirectos: directos.length > 0,
  };
  cerradas.forEach(o => { d.costoRep += _sumaCostos(o.repuestos); d.costoIns += _sumaCostos(o.insumos); d.costoServ += _sumaCostos(o.servicios); });
  directos.forEach(c => { if (esInsumo(c)) d.costoIns += c.costo; else d.costoRep += c.costo; });

  // Costo por tipo de mantenimiento (con servicios, como los indicadores).
  // Lo cambiado sin orden no tiene tipo: va en su propia barra, para que la
  // suma de la gráfica sea la de los indicadores.
  const tipos = _dashTipos();
  d.costoPorTipo = tipos.map(t => cerradas.filter(o => o.TipoMantenimiento === t)
    .reduce((s, o) => s + _sumaCostos(o.repuestos) + _sumaCostos(o.insumos) + _sumaCostos(o.servicios), 0));
  const costoSinOrden = directos.reduce((s, c) => s + c.costo, 0);
  d.tiposCosto = costoSinOrden > 0 ? [...tipos, 'Sin orden'] : tipos;
  if (costoSinOrden > 0) d.costoPorTipo.push(costoSinOrden);

  // Costo por equipo, de mayor a menor (solo los que tienen gasto).
  const porEquipo = {};
  const del = eq => (porEquipo[eq] = porEquipo[eq] || { rep: 0, ins: 0, serv: 0 });
  cerradas.forEach(o => {
    const e = del((o.Equipo || 'Sin equipo').trim());
    e.rep += _sumaCostos(o.repuestos); e.ins += _sumaCostos(o.insumos); e.serv += _sumaCostos(o.servicios);
  });
  directos.forEach(c => { del(c.equipo)[esInsumo(c) ? 'ins' : 'rep'] += c.costo; });
  d.equipos = Object.entries(porEquipo)
    .map(([eq, v]) => ({ eq, rep: v.rep, ins: v.ins, serv: v.serv, total: v.rep + v.ins + v.serv }))
    .filter(x => x.total > 0)
    .sort((a, b) => b.total - a.total);
  return d;
}

function _pintarKpisDashboard(d, periodoLabel) {
  document.getElementById('kpi_total').textContent     = d.total;
  document.getElementById('kpi_pendientes').textContent= d.pend;
  document.getElementById('kpi_cerradas').textContent  = d.cerradas;
  document.getElementById('kpi_urgentes').textContent  = d.urgentes;
  // El rojo solo cuando dice algo: hay órdenes urgentes sin cerrar.
  document.getElementById('kpi_urgentes').closest('.kpi-card')?.classList.toggle('kpi-peligro', d.urgentes > 0);
  document.getElementById('kpi_costo_rep').textContent = fmtCOP(d.costoRep);
  document.getElementById('kpi_costo_ins').textContent = fmtCOP(d.costoIns);
  document.getElementById('kpi_costo_serv').textContent = fmtCOP(d.costoServ);
  // Subtítulo de los KPIs de costo
  ['kpi_costo_rep', 'kpi_costo_ins', 'kpi_costo_serv'].forEach(id => {
    const sub = document.querySelector('#' + id)?.closest('.kpi-card')?.querySelector('.kpi-sub');
    if (sub) sub.textContent = periodoLabel + (d.hayDirectos ? ' · cerradas y sin orden' : ' · solo cerradas');
  });
}

/** Dibuja una gráfica en su lienzo, reemplazando la anterior. Sin Chart.js
 *  (no cargó) solo se libera la anterior. Con `vacia` (el texto de por qué
 *  no hay nada que mostrar) no se dibuja: en vez de ejes vacíos o una torta
 *  en blanco con "0 %", sale ese texto (auditoría E6). */
function _graficaDashboard(hayGraficas) {
  function destroyChart(key) { if (window[key]) { window[key].destroy(); window[key] = null; } }
  return function makeChart(id, key, cfg, vacia) {
    destroyChart(key);
    const ctx = document.getElementById(id);
    if (!ctx) return;
    _avisoGraficaVacia(ctx, vacia);
    if (!hayGraficas || vacia) return;
    window[key] = new Chart(ctx.getContext('2d'), cfg);
  };
}

/** Muestra (con texto) o quita (sin texto) el aviso de gráfica vacía en el
 *  recuadro del lienzo, y esconde el lienzo mientras está el aviso. */
function _avisoGraficaVacia(lienzo, texto) {
  const caja = lienzo.parentElement;
  let aviso = caja.querySelector(':scope > .grafica-vacia');
  lienzo.hidden = !!texto;
  if (!texto) { aviso?.remove(); return; }
  if (!aviso) { aviso = document.createElement('div'); aviso.className = 'grafica-vacia'; caja.appendChild(aviso); }
  aviso.textContent = texto;
}
const DASH_SIN_ORDENES = 'Todavía no hay órdenes en este período.';
const DASH_SIN_COSTOS = 'Todavía no hay costos en este período. Cuentan las órdenes cerradas y los repuestos cambiados sin orden.';
const _sumar = lista => lista.reduce((a, b) => a + b, 0);

/** Órdenes por tipo, por estado y por prioridad. */
function _graficasOrdenesDashboard(ordenesFiltradas, makeChart) {
  // ── Gráfica 1: Órdenes por Tipo (con % de cada uno) ──
  const tiposDash = _dashTipos();
  const tipoData = tiposDash.map(t => ordenesFiltradas.filter(o => o.TipoMantenimiento === t).length);
  const tipoTotal = tipoData.reduce((a,b) => a+b, 0);
  makeChart('chartTipo','_chartTipo',{
    type: 'bar',
    data: { labels: tiposDash, datasets: [{ label: 'Órdenes', data: tipoData,
      backgroundColor: tiposDash.map(t => DASH_COLORES[t] || DASH_COLORES.Otro), borderRadius: 6, borderSkipped: false }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => {
          const pct = tipoTotal > 0 ? Math.round((ctx.raw/tipoTotal)*100) : 0;
          return ` ${ctx.label}: ${ctx.raw} (${pct}%)`;
        }}}
      },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    plugins: [{
      id: 'pctSobreBarras',
      afterDatasetsDraw(chart) {
        const { ctx } = chart;
        chart.getDatasetMeta(0).data.forEach((barra, i) => {
          const val = tipoData[i];
          if (!val) return;
          const pct = tipoTotal > 0 ? Math.round((val/tipoTotal)*100) : 0;
          ctx.save();
          ctx.fillStyle = '#3a3a3a';
          ctx.font = '600 11px Calibri, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${pct}%`, barra.x, barra.y - 6);
          ctx.restore();
        });
      }
    }]
  }, tipoTotal ? '' : (ordenesFiltradas.length ? 'Las órdenes de este período no tienen tipo de mantenimiento.' : DASH_SIN_ORDENES));

  // ── Gráfica 2: Órdenes por Estado (con % de cada uno) ──
  const estadoData = DASH_ESTADOS.map(e => ordenesFiltradas.filter(o => o.Estado === e).length);
  const estadoTotal = estadoData.reduce((a,b) => a+b, 0);
  makeChart('chartEstado','_chartEstado',{
    type: 'doughnut',
    data: { labels: DASH_ESTADOS, datasets: [{ data: estadoData,
      backgroundColor: DASH_ESTADOS.map(e => DASH_COL_ESTADO[e]||'#ccc'), borderWidth: 2, borderColor: '#fff', hoverOffset: 8 }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 14, font: { size: 12 },
          generateLabels: (chart) => chart.data.labels.map((label, i) => {
            const val = chart.data.datasets[0].data[i];
            const pct = estadoTotal > 0 ? Math.round((val/estadoTotal)*100) : 0;
            return { text: `${label} (${pct}%)`, fillStyle: chart.data.datasets[0].backgroundColor[i], hidden: false, index: i };
          })
        }},
        tooltip: { callbacks: { label: (ctx) => {
          const pct = estadoTotal > 0 ? Math.round((ctx.raw/estadoTotal)*100) : 0;
          return ` ${ctx.label}: ${ctx.raw} (${pct}%)`;
        }}}
      }, cutout: '60%' }
  }, estadoTotal ? '' : (ordenesFiltradas.length ? 'Ninguna orden de este período está pendiente, en ejecución ni cerrada.' : DASH_SIN_ORDENES));

  // ── Gráfica 5: Prioridad ──
  const prioData = DASH_PRIORIDAD.map(p => ordenesFiltradas.filter(o => o.Prioridad === p).length);
  makeChart('chartPrioridad','_chartPrioridad',{
    type: 'bar',
    data: { labels: DASH_PRIORIDAD, datasets: [{ label: 'Órdenes', data: prioData,
      backgroundColor: DASH_PRIORIDAD.map(p => DASH_COL_PRIO[p]||'#ccc'), borderRadius: 6, borderSkipped: false }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
  }, _sumar(prioData) ? '' : (ordenesFiltradas.length ? 'Las órdenes de este período no tienen prioridad.' : DASH_SIN_ORDENES));
}

/** Costos: por tipo de mantenimiento, repuestos/insumos/servicios y por equipo. */
function _graficasCostosDashboard(d, makeChart) {
  // ── Gráfica 3: Costos por tipo de mantenimiento ──
  makeChart('chartCostoTipo','_chartCostoTipo',{
    type: 'bar',
    data: { labels: d.tiposCosto, datasets: [{ label: 'Costo ($)', data: d.costoPorTipo,
      backgroundColor: d.tiposCosto.map(t => DASH_COLORES[t]||'#797775'), borderRadius: 6, borderSkipped: false }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ' ' + fmtCOP(ctx.raw) } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => fmtCOP(v) } } } }
  }, _sumar(d.costoPorTipo) ? '' : DASH_SIN_COSTOS);

  // ── Gráfica 4: Repuestos vs Insumos vs Servicios ──
  makeChart('chartCostoRep','_chartCostoRep',{
    type: 'pie',
    data: { labels: ['Repuestos','Insumos','Servicios'], datasets: [{ data: [d.costoRep, d.costoIns, d.costoServ],
      backgroundColor: ['#6C4A9C','#0F7A82','#B15A2E'], borderWidth: 2, borderColor: '#fff', hoverOffset: 10 }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 14, padding: 16, font: { size: 13 } } },
        tooltip: { callbacks: { label: ctx => ' ' + fmtCOP(ctx.raw) } } } }
  }, d.costoRep + d.costoIns + d.costoServ ? '' : DASH_SIN_COSTOS);

  // ── Gráfica 6: Costos por Equipo ──
  makeChart('chartCostoEquipo','_chartCostoEquipo',{
    type: 'bar',
    data: {
      labels: d.equipos.map(x => x.eq),
      datasets: [
        { label: 'Repuestos', data: d.equipos.map(x => x.rep), backgroundColor: '#6C4A9C', borderRadius: 4, borderSkipped: false },
        { label: 'Insumos',   data: d.equipos.map(x => x.ins), backgroundColor: '#0F7A82', borderRadius: 4, borderSkipped: false },
        { label: 'Servicios', data: d.equipos.map(x => x.serv), backgroundColor: '#B15A2E', borderRadius: 4, borderSkipped: false }
      ]
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 14 } },
        tooltip: { callbacks: { label: ctx => ' ' + fmtCOP(ctx.raw) } }
      },
      scales: {
        x: { stacked: true, beginAtZero: true, ticks: { callback: v => fmtCOP(v) } },
        y: { stacked: true }
      }
    }
  }, d.equipos.length ? '' : DASH_SIN_COSTOS);
}

/** Tabla detalle de gastos por equipo. */
function _pintarTablaEquiposDashboard(equipos) {
  // ── Tabla detalle por equipo ──
  const tablaDiv = document.getElementById('tablaEquipos');
  if (tablaDiv) {
    if (equipos.length === 0) {
      tablaDiv.innerHTML = '<div class="vacio-tabla">No hay gastos registrados para el período seleccionado</div>';
    } else {
      const totalGeneral = equipos.reduce((s,x) => s + x.total, 0);
      tablaDiv.innerHTML = `
        <table class="tabla-datos tabla-simple">
          <thead>
            <tr style="background:var(--brand-light);color:var(--brand)">
              <th style="padding:10px 16px;text-align:left;font-weight:600">Equipo / Activo</th>
              <th style="padding:10px 16px;text-align:right;font-weight:600">Repuestos</th>
              <th style="padding:10px 16px;text-align:right;font-weight:600">Insumos</th>
              <th style="padding:10px 16px;text-align:right;font-weight:600">Servicios</th>
              <th style="padding:10px 16px;text-align:right;font-weight:600">Total Equipo</th>
              <th style="padding:10px 16px;text-align:right;font-weight:600">% del Total</th>
            </tr>
          </thead>
          <tbody>
            ${equipos.map((x,i) => `
              <tr style="border-bottom:1px solid var(--border);background:${i%2===0?'var(--surface)':'var(--brand-light)'}">
                <td style="padding:9px 16px;font-weight:500">${esc(x.eq)}</td>
                <td style="padding:9px 16px;text-align:right">${fmtCOP(x.rep)}</td>
                <td style="padding:9px 16px;text-align:right">${fmtCOP(x.ins)}</td>
                <td style="padding:9px 16px;text-align:right">${fmtCOP(x.serv)}</td>
                <td style="padding:9px 16px;text-align:right;font-weight:700">${fmtCOP(x.total)}</td>
                <td style="padding:9px 16px;text-align:right;color:var(--text2)">${totalGeneral>0?(x.total/totalGeneral*100).toFixed(1)+'%':'—'}</td>
              </tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="background:var(--brand-fondo);color:#fff">
              <td style="padding:10px 16px;font-weight:700">TOTAL GENERAL</td>
              <td style="padding:10px 16px;text-align:right;font-weight:700">${fmtCOP(equipos.reduce((s,x)=>s+x.rep,0))}</td>
              <td style="padding:10px 16px;text-align:right;font-weight:700">${fmtCOP(equipos.reduce((s,x)=>s+x.ins,0))}</td>
              <td style="padding:10px 16px;text-align:right;font-weight:700">${fmtCOP(equipos.reduce((s,x)=>s+x.serv,0))}</td>
              <td style="padding:10px 16px;text-align:right;font-weight:700">${fmtCOP(totalGeneral)}</td>
              <td style="padding:10px 16px;text-align:right">100%</td>
            </tr>
          </tfoot>
        </table>`;
    }
  }
}

async function cargarDashboard() {
  // Los indicadores de la sede (con meta y semáforo), arriba.
  try { if (typeof _infPintarTablero === 'function') _infPintarTablero(); } catch (e) { console.warn('Indicadores:', e.message); }
  // Chart.js se pide la primera vez que hace falta (ver _cargarGraficas). Si
  // no se pudo bajar (por ejemplo, sin señal), no se dibujan gráficas — pero
  // los indicadores sí. Antes la función salía aquí mismo y el panel quedaba
  // entero en "—".
  const hayGraficas = await _cargarGraficas();
  // Los repuestos cambiados sin orden (salidas a la Hoja de Vida) también
  // son gasto del equipo. Se leen del inventario mientras pasa la espera;
  // si no se pueden leer (sin inventario, sin señal), el panel sigue con
  // las órdenes, como siempre.
  const directosPromesa = _cambiosDirectosHVD(operacionActual).catch(() => []);
  await new Promise(r => setTimeout(r, 300));

  // ── Filtro por mes/año ──
  const mesFiltro  = document.getElementById('dash_mes')?.value  || '';
  const anioFiltro = document.getElementById('dash_anio')?.value || '';

  function ordenEnPeriodo(o) {
    if (!mesFiltro && !anioFiltro) return true;
    const fecha = o.FechaCierre || o.FechaInicio || o.FechaCreacion || '';
    if (!fecha) return false;
    const d = _fechaLocalDesdeString(fecha);
    if (isNaN(d)) return false;
    const mes  = String(d.getMonth() + 1).padStart(2,'0');
    const anio = String(d.getFullYear());
    if (mesFiltro  && mes  !== mesFiltro)  return false;
    if (anioFiltro && anio !== anioFiltro) return false;
    return true;
  }

  const ordenesFiltradas = allOrdenes.filter(ordenEnPeriodo);
  const directos = (await directosPromesa).filter(c => ordenEnPeriodo({ FechaCierre: c.fecha }));
  const d = _calcularDashboard(ordenesFiltradas, directos);

  const periodoLabel = mesFiltro
    ? (document.getElementById('dash_mes').options[document.getElementById('dash_mes').selectedIndex].text +
       (anioFiltro ? ' ' + anioFiltro : ''))
    : (anioFiltro || 'Total acumulado');
  _pintarKpisDashboard(d, periodoLabel);

  const makeChart = _graficaDashboard(hayGraficas);
  _graficasOrdenesDashboard(ordenesFiltradas, makeChart);
  _graficasCostosDashboard(d, makeChart);

  // ── SOLO SERVICIOTECNICO-ANTIOQUIA: gráficas de gasto por empresa/equipo ──
  const seccionAntioquia = document.getElementById('dashAntioquiaSection');
  if (seccionAntioquia) {
    if (operacionActual === 'antioquia') {
      seccionAntioquia.style.display = '';
      renderGraficasAntioquia(ordenesFiltradas, directos);
    } else {
      seccionAntioquia.style.display = 'none';
    }
  }

  _pintarTablaEquiposDashboard(d.equipos);
}

/** Gasto por empresa y, dentro de cada una, por equipo — solo en Antioquia.
 *  Las empresas son las de la lista cargada (Equipos de las empresas) más las
 *  que aparezcan en órdenes viejas; el equipo de cada orden dice de qué
 *  empresa es ("<Empresa> · <Equipo>"). */
function renderGraficasAntioquia(ordenesFiltradas, directos = []) {
  // Si Chart.js no cargó, no se dibujan gráficas — pero el resto del panel
  // (tablas, totales) sí tiene que seguir funcionando. (cargarDashboard ya
  // lo esperó.)
  if (typeof Chart === 'undefined') return;
  function costoOrden(o) {
    let s = 0;
    (Array.isArray(o.repuestos)?o.repuestos:[]).forEach(r => { s += Number(r.cantidad||0)*Number(r.costoUnitario||r.costoUnit||0); });
    (Array.isArray(o.insumos)  ?o.insumos  :[]).forEach(i => { s += Number(i.cantidad||0)*Number(i.costoUnitario||i.costoUnit||0); });
    return s;
  }

  // Costo de las órdenes CERRADAS por equipo, igual que el resto de las
  // tarjetas y gráficas de costo.
  const costoPorEquipo = {};
  ordenesFiltradas.filter(o => o.Estado === 'Cerrada').forEach(o => {
    const eq = (o.Equipo || '').trim();
    if (!eq || !_empresaDeEquipo(eq)) return;
    costoPorEquipo[eq] = (costoPorEquipo[eq] || 0) + costoOrden(o);
  });
  // Y los repuestos cambiados sin orden (salidas a la Hoja de Vida).
  directos.forEach(c => {
    if (!_empresaDeEquipo(c.equipo)) return;
    costoPorEquipo[c.equipo] = (costoPorEquipo[c.equipo] || 0) + c.costo;
  });

  // Los equipos de cada empresa: los de la lista y los que tengan gasto
  // aunque ya no estén en ella (un equipo dado de baja sigue contando).
  const catalogo = EQUIPOS_POR_SEDE.antioquia || {};
  const equiposDe = {};
  Object.entries(catalogo).forEach(([empresa, lista]) => { equiposDe[empresa] = lista.slice(); });
  Object.keys(costoPorEquipo).forEach(eq => {
    const empresa = _empresaDeEquipo(eq);
    equiposDe[empresa] = equiposDe[empresa] || [];
    if (!equiposDe[empresa].includes(eq)) equiposDe[empresa].push(eq);
  });
  const empresas = Object.keys(equiposDe);
  const totalesPorEmpresa = empresas.map(e => equiposDe[e].reduce((s, eq) => s + (costoPorEquipo[eq] || 0), 0));

  function destroyChart(key) { if (window[key]) { window[key].destroy(); window[key] = null; } }
  function makeChart(id, key, cfg) {
    destroyChart(key);
    const ctx = document.getElementById(id);
    if (!ctx) return;
    window[key] = new Chart(ctx.getContext('2d'), cfg);
  }
  // Las gráficas de un dibujo anterior (había más empresas) se liberan.
  Object.keys(window).filter(k => k.startsWith('_chartEmpresaAntioquia_')).forEach(destroyChart);

  const opciones = () => ({
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ' ' + fmtCOP(ctx.raw) } } },
    scales: { y: { beginAtZero: true, ticks: { callback: v => fmtCOP(v) } } }
  });

  makeChart('chartGastoEmpresaGeneral','_chartGastoEmpresaGeneral',{
    type: 'bar',
    data: {
      labels: empresas,
      datasets: [{ label: 'Gasto total', data: totalesPorEmpresa,
        backgroundColor: '#1F4E79', borderRadius: 6, borderSkipped: false }]
    },
    options: opciones()
  });

  // ── Una gráfica por empresa: gasto por equipo ──
  const grid = document.getElementById('gridEmpresasAntioquia');
  if (!grid) return;
  if (!empresas.length) {
    grid.innerHTML = `<div class="cap-sub" style="padding:8px 2px">Todavía no hay empresas cargadas.${esAdmin() ? ' Cárgalas en el menú → Herramientas → Equipos de las empresas.' : ''}</div>`;
    return;
  }
  grid.innerHTML = html`${empresas.map((e, n) => html`
    <div class="card">
      <div class="card-head">${e}</div>
      <div class="card-body" style="padding:14px">
        <div style="position:relative;height:220px"><canvas id="chartEmpresaAntioquia_${n}"></canvas></div>
      </div>
    </div>`)}`;

  empresas.forEach((e, n) => {
    const equipos = equiposDe[e];
    makeChart(`chartEmpresaAntioquia_${n}`, `_chartEmpresaAntioquia_${n}`, {
      type: 'bar',
      data: {
        labels: equipos.map(_equipoSinEmpresa),
        datasets: [{ label: 'Gasto', data: equipos.map(eq => costoPorEquipo[eq] || 0),
          backgroundColor: '#0F7A82', borderRadius: 5, borderSkipped: false }]
      },
      options: opciones()
    });
  });
}

/* ══════════════════════════════════════════════
   PDF / IMPRESIÓN
══════════════════════════════════════════════ */
/** "Imprimir / PDF" del detalle: el mismo documento de la orden que se
 *  descarga desde Realizadas (con tareas, materiales, fotos y firmas), en vez
 *  de imprimir la página entera con menús y botones. Desde ahí el navegador
 *  imprime o guarda como PDF. */
function imprimirOrden() {
  if (!ordenDetalleId) return;
  descargarOrdenPDF(ordenDetalleId);
}

/** "Exportar" de Lista: descarga un archivo CSV (se abre en Excel) con las
 *  órdenes que dejan pasar los filtros. Antes abría la hoja de Google, a la
 *  que los usuarios ya no tienen acceso directo desde que todo pasa por el
 *  proxy. */
function exportarExcel() {
  const ordenes = _ordenesFiltradasLista();
  if (!ordenes.length) { alert('No hay órdenes que coincidan con los filtros para exportar.'); return; }
  _descargarCsvOrdenes(ordenes, 'ordenes_' + (OPERACIONES[operacionActual]?.nombre || operacionActual || 'sede').replace(/\W+/g, '_') + '_' + _isoLocal(new Date()) + '.csv');
}

/* ══════════════════════════════════════════════
   LIMPIAR CACHÉ LOCAL
   Muestra las órdenes guardadas solo en este equipo
   (no están en Google Sheets) y permite borrarlas
══════════════════════════════════════════════ */
async function limpiarCacheLocal() {
  const clave = LS_KEY;
  const datos = JSON.parse(localStorage.getItem(clave) || '[]');

  if (datos.length === 0) {
    alert('✅ El caché local está vacío.\nNo hay órdenes guardadas solo en este equipo.');
    return;
  }

  const elegido = await pedirDatos({
    titulo: 'Limpiar el caché local',
    texto: `Hay ${datos.length} ${datos.length === 1 ? 'orden guardada' : 'órdenes guardadas'} en este equipo. `
         + 'Las que están en Google Sheets no se borran de allá.',
    campos: [{
      nombre: 'orden', etiqueta: 'Qué borrar', tipo: 'select', requerido: true,
      opciones: [{ valor: '', texto: 'Elige una orden…' }]
        .concat(datos.map(o => ({ valor: o.NumeroOrden || '', texto: `${o.NumeroOrden || '—'} · ${o.Equipo || '—'} · ${o.Estado || '—'} — ${(o.Title || '').slice(0, 60)}` })))
        .concat([{ valor: 'TODAS', texto: `Todas las órdenes (${datos.length})` }]),
    }],
    aceptar: 'Continuar',
  });
  if (!elegido) return;
  const respuesta = elegido.orden;

  if (respuesta.trim().toUpperCase() === 'TODAS') {
    const confirmar = await confirmarAccion({
      titulo: `¿Borrar las ${datos.length} órdenes del caché local?`,
      texto: 'Las que están en Google Sheets se vuelven a cargar al recargar la página. '
           + 'Las que NO están en Sheets se pierden definitivamente.',
      aceptar: 'Borrar todas', peligro: true,
    });
    if (!confirmar) return;
    localStorage.removeItem(clave);
    allOrdenes = [];
    alert('✅ Caché local limpiado. Recargando...');
    location.reload();
    return;
  }

  const numero = respuesta.trim();
  const existe = datos.find(o => o.NumeroOrden === numero);
  if (!existe) {
    alert(`❌ No se encontró la orden "${numero}" en el caché local.\n\nVerifica el número e intenta de nuevo.`);
    return;
  }

  const confirmar = await confirmarAccion({
    titulo: `¿Borrar la orden ${existe.NumeroOrden} del caché local?`,
    texto: `Equipo: ${existe.Equipo || '—'}\n`
         + `Estado: ${existe.Estado || '—'}\n`
         + `Descripción: ${(existe.Title || '').slice(0, 80)}\n\n`
         + 'Si esta orden NO está en Google Sheets, se borra definitivamente.',
    aceptar: 'Borrar orden', peligro: true,
  });
  if (!confirmar) return;

  const filtrado = datos.filter(o => o.NumeroOrden !== numero);
  localStorage.setItem(clave, JSON.stringify(filtrado));
  allOrdenes = allOrdenes.filter(o => o.NumeroOrden !== numero);
  alert(`✅ Orden ${numero} eliminada del caché local. Recargando...`);
  location.reload();
}
