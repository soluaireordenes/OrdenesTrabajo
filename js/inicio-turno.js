// Inicio: el tablero del turno.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Lo primero que se ve al entrar a una sede: el turno, con la ventana que
// corre y cuánto va hecho, y debajo "Por hacer": lo que quedó empezado en
// este celular, los reportes que faltan, las órdenes urgentes y los avisos
// sin leer, cada uno a un toque. Los reportes y las actividades salen de la
// misma lectura que las marcas de la portada de Reportes
// (estado-reportes.js); mientras llega, lo demás ya está.

/** El trabajo principal de la sede: el turno donde hay cronograma, los
 *  reportes de hoy donde solo se hacen por día, el empalme mientras se recibe
 *  y, donde no hay nada de eso, sus órdenes. */
function _inicioTipoTurno() {
  if (_empalmeDisponible(operacionActual)) return 'empalme';
  if (CRONOGRAMA_POR_SEDE[operacionActual]) return 'turno';
  return _reportesMedidos().length || _reportesTecnicosDe(operacionActual).pestanas.length ? 'reportes' : 'ordenes';
}

/** ¿El tablero muestra reportes o actividades del turno? Donde no se miden
 *  (Zipaquirá 2) no se leen. */
function _inicioUsaReportes() { return _reportesMedidos().length > 0 || !!CRONOGRAMA_POR_SEDE[operacionActual]; }

/** Las órdenes de la sede que están por hacer. */
function _ordenesPorHacer() {
  return (Array.isArray(allOrdenes) ? allOrdenes : []).filter(o => ['Pendiente', 'Aprobada', 'En ejecución', 'Borrador'].includes(o.Estado));
}

/** Cuántas actividades del turno ya tienen respuesta (hecha o no realizada),
 *  o null si todavía no se sabe. */
function _avanceDelTurno(ctx) {
  const datos = _datosReportesVigentes();
  if (!datos?.registros) return null;
  const ids = (ctx.turno.checkpoints || []).flatMap(cp => cp.bloques.filter(b => (b.actividad[ctx.diaSemana] || '').trim()).map(b => b.id))
    .concat(datos.adicionales.filter(a => a.Fecha === ctx.fecha && a.TurnoId === ctx.turno.id).map(a => a.ActividadId));
  const conRespuesta = new Set(datos.registros.filter(r => r.Fecha === ctx.fecha).map(r => r.ActividadId));
  return { hechas: ids.filter(id => conRespuesta.has(id)).length, total: ids.length };
}

/** Lo que dice la tarjeta del turno. */
function _inicioDatosTurno() {
  const tipo = _inicioTipoTurno(), ahora = new Date();
  const hoy = `${DIAS_SEMANA_LABEL[_diaSemanaDe(ahora)]} ${fmtFecha(_isoLocal(ahora)).slice(0, 5)}`;
  if (tipo === 'empalme') return { etiqueta: 'Empalme de entrega', titulo: hoy, linea: 'Recepción de equipos, hallazgos y repuestos' };
  if (tipo === 'ordenes') {
    const n = _ordenesPorHacer().length;
    return { etiqueta: 'Órdenes de trabajo', titulo: hoy, linea: !n ? 'Todo al día' : n === 1 ? '1 orden por ejecutar' : n + ' órdenes por ejecutar' };
  }
  if (tipo === 'reportes') {
    const estados = _estadosDeReportes(), lista = estados && Object.values(estados);
    return { etiqueta: 'Reportes de hoy', titulo: hoy, linea: 'Equipos de la sala',
      avance: lista?.length ? { hechas: lista.filter(e => e.tipo === 'hecho').length, total: lista.length, unidad: 'reportes' } : null };
  }
  let ctx = null;
  try { ctx = _contextoCronogramaAhora(operacionActual, CRONOGRAMA_POR_SEDE[operacionActual]); } catch (e) { _reportarError('ventana del cronograma', e); }
  if (!ctx) return { etiqueta: 'Reporte de esta hora', titulo: hoy, linea: 'Actividades del turno y reportes de equipos' };
  const ventana = _textoVentanaTurno(ctx), avance = _avanceDelTurno(ctx);
  return { etiqueta: 'Reporte de esta hora', titulo: `${ctx.turno.nombre} · ${DIAS_SEMANA_LABEL[ctx.diaSemana]} ${fmtFecha(ctx.fecha).slice(0, 5)}`,
    linea: ventana.charAt(0).toUpperCase() + ventana.slice(1), avance: avance && { ...avance, unidad: 'actividades' } };
}

