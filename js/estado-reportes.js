// Reportes: cuáles ya están hechos y cuáles faltan.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// En la portada, cada reporte técnico dice cómo va: "Falta ahora" o "Va 2 de
// 7" mientras su ventana está abierta; cómo quedó la última cuando se cerró
// (ya no se puede guardar); "Falta hoy" si es uno por día y "Toca el lunes"
// si es semanal. Se mide con las mismas reglas del cumplimiento del
// Dashboard (_renderCumplimientoReporteTecnico) y solo en las sedes que lo
// llevan. De cada hoja se leen cuatro columnas de las últimas filas, todas en
// una petición; mientras llegan, la portada ya se puede usar. Inicio usa la
// misma lectura (inicio-turno.js), que trae también las actividades del turno.

const ESTADO_REPORTES_FILAS = 300;             // siete días de los compresores, a 42 reportes por día
const ESTADO_REPORTES_RELEER_MS = 3 * 60000;   // con la portada a la vista
const ESTADO_REPORTES_VENCE_MS = 10 * 60000;   // sin poder releer, más viejo que esto ya no se muestra

/** Lo último que se leyó: { sede, t, releer, filas: { hoja: [{ Fecha, Hora,
 *  Equipo }] }, registros, adicionales }. Los dos últimos, solo en las sedes
 *  con cronograma: las actividades con respuesta y las que se agregaron. */
let _estadoReportes = null;
let _estadoReportesEnVuelo = null;
let _estadoReportesFallo = 0;
let _estadoReportesCambios = 0; // cuántas veces se guardó, corrigió o borró un reporte

/** Los reportes de la sede a los que se les mide el cumplimiento. */
function _reportesMedidos(sede = operacionActual) {
  const cfg = _reportesTecnicosDe(sede);
  if (!cfg.cumplimiento) return [];
  return Object.entries(CUMPLIMIENTO_REPORTES_TECNICOS).filter(([clave]) => cfg.pestanas.includes(clave))
    .map(([clave, c]) => ({ clave, hoja: c.hoja(), equipo: c.equipo, horas: cfg.conHora ? c.horas() : null }))
    .concat(_pestanasFormatosDe(sede).filter(p => !_pestanaSinFormulario(p, sede))
      .map(p => ({ clave: p.key, hoja: p.hoja, equipo: 'Equipo', horas: null, semanal: p.semanal })));
}

/** La franja más reciente que ya empezó: "10:00 a.m." a las 11, y a la 1 de
 *  la mañana la de las 10 p.m. del día anterior. */
function _ultimaFranja(horas, ahora) {
  return horas.map(hora => {
    const [h, m] = HORA_REPORTE_A_24H[hora].split(':').map(Number);
    const inicio = new Date(ahora); inicio.setHours(h, m, 0, 0);
    if (inicio > ahora) inicio.setDate(inicio.getDate() - 1);
    return { hora, inicio };
  }).sort((a, b) => b.inicio - a.inicio)[0];
}

/** Cómo va un reporte: { tipo, texto }. tipo: 'falta' (hay que hacerlo ya),
 *  'pendiente' (hoy o esta semana), 'hecho', 'paso' (su ventana se cerró) o
 *  'luego'. Los equipos que se esperan son los que tienen algún reporte en
 *  los últimos siete días: uno fuera de servicio no cuenta como faltante. */
function _estadoDeReporte(r, filas, ahora = new Date()) {
  const hoy = _isoLocal(ahora), desde = _sumarDiasIso(hoy, -6);
  const equiposDe = lista => new Set(lista.map(f => f.Equipo || '')).size;
  const total = Math.max(1, r.equipo ? equiposDe(filas.filter(f => f.Fecha >= desde && f.Fecha <= hoy)) : 1);
  const cuantos = cumple => { const lista = filas.filter(cumple); return r.equipo ? equiposDe(lista) : Math.min(1, lista.length); };
  if (r.horas) {
    const { hora, inicio } = _ultimaFranja(r.horas, ahora), fecha = _isoLocal(inicio), corta = hora.replace(':00', '');
    const n = cuantos(f => f.Fecha === fecha && f.Hora === hora);
    if (n >= total) return { tipo: 'hecho', texto: 'Hecho ' + corta };
    if (ahora - inicio < 3600000) return { tipo: 'falta', texto: n ? `Va ${n} de ${total}` : 'Falta ahora' };
    return { tipo: 'paso', texto: n ? `${corta} · ${n} de ${total}` : 'Faltó ' + corta };
  }
  if (r.semanal) {
    const lunes = _lunesDe(hoy);
    const ultima = filas.map(f => f.Fecha).filter(f => f >= lunes && f <= hoy).sort().pop();
    if (ultima) return { tipo: 'hecho', texto: 'Hecho ' + fmtFecha(ultima).slice(0, 5) };
    if (lunes < r.semanal.desde) return { tipo: 'luego', texto: 'Toca el lunes' };
    return { tipo: 'pendiente', texto: hoy === lunes ? 'Toca hoy' : 'Falta del lunes' };
  }
  const n = cuantos(f => f.Fecha === hoy);
  if (n >= total) return { tipo: 'hecho', texto: 'Hecho hoy' };
  return { tipo: 'pendiente', texto: n ? `Hoy ${n} de ${total}` : 'Falta hoy' };
}

