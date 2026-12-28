// Reportes: cuáles ya están hechos y cuáles faltan.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// En la portada, cada reporte técnico lleva su barra de avance y dice cómo
// va: "Ahora 2 de 7" mientras su ventana está abierta; cómo quedó la última
// cuando se cerró (ya no se puede guardar); "Hoy 2 de 8" si es por día y
// "Toca el lunes" si es semanal. Los que se miden en el cumplimiento del
// Dashboard (_renderCumplimientoReporteTecnico) se marcan como faltantes; los
// demás (Máquinas de Formación, y los de una sede con sinAtraso: Zipaquirá 2)
// solo dicen cuántos van hoy. De cada hoja se leen cuatro columnas de las últimas filas, todas en
// una petición; mientras llegan, la portada ya se puede usar. Usan la misma
// lectura Inicio (inicio-turno.js), que trae también las actividades del
// turno, y la barra de adentro de cada reporte (avance-reportes.js).

const ESTADO_REPORTES_FILAS = 380;             // más de una semana de los compresores, a 42 reportes por día
const ESTADO_REPORTES_RELEER_MS = 3 * 60000;   // con la portada a la vista
const ESTADO_REPORTES_VENCE_MS = 10 * 60000;   // sin poder releer, más viejo que esto ya no se muestra

/** Lo último que se leyó: { sede, t, releer, filas: { hoja: [{ Fecha, Hora,
 *  Equipo }] }, leidas: { hoja: cuándo }, registros, adicionales }. Los dos
 *  últimos, solo en las sedes con cronograma: las actividades con respuesta y
 *  las que se agregaron. */
let _estadoReportes = null;
let _estadoReportesEnVuelo = null;
let _estadoReportesFallo = 0;
let _estadoReportesCambios = 0; // cuántas veces se guardó, corrigió o borró un reporte

/** Lo que la barra necesita de cada reporte técnico: cómo se llaman sus
 *  equipos, cuáles son y dónde se eligen en su formulario. */
const AVANCE_REPORTES = {
  compresores:      { prefijo: 'rc',   campo: 'rc_compresor',   unidad: ['compresor', 'compresores'], equipos: () => _gruposCompresoresReporte(operacionActual).flatMap(g => g.equipos) },
  secadores:        { prefijo: 'rs',   campo: 'rs_secador',     unidad: ['secador', 'secadores'],     equipos: () => _codigosEquiposReporte('secadores') },
  drycoolers:       { prefijo: 'rd',   campo: 'rd_drycooler',   unidad: ['drycooler', 'drycoolers'],  equipos: () => _codigosEquiposReporte('drycoolers') },
  decorado:         { prefijo: 'rdec', campo: 'rdec_compresor', unidad: ['compresor', 'compresores'], equipos: () => _codigosEquiposReporte('decorado') },
  emergencia:       { prefijo: 're',   campo: 're_compresor',   unidad: ['compresor', 'compresores'], equipos: () => _codigosEquiposReporte('emergencia') },
  // Mide los cuatro drycoolers a la vez: es un solo reporte.
  presiondrycooler: { prefijo: 'rpd',  campo: '',               unidad: ['reporte', 'reportes'],      equipos: () => [] },
  // Todas sus máquinas cuentan siempre (todos). Perú no tiene lista: la escribe.
  formacion:        { prefijo: 'rmf',  campo: 'rmf_maquina',    unidad: ['máquina', 'máquinas'],      equipos: () => MAQUINAS_FORMACION_POR_SEDE[operacionActual] || [], todos: true },
};
function _codigosEquiposReporte(tipo) { return _gruposEquiposReporte(tipo).flatMap(g => g.equipos.map(e => e[0])); }
/** Cómo se cuentan los equipos de una pestaña de lecturas, por su nombre. */
function _unidadDePestana(p) {
  if (p.unidad || p.todosALaVez) return _vibUnidad(p);
  if (/bomba/i.test(p.label)) return ['bomba', 'bombas'];
  if (/secador/i.test(p.label)) return ['secador', 'secadores'];
  return ['equipo', 'equipos'];
}

/** Los reportes de la sede que llevan barra de avance. libre: solo dice
 *  cuántos van, nunca se da por atrasado. */
