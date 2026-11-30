// Entrega de turno y observaciones por operario.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   MÓDULO: ENTREGA DE TURNO
   Reporte que el operario llena al entregar su turno con el estado de
   la operación (compresores, indicadores, dry cooler, bypass) más
   novedades libres. Se guarda una fila por entrega (nunca se sobrescribe),
   con historial consultable y descarga individual en PDF — mismo patrón
   de "borrado lógico" (Estado='Eliminada') que Novedades.
══════════════════════════════════════════════ */
let allEntregasTurno = [];

/** Agrupa todas las entregas de turno por fecha y luego por turno (puede
 *  haber más de una entrega para el mismo turno/fecha) — la usa el informe
 *  PDF del Cronograma para mostrar la entrega junto con las actividades
 *  de ese turno/fecha, ya que quien entrega el turno es quien marca las
 *  actividades realizadas. */
async function _leerTodasEntregasTurnoAgrupadas() {
  await asegurarHoja(SH.entregaTurno, ENTREGA_TURNO_COLS);
  const filas = await leerHojaGenericaCacheada(SH.entregaTurno);
  const porFecha = {};
  filas.filter(f => f.Estado !== 'Eliminada' && f.Fecha && f.TurnoId).forEach(f => {
    if (!porFecha[f.Fecha]) porFecha[f.Fecha] = {};
    if (!porFecha[f.Fecha][f.TurnoId]) porFecha[f.Fecha][f.TurnoId] = [];
    porFecha[f.Fecha][f.TurnoId].push(f);
  });
  return porFecha;
}

function _siguienteCodigoEntregaTurno() {
  return _codigoConsecutivoUnico('ET', allEntregasTurno, 3);
}

/** Arma los campos de equipos/indicadores agrupados igual que el reporte
 *  de referencia (Compresores de Alta, de Baja, Emergencias, Decorado,
 *  Dry Cooler, Bypass) — un input de texto libre por equipo. */