/** Lo que se leyó de esta sede, o null si no hay nada o ya es viejo. */
function _datosReportesVigentes(ahora = new Date()) {
  const d = _estadoReportes;
  return d && d.sede === operacionActual && ahora - d.t <= ESTADO_REPORTES_VENCE_MS ? d : null;
}

/** Cómo va cada reporte de la sede, por pestaña, o null si todavía no se
 *  sabe. */
function _estadosDeReportes(ahora = new Date()) {
  const d = _datosReportesVigentes(ahora);
  if (!d) return null;
  return Object.fromEntries(_reportesMedidos().filter(r => d.filas[r.hoja]).map(r => [r.clave, _estadoDeReporte(r, d.filas[r.hoja], ahora)]));
}

/** Las hojas que se leen, con sus columnas. */
function _pedidosEstadoReportes(sede) {
  const pedidos = _reportesMedidos(sede).map(r => ({ hoja: r.hoja, columnas: ['Fecha', 'Hora', 'Estado', ...(r.equipo ? [r.equipo] : [])] }));
  if (CRONOGRAMA_POR_SEDE[sede]) {
    pedidos.push({ hoja: SH.cronogramaRegistros, columnas: ['Fecha', 'ActividadId'] }, { hoja: SH.cronogramaAdicionales, columnas: ['Fecha', 'TurnoId', 'ActividadId'] });
  }
  return pedidos;
}

/** Se guardó, corrigió o borró un reporte o una actividad del turno: la
 *  próxima vez se vuelve a leer (también si justo se estaba leyendo). */
function _olvidarEstadoReportes(hoja) {
  if (!_pedidosEstadoReportes(operacionActual).some(p => p.hoja === hoja)) return;
  _estadoReportesCambios++;
  if (_estadoReportes) _estadoReportes.releer = true;
}

/** Lee cómo van los reportes si hace falta. Devuelve si trajo algo nuevo. Un
 *  fallo (sin señal) no molesta: se reintenta al minuto y la portada se queda
 *  sin las marcas. */
async function _leerEstadoReportes() {
  const sede = operacionActual, d = _estadoReportes;
  const pedidos = _pedidosEstadoReportes(sede);
  if (!pedidos.length || !googleAccessToken) return false;
  if (d && d.sede === sede && !d.releer && Date.now() - d.t < ESTADO_REPORTES_RELEER_MS) return false;
  if (_estadoReportesEnVuelo?.sede === sede) return _estadoReportesEnVuelo.promesa;
  if (Date.now() - _estadoReportesFallo < 60000) return false;
  const promesa = (async () => {
    try {
      const t = Date.now(), cambios = _estadoReportesCambios;
      const crudo = await _leerColumnasRecientes(pedidos, ESTADO_REPORTES_FILAS);
      if (sede !== operacionActual) return false;
      const filas = {};
      _reportesMedidos(sede).forEach(r => {
        // null: la hoja tiene datos más arriba de lo leído. Mejor sin marca que decir que falta.
        filas[r.hoja] = crudo[r.hoja] && crudo[r.hoja].filter(f => f.Fecha && f.Estado !== 'Eliminada')
          .map(f => ({ Fecha: _aIsoFecha(f.Fecha), Hora: f.Hora || '', Equipo: String(f[r.equipo] || '').trim() }));
      });
      const delTurno = hoja => crudo[hoja] && crudo[hoja].filter(f => f.ActividadId).map(f => ({ ...f, Fecha: _aIsoFecha(f.Fecha) }));
      _estadoReportes = { sede, t, releer: cambios !== _estadoReportesCambios, filas,
        registros: delTurno(SH.cronogramaRegistros) || null, adicionales: delTurno(SH.cronogramaAdicionales) || [] };
      return true;
    } catch (e) {
      _estadoReportesFallo = Date.now();
      console.warn('No se pudo leer cómo van los reportes:', e.message);
      return false;
    } finally { _estadoReportesEnVuelo = null; }
  })();
  _estadoReportesEnVuelo = { sede, promesa };
  return promesa;
}

/** Las marcas en los recuadros de la portada. Un reporte a medio llenar en
 *  este celular dice "Sin terminar" en vez de su estado. */
function _cronPintarEstados() {
  const estados = _estadosDeReportes();
  const medidos = _reportesMedidos().map(r => r.clave);
  const llegando = !estados && !!_estadoReportesEnVuelo;
  _portadaPanel('cronograma').querySelectorAll('.portada-tabs > button').forEach(tab => {
    const clave = tab.dataset.crontab;
    const e = !medidos.includes(clave) || tab.dataset.aviso ? null : estados ? estados[clave] || null : llegando ? { tipo: 'cargando', texto: ' ' } : null;
    if (e) { tab.dataset.estado = e.texto; tab.dataset.estadoTipo = e.tipo; } else { delete tab.dataset.estado; delete tab.dataset.estadoTipo; }
  });
}

/** Al día mientras se ve la portada. */
function _cronRefrescarEstados() {
  if (!_enPortada('cronograma') || !_portadaPanel('cronograma').classList.contains('active')) return;
  _leerEstadoReportes().then(() => { if (_enPortada('cronograma')) _cronPintarEstados(); });
  _cronPintarEstados();
}