function _reportesConAvance(sede = operacionActual) {
  const cfg = _reportesTecnicosDe(sede), medida = !!cfg.cumplimiento && !cfg.sinAtraso;
  const fijos = cfg.pestanas.filter(clave => AVANCE_REPORTES[clave]).map(clave => {
    const c = CUMPLIMIENTO_REPORTES_TECNICOS[clave];
    return { clave, ...AVANCE_REPORTES[clave], hoja: c.hoja(), equipo: c.equipo, horas: cfg.conHora ? c.horas() : null, libre: !medida || !!c.libre };
  });
  return fijos.concat(_pestanasFormatosDe(sede).filter(p => !_pestanaSinFormulario(p, sede)).map(p => ({
    clave: p.key, prefijo: p.key, campo: p.todosALaVez ? '' : p.key + '_equipo', unidad: _unidadDePestana(p), juntos: !!p.todosALaVez, todos: !!p.porUbicacion,
    equipos: () => _gruposEquiposPestana(p, sede).flatMap(g => g.equipos), hoja: p.hoja, equipo: 'Equipo', horas: null, semanal: p.semanal, libre: !medida,
  })));
}
/** Los reportes de la sede que se dan por atrasados si faltan. */
function _reportesMedidos(sede = operacionActual) { return _reportesConAvance(sede).filter(r => !r.libre); }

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

/** Los equipos que se esperan en un reporte. Uno que lleva siete días sin
 *  reportes está fuera de servicio y no cuenta como faltante, siempre que el
 *  reporte se use desde antes (en uno que apenas empieza, cuentan todos).
 *  Donde no hay lista (Perú escribe la máquina), los de la última semana. */
function _equiposEsperados(r, filas, hoy) {
  const desde = _sumarDiasIso(hoy, -6), lista = r.equipos();
  const recientes = [...new Set(filas.filter(f => f.Fecha >= desde && f.Fecha <= hoy).map(f => f.Equipo).filter(Boolean))];
  if (!lista.length) return { esperados: recientes, fuera: [] };
  const esperados = r.todos || !filas.some(f => f.Fecha < desde) ? lista : lista.filter(e => recientes.includes(e));
  return esperados.length ? { esperados, fuera: lista.filter(e => !esperados.includes(e)) } : { esperados: lista, fuera: [] };
}

/** Cómo va un reporte, o null si no hay con qué contarlo: { tipo, texto,
 *  hechos, total, listos, faltan, fuera, franja }. tipo: 'falta' (hay que
 *  hacerlo ya), 'pendiente' (hoy o esta semana), 'hecho', 'paso' (su ventana
 *  se cerró) o 'luego'. listos, faltan y fuera son los equipos. dia: otro día
 *  que no sea hoy, si la fecha del formulario se cambió. */
function _estadoDeReporte(r, filas, ahora = new Date(), dia = '') {
  const hoy = _isoLocal(ahora), fecha = dia || hoy, lunes = _lunesDe(fecha);
  const franja = r.horas ? _ultimaFranja(r.horas, ahora) : null, fechaFranja = franja && _isoLocal(franja.inicio);
  const delPeriodo = filas.filter(franja ? f => f.Fecha === fechaFranja && f.Hora === franja.hora
    : r.semanal ? f => f.Fecha >= lunes && f.Fecha <= hoy : f => f.Fecha === fecha);
  const { esperados, fuera } = r.equipo ? _equiposEsperados(r, filas, hoy) : { esperados: [], fuera: [] };
  if (r.equipo && !esperados.length) return null;
  const conReporte = new Set(delPeriodo.map(f => f.Equipo));
  // Si van todos en un solo reporte, con uno ya quedaron.
  const listos = r.juntos && delPeriodo.length ? esperados : esperados.filter(e => conReporte.has(e));
  const total = r.equipo ? esperados.length : 1, n = r.equipo ? listos.length : Math.min(1, delPeriodo.length);
  const base = { hechos: n, total, listos, faltan: esperados.filter(e => !listos.includes(e)), fuera };
  if (franja) {
    const corta = franja.hora.replace(':00', ''), abierta = ahora - franja.inicio < 3600000;
    base.franja = { ...franja, abierta };
    if (n >= total) return { tipo: 'hecho', texto: 'Hecho ' + corta, ...base };
    return abierta ? { tipo: 'falta', texto: `Ahora ${n} de ${total}`, ...base } : { tipo: 'paso', texto: `${corta} · ${n} de ${total}`, ...base };
  }
  if (r.semanal) {
    if (n >= total) return { tipo: 'hecho', texto: 'Hecho ' + fmtFecha(delPeriodo.map(f => f.Fecha).sort().pop()).slice(0, 5), ...base };
    // Las que se guardan una por una dicen cuántas van; todas, cuándo tocan.
    const dia = _diaSemanal(r.semanal), toca = dia.de(lunes), van = n && !r.juntos ? `Van ${n} de ${total}` : '';
    if (lunes < r.semanal.desde || hoy < toca) return { tipo: 'luego', texto: van || dia.aviso, ...base };
    return { tipo: 'pendiente', texto: van || (hoy === toca ? 'Toca hoy' : 'Falta del ' + dia.nombre), ...base };
  }
  if (n >= total) return { tipo: 'hecho', texto: 'Hecho hoy', ...base };
  return { tipo: r.libre ? 'luego' : 'pendiente', texto: r.equipo ? `Hoy ${n} de ${total}` : 'Falta hoy', ...base };
}