function _htmlCamposEquiposEntregaTurno(existente) {
  const grupos = [];
  ENTREGA_TURNO_CAMPOS.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div style="font-weight:700;color:var(--brand);margin-bottom:8px;font-size:13px">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field"><label for="et_${c.id}">${esc(c.label)}</label><input id="et_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}"></div>`).join('')}
      </div>
    </div>`).join('');
}

/** Se llama al abrir la sub-pestaña "Entrega de Turno" */
async function inicializarEntregaTurno() {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const ctx = _contextoCronogramaAhora(operacionActual);

  // El formulario siempre se sincroniza con el turno real de AHORA (igual
  // que el checklist de actividades) — así, si ya pasó a otro turno desde
  // la última vez que se abrió, no quedan mezclados fecha/turno/campos del
  // turno anterior con el nuevo.
  const selTurno = document.getElementById('et_turno');
  if (selTurno && cfg) {
    selTurno.innerHTML = cfg.turnos.map(t => `<option value="${esc(t.id)}">${esc(t.nombre)} (${esc(t.horaInicio)}–${esc(t.horaFin)})</option>`).join('');
    if (ctx) selTurno.value = ctx.turno.id;
  }
  const fechaEl = document.getElementById('et_fecha');
  if (fechaEl) fechaEl.value = ctx ? ctx.fecha : _isoLocal(new Date());
  const entregadoPorEl = document.getElementById('et_entregadoPor');
  if (entregadoPorEl) entregadoPorEl.value = currentUser?.name || '';
  const recibidoPorEl = document.getElementById('et_recibidoPor');
  if (recibidoPorEl) recibidoPorEl.value = '';
  const novedadesEl = document.getElementById('et_novedadesTurno');
  if (novedadesEl) novedadesEl.value = '';

  document.getElementById('et_camposEquipos').innerHTML = _htmlCamposEquiposEntregaTurno(null);

  const wrap = document.getElementById('et_tablaWrap');
  wrap.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text3)">Cargando entregas...</div>';
  try {
    await asegurarHoja(SH.entregaTurno, ENTREGA_TURNO_COLS);
    const filas = await _leerHojaGenerica(SH.entregaTurno);
    allEntregasTurno = filas
      .filter(f => f.Estado !== 'Eliminada')
      .sort((a, b) => (b.Fecha || '').localeCompare(a.Fecha || '') || (b.FechaRegistro || '').localeCompare(a.FechaRegistro || ''));
    renderTablaEntregasTurno();
  } catch (e) {
    wrap.innerHTML = `<div style="padding:24px;text-align:center;color:var(--danger)">Error al cargar: ${esc(e.message)}</div>`;
  }
}

const _ENTREGAS_LIMITE_DEFECTO = 5;

function renderTablaEntregasTurno() {
  const wrap = document.getElementById('et_tablaWrap');
  if (!allEntregasTurno.length) {
    wrap.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text3)">Todavía no hay entregas de turno registradas.</div>';
    return;
  }
  // Filtro por fecha: sin filtro se muestran solo las 5 últimas; con filtro se
  // muestran todas las del rango (así las anteriores quedan accesibles sin
  // llenar la pantalla todo el tiempo).
  const desde = document.getElementById('et_filtroDesde')?.value || '';
  const hasta = document.getElementById('et_filtroHasta')?.value || '';
  const hayFiltro = !!(desde || hasta);
  let lista = allEntregasTurno;
  if (hayFiltro) {
    lista = allEntregasTurno.filter(e => {
      const f = e.Fecha || '';
      if (desde && f < desde) return false;
      if (hasta && f > hasta) return false;
      return true;
    });
  }
  if (!lista.length) {
    wrap.innerHTML = _estadoVacio({ icono: 'calendario', titulo: 'No hay entregas de turno en esas fechas', detalle: 'Cambia el rango de fechas para ver otras.' });
    return;
  }
  const mostradas = hayFiltro ? lista : lista.slice(0, _ENTREGAS_LIMITE_DEFECTO);
  const aviso = hayFiltro
    ? `${mostradas.length} entrega(s) en el rango seleccionado.`
    : (allEntregasTurno.length > _ENTREGAS_LIMITE_DEFECTO
        ? `Mostrando las ${_ENTREGAS_LIMITE_DEFECTO} últimas de ${allEntregasTurno.length}. Usa el filtro de fechas para ver las anteriores.`
        : `${allEntregasTurno.length} entrega(s) registrada(s).`);
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const iconoVer = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const iconoPdf = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
  const iconoEliminar = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  let htmlTexto = `<div style="padding:8px 14px;font-size:12px;color:var(--text3)">${esc(aviso)}</div>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Código</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Fecha</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Turno</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Entregado por</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Recibido por</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)"></th>
    </tr></thead><tbody>`;
  mostradas.forEach(e => {
    const turno = cfg?.turnos.find(t => t.id === e.TurnoId);
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;font-family:'Courier New',monospace;font-weight:700;color:var(--brand)">${esc(e.Codigo)}</td>
      <td style="padding:7px 10px">${esc(fmtFecha(e.Fecha))}</td>
      <td style="padding:7px 10px">${esc(turno?.nombre || e.TurnoNombre)}</td>
      <td style="padding:7px 10px">${esc(e.EntregadoPor)}</td>
      <td style="padding:7px 10px">${esc(e.RecibidoPor)}</td>
      <td style="padding:7px 10px;text-align:center;white-space:nowrap">
        <button aria-label="Ver ${esc(e.Codigo)}" title="Ver" class="btn btn-ghost btn-sm" data-onclick="verEntregaTurno(${_jsArg(e.Codigo)})">${iconoVer}</button>
        <button aria-label="PDF de ${esc(e.Codigo)}" title="Descargar PDF" class="btn btn-ghost btn-sm" data-onclick="exportarEntregaTurnoPDF(${_jsArg(e.Codigo)})">${iconoPdf}</button>
        <button aria-label="Eliminar ${esc(e.Codigo)}" title="Eliminar" class="btn btn-ghost btn-sm solo-admin" data-onclick="eliminarEntregaTurno(${_jsArg(e.Codigo)})" style="color:var(--danger)">${iconoEliminar}</button>
      </td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

/* ══════════════════════════════════════════════
   OBSERVACIONES POR OPERARIO — Zipaquirá y Perú
   (SEDES_OBSERVACIONES_TURNO).
   Llamados de atención (Amarilla/Roja) con fecha,
   hora, operario y observación; se lleva el conteo
   de cuántas lleva cada uno.
══════════════════════════════════════════════ */
let allObservacionesOperarios = [];

function _siguienteCodigoObservacion() {
  return _codigoConsecutivoUnico('OBS', allObservacionesOperarios, 3);
}

async function inicializarObservacionesOperarios() {
  if (!esAdmin()) return;
  await _pintarOperariosPlanta();
  const ahora = new Date();
  const fechaEl = document.getElementById('obs_fecha');
  if (fechaEl) fechaEl.value = _isoLocal(ahora);
  const horaEl = document.getElementById('obs_hora');
  if (horaEl) horaEl.value = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
  const tipoEl = document.getElementById('obs_tipo');
  if (tipoEl) tipoEl.value = '';
  const textoEl = document.getElementById('obs_texto');
  if (textoEl) textoEl.value = '';
  const msgEl = document.getElementById('obs_msg');
  if (msgEl) msgEl.textContent = '';

  const conteoWrap = document.getElementById('obs_conteoWrap');
  const historialWrap = document.getElementById('obs_historialWrap');
  if (conteoWrap) conteoWrap.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text3)">Cargando observaciones...</div>';
  try {
    await asegurarHoja(SH.observacionesOperarios, OBSERVACIONES_OPERARIOS_COLS);
    const filas = await _leerHojaGenerica(SH.observacionesOperarios);
    allObservacionesOperarios = filas
      .sort((a, b) => (b.Fecha || '').localeCompare(a.Fecha || '') || (b.Hora || '').localeCompare(a.Hora || ''));
    _poblarFiltroAnioObservaciones();
    renderConteoObservaciones();
    renderHistorialObservaciones();
  } catch (e) {
    const err = `<div style="padding:24px;text-align:center;color:var(--danger)">Error al cargar: ${esc(e.message)}</div>`;
    if (conteoWrap) conteoWrap.innerHTML = err;
    if (historialWrap) historialWrap.innerHTML = '';
  }
}

/** Llena el desplegable de "Año" con los años que realmente tienen
 *  observaciones registradas, más el año actual (aunque todavía no tenga
 *  ninguna, para poder filtrarlo desde ya) — conserva la selección previa
 *  si sigue siendo una opción válida. */
function _poblarFiltroAnioObservaciones() {
  const sel = document.getElementById('obs_filtroAnio');
  if (!sel) return;
  const anioActual = String(new Date().getFullYear());
  const anios = new Set([anioActual]);
  allObservacionesOperarios.forEach(o => { if (o.Fecha) anios.add(o.Fecha.slice(0, 4)); });
  const anteriorSeleccion = sel.value;
  sel.innerHTML = '<option value="">Todos los años</option>' +
    Array.from(anios).sort((a, b) => b.localeCompare(a)).map(a => `<option value="${a}">${a}</option>`).join('');
  if (Array.from(sel.options).some(o => o.value === anteriorSeleccion)) sel.value = anteriorSeleccion;
}

/** Vuelve a pintar el conteo y el historial con el filtro de mes/año
 *  actualmente seleccionado — se llama al cambiar cualquiera de los dos
 *  desplegables. */
function aplicarFiltroObservaciones() {
  renderConteoObservaciones();
  renderHistorialObservaciones();
}

/** Aplica el filtro de mes/año (si hay alguno seleccionado) sobre
 *  allObservacionesOperarios — la usan tanto el conteo como el historial,
 *  así los dos siempre muestran el mismo periodo. */
function _observacionesFiltradas() {
  const mes = document.getElementById('obs_filtroMes')?.value || '';
  const anio = document.getElementById('obs_filtroAnio')?.value || '';
  return allObservacionesOperarios.filter(o => {
    if (!o.Fecha) return false;
    if (anio && o.Fecha.slice(0, 4) !== anio) return false;
    if (mes && o.Fecha.slice(5, 7) !== mes) return false;
    return true;
  });
}

/** Tabla con el total de Amarillas/Rojas por cada operario de la lista
 *  (aparecen todos, incluso con 0, para ver de un vistazo quién no tiene
 *  ninguna) y por quien ya no está en ella pero tiene observaciones en el
 *  periodo — ordenados de más a menos observaciones en total, dentro del
 *  periodo filtrado por mes/año. */
function renderConteoObservaciones() {
  const wrap = document.getElementById('obs_conteoWrap');
  if (!wrap) return;
  const filtradas = _observacionesFiltradas();
  const nombres = Array.from(new Set([...operariosPlantaActivos(), ...filtradas.map(o => o.Operario).filter(Boolean)]));
  const conteo = nombres.map(nombre => {
    const propias = filtradas.filter(o => o.Operario === nombre);
    const amarillas = propias.filter(o => o.Tipo === 'Amarilla').length;
    const rojas = propias.filter(o => o.Tipo === 'Roja').length;
    return { nombre, amarillas, rojas, total: amarillas + rojas };
  }).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));

  let htmlTexto = `<table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Operario</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)"><span class="punto-estado alerta"></span> Amarillas</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)"><span class="punto-estado peligro"></span> Rojas</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Total</th>
    </tr></thead><tbody>`;
  conteo.forEach(c => {
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px">${esc(c.nombre)}</td>
      <td style="padding:7px 10px;text-align:center;color:var(--estado-alerta-tx);font-weight:700">${c.amarillas}</td>
      <td style="padding:7px 10px;text-align:center;color:var(--danger);font-weight:700">${c.rojas}</td>
      <td style="padding:7px 10px;text-align:center;font-weight:800">${c.total}</td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

function renderHistorialObservaciones() {
  const wrap = document.getElementById('obs_historialWrap');
  if (!wrap) return;
  const filtradas = _observacionesFiltradas();
  if (!filtradas.length) {
    wrap.innerHTML = allObservacionesOperarios.length
      ? _estadoVacio({ icono: 'calendario', titulo: 'No hay observaciones en ese periodo', detalle: 'Cambia el mes o el año de arriba.' })
      : _estadoVacio({ icono: 'listo', titulo: 'Todavía no hay observaciones registradas' });
    return;
  }
  let htmlTexto = `<table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Fecha</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Hora</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Operario</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Tipo</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Observación</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Registrado por</th>
    </tr></thead><tbody>`;
  filtradas.forEach(o => {
    const badge = o.Tipo === 'Roja'
      ? '<span style="background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);font-weight:700;padding:2px 8px;border-radius:999px;font-size:11px"><span class="punto-estado peligro"></span> Roja</span>'
      : '<span style="background:var(--estado-alerta-bg);color:var(--estado-alerta-tx);font-weight:700;padding:2px 8px;border-radius:999px;font-size:11px"><span class="punto-estado alerta"></span> Amarilla</span>';
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px">${esc(fmtFecha(o.Fecha))}</td>
      <td style="padding:7px 10px">${esc(o.Hora)}</td>
      <td style="padding:7px 10px">${esc(o.Operario)}</td>
      <td style="padding:7px 10px;text-align:center">${badge}</td>
      <td style="padding:7px 10px">${esc(o.Observacion)}</td>
      <td style="padding:7px 10px">${esc(o.RegistradoPor)}</td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

/** Nombre escrito de una sola forma, sin espacios de más. */
function _normalizarNombreOperario(n) {
  return String(n || '').replace(/\s+/g, ' ').trim();
}

/** Filas de la pestaña OperariosPlanta. La primera vez que se usa en una
 *  sede la pestaña no existe: se crea y se llena con los nombres que ya
 *  aparecen en los registros, para que la lista no arranque vacía. */
async function cargarOperariosPlanta(forzar) {
  // Lo leído es de una sede: al cambiar de sede se vuelve a leer (antes se
  // quedaba la lista de la sede anterior hasta recargar la app).
  if (_operariosPlanta && !forzar && _operariosPlantaLibro === GOOGLE_CONFIG.spreadsheetId) return _operariosPlanta;
  if (!_operariosPlantaEnVuelo) {
    _operariosPlantaEnVuelo = (async () => {
      const cols = await asegurarHoja(SH.operariosPlanta, OPERARIOS_PLANTA_COLS);
      let filas = await _leerHojaGenerica(SH.operariosPlanta);
      if (!filas.length) {
        const nombres = await _nombresOperariosEnRegistros();
        if (nombres.length) {
          await appendHoja(SH.operariosPlanta, nombres.map(n => cols.map(c => c === 'Nombre' ? n : c === 'Activo' ? 'SI' : '')));
          filas = await _leerHojaGenerica(SH.operariosPlanta);
        }
      }
      try { filas = await _ajustarOperariosPlanta(cols, filas); }
      catch (e) { console.warn('No se pudo ajustar la lista de operarios:', e.message); }
      _operariosPlanta = filas;
      _operariosPlantaLibro = GOOGLE_CONFIG.spreadsheetId;
      return filas;
    })().finally(() => { _operariosPlantaEnVuelo = null; });
  }
  return _operariosPlantaEnVuelo;
}

/** Nombre para comparar: sin espacios de más, minúsculas y sin tildes
 *  ("Carlos Pena" es el mismo que "Carlos Peña"). */
function _claveNombreOperario(n) {
  return _normalizarNombreOperario(n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Aplica, una sola vez, las altas y bajas de AJUSTES_OPERARIOS_PLANTA de
 *  la sede. Primero activa y desactiva; lo último es agregar a los que
 *  faltan, que es lo que marca el ajuste como hecho: si algo falla antes,
 *  se vuelve a intentar la próxima vez que se abra la lista. */
async function _ajustarOperariosPlanta(cols, filas) {
  const ajuste = AJUSTES_OPERARIOS_PLANTA[operacionActual];
  if (!ajuste) return filas;
  const filasDe = nombre => filas.filter(f => _claveNombreOperario(f.Nombre) === _claveNombreOperario(nombre));
  const faltan = ajuste.entran.filter(n => !filasDe(n).length);
  if (!faltan.length) return filas;
  const inactivo = f => /^(no|inactivo|false|0)$/i.test(String(f.Activo || '').trim());
  // Los que salen, aunque en la hoja tengan un apellido más ("Sebastián Rodríguez Gómez").
  const sale = f => ajuste.salen.some(n => { const k = _claveNombreOperario(f.Nombre), s = _claveNombreOperario(n); return k === s || k.startsWith(s + ' '); });
  const letra = numToCol(cols.indexOf('Activo'));
  const cambios = [
    ...ajuste.entran.flatMap(n => filasDe(n).filter(inactivo)).map(f => [f, 'SI']),
    ...filas.filter(f => !inactivo(f) && sale(f)).map(f => [f, 'NO']),
  ];
  for (const [f, valor] of cambios) await sheetsRequest('UPDATE', SH.operariosPlanta + '!' + letra + f._row, [[valor]]);
  await appendHoja(SH.operariosPlanta, faltan.map(n => cols.map(c => c === 'Nombre' ? n : c === 'Activo' ? 'SI' : '')));
  _invalidarCacheHoja(SH.operariosPlanta);
  return _leerHojaGenerica(SH.operariosPlanta);
}

/** Quién ya aparece en los registros: los que realizaron actividades del
 *  cronograma y, si entra un admin, a quién se le hizo una observación.
 *  Solo sirve para llenar la lista la primera vez. */
async function _nombresOperariosEnRegistros() {
  const nombres = new Map();
  const sumar = n => {
    n = _normalizarNombreOperario(n);
    if (n && !nombres.has(n.toLowerCase())) nombres.set(n.toLowerCase(), n);
  };
  try {
    (await _leerHojaGenerica(SH.cronogramaRegistros)).forEach(f => String(f.OperariosRealizaron || '').split(',').forEach(sumar));
  } catch (e) { _reportarError('nombres de operarios del cronograma', e); }
  if (esAdmin()) {
    try { (await _leerHojaGenerica(SH.observacionesOperarios)).forEach(f => sumar(f.Operario)); } catch (e) { _reportarError('nombres de operarios de las observaciones', e); }
  }
  return Array.from(nombres.values()).sort((a, b) => a.localeCompare(b, 'es'));
}

/** Nombres de los operarios activos, sin repetidos y en orden alfabético. */
function operariosPlantaActivos() {
  const vistos = new Set();
  return (_operariosPlanta || [])
    .filter(f => !/^(no|inactivo|false|0)$/i.test(String(f.Activo || '').trim()))
    .map(f => _normalizarNombreOperario(f.Nombre))
    .filter(n => {
      if (!n || vistos.has(n.toLowerCase())) return false;
      vistos.add(n.toLowerCase());
      return true;
    })
    .sort((a, b) => a.localeCompare(b, 'es'));
}

/** Pinta la lista de operarios (para editarla) y el desplegable del
 *  formulario de observaciones. */
async function _pintarOperariosPlanta() {
  const lista = document.getElementById('opPlanta_lista');
  const sel = document.getElementById('obs_operario');
  try {
    await cargarOperariosPlanta();
  } catch (e) {
    if (lista) lista.innerHTML = `<div style="font-size:12px;color:var(--danger)">No se pudo cargar la lista: ${esc(e.message)}</div>`;
    return;
  }
  const nombres = operariosPlantaActivos();
  if (sel) {
    const anterior = sel.value;
    sel.innerHTML = '<option value="">Seleccionar operario...</option>' +
      nombres.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
    if (nombres.includes(anterior)) sel.value = anterior;
  }
  if (lista) {
    lista.innerHTML = nombres.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px">${nombres.map(n => `<span style="display:inline-flex;align-items:center;gap:4px;border:1px solid var(--border);border-radius:12px;padding:3px 4px 3px 10px;font-size:13px;background:var(--surface2)">${esc(n)}<button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;color:var(--danger)" title="Quitar de la lista" aria-label="Quitar a ${esc(n)} de la lista" data-onclick="quitarOperarioPlanta(${_jsArg(n)})">✕</button></span>`).join('')}</div>`
      : '<div style="font-size:12px;color:var(--text3)">La lista está vacía. Agrega a los operarios de planta.</div>';
  }
}