/** La tarjeta del turno lleva a su trabajo. */
function inicioAbrirTurno() {
  const tipo = _inicioTipoTurno();
  if (tipo === 'empalme') showPanel('empalme');
  else if (tipo === 'ordenes') showPanel('pendientes');
  else abrirReporteDeEstaHora();
}

/** El nombre de un reporte, como en su pestaña. */
function _inicioNombreReporte(clave) {
  const p = _pestanaFormato(clave);
  if (p) return p.label;
  const tab = _portadaPanel('cronograma').querySelector(`[data-crontab="${CSS.escape(clave)}"]`);
  return tab ? _portadaNombreTab(tab) : clave;
}

/** Abre un reporte (o la entrega de turno, que va al final de las
 *  actividades); sin nombre, la portada. */
function inicioAbrirReporte(clave) {
  showPanel('cronograma');
  if (!clave || !_portadaPanel('cronograma').classList.contains('active')) return;
  if (clave === 'entregaTurno') cronIrAEntregaTurno(); else cronMostrarSubTab(clave);
}

/** "A, B y C"; con más de tres, "A, B y 3 más". */
function _enLista(nombres) {
  const n = nombres.length > 3 ? [...nombres.slice(0, 2), `${nombres.length - 2} más`] : nombres;
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
}

/** Lo que hay que hacer, de lo más urgente a lo menos: { tono, icono,
 *  titulo, detalle, accion }. */