/** Lo que se leyó de esta sede, o null si no hay nada o ya es viejo. */
function _datosReportesVigentes(ahora = new Date()) {
  const d = _estadoReportes;
  return d && d.sede === operacionActual && ahora - d.t <= ESTADO_REPORTES_VENCE_MS ? d : null;
}

/** Cómo va cada reporte de la sede, por pestaña, o null si todavía no se
 *  sabe. Sin otra lista, los que se miden. */
function _estadosDeReportes(ahora = new Date(), reportes = _reportesMedidos()) {
  const d = _datosReportesVigentes(ahora);
  if (!d) return null;
  return Object.fromEntries(reportes.filter(r => d.filas[r.hoja]).map(r => [r.clave, _estadoDeReporte(r, d.filas[r.hoja], ahora)]).filter(x => x[1]));
}

/** Las hojas que se leen, con sus columnas. */
function _pedidosEstadoReportes(sede) {
  const pedidos = _reportesConAvance(sede).map(r => ({ hoja: r.hoja, columnas: ['Fecha', 'Hora', 'Estado', ...(r.equipo ? [r.equipo] : [])] }));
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

/** Una fila de la hoja de un reporte, con lo que se usa para contar. */
function _filaDeAvance(r, f) { return { Fecha: _aIsoFecha(f.Fecha), Hora: f.Hora || '', Equipo: String(f[r.equipo] || '').trim() }; }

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
      const filas = {}, leidas = {}, previo = _estadoReportes?.sede === sede ? _estadoReportes : null;
      _reportesConAvance(sede).forEach(r => {
        // Mientras se leía, ese reporte se guardó o trajo su lista: lo suyo es más nuevo.
        if (previo?.leidas[r.hoja] > t) { filas[r.hoja] = previo.filas[r.hoja]; leidas[r.hoja] = previo.leidas[r.hoja]; return; }
        // null: no se pudo saber qué hay en la hoja. Mejor sin marca que decir que falta.
        filas[r.hoja] = crudo[r.hoja] && crudo[r.hoja].filter(f => f.Fecha && f.Estado !== 'Eliminada').map(f => _filaDeAvance(r, f));
        leidas[r.hoja] = t;
      });
      const delTurno = hoja => crudo[hoja] && crudo[hoja].filter(f => f.ActividadId).map(f => ({ ...f, Fecha: _aIsoFecha(f.Fecha) }));
      _estadoReportes = { sede, t, releer: cambios !== _estadoReportesCambios, filas, leidas,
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

/** La barra y el estado en los recuadros de la portada. Uno a medio llenar en
 *  este celular dice además "Sin terminar". */
function _cronPintarEstados() {
  const reportes = _reportesConAvance(), estados = _estadosDeReportes(new Date(), reportes);
  const llegando = !estados && !!_estadoReportesEnVuelo;
  _portadaPanel('cronograma').querySelectorAll('.portada-tabs > button').forEach(tab => {
    const clave = tab.dataset.crontab;
    const e = !reportes.some(r => r.clave === clave) ? null : estados ? estados[clave] || null : llegando ? { tipo: 'cargando', texto: ' ' } : null;
    let caja = tab.querySelector('.tile-avance');
    if (!e) { delete tab.dataset.estado; delete tab.dataset.estadoTipo; caja?.remove(); return; }
    tab.dataset.estado = e.texto; tab.dataset.estadoTipo = e.tipo;
    if (!caja) {
      // Se conserva entre repintadas: así la barra se ve subir.
      caja = document.createElement('span'); caja.className = 'tile-avance';
      caja.innerHTML = '<span class="tile-aviso"></span><span class="tile-barra" aria-hidden="true"><span></span></span><span class="tile-texto"></span>';
      tab.append(caja);
    }
    caja.querySelector('.tile-aviso').textContent = tab.dataset.aviso || '';
    caja.querySelector('.tile-texto').textContent = e.texto;
    caja.querySelector('.tile-barra > span').style.width = (e.total ? Math.round(e.hechos / e.total * 100) : 0) + '%';
  });
}

/** Al día mientras se ve la portada. */
function _cronRefrescarEstados() {
  if (!_enPortada('cronograma') || !_portadaPanel('cronograma').classList.contains('active')) return;
  _leerEstadoReportes().then(() => { if (_enPortada('cronograma')) _cronPintarEstados(); });
  _cronPintarEstados();
}