/** Activa o desactiva a un operario. Quitarlo no borra la fila (ni sus
 *  registros): queda con Activo = NO y deja de salir en las listas. */
async function _marcarOperarioPlanta(nombre, activo) {
  const cols = await asegurarHoja(SH.operariosPlanta, OPERARIOS_PLANTA_COLS);
  const filas = await cargarOperariosPlanta(true);
  const propias = filas.filter(f => _normalizarNombreOperario(f.Nombre).toLowerCase() === nombre.toLowerCase());
  if (!propias.length) {
    if (activo) await appendHoja(SH.operariosPlanta, [cols.map(c => c === 'Nombre' ? nombre : c === 'Activo' ? 'SI' : '')]);
  } else {
    const letra = numToCol(cols.indexOf('Activo'));
    const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
    const resp = await fetch(base + '/values:batchUpdate', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: propias.map(f => ({ range: SH.operariosPlanta + '!' + letra + f._row, values: [[activo ? 'SI' : 'NO']] })),
      }),
    });
    if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
    if (!resp.ok) throw new Error('No se pudo actualizar la lista (HTTP ' + resp.status + ')');
  }
  _invalidarCacheHoja(SH.operariosPlanta);
  await cargarOperariosPlanta(true);
}

async function agregarOperarioPlanta() {
  if (!esAdmin()) return;
  const input = document.getElementById('opPlanta_nombre');
  const msg = document.getElementById('opPlanta_msg');
  const nombre = _normalizarNombreOperario(input.value);
  if (!nombre) { msg.style.color = 'var(--danger)'; msg.textContent = 'Escribe el nombre del operario.'; return; }
  if (operariosPlantaActivos().some(n => n.toLowerCase() === nombre.toLowerCase())) {
    msg.style.color = 'var(--danger)'; msg.textContent = nombre + ' ya está en la lista.'; return;
  }
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  try {
    await _marcarOperarioPlanta(nombre, true);
    input.value = '';
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = nombre + ' quedó en la lista.';
    await _pintarOperariosPlanta();
    renderConteoObservaciones();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo agregar: ' + e.message;
  }
}