function _inicioPorHacer() {
  const lista = [];
  // Lo que se empezó en este celular y no se alcanzó a guardar.
  const claves = [..._reportesTecnicosDe(operacionActual).pestanas, ..._pestanasFormatosDe(operacionActual).map(p => p.key),
    ...(_entregaSalaDisponible(operacionActual) ? ['entregasala'] : []), ...(operacionActual === 'zipaquira' ? ['entregaTurno'] : [])];
  claves.forEach(clave => {
    const guardado = _borradorDe(_cronBorradorDeTab(clave));
    if (!guardado) return;
    const hora = new Date(guardado.b.t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
    lista.push({ tono: 'alerta', icono: 'nota', titulo: `${clave === 'entregaTurno' ? 'Entrega de turno' : _inicioNombreReporte(clave)} sin terminar`,
      detalle: `Falta guardarlo. Quedó aquí a las ${hora}`, accion: `inicioAbrirReporte('${clave}')` });
  });
  // Los reportes: primero los de la ventana que está abierta.
  const estados = _estadosDeReportes() || {};
  const conCuenta = ([clave, e]) => { const c = e.texto.match(/\d+ de \d+/); return _inicioNombreReporte(clave) + (c ? ` (${c[0]})`.replace(/ /g, '\u00a0') : ''); };
  const deTipo = tipo => Object.entries(estados).filter(([, e]) => e.tipo === tipo);
  const abrir = grupo => `inicioAbrirReporte('${grupo.length === 1 ? grupo[0][0] : ''}')`;
  const ahora = deTipo('falta'), hoy = deTipo('pendiente');
  if (ahora.length) {
    const cierre = new Date(); cierre.setHours(cierre.getHours() + 1, 0, 0, 0);
    lista.push({ tono: 'peligro', icono: 'reloj', titulo: ahora.length === 1 ? 'Falta 1 reporte en esta ventana' : `Faltan ${ahora.length} reportes en esta ventana`,
      detalle: `${_enLista(ahora.map(conCuenta))}. Hasta las ${cierre.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}`, accion: abrir(ahora) });
  }
  const urgentes = _ordenesPorHacer().filter(o => o.Prioridad === 'Urgente');
  if (urgentes.length) {
    const o = urgentes[0], una = urgentes.length === 1;
    lista.push({ tono: 'peligro', icono: 'alerta', titulo: una ? '1 orden urgente sin cerrar' : `${urgentes.length} órdenes urgentes sin cerrar`,
      detalle: una ? [o.NumeroOrden, o.Title || o.Equipo].filter(Boolean).join(' · ') : _enLista(urgentes.map(x => x.Equipo || x.NumeroOrden).filter((x, i, a) => x && a.indexOf(x) === i)),
      accion: una ? `verDetalle(${JSON.stringify(String(o.id))})` : "showPanel('pendientes')" });
  }
  if (hoy.length) {
    lista.push({ tono: 'alerta', icono: 'lista', titulo: hoy.length === 1 ? '1 reporte por hacer hoy' : `${hoy.length} reportes por hacer hoy`,
      detalle: _enLista(hoy.map(conCuenta)), accion: abrir(hoy) });
  }
  if (_notifBadgeEstado.visible) {
    const n = _notifBadgeEstado.texto;
    lista.push({ tono: 'info', icono: 'campana', titulo: n === '1' ? '1 notificación sin leer' : `${n} notificaciones sin leer`, detalle: '', accion: 'toggleDropdownNotificaciones()' });
  }
  return lista;
}

/** Pinta la tarjeta del turno y "Por hacer" con lo que se sabe ahora. */
function _inicioPintarTablero() {
  const d = _inicioDatosTurno();
  document.querySelector('#accesoReporteBtn .inicio-turno-datos').innerHTML = String(html`<span class="acceso-titulo">${d.etiqueta}</span>
    <span class="portada-hero-titulo">${d.titulo}</span><span class="portada-hero-linea" id="accesoReporte">${d.linea}</span>
    ${d.avance?.total ? html`<span class="portada-hero-avance"><span class="portada-hero-barra"><span></span></span><span>${d.avance.hechas} de ${d.avance.total} ${d.avance.unidad}</span></span>` : ''}`);
  const barra = document.querySelector('#accesoReporteBtn .portada-hero-barra > span');
  if (barra) barra.style.width = Math.round(d.avance.hechas / d.avance.total * 100) + '%';
  const lista = _inicioPorHacer();
  const llegando = !!_estadoReportesEnVuelo && _inicioUsaReportes() && !_estadosDeReportes();
  // Si no se pudo leer cómo van los reportes, no se dice que todo está al día.
  const sinDatos = _reportesMedidos().length > 0 && !_estadosDeReportes();
  const filas = lista.map(x => html`<button type="button" class="por-hacer" data-tono="${x.tono}" data-onclick="${x.accion}">
      <span class="por-hacer-icono">${html.crudo(_icono(x.icono))}</span><span class="acceso-texto"><span class="por-hacer-titulo">${x.titulo}</span>${x.detalle ? html`<span class="acceso-detalle">${x.detalle}</span>` : ''}</span></button>`);
  if (llegando) filas.push(html`<div class="por-hacer cargando" role="status">Mirando qué reportes faltan…</div>`);
  else if (!lista.length) {
    filas.push(html`<div class="por-hacer" data-tono="${sinDatos ? '' : 'ok'}"><span class="por-hacer-icono">${html.crudo(_icono(sinDatos ? 'info' : 'ok'))}</span>
      <span class="acceso-texto"><span class="por-hacer-titulo">${sinDatos ? 'Sin órdenes urgentes ni avisos' : 'Nada urgente por hacer'}</span>
      <span class="acceso-detalle">${sinDatos ? 'No se pudo revisar cómo van los reportes. Se vuelve a intentar solo.' : _reportesMedidos().length ? 'Los reportes de esta hora y las órdenes urgentes están al día.' : 'Sin órdenes urgentes ni avisos sin leer.'}</span></span></div>`);
  }
  document.getElementById('porHacerLista').innerHTML = String(html`${filas}`);
}

/** El tablero de Inicio, solo con una sede abierta. Se pone al día cada
 *  minuto mientras se está viendo. */
let _inicioReloj = null;
function renderTableroInicio() {
  const tablero = document.getElementById('inicioTablero');
  if (!tablero) return;
  document.getElementById('panel-inicio').classList.toggle('con-sede', !!operacionAutenticada);
  if (!operacionAutenticada) return;
  if (_inicioUsaReportes()) _leerEstadoReportes().then(trajo => { if (trajo || !_estadosDeReportes()) _inicioPintarTablero(); });
  _inicioPintarTablero();
  if (!_inicioReloj) {
    _inicioReloj = setInterval(() => {
      if (!document.hidden && document.getElementById('panel-inicio').classList.contains('active')) renderTableroInicio();
    }, 60000);
  }
}