async function quitarOperarioPlanta(nombre) {
  if (!esAdmin()) return;
  if (!(await confirmarAccion({ titulo: '¿Quitar a ' + nombre + ' de la lista de operarios?', texto: 'Sus registros y observaciones no se borran.', aceptar: 'Quitar de la lista' }))) return;
  const msg = document.getElementById('opPlanta_msg');
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  try {
    await _marcarOperarioPlanta(nombre, false);
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = nombre + ' ya no sale en la lista.';
    await _pintarOperariosPlanta();
    renderConteoObservaciones();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo quitar: ' + e.message;
  }
}

async function guardarObservacionOperario() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar llamados de atención.'); return; }
  const fecha = document.getElementById('obs_fecha').value;
  const hora = document.getElementById('obs_hora').value;
  const operario = document.getElementById('obs_operario').value;
  const tipo = document.getElementById('obs_tipo').value;
  const texto = document.getElementById('obs_texto').value.trim();
  const msg = document.getElementById('obs_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde

  if (!fecha || !hora || !operario || !tipo || !texto) {
    msg.textContent = 'Completa todos los campos: fecha, hora, operario, tipo y observación.';
    return;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  try {
    const cols = await asegurarHoja(SH.observacionesOperarios, OBSERVACIONES_OPERARIOS_COLS);
    const codigo = _siguienteCodigoObservacion();
    await appendHoja(SH.observacionesOperarios, [_filaSegunEncabezados(cols, {
      Codigo: codigo, Fecha: fecha, Hora: hora, Operario: operario, Tipo: tipo, Observacion: texto,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(),
    })]);
    _invalidarCacheHoja(SH.observacionesOperarios);
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = 'Observación guardada correctamente.';
    await inicializarObservacionesOperarios();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar: ' + e.message;
  }
}
